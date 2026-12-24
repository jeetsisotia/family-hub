// On-device facts the Studio's export depends on. Reports what happened; it never decides that a release is accepted.
const $=id=>document.getElementById(id),report={commit:$('commit').textContent,agent:navigator.userAgent,when:new Date().toISOString(),results:[]};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const limit=(p,ms)=>{let t;return Promise.race([p,new Promise((_,n)=>{t=setTimeout(()=>n(Error('no answer in '+ms/1000+' s')),ms);})]).finally(()=>clearTimeout(t));};
async function step(name,work){
  let ok=false,detail='';try{({ok,detail}=await limit(work(),40000));}catch(e){detail=String(e?.message??e);}
  report.results.push({name,ok,detail});const li=document.createElement('li');li.textContent=(ok?'OK: ':'Not OK: ')+name+(detail?' ('+detail+')':'');$('list').append(li);
}
const canvas=()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');return {c,draw(i){g.fillStyle='hsl('+i*4%360+' 80% 50%)';g.fillRect(0,0,640,360);g.fillStyle='#fff';g.fillRect(i*5%600,160,40,40);}};};
const VIDEO={codec:'avc1.42001f',width:640,height:360,bitrate:2e6,framerate:30,avc:{format:'avc'}},AUDIO={codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:128000};
async function frames(){
  if(typeof VideoEncoder!=='function')return {ok:false,detail:'video encoder missing'};
  if(!(await VideoEncoder.isConfigSupported(VIDEO)).supported)return {ok:false,detail:'H.264 not supported'};
  const at=[];let failed=null;const enc=new VideoEncoder({output:c=>at.push(c.timestamp),error:e=>failed=e});enc.configure(VIDEO);
  const s=canvas(),start=performance.now();
  for(let i=0;i<180&&!failed;i++){s.draw(i);const f=new VideoFrame(s.c,{timestamp:Math.round(i*1e6/30),duration:33333});enc.encode(f,{keyFrame:i%60===0});f.close();while(enc.encodeQueueSize>6&&!failed)await wait(4);}
  if(failed)throw failed;await enc.flush();enc.close();at.sort((a,b)=>a-b);
  return {ok:at.length===180&&at.every((t,i)=>t===Math.round(i*1e6/30)),detail:at.length+' of 180 frames, '+Math.round(performance.now()-start)+' ms'};
}
async function sound(){
  if(typeof AudioEncoder!=='function'||typeof AudioData!=='function')return {ok:false,detail:'audio encoder missing'};
  if(!(await AudioEncoder.isConfigSupported(AUDIO)).supported)return {ok:false,detail:'AAC not supported'};
  let n=0,failed=null;const enc=new AudioEncoder({output:()=>n++,error:e=>failed=e});enc.configure(AUDIO);
  for(let b=0;b<47;b++){const d=new Float32Array(2048);for(let i=0;i<1024;i++)d[i]=d[i+1024]=.2*Math.sin((b*1024+i)*2*Math.PI*440/48000);const a=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:1024,numberOfChannels:2,timestamp:Math.round(b*1024e6/48000),data:d});enc.encode(a);a.close();}
  await enc.flush();if(failed)throw failed;enc.close();return {ok:n>=47,detail:n+' packets'};
}
async function live(){
  if(typeof MediaRecorder!=='function')return {ok:false,detail:'recorder missing'};
  const type=['video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));if(!type)return {ok:false,detail:'no format'};
  const s=canvas();s.draw(0);const stream=s.c.captureStream(30),rec=new MediaRecorder(stream,{mimeType:type}),parts=[];rec.ondataavailable=e=>parts.push(e.data);
  const stopped=new Promise(r=>rec.onstop=r);rec.start();const t0=performance.now();let i=0;
  await new Promise(r=>{const go=()=>{s.draw(++i);performance.now()-t0<3000?requestAnimationFrame(go):r();};go();});rec.stop();await stopped;stream.getTracks().forEach(t=>t.stop());
  const url=URL.createObjectURL(new Blob(parts,{type})),v=document.createElement('video');v.muted=v.playsInline=true;
  try{await new Promise((r,n)=>{v.onloadedmetadata=r;v.onerror=()=>n(Error('recording could not be opened'));v.src=url;v.load();});return {ok:Number.isFinite(v.duration)&&Math.abs(v.duration-3)<.35,detail:type+', '+v.duration.toFixed(2)+' s for 3 s'};}finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url);}
}
$('run').onclick=async()=>{
  $('run').disabled=true;$('list').replaceChildren();report.results=[];
  await step('Frame-exact video encoding',frames);await step('Sound encoding',sound);await step('Real-time recording length',live);
  await step('Temporary storage',async()=>{const d=await navigator.storage.getDirectory(),n='check-'+Date.now(),f=await d.getFileHandle(n,{create:true});await d.removeEntry(n);return {ok:!!f,detail:''};});
  await step('Offline support',async()=>({ok:'serviceWorker' in navigator,detail:''}));
  await step('Share sheet for videos',async()=>({ok:!!navigator.canShare?.({files:[new File(['x'],'x.mp4',{type:'video/mp4'})]}),detail:''}));
  globalThis.__report=report;$('share').disabled=false;$('run').disabled=false;$('run').textContent='Run again';
};
$('share').onclick=async()=>{const text=JSON.stringify(report,null,1);try{if(navigator.share)await navigator.share({title:'Video Studio phone check',text});else{await navigator.clipboard.writeText(text);$('share').textContent='Copied';}}catch(e){if(e?.name!=='AbortError')prompt('Copy the result',text);}};
