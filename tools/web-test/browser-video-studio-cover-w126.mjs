// W126: the thumbnail page. Its picture is the edited video at the chosen moment;
// words and stickers can be added, moved, taken back; the saved file is what was
// shown; the project is not touched.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'cover-w126-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 // Two seconds red, then two seconds blue.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=red:s=640x360:r=30:d=2','-f','lavfi','-i','color=blue:s=640x360:r=30:d=2','-filter_complex','[0][1]concat','-c:v','libx264','-pix_fmt','yuv420p','-g','15',f('clip.mp4')]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=lime:s=600x900','-frames:v','1',f('photo.png')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await (await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true})).newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const at=(x,y)=>page.evaluate(([x,y])=>{const c=document.querySelector('#coverCanvas126');return [...c.getContext('2d').getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data].slice(0,3);},[x,y]);
   const like=(got,want,where)=>assert.ok(got.every((v,k)=>Math.abs(v-want[k])<60),step+' '+where+': '+got);
   const until=async(x,y,want)=>{let got;for(let i=0;i<50;i++){got=await at(x,y);if(got.every((v,k)=>Math.abs(v-want[k])<60))return;await page.waitForTimeout(150);}assert.fail(step+': '+got+' instead of '+want);};
   const small=async()=>assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#cover126 button,#cover126 textarea,#cover126 input[type=search]')].filter(e=>e.getClientRects().length).map(e=>[e.id||e.textContent,e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(x=>x[0])),[],step+': too small');
   const set=(label,v)=>page.locator('#cover126 label',{hasText:label}).locator('input').evaluate((e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},v);
   await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f('clip.mp4'));await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.locator('#shape93 button').first().click({timeout:2500}).catch(()=>{});
   const undo=await page.locator('#undo').isDisabled(),open=async()=>{if(!await page.locator('[data-more=Thumbnail]').isVisible())await page.locator('#tabs91 [data-tab=more]').click();await page.locator('[data-more=Thumbnail]').click();await page.locator('#cover126').waitFor();};
   await open();step='picture';await until(.5,.5,[255,0,0]);await small();await set('Moment',3);await until(.5,.5,[0,0,255]);await set('Darker',.5);like(await at(.5,.5),[0,0,128],'darker');await page.locator('#coverUndo126').click();like(await at(.5,.5),[0,0,255],'undo');
   step='words';await page.locator('[data-cover=words]').click();await page.locator('#coverAdd126').click();await page.locator('#coverWords126').fill('Himachal');await page.locator('[data-coverstyle=note]').click();await small();
   // The yellow note stands at three quarters of the height; dragged up it leaves that place.
   const bar=[255,228,92];await until(.5,.75,bar).catch(async()=>{const row=await page.evaluate(()=>{const c=document.querySelector('#coverCanvas126'),d=c.getContext('2d').getImageData(0,Math.floor(c.height*.75),c.width,1).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>180&&d[i+2]<140)n++;return n;});assert.ok(row>40,'no note: '+row);});
   const count=y=>page.evaluate(y=>{const c=document.querySelector('#coverCanvas126'),d=c.getContext('2d').getImageData(0,Math.floor(c.height*y),c.width,1).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>180&&d[i+2]<140)n++;return n;},y);
   const box=await page.locator('#coverCanvas126').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height*.75);await page.mouse.down();await page.mouse.move(box.x+box.width/2,box.y+box.height*.5,{steps:4});await page.mouse.move(box.x+box.width/2,box.y+box.height*.3,{steps:4});await page.mouse.up();
   assert.equal(await count(.75),0,'the note did not leave');assert.ok(await count(.3)>40,'the note did not arrive');await page.locator('#coverCanvas126').focus();for(let i=0;i<5;i++)await page.keyboard.press('ArrowDown');assert.ok(await count(.35)>40,'arrow keys');
   step='sticker';await page.locator('[data-cover=stickers]').click();await page.locator('#coverFind126').fill('heart');await small();await page.locator('[data-coversticker=heart]').click();await until(.75,.3,[239,71,111]);await page.locator('#coverRemove126').click();like(await at(.9,.3),[0,0,255],'removed');await page.locator('#coverUndo126').click();await until(.75,.3,[239,71,111]);
   step='save';for(const [id,type,ending] of [['#coverSave126','jpeg','.jpg'],['#coverPng126','png','.png']]){
    const [got]=await Promise.all([page.waitForEvent('download'),page.locator(id).click()]);assert.ok(got.suggestedFilename().endsWith(ending)&&/thumbnail/.test(got.suggestedFilename()));const file=f(name+ending);await got.saveAs(file);
    const v=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height','-of','json',file]).stdout).streams[0];assert.deepEqual([v.codec_name,v.width,v.height],[type==='jpeg'?'mjpeg':'png',1280,720]);
    const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','format=rgb24','-f','rawvideo','-']).stdout,pixel=(x,y)=>[...raw.subarray((Math.floor(y*720)*1280+Math.floor(x*1280))*3,(Math.floor(y*720)*1280+Math.floor(x*1280))*3+3)];like(pixel(.05,.9),[0,0,255],'file picture');like(pixel(.75,.3),[239,71,111],'file sticker');}
   step='photo and shape';await page.locator('[data-cover=picture]').click();await page.locator('#coverFile126').setInputFiles(f('photo.png'));await until(.05,.9,[0,255,0]);await page.locator('[data-cover=shape]').click();await page.locator('[data-covershape=tall]').click();assert.deepEqual(await page.evaluate(()=>{const c=document.querySelector('#coverCanvas126');return [c.width,c.height];}),[1080,1920]);
   for(const [width,height] of [[320,568],[844,390],[1280,860],[390,844]]){step=width+'x'+height;await page.setViewportSize({width,height});await page.waitForTimeout(150);const r=await page.evaluate(()=>{const c=document.querySelector('#coverCanvas126').getBoundingClientRect(),s=document.querySelector('#coverSave126').getBoundingClientRect(),q=document.elementFromPoint(s.x+s.width/2,s.y+s.height/2);return {shape:c.width/c.height,inside:c.left>=0&&c.right<=innerWidth+1&&c.bottom<=innerHeight+1&&c.height>80,save:!!q?.closest('#coverSave126')};});assert.ok(Math.abs(r.shape-1080/1920)<.02&&r.inside&&r.save,step+' '+JSON.stringify(r));await small();}
   step='close and again';await page.locator('#coverClose126').click();assert.equal(await page.locator('#cover126').isVisible(),false);assert.equal(await page.locator('#undo').isDisabled(),undo,'the project changed');await open();await page.locator('[data-cover=picture]').click();await until(.05,.95,[0,255,0]);await page.locator('#coverVideo126').click();await until(.05,.95,[0,0,255]);
   assert.deepEqual(errors,[]);console.log('PASS',name,'thumbnail: moment, words, sticker, photo, shapes, JPG and PNG');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
