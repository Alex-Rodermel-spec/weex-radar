// #371 mobile presentation only. No fetching, strategy changes or fake metrics.
import {MEMORY_GROUPS,memoryGroup} from './memory-universe.mjs';
import {mobileView,unifiedPilotMobileView} from './mobile-brain-view.mjs';
const finite=Number.isFinite,integer=n=>Number.isSafeInteger(n)&&n>=0;
export const ARM_NAMES=Object.freeze(['BASE_30','ATR_COST','ATR_CHASE_ROOM_30','ATR_DIRECT_120','ATR_RETEST_60','ATR_RETEST_120','ATR_RETEST_240','ATR_RETEST_DECAY_120','ATR_RETEST_PROTECT_120','ATR_MAKER_120']);
export const GROUP_KEYS=Object.keys(MEMORY_GROUPS).flatMap(g=>['LONG','SHORT'].map(d=>g+'/'+d));
export const REASONS={LOW_FILL_NET_RR:'Недостаточный Net RR',TARGET_BELOW_COST:'Цель не покрывает расходы',INVALIDATED_BEFORE_ENTRY:'План потерял актуальность',NO_COMMON_RECEIPT:'Нет общего подтверждения',COMMON_INPUT_MISSING:'Нет свежего общего решения',BOOK_NO_VOLUME_IN_BAND:'Нет объёма в рабочей зоне стакана',CORRELATION_CONCENTRATED:'Концентрация риска',PRICE_ONLY:'Только цена',NO_DATA:'Нет данных',STALE:'Данные устарели'};
export const reasonText=x=>REASONS[x]??x??'—';
export function study371(data,now,group='ALL',phase='TRAIN'){
 const s=data?.entryExit370,v=mobileView(data,now),keys=group==='ALL'?GROUP_KEYS:[group];
 const available=!!s&&s.policy==='entry-exit-370-v1'&&s.notTrade===true&&s.ordersSent===0&&s.changesPortfolio===false&&s.state!=='INCOMPLETE'&&['TRAIN','HOLDOUT','FORWARD'].includes(phase)&&keys.every(k=>GROUP_KEYS.includes(k)&&s.cohorts?.[phase]?.[k]);
 const fresh=available&&v.fresh&&s.state==='SHADOW'&&finite(s.slot)&&s.slot<=now&&now-s.slot<180000;
 const rows=ARM_NAMES.map(arm=>{
  const ms=keys.map(k=>s?.cohorts?.[phase]?.[k]?.[arm]);
  if(!available||!ms.every(m=>m&&['expected','measured','skipped','missing','paired','wins'].every(k=>integer(m[k]))&&m.measured+m.skipped+m.missing===m.expected&&m.paired<=m.expected&&m.wins<=m.measured&&['net','stress','pairedNet','pairedStress'].every(k=>finite(m[k]))))return {arm,n:null,expected:null,net:null,stress:null,perOpportunity:null,pairedLift:null,missing:null,wins:null};
  const sum=k=>ms.reduce((n,m)=>n+m[k],0),n=sum('measured'),expected=sum('expected'),paired=sum('paired');
  return {arm,n,expected,missing:sum('missing'),wins:sum('wins'),net:n?sum('net')/n:null,stress:n?sum('stress')/n:null,perOpportunity:expected?sum('net')/expected:null,pairedLift:paired?sum('pairedNet')/paired:null};
 });
 const c=s?.candidates,complete=available&&GROUP_KEYS.every(k=>c?.[k]&&typeof c[k].paperActivation==='boolean'&&typeof c[k].holdoutPassed==='boolean'&&typeof c[k].forwardPassed==='boolean');
 return {available,fresh,state:s?.state??'UNAVAILABLE',phase:s?.phase??null,cycles:integer(s?.cycles)?s.cycles:null,resolved:integer(s?.resolved)?s.resolved:null,pending:integer(s?.pending)?s.pending:null,missing:integer(s?.missingCycles)?s.missingCycles:null,nominees:complete?GROUP_KEYS.filter(k=>typeof c[k].arm==='string').length:null,holdout:complete?GROUP_KEYS.filter(k=>c[k].holdoutPassed).length:null,forward:complete?GROUP_KEYS.filter(k=>c[k].forwardPassed).length:null,active:complete?GROUP_KEYS.filter(k=>c[k].paperActivation).length:null,rows};
}
export function coverage371(data,now){
 const v=mobileView(data,now),d=data?.marketDesk,by=new Map((d?.items??[]).map(x=>[x.symbol,x]));
 const fresh=v.fresh&&d?.state==='OBSERVED'&&finite(d.slot)&&d.slot<=now&&now-d.slot<180000;
 const rows=Object.values(MEMORY_GROUPS).flat().map(symbol=>{const x=by.get(symbol);return {symbol,group:memoryGroup(symbol),coverage:fresh?x?.coverage??'NO_DATA':'STALE',state:fresh?x?.state??'NO_DATA':'STALE',direction:fresh?x?.direction??null:null,price:finite(x?.price)?x.price:null,reason:fresh?x?.reason??null:'STALE',lastRejection:fresh?x?.lastRejection??null:null};});
 return {fresh,rows,full:fresh?rows.filter(x=>x.coverage==='FULL').length:null,total:rows.length,exceptions:rows.filter(x=>x.coverage!=='FULL')};
}
export function tradeHistory371(history,{group='ALL',direction='ALL',result='ALL'}={}){
 return (Array.isArray(history)?history:[]).filter(h=>(group==='ALL'||memoryGroup(h.symbol)===group)&&(direction==='ALL'||h.direction===direction)&&(result==='ALL'||finite(h.netBeforeFunding)&&(result==='WIN'?h.netBeforeFunding>0:result==='LOSS'?h.netBeforeFunding<0:h.netBeforeFunding===0)));
}
export function decisionScope371(data,now,symbol){
 const market=coverage371(data,now),x=market.rows.find(r=>r.symbol===symbol),freshPaper=data?.paper420,p=freshPaper??unifiedPilotMobileView(data);
 if(freshPaper){if(!market.fresh||!x||!finite(p.slot)||p.slot>now||now-p.slot>=180000||!finite(p.balance)||!Array.isArray(p.positions)||!Array.isArray(p.pending))return {status:'Нет свежей сверки нового PAPER',reason:null,rejection:null};const open=p.positions.find(t=>t.symbol===symbol),pending=p.pending.find(t=>t.symbol===symbol);return {status:open?'Новый PAPER: позиция '+(open.d===1?'LONG':'SHORT'):pending?'Новый PAPER: ожидает проверки':'Новый PAPER: нет позиции',reason:x.reason?reasonText(x.reason):null,rejection:null};}
 if(!market.fresh||!x||!p||!finite(p.slot)||p.slot>now||now-p.slot>=180000||!finite(p.balance)||!Array.isArray(data?.unifiedPilot?.positions)||!Array.isArray(data?.unifiedPilot?.pending))return {status:'Нет свежей сверки #347',reason:null,rejection:null};
 const open=p.positions.find(t=>t.symbol===symbol),pending=p.pending.find(t=>t.symbol===symbol);
 return {status:open?'Портфель #347: позиция '+(open.d===1?'LONG':'SHORT'):pending?'Портфель #347: ожидает проверки':'Портфель #347: нет открытой позиции',reason:x.reason?reasonText(x.reason):null,rejection:x.lastRejection?.reason?reasonText(x.lastRejection.reason):null};
}
const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=String(t);if(cls)n.className=cls;return n;};
const nfmt=n=>finite(n)?String(n):'—',bps=n=>finite(n)?(n>0?'+':'')+n.toFixed(2):'—';
export function select371(label,values,value,onChange){
 const s=el('select',undefined,'mb371-select');s.setAttribute('aria-label',label);
 for(const [k,t] of values){const o=el('option',t);o.value=k;s.append(o);}s.value=value;s.onchange=()=>onChange(s.value);return s;
}
export function renderStudy371(root,data,now,{group='ALL',phase='TRAIN',onGroup,onPhase}={}){
 const x=study371(data,now,group,phase),card=el('section',undefined,'mb371-study');
 card.append(el('h3','ENTRY / EXIT #370 · 10 стратегий'),el('small',(x.fresh?'Свежий снимок':x.available?'Сохранённый снимок':'Нет подтверждённых данных')+' · '+(x.phase??'—')+' · 8 групп',x.fresh?'green':'neutral'));
 const filters=el('div',undefined,'mb371-filters');
 if(onGroup)filters.append(select371('Группа исследования',[['ALL','Все 8 групп'],...GROUP_KEYS.map(k=>[k,k])],group,onGroup));
 if(onPhase)filters.append(select371('Фаза исследования',['TRAIN','HOLDOUT','FORWARD'].map(k=>[k,k]),phase,onPhase));card.append(filters);
 card.append(el('small','Net и стресс — bps на исполненную сделку, не USD портфеля. Δ — разница с BASE_30 на сопоставимую возможность. Нет исполнений = —.'));
 for(const r of x.rows){
  const row=el('div',undefined,'mb371-strategy'),head=el('div',undefined,'mb371-strategy-head');
  head.append(el('b',r.arm.replace(/^ATR_(?=CHASE|DIRECT|RETEST|MAKER)/,'')),el('small',r.arm==='ATR_MAKER_120'?'MAKER · не допущен':nfmt(r.n)+' / '+nfmt(r.expected)+' сделок'));
  const vals=el('div',undefined,'mb371-strategy-values');
  for(const [k,v] of [['Net / сделку',r.net],['Стресс / сделку',r.stress],['Δ / пару',r.pairedLift]]){const cell=el('div');cell.append(el('small',k),el('b',bps(v),!finite(v)?'muted':v>0?'green':v<0?'red':'muted'));vals.append(cell);}
  row.append(head,vals,el('small','Win rate '+(r.n>0&&finite(r.wins)?(100*r.wins/r.n).toFixed(1)+'%':'—')+' · Net / возможность '+bps(r.perOpportunity)+' bps'));if(r.missing>0)row.append(el('small','Нет данных: '+r.missing,'neutral'));card.append(row);
 }
 card.append(el('small','Номинации '+nfmt(x.nominees)+'/8 · HOLDOUT '+nfmt(x.holdout)+'/8 · FORWARD '+nfmt(x.forward)+'/8 · в портфеле '+nfmt(x.active)+'/8'));
 root.append(card);
}
