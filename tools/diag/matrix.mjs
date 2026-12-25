// Which colour formula does the encoder use, per size, and does the browser say so?
import {createServer} from 'node:http';import {createRequire} from 'node:module';import {writeFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
const pw=createRequire(process.cwd()+'/x.js')('playwright'),name=process.env.VIDEO_ENGINE||'webkit';
const srv=createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<!doctype html><p>x');});await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const b=await pw[name].launch(),p=await b.newPage();await p.goto('http://127.0.0.1:'+srv.address().port);
for(const [w,h] of [[360,640],[640,360],[540,960],[720,1280],[1280,720],[1080,1920],[2160,3840]])for(const codec of name==='webkit'?['avc1.640033']:['vp8']){
 const out=await p.evaluate(async([w,h,codec])=>{try{
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');const cols=['#ff0000','#00ff00','#0000ff'];cols.forEach((k,i)=>{x.fillStyle=k;x.fillRect(Math.floor(i*w/3),0,Math.ceil(w/3),h);});
  const parts=[];let said='none',desc=null,fail='';const e=new VideoEncoder({error:q=>fail=String(q),output:(k,m)=>{const a=new Uint8Array(k.byteLength);k.copyTo(a);parts.push([k,a]);if(m?.decoderConfig){desc=m.decoderConfig;said=JSON.stringify(m.decoderConfig.colorSpace?.toJSON?.()??m.decoderConfig.colorSpace??null);}}});
  const cfg={codec,width:w,height:h,bitrate:8e6,framerate:30};if(codec[0]==='a')cfg.avc={format:'avc'};e.configure(cfg);
  const f=new VideoFrame(c,{timestamp:0,duration:33333}),frame=JSON.stringify([f.format,f.colorSpace?.toJSON?.()]);e.encode(f,{keyFrame:true});f.close();await e.flush();
  const got=[];const d=new VideoDecoder({error:q=>fail+=' dec '+q,output:v=>got.push(v)});d.configure({...desc,codec});d.decode(parts[0][0]);await d.flush();
  const v=got[0],buf=new Uint8Array(v.allocationSize()),lay=await v.copyTo(buf),Y=[1,3,5].map(i=>buf[lay[0].offset+Math.floor(h/2)*lay[0].stride+Math.floor(i*w/6)]);
  const dd=desc?.description?[...new Uint8Array(desc.description.buffer??desc.description,desc.description.byteOffset??0,desc.description.byteLength)]:[];
  return {said,frame,decoded:JSON.stringify([v.format,v.colorSpace?.toJSON?.()]),Y,fail,avcc:dd,data:[...parts[0][1]]};}catch(q){return {err:String(q)};}},[w,h,codec]);
 let raw='';if(out.avcc?.length){const a=out.avcc,nal=[];let i=6,n=a[5]&31;const get=()=>{const l=a[i]*256+a[i+1];nal.push(0,0,0,1,...a.slice(i+2,i+2+l));i+=2+l;};while(n--)get();n=a[i++];while(n--)get();for(let k=0;k<out.data.length;){const l=out.data.slice(k,k+4).reduce((s,v)=>s*256+v,0);nal.push(0,0,0,1);for(const v of out.data.slice(k+4,k+4+l))nal.push(v);k+=4+l;}writeFileSync('m.h264',Buffer.from(nal));const y=spawnSync('ffmpeg',['-v','error','-i','m.h264','-frames:v','1','-pix_fmt','yuv420p','-f','rawvideo','-'],{maxBuffer:1e8}).stdout;raw=[1,3,5].map(i=>y[Math.floor(h/2)*w+Math.floor(i*w/6)]).join();}
 console.log('MAT',name,w+'x'+h,codec,'said',out.said,'frame',out.frame,'decoded',out.decoded,'Y browser',out.Y?.join(),'Y ffmpeg',raw,out.fail||'',out.err||'');
}
console.log('MAT expected Y for red,green,blue: SD formula 81,145,41; HD formula 63,173,32');await b.close();srv.close();
