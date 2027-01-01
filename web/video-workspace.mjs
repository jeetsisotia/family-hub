// The redesigned workspace. It only arranges the editor's own elements: every
// control keeps its id, its state and its code, so an edit behaves the same in
// both layouts. The preview, playback and timeline stay in view; one panel at a
// time scrolls beneath them. Loaded only when the new layout is asked for.
import {COLOR47_LOOKS,COLOR47_DEFAULT,applyColor47Pixels,editClip,applyBasic92,applyTone,sizeChoices115} from './video-editor-core.mjs';
import {wholeVideo93,setWholeVideo93} from './video-whole.mjs';
import {STICKERS122,sticker122,findStickers122,remember122,drawSticker122,makeSticker122,stickerFile122} from './video-stickers.mjs';
import {EFFECTS123,KINDS123,setEffect123,drawEffect123} from './video-effects.mjs';
import {FONTS124,TEXT_KINDS124,TEXT_STYLES124,matchStyle124,textStyle124,fontFamily124,drawLetters124,drawBox124} from './video-text-styles.mjs';
import {TEMPLATES127,TEMPLATE_KINDS127,template127,templateWords127,applyTemplate127,clearTemplate127,templateOf127} from './video-templates.mjs';
import {PRESETS112,GRADE_KEYS112,presetGrade112,presetOf112} from './video-presets.mjs';
const $=id=>document.getElementById(id);
// W121: the tools under the timeline. At rest no panel is open; a tool opens one
// in place of the timeline and the tools. Media stands here on a computer only:
// a phone has the plus beside the timeline. The narrowest phones have Sticker under More.
export const TABS91=Object.freeze([['media','Media'],['edit','Trim'],['audio','Music'],['text','Text'],['sticker','Sticker'],['clipfx','Effect'],['effects','Filter'],['adjust','Adjust'],['more','More']]);
const TITLES121={media:'Media',edit:'Trim',audio:'Music and sound',text:'Text',sticker:'Stickers',clipfx:'Effects',effects:'Filters',adjust:'Adjust',more:'More tools',menu:'Projects and settings',export:'Export'};
// These hold no edit of their own, so there is nothing for Cancel to take back.
const PLAIN121=['media','menu','export','more'];
// More: the way to every part that has no tool of its own. [name, picture, tab, part]
const MORE121=[['Templates','clipfx','media','Templates'],['Smart tools','clipfx','media','Smart tools'],['Stickers','sticker','sticker','Stickers'],['Media','media','media','Clips'],['Library','Library','media','Library'],['Auto edit','clipfx','media','Make it for me'],['Speed','Speed','edit','Speed'],['Framing','Framing','edit','Framing'],['Freeze','Freeze','edit','Freeze picture'],
  ['Overlay','Overlay','clipfx','Overlays'],['Captions','text','text','Auto captions'],['Shape','Shape','menu','Shape'],['Order','Order','edit','Order'],['Projects','Library','menu','Projects'],['Settings','adjust','menu','Settings']];
// W134: tools used last and tools marked as favourites, on top of More. Only their names are kept, on this device.
export function lately134(list,key,most=4){return [key,...list.filter(k=>k!==key)].slice(0,most);}
export function kept134(text,known){try{const v=JSON.parse(text??'[]');return Array.isArray(v)?[...new Set(v)].filter(k=>known.has(k)):[];}catch{return [];}}
// Adjust: the six sliders people need most, one at a time.
const ROUND121=[['brightness','Brightness','sun'],['contrast','Contrast','half'],['saturation','Saturation','drop'],['warmth','Warmth','warm'],['highlights','Highlights','high'],['shadows','Shadows','low']];
const ICONS={
  Freeze:'M12 3v18M4.200 7.500l15.600 9M4.200 16.500l15.600-9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500',
  sticker:'M20 12a8 8 0 1 0-8 8zM20 12h-4a4 4 0 0 0-4 4v4M9 10h.01M14 9h.01M8.500 13.500a4 4 0 0 0 2.500 1.500',
  sun:'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400',half:'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 4v16M12 8h6M12 12h8M12 16h6',drop:'M12 4s6 6.500 6 10.500a6 6 0 0 1-12 0C6 10.500 12 4 12 4z',warm:'M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0zM12 9v8',
  high:'M4 19 10 8l4 6 2-3 4 8zM17 6h.01',low:'M4 12a8 8 0 0 0 8 8 8 8 0 0 0 7.500-5.200A7 7 0 0 1 9.200 4.500 8 8 0 0 0 4 12z',plus:'M12 5v14M5 12h14',done:'M5 13l4.500 4.500L19 7',Library:'M4 7h6l2 2h8v10H4z',Overlay:'M4 5h12v10H4zM10 11h10v8H10z',Shape:'M4 6h16v12H4zM9 3v18',Delete:'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',Backwards:'M20 12H6M11 6l-6 6 6 6',
  clipfx:'M11 4l1.800 5.200L18 11l-5.200 1.800L11 18l-1.800-5.200L4 11l5.200-1.800zM18.500 3v4M16.500 5h4M19 16v4M17 18h4',adjust:'M4 7h9M17 7h3M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM4 17h3M11 17h9M9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',more:'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  menu:'M4 6h16M4 12h16M4 18h16',line:'M3 8h18v8H3zM9 8v8M15 8v8M12 3v3M12 18v3',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
  Framing:'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9h8v6H8z',
  Trim:'M7 4H4v16h3M17 4h3v16h-3M9.500 9v6M14.500 9v6',Split:'M12 3v18M5 7h3v10H5zM16 7h3v10h-3z',Speed:'M4 18a9 9 0 1 1 16 0M12 14l4-5',Order:'M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3',
  media:'M4 5h16v14H4zM8 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM4 17l5-4 4 3 3-2 4 3',
  edit:'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.5 7.8 20 18M8.5 16.2 20 6',
  audio:'M9 18V6l11-2v12M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  text:'M5 7V4h14v3M12 4v16M9 20h6',effects:'M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM8 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM16 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  adjust:'M4 7h9M17 7h3M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM4 17h3M11 17h9M9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  undo:'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',redo:'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  zoom:'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500 20 20M8 10.500h5M10.500 8v5',
  full:'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',size:'M5 14l7-7 7 7',close:'M6 6l12 12M18 6 6 18',share:'M12 15V3M7.500 7.500 12 3l4.500 4.500M5 12v8h14v-8',back:'M19 12H5M11 6l-6 6 6 6'};
const icon=name=>'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+ICONS[name]+'"/></svg>';
const make=(tag,props={},...children)=>{const e=Object.assign(document.createElement(tag),props);e.append(...children);return e;};
const label=id=>$(id)?.closest('label');
// W145: short names in the row of pages, and the pages most people never need behind "Advanced".
const SHORT145={'Split, copy or remove':'Split & copy','Freeze picture':'Freeze','Music & voice files':'Music','Sounds & music':'Sounds','Fades, zoom & pan':'Zoom & fades','Fades & transitions':'Transitions','Manual RGB balance':'Colour balance','Subtitle files':'Subtitles','Clip title':'Title','Auto captions':'Captions',Captions:'Edit captions'};
const EXPERT145={text:['Captions','Check captions','Word timing','Transcript'],clipfx:['Mask','Blend','Cutout','Remove object','Enhance','Restore','Manual RGB balance','Track & steady']};
const ORDER145={text:['Text','Clip title','Auto captions','Subtitle files'],clipfx:['Effects','Fades & transitions','Fades, zoom & pan','Overlays']};
const short145=name=>SHORT145[name]??name,expert145=p=>!!EXPERT145[p.tab]?.includes(p.name);
const row145=(tab,parts)=>{const at=p=>{const i=(ORDER145[tab]??[]).indexOf(p.name);return i<0?99:i;};return [...parts].sort((a,b)=>at(a)-at(b)||a.index-b.index);};
// [tab, part name, elements]. Parts are shown one at a time; an element may be
// missing in an older cached page.
const PARTS=()=>[
  ['media','Clips',[document.querySelector('.timeline>.bar'),$('import-panel'),$('clips')]],
  ['media','Library',[$('mediaPanel61')]],
  ['media','Make it for me',[$('autoEditPanel')]],
  ['media','Make it for me',[$('smartPanel')]],
  ['menu','Projects',[$('home91'),$('gallery93'),$('autosave90'),$('draftPanel'),$('recoveryPanel63'),document.querySelector('.project-footer')]],
  ['menu','Shape',[label('projectAspect'),$('frameHint'),$('customShapeBox93')]],
  ['menu','Settings',[label('previewQuality66'),$('backLook93'),$('install98'),$('offlinePanel69'),$('timelineKeys62')]],
  ['edit','Trim',[$('start')?.closest('.pair'),$('trim')]],
  ['edit','Speed',[$('pace145'),label('clipSpeed'),$('speedHint')?.closest('.tip93')??$('speedHint'),$('reversePanel93')]],
  ['edit','Split, copy or remove',[$('split')?.closest('.tool-group'),$('rippleIn62')?.closest('.visual-tools')]],
  ['edit','Freeze picture',[$('freezePanel117')]],
  ['edit','Framing',[$('framingPanel93')]],
  ['edit','Order',[$('earlier')?.closest('.tool-group'),$('visualMulti')?.closest('.visual-tools'),$('visualBatchActions'),$('visualReorderHint'),document.querySelector('.touch-cut-nav66')]],
  ['edit','Fine cuts',[$('slipControls'),$('rollControls'),$('slideControls')]],
  ['clipfx','Fades, zoom & pan',[$('motionPanel')]],
  ['audio','Music & voice files',[$('audioPanel')]],
  ['audio','Record voice',[$('voicePanel118')]],
  ['audio','Sounds & music',[$('soundPanel136')]],
  ['audio','Clip sound',[label('volume'),$('clipAudioControls')]],
  ['text','Clip title',[label('title')]],
  ['clipfx','Overlays',[$('visualLayerPanel')]],
  ['adjust','Light & colour',[$('grades'),$('tone')]],['adjust','Advanced',[$('advanced')]],
  ['export','',[$('exportCard91')]]
];
// Long panels become one part per heading. A name ending in * joins the Adjust tab.
const NAMES={'Text & captions':'Captions','Word timing':'Word timing','Automatic captions':'Auto captions','Transcript editing':'Transcript','Subtitle files':'Subtitle files',
  'Background & object mask':'Mask','Compositing & diagnostics':'Blend','Subject cutout & mask refinement':'Cutout','AI matte import format':'Cutout','Local neural segmentation':'Cutout','Temporal mask consistency':'Cutout',
  'Object removal':'Remove object','Video enhancement':'Enhance','Motion restoration':'Restore','Color grading & scopes':'Grading*','Secondary grading & finishing':'Grading*','Color grading layers':'Colour layers*','Automatic cinematic grading':'Auto colour*',
  'Tracking & stabilization':'Track & steady','Tracking correction':'Track & steady'};
function splitPanel(panel,tab){
  if(!panel)return [];const parts=new Map();let current=null;
  for(const child of [...panel.children]){
    const title=(child.matches('h3')?child:child.matches('details:not(.tip93)')?child.querySelector('summary'):child.matches('section')?child.querySelector('h3'):null)?.textContent.trim();
    if(title){const raw=NAMES[title]??title,to=raw.endsWith('*')?'adjust':tab,name=raw.replace(/\*$/,''),key=to+name;if(!parts.has(key))parts.set(key,[to,name,[]]);current=parts.get(key);}
    current?.[2].push(child);
  }
  return [...parts.values()];
}
// Styles come with the layout, so the current page never loads or waits for them.
function styles(){return new Promise((done,fail)=>{const l=make('link',{rel:'stylesheet',href:new URL('./video-workspace.css',import.meta.url).href});l.onload=done;l.onerror=()=>{l.remove();fail(Error('Layout styles did not load'));};document.head.append(l);});}
export async function openWorkspace91(editor){await styles();return startWorkspace91(editor);}
// A slider beside a number box. The box keeps its id, value and events, so the
// editor reads the same number whichever of the two was used.
const SLIDE93={audioVolume:100,clipFadeIn:5,clipFadeOut:5,audioTrackFadeIn:5,audioTrackFadeOut:5,audioCrossfadeSeconds:5},
  BOXES93=['exportBitrate51','autoEditTarget','smartTarget','slipStart','captionNudgeStep60','transcriptSilence','transcriptPadding'];
function sliders(){
  for(const box of document.querySelectorAll('input[type=number]')){
    const label=box.closest('label');if(!label||BOXES93.includes(box.id)||!(box.min!==''&&box.max!==''||SLIDE93[box.id]))continue;
    const min=()=>box.min===''?'0':box.min,max=()=>box.max===''?String(SLIDE93[box.id]):box.max,span=Number(max())-Number(min());
    const slide=make('input',{type:'range',min:min(),max:max(),step:Number(box.step)>0?box.step:span>20?'1':'.05'}),own=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
    const name=[...label.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();slide.setAttribute('aria-label',name+' slider');if(!box.hasAttribute('aria-label'))box.setAttribute('aria-label',name);
    // The editor writes to the box directly, which fires no event.
    Object.defineProperty(box,'value',{configurable:true,enumerable:true,get(){return own.get.call(this);},set(v){own.set.call(this,v);slide.value=own.get.call(this)||min();}});
    slide.value=own.get.call(box)||min();
    const same=()=>{slide.min=min();slide.max=max();slide.disabled=box.disabled;slide.value=own.get.call(box)||min();};
    new MutationObserver(same).observe(box,{attributes:true,attributeFilter:['min','max','disabled']});same();
    box.addEventListener('input',()=>{slide.value=own.get.call(box)||min();});
    for(const type of ['input','change'])slide.addEventListener(type,e=>{e.stopPropagation();own.set.call(box,String(Number(Number(slide.value).toFixed(3))));box.dispatchEvent(new Event(type,{bubbles:true}));});
    label.classList.add('slide93');box.before(slide);
  }
}
// Plain words for the headings and notes people meet first. Longer explanations
// stay, one tap away, so the tools come first.
const WORDS93=[
  ['.timeline-title h2','Your clips'],['#draftHeading','Keep a copy'],['#grades>legend','Colour'],['#tone>legend','Light'],['#advanced>legend','Detail and colour ranges'],
  ['#audioHeading','Music and voice'],['#motionPanel>h3','Fades and movement'],['#visualFadeIn','Fade in',1],['#visualFadeOut','Fade out',1],['#visualDissolve','How long (seconds)',1],['#motionZoom','Zoom (%)',1],
  ['#export51Controls>summary','More export choices'],['#exportSoundRow115','Sound'],
  ['#exportPreset65','Ready-made settings',1],['#exportApply65','Use these settings'],['#exportMode51','A video without edits',1],['#exportFormat51','File type',1],['#exportBitrate51','Picture quality in Mbps (0 = automatic)',1],['#exportAudio51','Sound quality',1],
  ['#exportEngine52','How the video is made',1],['#exportHardware52','Video chip (picture by picture)',1],['#exportEncoder51','Encoder',1],['#exportProbe51','Check what this device can save'],['#exportFallback55','Use safe settings: small, 30 FPS, with sound'],
  ['#export51Controls .wake66','Keep the screen on while saving'],['#exportPurge67','Delete leftovers of interrupted saves'],['#exportEnqueue51','Add this version to the list'],['#exportRun51','Save all in the list'],['#start','Start (seconds)',1],['#end','End (seconds)',1]
];
// The export choices by what they do. Values stay the same; only the words change.
const OPTIONS115={
  exportPreset65:{'':'Your own settings',share:'Small, for chat apps',hd:'HD · MP4',fullhd:'Full HD · MP4',motion:'Full HD · MP4 · 60 FPS',uhd:'4K · MP4',webm:'Full HD · WebM',long:'Long video'},
  exportMode51:{auto:'Save the original file',encode:'Make a new file'},exportFormat51:{auto:'Automatic'},
  exportAudio51:{128000:'Normal · 128 kbps',192000:'High · 192 kbps',256000:'Highest · 256 kbps'},exportEncoder51:{auto:'Any',efficient:'Power-saving only'},
  exportEngine52:{realtime:'Automatic',disk:'For long videos, through device storage',offline:'Picture by picture, no sound','offline-audio':'Picture by picture, with sound'},
  exportHardware52:{'prefer-hardware':'Prefer the chip','prefer-software':'Avoid the chip'}
};
const SIZES115={compact:'360p',balanced:'540p',standard:'720p',fullhd:'1080p',qhd:'1440p',uhd:'4K'},NAMES115={compact:'Small',balanced:'Medium',standard:'HD',fullhd:'Full HD',qhd:'2K',uhd:'Largest'};
// Size, smoothness and sound first, with one line saying what will be saved.
// The two lists stay the source of the choice, so both always agree.
function exportCard115(editor){
  const size=$('exportProfile'),rate=$('exportFPS51'),row=(id,name,select,items)=>{
    const box=make('div',{id,className:'pick115'});box.setAttribute('role','group');box.setAttribute('aria-label',name);
    for(const [value,big,small] of items){const b=make('button',{type:'button'},make('b',{textContent:big}),make('span',{textContent:small}));b.dataset.value=value;
      b.addEventListener('click',()=>{if(select.disabled||select.value===value)return;select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));});box.append(b);}
    const own=select.closest('label');own.classList.add('twin115');own.setAttribute('aria-hidden','true');select.tabIndex=-1;return box;
  };
  const sizes=row('sizes115','Size',size,Object.keys(SIZES115).map(k=>[k,SIZES115[k],NAMES115[k]])),rates=row('rates115','Pictures a second',rate,[['24','24','Film'],['25','25','TV'],['30','30','Normal'],['50','50','Smooth'],['60','60','Fluid']]);
  const say=$('exportSay115');say.className='say115';say.setAttribute('role','status');
  const paint=()=>{
    let give=[];try{give=sizeChoices115(editor.project());}catch{}
    for(const [box,select] of [[sizes,size],[rates,rate]])for(const b of box.children){
      const on=select.value===b.dataset.value,g=box===sizes?give.find(x=>x.id===b.dataset.value):null,none=!!g&&!g.more&&!on&&g.id!=='standard';
      b.setAttribute('aria-pressed',on);b.disabled=select.disabled||none;if(g){const t=none?'No gain':NAMES115[g.id];if(b.lastChild.textContent!==t)b.lastChild.textContent=t;}b.title=none?'Your video has no more detail than the smaller size.':g?.width?g.width+' × '+g.height:'';
    }
  };
  document.addEventListener('exportsync115',paint);paint();
  // Progress and the finished video come into view; the button makes room.
  // W144: while a video is being saved only that is shown, then that it is ready. What the
  // file is made of stays one tap away.
  const panel144=$('export-panel'),result144=$('result'),bar144=$('progress');
  if(panel144&&result144&&bar144&&$('result-details')){
    const going=make('h3',{id:'saving144',textContent:'Saving…'}),ready=make('h3',{id:'ready144',textContent:'Ready'}),short=make('p',{id:'short144',className:'notice'}),more=make('details',{id:'more144'},make('summary',{textContent:'About this file'}));
    panel144.prepend(going);panel144.insertBefore(make('p',{id:'stay144',className:'notice',textContent:'Keep this page open.'}),$('cancel'));result144.prepend(ready,short);$('result-details').before(more);more.append($('result-details'));if($('discardExport54'))result144.append(more);
    const tell=()=>{const sound=/^Save sound/.test($('download')?.textContent??'');going.textContent='Saving… '+Math.round(100*Math.min(1,Math.max(0,bar144.value||0)))+' %';ready.textContent=sound?'Your sound is ready':'Your video is ready';
      const t=$('result-details').textContent;short.textContent=[t.match(/\d+(\.\d+)? s\b/)?.[0],t.match(/\d+(\.\d+)? MB/)?.[0],t.match(/\b(MP4|WEBM|M4A|MOV)\b/i)?.[0]?.toUpperCase()].filter(Boolean).join(' · ')+'. Save it before you go on editing.';
      result144.closest('.exportcard91')?.toggleAttribute('data-saving144',!panel144.hidden);};
    new MutationObserver(tell).observe(panel144,{attributes:true,attributeFilter:['hidden']});new MutationObserver(tell).observe(bar144,{attributes:true});new MutationObserver(tell).observe(result144,{attributes:true,attributeFilter:['hidden']});new MutationObserver(tell).observe($('result-details'),{childList:true,characterData:true,subtree:true});
  }
  const shown=[$('export-panel'),$('result')].filter(Boolean),watch=new MutationObserver(()=>{
    const e=shown.find(x=>!x.hidden);$('export').classList.toggle('loose115',!!e);
    if(e&&document.documentElement.dataset.tab==='export')requestAnimationFrame(()=>{if(!e.hidden)e.scrollIntoView({block:e.id==='result'?'start':'center'});});
  });
  for(const e of shown)watch.observe(e,{attributes:true,attributeFilter:['hidden']});
  for(const [id,names] of Object.entries(OPTIONS115))for(const o of $(id)?.options??[])if(Object.hasOwn(names,o.value))o.textContent=names[o.value];
  // Everything else, by purpose. The parts most people never need stay closed.
  const more=$('export51Controls');
  if(more){
    const part=(title,ids)=>{const d=make('details',{className:'part115'},make('summary',{textContent:title}));for(const id of ids){const e=$(id),host=e&&(e.closest('label')??e);if(host)d.append(host);}return d;};
    const tips=[...more.querySelectorAll('.tip93')],file=make('div',{className:'file115'});for(const id of ['exportFormat51','exportBitrate51','exportAudio51','exportMode51','exportWake66','exportWakeStatus66']){const e=$(id),host=e&&(e.closest('label')??e);if(host)file.append(host);}
    const how=part('Expert settings',['exportEngine52','exportHardware52','exportEncoder51','exportSpec51','exportProbe51','exportCapability51']),list=part('Save several versions',['exportEnqueue51','exportRun51','exportQueueInfo51','exportQueue51']),help=part('If saving does not work',['exportFallback55','exportPurge67','exportPurgeStatus67']);
    if(tips[1])how.append(tips[1]);if(tips[2])list.append(tips[2]);const facts=$('exportDiagnostics65')?.closest('details');if(facts){facts.classList.add('part115');facts.firstElementChild.textContent='Technical details';help.append(facts);}
    more.append(file,how,list,help);for(const pair of more.querySelectorAll('.pair'))if(!pair.children.length)pair.remove();
  }
  return {sizes,rates,say,sound:$('exportSoundRow115'),heads:[make('h3',{textContent:'Size'}),make('h3',{textContent:'Pictures a second (FPS)'})]};
}
// W145: everyday words for the expert pages. Only what is shown changes, and only here.
const PLAIN145=new Map(Object.entries({
  "Trim in to playhead":"Cut the start here","Trim out to playhead":"Cut the end here","Timeline keyboard shortcuts":"Keyboard shortcuts","Split at playhead":"Split here","Select clip audio":"Show this clip's sound",
  "Selected track":"Sound","Start on timeline (sec)":"Starts at (seconds)","Source in (sec)":"Use from (seconds)","Source out (sec)":"Use until (seconds)","Fade in (sec)":"Fade in (seconds)",
  "Fade out (sec)":"Fade out (seconds)","Mute track":"Mute this sound","Duplicate after track":"Copy this sound","Remove track":"Remove this sound","Volume keyframes":"Volume changes over time",
  "Source time (sec)":"Time in the sound (seconds)","Gain (%)":"Volume (%)","Add / update keyframe":"Add a volume point","Stereo pan":"Left or right","Fade in curve":"How it fades in","Fade out curve":"How it fades out",
  "EQ preset":"Sound cleaning","Normalize source":"Make the loudness even","Reset normalization":"Loudness as it was","Loudness & soundtrack ducking":"Quieter music while someone speaks",
  "Review selected trim loudness":"Measure the loudness","Activity threshold (dBFS)":"Counts as speaking above (dB)","Ducked soundtrack gain (%)":"Music volume while speaking (%)",
  "Suggest ducking under selected clip":"Lower the music while this clip speaks","Apply reviewed gain / keys":"Use this","Discard review":"Do not use it","Crossfade tracks":"Blend two sounds",
  "Overlap (sec)":"Overlap (seconds)","Apply crossfade":"Blend","Start (sec)":"Start (seconds)","End (sec)":"End (seconds)","New source start (sec)":"New start (seconds)",
  "Cut offset (timeline sec)":"Move the cut by (seconds)","Clip offset (timeline sec)":"Move the clip by (seconds)","Detach audio":"Separate the sound","Text cue":"Which text","New text cue":"New text",
  "Caption language tag":"Language code","Source start (s)":"From (seconds)","Source end (s)":"To (seconds)","Start at playhead":"Start here","End at playhead":"End here","My style (session)":"My style",
  "Size (% of short edge)":"Size (%)","Motion edge (playback sec)":"Time to move in and out (seconds)","Free placement (drag text on paused preview)":"Drag the text on the picture","Remove cue":"Remove this text",
  "Project captions":"All captions","Seek & edit":"Go there and edit","Nudge (playback seconds)":"Move by (seconds)","Announce current captions to screen readers":"Read captions aloud with a screen reader",
  "Estimate word intervals":"Guess the time of each word","Word start (source s)":"Word starts (seconds)","Word end (source s)":"Word ends (seconds)","Seek to word":"Go to this word",
  "BCP 47 language tag":"Language code","Generate karaoke captions":"Light up each word as it is spoken","Generate device-only captions":"Make captions on this device","Transcript editing":"Cut by words",
  "Quiet threshold (dB)":"Counts as quiet below (dB)","Minimum silence (s)":"Shortest silence (seconds)","Speech padding (s)":"Keep around speech (seconds)","Analyze quiet audio":"Find silent parts",
  "Find filler words":"Find words like “um”","Suggest segments":"Suggest sections","Refine word timing from audio":"Improve the word times","Seek word":"Go to this word","Mark cut start":"Cut starts here",
  "Mark cut end":"Cut ends here","Cut start (source s)":"Cut from (seconds)","Cut end (source s)":"Cut to (seconds)","Add transcript cut":"Add this cut","Review proposed cuts and segments":"Check the suggested cuts",
  "Apply selected edits":"Use the chosen cuts","Source language (BCP 47)":"From language (code)","Target language (BCP 47)":"To language (code)","Check local model":"Check this device",
  "Import SRT / WebVTT (replaces project captions)":"Open a subtitle file (replaces your captions)","Prepare SRT":"Save as SRT","Prepare WebVTT":"Save as WebVTT","Background & object mask":"Shape or background",
  "Chroma key":"Green screen","Subject matte":"Person cutout","Imported still layer":"Your own picture","Mask center X (%)":"Left to right (%)","Mask center Y (%)":"Top to bottom (%)","Mask width (%)":"Width (%)",
  "Mask height (%)":"Height (%)","Key color":"Colour to remove","Key tolerance (%)":"How much of that colour (%)","Chroma softness (%)":"Soft edge (%)","Apply mask & background":"Use this",
  "Compositing & diagnostics":"Order and transparency","Graphics order":"What is on top","Overlay opacity multiplier (%)":"Transparency of all overlays (%)","Apply compositing":"Use this","Restore default":"As it was",
  "Show mask & tracking diagnostics":"Show the mask and tracking on the picture","Subject cutout & mask refinement":"Cut out a person or object","Generate subject cutout":"Cut it out",
  "Import AI matte JSON":"Open a mask file (JSON)","Feather (%)":"Soft edge (%)","Expand / shrink (%)":"Larger or smaller (%)","Invert mask":"Swap inside and outside","Apply edge refinement":"Use these edges",
  "Restore at playhead":"Bring back here","Erase at playhead":"Erase here","Matte keyframe":"Saved mask","Seek to matte":"Go to this mask","Delete selected matte frame":"Delete this mask",
  "AI matte import format":"What the mask file must look like","Local neural segmentation":"Smarter cutout on this device","Segmentation model":"Model","Prefer WebGPU inference":"Use the graphics chip",
  "Temporal mask consistency":"Steady mask between pictures","Matte interpolation":"Between two masks","Apply interpolation":"Use this","Repair strength (%)":"Strength (%)","Enable object repair":"Remove the object",
  "Disable object repair":"Bring the object back","Auto remove seeded foreground":"Remove what is under the point","Build temporal clean plate":"Build an empty background","Save plate PNG":"Save that background",
  "Clean plate image":"Picture of the empty background","Bind reference":"Use this picture","Video enhancement":"Clearer picture","Upscale up to 2× (1280 px export cap)":"Enlarge up to 2× (saved at 1280 px at most)",
  "Motion restoration":"Repair movement","Follow sampled tracking direction":"Follow the tracked direction","Horizontal rolling-shutter correction (%)":"Straighten leaning lines (%)",
  "Edge-aware luma denoise (%)":"Less grain (%)","Chroma denoise (%)":"Less colour noise (%)","Manual RGB balance":"Red, green and blue","Red gain":"Red strength","Green gain":"Green strength",
  "Blue gain":"Blue strength","Red offset":"Red shift","Green offset":"Green shift","Blue offset":"Blue shift","Tracking & stabilization":"Follow an object and steady the picture","Track mode":"What to follow",
  "Salient region":"What stands out","Selected texture region":"The place I choose","Optical block flow (sampled)":"The movement as a whole","Source seed X (%)":"Place, left to right (%)",
  "Source seed Y (%)":"Place, top to bottom (%)","Seed width (%)":"Place, width (%)","Seed height (%)":"Place, height (%)","Analyze selected clip":"Look through this clip",
  "Follow with geometric mask":"Follow with the mask","Apply motion tracking":"Follow it","Remove tracking":"Stop following","Apply stabilization":"Steady the picture","Remove stabilization":"No longer steady",
  "Tracking correction":"Correct the path","Set point at playhead":"Set the place here","Tracking keyframe":"Saved place","Seek to keyframe":"Go to this place",
  "Remove all mask and tracking effects":"Remove all of these","Source time (s)":"Time in the clip (seconds)","Use playhead time":"Use this moment","Saved keyframes":"Saved points",
  "Remove selected keyframe":"Remove this point","Stepped speed ramp":"Speed up or slow down in steps","Cross-dissolve from previous (s)":"Blend from the previous clip (seconds)",
  "Fade from black (s)":"Fade in from black (seconds)","Fade to black (s)":"Fade out to black (seconds)","Pan X (%)":"Left to right (%)","Pan Y (%)":"Top to bottom (%)",
  "Visual layers · Picture-in-picture":"Picture or video on top","Add local image or video":"Add a photo or video","Overlay video start (s)":"Overlay video starts at (seconds)",
  "Loop overlay to fill layer range":"Repeat it until the end","Apply layer":"Use this","Move backward":"Further back","Move forward":"Further front","Remove layer":"Remove it",
}));
function plain145(){
  // Each list keeps its values; a button that the editor renames later keeps that name.
  for(const e of document.querySelectorAll('main :is(label,button,summary,h3,h4,legend,option)'))for(const n of e.childNodes)if(n.nodeType===3){const t=n.textContent.trim(),plain=PLAIN145.get(t);if(plain)n.textContent=n.textContent.replace(t,()=>plain);}
}
function words(){
  for(const [where,text,label] of WORDS93){const e=document.querySelector(where),host=label?e?.closest('label'):e,node=host&&[...host.childNodes].find(n=>n.nodeType===3&&n.textContent.trim());if(node)node.textContent=text;}
  // Only fixed explanations fold away. Notes with an id carry live messages.
  for(const n of document.querySelectorAll('.controls p.notice:not([id]),#speedHint,.controls p.auto-edit-note:not([id]),#audioPanel p.notice:not([id]),#draftPanel p:not([id]),#exportCard91 p.notice:not([id])')){
    if(n.closest('.tip93')||n.textContent.trim().length<70)continue;
    if(n.closest('#tone,#advanced')&&/not yet available/.test(n.textContent)){n.textContent='Shows in the preview only. Exporting with it is not ready yet.';continue;}
    const tip=make('details',{className:'tip93'},make('summary',{textContent:'How this works'}));n.before(tip);tip.append(n);
  }
}
const LOOKS93={none:'Original','warm-film':'Warm film','cool-teal':'Cool teal','soft-film':'Soft film',monochrome:'Black & white'};
// Looks, finish, fades and transitions for every clip at once.
function wholeCards(editor){
  const parts={looks:make('div',{className:'whole93'}),ends:make('div',{className:'whole93'})},tiles=make('div',{className:'tiles93'}),notes=[],fields=new Map();
  tiles.setAttribute('role','group');tiles.setAttribute('aria-label','Look');
  const apply=patch=>{if(!editor||editor.busy())return;try{const next=setWholeVideo93(editor.project(),patch);if(next!==editor.project()&&editor.commit(next)!==false)editor.status('Applied to the whole video.');}catch(e){editor.status(editor.errorText(e));}paint();};
  for(const look of COLOR47_LOOKS){const c=make('canvas',{width:160,height:90}),b=make('button',{type:'button',className:'tile93'},c,make('span',{textContent:LOOKS93[look]??look}));b.dataset.look=look;b.addEventListener('click',()=>apply({look}));tiles.append(b);}
  const field=(host,key,name,max,step,show)=>{const i=make('input',{type:'range',min:0,max,step,value:0}),o=make('output'),l=make('label',{className:'slide93'},name,i,o);i.addEventListener('input',()=>{o.textContent=show(Number(i.value));});i.addEventListener('change',()=>apply({[key]:Number(i.value)}));fields.set(key,{i,o,show,l});host.append(l);};
  const part=v=>Math.round(v*100)+'%',time=v=>v?v.toFixed(1)+' s':'Off',note=host=>{const n=make('p',{className:'notice',hidden:true});notes.push(n);host.append(n);};
  parts.looks.append(tiles);field(parts.looks,'mix','Strength',1,.05,part);field(parts.looks,'vignette','Dark edges',1,.05,part);field(parts.looks,'grain','Film grain',1,.05,part);
  parts.looks.append(make('p',{className:'notice',textContent:'With a look, dark edges or grain, Full HD and 4K need a browser that can render exactly, and saving takes longer. Elsewhere the video is saved at up to 1280 pixels on the long side.'}));note(parts.looks);
  field(parts.ends,'fadeIn','Fade in',5,.1,time);field(parts.ends,'fadeOut','Fade out',5,.1,time);field(parts.ends,'dissolve','Change between clips',2,.1,time);
  const joins=make('div',{className:'chips91 joins119'});joins.setAttribute('role','group');joins.setAttribute('aria-label','How clips change');
  for(const [style,name] of [['blend','Blend'],['slide','Slide left'],['rise','Slide up'],['wipe','Wipe'],['zoom','Zoom']]){const b=make('button',{type:'button',textContent:name});b.dataset.style119=style;b.addEventListener('click',()=>apply({style,...(wholeVideo93(editor.project()).dissolve?{}:{dissolve:.5})}));joins.append(b);}
  parts.ends.append(joins);note(parts.ends);
  let art='';
  function paint(){
    if(!editor)return;const p=editor.project(),v=wholeVideo93(p),off=!p.clips.length||editor.busy();
    for(const b of tiles.children){b.setAttribute('aria-pressed',String(b.dataset.look===v.look));b.disabled=off;}
    for(const [key,f] of fields){if(document.activeElement!==f.i||f.i.disabled)f.i.value=String(v[key]);f.o.textContent=f.show(Number(f.i.value));f.i.disabled=off||key==='mix'&&v.look==='none'||key==='dissolve'&&p.clips.length<2;}
    for(const b of joins.children){b.setAttribute('aria-pressed',String(v.dissolve>0&&b.dataset.style119===v.style));b.disabled=off||p.clips.length<2;}
    for(const n of notes){n.hidden=!v.own;n.textContent=v.own+(v.own===1?' clip keeps':' clips keep')+' its own setting because it was changed in Edit.';}
    // Each tile shows this look on the selected clip's own picture.
    const now=clipArt141();
    if(!now||now===art)return;art=now;const image=new Image();image.onload=()=>{if(now!==art)return;for(const b of tiles.children){const c=b.firstChild,x=c.getContext('2d',{willReadFrequently:true}),k=Math.max(c.width/image.width,c.height/image.height);
      x.drawImage(image,(c.width-image.width*k)/2,(c.height-image.height*k)/2,image.width*k,image.height*k);const d=x.getImageData(0,0,c.width,c.height);applyColor47Pixels(d.data,{...COLOR47_DEFAULT,look:b.dataset.look});x.putImageData(d,0,0);}};image.src=now;
  }
  return {parts,paint};
}
// One picture of the chosen clip (or the first). The timeline itself shows a strip of
// several, and the middle of a strip is the seam between two of them.
function clipArt141(chosen=true){return ((chosen&&document.querySelector('#visualTrack .visual-clip[aria-pressed=true]'))||document.querySelector('#visualTrack .visual-clip'))?.getAttribute('data-picture141')??'';}
// The timeline picture has black bars beside a tall video; a tile leaves them out.
function tileArt(x,image,source){
  const c=x.canvas,r=source?.width>0&&source?.height>0?source.width/source.height:image.width/image.height,w=Math.min(image.width,image.height*r),h=Math.min(image.height,image.width/r),k=Math.max(c.width/w,c.height/h);
  x.drawImage(image,(image.width-c.width/k)/2,(image.height-c.height/k)/2,c.width/k,c.height/k,0,0,c.width,c.height);
}
// W123: a moving effect for the chosen clip, with one strength. Tiles show it on the clip's own picture.
function effectCard(editor){
  const card=make('div',{id:'effects123',className:'whole93'}),top=make('div',{className:'chips91'}),tiles=make('div',{className:'tiles93'}),range=make('input',{type:'range',id:'effectStrength123',min:5,max:100,step:5,value:50}),out=make('output'),all=make('button',{type:'button',id:'effectAll123',textContent:'Use on all clips'});
  top.setAttribute('role','group');top.setAttribute('aria-label','Effect category');tiles.setAttribute('role','group');tiles.setAttribute('aria-label','Effects');
  const row=make('label',{className:'slide93'},'Strength',range,out);card.append(top,tiles,row,all,make('p',{className:'notice',textContent:'Stickers and words stay clear on top of the effect.'}));
  let kind='all',art='',image=null;
  const clip=()=>{const id=editor?.current?.();return id?editor.project().clips.find(c=>c.id===id):null;},off=()=>!clip()||editor.busy();
  const keep=(ids,effect,text='')=>{if(off())return;try{const next=setEffect123(editor.project(),ids,effect);if(next!==editor.project()&&editor.commit(next)!==false&&text)editor.status(text);else{editor.effect?.(clip()?.effect123);if(text&&next===editor.project())editor.status('Every clip has this already.');}}catch(e){editor.status(editor.errorText(e));}paint();};
  for(const [id,name] of KINDS123){const b=make('button',{type:'button',textContent:name});b.dataset.effects=id;b.addEventListener('click',()=>{kind=id;paint();});top.append(b);}
  for(const e of [{id:'',name:'None'},...EFFECTS123]){const b=make('button',{type:'button',className:'tile93'},make('canvas',{width:160,height:90}),make('span',{textContent:e.name}));b.dataset.effect=e.id;b.dataset.kind=e.kind??'';
    b.addEventListener('click',()=>keep(clip()?.id,e.id?{id:e.id,amount:clip()?.effect123?.id===e.id?clip().effect123.amount:e.amount}:null));tiles.append(b);}
  const draw=()=>{if(image)for(const b of tiles.children){const c=b.firstChild,x=c.getContext('2d');tileArt(x,image,clip()?.source);const e=EFFECTS123.find(v=>v.id===b.dataset.effect);if(e)drawEffect123(x,c.width,c.height,{id:e.id,amount:Math.min(1,e.amount+.2)},.4);}};
  range.addEventListener('input',()=>{out.textContent=range.value+'%';const e=clip()?.effect123;if(e&&!off())editor.effect?.({id:e.id,amount:Number(range.value)/100});});
  range.addEventListener('change',()=>{const e=clip()?.effect123;if(e)keep(clip().id,{id:e.id,amount:Number(range.value)/100});});
  all.addEventListener('click',()=>keep(editor.project().clips.map(c=>c.id),clip()?.effect123??null,clip()?.effect123?'Applied to all clips.':'Effect removed from all clips.'));
  function paint(){
    const now=clip()?.effect123,blocked=off();
    for(const b of top.children)b.setAttribute('aria-pressed',String(b.dataset.effects===kind));
    for(const b of tiles.children){b.hidden=!!b.dataset.effect&&kind!=='all'&&b.dataset.kind!==kind;b.disabled=blocked;b.setAttribute('aria-pressed',String(b.dataset.effect===(now?.id??'')));}
    range.disabled=blocked||!now;if(document.activeElement!==range||!range.matches(':active'))range.value=String(Math.round((now?.amount??.5)*100));out.textContent=now?range.value+'%':'–';
    all.hidden=(editor?.project().clips.length??0)<2;all.disabled=blocked;
    const from=clipArt141();
    if(!from||from===art)return;art=from;const picture=new Image();picture.onload=()=>{if(from===art){image=picture;draw();}};picture.onerror=()=>{if(from===art)art='';};picture.src=from;
  }
  return {card,paint};
}
// W124: words on the video. A big button adds them; every choice shows at once and is kept when let go.
function textCard(editor){
  const own=editor?.texts,card=make('div',{id:'texts124',className:'whole93'}),add=make('button',{type:'button',id:'addText124'},make('b',{textContent:'＋'}),'Add text');
  const listed=make('div',{className:'chips91',id:'textList124'}),picked=make('div',{id:'textPicked124',className:'picked122'}),words=make('textarea',{id:'textWords124',rows:1,maxLength:320,dir:'auto',placeholder:'Type your words'}),tools=make('div',{className:'chips91',id:'textTools124'}),pages=make('div',{id:'textPages124'});
  listed.setAttribute('role','group');listed.setAttribute('aria-label','Texts in this clip');words.setAttribute('aria-label','Your words');tools.setAttribute('role','group');tools.setAttribute('aria-label','Text settings');
  let page='styles',kind='all',typed=null;
  const style=()=>own?.selected()?.style,button=(text,go,data)=>{const b=make('button',{type:'button',textContent:text});Object.assign(b.dataset,data);b.addEventListener('click',go);return b;};
  // Choices as a row of buttons: read() gives the one in use.
  const row=(name,items,read,write)=>{const e=make('div',{className:'chips91'});e.setAttribute('role','group');e.setAttribute('aria-label',name);for(const [id,text,look] of items){const b=button(text,()=>own.edit(write(id)),{pick:id});if(look)look(b);e.append(b);}
    return {e,paint(blocked){const now=read();for(const b of e.children){b.disabled=blocked;b.setAttribute('aria-pressed',String(b.dataset.pick===now));}}};};
  const slide=(id,name,min,max,step,show,read,write)=>{const i=make('input',{type:'range',id,min,max,step}),o=make('output');i.addEventListener('input',()=>{o.textContent=show(Number(i.value));own.draft(write(Number(i.value)));});i.addEventListener('change',()=>own.edit(write(Number(i.value))));
    return {e:make('label',{className:'slide93'},name,i,o),paint(blocked){i.disabled=blocked;if(document.activeElement!==i||!i.matches(':active'))i.value=String(read());o.textContent=show(Number(i.value));}};};
  const INKS=['#ffffff','#101014','#ffe45c','#ff9f43','#ff5c5c','#ff7ab8','#b36bff','#4d8dff','#35d0ba','#6bd06b'];
  const inks=(name,id,read,write,off)=>{const e=make('div',{className:'inks124'}),free=make('input',{type:'color',id});e.setAttribute('role','group');e.setAttribute('aria-label',name);free.setAttribute('aria-label',name+', any colour');free.title='Any colour';
    if(off)e.append(button('Off',()=>own.edit(write(null)),{ink:''}));for(const v of INKS){const b=button('',()=>own.edit(write(v)),{ink:v});b.style.setProperty('--ink',v);b.setAttribute('aria-label',name+' '+v);e.append(b);}
    free.addEventListener('input',()=>own.draft(write(free.value)));free.addEventListener('change',()=>own.edit(write(free.value)));e.append(free);
    return {e:make('div',{className:'inkrow124'},make('span',{textContent:name}),e),paint(blocked){const now=read()??'';for(const b of e.children){b.disabled=blocked;if(b.dataset.ink!==undefined)b.setAttribute('aria-pressed',String(b.dataset.ink===now.toLowerCase()));}if(now&&document.activeElement!==free)free.value=now;}};};
  const kinds=make('div',{className:'chips91'}),tiles=make('div',{className:'tiles93'});kinds.setAttribute('role','group');kinds.setAttribute('aria-label','Style category');tiles.setAttribute('role','group');tiles.setAttribute('aria-label','Text styles');
  for(const [id,name] of TEXT_KINDS124)kinds.append(button(name,()=>{kind=id;paint();},{words:id}));
  for(const t of TEXT_STYLES124){const c=make('canvas',{width:176,height:99}),b=make('button',{type:'button',className:'tile93'},c,make('span',{textContent:t.name}));b.dataset.textstyle=t.id;b.dataset.kind=t.kind;
    const x=c.getContext('2d'),w=c.width,h=c.height,size=42,g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#5b6b8c');g.addColorStop(1,'#2a3140');x.fillStyle=g;x.fillRect(0,0,w,h);
    x.font=(t.style.bold?'bold ':'')+size+'px '+fontFamily124(t.style.font);x.textAlign='center';x.textBaseline='middle';const wide=Math.min(w*.9,x.measureText('Text').width+size*.8);
    x.globalAlpha=t.style.backgroundOpacity;x.fillStyle=t.style.background;drawBox124(x,t.style,size,(w-wide)/2,h/2-size*.8,wide,size*1.6);x.globalAlpha=1;x.fillStyle=t.style.color;drawLetters124(x,t.style,size,'Text',w/2,h/2,w*.84);
    b.addEventListener('click',()=>{if(!own?.ready())return;if(own.selected())own.edit({style:{outline:null,shadow:null,rounded:null,...t.style},motion:t.motion?{...t.motion}:null});else own.add(t);paint();});tiles.append(b);}
  const moves=[['none','None'],['fade','Fade'],['slide','Slide up'],['typewriter','Typing'],['pop','Pop'],['rise','Rise'],['drift','Drift']];
  const PAGES={
    styles:['Styles',[{e:kinds,paint(){for(const b of kinds.children)b.setAttribute('aria-pressed',String(b.dataset.words===kind));}},{e:tiles,paint(blocked){const now=matchStyle124(own?.selected())?.id;for(const b of tiles.children){b.hidden=kind!=='all'&&b.dataset.kind!==kind;b.disabled=blocked;b.setAttribute('aria-pressed',String(b.dataset.textstyle===now));}}}]],
    font:['Font & size',[row('Font',Object.entries(FONTS124).map(([id,[name,family]])=>[id,name,b=>{b.style.fontFamily=family;}]),()=>style()?.font,v=>({style:{font:v}})),slide('textSize124','Size',3,12,.5,v=>v+'%',()=>style()?.size??9,v=>({style:{size:v}})),row('Weight',[['yes','Bold'],['no','Normal']],()=>style()?.bold?'yes':'no',v=>({style:{bold:v==='yes'}}))]],
    colour:['Colour',[inks('Letters','textInk124',()=>style()?.color,v=>({style:{color:v}})),inks('Outline','textOutline124',()=>style()?.outline,v=>({style:{outline:v}}),true),inks('Box','textBox124',()=>style()?.backgroundOpacity?style().background:'',v=>v?({style:{background:v,backgroundOpacity:style()?.backgroundOpacity||.9}}):({style:{backgroundOpacity:0}}),true),
      slide('textBoxClear124','Box strength',0,100,5,v=>v+'%',()=>Math.round((style()?.backgroundOpacity??0)*100),v=>({style:{backgroundOpacity:v/100}})),slide('textShadow124','Shadow',0,100,5,v=>v+'%',()=>Math.round((style()?.shadow??0)*100),v=>({style:{shadow:v/100||null}})),row('Box corners',[['no','Square corners'],['yes','Round corners']],()=>style()?.rounded?'yes':'no',v=>({style:{rounded:v==='yes'||null}}))]],
    place:['Place',[row('Place',[['top','Top'],['center','Middle'],['bottom','Bottom']],()=>own?.selected()?.placement?'':style()?.position,v=>({style:{position:v},placement:null})),row('Side',[['left','Left'],['center','Centre'],['right','Right']],()=>style()?.align,v=>({style:{align:v},placement:null})),{e:make('p',{className:'notice',textContent:'Or drag the words on the picture.'}),paint(){}}]],
    move:['Movement',[row('Movement',moves,()=>own?.selected()?.motion?.preset??style()?.animation,v=>['pop','rise','drift'].includes(v)?{style:{animation:'none'},motion:{preset:v,duration:.4}}:{style:{animation:v},motion:null}),{e:make('p',{className:'notice',textContent:'Press play to see it move.'}),paint(){}}]],
    time:['Time',[{e:make('div',{className:'acts122'},Object.assign(button('Start here',()=>{const q=own.selected();if(q)own.edit({start:Math.min(own.time(),q.end-.1)});}),{id:'textFrom124'}),Object.assign(button('End here',()=>{const q=own.selected();if(q)own.edit({end:Math.max(own.time(),q.start+.1)});}),{id:'textUntil124'}),Object.assign(button('Whole clip',()=>{const [a,b]=own.range();own.edit({start:a,end:b});}),{id:'textAll124'})),paint(blocked){for(const b of this.e.children)b.disabled=blocked;}},{e:make('p',{className:'notice',id:'textWhen124'}),paint(){const q=own?.selected(),[a]=own?.range()??[0];this.e.textContent=q?'Shown from '+(q.start-a).toFixed(1)+' to '+(q.end-a).toFixed(1)+' seconds of this clip.':'';}}]]
  };
  for(const [id,[name,parts]] of Object.entries(PAGES)){tools.append(button(name,()=>{page=id;paint();},{page:id}));const e=make('div',{hidden:true});e.dataset.of=id;e.append(...parts.map(p=>p.e));pages.append(e);}
  const drop=button('🗑',()=>{own.remove();page='styles';paint();},{}),more=button('＋',()=>{if(own.add(TEXT_STYLES124[0]))page='styles';focus();},{});drop.id='textRemove124';more.id='textMore124';drop.setAttribute('aria-label','Remove this text');drop.title='Remove this text';more.setAttribute('aria-label','Add another text');more.title='Add another text';
  picked.append(words,more,drop);card.append(add,picked,listed,tools,pages);
  const focus=()=>{paint();if(own?.selected()){words.focus();words.select();}};
  add.addEventListener('click',()=>{if(own?.ready()&&own.add(TEXT_STYLES124[0]))focus();});
  words.addEventListener('input',()=>{typed=own?.selected()?.id;own?.draft({text:words.value});});
  words.addEventListener('change',()=>{const q=own?.selected();if(q&&q.id===typed&&words.value.trim())own.edit({text:words.value.trim()});typed=null;paint();});
  function paint(){
    const q=own?.selected()??null,blocked=!own?.ready(),list=own?.list()??[];
    add.hidden=!!q;add.disabled=blocked;picked.hidden=!q;tools.hidden=!q;if(!q)page='styles';words.disabled=!q;more.disabled=drop.disabled=blocked;
    if(q&&!(typed===q.id&&document.activeElement===words))words.value=q.text;
    listed.hidden=list.length<(q?2:1);
    const key=JSON.stringify(list.map(t=>[t.id,t.text]));if(listed.dataset.for!==key){listed.dataset.for=key;listed.replaceChildren(...list.map(t=>button(t.text.length>18?t.text.slice(0,17)+'…':t.text,()=>{own.select(t.id);paint();},{text:t.id})));}
    for(const b of listed.children){b.setAttribute('aria-pressed',String(b.dataset.text===q?.id));b.disabled=blocked;}
    for(const b of tools.children)b.setAttribute('aria-pressed',String(b.dataset.page===page));
    for(const e of pages.children){e.hidden=e.dataset.of!==page;if(!e.hidden)for(const part of PAGES[page][1])part.paint(blocked);}
  }
  return {card,paint};
}
// Presets for the selected clip: category, kind, then pictures of that clip.
// W124: settings that used to wait for an "Apply" button are kept as soon as they are changed.
// The button itself stays in the page, unseen, and does the same work as before.
const ATONCE124=[
  ['visualEffectsApply','visualFadeIn visualFadeOut joinStyle119 visualDissolve'],['clipApplyAudio','clipMute clipFadeIn clipFadeOut'],
  ['audioApplyTrack','audioOffset audioStart audioEnd audioVolume audioTrackFadeIn audioTrackFadeOut audioTrackMute'],['audioApplyMix','audioPan audioFadeInCurve audioFadeOutCurve'],
  ['visualLayerApply','visualLayerStart visualLayerEnd visualLayerX visualLayerY visualLayerScale visualLayerRotation visualLayerOpacity visualLayerMotion visualLayerMotionDuration visualLayerMediaStart visualLayerLoop visualLayerVisible'],
  ['fx58Apply','fx58Order fx58Finish fx58Opacity'],['fxRefine','fxFeather fxExpand fxInvert'],['fxTemporalApply','fxTemporal'],['fxEnhanceApply','fxDenoise fxSharpen fxUpscale'],
  ['fxRestoreApply','fxMotionBlur fxMotionAngle fxMotionTrack fxRolling fxNoiseLuma fxNoiseChroma'],
  // W128: the exact cut, the finer cuts, sound quality, masks and all colour panels.
  ['trim','start end'],['applySlip','slipStart'],['applyRoll','rollOffset'],['applySlide','slideOffset'],['audioProcessApply','audioEQ audioCompress'],['mediaBinApply61','mediaBinName61'],
  ['fxApply','fxMask fxBackground fxX fxY fxWidth fxHeight fxKeyColor fxBgColor fxTolerance fxSoftness fxBlur fxImage'],
  ['fxColorApply','fxColorLook fxColorMix fxColorGain0 fxColorGain1 fxColorGain2 fxColorOffset0 fxColorOffset1 fxColorOffset2'],
  ['fx48Apply','fx48Secondary fx48Invert fx48Hue fx48Width fx48Soft fx48SatMin fx48SatMax fx48LumMin fx48LumMax fx48Shift fx48Saturation fx48Lightness fx48Skin fx48SkinHue fx48Grain fx48GrainSize fx48Vignette fx48Radius fx48Feather fx48Curve0 fx48Curve1 fx48Curve2 fx48Curve3 fx48Curve4 fx48WheelHue fx48WheelTint fx48WheelLift','fx48CurveReset fx48WheelReset','fx48CurvePlot fx48WheelPlot'],
  ['fx49Apply','fx49Enabled fx49Mix fx49Exposure fx49Sat fx49Gain0 fx49Gain1 fx49Gain2 fx49Offset0 fx49Offset1 fx49Offset2 fx49Selective fx49Hue fx49Width fx49SatMin fx49Soft fx49Region fx49X fx49Y fx49Rx fx49Ry fx49Feather'],
  ['fx50Apply','fx50Exposure fx50Balance fx50Look fx50Mix']
];
const CAPTION128='textCueKind textCueText textCueLanguage60 textCueDirection60 textCueStart textCueEnd textCueFont textCueSize textCueColor textCueBackground textCueBackgroundOpacity textCueBold textCueAlign textCuePosition textCueAnimation textCueFree textCueX textCueY textCueHighlight';
function atOnce124(){
  // After the page's own work on the same change, such as the length that comes with a transition.
  const soon=(go,fits=()=>true)=>()=>setTimeout(function keep(left=30){if(!fits())return;if(!go.disabled)go.click();else if(left)setTimeout(keep,100,left-1);});
  const on=(names,type,run)=>{for(const name of names?.split(' ')??[])$(name)?.addEventListener(type,run);};
  for(const [id,names,taps,plots] of ATONCE124){const go=$(id);if(!go)continue;go.dataset.atonce124='';
    on(names,'change',soon(go));on(taps,'click',soon(go));on(plots,'pointerup',soon(go));on(plots,'keyup',soon(go));}
  // A caption that exists changes at once; a new one is added with one tap when its words are ready.
  const add=$('textCueApply'),cues=$('textCueList');if(!add||!cues)return;const one=()=>!!cues.value,run=soon(add,one);
  on(CAPTION128,'change',run);on('applyTextTemplate textCueSetStart textCueSetEnd','click',run);$('textCueMotion')?.closest('details,section')?.addEventListener('change',e=>{if(/^textCueMotion/.test(e.target.id))run();});
  const face=()=>{add.toggleAttribute('data-atonce124',one());add.textContent=one()?'Apply text':'Add this text';};face();new MutationObserver(face).observe(cues,{childList:true});cues.addEventListener('change',()=>setTimeout(face));$('textCueNew')?.addEventListener('click',()=>setTimeout(face));
}
// W127: templates for the whole video, with words for the beginning and the end.
function templateCard(editor){
  const card=make('div',{id:'templates127',className:'whole93'}),top=make('div',{className:'chips91'}),tiles=make('div',{className:'tiles93'}),field=(id,name,hint)=>{const i=make('input',{type:'text',id,maxLength:80,placeholder:hint});return [i,make('label',{className:'words127'},name,i)];};
  const [title,titleLine]=field('templateTitle127','First words','For example: Himachal 2027'),[end,endLine]=field('templateEnd127','Last words','For example: Thank you');
  const clear=make('button',{type:'button',id:'templateClear127',textContent:'Remove the template'}),note=make('p',{className:'notice',textContent:'A template sets the colours, the way clips change, a soft start and end, and these words. Everything can be changed afterwards, and Undo takes it back. Colours and changes you set by hand stay.'});
  top.setAttribute('role','group');top.setAttribute('aria-label','Template category');tiles.setAttribute('role','group');tiles.setAttribute('aria-label','Templates');card.append(titleLine,endLine,top,tiles,clear,note);
  let kind='all',art='',image=null,own=null;const off=()=>!editor?.project().clips.length||editor.busy();
  const run=(work,text)=>{if(off())return;try{const r=work(editor.project());if(r.project!==editor.project()&&editor.commit(r.project)!==false)editor.status([text,...r.notes].join(' '));}catch(e){editor.status(editor.errorText(e));}paint();};
  const use=id=>run(p=>applyTemplate127(p,id,{title:title.value,end:end.value,newId:()=>crypto.randomUUID()}),'Template “'+template127(id).name+'” applied.');
  for(const [id,name] of TEMPLATE_KINDS127){const b=make('button',{type:'button',textContent:name});b.dataset.templates=id;b.addEventListener('click',()=>{kind=id;paint();});top.append(b);}
  for(const t of TEMPLATES127){const b=make('button',{type:'button',className:'tile93'},make('canvas',{width:160,height:90}),make('span',{textContent:t.name}));b.dataset.template=t.id;b.addEventListener('click',()=>use(t.id));tiles.append(b);}
  clear.addEventListener('click',()=>run(p=>({project:clearTemplate127(p),notes:[]}),'Template removed.'));
  // Words changed while a template is on go in at once.
  for(const i of [title,end])i.addEventListener('change',()=>{const now=templateOf127(editor.project());if(now)use(now);});
  function draw(){if(!image)return;for(const b of tiles.children){const t=template127(b.dataset.template),c=b.firstChild,x=c.getContext('2d',{willReadFrequently:true});tileArt(x,image,editor.project().clips[0]?.source);
    const d=x.getImageData(0,0,c.width,c.height),g=presetGrade112(t.preset,t.strength);applyBasic92(d.data,g);applyTone(d.data,g);x.putImageData(d,0,0);
    const s=textStyle124(t.title).style;x.save();x.textAlign='center';x.textBaseline='middle';x.font=(s.bold?'700 ':'400 ')+22+'px '+fontFamily124(s.font);const w=x.measureText('Aa').width+14;if(s.backgroundOpacity){x.globalAlpha=s.backgroundOpacity;x.fillStyle=s.background;drawBox124(x,s,22,80-w/2,30,w,30);x.globalAlpha=1;}x.fillStyle=s.color;drawLetters124(x,s,22,'Aa',80,46,150);x.restore();}}
  function paint(){
    const p=editor?.project(),none=off(),now=p?templateOf127(p):null;for(const b of top.children)b.setAttribute('aria-pressed',String(b.dataset.templates===kind));
    for(const b of tiles.children){b.hidden=kind!=='all'&&template127(b.dataset.template).kind!==kind;b.disabled=none;b.setAttribute('aria-pressed',String(b.dataset.template===now));}clear.hidden=!now;
    // Undo or another project brings its own words along.
    if(p&&p!==own){own=p;const w=templateWords127(p);if(now||w.title||w.end)for(const [i,v] of [[title,w.title],[end,w.end]])if(document.activeElement!==i&&(v||now))i.value=v;}
    const from=clipArt141(false);if(!from||from===art)return;art=from;const picture=new Image();picture.onload=()=>{if(from===art){image=picture;draw();}};picture.onerror=()=>{if(from===art)art='';};picture.src=from;
  }
  return {card,paint};
}
// W127: one page for everything that looks at the video by itself. Each entry leads to the real tool.
const SMART127=[['Make it for me','Suggests a short cut of your videos','media','Make it for me','autoEditPanel'],['Highlights and scenes','Finds scenes, makes an upright short video','media','Make it for me','smartPanel'],['Auto captions','Writes what is said, on this device','text','Auto captions'],['Auto colour','Suggests a colour correction','adjust','Auto colour'],
  ['Cut out','Separates a subject by its colours','clipfx','Cutout'],['Hide something','Covers a face or number plate','clipfx','Overlays','hideAdd135'],['Remove object','Fills a spot from its surroundings','clipfx','Remove object'],['Track and steady','Follows a spot, calms a shaky video','clipfx','Track & steady'],['Enhance','Sharper picture, less noise','clipfx','Enhance']];
function presetCard(editor){
  const card=make('div',{id:'presets112',className:'whole93'}),row=name=>{const r=make('div',{className:'chips91'});r.setAttribute('role','group');r.setAttribute('aria-label',name);return r;};
  const top=row('Preset category'),kinds=row('Preset kind'),tiles=make('div',{className:'tiles93'}),range=make('input',{type:'range',id:'presetStrength112',min:10,max:100,step:10,value:100}),out=make('output'),
    all=make('button',{type:'button',id:'presetAll112',textContent:'Use on all clips'}),note=make('p',{className:'notice',textContent:'A preset sets the sliders under Adjust. You can change each one afterwards.'});
  tiles.setAttribute('role','group');tiles.setAttribute('aria-label','Presets');
  const strength=make('label',{className:'slide93'},'Strength',range,out);card.append(top,kinds,tiles,strength,all,note);
  let category=PRESETS112[0].id,kind=PRESETS112[0].kinds[0].id,shown='',last='',art='',image=null;
  const clip=()=>{const id=editor?.current?.();return id?editor.project().clips.find(c=>c.id===id):null;};
  const off=()=>!clip()||editor.busy()||$('tone').disabled;
  const say=(text,run)=>{if(off())return;try{const next=run();if(next!==editor.project()&&editor.commit(next)!==false&&text)editor.status(text);else if(text&&/all clips/.test(text)&&next===editor.project())editor.status('Every clip has this already.');}catch(e){editor.status(editor.errorText(e));}paint();};
  // No message for one clip: it would lie over the picture that is being compared.
  const set=(p,id,grade)=>{const c=p.clips.find(x=>x.id===id);return GRADE_KEYS112.every(k=>(c.grade[k]??0)===grade[k])?p:editClip(p,id,{grade});};
  const plain=()=>Object.fromEntries(GRADE_KEYS112.map(k=>[k,0]));
  const button=(host,text,data,value,go)=>{const b=make('button',{type:'button',textContent:text});b.dataset[data]=value;b.addEventListener('click',()=>{go();paint();host.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});});host.append(b);return b;};
  for(const c of PRESETS112)button(top,c.name,'category',c.id,()=>{category=c.id;kind=c.kinds[0].id;});
  // On a phone the looks are one more category here, instead of a row of their own above.
  const looks=make('button',{type:'button',id:'looks124',textContent:'Looks'});looks.addEventListener('click',()=>[...document.querySelectorAll('#chips91 button')].find(b=>b.textContent.trim()==='Looks')?.click());top.append(looks);
  function draw(){
    if(!image)return;
    for(const b of tiles.children){const c=b.firstChild,x=c.getContext('2d',{willReadFrequently:true});tileArt(x,image,clip()?.source);if(!b.dataset.preset)continue;
      const d=x.getImageData(0,0,c.width,c.height),g=presetGrade112(b.dataset.preset);applyBasic92(d.data,g);applyTone(d.data,g);x.putImageData(d,0,0);}
  }
  range.addEventListener('input',()=>{out.textContent=range.value+'%';const p=presetOf112(clip()?.grade);if(p&&!off())editor.draft?.(presetGrade112(p.id,Number(range.value)));});
  range.addEventListener('change',()=>{const p=presetOf112(clip()?.grade);if(p)say('',()=>set(editor.project(),clip().id,presetGrade112(p.id,Number(range.value))));});
  all.addEventListener('click',()=>say('Applied to all clips.',()=>{const g=Object.fromEntries(GRADE_KEYS112.map(k=>[k,clip().grade[k]??0]));return editor.project().clips.reduce((p,c)=>set(p,c.id,g),editor.project());}));
  function paint(){
    const c=clip(),now=presetOf112(c?.grade),key=c?c.id+'/'+(now?.id??''):'',blocked=off();
    // The category follows the clip's own preset, but never while someone is looking around.
    if(key!==last){last=key;if(now){category=now.category;kind=now.kind;}}
    const group=PRESETS112.find(x=>x.id===category);
    if(kinds.dataset.for!==category){kinds.dataset.for=category;kinds.replaceChildren();for(const k of group.kinds)button(kinds,k.name,'kind',k.id,()=>{kind=k.id;});}
    if(shown!==category+kind){shown=category+kind;tiles.replaceChildren(...[{id:'',name:'Original'},...group.kinds.find(k=>k.id===kind).presets].map(p=>{const b=make('button',{type:'button',className:'tile93'},make('canvas',{width:160,height:90}),make('span',{textContent:p.name}));b.dataset.preset=p.id;
      b.addEventListener('click',()=>say('',()=>set(editor.project(),clip().id,p.id?presetGrade112(p.id):plain())));return b;}));draw();}
    const untouched=!GRADE_KEYS112.some(k=>c?.grade?.[k]);
    for(const b of top.children)b.setAttribute('aria-pressed',String(b.dataset.category===category));for(const b of kinds.children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
    for(const b of tiles.children){b.setAttribute('aria-pressed',String(b.dataset.preset?b.dataset.preset===now?.id:untouched));b.disabled=blocked;}
    range.disabled=blocked||!now;if(document.activeElement!==range||!now)range.value=String(now?.strength??100);out.textContent=now?range.value+'%':'–';
    all.hidden=(editor?.project().clips.length??0)<2;all.disabled=blocked;
    const from=clipArt141();
    if(!from){art='';return;}if(from===art)return;art=from;const picture=new Image();picture.onload=()=>{if(from===art){image=picture;draw();}};picture.onerror=()=>{if(from===art)art='';};picture.src=from;
  }
  return {card,paint,name:()=>{const c=clip(),p=presetOf112(c?.grade);return p?p.name:GRADE_KEYS112.some(k=>c?.grade?.[k])?'Own values':'None';}};
}
// Light & colour in three short groups, so a phone shows a whole group at once.
const GROUPS112=[['all','All'],['light','Light',['brightness','contrast','exposure']],['tones','Tones',['highlights','shadows','whites','blacks']],['colour','Colour',['saturation','vibrance','warmth','tint']]];
// The six round choices. One slider at a time, large; "More" shows all of them.
function rounds121(groups){
  const row=make('div',{id:'rounds121',className:'rounds121'});row.setAttribute('role','group');row.setAttribute('aria-label','Adjust');
  const line=key=>$(key)?.closest('.grade-slider108');for(const [key] of ROUND121)if(line(key))line(key).dataset.six121='';
  // On a computer all six are in view, so all six look the same.
  const all=window.matchMedia('(min-width:900px)');let one='brightness',last='brightness';
  const pick=key=>{if(key!=='more')last=key;one=key;document.documentElement.dataset.one121=key;groups.pick(key==='more'?'all':'one');for(const [k] of ROUND121)line(k)?.toggleAttribute('data-on121',k===key||all.matches&&key!=='more');for(const b of row.children)b.setAttribute('aria-pressed',String(b.dataset.one===key));};
  for(const [key,name,svg] of [...ROUND121,['more','More','more']]){const b=make('button',{type:'button',innerHTML:'<i>'+icon(svg)+'</i><span>'+name+'</span>'});b.dataset.one=key;b.addEventListener('click',()=>pick(key));row.append(b);}
  pick(one);all.addEventListener('change',()=>pick(one));
  // A dot on a choice says that it is in use.
  const paint=()=>{for(const b of row.children)b.toggleAttribute('data-used',b.dataset.one!=='more'&&Number($(b.dataset.one)?.value)!==0);};
  return {row,pick,paint,all:()=>one==='more',back:()=>pick(last)};
}
function groupRow(){
  const row=make('div',{id:'groups112',className:'chips91'});row.setAttribute('role','group');row.setAttribute('aria-label','Light and colour group');
  for(const [id,,keys] of GROUPS112)for(const key of keys??[]){const line=$(key)?.closest('.grade-slider108');if(line)line.dataset.group112=id;}
  const pick=id=>{document.documentElement.dataset.group112=id;for(const b of row.children)b.setAttribute('aria-pressed',String(b.dataset.group===id));};
  for(const [id,name] of GROUPS112){const b=make('button',{type:'button',textContent:name});b.dataset.group=id;b.addEventListener('click',()=>pick(id));row.append(b);}
  pick('all');return {row,pick};
}
// W122: choose a sticker; the one that is selected on the picture is sized and
// turned here. Dragging it on the picture moves it.
function stickerCard(editor){
  const own=editor?.layers,store=name=>{try{return JSON.parse(localStorage.getItem('sarah.video.stickers.'+name)??'[]');}catch{return [];}},save=(name,list)=>{try{localStorage.setItem('sarah.video.stickers.'+name,JSON.stringify(list));}catch{}};
  const card=make('div',{id:'stickers122',className:'whole93'}),top=make('div',{className:'chips91'}),find=make('input',{type:'search',id:'stickerFind122',placeholder:'Search stickers',autocomplete:'off'}),tiles=make('div',{className:'stickers122'}),none=make('p',{className:'notice',hidden:true});
  top.setAttribute('role','group');top.setAttribute('aria-label','Sticker category');find.setAttribute('aria-label','Search stickers');tiles.setAttribute('role','group');tiles.setAttribute('aria-label','Stickers');none.setAttribute('role','status');
  const range=(id,name,min,max,unit,read,write)=>{const input=make('input',{type:'range',id,min,max,step:1}),out=make('output');
    input.addEventListener('input',()=>{out.textContent=input.value+unit;own?.draft(write(Number(input.value)));});input.addEventListener('change',()=>own?.edit(write(Number(input.value))));
    return {row:make('label',{className:'slide93'},name,input,out),paint(l,blocked){input.disabled=blocked;if(document.activeElement!==input||!input.matches(':active'))input.value=String(Math.round(read(l)));out.textContent=input.value+unit;}};};
  const size=range('stickerSize122','Size',5,100,'%',l=>l.scale*100,v=>({scale:v/100})),turn=range('stickerTurn122','Turn',-180,180,'°',l=>l.rotation,v=>({rotation:v}));
  const act=(id,text,go)=>{const b=make('button',{type:'button',id,textContent:text});b.addEventListener('click',go);return b;};
  const like=act('stickerLike122','Favourite',()=>{const s=chosen();if(!s)return;const now=store('liked');save('liked',now.includes(s.id)?now.filter(x=>x!==s.id):remember122(now,s.id,24));if(group==='liked'&&!store('liked').length)group='shapes';paint();}),
    from=act('stickerFrom122','Start here',()=>{const l=own.selected();if(l)own.edit({start:Math.min(own.time(),l.end-.1)});}),
    until=act('stickerUntil122','End here',()=>{const l=own.selected();if(l)own.edit({end:Math.max(own.time(),l.start+.1)});}),
    remove=act('stickerRemove122','Remove',()=>own.remove());
  const picked=make('div',{id:'stickerPicked122',className:'picked122'}),title=make('b');picked.append(title,size.row,turn.row,make('div',{className:'acts122'},from,until,like,remove));
  card.append(picked,top,find,tiles,none);
  let group='shapes',drawn='';
  const chosen=()=>{const n=own?.selected()?.source.name;return n?STICKERS122.flatMap(g=>g.items).find(s=>stickerFile122(s)===n)??null:null;};
  const list=()=>find.value.trim()?findStickers122(find.value):group==='recent'||group==='liked'?store(group).map(sticker122).filter(Boolean):STICKERS122.find(g=>g.id===group).items;
  find.addEventListener('input',()=>paint());
  // Enter would send the page's form.
  find.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});
  function paint(){
    const l=own?.selected()??null,blocked=!own?.ready();
    picked.hidden=!l||l.source.type.startsWith('video/');
    if(!picked.hidden){const s=chosen();title.textContent=s?.name??l.source.name;size.paint(l,blocked);turn.paint(l,blocked);for(const b of [from,until,like,remove])b.disabled=blocked;like.hidden=!s;like.setAttribute('aria-pressed',String(!!s&&store('liked').includes(s.id)));}
    const groups=[...['recent','liked'].filter(k=>store(k).some(x=>sticker122(x))).map(k=>[k,k==='recent'?'Recent':'Favourites']),...STICKERS122.map(g=>[g.id,g.name])],key=groups.map(g=>g[0]).join();
    if(top.dataset.for!==key){top.dataset.for=key;top.replaceChildren(...groups.map(([id,name])=>{const b=make('button',{type:'button',textContent:name});b.dataset.stickers=id;b.addEventListener('click',()=>{group=id;find.value='';paint();});return b;}));}
    for(const b of top.children)b.setAttribute('aria-pressed',String(!find.value.trim()&&b.dataset.stickers===group));
    const shown=list(),now=shown.map(s=>s.id).join();none.hidden=!!shown.length;none.textContent=shown.length?'':'No sticker found. Try another word, such as sun or birthday.';
    if(drawn!==now){drawn=now;tiles.replaceChildren(...shown.map(s=>{const c=make('canvas',{width:112,height:112}),b=make('button',{type:'button'},c);b.dataset.sticker=s.id;b.setAttribute('aria-label',s.name);b.title=s.name;drawSticker122(c.getContext('2d'),s,112);
      b.addEventListener('click',async()=>{try{if(await own.add(stickerFile122(s),()=>makeSticker122(s))){save('recent',remember122(store('recent'),s.id));paint();card.closest('.sheet91').scrollTop=0;}}catch(e){editor.status(editor.errorText(e));}});return b;}));}
    for(const b of tiles.children)b.disabled=blocked;
  }
  own?.changed(()=>{if(document.documentElement.dataset.tab==='sticker')paint();});
  return {card,paint};
}
// A finger that scrolls over a slider must not change it. On a touch screen the
// slider itself takes no touches (see the styles); its row does, and moves the
// value only once the finger has clearly gone sideways, starting from the value
// it had. A tap or a scroll changes nothing. Keys and screen readers still act
// on the slider itself.
export function calmSliders112(sheet){
  const ready=()=>{for(const r of sheet.querySelectorAll('input[type=range]')){const row=r.closest('.grade-slider108')??r.parentElement;if(!row.classList.contains('calm112'))row.classList.add('calm112');}};
  ready();new MutationObserver(ready).observe(sheet,{childList:true,subtree:true});
  let d=null;
  const tell=(r,type)=>r.dispatchEvent(new Event(type,{bubbles:true})),point=(r,type)=>r.dispatchEvent(new PointerEvent(type,{isPrimary:true}));
  const stop=()=>{const was=d;d=null;if(!was?.on)return;was.range.value=was.first;tell(was.range,'input');point(was.range,'pointercancel');};
  const move=e=>{const r=d.range,min=Number(r.min||0),max=Number(r.max||100),box=r.getBoundingClientRect(),wide=Math.max(1,box.width-16);
    const v=d.touch?d.from+(e.clientX-d.x)/wide*(max-min):min+(e.clientX-box.left-8)/wide*(max-min),old=r.value;r.value=String(Math.min(max,Math.max(min,v)));if(r.value!==old){d.told=true;tell(r,'input');}};
  const start=e=>{d.on=true;d.x=e.clientX;d.first=d.range.value;d.from=Number(d.first);try{sheet.setPointerCapture(d.id);}catch{}point(d.range,'pointerdown');};
  sheet.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||d){stop();return;}if(e.button||e.target.closest('button,input,select,textarea,summary,a'))return;
    const row=e.target.closest('.calm112'),range=[...row?.querySelectorAll('input[type=range]')??[]].find(r=>{const b=r.getBoundingClientRect();return !r.disabled&&b.width&&e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom;});
    if(!range||getComputedStyle(range).pointerEvents!=='none')return;
    d={id:e.pointerId,range,x:e.clientX,y:e.clientY,touch:e.pointerType!=='mouse',on:false,told:false};if(!d.touch){start(e);move(e);}
  });
  sheet.addEventListener('pointermove',e=>{
    if(!d||e.pointerId!==d.id)return;if(d.range.disabled&&!d.told){d=null;return;}
    if(!d.on){const x=Math.abs(e.clientX-d.x),y=Math.abs(e.clientY-d.y);if(y>8&&y*1.5>=x){d=null;return;}if(x<8||x<y*1.5)return;start(e);}
    move(e);
  });
  sheet.addEventListener('pointerup',e=>{if(!d||e.pointerId!==d.id)return;const was=d;d=null;if(was.told)tell(was.range,'change');});
  sheet.addEventListener('pointercancel',e=>{if(e.target!==d?.range&&e.pointerId===d?.id)stop();});
  // The touched row loses the finger when the panel takes it over; only the panel losing it ends a drag.
  sheet.addEventListener('lostpointercapture',e=>{if(e.target===sheet&&e.pointerId===d?.id)stop();});
  window.addEventListener('blur',stop);
}
export function startWorkspace91(editor){
  const main=$('studioMain66'),screen=document.querySelector('.screen'),root=document.documentElement;
  if(!main||!screen||root.dataset.studio==='new')return false;
  root.dataset.studio='new';
  // The old four-way picker hid these panels; the tabs decide now.
  const picker=$('quick-panels');
  if(picker&&!picker.hidden)for(const b of picker.querySelectorAll('button[data-panel]'))$(b.dataset.panel).hidden=false;
  // The export choices sit together on their own screen, the main button last.
  const card=make('div',{id:'exportCard91',className:'exportcard91'},make('h2',{textContent:'Export'}),...[document.querySelector('.export-profile'),$('exportFPS51')?.closest('label'),$('hdrNote93'),$('exportHint'),$('sizeNote99'),$('formatNote98'),$('export'),$('export-panel'),$('result'),$('export51Controls')].filter(Boolean));
  main.append(card,make('div',{id:'home91',className:'home91'},document.querySelector('.back')));
  if(editor?.back&&$('frameHint')){const back=make('button',{id:'backLook93',type:'button',textContent:'Back to the current look'});back.addEventListener('click',()=>editor.back());$('offlinePanel69')?.before(back);}
  words();sliders();
  // W145: the usual speeds are one tap; the list keeps the others.
  const speed145=$('clipSpeed'),pace145=make('div',{id:'pace145',className:'chips91'});
  if(speed145){pace145.setAttribute('role','group');pace145.setAttribute('aria-label','Usual speeds');
    for(const v of ['0.5','1','1.5','2']){const b=make('button',{type:'button',textContent:v+'×'});b.dataset.speed=v;b.addEventListener('click',()=>{if(speed145.disabled||speed145.value===v)return;speed145.value=v;speed145.dispatchEvent(new Event('change',{bubbles:true}));});pace145.append(b);}
    speed145.closest('label').before(pace145);}
  if($('exportProfile')&&$('exportFPS51')&&$('exportSay115')&&editor){const c=exportCard115(editor);card.querySelector('h2').after(c.heads[0],c.sizes,c.heads[1],make('div',{className:'both115'},...[c.rates,c.sound].filter(Boolean)),c.say);if($('exportAudio120'))$('export-panel').before($('exportAudio120'));}
  const whole=wholeCards(editor);main.append(whole.parts.looks,whole.parts.ends);
  // After "Not now" nothing on the empty first screen said that saved projects exist; they are under the menu.
  const kept91=make('button',{id:'savedProjects91',type:'button',className:'saved91',hidden:true}),rows91=$('galleryList93');$('clips').after(kept91);
  const count=()=>{const n=rows91?.children.length??0;kept91.hidden=!n||!!editor?.project().clips.length;kept91.textContent=n===1?'Open your saved project':'Open your saved projects ('+n+')';};
  if(rows91)new MutationObserver(count).observe(rows91,{childList:true});new MutationObserver(count).observe($('clips'),{childList:true});count();
  const presets=presetCard(editor),groups=groupRow(),six=rounds121(groups);main.append(presets.card);const stickers=stickerCard(editor),moving=effectCard(editor),wording=textCard(editor),ready=templateCard(editor),smart=make('div',{id:'smart127',className:'smart127'});atOnce124();main.append(ready.card,smart,stickers.card,moving.card,wording.card);$('grades').before(six.row,groups.row);
  const parts=[['text','Text',[wording.card]],['clipfx','Effects',[moving.card]],['sticker','Stickers',[stickers.card]],['effects','Presets',[presets.card]],['effects','Looks',[whole.parts.looks]],['media','Clips',[kept91]],['media','Templates',[ready.card]],['media','Smart tools',[smart]],['adjust','Light & colour',[six.row,groups.row]],...PARTS(),['clipfx','Fades & transitions',[whole.parts.ends]],...splitPanel($('textPanel'),'text'),...splitPanel($('effects42Panel'),'clipfx')]
    .map(([tab,name,items])=>({tab,name,items:items.filter(Boolean)})).filter(p=>p.items.length);
  // One entry per name, so a tab never lists the same tool twice.
  const byKey=new Map();for(const p of parts){const key=p.tab+'/'+p.name;if(byKey.has(key))byKey.get(key).items.push(...p.items);else byKey.set(key,p);}
  const list=[...byKey.values()];list.forEach((p,i)=>{p.index=i;p.items.forEach(e=>{e.dataset.part91=i;});});
  plain145(); // After the pages are made: they are found by their old headings.
  // Pinned stage: preview, playback, timeline.
  const clip=$('play').closest('.transport'),project=$('projectTransport'),timeline=$('visualTimeline');
  const button=(id,name,svg)=>{const b=make('button',{id,type:'button',className:'tool91',title:name,innerHTML:icon(svg)});b.setAttribute('aria-label',name);return b;};
  const lines=button('stageLine91','Hide timeline','line'),full=button('stageFull91','Full screen preview','full');
  for(const [id,name] of [['undo','Undo'],['redo','Redo']]){const b=$(id);b.innerHTML=icon(id);b.setAttribute('aria-label',name);b.title=name;b.classList.add('tool91');}
  // Timeline zoom steps through the sizes the zoom list offers; both stay in step.
  const zoom=button('zoom91','Timeline zoom','zoom'),sizes=$('visualZoom'),cuts=[['cutPrev91','Previous cut','prev','cutPrevious66'],['cutNext91','Next cut','next','cutNext66']].map(([id,name,svg,from])=>{
    const b=button(id,name,svg),own=$(from);b.classList.add('wide93');b.addEventListener('click',()=>own.click());
    const same=()=>{b.disabled=own.disabled;};same();new MutationObserver(same).observe(own,{attributes:true,attributeFilter:['disabled']});return b;});
  const size=make('span',{className:'zoomsize93'});zoom.append(size);
  const sized=()=>{const v=sizes.value;size.textContent=v==='1'?'':v+'×';zoom.setAttribute('aria-label','Timeline zoom, now '+(v==='1'?'the whole project':v+' times'));zoom.disabled=sizes.disabled;};
  zoom.addEventListener('click',()=>{const all=[...sizes.options].map(o=>o.value);sizes.value=all[(all.indexOf(sizes.value)+1)%all.length];sizes.dispatchEvent(new Event('change',{bubbles:true}));sized();});
  sizes.addEventListener('change',()=>setTimeout(sized));new MutationObserver(sized).observe(sizes,{attributes:true,attributeFilter:['disabled']});
  // Clearing the project puts the size back without an event.
  new MutationObserver(sized).observe($('visualRail'),{attributes:true,attributeFilter:['style']});sized();
  const controls=make('div',{className:'playbar91'},make('div',{className:'plays91'}),...cuts,$('undo'),$('redo'),zoom,lines,full);
  const stage=make('section',{id:'stage91',className:'stage91'},screen,controls);stage.setAttribute('aria-label','Preview and timeline');
  // Timeline tools move to the panel, so only the timeline itself stays pinned.
  const tools=make('div',{id:'timelineTools91',className:'timelinetools91'});
  if(timeline){tools.append(...list.flatMap(p=>p.items).filter(e=>timeline.contains(e)));const plus=button('plus121','Add video or photo','plus');plus.addEventListener('click',()=>pick('media',list.find(p=>p.tab==='media'&&p.name==='Clips')?.index));stage.append(make('div',{className:'line121'},timeline,plus));main.append(tools);}
  // Drag to resize the preview, tap to step through small, normal and large.
  const grip=make('div',{id:'stageGrip91',className:'grip91',tabIndex:0});
  for(const [k,v] of [['role','slider'],['aria-label','Preview size'],['aria-orientation','vertical']])grip.setAttribute(k,v);
  stage.append(grip);
  const chips=make('div',{id:'chips91',className:'chips91'});chips.setAttribute('role','group');chips.setAttribute('aria-label','Tools');
  const status=$('status'),empty=make('p',{id:'empty91',className:'empty91',hidden:true});
  // The selected clip, with the previous and next one a tap away.
  const cardArt=make('span',{className:'cardart91'}),cardText=make('span',{className:'cardtext91'});
  const card91=make('div',{id:'clipCard91',className:'clipcard91'},button('clipPrev91','Previous clip','prev'),cardArt,cardText,button('clipNext91','Next clip','next'));
  const scope=make('p',{id:'scope91',className:'scope91'});
  // The most used actions on a clip, beside its start and end.
  // The same cuts as before, under the names people look for beside Split.
  for(const [id,name] of [['rippleOut62','Keep left part'],['rippleIn62','Keep right part']]){const b=$(id);if(b){b.textContent=name;b.parentElement.append(b);}}
  const quick=make('div',{id:'quick121',className:'quick121'});quick.setAttribute('role','group');quick.setAttribute('aria-label','Clip');
  for(const [name,svg,id] of [['Split','Split','split'],['Speed','Speed',''],['Backwards','Backwards','reverseClip93'],['Delete','Delete','remove']]){
    const own=id?$(id):null;if(id&&!own)continue;const b=make('button',{type:'button',innerHTML:icon(svg)+'<span>'+name+'</span>'});b.dataset.quick=name;
    b.addEventListener('click',()=>{if(own)own.click();else pick('edit',list.find(p=>p.tab==='edit'&&p.name==='Speed')?.index);});
    if(own){const same=()=>{b.disabled=own.matches(':disabled');};same();const watch=new MutationObserver(same);for(const e of [own,own.closest('fieldset')])if(e)watch.observe(e,{attributes:true,attributeFilter:['disabled']});}
    quick.append(b);
  }
  const launch=make('div',{id:'more121',className:'more121'});launch.setAttribute('role','group');launch.setAttribute('aria-label','More tools');
  for(const [name,svg,tab,part] of MORE121){const p=list.find(x=>x.tab===tab&&x.name===part);if(!p)continue;const b=make('button',{type:'button',innerHTML:icon(svg)+'<span>'+name+'</span>'});b.dataset.more=name;b.addEventListener('click',()=>pick(tab,p.index));launch.append(b);}
  smart.append(make('p',{className:'notice',textContent:'These work on this device; nothing is uploaded. They judge light, colour, movement and sound, so check each result. Undo takes it back.'}));
  for(const [name,text,tab,part,target] of SMART127){const p=list.find(x=>x.tab===tab&&x.name===part);if(!p)continue;const no=name==='Auto captions'&&editor?.captions&&!editor.captions(),b=make('button',{type:'button',disabled:!!no},make('b',{textContent:name}),make('span',{textContent:no?'Needs Chrome on a computer; captions can be typed or loaded everywhere':text}));b.dataset.smart=name;
    b.addEventListener('click',()=>{pick(tab,p.index);const e=$(target??'');if(e)e.scrollIntoView({block:'start'});else sheet.scrollTop=0;});smart.append(b);}
  // A thumbnail is a page of its own over the editor; it never touches the edit.
  if(editor?.picture126){const b=make('button',{type:'button',innerHTML:icon('Freeze')+'<span>Thumbnail</span>'});b.dataset.more='Thumbnail';b.addEventListener('click',async()=>{
    if(editor.busy()){editor.status('Wait until the current task is finished.');return;}
    try{(await import('./video-cover.mjs')).openCover126({video:editor.picture126,make,icon,calm:calmSliders112});}catch{editor.status('The thumbnail page could not be loaded. Check your connection and try again.');}});launch.append(b);}
  // Every tool by its place; More has shorter names and pictures of its own for some.
  const tools134=new Map(list.filter(p=>p.name&&!['menu','export'].includes(p.tab)).map(p=>{const own=MORE121.find(m=>m[2]===p.tab&&m[3]===p.name);return [p.tab+'/'+p.name,{index:p.index,tab:p.tab,name:own&&!list.some(x=>x!==p&&x.name===own[0])?own[0]:p.name,svg:own?.[1]??(ICONS[p.tab]?p.tab:'effects')}];}));
  const read134=k=>{try{return kept134(localStorage.getItem('sarah.video.tools.'+k),tools134);}catch{return [];}},keep134=(k,v)=>{try{localStorage.setItem('sarah.video.tools.'+k,JSON.stringify(v));}catch{}};
  const quick134=make('div',{id:'quick134',className:'quick134'}),mark134=make('button',{type:'button',id:'mark134',textContent:'Choose favourites'});mark134.setAttribute('aria-pressed','false');
  const rows134=['liked','recent'].map(k=>{const row=make('div',{className:'more121'}),name=k==='liked'?'Favourites':'Used last';row.setAttribute('role','group');row.setAttribute('aria-label',name);const box=make('section',{},make('h3',{textContent:name}),row);box.dataset.row=k;quick134.append(box);return {k,row,box};});
  // While choosing, every tool is listed and a tap marks it instead of opening it.
  const all134=make('div',{id:'all134',className:'more121',hidden:true});all134.setAttribute('role','group');all134.setAttribute('aria-label','Tools to mark as favourites');let marking134=false;
  const tool134=(k,like)=>{const t=tools134.get(k),b=make('button',{type:'button',innerHTML:icon(t.svg)+'<span></span>'});b.lastChild.textContent=t.name;b.dataset.tool=k;if(like!==undefined)b.setAttribute('aria-pressed',String(like));return b;};
  const paint134=()=>{const liked=read134('liked');for(const {k,row,box} of rows134){const now=(k==='liked'?liked:read134(k).filter(x=>!liked.includes(x)));box.hidden=marking134||!now.length;row.replaceChildren(...now.map(x=>tool134(x)));}
    if(marking134)launch.hidden=true;else if(state.tab==='more')launch.hidden=false;all134.hidden=!marking134;mark134.textContent=marking134?'Done choosing':'Choose favourites';mark134.setAttribute('aria-pressed',String(marking134));if(marking134&&!all134.childElementCount)all134.append(...[...tools134.keys()].map(k=>tool134(k,liked.includes(k))));if(!marking134)all134.replaceChildren();};
  mark134.addEventListener('click',()=>{marking134=!marking134;paint134();});
  all134.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.tool,liked=read134('liked'),had=liked.includes(k);
    if(!had&&liked.length>=8){editor?.status('Eight favourites are the most. Take one away first.');return;}keep134('liked',had?liked.filter(x=>x!==k):[...liked,k]);b.setAttribute('aria-pressed',String(!had));});
  quick134.addEventListener('click',e=>{const k=e.target.closest('button')?.dataset.tool;if(k){const t=tools134.get(k);pick(t.tab,t.index);}});
  // The way to the start pages, first in the menu.
  const start124=make('button',{type:'button',id:'home124',textContent:'Home and all projects',hidden:true});start124.addEventListener('click',()=>editor?.home?.());
  const sheet=make('div',{id:'sheet91',className:'sheet91',tabIndex:-1},empty,start124,chips,quick,card91,quick134,launch,mark134,all134,...main.children);
  const tabs=make('nav',{id:'tabs91',className:'tabs91'});tabs.setAttribute('aria-label','Editing tools');
  for(const [id,name] of TABS91){const b=make('button',{type:'button',innerHTML:icon(id)+'<span>'+name+'</span>'});b.dataset.tab=id;tabs.append(b);}
  // One line on top of every panel: take back, what it is, keep.
  const cancel=button('cancel121','Cancel: take back what was changed here','close'),done=button('done121','Done','done'),name121=make('h2',{id:'panelName121'});
  const reset=make('button',{type:'button',id:'reset144',className:'reset144',textContent:'Reset',hidden:true});reset.setAttribute('aria-label','Reset this tool on this clip');reset.addEventListener('click',()=>editor?.reset?.(state.tab));
  const head=make('div',{id:'panelHead121',className:'panelhead121'},cancel,make('div',{},name121,scope),reset,done);
  main.append(stage,make('div',{className:'panel91'},head,sheet),tabs);
  // Asked once, when the first videos arrive in an empty project.
  const asked=make('section',{id:'shape93',className:'shape93',hidden:true},make('h3',{textContent:'Choose a shape'}));asked.setAttribute('aria-label','Choose a shape');
  const shapes=make('div',{className:'shapes93'}),aspect=$('projectAspect');asked.append(shapes);let wish=null,asking=false;
  const useShape=()=>{if(wish===null||aspect.disabled)return;const value=wish;wish=null;if(!editor?.project().clips.length||aspect.value===value)return;aspect.value=value;aspect.dispatchEvent(new Event('change',{bubbles:true}));};
  for(const [value,name,w,h] of [['source','As filmed',0,0],['9:16','Tall',9,16],['16:9','Wide',16,9],['1:1','Square',1,1],['4:5','Post',4,5]]){
    const mark=make('i',{className:w?'':'any93'});if(w){const k=24/Math.max(w,h);mark.style.width=w*k+'px';mark.style.height=h*k+'px';}
    const b=make('button',{type:'button'},mark,make('span',{textContent:name}));b.dataset.aspect=value;b.setAttribute('aria-label',name+(w?' '+value.replace(':',' by '):''));
    b.addEventListener('click',()=>{asked.hidden=true;wish=value;useShape();rest();});shapes.append(b);
  }
  // Chosen while a clip is still loading: used as soon as that is done.
  if(aspect)new MutationObserver(useShape).observe(aspect,{attributes:true,attributeFilter:['disabled']});
  if(aspect&&editor){
    const ask=()=>{if(!asking||editor.busy()||!editor.project().clips.length)return;asking=false;asked.hidden=!!editor.project().aspect;if(asked.hidden)rest();};
    $('files').addEventListener('change',()=>{asking=!editor.project().clips.length;},true);
    new MutationObserver(ask).observe($('status'),{childList:true,characterData:true,subtree:true});
    // Undoing back to an empty project, or clearing it, takes the question away.
    new MutationObserver(()=>{if(!editor.project().clips.length)asked.hidden=true;}).observe($('clips'),{childList:true});
    sheet.prepend(asked);
  }
  // An empty project offers the first step in the middle of the picture.
  const first=make('button',{id:'addFirst122',type:'button',className:'primary',innerHTML:icon('plus')+'<span>Add video</span>'});first.addEventListener('click',()=>$('files').click());screen.append(first);
  const starting=()=>{const none=!$('clips').querySelector('button');first.hidden=!none;root.toggleAttribute('data-empty122',none);};
  new MutationObserver(starting).observe($('clips'),{childList:true});starting();
  if($('gallery93'))$('gallery93').open=true;
  const menu=button('menu91','Projects and settings','menu');document.querySelector('.top-inner').prepend(menu);
  const heading=document.querySelector('.top h1');if(!/SARAH/.test(heading.textContent))heading.prepend(make('span',{className:'brand91',textContent:'SARAH AI '}));
  // Whether the edit is on this device, always in view. The reason is under Projects.
  const saved=make('span',{id:'saved93',className:'saved93'}),from=$('autosaveState90'),title=make('div',{className:'title93'});heading.replaceWith(title);title.append(heading,saved);
  const mirror=()=>{const t=from?.textContent??'';saved.textContent=/^saving/.test(t)?'Saving…':/^saved/.test(t)?'Saved'+t.slice(5):/^edit saved/.test(t)?'Saved without video':/^not saved/.test(t)?'Not saved':/^off/.test(t)?'Saving is off':'';saved.dataset.warn=String(/^(edit saved|not saved|off)/.test(t));};
  if(from)new MutationObserver(mirror).observe(from,{childList:true,characterData:true,subtree:true});mirror();if($('notices93'))stage.append($('notices93'));
  const open=make('button',{id:'openExport91',type:'button',className:'primary',innerHTML:icon('share')+'<span>Export</span>'});document.querySelector('.top-inner').append(open);
  // Messages appear over the preview instead of taking a line in every tab.
  // Only plain good news leaves by itself; anything else waits for a tap.
  const toast=make('div',{id:'toast91',className:'toast91'}),hush=button('toastClose91','Close message','close');toast.append(status,hush);screen.append(toast);
  let leaving;const tell=()=>{clearTimeout(leaving);const text=status.textContent.trim();toast.hidden=!text||/Keep this page open\.$/.test(text)&&$('reverseJob93')?.hidden===false||$('ready144')&&/^(Rendering every picture with|(Local|Disk) recording ready to save|Disk recording ready|Saving only the sound|Sound ready to save)/.test(text)||/^Choose videos/.test(text)||/^Selected: .{1,300} × \d+\.?$/.test(text); // the clip card already shows what is selected
   
    if(/^(.{0,60}\b(applied|added|removed|duplicated|split|undone|redone|restored|saved)\.?)$/i.test(text)&&!/\b(not|no|cannot|could|fail\w*|error)\b/i.test(text))leaving=setTimeout(()=>{toast.hidden=true;},4000);};
  hush.addEventListener('click',()=>{toast.hidden=true;});if(/^Choose videos/.test(status.textContent.trim()))toast.hidden=true;new MutationObserver(tell).observe(status,{childList:true,characterData:true,subtree:true});
  // Say why sliders are off instead of looking broken.
  const colourNote=make('p',{id:'colourNote91',className:'notice',textContent:'Brightness, contrast and saturation do not work in this browser yet. The tone sliders below do, as a preview.',hidden:true});$('grades').before(colourNote);
  list.find(p=>p.items.includes($('grades')))?.items.push(colourNote);
  const offColour=()=>{colourNote.hidden=!($('grades').disabled&&!$('tone').disabled);};new MutationObserver(offColour).observe($('grades'),{attributes:true,attributeFilter:['disabled']});new MutationObserver(offColour).observe($('tone'),{attributes:true,attributeFilter:['disabled']});
  const slot=controls.firstChild,part=list.find(p=>p.tab==='edit'&&p.name==='Trim');
  const pace=()=>{const s=$('clipSpeed');for(const b of $('pace145')?.children??[]){b.disabled=s.disabled;b.setAttribute('aria-pressed',String(s.value===b.dataset.speed));}};
  const resets=()=>{const t=root.dataset.tab,there=['adjust','effects','clipfx'].includes(t)&&!!editor?.reset;reset.hidden=!there||t==='clipfx'&&root.dataset.page145!=='Effects';const all=t==='adjust'?'Reset all':'Reset';if(reset.textContent!==all)reset.textContent=all;if(there)reset.disabled=!editor.canReset(t);};
  const repaint=()=>{resets();pace();whole.paint();presets.paint();if(root.dataset.tab==='clipfx')moving.paint();if(root.dataset.tab==='text')wording.paint();if(root.dataset.tab==='media')ready.paint();};new MutationObserver(repaint).observe($('undo'),{attributes:true,attributeFilter:['disabled']});new MutationObserver(repaint).observe($('tone'),{attributes:true,attributeFilter:['disabled']});new MutationObserver(repaint).observe($('status'),{childList:true,characterData:true,subtree:true});
  const state={tab:'media',part:{},scroll:{},start:null,filled:false};
  // Side by side, on a computer or a phone held sideways, a panel is always open.
  const beside=window.matchMedia('(min-width:900px),(orientation:landscape) and (max-height:520px)');
  const visible=e=>!e.closest('[hidden]');
  const usable=p=>p.items.some(visible);
  const pressed=()=>[...$('clips').querySelectorAll('button')];
  function show(tab,index){
    state.tab=tab;const own=list.filter(p=>p.tab===tab);if(index!==undefined)state.part[tab]=index;
    // Every tool opens on its first part; More is a page of ways to the others.
    const chosen=tab==='more'?null:own.find(p=>p.index===state.part[tab]&&usable(p))??own.find(usable)??own[0];
    const light=chosen?.name==='Light & colour',single=tab==='adjust'&&light&&!six.all(),trim=tab==='edit'&&chosen?.name==='Trim';
    root.toggleAttribute('data-fold124',tab==='effects'&&chosen?.name==='Presets');
    root.dataset.tab=tab;root.dataset.page145=chosen?.name??'';resets();pace();whole.paint();presets.paint();six.paint();if(tab==='sticker')stickers.paint();if(tab==='media')ready.paint();if(tab==='clipfx')moving.paint();if(tab==='text')wording.paint();
    for(const p of list)for(const e of p.items)e.toggleAttribute('data-off91',p!==chosen);
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.tab===tab&&!resting()));
    menu.setAttribute('aria-pressed',String(tab==='menu'&&!resting()));
    const all=pressed(),at=all.findIndex(b=>b.getAttribute('aria-pressed')==='true'),none=!all.length;
    const names=row145(tab,own.filter(p=>p.name&&usable(p))),back=tab==='adjust'&&!single,key=[tab,none,back,...names.map(p=>p.index)].join();
    if(chips.dataset.for!==key){chips.dataset.for=key;
      chips.replaceChildren(...(back?[Object.assign(button('back91','The six main sliders','prev'),{className:'back91'})]:[]),...(names.some(expert145)?[Object.assign(button('basic145','Back to the main pages','prev'),{className:'back91'})]:[]),...names.map(p=>{const b=make('button',{type:'button'},make('span',{textContent:short145(p.name)}));b.dataset.index=p.index;if(expert145(p))b.dataset.expert='';return b;}),...(names.some(expert145)?[make('button',{type:'button',id:'advanced145',textContent:'Advanced'})]:[]));}
    const deep=!!chosen&&expert145(chosen);for(const b of chips.children)if(chips.querySelector('#advanced145'))b.hidden=b.id==='advanced145'?deep:b.id==='basic145'?!deep:deep!==('expert' in b.dataset);
    // A page that is a single closed heading opens by itself.
    if(deep&&!resting()){const shut=chosen.items.filter(e=>e.matches('details:not(.tip93)')&&visible(e));if(shut.length===1&&!shut[0].dataset.seen145){shut[0].dataset.seen145='';shut[0].open=true;}}
    for(const b of chips.children)if(b.dataset.index)b.setAttribute('aria-pressed',String(Number(b.dataset.index)===chosen?.index));
    const needs=none&&!PLAIN121.includes(tab);
    chips.hidden=needs||single||names.length<2;empty.hidden=!needs;if(needs)empty.textContent='Add a video first. Then these tools work here.';
    quick.hidden=none||!trim;launch.hidden=quick134.hidden=mark134.hidden=tab!=='more';if(tab!=='more')marking134=false;paint134();start124.hidden=tab!=='menu'||!editor?.home;card91.hidden=none||!trim;
    scope.hidden=none||!['clipfx','effects','sticker'].includes(tab);scope.textContent=['Looks','Fades & transitions'].includes(chosen?.name)?'Whole video':'This clip only';
    if(!card91.hidden){const b=all[Math.max(0,at)],art=clipArt141();cardArt.style.backgroundImage=art?'url("'+art+'")':'';
      cardText.replaceChildren(make('b',{textContent:'Clip '+(Math.max(0,at)+1)+' of '+all.length}),make('span',{textContent:b.querySelector('.clip-range')?.textContent??''}));
      $('clipPrev91').disabled=at<1;$('clipNext91').disabled=at<0||at>=all.length-1;}
    name121.textContent=tab==='edit'&&chosen&&!trim?short145(chosen.name):TITLES121[tab]??'';
    // Also after the only clip was deleted here: that is when Cancel matters most.
    cancel.style.visibility=PLAIN121.includes(tab)||none&&!state.start?.clips?.length?'hidden':'';
    const other=!resting()&&(tab==='export'||tab==='menu');open.innerHTML=other?icon('back')+'<span>Back</span>':icon('share')+'<span>Export</span>';
  }
  const resting=()=>root.hasAttribute('data-rest121');
  // No panel: a large picture, the timeline and the tools. An empty project has
  // nothing to show there, so it stays at the place where videos are added.
  function rest(){
    if(!pressed().length){if(state.tab!=='media'||resting())pick('media');return;}
    state.scroll[place91()]=sheet.scrollTop;root.setAttribute('data-rest121','');state.start=null;
    if(['export','menu','media','more'].includes(state.tab))show(state.back??'edit');else show(state.tab);
    refit();
  }
  // Each tool keeps its own scroll position.
  const place91=()=>state.tab+'/'+state.part[state.tab];
  const pick=(tab,index)=>{const before=place91(),used=index===undefined?null:[...tools134].find(([,t])=>t.index===index&&t.tab===tab)?.[0];if(used)keep134('recent',lately134(read134('recent'),used));
    if(!resting())state.scroll[before]=sheet.scrollTop;
    // What Cancel goes back to: the edit as it was when the tool was opened.
    if(PLAIN121.includes(tab))state.start=null;else{if(!state.start||resting()||beside.matches&&tab!==state.tab)state.start=editor?.project()??null;state.back=tab;}
    const was=resting();root.removeAttribute('data-rest121');show(tab,index);if(was)refit();if(before!==place91())sheet.scrollTop=state.scroll[place91()]??0;};
  // A tool always opens at its beginning, not where it was left.
  tabs.addEventListener('click',e=>{const tab=e.target.closest('button')?.dataset.tab;if(!tab)return;delete state.part[tab];if(tab==='adjust')six.back();pick(tab);sheet.scrollTop=0;});
  done.addEventListener('click',()=>{const from=state.tab;if(beside.matches&&!PLAIN121.includes(from)){state.start=editor?.project()??null;editor?.status('Kept.');return;}rest();tabs.querySelector('[data-tab="'+from+'"]')?.focus({preventScroll:true});});
  cancel.addEventListener('click',()=>{
    const from=state.start,tab=state.tab;if(!editor){rest();return;}
    if(editor.busy()){editor.status('Wait until the current task is finished.');return;}
    // One step of Undo, so what was taken back can still be had again.
    if(from&&from!==editor.project()){try{(editor.restore??editor.commit)(from);}catch(e){editor.status(editor.errorText(e));return;}}
    if(beside.matches){state.start=editor.project();return;}
    rest();tabs.querySelector('[data-tab="'+tab+'"]')?.focus({preventScroll:true});
  });
  six.row.addEventListener('click',()=>{show(state.tab);sheet.scrollTop=0;});
  chips.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='advanced145'||b.id==='basic145'){const next=[...chips.children].find(x=>x.dataset.index&&('expert' in x.dataset)===(b.id==='advanced145'));if(next){pick(state.tab,Number(next.dataset.index));sheet.scrollTop=0;chips.scrollLeft=0;chips.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});}return;}if(b.id==='back91'){six.back();pick('adjust',list.find(p=>p.tab==='adjust'&&p.name==='Light & colour')?.index);sheet.scrollTop=0;six.row.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});return;}pick(state.tab,Number(b.dataset.index));chips.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    // On a small phone the chosen tool's own controls come up, below the row of tools.
    if(sheet.clientHeight<200&&!state.scroll[place91()])sheet.scrollTop=chips.offsetTop-sheet.offsetTop;});
  const leave=()=>{if(beside.matches)pick(state.back??(pressed().length?'edit':'media'));else rest();};
  open.addEventListener('click',()=>{if(!resting()&&(state.tab==='export'||state.tab==='menu'))leave();else pick('export');});
  kept91.addEventListener('click',()=>{pick('menu',list.find(p=>p.tab==='menu'&&p.name==='Projects')?.index);if($('gallery93'))$('gallery93').open=true;sheet.scrollTop=0;});
  menu.addEventListener('click',()=>{if(!resting()&&state.tab==='menu')leave();else pick('menu');});
  for(const [id,by] of [['clipPrev91',-1],['clipNext91',1]])$(id).addEventListener('click',()=>{const all=pressed();all[all.findIndex(b=>b.getAttribute('aria-pressed')==='true')+by]?.click();});
  // Layout choices are remembered on this device; they never touch the project.
  const keep=(k,v)=>{try{localStorage.setItem('sarah-studio91-'+k,v);}catch{}},kept=k=>{try{return localStorage.getItem('sarah-studio91-'+k);}catch{return null;}};
  const fold=off=>{stage.toggleAttribute('data-noline',off);const name=off?'Show timeline':'Hide timeline';lines.setAttribute('aria-label',name);lines.title=name;lines.setAttribute('aria-pressed',String(off));refit();};
  // Browser bars on a phone held sideways leave too little height for the timeline as well. It folds away
  // there, one tap brings it back, and the choice made for an upright phone stays as it was.
  const low=window.matchMedia('(orientation:landscape) and (max-height:300px)'),usual=()=>fold(low.matches||kept('line')==='0');
  low.addEventListener('change',usual);
  lines.addEventListener('click',()=>{const off=!stage.hasAttribute('data-noline');if(!low.matches)keep('line',off?'0':'1');fold(off);});
  const room=()=>Math.max(120,innerHeight-(stage.offsetHeight-screen.offsetHeight)-stage.getBoundingClientRect().top-(tabs.offsetHeight||40)-120);
  const resize=(px,save=true)=>{const h=Math.round(Math.min(room(),Math.max(72,px)));stage.style.setProperty('--want91',h+'px');stage.dataset.sized='';grip.setAttribute('aria-valuemin','72');grip.setAttribute('aria-valuemax',String(Math.round(room())));grip.setAttribute('aria-valuenow',String(h));grip.setAttribute('aria-valuetext',h+' pixels high');if(save)keep('height',h);};
  // Announce actionable resize bounds even when the automatic preview is outside them.
  // Its actual measured height is conveyed separately without storing a custom size.
  const normalGrip=()=>{const h=screen.offsetHeight,max=Math.round(room());grip.setAttribute('aria-valuemin','72');grip.setAttribute('aria-valuemax',String(max));grip.setAttribute('aria-valuenow',String(Math.min(max,Math.max(72,h))));grip.setAttribute('aria-valuetext','Normal, '+h+' pixels high');};
  // Turning the phone or a smaller window must not push the tools off the page. The chosen size is remembered.
  function refit(){if(drag)cancelGrip({pointerId:drag.id});if(stage.hasAttribute('data-full')||resting())return;if(!('sized' in stage.dataset)){normalGrip();return;}const own=Number(kept('height'));resize(stage.dataset.step==='large'?room():own||screen.offsetHeight,false);}
  let turned=0;window.addEventListener('resize',()=>{if(drag)cancelGrip({pointerId:drag.id});cancelAnimationFrame(turned);turned=requestAnimationFrame(refit);});
  const normal=()=>{delete stage.dataset.sized;stage.style.removeProperty('--want91');keep('height','');normalGrip();};
  const step=()=>{const now=stage.dataset.step;if(now==='large'){stage.dataset.step='small';resize(96);}else if(now==='small'){delete stage.dataset.step;normal();}else{stage.dataset.step='large';resize(room());}};
  let drag=null;
  const gripAria=['aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext'];
  grip.addEventListener('pointerdown',e=>{
    if(drag||e.button||e.isPrimary===false)return;
    drag={id:e.pointerId,y:e.clientY,h:screen.offsetHeight,moved:false,sized:stage.dataset.sized,step:stage.dataset.step,want:stage.style.getPropertyValue('--want91'),aria:gripAria.map(k=>grip.getAttribute(k))};
    try{grip.setPointerCapture(e.pointerId);}catch{drag=null;}
  });
  grip.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const by=e.clientY-drag.y;if(!drag.moved&&Math.abs(by)<5)return;drag.moved=true;delete stage.dataset.step;resize(drag.h+by,false);});
  grip.addEventListener('pointerup',e=>{if(!drag||e.pointerId!==drag.id)return;const moved=drag.moved;drag=null;if(moved)keep('height',screen.offsetHeight);else step();});
  const cancelGrip=e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const previous=drag;drag=null;if(!previous.moved)return;
    for(const key of ['sized','step']){if(previous[key]===undefined)delete stage.dataset[key];else stage.dataset[key]=previous[key];}
    if(previous.want)stage.style.setProperty('--want91',previous.want);else stage.style.removeProperty('--want91');
    // The automatic preview may have changed aspect while the custom drag was active.
    if(previous.sized===undefined)normalGrip();
    else gripAria.forEach((key,i)=>{const v=previous.aria[i];if(v===null)grip.removeAttribute(key);else grip.setAttribute(key,v);});
  };
  grip.addEventListener('pointercancel',cancelGrip);
  grip.addEventListener('lostpointercapture',cancelGrip);
  grip.addEventListener('keydown',e=>{if(drag)return;if(e.key==='Home'||e.key==='End'){e.preventDefault();delete stage.dataset.step;resize(e.key==='Home'?72:room());return;}const by={ArrowDown:24,ArrowRight:24,ArrowUp:-24,ArrowLeft:-24}[e.key];if(by){e.preventDefault();delete stage.dataset.step;resize(Math.min(room(),Math.max(72,screen.offsetHeight))+by);}else if(e.key==='Enter'||e.key===' '){e.preventDefault();step();}});
  // Works on iPhone too, where only a video element may use the system's own full screen.
  const setFull=on=>{if(drag)cancelGrip({pointerId:drag.id});stage.toggleAttribute('data-full',on);root.toggleAttribute('data-full91',on);const name=on?'Close full screen':'Full screen preview';full.setAttribute('aria-label',name);full.title=name;full.setAttribute('aria-pressed',String(on));if(!on)refit();};
  full.addEventListener('click',()=>setFull(!stage.hasAttribute('data-full')));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&stage.hasAttribute('data-full')){setFull(false);full.focus();}});
  // One playback row: the whole project when it has several clips, else the clip.
  function place(){
    const many=!!project&&!project.hidden,main=many?project:clip;
    if(slot.firstElementChild!==main)slot.replaceChildren(main);
    if(many&&clip.parentElement!==part.items[0].parentElement){part.items[0].before(clip);clip.dataset.part91=part.index;}
    if(!many){delete clip.dataset.part91;clip.removeAttribute('data-off91');}
    if(many&&!part.items.includes(clip))part.items.push(clip);else if(!many&&part.items.includes(clip))part.items.splice(part.items.indexOf(clip),1);
  }
  const canvas=$('preview');
  function shape(){const r=canvas.width/Math.max(1,canvas.height),ratio=r.toFixed(4),changed=stage.style.getPropertyValue('--ratio91')!==ratio;stage.style.setProperty('--ratio91',ratio);stage.dataset.shape=r<.95?'tall':r>1.05?'wide':'square';if(changed&&!('sized' in stage.dataset)&&!stage.hasAttribute('data-full'))normalGrip();}
  for(const b of [$('play'),$('playProject')]){const paint=()=>{const on=/pause|stop/i.test(b.textContent);b.dataset.playing=String(on);};new MutationObserver(paint).observe(b,{childList:true,characterData:true,subtree:true});paint();}
  let queued=false;const refresh=()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;place();const has=pressed().length>0,first=has!==state.filled;state.filled=has;
    // The first video, or an opened project, leads to the picture; an emptied one back to adding,
    // unless it was emptied inside a tool, where Cancel can still take that back.
    if(first&&has&&!asking&&asked.hidden)rest();else if(first&&!has&&(resting()||!state.start?.clips?.length))rest();else show(state.tab);});};
  const watch=new MutationObserver(refresh);for(const e of new Set([project,...list.flatMap(p=>p.items),$('textPanel'),$('effects42Panel')]))if(e)watch.observe(e,{attributes:true,attributeFilter:['hidden']});
  beside.addEventListener('change',refresh);for(const [k] of ROUND121)$(k)?.addEventListener('change',()=>six.paint());
  watch.observe($('clips'),{childList:true,subtree:true,attributes:true,attributeFilter:['aria-pressed']});
  if($('visualTrack'))watch.observe($('visualTrack'),{childList:true,subtree:true,attributes:true,attributeFilter:['style']});
  $('clipSpeed').addEventListener('change',refresh);
  new MutationObserver(shape).observe(canvas,{attributes:true,attributeFilter:['width','height']});
  calmSliders112(sheet);shape();place();show('media');usual();if(Number(kept('height'))>=72)resize(Number(kept('height')),false);else normal();
  return true;
}
