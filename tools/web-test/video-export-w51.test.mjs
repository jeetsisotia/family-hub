import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as m from '../../web/video-editor-core.mjs';
const source=(w=3840,h=2160,duration=2)=>({id:'s',name:'clip.mp4',type:'video/mp4',size:100,duration,width:w,height:h});
const p=(src=source())=>m.addClip(m.newProject(),src,'c');
const settings=(v={})=>({profile:'standard',format:'auto',fps:30,bitrate:0,audioBitrate:128000,mode:'auto',encoder:'auto',...v});
const plan=(project,opts={})=>m.advancedExportPlan51(project,m.exportPlan(project),settings(opts));
test('W51 4K and 60 target are source-capped with bounded dimensions, bitrate and audio',()=>{
 const project=p(),out=plan(project,{profile:'uhd',fps:60,bitrate:20e6,audioBitrate:192000});
 assert.equal(out.width,3840);assert.equal(out.height,2160);assert.equal(out.fps,60);assert.equal(out.videoBitrate,20e6);assert.equal(out.audioBitrate,192000);assert.equal(out.export51,true);
 m.validateRecordingSize51({...out,segments:[{clip:out.clip}]});assert.throws(()=>m.validateRecordingSize51({...out,export51:false,segments:[{clip:out.clip}]}));
 const smaller=plan(p(source(640,360)),{profile:'uhd'});assert.equal(smaller.width,640);assert.equal(smaller.height,360);
 const square=plan(p(source(4096,4096)),{profile:'uhd'});assert.ok(square.width*square.height<=3840*2160);assert.equal(square.width,square.height);
 const vertical=plan(m.setProjectAspect(project,'9:16'),{profile:'uhd'});assert.deepEqual([vertical.width,vertical.height],[2160,3840]);
});
test('4K keeps looks and colour layers, for exact rendering only, and too much recording memory is refused',()=>{
 const project=m.setClipTools(p(),'c',{color50:{mix:1,autoExposure:false,autoWhiteBalance:false,look:'natural',scenes:[{time:0,exposure:0,gain:[1,1,1],confidence:0}]}});
 for(const [w,h] of [[3840,2160],[2160,3840]]){const big=plan({...project,clips:project.clips.map(c=>({...c,source:source(w,h)}))},{profile:'uhd'});assert.deepEqual([big.width,big.height,big.large99],[w,h,true]);}assert.ok(plan(project).width<=1280);
 const long=s=>m.exportNotes99(project,{width:640,height:360,stream54:true,duration:s},'compact').join(' ');assert.match(long(600),/20 minutes or more on a slow device/);assert.doesNotMatch(long(180),/twice its length/);
 const big=plan(project,{profile:'uhd'});assert.match(m.exportNotes99(project,big,'uhd').join(' '),/Colour changes at this size can take several times as long/);assert.doesNotMatch(m.exportNotes99(project,plan(project,{profile:'fullhd'}),'fullhd').join(' '),/several times/);
 assert.throws(()=>plan(p(source(3840,2160,60)),{profile:'uhd',fps:60}),/100 MiB/);
 assert.throws(()=>plan(p(),{bitrate:50_000_001}));assert.throws(()=>plan(p(),{fps:59}));assert.throws(()=>plan(p(),{bitrate:10000}));
});
test('light sliders keep the chosen size, in both directions; what still needs a smaller file is named',()=>{
 const lit=x=>({...x,clips:x.clips.map(c=>({...c,grade:{...c.grade,exposure:20,shadows:-30,vibrance:10}}))});
 for(const [w,h] of [[3840,2160],[2160,3840]]){const out=plan(lit(p(source(w,h))),{profile:'uhd'});assert.deepEqual([out.width,out.height],[w,h]);assert.equal(out.light95,true);assert.equal(m.fileSize93(lit(p(source(w,h))),'uhd').width,w);}
 const both=m.setClipTools(lit(p()),'c',{color50:{mix:1,autoExposure:false,autoWhiteBalance:false,look:'natural',scenes:[{time:0,exposure:0,gain:[1,1,1],confidence:0}]}});
 const most=plan(both,{profile:'uhd'});assert.deepEqual([most.width,most.height,most.large99],[3840,2160,true]);
 const full=plan(both,{profile:'fullhd'});assert.deepEqual([full.width,full.height,full.large99],[1920,1080,true]);assert.equal('large99' in plan(both),false);assert.throws(()=>plan(both,{profile:'fullhd',encoder:'efficient'}),/power-efficient/);
 // Anything that is not only colour keeps the smaller limit, alone or beside a look.
 const sharp=m.setClipTools(both,'c',{enhance:{denoise:0,sharpen:.5,upscale:false}});
 assert.throws(()=>plan(sharp,{profile:'fullhd'}),e=>/a mask, background, sharpening.*1280 px\. Choose Standard/.test(e.message)&&!/curves/.test(e.message));
 // The largest 4K shapes fit the colour code; one row more does not.
 for(const f of [d=>m.applyColor47Pixels(d,m.COLOR47_DEFAULT),d=>m.applyFinish48(d,3840,d.length/15360,m.COLOR48_DEFAULT,0),d=>m.applyColorStack49(d,3840,d.length/15360,[])]){f(new Uint8ClampedArray(3840*2160*4));assert.throws(()=>f(new Uint8ClampedArray(3840*2161*4)));}
});
test('a cross-dissolve keeps the chosen size, but only for exact rendering',()=>{
 let two=p(source(3840,2160));two=m.editVisualEffects({...two,clips:[two.clips[0],{...two.clips[0],id:'d'}]},'d',{dissolve:.5});
 const seq=v=>m.advancedExportPlan51(two,m.experimentalSequenceExportPlan(two),settings(v)),big=seq({profile:'uhd'});
 assert.deepEqual([big.width,big.height,big.large99],[3840,2160,true]);assert.equal(m.fileSize93(two,'uhd').width,3840);assert.equal('large99' in seq({profile:'standard'}),false);
 const exact=m.timingFallbackPlan82(two,big);assert.deepEqual([exact.width,exact.height,exact.offline52],[3840,2160,true]);
 assert.throws(()=>seq({profile:'fullhd',encoder:'efficient'}),/power-efficient/);
 // Over 60 seconds too: written to disk, and still only by exact rendering.
 const long=m.advancedExportPlan51(two,m.longSequenceExportPlan54(two),settings({profile:'uhd'}));assert.deepEqual([long.width,long.large99,long.stream54],[3840,true,true]);
 const longExact=m.timingFallbackPlan82(two,long);assert.deepEqual([longExact.width,longExact.offline52,longExact.stream54],[3840,true,true]);
});
test('the rate behind the 60 FPS note is read one file at a time and stopped when nobody needs it',async()=>{
 const code=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),part=code.slice(code.indexOf('const rates99=new Map();'),code.indexOf('let left99=null;'));
 const ids=Array.from({length:32},(_,i)=>'s'+i),sources=new Map(ids.map(id=>[id,{file:{id}}])),reads=[],note={textContent:'',hidden:true};let fps=60,seen=null,saving=false;
 const vm={$:id=>id==='sizeNote99'?note:{value:'standard'},sources,busy:()=>saving,project:()=>({clips:[...sources.keys()].map(id=>({source:{id}}))}),exportChoice:()=>({plan:{fps}}),editorCore:{exportNotes99:(p,plan,profile,known)=>{seen=known;return[];}},
  pictureTimes92:(id,signal)=>new Promise((ok,no)=>{reads.push({id,ok,signal});signal.addEventListener('abort',()=>no(Error('stopped')));})};
 const sync=new Function(...Object.keys(vm),part+'return ()=>syncSizeNote99(exportChoice());')(...Object.values(vm)),rest=()=>new Promise(ok=>setTimeout(ok));
 const open=()=>reads.filter(r=>!r.done&&!r.signal.aborted).length,end=async r=>{r.done=true;r.ok([0,1/30,2/30]);await rest();};
 sync();sync();assert.equal(reads.length,1);await end(reads[0]);assert.equal(reads.length,2);assert.ok(Math.abs(seen.get('s0')-30)<.01);
 fps=30;sync();await rest();assert.equal(open(),0);assert.equal(reads.length,2,'30 FPS stops it');
 fps=60;sync();assert.equal(reads.length,3);assert.equal(reads[2].id,'s1');sources.delete('s1');sync();await rest();assert.ok(reads[2].signal.aborted);assert.equal(reads[3].id,'s2');
 saving=true;sync();await rest();assert.equal(open(),0,'saving stops it');saving=false;sync();assert.equal(open(),1);assert.equal(reads.at(-1).id,'s2');
 sources.set('s0',{file:{id:'new'}});await end(reads.at(-1));assert.equal(reads.at(-1).id,'s0','a replaced file is read again');assert.equal(seen.has('s0'),false);
 while(open())await end(reads.find(r=>!r.done&&!r.signal.aborted));assert.equal(seen.size,31);const n=reads.length;sync();assert.equal(reads.length,n,'each file once');
});
test('what a chosen size or 60 FPS cannot add is said before saving, only when it is known',()=>{
 const small=p(source(1280,720)),say=(x,v,rate)=>m.exportNotes99(x,plan(x,v),v.profile,new Map(rate?[['s',rate]]:[]));const id=small.clips[0].source.id,rated=(x,v,r)=>m.exportNotes99(x,plan(x,v),v.profile,new Map([[id,r]]));
 assert.match(say(small,{profile:'uhd'})[0],/1280 × 720, not 4K/);assert.match(say(small,{profile:'fullhd'})[0],/not Full HD/);
 assert.deepEqual(say(small,{profile:'standard'}),[]);assert.deepEqual(say(p(source(3840,2160)),{profile:'uhd'}),[]);assert.deepEqual(say(p(source(4096,2160)),{profile:'uhd'}),[]);
 assert.match(rated(small,{profile:'standard',fps:60},29.97)[0],/about 30 different pictures.*repeated/);assert.deepEqual(rated(small,{profile:'standard',fps:60},59.94),[]);
 assert.deepEqual(rated(small,{profile:'standard',fps:60},0),[],'rate not known');assert.deepEqual(rated(small,{profile:'standard'},30),[],'30 FPS chosen');
 const at=(speed,rate)=>m.exportNotes99({...small,clips:small.clips.map(c=>({...c,speed}))},plan(small,{profile:'standard',fps:60}),'standard',new Map([[id,rate]]));assert.match(at(.5,60)[0],/about 30 different/);assert.match(at(1,50)[0],/about 50 different/);assert.deepEqual(at(1,58.5),[]);
 const two={...small,clips:[small.clips[0],{...small.clips[0],id:'d',speed:.5}]};assert.match(m.exportNotes99(two,plan(small,{profile:'standard',fps:60}),'standard',new Map([[id,30]]))[0],/^All clips show fewer than 60/);
 const square=p(source(3840,3840));assert.deepEqual(rated(square,{profile:'uhd'},30),['The file will be 2880 × 2880, the largest size possible in this shape.']);
 const fast={...small,clips:small.clips.map(c=>({...c,speed:2}))};assert.deepEqual(m.exportNotes99(fast,plan(small,{profile:'standard',fps:60}),'standard',new Map([[id,30]])),[],'double speed shows 60 different pictures');
});
test('the time left comes from the speed of the pictures, and only once that is known',()=>{
 let mark=null;const at=(progress,now)=>{const r=m.exportLeft99(mark,progress,now);mark=r.mark;return r.text;};
 assert.equal(at(0,0),'');assert.equal(at(.14,900),'','sound does not count');assert.equal(at(.15,1000),'');assert.equal(at(.151,6900),'','slow start');assert.equal(at(.16,8000),'','too early');
 assert.equal(at(.251,46900),'About 5 minutes left');assert.equal(at(.85,281000),'About a minute left');assert.equal(at(.95,321000),'Less than a minute left');assert.equal(at(1,341000),'');
 mark=null;at(.5,0);at(.5,5999);assert.equal(at(.6,60000),'About 4 minutes left');assert.equal(at(.2,61000),'','started again: measured anew');
});
test('explicit containers never silently substitute; default exact-copy remains intact',()=>{
 const onlyWebm=x=>x.startsWith('video/webm');
 assert.equal(m.pickExportMime51(onlyWebm,'mp4'),null);
 assert.match(m.pickExportMime51(onlyWebm,'webm'),/^video\/webm/);assert.match(m.pickExportMime51(onlyWebm,'auto'),/^video\/webm/);
 assert.equal(m.forceEncoding51(settings()),false);for(const v of [{mode:'encode'},{format:'webm'},{fps:60},{profile:'uhd'},{encoder:'efficient'},{bitrate:8e6}])assert.equal(m.forceEncoding51(settings(v)),true);
 assert.ok(m.originalCopyPlan(p()));
});
test('power-efficient candidate probe configuration and 60 fps cadence gate',()=>{
 const out=plan(p(),{profile:'uhd',fps:60,encoder:'efficient'}),cfg=m.encodingConfig51(out,'video/mp4;codecs=avc1.640034,mp4a.40.2');
 assert.equal(out.requirePowerEfficient,true);assert.equal(cfg.type,'record');assert.equal(cfg.video.width,3840);assert.equal(cfg.video.framerate,60);assert.match(cfg.video.contentType,/avc1.640034/);assert.match(cfg.audio.contentType,/mp4a.40.2/);
 assert.throws(()=>m.verifyFrameCadence51(out,99),/60 FPS/);m.verifyFrameCadence51(out,100);m.verifyFrameCadence51({...out,fps:30},1);
});
test('queue retains detached project snapshots, serial order, memory and media pins',()=>{
 const q=new m.ExportQueue51(),project=p(source(640,360)),choice={mode:'record',plan:plan(project),mime:'video/webm'};
 const a=q.add('a',project,choice),b=q.add('b',project,choice);project.clips[0].title='new';choice.plan.width=2;
 assert.equal(a.project.clips[0].title,'');assert.equal(a.choice.plan.width,640);
 assert.deepEqual(m.unreferencedSourceIds(q.pins(),['s','other']),['other']);
 assert.equal(q.next(),a);assert.equal(q.next(),null);assert.equal(q.remove('a'),null);
 q.complete(a,{size:m.EXPORT51_LIMITS.queueBytes-10});assert.equal(a.state,'done');assert.equal(q.pins().length,1);
 assert.equal(q.next(),b);assert.throws(()=>q.complete(b,{size:11}),/buffer/);q.fail(b,'cancelled',true);assert.equal(b.state,'cancelled');assert.equal(q.pins().length,0);
 q.remove('a');assert.equal(q.bytes(),0);q.clear();assert.equal(q.jobs.length,0);
});
test('queue rejects over-capacity and encoded snapshot requirement',()=>{
 const q=new m.ExportQueue51(),project=p(source(640,360)),choice={mode:'record',plan:plan(project),mime:'video/webm'};
 for(let i=0;i<4;i++)q.add('j'+i,project,choice);assert.throws(()=>q.add('j4',project,choice),/full/);q.clear();assert.throws(()=>q.add('o',project,{mode:'original'}),/encoded/);
});
test('recorder honors captured FPS, bitrate, container and queue buffer; queue URLs are released',async()=>{
 const s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 assert.match(s,/captureStream\(plan.fps\?\?30\)/);assert.match(s,/audioBitsPerSecond:plan.audioBitrate/);assert.match(s,/verifyFrameCadence51\(plan,drawCount\)/);assert.match(s,/type.split\(';\'\)\[0\].toLowerCase\(\)!==mime.split/);assert.match(s,/recordedBytes>byteLimit/);assert.match(s,/exportQueue51.pins\(\)/);assert.match(s,/for\(const url of queueUrls51.values\(\)\)URL.revokeObjectURL\(url\)/);
});
test('queue runner processes serial snapshots, stops on cancellation, and retains completed downloads',async()=>{
 const {runInNewContext}=await import('node:vm'),s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const code=s.slice(s.indexOf('async function renderExport82('),s.indexOf('async function recordOffline52('))+s.slice(s.indexOf('async function runExportQueue51(){'),s.indexOf('function initExport51(){'));
 const q=new m.ExportQueue51(),project=p(source(640,360)),choice={mode:'record',plan:plan(project),mime:'video/webm'};
 q.add('first',project,choice);q.add('second',project,choice);q.add('third',project,choice);
 const events=[],elements=new Map(),ctx={editorCore:m,queue51:()=>q,queueRunning51:false,generation:1,document:{hidden:false},loading:false,exportAbort:null,busy:()=>false,previewStop(){},discardResult(){},pruneSources(){},sync(){},status:v=>events.push(v),
   $:id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);},LIMITS:m.LIMITS,AbortController,File,signalCheck:s=>{if(s.aborted)throw Error('cancelled');},errorText:e=>e.message,
   recordClip:async(_plan,_mime,signal,onProgress)=>{events.push('render');onProgress(.5);if(events.filter(e=>e==='render').length===2){ctx.exportAbort.abort();throw Error('cancelled');}return {blob:new Blob(['result'],{type:'video/mp4'}),ext:'mp4',rate93:25,lost99:' 15 of 90 pictures are missing.'};}};
 runInNewContext(code,ctx);await ctx.runExportQueue51();
 assert.deepEqual(q.jobs.map(j=>j.state),['done','cancelled','queued']);assert.equal(q.jobs[0].result.size,6);assert.equal(q.jobs[0].actualFormat100,'MP4');assert.match(q.jobs[0].pictureNotice100,/15 of 90 pictures are missing.*25 of the 30 pictures a second/);assert.equal(q.jobs[1].result,null);assert.equal(q.pins().length,1);assert.equal(ctx.queueRunning51,false);assert.equal(ctx.exportAbort,null);assert.equal(elements.get('export-panel').hidden,true);
});
test('remembered selective colours are the calculated ones, also after another change was used in between',()=>{
 const set=f=>{const v=structuredClone(m.COLOR48_DEFAULT);f(v);return m.validateColor48(v);},n=300;
 const a=set(v=>{v.secondary.enabled=true;v.secondary.shift=40;v.secondary.saturation=.4;v.skin.amount=.6;}),b=set(v=>{v.skin.amount=.8;v.curves.red=[0,.2,.5,.8,1];});
 // Black, white and far more colours than fit without sharing a place.
 const pixels=new Uint8ClampedArray(n*n*4*20);let seed=7;for(let i=0;i<pixels.length;i++)pixels[i]=i<4?0:i<8?255:(seed=Math.imul(seed,1103515245)+12345>>>0)>>>16;
 for(const v of [a,b,a,a]){
  const whole=m.applyColor48Pixels(pixels.slice(),v),parts=pixels.slice();
  // Small pictures are always calculated.
  for(let i=0;i<parts.length;i+=40000)m.applyColor48Pixels(parts.subarray(i,i+40000),v);
  assert.ok(Buffer.from(whole.buffer).equals(Buffer.from(parts.buffer)));
 }
 // Colour layers and looks, the same way. A layer with a region depends on the place.
 const mask={selective:true,hue:30,width:35,softness:.3,satMin:.15,region:false,x:.5,y:.5,rx:.25,ry:.25,feather:.3},layer={gain:[1.1,1,.9],offset:[.02,0,-.01],mix:.8,exposure:1.2,saturation:1.4,mask};
 const look=m.validateColor47({...m.COLOR47_DEFAULT,look:'warm-film',mix:.7});pixels[43]=0;
 for(const change of [(d,w,h)=>m.applyColorStack49(d,w,h,[layer,{...layer,saturation:1,mask:{...mask,selective:false}}]),(d,w,h)=>m.applyColorStack49(d,w,h,[{...layer,exposure:.7}]),d=>m.applyColor47Pixels(d,look)])for(let again=0;again<2;again++){
  const whole=change(pixels.slice(),n*20,n),parts=pixels.slice();for(let i=0;i<parts.length;i+=40000)change(parts.subarray(i,i+40000),100,100);
  assert.ok(Buffer.from(whole.buffer).equals(Buffer.from(parts.buffer)));
 }
 assert.equal(m.wholeStack99([layer]),true);assert.equal(m.wholeStack99([layer,{...layer,mask:{...mask,region:true}}]),false);
 // Settings that can still change are never remembered.
 const open=structuredClone(a);m.applyColor48Pixels(pixels.slice(),open);open.secondary.shift=-90;
 const x=m.applyColor48Pixels(pixels.slice(),open),y=m.applyColor48Pixels(pixels.slice(),m.validateColor48(structuredClone(open)));assert.ok(Buffer.from(x.buffer).equals(Buffer.from(y.buffer)));
 m.clearDecodedCaches64();
});
test('the first video sets the size, and both the preview numbers and the export note say so',()=>{
 const size=(w,h)=>({width:w,height:h});
 assert.equal(m.previewSizeText99(640,360,size(3840,2160),false,size(640,360)),'Shown 640 × 360 · project 640 × 360 · clip 3840 × 2160');
 assert.equal(m.previewSizeText99(3840,2160,size(3840,2160),false,size(3840,2160)),'Shown 3840 × 2160 · clip 3840 × 2160');
 assert.equal(m.previewSizeText99(960,540,size(2160,3840),true,size(3840,2160)),'Playing 960 × 540 · clip 2160 × 3840','a turned picture of the same size needs no project');
 const two=(a,b)=>{const x=p(source(...a));return {...x,clips:[x.clips[0],{...x.clips[0],id:'d',source:{...source(...b),id:'other'}}]};};
 const note=project=>m.exportNotes99(project,{width:640,height:360},'uhd').join(' ');
 assert.match(note(two([640,360],[3840,2160])),/put the largest video first/);
 assert.doesNotMatch(note(two([640,360],[640,360])),/largest video first/);
 assert.doesNotMatch(note(p(source(640,360))),/largest video first/);
});
