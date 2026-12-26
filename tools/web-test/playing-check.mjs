// Diagnostic only, not part of a release: does the preview move while the video plays?
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const pw=createRequire(import.meta.url)('playwright'),dir=process.argv[2],clip=process.argv[3],engine='webkit';
if(spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d=4','-f','lavfi','-i','sine=440:d=4','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]).status!==0)throw Error('no clip');
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);const b=await readFile(dir+'/web/'+n);r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});await new Promise(k=>server.listen(0,'127.0.0.1',k));
const browser=await pw[engine].launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
const mode=process.argv[4];
for(let n=0;n<Number(process.env.PAGES||8);n++){
 const page=await browser.newPage({viewport:{width:390,height:664},isMobile:true,hasTouch:true});await page.goto('http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new');await page.waitForSelector('#stage91');
 await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
 if(mode!=='plain'){await page.evaluate(()=>{for(const [id,v] of [['#contrast','35'],['#saturation','-60']]){const e=document.querySelector(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));}});await page.waitForTimeout(500);}
 if(mode==='comparing'){await page.evaluate(()=>document.querySelector('#beforeAfter93').click());await page.waitForTimeout(400);}
 const r=await page.evaluate(async()=>{
  const v=document.querySelector('#player'),t=document.createElement('canvas');t.width=32;t.height=18;const g=t.getContext('2d',{willReadFrequently:true}),sum=()=>{g.drawImage(document.querySelector('#preview'),0,0,32,18);return g.getImageData(0,0,32,18).data.reduce((n,q)=>(n*31+q)>>>0,0);};
  const drift=[];const f=(now,m)=>{drift.push(Math.round((v.currentTime-m.mediaTime)*1000));v.requestVideoFrameCallback(f);};v.requestVideoFrameCallback(f);
  let last=sum(),at=[],clock=null;const T=performance.now();document.querySelector('#play').click();
  while(performance.now()-T<3600){await new Promise(r=>setTimeout(r,40));const now=Math.round(performance.now()-T);if(clock===null&&v.currentTime>.02)clock=now;if(v.paused&&now>500)break;const q=sum();if(q!==last){last=q;at.push(now);}}
  let gap=0;for(let i=1;i<at.length;i++)gap=Math.max(gap,at[i]-at[i-1]);drift.sort((a,b)=>a-b);
  return {width:document.querySelector('#preview').width,clockRunsAfter:clock,firstPicture:at[0]??null,pictures:at.length,perSecond:at.length>1?+((at.length-1)/(at.at(-1)-at[0])*1000).toFixed(1):0,longestGapAfterStart:gap,driftMs:[drift[0],drift[drift.length>>1],drift.at(-1)]};});
 console.log('START',dir.split('/').pop(),mode,n,JSON.stringify(r));await page.close();
}
await browser.close();server.close();
