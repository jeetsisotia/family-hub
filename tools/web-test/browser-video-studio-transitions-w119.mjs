// W119: slide, slide up, wipe and zoom put the right picture in the right place,
// in the preview and in the saved file, and come back after a reload.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-joins-')),one=join(temp,'one.mp4'),two=join(temp,'two.mp4');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
let failed=0;
try{
 // Four fields in each clip, so that a moved picture is known by its colours.
 const four=(a,b,c,d,to)=>run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color='+a+':s=640x360:r=30:d=2','-f','lavfi','-i','sine=300:d=2:r=48000','-vf','drawbox=x=320:y=0:w=320:h=180:color='+b+':t=fill,drawbox=x=0:y=180:w=320:h=180:color='+c+':t=fill,drawbox=x=320:y=180:w=320:h=180:color='+d+':t=fill','-c:v','libx264','-crf','8','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',to]);
 four('0xc00000','0x00c000','0x0000c0','0xc0c000',one);four('0xffffff','0x00c0c0','0xc000c0','0x404040',two);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);// Say at which step a stray error arrived, and from where.
   let step='open';const began=Date.now();page.on('pageerror',e=>errors.push(step+' +'+(Date.now()-began)+' ms: '+e.message+' '+String(e.stack??'').slice(0,200)));
   await page.goto(origin+'/video-studio.html?studio=new');await page.waitForSelector('#stage91');
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);
   for(const [n,f] of [one,two].entries()){await page.locator('#files').setInputFiles(f);await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,n+1);await ready();}
   // The colours of a picture after the change, worked out here and not with the editor's code.
   const made=[[[192,0,0],[0,192,0],[0,0,192],[192,192,0]],[[255,255,255],[0,192,192],[192,0,192],[64,64,64]]];let A,B;const pick=(set,x,y)=>set[(y>=.5?2:0)+(x>=.5?1:0)],near=(a,b)=>Math.abs(a-b)<.02;
   const wanted=(style,p,x,y)=>{const q=p*p*(3-2*p);
    if(style==='slide')return near(x,1-q)||near((x+q)%1,.5)||near(x+q,.5)||near(x+q,1.5)?null:x+q<1?pick(A,x+q,y):pick(B,x+q-1,y);
    if(style==='rise')return near(y,1-q)||near(y+q,.5)||near(y+q,1.5)?null:y+q<1?pick(A,x,y+q):pick(B,x,y+q-1);
    if(style==='wipe')return near(x,q)?null:pick(x<q?B:A,x,y);
    return pick(A,x,y).map((v,k)=>Math.round(v*(1-p)+pick(B,x,y)[k]*p));};
   const spots=[];for(const y of [.15,.35,.65,.85])for(const x of [.08,.2,.35,.62,.8,.94])spots.push([x,y]);
   const click=id=>page.locator(id).evaluate(e=>e.click()),status=()=>page.locator('#status').textContent(),saves=!(name==='WebKit'&&process.platform==='linux');
   const compare=(got,style,p,where)=>{let read=0;for(const [k,[x,y]] of spots.entries()){const w=wanted(style,p,x,y);if(!w)continue;read++;const off=Math.max(...w.map((v,c)=>Math.abs(v-got[k][c])));assert.ok(off<=22,where+' '+style+' at '+p.toFixed(2)+', place '+x+','+y+': '+got[k]+' instead of '+w);}assert.ok(read>=12,'readable places: '+read);};
   // Every engine turns a video into colours in its own way (Safari's makes 194,26,0
   // of the red here). So each clip is read alone first; the change has to show those.
   step='colours';const far=(a,b)=>Math.max(...a.map((v,k)=>Math.abs(v-b[k]))),alone=[];
   for(const clip of [0,1]){
    await page.evaluate(k=>document.querySelectorAll('#clips li button')[k].click(),clip);await ready();
    await page.locator('#seek').evaluate(e=>{e.value='1.01';for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));});await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(350);
    const got=await page.evaluate(()=>{const c=document.querySelector('#preview'),g=c.getContext('2d');return [[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([x,y])=>[...g.getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data].slice(0,3));});
    console.log('INFO',name,'clip',clip+1,'alone',got.join(' | '));
    // The right clip and the right place: near its own colour and nearer to it than to any other.
    // This only tells the squares apart: Safari's engine on a Mac reads the green of this unlabelled video as 48,197,0.
    // How exact a transition is, is judged below, against these measured colours.
    got.forEach((v,k)=>{const own=far(v,made[clip][k]);assert.ok(own<=80&&made.flat().every(o=>o===made[clip][k]||far(v,o)>own),'clip '+(clip+1)+' field '+k+': '+v);});alone.push(got);
   }
   [A,B]=alone;
   for(const style of ['slide','rise','wipe','zoom']){
    step=style;await page.evaluate(()=>document.querySelectorAll('#clips li button')[1].click());await ready();
    assert.equal(await page.evaluate(()=>document.querySelector('#joinStyle119').disabled),false);
    await page.locator('#joinStyle119').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},style);if(style==='slide')assert.equal(await page.locator('#visualDissolve').inputValue(),'0.5','a length comes with it');
    await ready();await page.locator('#visualDissolve').evaluate(e=>{e.value='1';e.dispatchEvent(new Event('change',{bubbles:true}));});await page.waitForTimeout(100);await ready();
    for(const k of [6,15,24]){
     await page.locator('#seek').evaluate((e,v)=>{e.value=v;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(k/30+.01));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(350);
     const [t,got]=await page.evaluate(spots=>{const c=document.querySelector('#preview'),g=c.getContext('2d');return [document.querySelector('#player').currentTime,spots.map(([x,y])=>[...g.getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data].slice(0,3))];},spots);compare(got,style,t,name+' preview');
    }
    if(!saves)continue;
    await page.locator('#export').evaluate(e=>e.click());await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000}).catch(async()=>{throw Error('not saved: '+await status());});
    const [d]=await Promise.all([page.waitForEvent('download'),click('#download')]),file=join(temp,name+style+'.bin');await d.saveAs(file);
    const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=100:100:flags=neighbor,format=rgb24','-fps_mode','passthrough','-f','rawvideo','-']);assert.equal(raw.length,120*30000,'every picture');
    // In the file: against its own plain pictures, well before and after the change.
    const plainOf=(clip,n)=>[[.2,.2],[.8,.2],[.2,.8],[.8,.8]].map(([x,y],i)=>{const at=n*30000+(Math.floor(y*100)*100+Math.floor(x*100))*3,v=[...raw.subarray(at,at+3)],own=far(v,made[clip][i]);assert.ok(own<=80&&made.flat().every(o=>o===made[clip][i]||far(v,o)>own),'file clip '+(clip+1)+' field '+i+': '+v);return v;}),kept=[A,B];
    [A,B]=[plainOf(0,30),plainOf(1,110)];if(style==='slide')console.log('INFO',name,'file',A.join(' | '),'/',B.join(' | '));
    for(let k=1;k<30;k+=4)compare(spots.map(([x,y])=>{const at=(60+k)*30000+(Math.floor(y*100)*100+Math.floor(x*100))*3;return [...raw.subarray(at,at+3)];}),style,k/30,name+' file');
    compare(spots.map(([x,y])=>{const at=95*30000+(Math.floor(y*100)*100+Math.floor(x*100))*3;return [...raw.subarray(at,at+3)];}),'wipe',1,name+' file after it');
    [A,B]=kept;
   }
   step='reload';
   if(name==='Chromium'){await page.waitForTimeout(1500);await page.reload();await page.locator('#continue90').waitFor({state:'visible'});await page.locator('#continueOpen90').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2,null,{timeout:20000});await ready();await page.evaluate(()=>document.querySelectorAll('#clips li button')[1].click());await ready();assert.equal(await page.locator('#joinStyle119').inputValue(),'zoom','the change comes back');}
   // One choice for the whole video.
   step='whole';await page.locator('[data-style119=wipe]').evaluate(e=>e.click());await ready();assert.equal(await page.locator('#joinStyle119').inputValue(),await page.locator('#joinStyle119').evaluate(()=>'wipe'));
   assert.deepEqual(errors,[]);console.log('PASS',name,'slide, slide up, wipe and zoom'+(saves?', preview and file':', preview'));
  }catch(e){failed++;console.log('FAIL',name,await browser.contexts()[0]?.pages()[0]?.evaluate(()=>[document.querySelector('#status').textContent,document.querySelectorAll('#clips li').length,document.querySelector('#editor').disabled,document.querySelector('#play').disabled,document.querySelector('#continueInfo90')?.textContent].join(' | ')).catch(()=>''),String(e.stack??e).slice(0,700));}
  finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
