// W129: an overlay can be cropped, shaped, given a border and a shadow. Read from
// the pixels of the preview, while a slider moves and after it, and of a saved file.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
import {storedTones} from './studio-tools-w121.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'frame-w129-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 // A grey video; an overlay of four coloured quarters.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0xb0b0b0:s=640x360:r=30:d=3','-c:v','libx264','-crf','4','-pix_fmt','yuv420p','-g','15',f('a.mp4')]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0xc03030:s=400x200','-vf','drawbox=200:0:200:100:0x30a040:fill,drawbox=0:100:200:100:0x3050c0:fill,drawbox=200:100:200:100:0xd0c030:fill','-frames:v','1',f('o.png')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled),click=id=>page.locator(id).evaluate(e=>e.click());
   const red=[192,48,48],green=[48,160,64],blue=[48,80,192],gold=[208,192,48],grey=[176,176,176];
   const at=(x,y)=>page.evaluate(([x,y])=>{const c=document.querySelector('#preview');return [...c.getContext('2d').getImageData(Math.round(x*c.width),Math.round(y*c.height),1,1).data].slice(0,3);},[x,y]);
   const far=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i]))),is=async(x,y,want,what)=>{let got;for(let i=0;i<20;i++){got=await at(x,y);if(far(got,want)<14)return;await page.waitForTimeout(100);}assert.fail(step+', '+what+': '+got+' instead of '+want);};
   const put=(id,v,types=['input','change'])=>page.evaluate(([id,v,types])=>{const e=document.querySelector('#'+id);if(e.matches(':disabled'))throw Error(id+' is off');e.value=String(v);for(const n of types)e.dispatchEvent(new Event(n,{bubbles:true}));},[id,v,types]),settle=async()=>{await page.waitForTimeout(150);await ready();};
   await page.goto(url);await page.waitForSelector('#stage91');await page.locator('#files').setInputFiles(f('a.mp4'));await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   step='overlay';await page.setInputFiles('#visualLayerFile',f('o.png'));await page.waitForFunction(()=>document.querySelector('#visualLayerList').options.length===1);await ready();
   // 320 x 160 in the middle of 640 x 360: from .25 to .75 across, .278 to .722 down.
   for(const [k,v] of [['X',50],['Y',50],['Scale',50]]){await put('visualLayer'+k,v);await settle();}
   await is(.3,.35,red,'first quarter');await is(.7,.35,green,'second');await is(.3,.65,blue,'third');await is(.7,.65,gold,'fourth');
   step='crop';await put('overlayLeft129',50,['input']);await is(.45,.35,green,'seen while the slider moves');await is(.3,.35,grey,'cut away');await put('overlayLeft129',50,['change']);await settle();await is(.45,.35,green,'kept');assert.equal(await page.locator('#overlayLeft129Value').textContent(),'50%');
   await put('overlayRight129',80);await settle();assert.equal(await page.locator('#overlayRight129').inputValue(),'40','two edges never meet');await click('#undo');await settle();assert.equal(await page.locator('#overlayRight129').inputValue(),'0');await click('#undo');await settle();await is(.3,.35,red,'whole again');
   step='circle';await put('overlayShape129','circle');await settle();await is(.3,.35,grey,'beside the circle');await is(.45,.4,red,'in the circle');await is(.395,.3,grey,'corner of its square');
   step='border';await put('overlayColor129','#ff00ff');await put('overlayBorder129',100);await settle();
   // The circle is 160 wide: its edge is at 240 of 640, the line 16 wide inside it.
   await is(.375+.0125,.5,[255,0,255],'border');await is(.45,.4,red,'inside the border');
   step='shadow';const below=[.5,.735],before=(await at(...below))[0];await put('overlayShadow129',100);await settle();const after=(await at(...below))[0];assert.ok(before>165&&after<before-25,'dark below the circle: '+before+' '+after);await is(.05,.1,grey,'far away nothing');await is(.45,.4,red,'the picture stays clear');
   step='turned';await put('visualLayerRotation',90);await settle();const turned=(await at(...below))[0];assert.ok(Math.abs(turned-after)<25,'the shadow stays below when turned: '+after+' '+turned);await is(.45,.4,blue,'turned picture');await click('#undo');await settle();
   step='see through';await put('visualLayerOpacity',50);await settle();const half=await at(.45,.4);assert.ok(half[0]>130&&half[1]>75,'nothing black shines through: '+half);
   const weak=(await at(...below))[0];assert.ok(weak>after+15&&weak<before-8,'half a shadow: '+before+' '+weak+' '+after);
   // The same without a shape or border, where the picture itself casts the shadow.
   await put('overlayShape129','rect');await settle();await put('overlayBorder129',0);await settle();const open=await at(.45,.4);assert.ok(open[0]>130&&open[1]>75,'nothing black shines through a rectangle: '+open);
   const under=(await at(.5,.735))[0];assert.ok(under>after&&under<before-8,'its shadow is there: '+before+' '+under);for(let i=0;i<3;i++){await click('#undo');await settle();}
   const spots=[[.45,.4],[.55,.4],[.45,.6],[.55,.6],[.3875,.5],[.3,.35],below],seen=[];for(const s of spots)seen.push(await at(...s));
   if(!(name==='WebKit'&&process.platform==='linux')){step='save';await click('#export');await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:90000}).catch(async()=>{throw Error('not saved: '+await page.locator('#status').textContent());});
    const [d]=await Promise.all([page.waitForEvent('download'),click('#download')]),file=f(name+'.bin');await d.saveAs(file);const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=640:360,format=rgb24','-ss','1','-frames:v','1','-f','rawvideo','-']),px=([x,y])=>{const o=(Math.round(y*360)*640+Math.round(x*640))*3;return [...raw.subarray(o,o+3)];},stored=await storedTones(page),off=spots.map((s,i)=>far(px(s),stored(seen[i])));
    console.log('INFO',name,'file against preview, largest difference per place',off.join(' '));assert.ok(off.every(v=>v<=22),'file '+JSON.stringify(spots.map(px))+' preview '+JSON.stringify(seen));}
   step='remove';await click('#overlayPlain129');await settle();await is(.3,.35,red,'plain again');assert.equal(await page.locator('#overlayShape129').inputValue(),'rect');assert.equal(await page.locator('#overlayBorder129').inputValue(),'0');
   // Split, keep left, keep right: all three cut at the moment that is on screen.
   step='keep';const seek=async t=>{await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=t;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await settle();},ends=()=>page.evaluate(()=>['start','end'].map(i=>Number(Number(document.querySelector('#'+i).value).toFixed(1))));
   await page.locator('#tabs91 [data-tab=edit]').click();await page.locator('#chips91 button',{hasText:'Split'}).click();assert.deepEqual(await page.locator('#rippleOut62,#rippleIn62').allTextContents(),['Keep left part','Keep right part']);
   await seek(1);await page.locator('#rippleOut62').click();await settle();assert.deepEqual(await ends(),[0,1]);await click('#undo');await settle();assert.deepEqual(await ends(),[0,3]);
   await seek(2);await page.locator('#rippleIn62').click();await settle();assert.deepEqual(await ends(),[2,3]);assert.equal(await page.locator('#clips li').count(),1);await click('#undo');await settle();await page.locator('#done121').click();
   step='sizes';await page.locator('#tabs91 [data-tab=more]').click();await page.locator('[data-more=Overlay]').click();for(const [width,height] of [[320,568],[844,390],[1280,860],[390,844]]){await page.setViewportSize({width,height});await page.waitForTimeout(200);const r=await page.evaluate(()=>({wide:document.documentElement.scrollWidth-innerWidth,bad:[...document.querySelectorAll('#overlayFrame129 :is(input,select,button)')].filter(e=>e.getClientRects().length).filter(e=>e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().height<(e.type==='range'?20:43)).map(e=>e.id),n:[...document.querySelectorAll('#overlayFrame129 :is(input,select,button)')].filter(e=>e.getClientRects().length).length}));assert.ok(r.wide<=1&&r.n===9,width+' '+JSON.stringify(r));assert.deepEqual(r.bad,[],width+'');}
   assert.deepEqual(errors,[]);console.log('PASS',name,'overlay: crop, circle, border, shadow, turning, see-through, undo, saved file');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
