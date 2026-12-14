import {attachEvolutionPanel} from './desktop-evolution.mjs';
import {setPaperSnapshot} from './desktop-paper-trace.mjs';
import {createPaperLiveFeed,paintPaperLive} from './paper-live-view.mjs';
const updatePaper=data=>{setPaperSnapshot(data);window.dispatchEvent(new Event('weex-paper-snapshot'));};
function desktopLiveOptions(root){
 const feed=createPaperLiveFeed({paint:v=>paintPaperLive(root,v)});
 const sync=()=>feed.setEnabled(!document.hidden);sync();
 setInterval(()=>{if(!document.hidden)feed.tick();},1000);document.addEventListener('visibilitychange',sync);window.addEventListener('pagehide',()=>feed.stop());window.addEventListener('pageshow',sync);
 return {onData(data){updatePaper(data);feed.setSnapshot(data);},onError(){updatePaper(null);feed.setSnapshot(null);},afterRender:()=>feed.tick(),intervalMs:60000};
}
if(document.documentElement.classList.contains('mobile-brain')){
 const {mountMobileBrain}=await import('./mobile-brain.mjs');
 const mobile=mountMobileBrain();
 attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'),{...mobile,onData(data){mobile.onData(data);updatePaper(data);},onError(){mobile.onError();updatePaper(null);},intervalMs:60000});
}else attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'),desktopLiveOptions(document.getElementById('evolutionContent')));
