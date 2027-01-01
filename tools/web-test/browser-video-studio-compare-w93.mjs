// Before / After: the original beside the video, held, switched or split. It
// only looks: the project, undo and the saved video never notice it.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'compare-w93-')),clip=join(temp,'clip.mp4');let failed=0;
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 const made=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d=4','-f','lavfi','-i','sine=440:d=4','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip],{timeout:30000});assert.equal(made.status,0,String(made.stderr));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;
  try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   for(const [w,h,query] of [[390,664,'?studio=new'],[412,781,'?studio=new'],[390,844,''],[1280,860,'?studio=new'],[1280,860,'']]){
    const touch=w<900,context=await browser.newContext({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch,acceptDownloads:true}),page=await context.newPage(),errors=[],at=name+' '+w+query;page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/video-studio.html'+(query||'?studio=current'));if(query)await page.waitForSelector('#stage91');
    assert.equal(await page.locator('#compare93').isVisible(),false,'nothing to compare without a clip');
    await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
    const pixels=id=>page.evaluate(async id=>{const c=document.querySelector(id),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,h=await crypto.subtle.digest('SHA-256',d);let lit=0;for(let i=0;i<d.length;i+=4)lit+=d[i]>40||d[i+1]>40||d[i+2]>40;return [c.width+'x'+c.height,[...new Uint8Array(h)].slice(0,8).join(),lit>d.length/8].join(' ');},id);
    const button=page.locator('#beforeAfter93'),shown=()=>page.locator('#before93').isVisible(),state=()=>page.evaluate(()=>[document.querySelector('#undo').disabled,document.querySelector('#redo').disabled,document.querySelector('#contrast').value,document.querySelectorAll('#clips button').length].join());
    const box=await button.boundingBox();assert.ok(box.height>=44&&box.width>=44,at+': the button is small');
    // A settled moment inside the clip: right after opening, WebKit may still change to the first frame.
    await page.evaluate(()=>{const e=document.querySelector('#seek');e.value='1';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForFunction(()=>{const v=document.querySelector('#player');return !v.seeking&&Math.abs(v.currentTime-1)<.05;});await page.waitForTimeout(500);
    const plain=await pixels('#preview');assert.match(plain,/true$/);
    // Plays from the start: different pictures of the edit and of the original in 40 looks, and when the first new one came.
    const look=async()=>{await page.evaluate(()=>{const e=document.querySelector('#seek');e.value='0';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForFunction(()=>{const v=document.querySelector('#player');return !v.seeking&&v.currentTime<.1;});await page.waitForTimeout(400);await page.evaluate(()=>document.querySelector('#play').click());
     return page.evaluate(async()=>{const t=document.createElement('canvas');t.width=64;t.height=36;const g=t.getContext('2d',{willReadFrequently:true}),all={preview:new Set(),before93:new Set()};const T=performance.now(),tiny=()=>{g.drawImage(document.querySelector('#preview'),0,0,64,36);return g.getImageData(0,0,64,36).data.reduce((n,v)=>(n*31+v)>>>0,0);},old=tiny();while(tiny()===old&&performance.now()-T<4500)await new Promise(r=>setTimeout(r,20));const start=Math.round(performance.now()-T);for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,50));for(const id in all){const c=document.getElementById(id);if(c.hidden)continue;g.drawImage(c,0,0,64,36);all[id].add(g.getImageData(0,0,64,36).data.reduce((n,v)=>(n*31+v)>>>0,0));}}return [all.preview.size,all.before93.size,start];});};
    // The unchanged clip first. A Mac that has just started needs up to 3 seconds for its very first picture, also in earlier versions.
    if(query){
     // A machine that has just started can be slow for everything: 9 pictures of this untouched clip instead of 37 to 40
     // were seen on a Mac. So it plays until it runs, at most five times. What is asked of the editor below stays the same.
     const halt=()=>page.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});
     let seen=await look();for(let turn=0;turn<4&&seen[0]<24;turn++){console.log('INFO',at,'slow start:',seen[0],'pictures of the untouched clip in 40 looks; played again');await halt();await page.waitForFunction(()=>document.querySelector('#player').paused);await page.waitForTimeout(1500);seen=await look();}
     console.log('INFO',at,'unchanged: different pictures in 40 looks',seen[0],'first after ms',seen[2]);assert.ok(seen[0]>1,at+': this machine does not play the clip');
     // On a Mac, WebKit now and then hands over a neighbouring picture after a jump, also in earlier versions: jump again.
     await page.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});let rest='';
     for(let turn=0;turn<4&&rest!==plain;turn++){for(const to of [.5,1]){await page.evaluate(v=>{const e=document.querySelector('#seek');e.value=String(v);for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},to);await page.waitForFunction(v=>{const p=document.querySelector('#player');return p.paused&&!p.seeking&&Math.abs(p.currentTime-v)<.05;},to);await page.waitForTimeout(700);}rest=await pixels('#preview');}
     assert.equal(rest,plain,at+': not the same picture after playing');}
    // 1. Without a change it is off and says why.
    assert.equal(await button.getAttribute('aria-disabled'),'true');await button.click({force:true});assert.match(await page.locator('#status').textContent(),/no changes to compare/);assert.equal(await shown(),false);
    // 2. Several kinds of change at once.
    const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.querySelector(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]);
    await set('#contrast','35');await set('#saturation','-60');await page.waitForTimeout(500);
    const edited=await pixels('#preview'),before=await state();assert.notEqual(edited,plain);assert.equal(await button.getAttribute('aria-disabled'),'false');
    // 3. A short tap switches and stays; the original is the plain clip, the edit stays as it is.
    const press=()=>touch?button.tap():button.click();
    await press();await page.waitForFunction(()=>!document.querySelector('#before93').hidden);assert.equal(await button.getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#tagBefore93').isVisible(),true);
    assert.equal(await pixels('#before93'),plain,at+': the original is the untouched picture');assert.equal(await pixels('#preview'),edited,at+': the edit stays');
    const over=await page.evaluate(()=>{const a=document.querySelector('#before93').getBoundingClientRect(),c=document.querySelector('#preview'),r=c.getBoundingClientRect(),k=Math.min(r.width/c.width,r.height/c.height);return [a.width-c.width*k,a.height-c.height*k,a.left+a.width/2-r.left-r.width/2,a.top+a.height/2-r.top-r.height/2].map(Math.abs);});assert.ok(over.every(v=>v<1.5),at+': not over the picture '+over);
    // 4. The split line, by finger or mouse and by key.
    await page.locator('#split93').click();const line=page.locator('#line93');await line.waitFor();assert.equal(await line.getAttribute('aria-valuenow'),'50');await line.focus();await page.keyboard.press('ArrowRight');assert.equal(await line.getAttribute('aria-valuenow'),'55');
    await page.waitForTimeout(80);
    const r=await line.boundingBox();await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2-60,r.y+r.height/2,{steps:4});await page.mouse.up();const cut=Number(await line.getAttribute('aria-valuenow'));assert.ok(cut<50,at+': the line did not follow: '+cut);
    assert.match(await page.locator('#before93').evaluate(e=>e.style.clipPath),new RegExp('inset\\(0(px)? '+(100-cut)+'%'));assert.equal(await page.locator('#tagAfter93').isVisible(),true);await page.locator('#split93').click();
    // Nothing lies over the picture that is compared, and the buttons stay large.
    if(query){await page.waitForTimeout(150);const spot=await page.evaluate(()=>{const c=document.querySelector('#before93').getBoundingClientRect();return ['#beforeAfter93','#split93'].map(id=>{const r=document.querySelector(id).getBoundingClientRect();return {id,big:r.width>=44&&r.height>=44,over:r.right>c.left+1&&r.left<c.right-1&&r.bottom>c.top+1&&r.top<c.bottom-1};});});assert.ok(spot.every(s=>s.big&&!s.over),at+': a button covers the picture '+JSON.stringify(spot));if(touch)assert.ok(await page.evaluate(()=>document.querySelector('#sheet91').clientHeight)>=160,at+': the tools lost room');}
    // Changed colours, comparing or not: new pictures keep coming while it plays. A Mac without a graphics chip shows 26 to 31 of a plain clip.
    for(const mode of ['comparing','edited']){
     if(mode==='edited'){await press();assert.equal(await shown(),false);}
     const seen=await look();
     console.log('INFO',at,mode,'different pictures in 40 looks: edit',seen[0],'original',seen[1],'first after ms',seen[2]);assert.ok(seen[2]<3000,at+': no new picture for 3 seconds, '+mode);assert.ok(seen[0]>=12&&(mode==='edited'||seen[1]>=12),at+': the picture freezes while the video plays, '+mode+' '+seen);
     await page.waitForFunction(()=>document.querySelector('#player').paused||document.querySelector('#player').currentTime>1.5);await page.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});await page.waitForFunction(()=>document.querySelector('#player').paused);
     if(mode==='edited'){await page.evaluate(()=>{const e=document.querySelector('#seek');e.value='1';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(400);await press();await page.waitForFunction(()=>!document.querySelector('#before93').hidden);}
    }
    // A slow machine: the playing picture gets smaller, at rest it is as large as before. A chosen quality stays.
    if(query)for(const quality of ['auto','detail']){
     const width=()=>page.evaluate(()=>{const c=document.querySelector('#preview');return Math.max(c.width,c.height);});
     await page.evaluate(q=>{const e=document.querySelector('#previewQuality66');e.value=q;e.dispatchEvent(new Event('change',{bubbles:true}));const G=CanvasRenderingContext2D.prototype,get=G.getImageData;window.__get=get;G.getImageData=function(...a){if(this.canvas.id==='preview'&&!document.querySelector('#player').paused){const t=performance.now();while(performance.now()-t<30);}return get.apply(this,a);};G.drawImage=(d=>{window.__draw=d;return function(...a){if(this.canvas.id==='preview'&&!document.querySelector('#player').paused){const t=performance.now();while(performance.now()-t<30);}return d.apply(this,a);};})(G.drawImage);},quality);
     await page.waitForTimeout(600);const rest=await width();await page.evaluate(()=>{const e=document.querySelector('#seek');e.value='0';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForTimeout(500);await page.evaluate(()=>document.querySelector('#play').click());
     if(quality==='auto')await page.waitForFunction(()=>{const c=document.querySelector('#preview');return Math.max(c.width,c.height)===360;});else{await page.waitForFunction(()=>document.querySelector('#player').currentTime>1);assert.ok(await width()>480,at+': the chosen quality was lowered');}
     await page.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});await page.waitForTimeout(700);assert.equal(await width(),rest,at+': not as sharp as before at rest, '+quality);
     await page.evaluate(()=>{const G=CanvasRenderingContext2D.prototype;G.getImageData=window.__get;G.drawImage=window.__draw;const e=document.querySelector('#previewQuality66');e.value='auto';e.dispatchEvent(new Event('change',{bubbles:true}));const k=document.querySelector('#seek');k.value='1';for(const t of ['input','change'])k.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForTimeout(500);
    }
    // 5. It follows while playing. From the beginning, for the most time; a slow machine can still reach
    // the end of these four seconds before four new pictures were seen. Then, and only then, Play is pressed
    // again. A player that stops anywhere else is a fault and ends the test with what it said.
    await page.evaluate(()=>{const e=document.querySelector('#seek');e.value='0';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(300);
    await page.evaluate(()=>{window.__again=0;document.querySelector('#play').click();});
    // Some machines need most of a second for the first new picture, with any clip.
    // Each time the edit has changed, the original must have changed with it.
    const step=before=>page.waitForFunction(([old,ids])=>{const read=id=>{const c=document.querySelector(id),t=document.createElement('canvas');t.width=64;t.height=36;const g=t.getContext('2d');g.drawImage(c,0,0,64,36);return g.getImageData(0,0,64,36).data.reduce((n,v)=>(n*31+v)>>>0,0);};const v=document.querySelector('#player');if(v.paused&&v.currentTime>v.duration-.15&&!document.querySelector('#play').disabled&&performance.now()-(window.__last??-9999)>1500){window.__last=performance.now();window.__again++;document.querySelector('#play').click();}
     // At rest the edit is drawn again, sharper: that is not a new moment. Only a playing picture counts.
     if(v.paused)return null;const now=[...ids.map(read),window.__again];return !old||now[0]!==old[0]?now:null;},[before,['#preview','#before93']],{polling:20}).then(h=>h.jsonValue()).catch(async e=>{throw Error(at+': no new picture while playing. '+JSON.stringify(await page.evaluate(()=>{const v=document.querySelector('#player');return {paused:v.paused,currentTime:v.currentTime,ended:v.ended,duration:v.duration,seeking:v.seeking,readyState:v.readyState,busy:document.querySelector('#editor').disabled,play:document.querySelector('#play').textContent,status:document.querySelector('#status').textContent};}))+' before '+before,{cause:e});});
    let last=await step(null);for(let turn=0;turn<4;turn++){const now=await step(last);if(now[2]!==last[2]){last=now;turn--;continue;}assert.notEqual(now[1],last[1],at+': the original stands still while the edit moves on');last=now;}
    const again=await page.evaluate(()=>window.__again);if(again)console.log('INFO',at,'the clip ended before four new pictures were seen; played again',again);
    assert.equal(await shown(),true);await page.evaluate(()=>document.querySelector('#play').click());
    await press();assert.equal(await shown(),false);assert.equal(await state(),before,at+': the project changed');
    // 6. Held: only while pressed, also when let go elsewhere.
    const b=await button.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.waitForFunction(()=>!document.querySelector('#before93').hidden);await page.waitForTimeout(400);await page.mouse.move(b.x-40,b.y+140);await page.mouse.up();await page.waitForFunction(()=>document.querySelector('#before93').hidden);assert.equal(await button.getAttribute('aria-pressed'),'false');
    // 7. Keyboard.
    await page.waitForTimeout(750);await button.focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('#before93').hidden);await page.keyboard.press('Enter');assert.equal(await shown(),false);
    // An export made while comparing ends it and saves the edited video.
    if(w===1280&&query){const save=async()=>{await page.waitForFunction(()=>!document.querySelector('#export').disabled);await page.evaluate(()=>document.querySelector('#export').click());const during=await page.evaluate(()=>!document.querySelector('#before93').hidden);await page.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:60000});assert.equal(during,false,'the comparison ends when an export starts');
       const event=page.waitForEvent('download');await page.evaluate(()=>document.querySelector('#download').click());const path=join(temp,name+Math.random()+'.bin');await(await event).saveAs(path);
       const f=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss','1','-i',path,'-frames:v','1','-vf','scale=32:18','-f','rawvideo','-pix_fmt','rgb24','-'],{timeout:20000});assert.equal(f.stdout.length,32*18*3);return f.stdout;};
     if(await page.locator('#export').isDisabled())console.log('INFO',name,'cannot export here; not checked');
     else{const a=await save();await page.keyboard.press('Escape');await button.focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('#before93').hidden);const b=await save();let off=0;for(let i=0;i<a.length;i++)off=Math.max(off,Math.abs(a[i]-b[i]));assert.ok(off<=12,'the export changed by '+off);console.log('INFO',name,'export while comparing: largest difference',off);}
     await button.focus();}
    // 8. Undoing the changes ends it.
    await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('#before93').hidden);while(!await page.locator('#undo').isDisabled()&&await button.getAttribute('aria-disabled')==='false')await page.evaluate(()=>document.querySelector('#undo').click());assert.equal(await shown(),false);assert.equal(await button.getAttribute('aria-disabled'),'true');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,at+': the page is wider than the screen');
    assert.deepEqual(errors,[]);await context.close();
   }
   console.log('PASS',name,'before and after');
  }catch(e){failed++;console.log('FAIL',name,e.stack);}finally{await browser?.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
