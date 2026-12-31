// W117: a frozen picture and photos are clips of their own, in the preview and in
// the saved file. Every picture and sound around them keeps its place.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-stills-')),clip=join(temp,'steps.mp4'),photo=join(temp,'photo.jpg');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
let failed=0;
try{
 // Each picture is a little brighter than the one before; the first second is
 // silent and the second one sounds.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=2','-f','lavfi','-i',"aevalsrc='if(gte(t,1),0.5*sin(2*PI*440*t),0)':s=48000:d=2",'-vf',"geq=lum='30+N*3':cb=128:cr=128",'-c:v','libx264','-crf','8','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',clip]);
 // A photo with four colours; the phone says that it has to be turned a quarter.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=red:s=1600x1200','-frames:v','1','-vf','drawbox=x=800:y=0:w=800:h=600:color=lime:t=fill,drawbox=x=0:y=600:w=800:h=600:color=blue:t=fill,drawbox=x=800:y=600:w=800:h=600:color=white:t=fill','-q:v','2',photo]);
 {const j=await readFile(photo),t=Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex');await writeFile(photo,Buffer.concat([j.subarray(0,2),t,j.subarray(2)]));}
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);// Say at which step a stray error arrived, and from where.
   let step='open';const began=Date.now();page.on('pageerror',e=>errors.push(step+' +'+(Date.now()-began)+' ms: '+e.message+' '+String(e.stack??'').slice(0,200)));
   await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(clip);
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);await ready();
   const level=async t=>{await page.locator('#seek').evaluate((e,v)=>{e.value=v;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(400);return page.evaluate(()=>{const c=document.querySelector('#preview'),t=document.createElement('canvas');t.width=t.height=4;const g=t.getContext('2d');g.drawImage(c,0,0,4,4);return g.getImageData(1,1,1,1).data[0];});};
   const status=()=>page.locator('#status').textContent(),clips=()=>page.locator('#clips .clip-range').allTextContents(),click=id=>page.locator(id).evaluate(e=>e.click());
   const done=re=>page.waitForFunction(r=>document.querySelector('#reverseJob93').hidden&&new RegExp(r).test(document.querySelector('#status').textContent),re.source,{timeout:60000}).catch(async()=>{throw Error('not '+re+': '+await status());});
   const pixel=(x,y)=>page.evaluate(([x,y])=>{const c=document.querySelector('#preview'),t=document.createElement('canvas');t.width=t.height=1;const g=t.getContext('2d');g.drawImage(c,c.width*x,c.height*y,1,1,0,0,1,1);return [...g.getImageData(0,0,1,1).data].slice(0,3);},[x,y]);
   const colour=p=>p.map(v=>v>150?1:v<100?0:'?').join('');
   if(!await page.evaluate(()=>typeof VideoEncoder==='function')){await click('#freeze117');assert.match(await status(),/cannot make a frozen picture/);assert.equal((await clips()).length,1);console.log('PASS',name,'says that it cannot, and changes nothing');continue;}
   const held=await level(1);
   if(name==='WebKit'&&process.platform==='linux'){
    step='no encoder';await click('#freeze117');await done(/Nothing was changed/);await ready();assert.equal((await clips()).length,1);
    await page.locator('#photos117').setInputFiles(photo);await done(/Nothing was changed/);await ready();assert.equal((await clips()).length,1);
    assert.deepEqual(errors,[]);console.log('PASS',name,'an encoder that fails changes nothing (stills need a Mac)');continue;
   }
   step='freeze';await click('#freeze117');await done(/held for 2 seconds/);await ready();assert.equal((await clips()).length,3,String(await clips()));
   const shown=await level(.5);assert.ok(Math.abs(shown-held)<8,'the held picture is the one shown: '+held+' and '+shown);
   step='export';const save=async n=>{await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),f=join(temp,name+n);await d.saveAs(f);return f;};
   const file=await save('.bin'),raw=[...run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=1:1:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-'])];
   console.log('INFO',name,raw.length,'pictures; before',raw.slice(27,30).join(),'held',Math.min(...raw.slice(30,90)),Math.max(...raw.slice(30,90)),'after',raw.slice(90,93).join());
   assert.equal(raw.length,120);assert.ok(Math.max(...raw.slice(30,90))-Math.min(...raw.slice(30,90))<=2,'the picture stands still');
   for(const [a,b] of [[1,30],[91,120]])for(let k=a;k<b;k++)assert.ok(raw[k]>raw[k-1],'picture '+k+' moves on');
   assert.ok(Math.abs(raw[30]-raw[90])<=5&&raw[30]>=raw[29]-1,'nothing jumps at the cuts');
   const s=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(s.buffer.slice(s.byteOffset,s.byteOffset+(s.length&~3))),power=(x,y)=>{const from=Math.round(x*48000),to=Math.round(y*48000);let n=0;for(let i=from;i<to;i++)n+=pcm[i]**2;return n/(to-from);};
   assert.ok(power(1.05,2.95)<1e-5,'silent while the picture stands');assert.ok(power(3.05,3.9)>.02,'the sound goes on with its picture');
   step='undo';await click('#undo');await ready();assert.equal((await clips()).length,1);
   step='cancel';await page.locator('#photos117').setInputFiles([photo,photo,photo]);await click('#reverseCancel93');await done(/Cancelled/);await ready();assert.equal((await clips()).length,1);
   step='photo';await page.locator('#photos117').setInputFiles(photo);await done(/clip of 3 seconds/);await ready();const list=await clips();assert.equal(list.length,2);assert.match(list[1],/0\.00.3\.00s/);
   await level(1);const corners=[await pixel(.4,.2),await pixel(.6,.2),await pixel(.4,.8),await pixel(.6,.8)].map(colour);assert.deepEqual(corners,['001','100','111','010'],'the photo stands the right way up in its colours');
   step='photo export';const both=await save('-2.bin'),n=run('ffprobe',['-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',both]).toString().trim();assert.equal(parseInt(n),150);
   const px=run('ffmpeg',['-nostdin','-loglevel','error','-ss','3.5','-i',both,'-frames:v','1','-vf','scale=100:100,format=rgb24','-f','rawvideo','-']),at=(x,y)=>[...px.subarray((y*100+x)*3,(y*100+x)*3+3)];
   assert.deepEqual([at(40,20),at(60,20),at(40,80),at(60,80)].map(colour),corners,'the saved photo');
   step='not a photo';await page.locator('#photos117').setInputFiles({name:'x.jpg',mimeType:'image/jpeg',buffer:Buffer.from('no photo')});await done(/Nothing was changed/);await ready();assert.equal((await clips()).length,2);
   assert.deepEqual(errors,[]);console.log('PASS',name,'frozen picture and photo, preview and file');
  }catch(e){failed++;console.log('FAIL',name,String(e.stack??e).slice(0,700));}
  finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
