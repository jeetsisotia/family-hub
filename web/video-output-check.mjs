// Checks a finished file against what was asked for, before it is offered.
// A sound track that exists can still be silent, cut short or too quiet, and a
// recording can hold far fewer pictures than its name says. No network, no
// storage; works on decoded samples and picture times that the caller supplies.
export const OUTPUT_CHECK93=Object.freeze({window:.05,heard:-50,silent:-60,lostSeconds:.2,levelDb:3,maxSeconds:1801,frameShare:.95});
const FLOOR=-120,L=OUTPUT_CHECK93,db=p=>p>1e-12?10*Math.log10(p):FLOOR;
const bad=m=>{throw new Error('Sound check: '+m);};
// Loudness of each 50 ms, louder channel, in dB of full scale.
export function envelope93(buffer){
  const {sampleRate:rate,length,numberOfChannels:n}=buffer??{};
  if(!Number.isFinite(rate)||rate<8000||rate>192000||!Number.isSafeInteger(length)||length<1||!Number.isInteger(n)||n<1||n>8||length/rate>L.maxSeconds)bad('the sound could not be read.');
  const count=Math.ceil(length/rate/L.window),out=new Float32Array(count).fill(FLOOR);
  for(let c=0;c<n;c++){
    const d=buffer.getChannelData(c);if(d.length!==length)bad('the sound could not be read.');
    for(let w=0;w<count;w++){
      const a=Math.round(w*L.window*rate),b=Math.min(length,Math.round((w+1)*L.window*rate));if(b<=a)continue;
      let sum=0;for(let i=a;i<b;i++)sum+=d[i]*d[i];
      if(!Number.isFinite(sum))bad('the sound has invalid samples.');
      out[w]=Math.max(out[w],db(sum/(b-a)));
    }
  }
  return out;
}
// Loudest window next to w, so a cut on a window edge or a small encoder delay
// is not taken for a loss.
const near=(e,w)=>{let m=FLOOR;for(let i=Math.max(0,w-1);i<=Math.min(e.length-1,w+1);i++)m=Math.max(m,e[i]);return m;};
// wanted: envelope of the mix that was meant to be saved. got: envelope of the
// saved file after decoding. Returns {ok,reason,at,lost,levelDb,heard}.
export function compareSound93(wanted,got){
  if(!wanted?.length||!got)bad('nothing to compare.');
  let heard=0,run=0,longest=0,at=null,lost=0;const diffs=[];
  for(let w=0;w<wanted.length;w++){
    if(wanted[w]<=L.heard){run=0;continue;}
    heard++;const g=near(got,w);
    if(g<L.silent||g<wanted[w]-30){lost++;run++;if(run>longest){longest=run;at=(w-run+1)*L.window;}}
    else{run=0;if(got[w]!==undefined)diffs.push(got[w]-wanted[w]);}
  }
  // Nothing audible was asked for: a quiet file is then correct.
  const base={heard:heard*L.window,lost:lost*L.window,levelDb:null,at:null};
  if(!heard)return {...base,ok:true,reason:''};
  if(lost===heard)return {...base,ok:false,at,reason:'The saved video would have no sound.'};
  if(longest*L.window>=L.lostSeconds-1e-9)return {...base,ok:false,at,reason:'The sound would drop out at '+at.toFixed(1)+' s.'};
  diffs.sort((a,b)=>a-b);const levelDb=diffs[diffs.length>>1];
  if(Math.abs(levelDb)>L.levelDb)return {...base,levelDb,ok:false,reason:'The sound would be much '+(levelDb<0?'quieter':'louder')+' than your edit.'};
  return {...base,levelDb,ok:true,reason:''};
}
// Picture times read from the file itself. A slot counts once however many
// pictures fall in it, so repeated times cannot hide missing ones.
export function trueFrameRate93(times,{duration,fps}){
  if(!Array.isArray(times)||!Number.isFinite(duration)||duration<=0||!Number.isFinite(fps)||fps<1||fps>240)throw new Error('Picture check: nothing to compare.');
  const wanted=Math.max(1,Math.round(duration*fps)),slots=new Set();
  for(const t of times)if(Number.isFinite(t)){const s=Math.round(t*fps);if(s>=0&&s<wanted)slots.add(s);}
  const share=slots.size/wanted,rate=slots.size/duration,ok=share>=L.frameShare;
  return {ok,wanted,found:slots.size,rate,reason:ok?'':'You asked for '+fps+' pictures a second. This device managed about '+Math.floor(rate)+'.'};
}
