// Diagnostic only, not part of a release: can a page see and repair a wrong picture after a jump? Plain video, no Studio code.
import {createServer} from 'node:http';import {spawnSync} from 'node:child_process';import {createRequire} from 'node:module';
const pw=createRequire(import.meta.url)('playwright'),clip=process.argv[2],N=Number(process.argv[3]??40);
const bars=[...Array(8)].map((_,k)=>"drawbox=x="+k*80+":y=0:w=80:h=360:color=white:t=fill:enable='mod(floor(n/"+2**k+"),2)'").join(',');
const f=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=6','-f','lavfi','-i','sine=440:d=6','-vf',bars,'-c:v','libx264','-g','60','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]);if(f.status)throw Error(String(f.stderr));
const server=createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end('<input type=file><video playsinline width=320></video>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await pw.webkit.launch();
for(const away of [.5,-.5]){
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);await page.setInputFiles('input',clip);
 await page.evaluate(()=>{const v=document.querySelector('video');v.src=URL.createObjectURL(document.querySelector('input').files[0]);return new Promise(r=>{v.onloadeddata=r;});});await page.waitForTimeout(500);const sum={jumps:0,wrongAtFirst:0,wrongAtEnd:0,needless:0,missed:0},lines=[];
 for(let n=0;n<N;n++){const to=[1,2.5,.5,4,3.2,1.7,4.4,.8][n%8];
  const r=await page.evaluate(async([to,away])=>{const v=document.querySelector('video'),wait=ms=>new Promise(r=>setTimeout(r,ms)),t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d',{willReadFrequently:true});
   const read=()=>{g.drawImage(v,0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;};
   let last=null;const f=(now,m)=>{last=m.mediaTime;v.requestVideoFrameCallback(f);};
   v.currentTime=0;await wait(200);await v.play();v.requestVideoFrameCallback(f);await wait(700);
   const jump=async x=>{last=null;const T=performance.now(),d=new Promise(r=>v.addEventListener('seeked',r,{once:true}));v.currentTime=x;await d;while(performance.now()-T<2000&&(last===null||Math.abs(last-x)>.05)){if(performance.now()-T>300&&!v.seeking&&performance.now()-T>300)break;await wait(15);}return last!==null&&Math.abs(last-x)<=.05;};
   const want=Math.floor(to*30+1e-3);v.pause();const T=performance.now();let good=await jump(to);const first=[read()-want,good,Math.round(performance.now()-T)],steps=[];
   for(let k=0;k<3&&!good;k++){await jump(to+away);good=await jump(to);steps.push([read()-want,good]);}
   await wait(400);return {to,first,steps,end:read()-want,ms:Math.round(performance.now()-T-400)};},[to,away]);
  sum.jumps++;if(r.first[0]){sum.wrongAtFirst++;if(r.first[1])sum.missed++;}else if(!r.first[1])sum.needless++;if(r.end)sum.wrongAtEnd++;if(r.steps.length||r.first[0])lines.push(JSON.stringify(r));}
 console.log('REPAIR away',away,JSON.stringify(sum));for(const l of lines)console.log('REPAIR  ',l);await page.close();}
await browser.close();server.close();
