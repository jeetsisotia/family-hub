// During a dissolve the clip that leaves plays on past its cut and never jumps
// back; with nothing left after the cut its last picture stands still. Read
// from numbered pictures, in the preview and in the saved file.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'dissolve-w95-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:40000,maxBuffer:256*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const ff=(...args)=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
// Each picture carries its number as nine blocks: one always white, then eight
// bits. One clip uses the left half, the other the right, so both can be read
// while they are blended.
const number=(px,right)=>{const v=k=>px[(right?9:0)+k],white=v(0);if(white<45)return null;let n=0;for(let k=1;k<9;k++)if(v(k)>white/2+8)n|=1<<(k-1);return n;};
// Seconds of each clip, in order: file, first and last second, speed, dissolve into it.
const plan=[['left.mp4',0,2,2,0],['right.mp4',0,2,1,1],['left.mp4',3,5,1,.8],['right.mp4',0,2,1,1]];
let at0=0;const cuts=plan.map(([,a,b,s])=>{const t=at0;at0+=(b-a)/s;return t;}),total=at0;
// The outgoing picture that belongs to local seconds after a cut.
const wanted=(i,local)=>{const [,,end,speed]=plan[i-1];return Math.min(149,Math.floor((end+local*speed)*30+.03));};
try{
 for(const [n,x] of [['left.mp4',0],['right.mp4',324]])ff('-f','lavfi','-i','color=black:s=648x360:r=30:d=5','-f','lavfi','-i','sine=440:d=5','-vf',`format=yuv420p,geq=lum='if(between(X,${x},${x+323}),if(lt(X-${x},36),235,if(bitand(N,pow(2,floor((X-${x})/36)-1)),235,16)),16)':cb=128:cr=128`,'-c:v','libx264','-bf','0','-g','30','-crf','14','-c:a','aac','-shortest',f(n));
 for(const n of ['left','right'])ff('-i',f(n+'.mp4'),'-t','1.2','-vf','scale=3840:2160:flags=neighbor,setsar=1','-c:v','libx264','-preset','ultrafast','-bf','0','-g','30','-pix_fmt','yuv420p','-c:a','aac',f(n+'4k.mp4'));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let keep=null;
  try{
   const page=await (await browser.newContext({viewport:{width:1280,height:860},acceptDownloads:true})).newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000});
   const pick=async i=>{await page.evaluate(i=>document.querySelectorAll('#clips li button')[i].click(),i);await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true',i);await ready();};
   const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]),press=id=>page.evaluate(id=>document.getElementById(id).click(),id);
   await page.goto(url);await page.waitForSelector('#stage91');
   for(const [i,[file]] of plan.entries()){await page.setInputFiles('#files',f(file));await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,i+1);await ready();}
   for(const [i,[,a,b,speed,mix]] of plan.entries()){
    await pick(i);await set('end',b);await set('start',a);await press('trim');await ready();
    if(speed!==1){await set('clipSpeed',speed);await ready();}
    if(mix){await set('visualDissolve',mix);await press('visualEffectsApply');await ready();}
   }
   const wrong=[];let seen=0;
   for(let i=1;i<plan.length;i++){
    await pick(i);let before=-1;const [,start,,speed,mix]=plan[i],row=[];
    for(const part of [.02,.2,.4,.6]){
     const local=Math.round(part*mix*30)/30+.01;await set('seek',await page.evaluate(([start,at])=>{const e=document.querySelector('#seek');return Number(e.min)>=start-.01?start+at:at;},[start,local*speed]));
     await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(500);
     const px=await page.evaluate(()=>{const c=document.querySelector('#preview'),g=c.getContext('2d');return Array.from({length:18},(_,k)=>g.getImageData(Math.floor((k+.5)*c.width/18),c.height>>1,1,1).data[1]);});
     const got=number(px,i%2===0),want=wanted(i,local);row.push(got+'/'+want);if(got===null)continue;seen++;
     // The preview shows 12 pictures a second of the clip that leaves.
     if(got-want>1||want-got>1+Math.ceil(30*plan[i-1][3]/12)||got<before)wrong.push('preview, cut '+i+', '+local.toFixed(2)+' s: picture '+got+' instead of '+want);before=got;
    }
    console.log('INFO',name,'preview cut',i,row.join(' '));
   }
   assert.ok(seen>=9,'too few readable pictures in the preview: '+seen);
   const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).then(()=>'',()=>page.locator('#exportHint').textContent());
   if(/recording format is unavailable/.test(off))console.log('SKIP',name,'saved file: recording unavailable');
   else{
    if(off)throw Error('Export is off: '+off);
    const begun=Date.now();await press('export');await page.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:150000});console.log('INFO',name,'saved in',((Date.now()-begun)/1000).toFixed(1),'s');
    const event=page.waitForEvent('download');await press('download');const saved=f(name+'.'+(await event).suggestedFilename().split('.').pop());await (await event).saveAs(saved);
    const raw=ff('-i',saved,'-vf','crop=iw:ih/3,scale=18:1:flags=area','-f','rawvideo','-pix_fmt','gray','-'),frames=raw.length/18;assert.ok(Math.abs(frames-total*30)<=1,'pictures in the file: '+frames);
    for(let i=1;i<plan.length;i++){
     let before=-1,read=0;const row=[];
     for(let k=0;k<plan[i][4]*30;k++){
      const n=Math.round(cuts[i]*30)+k,got=number(raw.subarray(n*18,n*18+18),i%2===0);if(got===null)continue;read++;const want=wanted(i,k/30);row.push(got);
      if(Math.abs(got-want)>1||got<before)wrong.push('file, cut '+i+', picture '+k+': '+got+' instead of '+want);before=got;
     }
     console.log('INFO',name,'file cut',i,row.join(' '));assert.ok(read>=plan[i][4]*30*.6,'too few readable pictures in the file: '+read);
    }
   }
   // In 4K: the full size, every picture, and the same pictures of the clip that leaves.
   if(!off){
    // Safari's engine cannot write private storage in a temporary window.
    keep=await engine.launchPersistentContext(f('profile-'+name),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:1280,height:860},acceptDownloads:true});
    const big=await keep.newPage();big.on('pageerror',e=>errors.push(e.message));await big.goto(url);await big.waitForSelector('#stage91');
    const calm=()=>big.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000}),put=(id,v)=>big.evaluate(([id,v])=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]),tap=id=>big.evaluate(id=>document.getElementById(id).click(),id);
    for(const [i,n] of ['left4k.mp4','right4k.mp4'].entries()){await big.setInputFiles('#files',f(n));await big.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,i+1);await calm();await put('end',1);await tap('trim');await calm();}
    await put('visualDissolve',.4);await tap('visualEffectsApply');await calm();
    await put('exportProfile','uhd');const long=await big.evaluate(()=>[...document.querySelector('#exportEngine52').options].find(o=>/long/i.test(o.textContent)).value);
    // Both ways of saving keep 4K through a cross-dissolve: the one long
    // projects take, through private storage, and the ordinary one.
    for(const way of [long,'realtime']){
    await put('exportEngine52',way);
    const ready4=await big.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).then(()=>true,()=>false);
    if(!ready4){const why=await big.locator('#exportHint').textContent();assert.ok(name==='WebKit'&&way===long,'4K '+way+': '+why);console.log('SKIP',name,'4K',way,why);continue;}
    const begun=Date.now();await tap('export');const end=await big.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:150000}).then(x=>x.jsonValue());assert.equal(end,'saved');
    const wait=big.waitForEvent('download');await tap('download');const got=await wait,saved=f(name+'-4k-'+way+'.'+got.suggestedFilename().split('.').pop());await got.saveAs(saved);
    const v=JSON.parse(run('ffprobe',['-v','error','-count_frames','-select_streams','v','-show_entries','stream=codec_name,width,height,nb_read_frames','-of','json',saved]).toString()).streams[0];console.log('INFO',name,'4K dissolve',way,v.codec_name,v.width+' x '+v.height,v.nb_read_frames+' pictures in '+((Date.now()-begun)/1000).toFixed(1)+' s');
    assert.deepEqual([v.width,v.height,Number(v.nb_read_frames)],[3840,2160,60]);
    const raw=ff('-i',saved,'-vf','crop=iw:ih/3,scale=18:1:flags=area','-f','rawvideo','-pix_fmt','gray','-'),row=[];
    for(let k=0;k<12;k++){const n=30+k,seen=number(raw.subarray(n*18,n*18+18),false);if(seen===null)continue;const want=Math.min(35,30+k);row.push(seen);if(Math.abs(seen-want)>1)wrong.push('4K '+way+' file, picture '+k+': '+seen+' instead of '+want);}
    console.log('INFO',name,'4K cut',way,row.join(' '));assert.ok(row.length>=7,'too few readable pictures at 4K: '+row.length);
    }
    await big.close();
   }
   assert.deepEqual(wrong,[]);assert.deepEqual(errors,[]);console.log('PASS',name,'a clip that fades out plays on and never jumps back');
  }catch(e){failed++;console.log('FAIL',name,String(e.stack).slice(0,1500));}finally{await keep?.close();await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
