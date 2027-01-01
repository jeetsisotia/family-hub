// Opt-in real-browser geometry check. Requires installed Playwright Chromium
// and WebKit binaries; a missing browser is a failure, not a skipped pass.
// Does NOT verify media decoding, export, or a physical iPhone.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium,webkit}=require('playwright');
const assets=new Map([
  ['/video-studio.html','text/html; charset=utf-8'],
  ['/video-studio.css','text/css; charset=utf-8'],
  ['/video-studio.mjs','text/javascript; charset=utf-8'],
  ['/video-export-verify.mjs','text/javascript; charset=utf-8'],
  ['/video-editor-core.mjs','text/javascript; charset=utf-8'],
  ['/video-turn-reverse.mjs','text/javascript; charset=utf-8'],['/video-effects.mjs','text/javascript; charset=utf-8'],['/video-text-styles.mjs','text/javascript; charset=utf-8'],['/video-cover.mjs','text/javascript; charset=utf-8'],['/video-templates.mjs','text/javascript; charset=utf-8'],['/video-overlay.mjs','text/javascript; charset=utf-8'],['/video-aac.mjs','text/javascript; charset=utf-8'],['/video-voice.mjs','text/javascript; charset=utf-8'],['/video-sounds.mjs','text/javascript; charset=utf-8'],
  ['/video-draft.mjs','text/javascript; charset=utf-8'],
  ['/video-autosave.mjs','text/javascript; charset=utf-8'],
  ['/video-draft-fingerprint.mjs','text/javascript; charset=utf-8'],
  ['/video-grade-advanced.mjs','text/javascript; charset=utf-8'],
  ['/video-grade-preview.mjs','text/javascript; charset=utf-8'],
  ['/video-grade-worker.mjs','text/javascript; charset=utf-8'],
  ['/video-auto-edit.mjs','text/javascript; charset=utf-8'],
  ['/video-auto-edit-apply.mjs','text/javascript; charset=utf-8'],
  ['/video-auto-edit-sampler.mjs','text/javascript; charset=utf-8']
]);
const server=createServer(async(req,res)=>{
  req.url=req.url.split('?')[0];
  if(req.method!=='GET'||!assets.has(req.url)){res.writeHead(404).end();return;}
  try{
    const bytes=await readFile(new URL('../../web'+req.url,import.meta.url));
    res.writeHead(200,{'Content-Type':assets.get(req.url),'Cache-Control':'no-store'}).end(bytes);
  }catch{res.writeHead(500).end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
const viewports=[
  [320,568],[360,800],[375,667],[390,844],[412,915],[430,932],[768,1024],[820,1180],
  [821,1000],[667,375],[760,390],[844,390],[915,412],[1024,768],[1440,900],[1920,1080]
];
const close=(a,b,why)=>assert.ok(Math.abs(a-b)<=2,why+' ('+a+' vs '+b+')');
async function geometry(page){
  return page.evaluate(()=>{
    const bounds=selector=>{
      const el=document.querySelector(selector),r=el.getBoundingClientRect();
      return {left:r.left,right:r.right,top:r.top+scrollY,bottom:r.bottom+scrollY,width:r.width,height:r.height};
    };
    const clips=document.querySelector('#clips'),v=document.documentElement;
    const preview=document.querySelector('#preview');
    return {
      pageWidth:v.clientWidth,scrollWidth:v.scrollWidth,
      header:bounds('.top-inner'),workspace:bounds('.workspace'),
      back:bounds('.back'),title:bounds('h1'),export:bounds('#export'),
      viewer:bounds('.viewer'),timeline:bounds('.timeline'),controls:bounds('.controls'),
      screen:bounds('.screen'),canvas:bounds('#preview'),seek:bounds('#seek'),
      clips:bounds('#clips'),clipScroll:clips.scrollWidth,clipWidth:clips.clientWidth,
      toolButtons:[...document.querySelectorAll('.tool-group button,.panel-picker button,#play,#export,#projectAspect,#playProject,#autoEditMode,#autoEditAnalyze,#previewQuality66,#exportProfile,.mobile-jump66 a,#cutPrevious66,#cutNext66,#export51Controls select,#export51Controls summary')].filter(el=>el.getClientRects().length).map(el=>{
        const r=el.getBoundingClientRect();return {label:el.textContent,left:r.left,right:r.right,height:r.height};
      }),
      objectFit:getComputedStyle(preview).objectFit
    };
  });
}
function verify(g,width,height,label){
  const two=width>820||(width>=760&&width>height&&height<=520);
  assert.ok(g.scrollWidth<=g.pageWidth+1,label+' page overflow');
  close(g.header.left,g.workspace.left,label+' header/workspace left');
  close(g.header.right,g.workspace.right,label+' header/workspace right');
  close(g.back.left,g.viewer.left,label+' header/content left gutter');
  close(g.export.right,two?g.controls.right:g.viewer.right,label+' header/content right gutter');
  assert.ok(g.back.right<=g.title.left+1,label+' header back overlap');
  assert.ok(g.title.right<=g.export.left+1,label+' header export overlap');
  close(g.viewer.left,g.timeline.left,label+' timeline left');
  close(g.viewer.right,g.timeline.right,label+' timeline right');
  assert.ok(g.timeline.top>=g.viewer.bottom&&g.timeline.top-g.viewer.bottom<=16,label+' timeline gap');
  assert.equal(g.objectFit,'contain',label+' aspect fit');
  assert.ok(g.canvas.left>=g.screen.left&&g.canvas.right<=g.screen.right+1,label+' preview bounds');
  assert.ok(g.seek.width>0,label+' seek usable');
  if(two){
    close(g.viewer.top,g.controls.top,label+' inspector top alignment');
    assert.ok(g.viewer.right<=g.controls.left,label+' desktop column overlap');
  }else{
    close(g.timeline.left,g.controls.left,label+' mobile left');
    close(g.timeline.right,g.controls.right,label+' mobile right');
    assert.ok(g.controls.top>=g.timeline.bottom,label+' mobile order');
  }
  for(const b of g.toolButtons){
    assert.ok(b.height>=43,label+' touch target '+b.label);
    assert.ok(b.left>=-1&&b.right<=g.pageWidth+1,label+' button overflow '+b.label);
  }
}
let failed=0;
try{
  for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
    let browser;
    try{
      browser=await engine.launch({headless:true});
      for(const [width,height] of viewports){
        const mobile=width<=820||height<=520;
        const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:mobile?2:1,hasTouch:mobile,isMobile:mobile});
        try{
          const errors=[];
          page.on('pageerror',e=>errors.push(e.message));
          await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
          await page.goto(origin+'/video-studio.html?studio=current',{waitUntil:'load'});
          await page.locator('#quick-panels').waitFor({state:'visible'});
          const label=name+' '+(mobile?'touch/mobile emulation':'desktop')+' '+width+'×'+height;
          const empty=await geometry(page);
          verify(empty,width,height,label+' empty');
          if(width===320){
            const allowed=await page.evaluate(async()=>{try{await fetch('./video-studio.html');return true;}catch{return false;}});
            assert.equal(allowed,false,label+' CSP blocks document fetch even to same origin');
          }

          await page.keyboard.press('Tab');
          assert.equal(await page.evaluate(()=>document.activeElement?.className),'skip66',label+' first focus is skip link');
          await page.keyboard.press('Enter');
          assert.equal(await page.evaluate(()=>document.activeElement?.id),'studioMain66',label+' skip target');
          if(width<=820){
            await page.locator('.mobile-jump66 a[href="#timeline66"]').tap();
            assert.equal(await page.evaluate(()=>document.activeElement?.id),'timeline66',label+' touch timeline navigation');
          }
          await page.locator('#previewQuality66').selectOption('eco');
          assert.equal(await page.locator('#previewQuality66').inputValue(),'eco');
          await page.locator('#export51Controls > summary').click();
          verify(await geometry(page),width,height,label+' export open');
          await page.locator('#export51Controls > summary').click();

          // Synthetic clips exercise scrolling and long names without needing
          // codecs or claiming import/export verification.
          await page.evaluate(()=>{
            const list=document.querySelector('#clips');
            for(let i=0;i<20;i++){
              const li=document.createElement('li');li.className='clip';
              const b=document.createElement('button');b.setAttribute('aria-pressed',String(i===0));
              const title=document.createElement('span');title.className='clip-name';title.textContent='Extremely_long_video_file_name_'+i+'.mov';
              const range=document.createElement('span');range.className='clip-range';range.textContent='0.00–58.75s';
              b.append(title,range);li.append(b);list.append(li);
            }
            const canvas=document.querySelector('#preview');
            canvas.width=480;canvas.height=960;
            document.querySelector('#empty').hidden=true;
            document.querySelector('#projectTransport').hidden=false;
            document.querySelector('#projectSeek').disabled=false;
            document.querySelector('#playProject').disabled=false;
            document.querySelector('#status').textContent='Long local filename: '+'x'.repeat(200);
          });
          const edit=await geometry(page);
          verify(edit,width,height,label+' populated');
          assert.ok(edit.clipScroll>edit.clipWidth,label+' internal clip scrolling');
          await page.locator('[data-panel="tone"]').click();
          assert.equal(await page.locator('#tone').isVisible(),true);
          const tone=await geometry(page);
          verify(tone,width,height,label+' tone');
          close(edit.timeline.top,tone.timeline.top,label+' inspector does not shift timeline');
          close(edit.viewer.top,tone.viewer.top,label+' inspector does not shift viewer');
          await page.locator('[data-panel="advanced"]').click();
          assert.equal(await page.locator('#advanced').isVisible(),true);
          await page.locator('.advanced-group').evaluateAll(groups=>groups.forEach(group=>group.open=true));
          const advanced=await geometry(page);
          verify(advanced,width,height,label+' advanced');
          close(edit.timeline.top,advanced.timeline.top,label+' advanced inspector does not shift timeline');
          close(edit.viewer.top,advanced.viewer.top,label+' advanced inspector does not shift viewer');
          assert.ok(await page.locator('#advancedBand').evaluate(el=>el.getBoundingClientRect().height>=44),label+' advanced colour range touch target');
          assert.deepEqual(errors,[],label+' page errors');
          console.log('PASS',label);
        }finally{await page.close();}
      }
    }catch(e){failed++;console.error('FAIL',name,e.message);}
    finally{await browser?.close();}
  }
}finally{await new Promise(resolve=>server.close(resolve));}
if(failed)process.exitCode=1;
