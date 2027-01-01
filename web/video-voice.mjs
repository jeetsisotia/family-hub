// W118: records a voice while the video plays. The same file runs in two places:
// in the audio thread, where it only hands the samples over, and in the page.
// Nothing leaves the device; the microphone is closed as soon as a take ends.
if(typeof registerProcessor==='function')registerProcessor('voice118',class extends AudioWorkletProcessor{
  constructor(){super();this.part=new Float32Array(2048);this.used=0;this.open=true;this.port.onmessage=()=>{this.open=false;this.port.postMessage({part:this.part.slice(0,this.used),last:true});};}
  process([input]){
    if(!this.open)return false;const one=input?.[0];if(!one)return true;
    if(this.used===0)this.at=currentTime;
    this.part.set(one,this.used);this.used+=one.length;
    if(this.used===this.part.length){const part=this.part;this.part=new Float32Array(2048);this.used=0;this.port.postMessage({part,at:this.at},[part.buffer]);}
    return true;
  }
});
export const VOICE118=Object.freeze({seconds:420,shortest:.5});
export const voiceHere118=()=>!!globalThis.navigator?.mediaDevices?.getUserMedia&&typeof (globalThis.AudioContext??globalThis.webkitAudioContext)==='function'&&typeof globalThis.AudioWorkletNode==='function';
export function voiceProblem118(e){
  if(e?.name==='NotAllowedError'||e?.name==='SecurityError')return 'The microphone is not allowed for this page. Allow it in the browser settings for this site, then try again.';
  if(e?.name==='NotFoundError'||e?.name==='OverconstrainedError')return 'No microphone was found.';
  if(e?.name==='NotReadableError')return 'The microphone is in use by another app. Close it and try again.';
  if(e?.name==='NotSupportedError'||e?.name==='TypeError')return 'This browser cannot record a voice here. Try a current Safari, Chrome or Edge.';
  return e?.message||'The microphone could not be opened.';
}
// hear: the video's own sound plays too, so the browser has to keep it out.
export async function openVoice118({hear=false,signal,onEnded=()=>{}}={}){
  const check=()=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError');};
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:hear,noiseSuppression:true,autoGainControl:true}});
  let context=null,node=null,input=null,closed=false;
  const parts=[],marks=[];let count=0,first=null,level=0,last=null;
  const close=()=>{if(closed)return;closed=true;for(const t of stream.getTracks()){t.onended=null;t.stop();}try{input?.disconnect();node?.disconnect();}catch{}void context?.close().catch(()=>{});};
  try{
    check();const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;context=new Audio();
    await context.audioWorklet.addModule(import.meta.url);if(context.state!=='running')await context.resume();check();
    input=context.createMediaStreamSource(stream);node=new AudioWorkletNode(context,'voice118',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});
    const limit=(VOICE118.seconds+30)*context.sampleRate;
    node.port.onmessage=({data})=>{
      const part=data.part;first??=data.at??null;let top=0;
      if(count<limit){const own=new Int16Array(part.length);for(let i=0;i<part.length;i++){const v=Math.max(-1,Math.min(1,part[i]));own[i]=Math.round(v*32767);top=Math.max(top,Math.abs(v));}parts.push(own);count+=own.length;}
      level=top;if(data.last)last?.();
    };
    // The output of the node is silent; being connected keeps it running.
    input.connect(node);node.connect(context.destination);
    for(const t of stream.getAudioTracks())t.onended=onEnded;
    const latency=Math.min(.2,Math.max(0,Number(stream.getAudioTracks()[0]?.getSettings?.().latency)||0));
    return {rate:context.sampleRate,latency,get level(){return level;},get running(){return first!==null;},close,
      // The place in the video that is on the screen at this moment.
      mark(project){if(first!==null)marks.push({at:context.currentTime-first,project});},
      async stop(){
        await new Promise(done=>{last=done;setTimeout(done,500);node.port.postMessage('stop');});close();
        const pcm=new Int16Array(count);let at=0;for(const p of parts){pcm.set(p,at);at+=p.length;}parts.length=0;return {pcm,marks,rate:context.sampleRate,latency};
      }};
  }catch(e){close();throw e;}
}
const middle=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1];};
// The recording runs on while the preview waits for its next clip. Those pauses
// are taken out where nobody speaks, so each word stays beside its picture and
// no word is cut.
export function placeVoice118({pcm,rate,marks,latency=0},from,to){
  if(marks.length<3||!(to>from))throw new Error('Nothing was recorded.');
  const lags=marks.map((m,i)=>({project:m.project,lag:middle(marks.slice(Math.max(0,i-4),i+5).map(x=>x.at-x.project))+latency}));
  const block=Math.round(rate/100),loud=new Float32Array(Math.floor(pcm.length/block));
  for(let b=0;b<loud.length;b++){let sum=0;for(let i=b*block;i<(b+1)*block;i++)sum+=(pcm[i]/32768)**2;loud[b]=Math.sqrt(sum/block);}
  const floor=[...loud].sort((a,b)=>a-b)[Math.floor(loud.length*.15)]??0,quiet=Math.min(.02,Math.max(.002,floor*2.5));
  const total=Math.round((to-from)*rate),out=new Int16Array(total);let lag=Math.round(lags[0].lag*rate),k=0,moved=0,most=0;
  for(let at=0;at<total;at+=block){
    const project=from+at/rate;while(k+1<lags.length&&lags[k+1].project<=project)k++;
    const want=Math.round(lags[k].lag*rate),calm=p=>(loud[Math.floor(p/block)]??0)<=quiet;
    for(let n=0;n<100&&want-lag>=2*block&&calm(at+Math.round(from*rate)+lag)&&calm(at+Math.round(from*rate)+lag+block);n++){lag+=block;moved+=block;}
    if(lag-want>=2*block&&calm(at+Math.round(from*rate)+lag)){lag-=block;moved+=block;}
    most=Math.max(most,Math.abs(want-lag));
    const src=at+Math.round(from*rate)+lag,end=Math.min(block,total-at);for(let i=0;i<end;i++)out[at+i]=pcm[src+i]??0;
  }
  return {pcm:out,moved:moved/rate,most:most/rate};
}
export function wav118(pcm,rate){
  const head=new DataView(new ArrayBuffer(44)),tag=(at,s)=>{for(let i=0;i<4;i++)head.setUint8(at+i,s.charCodeAt(i));};
  tag(0,'RIFF');head.setUint32(4,36+pcm.length*2,true);tag(8,'WAVE');tag(12,'fmt ');head.setUint32(16,16,true);head.setUint16(20,1,true);head.setUint16(22,1,true);head.setUint32(24,rate,true);head.setUint32(28,rate*2,true);head.setUint16(32,2,true);head.setUint16(34,16,true);tag(36,'data');head.setUint32(40,pcm.length*2,true);
  // Every phone and computer in use stores numbers in the order of the file.
  return new Blob([head,pcm],{type:'audio/wav'});
}
