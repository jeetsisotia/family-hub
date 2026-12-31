// W127: templates. One tap gives a whole video colours, a way of changing between
// clips, a beginning and an end, and words for both. It only uses settings the editor
// already has, so preview, saving, undo and older projects need nothing new.
import {editClip,setTextCue,removeTextCue,clipSpeed} from './video-editor-core.mjs';
import {GRADE_KEYS112,presetGrade112,presetOf112} from './video-presets.mjs';
import {setWholeVideo93,wholeVideo93,WHOLE93} from './video-whole.mjs';
import {textStyle124} from './video-text-styles.mjs';
const make=(id,name,kind,preset,strength,style,dissolve,title,end,fade=.5)=>Object.freeze({id,name,kind,preset,strength,style,dissolve,title,end,fade});
export const TEMPLATE_KINDS127=Object.freeze([['all','All'],['travel','Travel'],['family','Family'],['social','Social'],['calm','Calm']]);
export const TEMPLATES127=Object.freeze([
  make('trip','Trip','travel','sea',80,'slide',.5,'poster','small'),
  make('hills','Hills','travel','forest',80,'blend',.8,'film','small',1),
  make('sunset','Sunset','travel','sunset',70,'zoom',.6,'gold','quote'),
  make('birthday','Birthday','family','party',70,'zoom',.4,'comic','candy'),
  make('wedding','Wedding','family','dream',60,'blend',1,'hand','film',1.5),
  make('home','At home','family','home',70,'blend',.5,'note','small'),
  make('reel','Reel','social','vivid',70,'rise',.3,'bold','label',0),
  make('news','Report','social','clear',80,'wipe',.4,'news','label',.3),
  make('food','Food','social','food',90,'slide',.4,'label','note',.3),
  make('memory','Memory','calm','old-photo',80,'blend',1,'hand','quote',1.5),
  make('mono','Black & white','calm','mono',100,'blend',.8,'film','small',1),
  make('night','City night','calm','night',90,'wipe',.5,'neon','glass')
]);
export const template127=id=>TEMPLATES127.find(t=>t.id===id)??null;
const MARK='template-',seconds=c=>(c.end-c.start)/clipSpeed(c),words=v=>String(v??'').replace(/\s+/g,' ').trim().slice(0,80);
const cueOf=(p,part)=>{for(const c of p.clips)for(const q of c.textCues??[])if(q.id.startsWith(MARK+part))return {clip:c,q};return null;};
export function templateWords127(p){return {title:cueOf(p,'title')?.q.text??'',end:cueOf(p,'end')?.q.text??''};}
function takeWords(p){let next=p;for(const c of p.clips)for(const q of c.textCues??[])if(q.id.startsWith(MARK))next=removeTextCue(next,c.id,q.id);return next;}
// Colours set by hand stay; colours from a preset or untouched ones are the template's to change.
const free=c=>!GRADE_KEYS112.some(k=>c.grade?.[k])||!!presetOf112(c.grade);
function paintClips(p,grade){return p.clips.filter(free).reduce((n,c)=>GRADE_KEYS112.every(k=>(c.grade[k]??0)===grade[k])?n:editClip(n,c.id,{grade}),p);}
export function applyTemplate127(p,id,{title='',end='',newId}){
  const t=template127(id);if(!t)throw new Error('Unknown template.');if(!p.clips.length)throw new Error('Add a video first.');
  let next=paintClips(takeWords(p),presetGrade112(t.preset,t.strength));const notes=[],kept=p.clips.filter(c=>!free(c)).length;
  if(kept)notes.push(kept+(kept===1?' clip keeps':' clips keep')+' the colours you set.');
  const first=next.clips[0],last=next.clips.at(-1),shortest=Math.min(...next.clips.map(seconds)),fade=Math.round(Math.min(t.fade,seconds(first)/4,seconds(last)/4)*10)/10;
  next=setWholeVideo93(next,{fadeIn:fade,fadeOut:fade});
  // Short clips get a short change or a plain cut.
  if(next.clips.length>1){const long=Math.round(Math.min(t.dissolve,shortest/3)*10)/10;
    try{next=setWholeVideo93(next,long>=.2?{dissolve:long,style:t.style}:{dissolve:0});if(long<.2)notes.push('The clips are too short for a change between them.');}
    catch{notes.push('The change between clips does not fit these clips and was left out.');}}
  const say=(part,text,style)=>{
    const c=part==='title'?next.clips[0]:next.clips.at(-1),v=clipSpeed(c),room=seconds(c),long=Math.min(part==='title'?3:2.5,room*(next.clips.length===1&&words(title)&&words(end)?.45:.9)),s=textStyle124(style),from=part==='title'?Math.min(.2,room*.05):room-long-Math.min(.1,room*.05);
    const start=c.start+from*v,q={id:MARK+part+'-'+newId(),kind:'title',text,start,end:Math.min(c.end,start+long*v),style:{...s.style},...(s.motion?{motion:{...s.motion}}:{})};
    next=setTextCue(next,c.id,q);};
  if(words(title))say('title',words(title),t.title);if(words(end))say('end',words(end),t.end);
  return {project:next,notes};
}
// Back to plain: only what a template sets.
export function clearTemplate127(p){
  if(!p.clips.length)return p;let next=paintClips(takeWords(p),Object.fromEntries(GRADE_KEYS112.map(k=>[k,0])));
  next=setWholeVideo93(next,{fadeIn:0,fadeOut:0,...(next.clips.length>1?{dissolve:0}:{})});return next;
}
// The template a project shows, read from its settings: nothing extra is stored.
export function templateOf127(p){
  if(!p.clips.length)return null;const w=wholeVideo93(p),g=p.clips.map(c=>presetOf112(c.grade)).find(Boolean),near=TEMPLATES127.filter(t=>g&&presetGradeSame(t,p));
  // A preset chosen by hand is not a template: something else of it has to be there too.
  const marked=!!(cueOf(p,'title')||cueOf(p,'end')||w.fadeIn||w.fadeOut||w.dissolve);
  return near.find(t=>(marked||!t.fade)&&(p.clips.length===1||!w.dissolve||w.style===t.style||w.style===WHOLE93.style&&t.style==='blend'))?.id??null;
}
const presetGradeSame=(t,p)=>{const g=presetGrade112(t.preset,t.strength);return p.clips.filter(free).length>0&&p.clips.filter(free).every(c=>GRADE_KEYS112.every(k=>(c.grade[k]??0)===g[k]));};
