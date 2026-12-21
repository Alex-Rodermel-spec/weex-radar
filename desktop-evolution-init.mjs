import {attachEvolutionPanel} from './desktop-evolution.mjs';
import {renderFinance372} from './financial-reporting-372-view.mjs';
import {setPaperSnapshot} from './desktop-paper-trace.mjs';
import {createPaperLiveFeed,paintPaperLive} from './paper-live-view.mjs';
const updatePaper=data=>{setPaperSnapshot(data);window.dispatchEvent(new Event('weex-paper-snapshot'));};
function desktopLiveOptions(root){
 const finance=document.createElement('section');finance.id='financial372';finance.className='panel fin372-card';root.closest('.panel').before(finance);
 const reportState={period:'DAY'};renderFinance372(finance,null,Date.now(),{state:reportState});
 const link=document.createElement('a');link.href='#financial372';link.textContent='Финансовые отчёты';document.querySelector('header .row')?.prepend(link);
 const feed=createPaperLiveFeed({paint:v=>paintPaperLive(root,v)});
 const sync=()=>feed.setEnabled(!document.hidden);sync();
 setInterval(()=>{if(!document.hidden)feed.tick();},1000);document.addEventListener('visibilitychange',sync);window.addEventListener('pagehide',()=>feed.stop());window.addEventListener('pageshow',sync);
 return {onData(data){updatePaper(data);feed.setSnapshot(data?.paper420?null:data);finance.hidden=!!data?.paper420;link.hidden=!!data?.paper420;if(!data?.paper420)renderFinance372(finance,data,Date.now(),{state:reportState});},onError(){updatePaper(null);feed.setSnapshot(null);renderFinance372(finance,null,Date.now(),{state:reportState});},afterRender:()=>feed.tick(),intervalMs:60000};
}
if(document.documentElement.classList.contains('mobile-brain')){
 const {mountMobileBrain}=await import('./mobile-brain.mjs');
 const mobile=mountMobileBrain();
 attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'),{...mobile,onData(data){mobile.onData(data);updatePaper(data);},onError(){mobile.onError();updatePaper(null);},intervalMs:60000});
}else attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'),desktopLiveOptions(document.getElementById('evolutionContent')));
