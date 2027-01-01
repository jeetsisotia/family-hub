// Opt-in real-browser Auto Edit acceptance with generated footage only.
// Both Chromium and WebKit, desktop and touch viewport contexts, are required.
// --oracle-only checks synthetic media and the local planner, NOT browser
// playback, actual Safari/Android, or release readiness.
import {watchStalls,stallEvidence} from './browser-stall-evidence.mjs';
import assert from 'node:assert/strict';
import {verifyTouchActivation} from './video-browser-trusted-input.mjs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {newProject,addClip} from '../../web/video-editor-core.mjs';
import {autoEditSamplePlan} from '../../web/video-auto-edit-sampler.mjs';
import {analyzeClipFrames,suggestAutoEdits} from '../../web/video-auto-edit.mjs';
import {applyAutoEditSuggestion} from '../../web/video-auto-edit-apply.mjs';
import {parseVideoDraft,parsePortableVideoDraft} from '../../web/video-draft.mjs';
import {fingerprintVideoDraftSource} from '../../web/video-draft-fingerprint.mjs';

const temp=await mkdtemp(join(tmpdir(),'sarah-auto-edit-'));
const paths=[join(temp,'landscape.mp4'),join(temp,'portrait.mp4')];
const frames=[{width:320,height:180},{width:180,height:320}];
const sourceRoot=new URL('../../web/',import.meta.url);
const config={mode:'custom',aspect:'source',targetSeconds:4};
const args=process.argv.slice(2),oracleOnly=args.includes('--oracle-only');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const assets=new Map([
  ['/video-studio.html','text/html; charset=utf-8'],
  ['/video-studio.css','text/css; charset=utf-8'],
  ['/video-studio.webmanifest','application/manifest+json'],['/video-studio-icon-192.png','image/png'],['/video-studio-touch-icon.png','image/png'],
  ['/video-studio.mjs','text/javascript; charset=utf-8'],
  ['/video-export-verify.mjs','text/javascript; charset=utf-8'],
  ['/video-offline-export.mjs','text/javascript; charset=utf-8'],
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
  if(req.method==='GET'&&req.url==='/favicon.ico'){res.writeHead(204).end();return;}
  req.url=req.url.split('?')[0];
  if(req.method!=='GET'||!assets.has(req.url)){res.writeHead(404).end();return;}
  try{
    const body=await readFile(new URL(req.url.slice(1),sourceRoot));
    res.writeHead(200,{'Content-Type':assets.get(req.url),'Cache-Control':'no-store'}).end(body);
  }catch{res.writeHead(500).end();}
});
function run(cmd,args){
  const r=spawnSync(cmd,args,{maxBuffer:8*1024*1024,timeout:30000});
  if(r.error||r.status!==0)throw new Error(cmd+' failed: '+(r.error?.message||r.stderr?.toString().slice(-1500)));
  return r.stdout;
}
const ff=args=>run('ffmpeg',['-nostdin','-hide_banner','-threads','1',...args]);
function generate(path,{width,height},index){
  const size=width+'x'+height;
  // Distinct motion/detail, exposure and scene transitions; no personal
  // footage, identity information, external asset or network dependency.
  const inputs=index===0?
    ['color=c=gray:s='+size+':r=30:d=2','testsrc2=s='+size+':r=30:d=2','color=c=black:s='+size+':r=30:d=2']:
    ['smptebars=s='+size+':r=30:d=2','color=c=red:s='+size+':r=30:d=2','color=c=blue:s='+size+':r=30:d=2'];
  ff(['-loglevel','error','-filter_complex_threads','1',
    ...inputs.flatMap(input=>['-f','lavfi','-i',input]),
    '-f','lavfi','-i','sine=frequency='+([440,880][index])+':sample_rate=48000:duration=6',
    '-filter_complex','[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]','-map','[v]','-map','3:a',
    '-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart','-y',path]);
}
function sceneMatches(name,time,{r,g,b,colorful}){
  return name==='landscape.mp4'?
    (time<2?Math.min(r,g,b)>100&&Math.max(r,g,b)<155&&colorful<.05:time<4?colorful>.2:Math.max(r,g,b)<20):
    (time<2?colorful>.2:time<4?r>180&&g<40&&b<40:b>180&&r<40&&g<40);
}
async function calibrate(){
  let project=newProject();
  for(let i=0;i<paths.length;i++){
    generate(paths[i],frames[i],i);
    const meta=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',paths[i]]).toString());
    const video=meta.streams.find(s=>s.codec_type==='video');
    assert.ok(video&&meta.streams.some(s=>s.codec_type==='audio'));
    assert.deepEqual([video.width,video.height],[frames[i].width,frames[i].height]);
    assert.equal(Number(meta.format.duration),6);
    project=addClip(project,{id:'src'+i,name:basename(paths[i]),type:'video/mp4',size:(await readFile(paths[i])).length,
      duration:6,...frames[i]},'clip'+i);
  }
  const plan=autoEditSamplePlan(project),analyses=plan.map(({times},i)=>{
    const width=i===0?96:54,height=i===0?54:96;
    const samples=times.map(time=>{
      const rgba=ff(['-v','error','-ss',String(time),'-i',paths[i],'-frames:v','1','-vf','scale='+width+':'+height,
        '-pix_fmt','rgba','-f','rawvideo','pipe:1']);
      assert.equal(rgba.length,width*height*4);
      let r=0,g=0,b=0,colorful=0;
      for(let j=0;j<rgba.length;j+=4){r+=rgba[j];g+=rgba[j+1];b+=rgba[j+2];if(Math.max(rgba[j],rgba[j+1],rgba[j+2])-Math.min(rgba[j],rgba[j+1],rgba[j+2])>35)colorful++;}
      const n=rgba.length/4,stats={r:r/n,g:g/n,b:b/n,colorful:colorful/n};
      assert.ok(sceneMatches(basename(paths[i]),time,stats),'synthetic scene oracle '+basename(paths[i])+' '+time+' s '+JSON.stringify(stats));
      return {time,width,height,pixels:new Uint8Array(rgba)};
    });
    return analyzeClipFrames(project.clips[i],samples);
  });
  const result=suggestAutoEdits(project,analyses,config);
  assert.ok(result.variants.length>=2,'fixture must produce at least two distinct alternatives');
  assert.ok(analyses.some(a=>a.frames.some(f=>f.sceneChange>.3)),'fixture has measurable visual changes');
  for(let i=0;i<result.variants.length;i++){
    const proposal=result.variants[i],next=applyAutoEditSuggestion(project,project,result,i);
    assert.ok(proposal.duration<=config.targetSeconds+1e-9&&proposal.duration>0);
    assert.equal(next.aspect??'source',config.aspect);
    assert.equal(next.clips.length,proposal.segments.length);
  }
  const reels=suggestAutoEdits(project,analyses,{mode:'reels'});
  assert.equal(reels.aspect,'9:16');assert.ok(reels.variants[0]?.segments.length>1,'Reels fixture needs multiple clips');
  console.log('PASS synthetic source / offline analysis oracle (NOT browser):',JSON.stringify(result.variants.map(v=>({style:v.style,duration:v.duration,ranges:v.segments.map(s=>[s.clipId,s.start,s.end])}))));
  return Promise.all(paths.map(async path=>sha(await readFile(path))));
}

async function snapshot(page){
  return page.evaluate(()=>({
    aspect:document.querySelector('#projectAspect').value,
    duration:Number(document.querySelector('#projectSeek').max),
    clips:[...document.querySelectorAll('#clips li')].map(li=>({
      name:li.querySelector('.clip-name')?.textContent,
      range:li.querySelector('.clip-range')?.textContent
    })),
    undo:document.querySelector('#undo').disabled,
    redo:document.querySelector('#redo').disabled
  }));
}
async function selectedHash(page,index){
  await page.locator('#clips button').nth(index).click();
  await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true'&&!document.querySelector('#editor').disabled,index);
  return page.evaluate(async()=>{
    const url=document.querySelector('#player').currentSrc;
    if(!url.startsWith('blob:'+location.origin+'/'))throw new Error('Expected locally decoded File URL.');
    // Test-only capture of the exact File passed to createObjectURL. Reading
    // the File directly preserves the production connect-src 'none' policy.
    const file=window.__autoEditFixture.localFiles.get(url);
    if(!(file instanceof File))throw new Error('Expected selected local File in test fixture.');
    const bytes=await file.arrayBuffer();
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  });
}
async function browserCheck(browser,origin,context,hashes){
  const page=await browser.newPage({...context,acceptDownloads:true});await watchStalls(page);
  page.setDefaultTimeout(20000);
  const errors=[],external=[],unexpected=[];
  page.on('pageerror',e=>errors.push(e.message));
  const allowed=url=>url.startsWith('blob:'+origin+'/')||url===origin+'/favicon.ico'||
    [...assets.keys()].some(path=>url.split('?')[0]===origin+path);
  page.on('request',request=>{
    const url=request.url();
    if(!url.startsWith(origin+'/')&&!url.startsWith('blob:'+origin+'/'))external.push(url);
    if(request.method()!=='GET'||!allowed(url))unexpected.push(request.method()+' '+url);
  });
  await page.route('**/*',route=>allowed(route.request().url())&&route.request().method()==='GET'?route.continue():route.abort());
  // Deterministic cancellation check: on the SECONDARY, explicitly marked sampling
  // decoder only, delay a seek completion notification until Cancel. This
  // fixture hook does not change shipping code or the ordinary analysis run.
  await page.addInitScript(()=>{
    window.__autoEditFixture={hold:false,blocked:0,localFiles:new Map(),sampleEvidence:[]};
    // Diagnostic only: capture actual small synthetic analysis-canvas pixels
    // at the decoder's reported source clock. The planner/fixtures still
    // require distinct alternatives and never substitute oracle pixels.
    const draw=CanvasRenderingContext2D.prototype.drawImage,read=CanvasRenderingContext2D.prototype.getImageData,marked=new WeakMap();
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
      const out=draw.call(this,source,...args);
      if(source instanceof HTMLVideoElement&&source.hasAttribute('data-video-analysis-decoder')&&this.canvas.width<=96&&this.canvas.height<=96){
        marked.set(this,{path:'video',name:window.__autoEditFixture.localFiles.get(source.currentSrc)?.name??'',time:source.currentTime});
      }else if(typeof VideoFrame==='function'&&source instanceof VideoFrame&&this.canvas.width<=96&&this.canvas.height<=96){
        marked.set(this,{path:'VideoFrame',name:marked.get(this)?.name??'',time:source.timestamp/1e6});
      }else marked.delete(this);
      return out;
    };
    CanvasRenderingContext2D.prototype.getImageData=function(...args){
      const out=read.apply(this,args),sample=marked.get(this),evidence=window.__autoEditFixture.sampleEvidence;
      if(sample&&evidence.length<100){const a=out.data;let alpha=0,r=0,g=0,b=0,colorful=0;for(let i=0;i<a.length;i+=4){r+=a[i];g+=a[i+1];b+=a[i+2];alpha+=a[i+3];if(a[i+3]>0&&Math.max(a[i],a[i+1],a[i+2])-Math.min(a[i],a[i+1],a[i+2])>35)colorful++;}const n=a.length/4;evidence.push({...sample,r:Math.round(r/n),g:Math.round(g/n),b:Math.round(b/n),alpha:Math.round(alpha/n),colorful:colorful/n});}
      return out;
    };
    const makeURL=URL.createObjectURL.bind(URL),revokeURL=URL.revokeObjectURL.bind(URL);
    URL.createObjectURL=blob=>{const url=makeURL(blob);if(blob instanceof File)window.__autoEditFixture.localFiles.set(url,blob);return url;};
    URL.revokeObjectURL=url=>{window.__autoEditFixture.localFiles.delete(url);return revokeURL(url);};
    const create=document.createElement.bind(document);
    document.createElement=function(tag,...args){
      const element=create(tag,...args);
      if(String(tag).toLowerCase()==='video'){
        element.addEventListener('seeked',event=>{
          if(window.__autoEditFixture.hold&&element.hasAttribute('data-video-analysis-decoder')){
            window.__autoEditFixture.blocked++;event.stopImmediatePropagation();
          }
        },true);
      }
      return element;
    };
  });
  const apply=page.locator('[data-auto-edit-apply]');
  const completedDraft=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#autoEditAnalyze').disabled&&
      document.querySelector('#autoEditProgressRow').hidden,{},{timeout:190000});
    assert.ok(await apply.count()>0,await page.locator('#autoEditStatus').innerText());
    await apply.first().waitFor({state:'visible'});
  };
  try{
    await page.goto(origin+'/video-studio.html?studio=current',{waitUntil:'load'});
    for(let i=0;i<paths.length;i++){
      await page.locator('#files').setInputFiles(paths[i]);
      await page.waitForFunction(count=>document.querySelectorAll('#clips li').length===count&&!document.querySelector('#editor').disabled,i+1);
    }
    for(let i=0;i<paths.length;i++)assert.equal(await selectedHash(page,i),hashes[i]);
    const before=await snapshot(page);
    assert.equal(before.aspect,'source');assert.equal(before.duration,12);assert.equal(before.clips.length,2);
    const mode=page.locator('#autoEditMode'),analyze=page.locator('#autoEditAnalyze');
    const options=await mode.locator('option').evaluateAll(els=>els.map(e=>e.value));
    for(const preset of ['reels','story','post','vlog','cinematic','travel','custom'])assert.ok(options.includes(preset),'missing '+preset+' format');
    await mode.selectOption('custom');
    await page.locator('#autoEditTarget').fill('4');
    if(context.hasTouch)await verifyTouchActivation(page,'#autoEditAnalyze',completedDraft);
    else{await analyze.click();await completedDraft();}
    assert.ok(await apply.count()>=2,'actual decoded footage must offer distinct alternatives: '+await page.locator('#autoEditStatus').innerText()+'; cards='+await apply.count()+'; decoded sample evidence='+JSON.stringify(await page.evaluate(()=>window.__autoEditFixture.sampleEvidence)));
    // The generated footage has known gray/test-pattern/black and
    // bars/red/blue two-second scenes. Require actual sampled pixels at
    // every requested interior position, not merely the requested clock.
    const evidence=await page.evaluate(()=>window.__autoEditFixture.sampleEvidence);
    for(const name of ['landscape.mp4','portrait.mp4'])for(let i=0;i<12;i++){
      const time=.25+i*.5;
      const frame=evidence.filter(e=>e.name===name&&Math.abs(e.time-time)<=.05&&e.alpha>=240).at(-1);
      assert.ok(frame,'missing opaque sample '+name+' '+time+' s');
      assert.ok(sceneMatches(name,time,frame),'wrong decoded scene '+name+' '+time+' s: '+JSON.stringify(frame));
    }
    const progress=await page.locator('#autoEditProgress').evaluate(el=>({value:el.value,max:el.max}));
    assert.ok(progress.max>0&&progress.value===progress.max,'sample progress completed');
    assert.equal(await page.locator('#autoEditProgressRow').isHidden(),true);
    assert.ok(await page.evaluate(()=>{
      const root=document.documentElement;return root.scrollWidth<=root.clientWidth+1&&
        [...document.querySelectorAll('[data-auto-edit-apply]')].every(button=>{const b=button.getBoundingClientRect();return b.height>=43&&b.left>=-1&&b.right<=root.clientWidth+1;});
    }),'responsive draft cards and touch target bounds');
    assert.deepEqual(await snapshot(page),before,'analysis must not modify timeline or history');
    assert.match(await page.locator('#autoEditStatus').innerText(),/local|suggestion|draft|option/i);
    // W56: inspect evidence and change the draft without committing any edits.
    const review=page.locator('.auto-edit-card').first().locator('details');
    await review.locator('summary').click();
    assert.match(await review.innerText(),/Visual rank .* evidence/);
    const cuts=review.locator('input[data-auto-edit-review="cut"]');
    assert.ok(await cuts.count()>0);
    for(let i=0;i<await cuts.count();i++)await cuts.nth(i).uncheck();
    assert.equal(await apply.first().isDisabled(),true);
    assert.match(await review.innerText(),/Keeps 0.000 s/);
    await cuts.last().check();assert.equal(await apply.first().isEnabled(),true);
    assert.match(await review.innerText(),/Draft timeline: 0.000/);
    assert.deepEqual(await snapshot(page),before);
    // Explicit discard must leave the original timeline untouched.
    await page.locator('#autoEditDiscard').click();
    await apply.first().waitFor({state:'detached'});
    assert.deepEqual(await snapshot(page),before);
    // Repeat analysis for actual explicit application.
    if(context.hasTouch)await verifyTouchActivation(page,'#autoEditAnalyze',completedDraft);
    else{await analyze.click();await completedDraft();}
    await apply.first().click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#clips li'));
    const edited=await snapshot(page);
    assert.equal(edited.aspect,'source','custom uses original framing');
    assert.ok(edited.duration>0&&edited.duration<=4+1e-7,'applied custom duration');
    assert.notDeepEqual(edited.clips,before.clips,'explicit apply changes timeline');
    const bySource=new Map();
    for(const c of edited.clips){
      assert.ok(paths.map(path=>basename(path)).includes(c.name),'preserved original source');
      const match=c.range.match(/^([\d.]+)–([\d.]+)s$/);
      assert.ok(match,'source range shown');const [,a,b]=match.map(Number);
      assert.ok(a>=0&&b<=6&&b>a);
      const ranges=bySource.get(c.name)||[];
      assert.ok(ranges.every(([start,end])=>b<=start+.01||a>=end-.01),'no overlapping source ranges');
      ranges.push([a,b]);bySource.set(c.name,ranges);
    }
    if(edited.clips.length>1)assert.equal(await page.locator('#export').isEnabled(),await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext)&&typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].some(t=>MediaRecorder.isTypeSupported(t))),'sequence export follows encoder capabilities');
    await page.locator('#undo').click();
    await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled);
    const restored=await snapshot(page);
    assert.deepEqual(restored,{...before,redo:false},'one Undo restores original timeline and aspect');
    for(let i=0;i<paths.length;i++)assert.equal(await selectedHash(page,i),hashes[i],'source bytes unchanged after Undo');
    // Cancel during a real seek wait. Any stale proposal would be a failure.
    await page.evaluate(()=>{window.__autoEditFixture.hold=true;});
    await (context.hasTouch?analyze.tap():analyze.click());
    await page.waitForFunction(()=>window.__autoEditFixture.blocked>0&&
      !document.querySelector('#autoEditCancel').disabled,{},{timeout:15000});
    assert.equal(await page.locator('#autoEditProgressRow').isVisible(),true,'real analysis seek waiting with progress visible');
    await page.locator('#autoEditCancel').click();
    await page.waitForFunction(()=>!document.querySelector('#autoEditAnalyze').disabled);
    await page.evaluate(()=>{window.__autoEditFixture.hold=false;});
    assert.match(await page.locator('#autoEditStatus').innerText(),/cancel/i);
    assert.equal(await apply.count(),0,'cancelled analysis cannot expose a stale suggestion');
    assert.deepEqual(await snapshot(page),restored,'cancellation does not change project or history');
    // Fresh success after cancel; changing mode invalidates old candidates.
    if(context.hasTouch)await verifyTouchActivation(page,'#autoEditAnalyze',completedDraft);
    else{await analyze.click();await completedDraft();}
    await mode.selectOption('reels');
    await apply.first().waitFor({state:'detached'});
    assert.deepEqual(await snapshot(page),restored);
    // Actual preset application must change framing, not just offer a label.
    if(context.hasTouch)await verifyTouchActivation(page,'#autoEditAnalyze',completedDraft);
    else{await analyze.click();await completedDraft();}
    assert.match(await page.locator('#autoEditStatus').innerText(),/9:16/);
    await apply.first().click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#projectAspect').value==='9:16');
    assert.equal(await page.locator('#export').isEnabled(),await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext)&&typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].some(t=>MediaRecorder.isTypeSupported(t))),'preset sequence export follows encoder capabilities');
    const portrait=await snapshot(page);assert.ok(portrait.duration<=30&&portrait.clips.length>1);
    await page.locator('#undo').click();
    await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled);
    assert.deepEqual(await snapshot(page),restored,'Undo restores preset framing and timeline');
    // Save an independently editable local metadata snapshot; exercise real
    // original File selection, cancellation, explicit confirmation and Undo.
    await page.locator('#projectAspect').selectOption('9:16');
    const expectedDraft=await snapshot(page);
    await page.locator('#draftSave').click();
    await page.locator('#draftDownload').waitFor({state:'visible'});
    const event=page.waitForEvent('download');await page.locator('#draftDownload').click();
    const download=await event,draftDirectory=await mkdtemp(join(temp,'draft-'));
    const manifest=join(draftDirectory,'project.json');await download.saveAs(manifest);
    const parsed=parseVideoDraft(await readFile(manifest,'utf8'));
    assert.equal(parsed.project.aspect,'9:16');assert.equal(parsed.project.clips.length,2);
    assert.deepEqual(parsed.sources.map(source=>source.name),paths.map(path=>basename(path)));
    await page.locator('#undo').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#projectAspect').value==='source');
    const priorDraftProject=await snapshot(page);
    await page.locator('#draftOpen').setInputFiles(manifest);
    await page.locator('#draftRelink').waitFor({state:'visible'});
    assert.match(await page.locator('#draftSource').innerText(),/Source 1 of 2: landscape\.mp4/);
    await page.locator('#draftRelink').setInputFiles(paths[1]);
    await page.waitForFunction(()=>document.querySelector('#draftStatus').textContent.includes('does not match')&&!document.querySelector('#draftRelink').disabled);
    await page.locator('#draftCancel').click();
    assert.deepEqual(await snapshot(page),priorDraftProject,'wrong file and cancellation leave current timeline/history unchanged');
    await page.locator('#draftOpen').setInputFiles(manifest);
    await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled);
    await page.locator('#draftRelink').setInputFiles(paths[0]);
    await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled&&document.querySelector('#draftSource').textContent.includes('Source 2 of 2: portrait.mp4'));
    await page.locator('#draftRelink').setInputFiles(paths[1]);
    await page.locator('#draftConfirm').waitFor({state:'visible'});
    assert.equal(await page.locator('#draftRestore').isDisabled(),true,'metadata match is not identity confirmation');
    await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#projectAspect').value==='9:16');
    const actualDraft=await snapshot(page);
    assert.deepEqual(actualDraft,{...expectedDraft,undo:false,redo:true},'restored timeline and aspect match saved draft');
    for(let i=0;i<paths.length;i++)assert.equal(await selectedHash(page,i),hashes[i],'restored local source bytes match fixture');
    await page.locator('#undo').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#projectAspect').value==='source');
    assert.deepEqual(await snapshot(page),priorDraftProject,'one Undo restores prior project after relink');
    // Verified drafts use real local File/Blob WebCrypto, never the legacy
    // metadata path. A tampered manifest digest cannot accept identical
    // metadata and decoded video; retry with the untouched local draft.
    await page.locator('#projectAspect').selectOption('9:16');
    await page.locator('#draftVerifiedSave').click();
    await page.locator('#draftDownload').waitFor({state:'visible',timeout:30000});
    const verifiedEvent=page.waitForEvent('download');await page.locator('#draftDownload').click();
    const verifiedDownload=await verifiedEvent,verifiedPath=join(draftDirectory,'verified.json');
    await verifiedDownload.saveAs(verifiedPath);
    const verifiedText=await readFile(verifiedPath,'utf8'),verified=parsePortableVideoDraft(verifiedText);
    assert.equal(verified.verification,'content');assert.throws(()=>parseVideoDraft(verifiedText));
    for(const [index,path] of paths.entries()){
      assert.equal(verified.sources[index].name,basename(path));
      assert.equal(verified.fingerprints[index].fingerprint,await fingerprintVideoDraftSource(new Blob([await readFile(path)])));
    }
    const altered=JSON.parse(verifiedText);altered.sources[0].fingerprint=altered.sources[0].fingerprint.replace(/[0-9a-f]$/,value=>value==='0'?'1':'0');
    const badPath=join(draftDirectory,'changed-fingerprint.json');await writeFile(badPath,JSON.stringify(altered));
    await page.locator('#undo').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#projectAspect').value==='source');
    const beforeVerified=await snapshot(page);
    await page.locator('#draftOpen').setInputFiles(badPath);
    await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled);
    await page.locator('#draftRelink').setInputFiles(paths[0]);
    await page.waitForFunction(()=>/content does not match/.test(document.querySelector('#draftStatus').textContent)&&!document.querySelector('#draftRelink').disabled);
    assert.equal(await page.locator('#draftRestore').isVisible(),false);
    await page.locator('#draftCancel').click();assert.deepEqual(await snapshot(page),beforeVerified);
    await page.locator('#draftOpen').setInputFiles(verifiedPath);
    await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled);
    await page.locator('#draftRelink').setInputFiles(paths[0]);
    await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled&&document.querySelector('#draftSource').textContent.includes('Source 2 of 2: portrait.mp4'));
    await page.locator('#draftRelink').setInputFiles(paths[1]);
    await page.locator('#draftConfirm').waitFor({state:'visible'});
    assert.equal(await page.locator('#draftRestore').isDisabled(),true,'verified content still requires explicit confirmation');
    assert.match(await page.locator('#draftConfirmText').innerText(),/do not authenticate/);
    await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#projectAspect').value==='9:16');
    for(let i=0;i<paths.length;i++)assert.equal(await selectedHash(page,i),hashes[i]);
    await page.locator('#undo').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#projectAspect').value==='source');
    assert.deepEqual(await snapshot(page),beforeVerified,'verified restoration is one undoable step');

    assert.deepEqual(errors,[]);assert.deepEqual(external,[],'no external requests');assert.deepEqual(unexpected,[],'only allowed local shell/File GET requests');
  }catch(error){console.error('STALL EVIDENCE',await stallEvidence(page,['draftStatus','draftSource','status']));throw error;}
  finally{await page.close();}
}
let failed=0;
try{
  assert.ok(new Set(args).size===args.length&&args.every(a=>a==='--oracle-only'),'unknown or duplicate arguments');
  const hashes=await calibrate();
  if(!oracleOnly){
    const require=createRequire(import.meta.url),{chromium,webkit}=require('playwright');
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const origin='http://127.0.0.1:'+server.address().port;
    for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
      let browser;
      try{
        browser=await engine.launch({headless:true});
        for(const [label,context] of [
          ['desktop',{viewport:{width:1440,height:900},deviceScaleFactor:1}],
          ['touch/mobile emulation',{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}]
        ]){
          try{await browserCheck(browser,origin,context,hashes);console.log('PASS',name,label,'local analysis/apply/Undo/cancel/discard');}
          catch(e){failed++;console.error('FAIL',name,label,e.message);}
        }
      }catch(e){failed++;console.error('FAIL',name,e.message);}
      finally{await browser?.close();}
    }
  }
  for(let i=0;i<paths.length;i++)assert.equal(sha(await readFile(paths[i])),hashes[i],'on-disk fixture unchanged');
}finally{
  if(server.listening)await new Promise(resolve=>server.close(resolve));
  await rm(temp,{recursive:true,force:true});
}
if(failed)process.exitCode=1;
