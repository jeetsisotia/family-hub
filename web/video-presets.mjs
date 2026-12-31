// Ready-made corrections, sorted by category and kind. A preset only sets the
// eleven Light & colour sliders of a clip, so the preview, saving, older
// projects and undo need nothing new, and every value can be changed afterwards.
import {BASIC_KEYS,TONE_KEYS} from './video-editor-core.mjs';
export const GRADE_KEYS112=Object.freeze([...BASIC_KEYS,...TONE_KEYS]);
const kind=(id,name,...presets)=>({id,name,presets:presets.map(([id,name,grade])=>({id,name,grade}))});
export const PRESETS112=[
  {id:'natural',name:'Natural',kinds:[
    kind('daily','Everyday',['fresh','Fresh',{exposure:6,contrast:6,shadows:12,vibrance:22}],['clear','Clear',{contrast:12,highlights:-14,shadows:10,whites:12,vibrance:12}],['bright','Bright',{exposure:16,highlights:-20,shadows:22,vibrance:14}]),
    kind('people','People',['glow','Soft glow',{exposure:9,contrast:-6,highlights:-12,shadows:16,warmth:10,vibrance:8}],['warm-skin','Warm skin',{exposure:5,shadows:10,warmth:20,tint:5,vibrance:10}],['cool-skin','Even skin',{contrast:-4,shadows:14,warmth:-10,tint:6,vibrance:-8}]),
    kind('fix','Quick fix',['too-dark','Too dark',{exposure:30,highlights:-18,shadows:34,vibrance:8}],['too-bright','Too bright',{exposure:-20,highlights:-34,whites:-16,contrast:6}],['too-yellow','Too yellow',{warmth:-34,tint:4,vibrance:6}])]},
  {id:'film',name:'Film',kinds:[
    kind('warm','Warm',['golden','Golden',{contrast:8,highlights:-10,warmth:34,vibrance:18}],['amber','Amber',{exposure:-4,contrast:12,blacks:8,warmth:48,tint:6,saturation:-8}],['honey','Honey',{exposure:7,shadows:14,warmth:26,tint:-6,vibrance:12}]),
    kind('cool','Cool',['steel','Steel',{contrast:14,shadows:-8,warmth:-26,saturation:-18}],['ice','Ice',{exposure:8,highlights:8,warmth:-40,vibrance:-10}],['teal','Teal',{contrast:10,shadows:6,warmth:-18,tint:-20,vibrance:16}]),
    kind('faded','Faded',['matte','Matte',{contrast:-14,blacks:34,highlights:-14,saturation:-14}],['old-photo','Old photo',{contrast:-8,blacks:28,warmth:30,saturation:-26}],['pastel','Pastel',{exposure:12,contrast:-20,blacks:18,vibrance:18,tint:8}])]},
  {id:'places',name:'Places',kinds:[
    kind('nature','Nature',['forest','Forest',{contrast:8,shadows:12,tint:-14,vibrance:28}],['sea','Sea',{exposure:5,highlights:-12,warmth:-18,vibrance:30}],['sunset','Sunset',{exposure:-6,contrast:10,warmth:40,tint:12,vibrance:26}]),
    kind('city','City',['night','Night',{exposure:10,contrast:14,highlights:-26,shadows:18,warmth:-14,vibrance:16}],['street','Street',{contrast:22,shadows:-10,blacks:-12,saturation:-20}],['neon','Neon',{contrast:16,highlights:-10,tint:24,warmth:-20,vibrance:44}]),
    kind('indoor','Indoor',['home','Home',{exposure:12,shadows:20,warmth:-14,vibrance:10}],['food','Food',{exposure:8,contrast:8,warmth:14,vibrance:34}],['party','Party',{contrast:12,shadows:14,tint:10,vibrance:36}])]},
  {id:'mood',name:'Mood',kinds:[
    kind('strong','Strong',['bold','Bold',{contrast:24,vibrance:34}],['drama','Drama',{exposure:-8,contrast:30,highlights:-16,blacks:-14,saturation:-12}],['vivid','Vivid',{contrast:12,whites:10,saturation:24,vibrance:20}]),
    kind('dark','Dark',['moody','Moody',{exposure:-16,contrast:10,shadows:-14,saturation:-22,warmth:-8}],['ember','Ember',{exposure:-14,contrast:16,shadows:-10,warmth:36}],['midnight','Midnight',{exposure:-24,contrast:12,warmth:-38,saturation:-14}]),
    kind('soft','Soft',['dream','Dream',{exposure:14,contrast:-18,highlights:10,shadows:20,tint:10}],['calm','Calm',{contrast:-12,highlights:-16,shadows:12,saturation:-16,warmth:8}],['airy','Airy',{exposure:20,contrast:-10,shadows:26,blacks:12,saturation:-10}])]},
  {id:'mono',name:'Black & white',kinds:[
    kind('classic','Classic',['mono','Classic',{saturation:-100,contrast:10}],['silver','Silver',{saturation:-100,exposure:8,highlights:-12,shadows:10}],['paper','Paper',{saturation:-100,contrast:-10,blacks:24}]),
    kind('bold-mono','High contrast',['ink','Ink',{saturation:-100,contrast:38,blacks:-20}],['noir','Noir',{saturation:-100,exposure:-14,contrast:32,shadows:-16}],['chalk','Chalk',{saturation:-100,exposure:16,contrast:26,whites:14}]),
    kind('tinted','Tinted',['sepia','Sepia',{saturation:-100,contrast:6,warmth:44,tint:6}],['blue-mono','Blue',{saturation:-100,contrast:8,warmth:-40}],['rose-mono','Rose',{saturation:-100,contrast:4,warmth:16,tint:26}])]}
];
export const ALL112=PRESETS112.flatMap(c=>c.kinds.flatMap(k=>k.presets.map(p=>({...p,category:c.id,kind:k.id}))));
// All eleven values, so that a new preset never keeps a rest of the last one.
export function presetGrade112(id,strength=100){
  const p=ALL112.find(x=>x.id===id);if(!p)throw new Error('Unknown preset.');
  if(!Number.isInteger(strength)||strength<10||strength>100||strength%10)throw new Error('Choose a strength from 10 to 100.');
  return Object.fromEntries(GRADE_KEYS112.map(k=>[k,Math.round((p.grade[k]??0)*strength/100)+0]));
}
// Which preset a clip shows, read from its values: nothing extra is stored.
export function presetOf112(grade){
  const now=GRADE_KEYS112.map(k=>grade?.[k]??0);if(!now.some(Boolean))return null;
  for(let strength=100;strength>=10;strength-=10)for(const p of ALL112)
    if(GRADE_KEYS112.every((k,i)=>Math.round((p.grade[k]??0)*strength/100)===now[i]))return {id:p.id,name:p.name,category:p.category,kind:p.kind,strength};
  return null;
}
