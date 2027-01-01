// W122: a sticker is chosen, sized, turned, timed and taken away; the preview
// changes while the slider moves, the saved file shows the same, and it all
// comes back after a reload.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {openTool} from './studio-tools-w121.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-stickers-')),clip=join(temp,'grey.mp4');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
let failed=0;const red=([r,g,b])=>r>200&&g<110&&b<150,grey=([r,g,b])=>Math.max(r,g,b)-Math.min(r,g,b)<16&&r>50&&r<110;
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0x505050:s=640x360:r=30:d=2','-f','lavfi','-i','sine=300:d=2:r=48000','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',clip]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   await page.goto(origin+'/video-studio.html?studio=new');await page.waitForSelector('#stage91');
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);
   await page.locator('#files').setInputFiles(clip);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   const at=(x,y)=>page.evaluate(([x,y])=>{const c=document.querySelector('#preview');return [...c.getContext('2d').getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data].slice(0,3);},[x,y]);
   const until=async(x,y,want,text)=>{let got;for(let i=0;i<40;i++){got=await at(x,y);if(want(got))return;await page.waitForTimeout(100);}assert.fail(text+': '+got);};
   const slide=(id,v,types)=>page.locator(id).evaluate((e,[v,types])=>{e.value=v;for(const t of types)e.dispatchEvent(new Event(t,{bubbles:true}));},[String(v),types]);
   step='choose';await openTool(page,'sticker');assert.equal(await page.locator('#stickerPicked122').isVisible(),false);
   for(const [group,count] of [['arrows',7],['travel',8],['party',8],['emoji',16],['shapes',8]]){await page.locator('[data-stickers='+group+']').click();assert.equal(await page.locator('.stickers122 button').count(),count,group);}
   assert.ok(await page.locator('.stickers122 canvas').evaluateAll(all=>all.every(c=>c.getContext('2d').getImageData(0,0,112,112).data.some((v,i)=>i%4===3&&v))),'every picture is drawn');
   await page.locator('#stickerFind122').fill('nothing like it');assert.match(await page.locator('#stickers122 [role=status]').textContent(),/No sticker found/);await page.locator('#stickerFind122').fill('love');
   await page.locator('[data-sticker=heart]').click();await until(.5,.5,red,'the heart is on the picture');await ready();
   assert.equal(await page.locator('#stickerPicked122 b').textContent(),'Heart');assert.equal(await page.locator('#stickerSize122').inputValue(),'30');assert.ok(await page.locator('#stickerSize122').evaluate(e=>{const s=document.querySelector('#sheet91').getBoundingClientRect(),r=e.getBoundingClientRect();return r.top>=s.top&&r.bottom<=s.bottom;}),'its size is in view');
   // Live: the picture changes while the slider moves, and only letting go keeps it.
   step='size';await until(.61,.42,grey,'the grey beside it');await slide('#stickerSize122',70,['input']);await until(.61,.42,red,'larger at once');await slide('#stickerSize122',30,['input']);await until(.61,.42,grey,'and back');
   await slide('#stickerSize122',70,['input','change']);await ready();await until(.61,.42,red,'kept');assert.equal(await page.locator('#visualLayerScale').inputValue(),'70');
   step='turn';await slide('#stickerTurn122',90,['input','change']);await ready();assert.equal(await page.locator('#visualLayerRotation').inputValue(),'90');await slide('#stickerTurn122',0,['input','change']);await ready();
   // A finger on the picture moves it.
   step='drag';const b=await page.locator('#preview').boundingBox(),mid=[b.x+b.width/2,b.y+b.height/2];await page.mouse.move(...mid);await page.mouse.down();await page.mouse.move(mid[0]-40,mid[1],{steps:5});await page.mouse.up();await ready();const x=Number(await page.locator('#visualLayerX').inputValue());assert.ok(x<45,'moved to '+x);await page.locator('#undo').click();await ready();assert.equal(await page.locator('#visualLayerX').inputValue(),'50');
   // From here, until here.
   step='time';const seek=async t=>{await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=t;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(300);};
   await seek(1);await page.locator('#stickerFrom122').click();await ready();await seek(.5);await until(.5,.45,grey,'not yet');await seek(1.5);await until(.5,.45,red,'now');
   // The same one again costs no second source; a fifth is refused with a reason.
   step='several';await page.locator('#stickerFind122').fill('love');await page.locator('[data-sticker=heart]').click();await page.waitForFunction(()=>document.querySelectorAll('#visualLayerList option').length===2);await ready();
   await page.locator('#stickerRemove122').click();await page.waitForFunction(()=>document.querySelectorAll('#visualLayerList option').length===1);await ready();
   await page.locator('#stickerFind122').fill('');for(const [i,id] of ['star','tick','alert'].entries()){await page.locator('[data-stickers=shapes]').click();await page.locator('[data-sticker='+id+']').click();await page.waitForFunction(n=>document.querySelectorAll('#visualLayerList option').length===n,i+2);await ready();}
   await page.locator('[data-sticker=cross]').click();await page.waitForFunction(()=>/already has 4/.test(document.querySelector('#status').textContent));
   step='remembered';await page.locator('[data-stickers=recent]').click();assert.deepEqual(await page.locator('.stickers122 button').evaluateAll(a=>a.map(e=>e.dataset.sticker)),['alert','tick','star','heart']);
   await page.locator('#stickerLike122').click();assert.equal(await page.locator('#stickerLike122').getAttribute('aria-pressed'),'true');await page.locator('[data-stickers=liked]').click();assert.equal(await page.locator('.stickers122 button').count(),1);
   // Cancel takes all of them back in one step; undo brings them back.
   step='cancel';await page.locator('#cancel121').click();await page.waitForFunction(()=>!document.querySelectorAll('#visualLayerList option').length);await ready();await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelectorAll('#visualLayerList option').length===4);await ready();
   step='save';if(!(name==='WebKit'&&process.platform==='linux')){
    await page.locator('#export').evaluate(e=>e.click());await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000}).catch(async()=>{throw Error('not saved: '+await page.locator('#status').textContent());});
    const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').evaluate(e=>e.click())]),file=join(temp,name+'.bin');await d.saveAs(file);const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=100:100:flags=neighbor,format=rgb24','-f','rawvideo','-']),px=(f,x,y)=>[...raw.subarray(f*30000+(y*100+x)*3,f*30000+(y*100+x)*3+3)];
    assert.equal(raw.length,60*30000);assert.ok(grey(px(10,50,45)),'file: too early '+px(10,50,45));assert.ok(red(px(45,50,45)),'file: heart '+px(45,50,45));const s=px(45,30,30);assert.ok(s[0]>220&&s[1]>180&&s[2]<150,'file: star '+s);}
   step='reload';if(name==='Chromium'){await page.waitForTimeout(1500);await page.reload();await page.locator('#continueOpen90').click();await page.waitForFunction(()=>document.querySelectorAll('#visualLayerList option').length===4);await ready();}
   assert.deepEqual(errors,[]);console.log('PASS',name,'stickers');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
