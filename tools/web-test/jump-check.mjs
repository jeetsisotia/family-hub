// Diagnostic only, not part of a release: which frame stands after a jump in time?
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {spawnSync} from 'node:child_process';import {createRequire} from 'node:module';
const pw=createRequire(import.meta.url)('playwright'),[,,dir,clip,rounds='12']=process.argv;
const bars=[...Array(8)].map((_,k)=>"drawbox=x="+k*80+":y=0:w=80:h=360:color=white:t=fill:enable='mod(floor(n/"+2**k+"),2)'").join(',');
const f=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=6','-f','lavfi','-i','sine=440:d=6','-vf',bars,'-c:v','libx264','-g','60','-bf',process.env.BF??'0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]);if(f.status)throw Error(String(f.stderr));
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(n==='plain'){r.writeHead(200,{'content-type':'text/html'});r.end('<input type=file><video playsinline></video>');return;}const b=await readFile(dir+'/web/'+n);r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404);r.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await pw.webkit.launch(),O='http://127.0.0.1:'+server.address().port;
const code="(x=>{const t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d');g.drawImage(x,0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;})";
const tally={};const add=(k,v)=>{(tally[k]??={})[v]=(tally[k][v]??0)+1;};
for(const kind of ['plain video','studio']){
 const page=await browser.newPage({viewport:{width:1280,height:860}});
 if(kind==='studio'){await page.goto(O+'/video-studio.html');await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);}
 else{await page.goto(O+'/plain');await page.setInputFiles('input',clip);await page.evaluate(()=>{const v=document.querySelector('video');v.src=URL.createObjectURL(document.querySelector('input').files[0]);return new Promise(r=>{v.onloadeddata=r;});});}
 await page.waitForTimeout(600);
 for(let n=0;n<Number(rounds);n++)for(const how of ['after playing','from rest']){
  const to=[1,2.5,.5,4,3.2,1.7][n%6];
  const r=await page.evaluate(async([kind,how,to,code])=>{const read=eval(code),v=document.querySelector(kind==='studio'?'#player':'video'),wait=ms=>new Promise(r=>setTimeout(r,ms)),studio=kind==='studio';
   const go=t=>{if(studio){const e=document.querySelector('#seek');e.value=String(t);for(const q of ['input','change'])e.dispatchEvent(new Event(q,{bubbles:true}));}else v.currentTime=t;};
   if(how==='after playing'){go(0);await wait(400);if(studio)document.querySelector('#play').click();else await v.play().catch(()=>{});await wait(1300);if(!v.paused){if(studio)document.querySelector('#play').click();else v.pause();}}
   go(to);const out=[];for(const ms of [150,450,900,1500]){await wait(ms);out.push(v.seeking?'seeking':[read(v),studio?read(document.querySelector('#preview')):null]);}return {out,time:v.currentTime};},[kind,how,to,code]);
  const want=Math.floor(r.time*30+1e-6);r.out.forEach((o,i)=>{const at=['0.15s','0.6s','1.5s','3s'][i];if(o==='seeking'){add([kind,how,at].join(' | '),'seeking');return;}add([kind,how,'video',at].join(' | '),o[0]-want);if(o[1]!==null)add([kind,how,'preview',at].join(' | '),o[1]-want);});
 }await page.close();}
for(const [k,v] of Object.entries(tally))console.log('JUMP',dir.split('/').pop().slice(0,8),k,JSON.stringify(v));await browser.close();server.close();
