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
   // The largest picture while a finger moves the brightness.
   const slide=async(p,start=.5)=>{await tool(p,'adjust');const range=p.locator('#brightness');await range.scrollIntoViewIfNeeded();const b=await range.boundingBox(),y=b.y+b.height/2,sizes=[];await p.mouse.move(b.x+b.width*start,y);await p.mouse.down();
    for(const part of [.55,.6,.65,.7]){await p.mouse.move(b.x+b.width*part,y,{steps:2});await p.waitForTimeout(90);sizes.push(await p.evaluate(()=>{const c=document.querySelector('#preview');return Math.max(c.width,c.height);}));}
    const value=Number(await range.inputValue());await p.mouse.up();await ready(p);assert.ok(value>0,'the slider did not move');return Math.max(...sizes);};
   let page=await open();await load(page);
   step='reset a filter';const reset=page.locator('#reset144');await tool(page,'effects');assert.equal(await reset.isDisabled(),true,'nothing to take back yet');
   await page.locator('#presets112 .tiles93 button').nth(2).click();await ready(page);await page.waitForFunction(()=>!document.querySelector('#reset144').disabled);
   const box=await reset.boundingBox();assert.ok(box.width>=44&&box.height>=44,'large enough for a finger');
   step='play with a filter';
   // Every size the playing picture had, with what one picture cost there and who drew it.
   const sizes=async(p,label)=>{
    const rows=await p.evaluate(async()=>{const c=document.querySelector('#preview'),player=document.querySelector('#player'),rows=[],gl=globalThis.WebGLRenderingContext?.prototype,draw=gl?.drawArrays,ask=window.requestAnimationFrame;let drawn=0;
     if(draw)gl.drawArrays=function(...a){drawn++;return draw.apply(this,a);};
     window.requestAnimationFrame=f=>ask.call(window,t=>{const n=drawn,from=performance.now();f(t);const ms=performance.now()-from;if(player.paused||ms<.3)return;const size=Math.max(c.width,c.height),by=drawn>n?'chip':'processor',last=rows.at(-1);if(last?.size===size&&last.by===by)last.ms.push(ms);else rows.push({size,by,ms:[ms]});});
     document.querySelector('#play').click();const end=performance.now()+2600;while(performance.now()<end)await new Promise(k=>setTimeout(k,50));
     window.requestAnimationFrame=ask;if(draw)gl.drawArrays=draw;if(!player.paused)document.querySelector('#play').click();return rows.map(r=>({...r,ms:r.ms.sort((a,b)=>a-b)}));});
    console.log('INFO',name,label,rows.map(r=>r.size+' px by the '+r.by+', '+r.ms.length+' pictures, middle '+r.ms[r.ms.length>>1].toFixed(1)+' ms, longest '+r.ms.at(-1).toFixed(1)).join(' | '));return rows;};
   const played=await sizes(page,'playing with a filter:');assert.ok(played.length,'pictures were drawn while playing');
   // Where the page can reach a graphics chip it must be used, and the first picture is
   // large; a slow machine may step down afterwards. Without one it stays as it was: 480.
   const chip=await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl');if(!gl)return null;const info=gl.getExtension('WEBGL_debug_renderer_info');return {precision:gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision??0,name:String(gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER))};});
   console.log('INFO',name,'graphics chip:',JSON.stringify(chip));
   if(chip?.precision>=23){assert.equal(played[0].by,'chip');assert.ok(played[0].size>=640,'the first playing picture is small: '+played[0].size);}
   else assert.ok(played[0].size>=480,'smaller than before: '+played[0].size);
   await ready(page);
   step='take it back';await reset.click();await page.waitForFunction(()=>/Filter reset on this clip/.test(document.querySelector('#status').textContent));assert.equal(await reset.isDisabled(),true);assert.equal(await page.locator('#presets112 .tiles93 button').first().getAttribute('aria-pressed'),'true');
   await page.locator('#undo').click();await ready(page);await page.waitForFunction(()=>!document.querySelector('#reset144').disabled);
   step='reset sliders';await tool(page,'adjust');await reset.click();await page.waitForFunction(()=>/Light and colour reset/.test(document.querySelector('#status').textContent));assert.equal(await page.locator('#brightness').inputValue(),'0');
   step='reset an effect';await tool(page,'clipfx');assert.equal(await reset.isDisabled(),true);await page.locator('#effects123 .tiles93 button').nth(2).click();await page.waitForFunction(()=>!document.querySelector('#reset144').disabled);await reset.click();await page.waitForFunction(()=>/Effect reset/.test(document.querySelector('#status').textContent));
   await tool(page,'edit');assert.equal(await reset.isHidden(),true);
   step='the old way of drawing';{const old=await open(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...a){return /webgl/.test(kind)?null:get.call(this,kind,...a);};});await load(old);await tool(old,'effects');await old.locator('#presets112 .tiles93 button').nth(2).click();await ready(old);const before=await sizes(old,'without the graphics chip:');assert.ok(before.length&&before.every(r=>r.by==='processor'));step='a slider without the chip';const held=await slide(old);console.log('INFO',name,'under a slider without the chip:',held);assert.ok(held>=240&&held<=480,'the processor draws '+held+' px under a finger');await old.close();}
   // A phone whose chip is too slow steps down while it plays; a slider then may not ask for more.
   if(chip?.precision>=23){step='a slow chip';const late=()=>{for(const g of [globalThis.WebGLRenderingContext,globalThis.WebGL2RenderingContext])if(g){const draw=g.prototype.drawArrays;g.prototype.drawArrays=function(...a){const end=performance.now()+130;draw.apply(this,a);while(performance.now()<end);};}};const slow=await open(late);
    await load(slow);await tool(slow,'effects');await slow.locator('#presets112 .tiles93 button').nth(2).click();await ready(slow);const steps=(await sizes(slow,'with a slow chip:')).map(r=>r.size);assert.ok(Math.min(...steps)<=480,'it did not step down: '+steps);
    const held=await slide(slow);console.log('INFO',name,'under a slider with a slow chip:',held);assert.ok(held<=480,'a slow phone draws '+held+' px under a finger');await slow.close();
    const fresh=await open(late);await load(fresh);await tool(fresh,'effects');await fresh.locator('#presets112 .tiles93 button').nth(2).click();await ready(fresh);await slide(fresh);const again=await slide(fresh,.3);console.log('INFO',name,'the same, never played, second slide:',again);assert.ok(again<=480,'the slider did not notice: '+again);await fresh.close();}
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
   // And if our own encoder gave silence as well: a message, and nothing is saved.
   if(can&&!(name==='WebKit'&&process.platform==='linux')){step='both sound encoders silent';
    const mute=String(await readFile(new URL('video-aac.mjs',root))),hit=/export async function encodeAac99\(pcm,samples,/;assert.match(mute,hit);
    const quiet=mute.replace(hit,'export async function encodeAac99(loud,samples,').replace(/(export async function encodeAac99[^\n]*\n)/,'$1 const pcm={...loud,sampleRate:loud.sampleRate,numberOfChannels:loud.numberOfChannels,length:loud.length,read:async(...a)=>(await loud.read(...a)).map(c=>new Float32Array(c.length))};\n');
    const own=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await own.route('**/video-aac.mjs',r=>r.fulfill({contentType:'text/javascript',body:quiet}));const p=await own.newPage();p.setDefaultTimeout(30000);
    await p.addInitScript(()=>{if(typeof AudioEncoder==='function'){const Real=AudioEncoder;globalThis.AudioEncoder=class extends Real{constructor(o){super({...o,output:()=>{}});}static isConfigSupported(c){return Real.isConfigSupported(c);}};}});
    await p.goto(url);await p.waitForSelector('#stage91');await load(p);await tool(p,'effects');await p.locator('#presets112 .tiles93 button').nth(2).click();await ready(p);await p.locator('#openExport91').click();await p.locator('#export').click();await p.waitForFunction(()=>/No file was saved/.test(document.querySelector('#status').textContent)&&document.querySelector('#export-panel').hidden,null,{timeout:90000});
    console.log('INFO',name,'both silent:',await text(p));assert.match(await text(p),/too quiet|sound/i);assert.equal(await p.locator('#download').isVisible(),false,'a silent video is offered');await own.close();}
   assert.deepEqual(errors,[]);console.log('PASS',name,'reset, sharp playback, update and saving');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
if(failed)process.exit(1);
