import {attachEvolutionPanel} from './desktop-evolution.mjs';
import {setPaperSnapshot} from './desktop-paper-trace.mjs';
const updatePaper=data=>{setPaperSnapshot(data);window.dispatchEvent(new Event('weex-paper-snapshot'));};
if(document.documentElement.classList.contains('mobile-brain')){
 const {mountMobileBrain}=await import('./mobile-brain.mjs');
 const mobile=mountMobileBrain();
 attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'),{...mobile,onData(data){mobile.onData(data);updatePaper(data);},onError(){mobile.onError();updatePaper(null);},intervalMs:60000});
}else attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'),{onData:updatePaper,onError:()=>updatePaper(null)});
