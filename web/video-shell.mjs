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
 Adjust:[$('grades'),$('tone'),$('advanced')],ClipFx:[$('effects42Panel')],
 Audio:[$('clipAudioControls'),$('audioPanel')],Text:[$('textPanel')],Effects:[$('visualLayerPanel')],
 Export:[$('exportProfile').closest('label'),$('exportHint'),$('export51Controls'),$('export-panel'),$('result')]};
const pages={};
for(const [name,items] of Object.entries(groups)){
 const page=el('div','sh-page');page.id='sh-'+name;page.setAttribute('role','tabpanel');page.hidden=true;
 for(const x of items){if(!x)continue;
  // Controls that were inside the main fieldset are switched off with it; keep that when they move.
  if(x!==editor&&editor.contains(x)){const f=el('fieldset','sh-group');const same=()=>{f.disabled=editor.disabled;f.hidden=editor.hidden;};same();new MutationObserver(same).observe(editor,{attributes:true,attributeFilter:['disabled','hidden']});f.append(x);page.append(f);}else page.append(x);}
 pages[name]=page;panel.append(page);
 const b=el('button','sh-tab',name);b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-controls',page.id);b.onclick=()=>show(name);if(!['Export','Adjust','ClipFx'].includes(name))tabs.append(b);pages[name].tab=b;}
// Edit, Adjust and Effects of the selected clip share the Edit tab.
const inner=el('div','sh-inner'),clipPages={Edit:'Edit',Adjust:'Adjust',ClipFx:'Effects'},names={};inner.setAttribute('role','tablist');inner.setAttribute('aria-label','Selected clip');
for(const [n,t] of Object.entries(clipPages)){const b=el('button','sh-seg',t);b.type='button';b.setAttribute('role','tab');b.onclick=()=>show(n);names[n]=b;inner.append(b);}
const scroll={};let now,lastClip='Edit';pages.Edit.tab.onclick=()=>show(lastClip);
function show(name){if(now)scroll[now]=panel.scrollTop;now=name;for(const [n,p] of Object.entries(pages)){p.hidden=n!==name;p.tab.setAttribute('aria-selected',String(n===name||n==='Edit'&&name in clipPages));}
 const clip=name in clipPages;inner.hidden=!clip;if(clip)lastClip=name;for(const [n,b] of Object.entries(names))b.setAttribute('aria-selected',String(n===name));panel.scrollTop=scroll[name]??0;}
const main=$('studioMain66'),view=q('.viewer'),rest=el('div','sh-rest');
stage.append(screenBox,ref.player);
// Drag the handle, use the arrow keys, or press it to step through collapsed, normal and large.
const grip=el('button','sh-grip');grip.type='button';grip.setAttribute('role','separator');grip.setAttribute('aria-orientation','horizontal');grip.setAttribute('aria-label','Preview size');
// The tools always keep at least 120 px, however large the preview is made.
const limits=()=>[64,Math.max(64,stage.clientHeight+panel.clientHeight-120)],size=px=>{const [a,b]=limits();px=Math.max(a,Math.min(b,Math.round(px)));app.style.setProperty('--sh-view',px+'px');grip.setAttribute('aria-valuenow',px);grip.setAttribute('aria-valuemin',a);grip.setAttribute('aria-valuemax',b);};
let from=null,moved=false,step=0;grip.onpointerdown=e=>{from=[e.clientY,stage.clientHeight];moved=false;grip.setPointerCapture(e.pointerId);};
grip.onpointermove=e=>{if(!from)return;const d=e.clientY-from[0];if(Math.abs(d)>4)moved=true;if(moved)size(from[1]+d);};grip.onpointerup=grip.onpointercancel=()=>{from=null;};
grip.onclick=()=>{if(moved){moved=false;return;}step=(step+1)%3;if(step===0)app.style.removeProperty('--sh-view');else size(step===1?64:innerHeight*.5);};
grip.onkeydown=e=>{const d={ArrowUp:-24,ArrowDown:24}[e.key];if(d){e.preventDefault();size(stage.clientHeight+d);}};
const fold=el('button','sh-mode','≡');fold.type='button';const folded=on=>{app.classList.toggle('sh-fold',on);fold.setAttribute('aria-expanded',String(!on));fold.setAttribute('aria-label',on?'Show timeline':'Hide timeline');};fold.onclick=()=>folded(!app.classList.contains('sh-fold'));folded(false);
const full=el('button','sh-mode','Full screen');full.type='button';full.onclick=()=>app.classList.toggle('sh-full');
ref.undo.setAttribute('aria-label','Undo');ref.redo.setAttribute('aria-label','Redo');full.setAttribute('aria-label','Full screen');full.textContent='⛶';bar.append(ref.projectTransport,ref.undo,ref.redo,fold,full);pages.Edit.append(clipBar);
line.append(ref.visualTimeline);
rest.append(...[...view.children],...[...$('timeline66').children],...[...$('inspector66').children].filter(x=>x!==editor));pages.Edit.append(rest);
stage.append(ref.status);app.append(stage,grip,bar,line,inner,panel,tabs);main.replaceChildren(app);
document.body.classList.add('sh');show('Media');
$('export').addEventListener('click',()=>show('Export'),true);
const lost=before.filter(x=>!x.isConnected);window.shLost=lost.map(x=>x.id||x.textContent.trim());const play=document.getElementById('playProject'),icon=()=>{const on=/pause|stop/i.test(play.textContent);play.dataset.icon=on?'⏸':'▶';play.setAttribute('aria-label',play.textContent.trim());};icon();new MutationObserver(icon).observe(play,{childList:true,characterData:true,subtree:true});
window.shShow=show;window.shSize=size;
