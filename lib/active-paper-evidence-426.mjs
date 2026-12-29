// Existing EUR account diagnostics only. Historical USD reports remain
// separate; no USD-labelled formula receives EUR notional.
import {account422,finance422} from './financial-reporting-372.mjs';
import {memoryGroup,MEMORY_SYMBOLS} from '../memory-universe.mjs';
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,independentValidation:false,fundingVerified:false,actualFillsVerified:false,actualCostsVerified:false};
const source={source:'paper420',currency:'EUR',scope:'ACTIVE_NOMINAL_PAPER'};
function totals(h){
 const net=h.reduce((n,x)=>n+x.netBeforeFunding,0),cost=h.reduce((n,x)=>n+x.notional*x.costBps/10000,0);
 const gain=h.reduce((n,x)=>n+Math.max(0,x.netBeforeFunding),0),loss=h.reduce((n,x)=>n+Math.max(0,-x.netBeforeFunding),0);
 return {trades:h.length,wins:h.filter(x=>x.netBeforeFunding>0).length,losses:h.filter(x=>x.netBeforeFunding<0).length,netEUR:net,modeledCostEUR:cost,grossEUR:net+cost,stress1_5EUR:net-.5*cost,profitFactor:loss?gain/loss:null};
}
export function activePaperEvidence426(epoch,now){
 const p=account422(epoch);
 if(!p)return {...flags,...source,state:'SOURCE_UNAVAILABLE'};
 const h=p.history,periods=finance422(epoch,now),by=(values,fn)=>Object.fromEntries(values.map(v=>[v,totals(h.filter(x=>fn(x)===v))]));
 const fundingUnknown=h.filter(x=>x.funding==='UNKNOWN'||x.funding==null).length;
 return {...flags,...source,state:'OBSERVED',from:p.startAt,to:p.slot,timezone:'Europe/Berlin',balance:p.balance,equity:p.equity,halt:p.halt,drawdownEUR:p.maxDrawdown,...totals(h),
  positions:p.positions.length,pending:p.pending.length,byDirection:by(['LONG','SHORT'],x=>x.direction),byGroup:by(['CRYPTO','METALS','FX','EQUITY'],x=>memoryGroup(x.symbol)),bySymbol:by(MEMORY_SYMBOLS,x=>x.symbol),
  byPolicy:by([...new Set(h.map(x=>x.policyId??'LEGACY_UNTAGGED'))],x=>x.policyId??'LEGACY_UNTAGGED'),
  byEntryUTC:by(['00–06','07–20','OTHER'],x=>{const hr=new Date(x.entryAt).getUTCHours();return hr<6?'00–06':hr>=7&&hr<20?'07–20':'OTHER';}),
  risk:{fixedMarginEUR:50,maxLeverage:20,observedLeverage:h.length?[Math.min(...h.map(x=>x.leverage)),Math.max(...h.map(x=>x.leverage))]:null,haltBalanceEUR:900,haltDrawdownEUR:100,dailyLossEUR:40,archiveRequiredAt:800,openRiskEUR:p.positions.reduce((n,x)=>n+x.plannedRisk,0),reservedEUR:p.positions.reduce((n,x)=>n+x.reserved,0)},
  costs:{policy:'26bps + snapshot spread',legacyResearch:'max(26,22+spread) in separate legacy simulation',fundingUnknown,actualFeeRate:null,actualSlippage:null,stressDefinitions:['plus 10 bps (legacy stress)','1.5 × total modeled costs (separate research)']},
  periods:Object.fromEntries(Object.entries(periods.current??{}).map(([k,v])=>[k,v?{from:v.from,to:v.to,partialStart:v.partialStart,netEUR:v.net,modeledCostEUR:v.cost,trades:v.trades,wins:v.wins,losses:v.losses,returnPct:v.returnPct}:null])),
  recent:h.slice(-20).map(x=>({id:x.id,originId:x.originId??null,symbol:x.symbol,direction:x.direction,sources:x.sources??[],lineage:x.lineage??[],policyId:x.policyId??null,reason:x.reason,plannedLevel:x.plannedLevel??null,entryAt:x.entryAt,entryPrice:x.entryPrice,exitAt:x.exitAt,exitPrice:x.exitPrice,partialAt:x.partialAt??null,take1:x.take1??null,target:x.target,stop:x.stop,margin:x.margin,leverage:x.leverage,plannedRisk:x.plannedRisk,netEUR:x.netBeforeFunding,costEUR:x.notional*x.costBps/10000,funding:x.funding??'UNKNOWN'})),
  qualification:'TRAIN_DIAGNOSTIC_ONLY',profitProven:false,notes:'EUR nominal model. Entry-time groups are descriptive, not opportunity-normalized. No validated funding, historical rates or independent sample.'};
}
