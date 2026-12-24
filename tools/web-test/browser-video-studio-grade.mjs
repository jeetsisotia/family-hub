// Opt-in real-browser advanced-grade worker acceptance. Generated SDR RGBA
// only; no media, accounts, external traffic or production data. Chromium and
// WebKit are both required. --oracle-only is an offline synthetic reference
// check, NOT browser, iPhone/Android, rendered-video or release acceptance.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {applyAdvancedGrade,ADVANCED_GRADE_KEYS} from '../../web/video-grade-advanced.mjs';
import {ADVANCED_GRADE_PREVIEW_LIMITS as limits} from '../../web/video-grade-preview.mjs';

const args=process.argv.slice(2),oracleOnly=args.includes('--oracle-only');
assert.ok(new Set(args).size===args.length&&args.every(a=>a==='--oracle-only'),'unknown or duplicate arguments');
const root=new URL('../../web/',import.meta.url);
const full=Object.fromEntries(ADVANCED_GRADE_KEYS.map((key,i)=>[key,
  key==='noiseReduction'||key==='skinGlow'?65:(i%2?-1:1)*(30+i*2)]));
const specs=[
  {name:'neutral',width:64,height:64,grade:{}},
  {name:'hsl',width:160,height:90,grade:{redHue:72,orangeSaturation:43,greenLightness:-55,blueHue:-44}},
  {name:'portrait',width:180,height:320,grade:full},
  {name:'landscape',width:320,height:180,grade:full},
  {name:'square-spatial',width:240,height:240,grade:{texture:70,clarity:80,noiseReduction:35}},
  {name:'warm-colour',width:160,height:90,grade:{skinGlow:80,skinHue:-45,skinSaturation:30,skinLightness:50}}
];
function generated(width,height){
  // Contrasting chromatic bands, warm-colour patches, small detail variation,
  // partial and fully transparent sample pixels. No external image.
  const palette=[[204,43,48],[166,113,74],[75,163,85],[31,126,205],[133,55,189],[93,93,93]];
  const rgba=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,band=Math.min(5,Math.floor(x*6/width)),noise=((x*17+y*29)%19)-9;
    for(let c=0;c<3;c++)rgba[i+c]=palette[band][c]+noise;
    rgba[i+3]=(x+y)%23===0?0:(x+y)%7===0?127:255;
  }
  return rgba;
}
function checkInvariants(input,output,neutral,label){
  assert.equal(output.length,input.length,label+' dimensions');
  let changed=0;
  for(let i=0;i<input.length;i+=4){
    assert.equal(output[i+3],input[i+3],label+' alpha');
    const colourChanged=output[i]!==input[i]||output[i+1]!==input[i+1]||output[i+2]!==input[i+2];
    if(!input[i+3])assert.equal(colourChanged,false,label+' hidden RGB');
    if(colourChanged)changed++;
  }
  assert.equal(changed>0,!neutral,label+' adjustment effect');
  return changed;
}
const fixtures=specs.map(spec=>{
  assert.ok(spec.width<=limits.maxEdge&&spec.height<=limits.maxEdge&&spec.width*spec.height<=limits.maxPixels);
  const input=generated(spec.width,spec.height),copy=new Uint8ClampedArray(input);
  const result=applyAdvancedGrade(copy,spec.width,spec.height,spec.grade);
  assert.equal(result,copy,'reference edits only its explicit working buffer');
  const changed=checkInvariants(input,result,spec.name==='neutral',spec.name);
  return {...spec,input:Buffer.from(input).toString('base64'),changed};
});
assert.equal(fixtures.find(f=>f.name==='landscape').width*fixtures.find(f=>f.name==='landscape').height,limits.maxPixels);
console.log('PASS offline generated SDR oracle (not browser)',JSON.stringify(fixtures.map(({name,width,height,changed})=>({name,width,height,changedPixels:changed}))));

const assets=new Map([
  ['/video-grade-advanced.mjs',await readFile(new URL('video-grade-advanced.mjs',root))],
  ['/video-offline-export.mjs',await readFile(new URL('video-offline-export.mjs',root))],
  ['/video-grade-preview.mjs',await readFile(new URL('video-grade-preview.mjs',root))],
  ['/video-grade-worker.mjs',await readFile(new URL('video-grade-worker.mjs',root))]
]);
const allowed=new Set(['/','/favicon.ico',...assets.keys()]);
const requests=[];
const server=createServer((req,res)=>{
  requests.push({method:req.method,path:req.url});
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; worker-src 'self'; child-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"};
  if(req.method!=='GET'||!allowed.has(req.url)){res.writeHead(404,headers).end();return;}
  if(req.url==='/'){res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><meta charset="utf-8"><title>Local grade worker acceptance</title>');return;}
  if(req.url==='/favicon.ico'){res.writeHead(204,headers).end();return;}
  res.writeHead(200,{...headers,'Content-Type':'text/javascript; charset=utf-8'}).end(assets.get(req.url));
});

async function browserCheck(browser,origin,options){
  const context=await browser.newContext({...options,serviceWorkers:'block'});
  const unexpected=[],errors=[];
  const startRequest=requests.length;
  try{
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||url.search||url.hash||request.method()!=='GET'||!allowed.has(url.pathname)){
        unexpected.push({url:request.url(),method:request.method()});await route.abort();return;
      }
      await route.continue();
    });
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/',{waitUntil:'load'});
    const report=await page.evaluate(async({fixtures,limits})=>{
      const {applyAdvancedGrade}=await import('/video-grade-advanced.mjs');
      const {createAdvancedGradePreview,ADVANCED_GRADE_PREVIEW_LIMITS}=await import('/video-grade-preview.mjs');
      const require=(condition,message)=>{if(!condition)throw new Error(message);};
      const equal=(a,b)=>a.length===b.length&&a.every((byte,i)=>byte===b[i]);
      const rejects=async(promise,expected)=>{
        try{await promise;}catch(error){
          require(String(error.name)+' '+String(error.message)===expected||new RegExp(expected).test(String(error.name)+' '+String(error.message)),'unexpected rejection: '+error);
          return;
        }
        throw new Error('Expected rejection '+expected);
      };
      require(typeof Worker==='function','native dedicated Worker is unavailable');
      require(Object.keys(limits).every(key=>limits[key]===ADVANCED_GRADE_PREVIEW_LIMITS[key]),'preview bounds changed');
      // Delegate ALL transport and event handling to an actual native module
      // Worker. Observe transfer detachment/lifecycle; do not synthesize or
      // replace responses, and never invoke a fallback processing function.
      const workers=[],transfers=[];
      class ObservedWorker{
        constructor(url,config){
          require(url.href===location.origin+'/video-grade-worker.mjs'&&config.type==='module','unexpected worker script or type');
          this.worker=new Worker(url,config);
          this.record={terminated:false,posts:0,results:0};workers.push(this.record);
          this.worker.addEventListener('message',event=>{if(event.data?.kind==='result')this.record.results++;});
        }
        addEventListener(...args){return this.worker.addEventListener(...args);}
        removeEventListener(...args){return this.worker.removeEventListener(...args);}
        terminate(){this.record.terminated=true;return this.worker.terminate();}
        postMessage(message,owned){
          require(message.kind==='grade'&&owned.length===1&&owned[0]===message.pixels.buffer,'owned frame transfer required');
          require(message.pixels.byteOffset===0&&message.pixels.byteLength===message.width*message.height*4&&message.pixels.buffer.byteLength===message.pixels.byteLength,'tight working buffer required');
          const size=message.pixels.byteLength;
          this.worker.postMessage(message,owned);
          require(message.pixels.byteLength===0&&owned[0].byteLength===0,'native transfer failed to detach the working copy');
          this.record.posts++;transfers.push(size);
        }
      }
      function pixels(fixture){return Uint8ClampedArray.from(atob(fixture.input),c=>c.charCodeAt(0));}
      function reference(fixture){return applyAdvancedGrade(pixels(fixture),fixture.width,fixture.height,fixture.grade);}
      const adapter=createAdvancedGradePreview({WorkerClass:ObservedWorker});
      const measurements=[];
      let cancelled=0,results=0;
      try{
        const bad=[
          [new Uint8ClampedArray(4),0,1,{}],
          [new Uint8ClampedArray(321*180*4),321,180,{}],
          [new Uint8ClampedArray(320*181*4),320,181,{}],
          [new Uint8Array(4),1,1,{}],
          [new Uint8ClampedArray(4),1,1,{skinGlow:-1}]
        ];
        for(const [frame,width,height,grade] of bad)await rejects(adapter.process(frame,width,height,grade),'bounded|Invalid advanced grade');
        const pre=new AbortController();pre.abort();
        await rejects(adapter.process(new Uint8ClampedArray(4),1,1,{}, {signal:pre.signal}),'AbortError');
        require(!workers.length&&!transfers.length&&!adapter.busy,'invalid/pre-aborted input reached a worker');
        // Each job compares against the exact same algorithm running separately
        // in the browser main realm, preserving cross-engine rounding semantics.
        async function run(fixture,phase){
          const input=pixels(fixture),backing=new Uint8ClampedArray(input.length+16).fill(137);
          const view=backing.subarray(8,8+input.length);view.set(input);
          const snapshot=new Uint8ClampedArray(backing),expected=reference(fixture);
          const start=performance.now();
          const output=await adapter.process(view,fixture.width,fixture.height,fixture.grade);
          const ms=performance.now()-start;
          require(!adapter.busy&&equal(backing,snapshot),'caller backing buffer changed or detached');
          require(output instanceof Uint8ClampedArray&&output.byteOffset===0&&output.buffer.byteLength===output.byteLength&&equal(output,expected),'native worker bytes differ from reference');
          require(output.buffer!==backing.buffer,'result aliases caller buffer');
          let changed=0;
          for(let i=0;i<input.length;i+=4){
            require(input[i+3]===output[i+3],'alpha altered');
            const altered=input[i]!==output[i]||input[i+1]!==output[i+1]||input[i+2]!==output[i+2];
            require(input[i+3]!==0||!altered,'transparent RGB altered');
            if(altered)changed++;
          }
          require((changed>0)===(fixture.name!=='neutral'),'unexpected visible adjustment effect');
          require(Number.isFinite(ms)&&ms>=0,'invalid measured duration');
          results++;measurements.push({phase,name:fixture.name,width:fixture.width,height:fixture.height,ms,changedPixels:changed});
        }
        for(let i=0;i<fixtures.length;i++)await run(fixtures[i],i===0?'cold startup+frame':'warm frame');
        require(workers.length===1&&workers[0].results===fixtures.length,'worker reuse/actual result delivery failed');
        const full=fixtures.find(f=>f.name==='landscape');
        for(let i=0;i<6;i++)await run(full,'warm max-budget frame');
        // Synchronously reserve a slot and cancel before native message tasks
        // can run; assertions do not rely on the relative worker speed.
        const signal=new AbortController(),input=pixels(full),snapshot=new Uint8ClampedArray(input);
        const pending=adapter.process(input,full.width,full.height,full.grade,{signal:signal.signal});
        const aborted=rejects(pending,'AbortError');
        require(adapter.busy,'pending job did not reserve slot');
        const busy=rejects(adapter.process(input,full.width,full.height,{}),'busy');
        signal.abort();
        await Promise.all([aborted,busy]);cancelled++;
        require(!adapter.busy&&workers[0].terminated&&equal(input,snapshot),'abort failed to clear worker or preserve caller');
        await run(full,'recovery after AbortSignal');
        require(workers.length===2&&workers[1].results===1,'abort recovery did not use a fresh native worker');

        const pending2=adapter.process(input,full.width,full.height,full.grade);
        const abort2=rejects(pending2,'AbortError');adapter.cancel();adapter.cancel();
        await abort2;cancelled++;
        require(!adapter.busy&&workers[1].terminated&&equal(input,snapshot),'explicit cancellation failed');
        await run(fixtures[1],'recovery after cancel');
        require(workers.length===3&&workers[2].results===1,'cancel recovery did not deliver fresh result');
        // Two former native workers are terminated. Allow queued event tasks
        // to settle, then make a distinct request; stale results must not
        // poison the new worker/adapter slot.
        await new Promise(resolve=>setTimeout(resolve,25));
        await run(full,'post-cancel reuse');
        require(workers.length===3&&workers[2].results===2,'late cancellation event corrupted fresh worker');
        const pending3=adapter.process(input,full.width,full.height,full.grade),abort3=rejects(pending3,'AbortError');
        adapter.dispose();adapter.dispose();await abort3;cancelled++;
        require(!adapter.busy&&workers.every(w=>w.terminated)&&equal(input,snapshot),'dispose leaked worker or caller changed');
        await rejects(adapter.process(input,full.width,full.height,full.grade),'disposed');
        require(transfers.length===results+cancelled,'unexpected native transfers or missing jobs');
        require(transfers.every(bytes=>bytes>0&&bytes<=limits.maxPixels*4),'transfer exceeded working-frame budget');
        const warm=measurements.filter(m=>m.phase==='warm max-budget frame').map(m=>m.ms).sort((a,b)=>a-b);
        return {engine:navigator.userAgent,results,cancelled,workers:workers.length,maxTransferBytes:Math.max(...transfers),
          latencyMs:{cold:measurements[0].ms,warmMaxMedian:(warm[2]+warm[3])/2,warmMaxMax:warm.at(-1)},measurements};
      }finally{adapter.dispose();}
    },{fixtures,limits});
    assert.deepEqual(errors,[],'page errors');
    assert.deepEqual(unexpected,[],'unexpected requests');
    const observed=requests.slice(startRequest);
    assert.ok(observed.every(({method,path})=>method==='GET'&&allowed.has(path)),'non-allowlisted server requests');
    assert.ok(observed.some(r=>r.path==='/video-grade-worker.mjs'),'native worker module was not requested');
    return report;
  }finally{await context.close();}
}

let failed=0;
try{
  if(!oracleOnly){
    const require=createRequire(import.meta.url),{chromium,webkit}=require('playwright');
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const origin='http://127.0.0.1:'+server.address().port;
    for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
      let browser;
      try{
        browser=await engine.launch({headless:true});
        for(const [label,options] of [
          ['desktop',{viewport:{width:1440,height:900},deviceScaleFactor:1}],
          ['touch/mobile emulation',{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}]
        ]){
          try{
            const report=await browserCheck(browser,origin,options);
            console.log('PASS',name,label,'native worker transfer/frame parity/cancel',JSON.stringify(report));
          }catch(error){failed++;console.error('FAIL',name,label,error.message);}
        }
      }catch(error){failed++;console.error('FAIL',name,error.message);}
      finally{await browser?.close();}
    }
  }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));}
if(failed)process.exitCode=1;
// Latency is measured, not declared a frame-rate or export-quality pass.
// These checks do not exercise real media, editor presentation, geometry,
// playback/export, iPhone Safari or Android Chrome on physical hardware.
