// Diagnostic only, not part of a release: can a page see and repair a wrong picture after a jump? Plain video, no Studio code.
import {createServer} from 'node:http';import {spawnSync} from 'node:child_process';import {createRequire} from 'node:module';
const pw=createRequire(import.meta.url)('playwright'),clip=process.argv[2],N=Number(process.argv[3]??40);
const bars=[...Array(8)].map((_,k)=>"drawbox=x="+k*80+":y=0:w=80:h=360:color=white:t=fill:enable='mod(floor(n/"+2**k+"),2)'").join(',');
const f=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=6','-f','lavfi','-i','sine=440:d=6','-vf',bars,'-c:v','libx264','-g','60','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]);if(f.status)throw Error(String(f.stderr));
const server=createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end('<input type=file><video playsinline width=320></video>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await pw.webkit.launch();
for(const way of ['same instant','after the pause event','100 ms after the pause']){
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);await page.setInputFiles('input',clip);
 await page.evaluate(()=>{const v=document.querySelector('video');v.src=URL.createObjectURL(document.querySelector('input').files[0]);return new Promise(r=>{v.onloadeddata=r;});});await page.waitForTimeout(500);let wrong=0;const lines=[];
 for(let n=0;n<N;n++){const to=[1,2.5,.5,4,3.2,1.7,4.4,.8][n%8];
  const r=await page.evaluate(async([way,to])=>{const v=document.querySelector('video'),wait=ms=>new Promise(r=>setTimeout(r,ms)),t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d',{willReadFrequently:true});
   const read=()=>{g.drawImage(v,0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;};
   v.currentTime=0;await wait(200);await v.play();await wait(700);const cb=[];let T=0;const f=(now,m)=>{if(T)cb.push([Math.round(performance.now()-T),Math.round(m.mediaTime*30)]);v.requestVideoFrameCallback(f);};v.requestVideoFrameCallback(f);
   if(way==='same instant')v.pause();else{const p=new Promise(r=>v.addEventListener('pause',r,{once:true}));v.pause();await p;if(way.startsWith('100'))await wait(100);}
   T=performance.now();v.currentTime=to;let seeked=0;v.addEventListener('seeked',()=>{seeked=Math.round(performance.now()-T);},{once:true});await wait(900);
   const want=Math.floor(to*30+1e-3),off=read()-want,calls=cb.slice();if(!off)return null;
   const fix={};for(const [name,d] of [['same time',0],['+1 ms',.001],['+10 ms',.01]]){cb.length=0;v.currentTime=to+d;await wait(500);fix[name]=[read()-want,cb.length];}
   return {to,off,seeked,calls,fix};},[way,to]);
  if(r){wrong++;lines.push(JSON.stringify(r));}
  else if(n<2)lines.push('right');}
 console.log('ENGINE',way,'wrong',wrong,'of',N);for(const l of lines)console.log('ENGINE  ',l);await page.close();}
await browser.close();server.close();
