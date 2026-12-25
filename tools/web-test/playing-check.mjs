// Diagnostic only, not part of a release: does the preview move while the video plays?
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const pw=createRequire(import.meta.url)('playwright'),dir=process.argv[2],clip=process.argv[3],engine=process.argv[4]??'webkit';
if(spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d=4','-f','lavfi','-i','sine=440:d=4','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]).status!==0)throw Error('no clip');
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);const b=await readFile(dir+'/web/'+n);r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});await new Promise(k=>server.listen(0,'127.0.0.1',k));
const browser=await pw[engine].launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
for(const [w,h,query,touch] of [[390,664,'?studio=new',true],[1280,860,'?studio=new',false]])for(const pace of [{k:0,g:0},{k:1,g:0},{k:2,g:0},{k:0,g:1},{k:1,g:1}])for(const mode of ['colour','comparing']){const compare=mode!=='colour';
 const page=await browser.newPage({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch});await page.goto('http://127.0.0.1:'+server.address().port+'/video-studio.html'+query);if(query)await page.waitForSelector('#stage91');
 await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
 if(compare&&!await page.$('#beforeAfter93')){await page.close();continue;}await page.evaluate(()=>{const e=document.querySelector('#contrast');e.value='35';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForTimeout(400);
 const flip=async()=>{await page.evaluate(()=>document.querySelector('#beforeAfter93').click());await page.waitForTimeout(400);};if(compare)await flip();if(mode==='held off and on'){await flip();await flip();}
 await page.evaluate(p=>{window.__pace=p;window.__work=undefined;document.querySelector('#play').click();},pace);
 const seen=await page.evaluate(async()=>{
  const v=document.querySelector('#player'),t=document.createElement('canvas');t.width=64;t.height=36;const g=t.getContext('2d',{willReadFrequently:true});
  const sum=x=>{try{g.clearRect(0,0,64,36);g.drawImage(x,0,0,64,36);const d=g.getImageData(0,0,64,36).data;let n=0;for(let i=0;i<d.length;i++)n=(n*31+d[i])>>>0;return n;}catch{return -1;}};
  const all={video:new Set(),preview:new Set(),before:new Set()},from=v.currentTime,rows=[];let frames=0;if(v.requestVideoFrameCallback){const f=()=>{frames++;v.requestVideoFrameCallback(f);};v.requestVideoFrameCallback(f);}
  for(let i=0;i<25;i++){await new Promise(r=>setTimeout(r,80));const b=document.querySelector('#before93');all.video.add(sum(v));all.preview.add(sum(document.querySelector('#preview')));if(b&&!b.hidden)all.before.add(sum(b));if(i%8===0)rows.push([+v.currentTime.toFixed(2),v.readyState,v.seeking?1:0,v.paused?1:0].join(':'));}
  return {work:window.__work&&[window.__work.paints,Math.round(window.__work.cost/window.__work.paints)],canvas:document.querySelector('#preview').width,moved:+(v.currentTime-from).toFixed(2),frameCallbacks:frames,distinct:{video:all.video.size,preview:all.preview.size,before:all.before.size},rows};});
 console.log('PLAY',dir.split('/').pop(),engine,w+'x'+h+query,mode,JSON.stringify(pace),JSON.stringify(seen));await page.close();
}
await browser.close();server.close();
