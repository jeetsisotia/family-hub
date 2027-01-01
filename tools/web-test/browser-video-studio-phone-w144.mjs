// W144: what went wrong on a real Android phone. One button takes back a whole tool; the
// playing picture keeps its size with a filter; a new release reaches an open page; and a
// phone whose own AAC encoder cannot be used still saves its sound, at the right moment.
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'phone-w144-')),f=n=>join(temp,n);let failed=0,second=false;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const TYPES={html:'text/html',css:'text/css',mjs:'text/javascript',js:'text/javascript',webmanifest:'application/manifest+json',json:'application/json',svg:'image/svg+xml',png:'image/png'};
const css=String(await readFile(new URL('video-studio.css',root))),css2=css+'\n:root{--release144:two}\n',sum=s=>createHash('sha256').update(s).digest('hex');
const sw=String(await readFile(new URL('sw.js',root))),sw2=sw.replace(sum(css),sum(css2)).replace(/const CACHE = "([^"]+)"/,'const CACHE = "$1-two"');assert.notEqual(sw,sw2);
const server=createServer(async(q,r)=>{try{let n=decodeURIComponent(new URL(q.url,'http://x').pathname.slice(1))||'index.html';if(n.includes('..'))throw 0;
 const b=n==='sw.js'?(second?sw2:sw):n==='video-studio.css'&&second?css2:await readFile(new URL(n,root));r.writeHead(200,{'content-type':TYPES[n.split('.').pop()]??'application/octet-stream','cache-control':'no-cache'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=1280x720:r=30:d=4','-f','lavfi','-i',"aevalsrc='if(lt(mod(t,1),0.1),0.6*sin(2*PI*1000*t),0)':s=48000:d=4",'-ac','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',f('a.mp4')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){second=false;const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];
   const open=async(init)=>{const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(step+': '+e.message));if(init)await page.addInitScript(init);await page.goto(url);await page.waitForSelector('#stage91');return page;};
   const ready=p=>p.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);
   const load=async p=>{await p.locator('#files').setInputFiles(f('a.mp4'));await p.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready(p);const s=p.locator('#shape93 [data-aspect=source]');await s.click();await ready(p);};
   const text=p=>p.locator('#status').textContent(),tool=async(p,t)=>{const d=p.locator('#done121');if(await d.isVisible())await d.click();await p.locator(`#tabs91 [data-tab=${t}]`).click();};
   let page=await open();await load(page);
   step='reset a filter';const reset=page.locator('#reset144');await tool(page,'effects');assert.equal(await reset.isDisabled(),true,'nothing to take back yet');
   await page.locator('#presets112 .tiles93 button').nth(2).click();await ready(page);await page.waitForFunction(()=>!document.querySelector('#reset144').disabled);
   const box=await reset.boundingBox();assert.ok(box.width>=44&&box.height>=44,'large enough for a finger');
   step='play with a filter';const size=()=>page.evaluate(()=>Math.max(document.querySelector('#preview').width,document.querySelector('#preview').height));await page.evaluate(()=>document.querySelector('#play').click());await page.waitForFunction(()=>!document.querySelector('#player').paused);await page.waitForFunction(()=>Math.max(document.querySelector('#preview').width,document.querySelector('#preview').height)!==480,null,{timeout:5000}).catch(()=>{});const first=await size();await page.waitForTimeout(1200);console.log('INFO',name,'plays a filtered picture at',first,'then',await size());assert.ok(first>=640,'the playing picture is small: '+first);if(await page.evaluate(()=>!document.querySelector('#player').paused))await page.evaluate(()=>document.querySelector('#play').click());await ready(page);
   step='take it back';await reset.click();await page.waitForFunction(()=>/Filter reset on this clip/.test(document.querySelector('#status').textContent));assert.equal(await reset.isDisabled(),true);assert.equal(await page.locator('#presets112 .tiles93 button').first().getAttribute('aria-pressed'),'true');
   await page.locator('#undo').click();await ready(page);await page.waitForFunction(()=>!document.querySelector('#reset144').disabled);
   step='reset sliders';await tool(page,'adjust');await reset.click();await page.waitForFunction(()=>/Light and colour reset/.test(document.querySelector('#status').textContent));assert.equal(await page.locator('#brightness').inputValue(),'0');
   step='reset an effect';await tool(page,'clipfx');assert.equal(await reset.isDisabled(),true);await page.locator('#effects123 .tiles93 button').nth(2).click();await page.waitForFunction(()=>!document.querySelector('#reset144').disabled);await reset.click();await page.waitForFunction(()=>/Effect reset/.test(document.querySelector('#status').textContent));
   await tool(page,'edit');assert.equal(await reset.isHidden(),true);
   step='install';await page.evaluate(async()=>{await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});await navigator.serviceWorker.ready;});await page.close();
   page=await open();assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);await load(page);assert.equal(await page.locator('#update144').isHidden(),true,'no offer without a new release');
   step='offer the new release';second=true;await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});await page.locator('#update144').waitFor({state:'visible',timeout:45000});
   const mark=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--release144').trim());assert.equal(await mark(),'');assert.equal(await page.locator('#clips li').count(),1,'the work stays until asked');
   step='update';page.on('dialog',d=>void d.accept());await page.waitForFunction(()=>/Saved/.test(document.querySelector('#saved93').textContent));await Promise.all([page.waitForEvent('load'),page.locator('#update144 .primary').click()]);await page.waitForSelector('#stage91');await page.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--release144').trim()==='two');assert.equal(await page.locator('#update144').isHidden(),true);
   await page.close();
   step='save without a usable sound encoder';const plain=await open(()=>{if(typeof AudioEncoder==='function'){const Real=AudioEncoder;globalThis.AudioEncoder=class extends Real{constructor(o){super({...o,output:()=>{}});}static isConfigSupported(c){return Real.isConfigSupported(c);}};}});
   await load(plain);await tool(plain,'effects');await plain.locator('#presets112 .tiles93 button').nth(2).click();await ready(plain);
   const can=await plain.evaluate(async()=>typeof VideoEncoder==='function'&&(await VideoEncoder.isConfigSupported({codec:'avc1.640028',width:1280,height:720,bitrate:5e6,framerate:30}).catch(()=>({}))).supported===true);
   if(!can||name==='WebKit'&&process.platform==='linux')console.log('INFO',name,'cannot save MP4 here; the Mac proves this part');
   else{await plain.locator('#openExport91').click();await plain.locator('#export').click();await plain.locator('#saving144').waitFor({state:'visible'});assert.equal(await plain.locator('#sizes115').isVisible(),false,'only the progress while saving');assert.match(await plain.locator('#saving144').textContent(),/^Saving… \d+ %$/);await plain.waitForFunction(()=>!document.querySelector('#download').closest('[hidden]')||document.querySelector('#export-panel').hidden&&/could not|cannot|failed/i.test(document.querySelector('#status').textContent),null,{timeout:120000});
    assert.equal(await plain.evaluate(()=>!!document.querySelector('#download').closest('[hidden]')),false,await text(plain));assert.equal(await plain.locator('#ready144').textContent(),'Your video is ready');assert.match(await plain.locator('#short144').textContent(),/^4\.00 s · [\d.]+ MB · MP4\./);assert.equal(await plain.locator('#result-details').isVisible(),false);const [d]=await Promise.all([plain.waitForEvent('download'),plain.locator('#download').evaluate(e=>e.click())]),file=f(name+'.mp4');await d.saveAs(file);
    assert.match(String(run('ffprobe',['-v','error','-select_streams','a','-show_entries','stream=codec_name','-of','csv=p=0',file])),/^aac/);
    const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-map','0:a','-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+(raw.length&~3))),off=[];
    for(let k=1;k<4;k++){let i=k*48000-4800;const to=i+9600;while(i<to&&Math.abs(pcm[i])<.15)i++;off.push(i<to?(i/48000-k)*1000:999);}console.log('INFO',name,'own sound, beeps off by ms',off.map(v=>v.toFixed(1)).join(' '));assert.ok(off.every(v=>Math.abs(v)<=34));}
   assert.deepEqual(errors,[]);console.log('PASS',name,'reset, sharp playback, update and saving');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
if(failed)process.exit(1);
