// Diagnostic only: the first comparison after opening, on a fresh browser each time.
import {createServer} from 'node:http';import {readFile,mkdtemp} from 'node:fs/promises';import {createRequire} from 'node:module';import {spawnSync,spawn} from 'node:child_process';import {tmpdir,cpus} from 'node:os';import {join} from 'node:path';
const {webkit}=createRequire(import.meta.url)('playwright'),root=new URL('../../web/',import.meta.url),clip=join(await mkdtemp(join(tmpdir(),'start-')),'clip.mp4');
spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d=4','-f','lavfi','-i','sine=440:d=4','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]);
let variant='now';const put=(s,a,b)=>{if(!s.includes(a))throw Error('missing '+a.slice(0,60));return s.replace(a,b);};
const change=s=>{
 s=put(s,"const now=performance.now();if(!x.fresh&&","const now=performance.now();window.wasFresh=x.fresh;if(!x.fresh&&");
 if(variant==='now'){s=put(s,"(movesBetween93(current())?Math.min(250,Math.max(33,4*x.cost)):250)","Math.min(250,Math.max(33,4*x.cost))");s=put(s,"x.slow+(cost>40?2:1)","x.slow+1");}
 s=put(s,"const draw=()=>drawFrame(player,canvas,c),show","const mark=performance.now();const draw=()=>drawFrame(player,canvas,c),show");
 s=put(s,"if(typeof compare93!=='undefined'&&(compare93.on||compare93.hold)&&!player.paused&&!busy())drawOriginal93(c);","const mid=performance.now();if(typeof compare93!=='undefined'&&(compare93.on||compare93.hold)&&!player.paused&&!busy())drawOriginal93(c);if(!player.paused)(window.marks??=[]).push([Math.round(mark),window.wasFresh?1:0,Math.round(mid-mark),Math.round(performance.now()-mid),+player.currentTime.toFixed(3),canvas.width]);");
 return s;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);let b=await readFile(new URL(n,root));if(n==='video-studio.mjs')b=change(b.toString());r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'}).end(b);}catch(e){if(/missing/.test(e.message))console.log(e.message);r.writeHead(404).end();}});await new Promise(k=>server.listen(0,'127.0.0.1',k));
const rounds=Number(process.env.ROUNDS||4);
for(const load of [0,cpus().length])for(let i=0;i<rounds;i++)for(variant of ['now','rest']){
 const busy=Array.from({length:load},()=>spawn(process.execPath,['-e','for(;;);']));let browser;
 try{browser=await webkit.launch();const page=await (await browser.newContext({viewport:{width:390,height:664},isMobile:true,hasTouch:true})).newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new',{timeout:60000});await page.waitForSelector('#stage91');await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
  const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.querySelector(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]);
  const pixels=id=>page.evaluate(id=>{const c=document.querySelector(id);return c.getContext('2d').getImageData(0,0,c.width,c.height).data.length;},id);
  await pixels('#preview');await set('#contrast','35');await set('#saturation','-60');await page.waitForTimeout(500);await pixels('#preview');await page.locator('#beforeAfter93').tap();await page.waitForFunction(()=>!document.querySelector('#before93').hidden);await pixels('#before93');
  for(const turn of ['first','again']){await set('#seek','0');await page.waitForFunction(()=>{const v=document.querySelector('#player');return !v.seeking&&v.currentTime<.1;});await page.waitForTimeout(400);
   const seen=await page.evaluate(async()=>{window.marks=[];document.querySelector('#play').click();const t=document.createElement('canvas');t.width=64;t.height=36;const g=t.getContext('2d',{willReadFrequently:true}),all={preview:new Set(),before93:new Set()},T=performance.now(),tiny=()=>{g.drawImage(document.querySelector('#preview'),0,0,64,36);return g.getImageData(0,0,64,36).data.reduce((n,v)=>(n*31+v)>>>0,0);},old=tiny();while(tiny()===old&&performance.now()-T<4500)await new Promise(r=>setTimeout(r,20));const start=Math.round(performance.now()-T);
    for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,50));for(const id in all){const c=document.getElementById(id);if(c.hidden)continue;g.drawImage(c,0,0,64,36);all[id].add(g.getImageData(0,0,64,36).data.reduce((n,v)=>(n*31+v)>>>0,0));}}
    const m=window.marks,s=(k)=>m.map(x=>x[k]).sort((a,b)=>a-b),mid=a=>a[a.length>>1],gaps=m.slice(1).map((x,i)=>x[0]-m[i][0]);return {seen:[all.preview.size,all.before93.size,start],took:Math.round(performance.now()-T),paints:m.length,fresh:m.filter(x=>x[1]).length,edit:[mid(s(2)),s(2).at(-1)],orig:[mid(s(3)),s(3).at(-1)],gap:Math.max(...gaps),head:m.slice(0,14).map(x=>[Math.round(x[0]-T),...x.slice(1)].join('/')).join(' ')};});
   console.log('START',JSON.stringify({load,variant,turn,...seen}));await page.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});await page.waitForTimeout(300);}
 }catch(e){console.log('START',load,variant,'ERR',e.message.slice(0,150));}finally{await browser?.close();for(const b of busy)b.kill('SIGKILL');}}
server.close();
