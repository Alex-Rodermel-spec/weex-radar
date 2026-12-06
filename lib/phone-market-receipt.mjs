// Publication-only parser; never mixes model results into legacy RADAR quality cohorts.
import {alertExpiryFromText} from './real-ntfy-one-minute.mjs';
export function parseMarketPhoneReceipt(message){
 if(message?.event!=='message'||typeof message.title!=='string'||typeof message.message!=='string'||!Number.isSafeInteger(Number(message.time))||Number(message.time)<=0)return null;
 const m=message.title.match(/^🧠 MEGA BRAIN · ВХОДИ · ([A-Z0-9]{2,24}) (🟢 LONG|🔴 SHORT) · МОДЕЛЬ 1М$/u);
 if(!m)return null;
 const raw=message.message,lines=raw.split('\n'),model=lines[1]==='WEEX · NEXT · модель прошла внутреннюю forward-квалификацию'?'NEXT':lines[1]==='WEEX · экспериментальная модель, прошедшая внутренний forward-тест'?'MARKET_MODEL':null;
 if(!model||!lines[0]?.startsWith('Источник: '))return null;
 const p=lines[2]?.match(/^📍 Вход: ([0-9]+(?:\.[0-9]+)?) USDT$/u),risk=lines[3]?.match(/^SL ([0-9]+(?:\.[0-9]+)?) · TP ([0-9]+(?:\.[0-9]+)?)$/u);
 const entry=Number(p?.[1]),stop=Number(risk?.[1]),take=Number(risk?.[2]),direction=m[2].endsWith('LONG')?'LONG':'SHORT',sentAt=Number(message.time)*1000;
 if(![entry,stop,take].every(n=>Number.isFinite(n)&&n>0)||!(direction==='LONG'?stop<entry&&entry<take:take<entry&&entry<stop)||Math.abs(entry-stop)/entry>.2||Math.abs(entry-take)/entry>.4)return null;
 return {symbol:m[1],direction,entry,stop,take,sentAt,expiresAt:alertExpiryFromText(raw,sentAt),decisionAtAlert:'CHECK',model,id:typeof message.sequence_id==='string'&&/^[a-f0-9]{32}$/.test(message.sequence_id)?message.sequence_id:null};
}
