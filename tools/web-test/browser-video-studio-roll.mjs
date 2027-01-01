// Local-only browser acceptance for timeline edit gestures, thumbnails, zoom, ruler and batch operations. Default: Chromium + WebKit.
// --system-chromium allows a targeted run with an installed Chromium binary.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium,webkit}=require('playwright');
const system=process.argv.includes('--system-chromium'),w62=process.argv.includes('--w62'),w64=process.argv.includes('--w64');
const temp=await mkdtemp(join(tmpdir(),'sarah-roll-'));
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs',
 'video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs',
 'video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];
 if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});
  res.end(await readFile(new URL('../../web/'+name,import.meta.url)));
 }catch{res.end();}
});
try{
 const paths=['red','blue'].map(colour=>{
  const path=join(temp,colour+'.mp4');
  const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-f','lavfi','-i','color=c='+colour+':s=320x180:r=30:d=4',
   '-f','lavfi','-i','anullsrc=r=48000:cl=mono','-c:v','libx264','-c:a','aac','-shortest','-pix_fmt','yuv420p','-movflags','+faststart','-threads','1','-y',path],{timeout:30000});
  if(r.error||r.status!==0)throw new Error('Synthetic video generation failed: '+(r.error??r.stderr.toString()));
  return path;
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of system?[['Chromium',chromium]]:[['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
  try{
   for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
    // The first clip picture always fails once: it must come back by itself.
    await page.addInitScript(()=>{const real=HTMLCanvasElement.prototype.toDataURL;window.__lostPictures=0;HTMLCanvasElement.prototype.toDataURL=function(...a){if(this.width===112&&this.height===64&&!window.__lostPictures){window.__lostPictures++;return 'data:,';}return real.apply(this,a);};});
    await page.goto(origin+'/video-studio.html?studio=current');
    await page.locator('#files').setInputFiles(paths);
    const clips=page.locator('#clips button'),start=page.locator('#start'),end=page.locator('#end');
    await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===2&&!document.querySelector('#trim').matches(':disabled'));
    if(w64){
     const scaleStart=performance.now();
     // Use only two synthetic files; duplicate project metadata rather than
     // allocating 128 independent media decoders.
     for(let n=2;n<128;n*=2){
      if(await page.locator('#visualMulti').getAttribute('aria-pressed')!=='true')await page.locator('#visualMulti').click();
      await page.locator('#visualSelectAll').click();if(width===1280)await page.locator('#visualBatchDuplicate').press('Enter');else await page.locator('#visualBatchDuplicate').click();
      await page.waitForFunction(n=>document.querySelectorAll('#visualTrack button').length===n&&!document.querySelector('#trim').matches(':disabled'),n*2);
     }
     await page.locator('#visualViewport').press('Escape');
     await page.waitForFunction(()=>document.querySelectorAll('#visualTrack [data-thumbnail]').length===24,null,{timeout:30000});
     const scaleMs=Math.round(performance.now()-scaleStart);
     await page.evaluate(()=>{window.firstClip64=document.querySelector('#clips button');window.firstVisual64=document.querySelector('#visualTrack button');});
     const visual=page.locator('#visualTrack button');
     const chooseStart=performance.now();await clips.first().click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
     const selectionMs=Math.round(performance.now()-chooseStart);assert.ok(selectionMs<10000,'128-clip selection exceeded 10 second smoke budget');
     console.log('METRIC',name,width,'128 clips setup/thumbnails ms',scaleMs,'selection readiness ms',selectionMs);
     assert.equal(await page.evaluate(()=>window.firstClip64===document.querySelector('#clips button')&&window.firstVisual64===document.querySelector('#visualTrack button')),true);
     assert.equal(await visual.first().getAttribute('aria-pressed'),'true');
     await page.locator('#title').fill('Performance test');await page.locator('#title').dispatchEvent('change');
     await page.waitForFunction(()=>document.querySelectorAll('#visualTrack [data-thumbnail]').length===24,null,{timeout:30000});
     assert.equal(await visual.count(),128);assert.deepEqual(errors,[]);
     console.log('PASS',name,width,'W64 128 clips, stable controls and bounded thumbnails passed');await page.close();continue;
    }
    await start.fill('1');await end.fill('3');await page.locator('#trim').click();
    await clips.first().click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    await start.fill('1');await end.fill('3');await page.locator('#trim').click();
    await page.locator('#clipSpeed').selectOption('0.5');
    if(w62){
     await page.locator('#visualMode62').selectOption('roll');
     assert.equal(await page.locator('#visualTrimStart').isDisabled(),true);
     await page.locator('#visualTrimEnd').press('ArrowRight');
     await page.waitForFunction(()=>document.querySelector('#end').value==='3.05'&&!document.querySelector('#trim').matches(':disabled'));
     assert.match(await clips.nth(1).innerText(),/1\.10–3\.00s/);
     await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#end').value==='3.00'&&!document.querySelector('#trim').matches(':disabled'));
     await page.locator('#visualMode62').selectOption('slip');await page.locator('#visualTrimStart').press('ArrowRight');
     await page.waitForFunction(()=>document.querySelector('#start').value==='1.05'&&!document.querySelector('#trim').matches(':disabled'));
     assert.equal(await page.locator('#projectSeek').getAttribute('max'),'6');
     await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#start').value==='1.00'&&!document.querySelector('#trim').matches(':disabled'));
     await page.locator('#visualMode62').selectOption('ripple');
     await page.locator('#visualTrack .visual-clip').last().click({modifiers:['Shift']});
     assert.equal(await page.locator('#visualBatchCount').innerText(),'2 selected');
     await page.locator('#visualViewport').press('Escape');assert.equal(await page.locator('#visualBatchActions').isVisible(),false);
    }
    await page.locator('#rollOffset').fill('0.5');
    if(width===1280)await page.locator('#applyRoll').press('Enter');else await page.locator('#applyRoll').tap();
    await page.waitForFunction(()=>document.querySelector('#end').value==='3.25'&&!document.querySelector('#trim').matches(':disabled'));
    assert.match(await clips.nth(1).innerText(),/1\.50–3\.00s/);
    assert.equal(await page.locator('#projectSeek').getAttribute('max'),'6');
    // Steady speed changes export since W90, wherever the browser can record.
    const canRecord=await page.evaluate(()=>typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&['video/mp4','video/webm'].some(t=>MediaRecorder.isTypeSupported(t)));
    assert.equal(await page.locator('#export').isEnabled(),canRecord);
    if(canRecord)assert.equal(await page.locator('#export').textContent(),'Export project');
    else assert.match(await page.locator('#exportHint').innerText(),/recording format is unavailable/i);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no viewport overflow');
    await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#end').value==='3.00'&&!document.querySelector('#trim').matches(':disabled'));
    assert.match(await clips.nth(1).innerText(),/1\.00–3\.00s/);
    await page.locator('#redo').click();await page.waitForFunction(()=>document.querySelector('#end').value==='3.25'&&!document.querySelector('#trim').matches(':disabled'));
    await clips.nth(1).click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    assert.equal(await page.locator('#rollOffset').isDisabled(),true);
    assert.equal(await page.locator('#slideOffset').isDisabled(),true);
    // Add and trim a third clip so the middle can move in either direction.
    await page.locator('#files').setInputFiles(paths[0]);
    await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===3&&!document.querySelector('#trim').matches(':disabled'));
    await start.fill('1');await end.fill('3');await page.locator('#trim').click();
    await clips.nth(1).click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    const duration=await page.locator('#projectSeek').getAttribute('max');
    const center=await clips.nth(1).innerText();
    await page.locator('#slideOffset').fill('0.5');await page.locator('#applySlide').click();
    await page.waitForFunction(()=>document.querySelector('#slideOffset').value==='0'&&!document.querySelector('#trim').matches(':disabled'));
    assert.match(await clips.first().innerText(),/1\.00–3\.50s/);
    assert.equal(await clips.nth(1).innerText(),center);
    assert.match(await clips.nth(2).innerText(),/1\.50–3\.00s/);
    assert.equal(await page.locator('#projectSeek').getAttribute('max'),duration);
    assert.equal(await page.locator('#export').isEnabled(),canRecord);
    await page.locator('#undo').click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    assert.match(await clips.first().innerText(),/1\.00–3\.25s/);
    assert.match(await clips.nth(2).innerText(),/1\.00–3\.00s/);
    await page.locator('#redo').click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    assert.match(await clips.first().innerText(),/1\.00–3\.50s/);
    assert.equal(await clips.nth(1).innerText(),center);
    const visual=page.locator('#visualTrack .visual-clip'),handle=page.locator('#visualTrimEnd');
    assert.equal(await visual.count(),3);
    assert.equal(await visual.nth(1).getAttribute('aria-pressed'),'true');
    await handle.scrollIntoViewIfNeeded();
    const grip=await handle.boundingBox(),rail=await page.locator('#visualTrack').boundingBox();
    assert.ok(grip&&rail&&grip.width>=44&&grip.height>=44,'accessible trim target');
    const oldDuration=Number(await page.locator('#projectSeek').getAttribute('max'));
    const dx=rail.width*.5/oldDuration,x=grip.x+grip.width/2,y=grip.y+grip.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y,{steps:5});
    assert.equal(await page.locator('#visualGhost').isVisible(),true);
    assert.equal(await clips.nth(1).innerText(),center,'no edit before pointer release');
    await page.mouse.up();
    await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled')&&Number(document.querySelector('#end').value)>3.3);
    assert.ok(Math.abs(Number(await end.inputValue())-3.5)<.05);
    assert.ok(Math.abs(Number(await page.locator('#projectSeek').getAttribute('max'))-oldDuration-.5)<.05);
    await page.locator('#undo').click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    assert.equal(await clips.nth(1).innerText(),center);
    const scrub=page.locator('#visualSeek');
    await scrub.focus();await scrub.press('End');
    try{await page.waitForFunction(()=>document.querySelector('#visualTrack .visual-clip:last-child').getAttribute('aria-pressed')==='true'&&!document.querySelector('#trim').matches(':disabled'));}
    catch(error){const state=await page.evaluate(()=>({seek:document.querySelector('#visualSeek').value,max:document.querySelector('#visualSeek').max,focused:document.activeElement?.id,trimDisabled:document.querySelector('#trim').matches(':disabled'),selected:[...document.querySelectorAll('#visualTrack .visual-clip')].map(el=>el.getAttribute('aria-pressed')),status:document.querySelector('#status').textContent}));throw Error('Keyboard End failed '+JSON.stringify(state),{cause:error});}
    assert.equal(await page.locator('#visualPlayhead').evaluate(el=>el.style.getPropertyValue('--playhead-pos')),'100%');
    await scrub.press('Home');
    await page.waitForFunction(()=>document.querySelector('#visualTrack .visual-clip:first-child').getAttribute('aria-pressed')==='true'&&!document.querySelector('#trim').matches(':disabled'));
    assert.equal(await page.locator('#visualPlayhead').evaluate(el=>el.style.getPropertyValue('--playhead-pos')),'0%');
    await page.waitForFunction(()=>document.querySelectorAll('#visualTrack [data-thumbnail="true"]').length===3,{},{timeout:30000});
    const zoom=page.locator('#visualZoom'),viewport=page.locator('#visualViewport');
    const fitTicks=await page.locator('#visualRuler .visual-ruler-tick').count();assert.ok(fitTicks>0);
    await zoom.selectOption('4');
    assert.ok(await page.locator('#visualRuler .visual-ruler-tick').count()>fitTicks);
    assert.ok(await viewport.evaluate(el=>el.scrollWidth>=el.clientWidth*3.9),'zoom creates an internal scroll rail');
    await scrub.press('End');
    try{await page.waitForFunction(()=>document.querySelector('#visualTrack .visual-clip:last-child').getAttribute('aria-pressed')==='true'&&!document.querySelector('#trim').matches(':disabled'));}
    catch(error){const state=await page.evaluate(()=>({seek:document.querySelector('#visualSeek').value,max:document.querySelector('#visualSeek').max,focused:document.activeElement?.id,trimDisabled:document.querySelector('#trim').matches(':disabled'),selected:[...document.querySelectorAll('#visualTrack .visual-clip')].map(el=>el.getAttribute('aria-pressed')),status:document.querySelector('#status').textContent}));throw Error('Keyboard End failed '+JSON.stringify(state),{cause:error});}
    assert.ok(await viewport.evaluate(el=>el.scrollLeft>0),'zoom follows selected playhead');
    await zoom.selectOption('1');
    assert.equal(await viewport.evaluate(el=>el.scrollLeft),0);
    assert.ok(await page.locator('#visualSnap').isChecked());
    const inGrip=page.locator('#visualTrimStart');await inGrip.scrollIntoViewIfNeeded();
    const inRect=await inGrip.boundingBox(),trackRect=await page.locator('#visualTrack').boundingBox();
    const total=Number(await page.locator('#projectSeek').getAttribute('max'));
    const sx=inRect.x+inRect.width/2,sy=inRect.y+inRect.height/2;
    await page.mouse.move(sx,sy);await page.mouse.down();await page.mouse.move(sx-1.45*trackRect.width/total,sy,{steps:5});
    assert.equal(await page.locator('#visualGhost').getAttribute('data-snapped'),'true');
    await page.mouse.up();
    await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled')&&Number(document.querySelector('#start').value)===0);
    await page.locator('#undo').click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    assert.equal(await start.inputValue(),'1.50');
    const originalOrder=await clips.allInnerTexts();
    await page.locator('#visualReorder').click();
    const lastBlock=visual.last();await lastBlock.scrollIntoViewIfNeeded();
    const lastRect=await lastBlock.boundingBox(),reorderRail=await page.locator('#visualTrack').boundingBox();
    const rx=lastRect.x+lastRect.width/2,ry=lastRect.y+lastRect.height/2;
    await page.mouse.move(rx,ry);await page.mouse.down();await page.mouse.move(reorderRail.x+2,ry,{steps:8});
    assert.equal(await page.locator('#visualDropLine').isVisible(),true);
    assert.deepEqual(await clips.allInnerTexts(),originalOrder,'no reorder before drop');
    await page.mouse.up();
    await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    assert.deepEqual(await clips.allInnerTexts(),[originalOrder[2],originalOrder[0],originalOrder[1]]);
    await page.locator('#undo').click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    assert.deepEqual(await clips.allInnerTexts(),originalOrder);
    await page.locator('#visualReorder').click();
    await visual.first().click();await page.waitForFunction(()=>!document.querySelector('#trim').matches(':disabled'));
    await page.locator('#visualMulti').click();await visual.last().click();
    assert.equal(await page.locator('#visualBatchCount').innerText(),'2 selected');
    await page.locator('#visualBatchDuplicate').click();
    await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===5&&!document.querySelector('#trim').matches(':disabled'));
    assert.deepEqual(await clips.allInnerTexts(),[...originalOrder,originalOrder[0],originalOrder[2]]);
    await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===3&&!document.querySelector('#trim').matches(':disabled'));
    await page.locator('#visualSelectAll').click();await page.locator('#visualBatchDelete').click();
    await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===0);
    assert.equal(await page.locator('#visualTimeline').isVisible(),false);
    await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===3&&!document.querySelector('#trim').matches(':disabled'));
    assert.deepEqual(await clips.allInnerTexts(),originalOrder);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no viewport overflow');
    assert.deepEqual(errors,[]);
    console.log('PASS',name,width,'timeline editing, zoom, ruler, reorder, batch duplicate/delete and export capability');
    await page.close();
   }
  }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
