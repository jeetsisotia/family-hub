// W123: every moving effect is chosen from its tile, changes while its strength
// is moved, looks the same in the preview and in the saved file, and comes back.
import {createServer} from 'node:http';
import {writeFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {openTool,storedTones} from './studio-tools-w121.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-effects-')),clip=join(temp,'scene.mp4');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
let failed=0;
try{
 // A still scene with edges, colours and fine detail: every difference comes from the effect.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0x3b78c4:s=640x360:r=30:d=6','-f','lavfi','-i','sine=300:d=6:r=48000','-vf','drawbox=0:220:640:140:0x2f5d3a:fill,drawbox=260:120:110:180:0xc0392b:fill,drawbox=460:50:80:80:0xffe9b0:fill,drawbox=40:260:150:14:white:fill,drawbox=60:60:14:120:0x202830:fill,drawbox=430:260:26:60:0xffa040:fill,format=yuv420p','-c:v','libx264','-crf','8','-c:a','aac','-movflags','+faststart',clip]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   await page.goto(origin+'/video-studio.html?studio=new');await page.waitForSelector('#stage91');
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);
   await page.locator('#files').setInputFiles(clip);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   const slide=(id,v,types)=>page.locator(id).evaluate((e,[v,types])=>{e.value=v;for(const t of types)e.dispatchEvent(new Event(t,{bubbles:true}));},[String(v),types]);
   // The preview in 40 by 24 fields: small enough for an encoder's own changes not to count.
   const look=()=>page.evaluate(()=>{const c=document.querySelector('#preview'),q=document.createElement('canvas');q.width=160;q.height=96;const x=q.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(c,0,0,160,96);const d=x.getImageData(0,0,160,96).data,out=[];for(let y=0;y<24;y++)for(let i=0;i<40;i++)for(let k=0;k<3;k++){let v=0;for(let b=0;b<4;b++)for(let a=0;a<4;a++)v+=d[4*((y*4+b)*160+i*4+a)+k];out.push(v/16);}return out;});
   const off=(a,b)=>a.reduce((n,v,i)=>n+Math.abs(v-b[i]),0)/a.length;
   const seek=async t=>{await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=t;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(250);};
   const steps=[['glitch',.7],['glow',.6],['shake',.8],['leak',.7],['vhs',.7],['film',.7],['pixels',.5],['blur',.7],['edges',.8],['bars',.7]],click=id=>page.locator(id).evaluate(e=>e.click());
   step='timeline strip';await page.waitForSelector('#visualTrack [data-strip98]',{state:'attached',timeout:30000});
   step='tiles';await openTool(page,'clipfx');assert.equal(await page.locator('[data-effect]').count(),steps.length+1);assert.equal(await page.locator('#effectStrength123').isDisabled(),true);
   for(const [kind,n] of [['trending',5],['retro',4],['blur',3],['cinema',2],['all',11]]){await page.locator('[data-effects='+kind+']').click();assert.equal(await page.locator('[data-effect]:visible').count(),n,kind);}
   // W141: also once the timeline shows a strip of several pictures, a tile shows one whole picture of the clip.
   step='tile picture';
   for(const id of ['#effects123 [data-effect=""] canvas','#presets112 .tile93 canvas']){const far=await page.evaluate(id=>{const grid=(e,w,h)=>{const k=Math.max(160/w,90/h),q=document.createElement('canvas');q.width=160;q.height=90;const x=q.getContext('2d',{willReadFrequently:true});x.drawImage(e,(160-w*k)/2,(90-h*k)/2,w*k,h*k);return x.getImageData(0,0,160,90).data;};
     const c=document.querySelector(id),p=document.querySelector('#preview'),a=grid(c,c.width,c.height),b=grid(p,p.width,p.height);let n=0;for(let i=0;i<a.length;i++)if(i%4<3)n+=Math.abs(a[i]-b[i]);return n/(160*90*3);},id);console.log('INFO',name,'tile against the picture',id.slice(0,11),far.toFixed(1));assert.ok(far<10,'the tile does not show the clip: '+far);}
   await seek(1.5);const plain=await look(),shown={};
   for(const [id] of steps){step=id;
    await page.locator('[data-effect='+id+']').click();await ready();await page.waitForTimeout(150);const middle=await look();assert.ok(off(plain,middle)>.35,id+' changes the picture: '+off(plain,middle));
    assert.equal(await page.locator('[data-effect='+id+']').getAttribute('aria-pressed'),'true');
    // Live while the slider moves, kept when it is let go.
    await slide('#effectStrength123',100,['input']);await page.waitForTimeout(120);const most=await look();assert.ok(off(plain,most)>off(plain,middle),id+' stronger at once');
    await slide('#effectStrength123',5,['input']);{const big=off(plain,most);let now;for(let i=0;i<20;i++){await page.waitForTimeout(100);now=off(plain,await look());if(now<big)break;}assert.ok(now<big,id+' weaker at once: '+now+' of '+big);}
    await slide('#effectStrength123',100,['input','change']);await ready();await page.waitForTimeout(120);assert.ok(off(most,await look())<.5,id+' kept');shown[id]=off(plain,most).toFixed(1);}
   console.log('INFO',name,'change of the picture at full strength',JSON.stringify(shown));
   step='undo';await click('#undo');await ready();assert.equal(await page.locator('[data-effect=bars]').getAttribute('aria-pressed'),'true');await click('#undo');await ready();assert.equal(await page.locator('[data-effect=edges]').getAttribute('aria-pressed'),'true');
   step='none';await page.locator('[data-effect=""]').click();await ready();await page.waitForTimeout(150);assert.ok(off(plain,await look())<.3,'the plain picture again');
   // A sticker stays clear on top.
   step='original';await page.locator('[data-effect=blur]').click();await ready();await click('#beforeAfter93');await page.waitForTimeout(400);assert.equal(await page.locator('#before93').isVisible(),true);await click('#beforeAfter93');
   // Three effects one after the other in one video; preview against file.
   step='parts';const saves=!(name==='WebKit'&&process.platform==='linux'),rounds=[steps.slice(0,5),steps.slice(5)];
   for(let k=0;k<4;k++){await page.evaluate(k=>document.querySelectorAll('#clips li button')[k].click(),k);await ready();await seek(k+1);await click('#split');await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,k+2);await ready();}
   // The same moments without any effect first, in the preview and in a saved file:
   // what is compared is the change each effect makes, not the encoder's own colours.
   const save=async n=>{step='save '+n;await click('#export');await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:90000}).catch(async()=>{throw Error('not saved: '+await page.locator('#status').textContent());});
    const [d]=await Promise.all([page.waitForEvent('download'),click('#download')]),file=join(temp,name+n+'.bin');await d.saveAs(file);const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','format=gbrp,scale=40:24:flags=area,format=rgb24','-fps_mode','passthrough','-f','rawvideo','-']),size=40*24*3;assert.equal(raw.length,180*size,'every picture');return f=>[...raw.subarray(f*size,(f+1)*size)];};
   // Colours first, then smaller: scaling the video's own planes moves edges.
   // The preview's own picture, made small by the same program as the file's.
   const small=async()=>{const url=await page.evaluate(()=>document.querySelector('#preview').toDataURL('image/png')),png=join(temp,name+'.png');await writeFile(png,Buffer.from(url.split(',')[1],'base64'));return [...run('ffmpeg',['-nostdin','-loglevel','error','-i',png,'-vf','format=gbrp,scale=40:24:flags=area,format=rgb24','-f','rawvideo','-'])];};
   // Colours of the preview are turned into those of the file before both are compared.
   const stored=saves?await storedTones(page):v=>v,choose=async k=>{await page.evaluate(k=>document.querySelectorAll('#clips li button')[k].click(),k);await ready();},less=(a,b)=>a.map((v,i)=>v-b[i]);
   // An encoder moves flat colours by a shade or two; only what goes past that counts.
   const past=(a,b)=>a.reduce((n,v,i)=>n+Math.max(0,Math.abs(v-b[i])-2),0)/a.length;
   const bare={};for(let k=0;k<5;k++){await choose(k);await page.locator('[data-effect=""]').evaluate(e=>e.click());await ready();for(const f of [6,17]){await seek(k+(f+.3)/30);bare[k*30+f]=stored(await small());}}
   const plainFile=saves?await save('plain'):null;
   for(const [n,round] of rounds.entries()){const want=[];
    for(const [k,[id,amount]] of round.entries()){step='file '+id;await choose(k);await page.locator('[data-effect='+id+']').evaluate(e=>e.click());await ready();await slide('#effectStrength123',amount*100,['input','change']);await ready();
     for(const f of [6,17]){await seek(k+(f+.3)/30);want.push([k*30+f,id,stored(await small())]);}}
    if(!saves)continue;
    const file=await save(n);
    for(const [f,id,wanted] of want){const seen=less(wanted,bare[f]),got=less(file(f),plainFile(f)),size=past(wanted,bare[f]),own=past(seen,got);console.log('INFO',name,id,'picture',f,'changes the preview by',size.toFixed(2),'; the file differs from that by',own.toFixed(2));assert.ok(size>.3&&own<size*.15,id+' picture '+f+' is the same in the file: '+own+' of '+size);}
   }
   step='all';await page.locator('#effectAll123').click();await ready();const names=await page.evaluate(async()=>{const out=[];for(const b of document.querySelectorAll('#clips li button')){b.click();await new Promise(r=>setTimeout(r,700));out.push(document.querySelector('[data-effect][aria-pressed=true]').dataset.effect);}return out;});assert.deepEqual(new Set(names).size,1,names.join());
   step='reload';if(name==='Chromium'){await page.waitForTimeout(1500);await page.reload();await page.locator('#continueOpen90').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===5);await ready();await openTool(page,'clipfx');assert.equal(await page.locator('[data-effect][aria-pressed=true]').getAttribute('data-effect'),names[0],'comes back');}
   assert.deepEqual(errors,[]);console.log('PASS',name,'effects');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
