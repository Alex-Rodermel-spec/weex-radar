import {attachEvolutionPanel} from './desktop-evolution.mjs';
if(document.documentElement.classList.contains('mobile-brain')){
 const {mountMobileBrain}=await import('./mobile-brain.mjs');
 const mobile=mountMobileBrain();
 attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'),{...mobile,intervalMs:60000});
}else attachEvolutionPanel(document.getElementById('evolutionContent'),document.getElementById('evolutionRefresh'));
