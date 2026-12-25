// Spike: a new arrangement of the same controls. Nothing is rebuilt: each panel keeps its element, id and listeners.
const $=id=>document.getElementById(id),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x)e.textContent=x;return e;};
const before=[...document.querySelectorAll('button,select,input,textarea,summary,a')];
const ref=Object.fromEntries(['undo','redo','status','projectTransport','visualTimeline','player'].map(i=>[i,$(i)])),clipBar=document.querySelector('.viewer .transport'),screenBox=document.querySelector('.viewer .screen');
const app=el('div','sh-app'),stage=el('section','sh-stage'),bar=el('div','sh-bar'),line=el('section','sh-line'),panel=el('section','sh-panel'),tabs=el('nav','sh-tabs');
tabs.setAttribute('aria-label','Editing tools');tabs.setAttribute('role','tablist');
const editor=$('editor'),q=s=>document.querySelector(s);
const groups={
 Media:[$('continue90'),$('import-panel'),$('mediaPanel61'),$('draftPanel'),$('recoveryPanel63'),$('autosave90'),$('offlinePanel69')],
 Edit:[q('#timeline66 .actions'),editor,$('motionPanel'),$('autoEditPanel'),$('smartPanel')],
 Audio:[$('clipAudioControls'),$('audioPanel')],Text:[$('textPanel')],Effects:[$('visualLayerPanel'),$('effects42Panel')],
 Adjust:[$('grades'),$('tone'),$('advanced')],
 Export:[$('exportProfile').closest('label'),$('exportHint'),$('export51Controls'),$('export-panel'),$('result')]};
const pages={};
for(const [name,items] of Object.entries(groups)){
 const page=el('div','sh-page');page.id='sh-'+name;page.setAttribute('role','tabpanel');page.hidden=true;
 for(const x of items){if(!x)continue;
  // Controls that were inside the main fieldset are switched off with it; keep that when they move.
  if(x!==editor&&editor.contains(x)){const f=el('fieldset','sh-group');const same=()=>{f.disabled=editor.disabled;f.hidden=editor.hidden;};same();new MutationObserver(same).observe(editor,{attributes:true,attributeFilter:['disabled','hidden']});f.append(x);page.append(f);}else page.append(x);}
 pages[name]=page;panel.append(page);
 const b=el('button','sh-tab',name);b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-controls',page.id);b.onclick=()=>show(name);if(name!=='Export')tabs.append(b);pages[name].tab=b;}
const scroll={};let now;
function show(name){if(now)scroll[now]=panel.scrollTop;now=name;for(const [n,p] of Object.entries(pages)){p.hidden=n!==name;p.tab.setAttribute('aria-selected',String(n===name));}panel.scrollTop=scroll[name]??0;}
const main=$('studioMain66'),view=q('.viewer'),rest=el('div','sh-rest');
stage.append(screenBox,ref.player);
const mode=el('button','sh-mode','Size');mode.type='button';mode.onclick=()=>{const m=['normal','large','small'];app.dataset.preview=m[(m.indexOf(app.dataset.preview)+1)%3];};app.dataset.preview='normal';
const full=el('button','sh-mode','Full screen');full.type='button';full.onclick=()=>app.classList.toggle('sh-full');
ref.undo.setAttribute('aria-label','Undo');ref.redo.setAttribute('aria-label','Redo');mode.setAttribute('aria-label','Change preview size');mode.textContent='⇕';full.setAttribute('aria-label','Full screen');full.textContent='⛶';bar.append(ref.projectTransport,ref.undo,ref.redo,mode,full);pages.Edit.append(clipBar);
line.append(ref.visualTimeline);
rest.append(...[...view.children],...[...$('timeline66').children],...[...$('inspector66').children].filter(x=>x!==editor));pages.Edit.append(rest);
app.append(stage,bar,ref.status,line,panel,tabs);main.replaceChildren(app);
document.body.classList.add('sh');show('Media');
$('export').addEventListener('click',()=>show('Export'),true);
const lost=before.filter(x=>!x.isConnected);window.shLost=lost.map(x=>x.id||x.textContent.trim());window.shShow=show;
