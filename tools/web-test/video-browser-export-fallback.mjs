// Browser fixtures use the public editor's explicit compatible encoder
// action, never a test-only override of codec or validation. Keep the
// requested resolution/profile where the fixture tests that setting.
export async function ensureEditedExport80(page,profile=null){
  if(await page.locator('#export').isDisabled()){
    if(!await page.locator('#export51Controls').evaluate(el=>el.open))await page.locator('#export51Controls > summary').click();
    await page.locator('#exportFallback55').click();
    await page.waitForFunction(()=>!document.querySelector('#status').textContent.startsWith('Checking local mixed-audio'),null,{timeout:15000});
  }
  if(profile)await page.locator('#exportProfile').selectOption(profile);
  if(await page.locator('#export').isDisabled())throw Error('Edited export unavailable: '+await page.locator('#status').textContent()+' / '+await page.locator('#exportSpec51').textContent());
}
export async function waitEditedExport80(page){
  await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:65000});
  if(!await page.locator('#download').isVisible())throw Error('Edited export failed: '+await page.locator('#status').textContent()+' / '+await page.locator('#exportSpec51').textContent());
  await logExportPath82(page,'edited export');
}
// State which path produced an export, from what the editor itself reports.
// A frame-by-frame re-render must never be read as proof of real-time
// recording. Prints only; the caller's assertions are unchanged.
export async function logExportPath82(page,label,{realtimeOnly=false}={}){
  const found=await page.evaluate(()=>({direct:document.querySelector('#result')?.hidden===false?document.querySelector('#result-details').textContent:'',queue:[...document.querySelectorAll('#exportQueue51 .export-queue-row')].filter(r=>r.querySelector('a[download]')).map(r=>r.textContent),engine:document.querySelector('#exportEngine52')?.value??''}));
  const path=t=>/re-rendered frame by frame/i.test(t)?'re-rendered (timingFallback82), NOT real-time proof':/fixed timestamps/.test(t)||found.engine.startsWith('offline')?'offline engine':/metadata retained/.test(t)?'original copy':'real time';
  const rows=realtimeOnly?['real time (no fallback on this route)']:[...(found.direct?[path(found.direct)]:[]),...found.queue.map((t,i)=>'queue '+(i+1)+': '+path(t))];
  console.log('EXPORT PATH',label,rows.length?rows.join(' | '):'nothing exported');return rows;
}
// Exact rendering normally goes first, so a slow or broken recording is never
// made. These fixtures test the checks on that recording: until the recorder
// takes its picture stream, the browser reports no exact encoder. Both are named:
// an MP4 no longer needs the browser's own sound encoder (W144).
export async function recorderFirst93(page){
  await page.addInitScript(()=>{
    let waiting=false;
    addEventListener('click',e=>{if(e.target?.closest?.('#export'))waiting=true;},true);
    const capture=HTMLCanvasElement.prototype.captureStream;
    if(capture)HTMLCanvasElement.prototype.captureStream=function(...a){waiting=false;return capture.apply(this,a);};
    for(const Encoder of [globalThis.AudioEncoder,globalThis.VideoEncoder]){
      if(typeof Encoder!=='function')continue;
      const real=Encoder.isConfigSupported.bind(Encoder);
      Encoder.isConfigSupported=async config=>waiting?{supported:false,config}:real(config);
    }
  });
}
