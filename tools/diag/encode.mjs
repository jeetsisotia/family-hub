// Diagnosis only: which pictures reach the saved file from the exact renderer.
import {createRequire} from 'node:module';import http from 'node:http';import {spawnSync} from 'node:child_process';import {mkdtemp,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
const {webkit}=createRequire(import.meta.url)('playwright'),dir=await mkdtemp(join(tmpdir(),'enc-'));
const srv=http.createServer(async(q,r)=>{const n=q.url.slice(1);if(!n.startsWith('video-'))return r.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><body>');r.writeHead(200,{'Content-Type':'text/javascript'}).end(await readFile(new URL('../../web/'+n,import.meta.url)));});await new Promise(o=>srv.listen(0,'127.0.0.1',o));
const b=await webkit.launch();
for(const way of ['module','plain','cpu','cpu-noput','gpu-put'])try{
 const p=await b.newPage();await p.goto('http://127.0.0.1:'+srv.address().port);
 const work=p.evaluate(async way=>{
  const m=await import('/video-offline-export.mjs'),plan={width:320,height:180,fps:30,duration:1,videoBitrate:4e6,segments:[{clip:{start:0,end:1},speed:1,sourceStart:0,sourceEnd:1,projectStart:0,projectEnd:1}]};
  const src=document.createElement('canvas');src.width=320;src.height=180;const x=src.getContext('2d'),COL=['#ff0000','#0000ff','#7f007f','#404040','#808080'];
  const paint=()=>COL.forEach((c,i)=>{x.fillStyle=c;x.fillRect(i*64,0,64,180);});
  const c2=document.createElement('canvas');c2.width=320;c2.height=180;const g=c2.getContext('2d',way==='gpu-put'?{}:{willReadFrequently:true});
  class Frame extends VideoFrame{constructor(canvas,o){if(way!=='module'){paint();canvas=src;if(way!=='plain'){g.drawImage(src,0,0);if(way!=='cpu-noput'){const d=g.getImageData(0,0,320,180);g.putImageData(d,0,0);}canvas=c2;}}super(canvas,o);}}
  const lighter=await m.readsLighter93();
  const r=await m.encodeOffline52(plan,{format:'mp4',hardware:'no-preference',signal:new AbortController().signal,draw:async()=>{paint();return src;},Frame:way==='module'?VideoFrame:Frame});
  return {lighter,b64:btoa([...new Uint8Array(await r.blob.arrayBuffer())].map(v=>String.fromCharCode(v)).join(''))};
 },way);
 const r=await Promise.race([work,new Promise((_,n)=>setTimeout(()=>n(Error('hung 40 s')),40000))]);
 const f=join(dir,way+'.mp4');await writeFile(f,Buffer.from(r.b64,'base64'));
 for(const t of ['0','0.5'])console.log('ENC',way,'lighter',r.lighter,t,[0,1,2,3,4].map(i=>[...spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss',t,'-i',f,'-frames:v','1','-vf',`format=rgb24,crop=1:1:${i*64+32}:90`,'-f','rawvideo','-']).stdout].join('/')).join('  '));
 await p.close();
}catch(e){console.log('ENC',way,String(e).slice(0,250));}
process.exit(0);
