// Settings for the whole video, kept in the clips themselves so that preview,
// saving and export need nothing new. A clip whose value was changed by hand
// differs from the rest and keeps its own; one call is one undo step.
import * as core from './video-editor-core.mjs';
export const WHOLE93=Object.freeze({look:'none',mix:1,vignette:0,grain:0,dissolve:0,style:'blend',fadeIn:0,fadeOut:0});
const read={
  look:c=>c.effects42?.color47?.look??'none',mix:c=>c.effects42?.color47?.mix??1,
  vignette:c=>c.effects42?.color48?.vignette.amount??0,grain:c=>c.effects42?.color48?.grain.amount??0,
  dissolve:c=>c.visualEffects?.dissolve??0,style:c=>core.joinStyle119(c)
};
// The value most clips share. On a tie the untouched value wins.
function shared(clips,key){
  const count=new Map();for(const c of clips){const v=read[key](c);count.set(v,(count.get(v)??0)+1);}
  let best=WHOLE93[key],most=count.get(best)??0;for(const [v,n] of count)if(n>most){best=v;most=n;}
  return best;
}
const scope=(p,key)=>key==='dissolve'?p.clips.slice(1):key==='style'?p.clips.slice(1).filter(read.dissolve):key==='mix'?p.clips.filter(c=>read.look(c)!=='none'):p.clips;
export function wholeVideo93(p){
  const out={own:0};if(!p.clips.length)return {...WHOLE93,own:0};
  const own=new Set();
  for(const key of Object.keys(read)){const clips=scope(p,key);out[key]=shared(clips,key);for(const c of clips){const v=read[key](c);if(v!==out[key]&&v!==WHOLE93[key])own.add(c.id);}}
  out.fadeIn=p.clips[0].visualEffects?.fadeIn??0;out.fadeOut=p.clips.at(-1).visualEffects?.fadeOut??0;out.own=own.size;return out;
}
export function setWholeVideo93(p,patch){
  if(!patch||Object.keys(patch).some(k=>!Object.hasOwn(WHOLE93,k)))throw new Error('Unknown setting for the whole video.');
  if(!p.clips.length)throw new Error('Add a video first.');
  let next=p;
  // A way of changing needs its length first.
  for(const [key,value] of Object.entries(patch).sort(([a],[b])=>(a==='style')-(b==='style'))){
    if(key==='fadeIn'){next=core.editVisualEffects(next,next.clips[0].id,{fadeIn:value});continue;}
    if(key==='fadeOut'){next=core.editVisualEffects(next,next.clips.at(-1).id,{fadeOut:value});continue;}
    const clips=scope(next,key),now=shared(clips,key);
    for(const {id} of clips){
      const c=next.clips.find(x=>x.id===id),old=read[key](c);if(old===value||old!==now&&old!==WHOLE93[key])continue;
      if(key==='dissolve'||key==='style'){next=core.editVisualEffects(next,id,{[key]:value});continue;}
      if(key==='look'||key==='mix'){
        const v={...(c.effects42?.color47??core.COLOR47_DEFAULT),[key]:value},plain=v.look==='none'&&!v.lut&&v.gain.every(n=>n===1)&&v.offset.every(n=>n===0);
        next=core.setClipTools(next,id,{color47:plain?null:v});continue;
      }
      const base=c.effects42?.color48??core.COLOR48_DEFAULT,v={...base,[key]:{...base[key],amount:value}};
      next=core.setClipTools(next,id,{color48:JSON.stringify(v)===JSON.stringify(core.COLOR48_DEFAULT)?null:v});
    }
  }
  return next;
}
