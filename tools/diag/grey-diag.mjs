// Diagnosis only: where does Safari's engine turn grey 64 into 72?
import {createRequire} from 'node:module';import http from 'node:http';import {spawnSync} from 'node:child_process';import {mkdtemp,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const dir=await mkdtemp(join(tmpdir(),'grey-')),GREYS=[0,32,64,128,192,255];
const ff=(a,o={})=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error',...a],{maxBuffer:1<<28,...o});if(r.status!==0)console.log('FFMPEG',String(r.stderr).slice(0,300));return r.stdout;};
const bars=GREYS.map((v,i)=>`drawbox=x=${i*100}:y=0:w=100:h=360:color=0x${v.toString(16).padStart(2,'0').repeat(3)}:t=fill`).join(',');
const files={};
for(const [name,tags,vf] of [['untagged',[],''],['bt709',['-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv'],',scale=out_color_matrix=bt709'],['bt601',['-colorspace','smpte170m','-color_primaries','smpte170m','-color_trc','smpte170m','-color_range','tv'],''],['srgb',['-colorspace','bt709','-color_primaries','bt709','-color_trc','iec61966-2-1','-color_range','tv'],',scale=out_color_matrix=bt709']]){
 files[name]=join(dir,name+'.mp4');ff(['-y','-f','lavfi','-i','color=c=black:s=600x360:r=30:d=1,format=rgb24,'+bars+vf,'-c:v','libx264','-bf','0','-pix_fmt','yuv420p',...tags,'-movflags','+faststart',files[name]]);}
const read=(args)=>{const o=ff([...args,'-frames:v','1','-vf','format=rgb24','-f','rawvideo','-']);return GREYS.map((_,i)=>o[(180*600+i*100+50)*3]);};
const lum=(args)=>{const o=ff([...args,'-frames:v','1','-pix_fmt','yuv420p','-f','rawvideo','-']);return GREYS.map((_,i)=>o[180*600+i*100+50]);};
for(const n in files)console.log('FILE',n,'rgb',read(['-i',files[n]]).join(),'Y',lum(['-i',files[n]]).join());
const srv=http.createServer((q,r)=>r.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><body>'));await new Promise(o=>srv.listen(0,'127.0.0.1',o));
for(const [name,launch] of [['WebKit',()=>webkit.launch()],['Chrome',()=>chromium.launch(process.platform==='darwin'?{channel:'chrome'}:{})]]){
 const b=await launch(),p=await b.newPage();await p.goto('http://127.0.0.1:'+srv.address().port);
 await p.evaluate(G=>{window.G=G;window.row=x=>{const d=x.getImageData(0,180,600,1).data;return G.map((_,i)=>d[(i*100+50)*4]);};
  window.show=async b64=>{const v=document.createElement('video');v.muted=true;v.playsInline=true;v.width=600;document.body.append(v);v.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:'video/mp4'}));await new Promise((o,n)=>{v.oncanplay=o;v.onerror=()=>n(Error('video '+v.error?.code));v.load();});v.currentTime=.5;await new Promise(o=>v.onseeked=o);await new Promise(o=>setTimeout(o,300));return v;};
  window.canvas=(o)=>{const c=document.createElement('canvas');c.width=600;c.height=360;return [c,c.getContext('2d',o)];};
  window.encode=async(make,codec='avc1.64001e')=>{const parts=[];let cs=null,err=null;const e=new VideoEncoder({output:(k,m)=>{if(m?.decoderConfig?.colorSpace)cs=m.decoderConfig.colorSpace.toJSON?.()??m.decoderConfig.colorSpace;const d=new Uint8Array(k.byteLength);k.copyTo(d);parts.push(...d);},error:x=>err=String(x)});
   e.configure({codec,width:600,height:360,bitrate:4e6,framerate:30,avc:{format:'annexb'}});let info;for(let i=0;i<5;i++){const f=make(Math.round(i*33333));info={format:f.format,cs:f.colorSpace?.toJSON?.()};e.encode(f,{keyFrame:i===0});f.close();}await e.flush();return {parts,cs,err,info};};
 },GREYS);
 for(const n in files)try{console.log(name,'DECODE',n,JSON.stringify(await p.evaluate(async b64=>{const v=await show(b64),out={};{const [c,x]=canvas();x.drawImage(v,0,0,600,360);out.canvas=row(x);}
   try{const f=new VideoFrame(v);out.frame={format:f.format,cs:f.colorSpace.toJSON()};const [c,x]=canvas();x.drawImage(f,0,0,600,360);out.viaFrame=row(x);f.close();}catch(e){out.frame=String(e);}
   try{const m=await createImageBitmap(v,{colorSpaceConversion:'none'});const [c,x]=canvas();x.drawImage(m,0,0,600,360);out.bitmapNone=row(x);}catch(e){out.bitmapNone=String(e);}return out;},(await readFile(files[n])).toString('base64'))));}catch(e){console.log(name,'DECODE',n,String(e).slice(0,200));}
 const ways={canvas:()=>encode(t=>{const [c,x]=canvas();G.forEach((v,i)=>{x.fillStyle=`rgb(${v},${v},${v})`;x.fillRect(i*100,0,100,360);});return new VideoFrame(c,{timestamp:t});}),
  opaque:()=>encode(t=>{const [c,x]=canvas({alpha:false});G.forEach((v,i)=>{x.fillStyle=`rgb(${v},${v},${v})`;x.fillRect(i*100,0,100,360);});return new VideoFrame(c,{timestamp:t});}),
  rgba709:()=>encode(t=>{const d=new Uint8Array(600*360*4);for(let y=0;y<360;y++)for(let x=0;x<600;x++){const v=G[Math.floor(x/100)],o=(y*600+x)*4;d[o]=d[o+1]=d[o+2]=v;d[o+3]=255;}return new VideoFrame(d,{format:'RGBX',codedWidth:600,codedHeight:360,timestamp:t,colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'rgb',fullRange:true}});}),
  i420:()=>encode(t=>{const d=new Uint8Array(600*360*3/2).fill(128);for(let y=0;y<360;y++)for(let x=0;x<600;x++)d[y*600+x]=Math.round(16+G[Math.floor(x/100)]*219/255);return new VideoFrame(d,{format:'I420',codedWidth:600,codedHeight:360,timestamp:t,colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}});})};
 for(const w in ways)try{const r=await p.evaluate(`(${ways[w]})()`);const f=join(dir,name+w+'.h264');await writeFile(f,Buffer.from(r.parts));const pr=spawnSync('ffprobe',['-v','error','-show_entries','stream=color_range,color_space,color_transfer,color_primaries','-of','csv=p=0',f]).stdout.toString().trim();
  const mp4=join(dir,name+w+'.mp4');ff(['-y','-r','30','-i',f,'-c','copy',mp4]);let shown='';try{shown=JSON.stringify(await p.evaluate(async b64=>{const v=await show(b64);const [c,x]=canvas();x.drawImage(v,0,0,600,360);return row(x);},(await readFile(mp4)).toString('base64')));}catch(e){shown=String(e).slice(0,100);}
  console.log(name,'ENCODE',w,'Y',lum(['-i',f]).join(),'rgb',read(['-i',f]).join(),'tags',pr,'played back',shown,JSON.stringify([r.info,r.cs,r.err]));}catch(e){console.log(name,'ENCODE',w,String(e).slice(0,200));}
 await Promise.race([b.close(),new Promise(o=>setTimeout(o,5000))]);
}
process.exit(0);
