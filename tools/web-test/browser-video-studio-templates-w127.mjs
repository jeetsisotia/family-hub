// W127: templates and the page of smart tools. A template changes the whole video in
// one step that Undo takes back; words go in at once; the saved file shows what the
// preview showed; every entry of the smart page opens the tool it names.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
import {played137} from './played-w137.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'templates-w127-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 for(const [n,c] of [['a.mp4','0x6090b0'],['b.mp4','0xb08060']])run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color='+c+':s=640x360:r=30:d=4','-f','lavfi','-i','sine=300:d=4:r=48000','-c:v','libx264','-crf','8','-pix_fmt','yuv420p','-g','15','-c:a','aac',f(n)]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled),click=id=>page.locator(id).evaluate(e=>e.click());
   const more=async what=>{if(!await page.locator('[data-more="'+what+'"]').isVisible()&&await page.locator('#done121').isVisible())await page.locator('#done121').click();if(!await page.locator('[data-more="'+what+'"]').isVisible())await page.locator('#tabs91 [data-tab=more]').click();await page.locator('[data-more="'+what+'"]').click();};
   const seek=async t=>{await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=t;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(300);};
   // Two plain corners for the colours, and how many different pixels the middle has for words.
   const look=()=>page.evaluate(()=>{const c=document.querySelector('#preview'),x=c.getContext('2d'),at=(a,b)=>[...x.getImageData(Math.floor(a*c.width),Math.floor(b*c.height),1,1).data].slice(0,3),base=at(.03,.05),d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=16)if(Math.abs(d[i]-base[0])+Math.abs(d[i+1]-base[1])+Math.abs(d[i+2]-base[2])>90)n++;return {base,words:n/(d.length/16)};});
   const pressed=()=>page.locator('[data-template][aria-pressed=true]').evaluateAll(b=>b.map(x=>x.dataset.template));
   await page.goto(url);await page.waitForSelector('#stage91');step='empty';assert.equal(await page.locator('[data-template]:disabled').count(),12);
   step='open';await page.locator('#files').setInputFiles([f('a.mp4'),f('b.mp4')]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   step='groups';await more('Templates');for(const [k,c] of [['travel',3],['family',3],['social',3],['calm',3],['all',12]]){await page.locator('[data-templates='+k+']').click();assert.equal(await page.locator('[data-template]:visible').count(),c,k);}
   step='size';for(const [width,height] of [[320,568],[844,390],[1280,860],[390,844]]){await page.setViewportSize({width,height});await page.waitForTimeout(200);const r=await page.evaluate(()=>({wide:document.documentElement.scrollWidth-innerWidth,small:[...document.querySelectorAll('#templates127 :is(button,input)')].filter(e=>e.getClientRects().length).map(e=>[e.id||e.textContent,e.getBoundingClientRect()]).filter(([,b])=>b.width<44||b.height<44).map(x=>x[0])}));assert.ok(r.wide<=1,width+' sideways '+r.wide);assert.deepEqual(r.small,[],width+' too small');}
   step='use';const first=()=>page.evaluate(()=>document.querySelectorAll('#clips li button')[0].click());await first();await ready();await seek(1);const plain=await look();await page.locator('#templateTitle127').fill('Himachal 2027');await page.locator('#templateEnd127').fill('Thank you');await page.locator('[data-template=sunset]').click();await ready();await seek(1);const on=await look();
   assert.deepEqual(await pressed(),['sunset']);assert.ok(plain.base.reduce((n,v,i)=>n+Math.abs(v-on.base[i]),0)>10,'colours '+plain.base+' '+on.base);assert.ok(on.words>plain.words+.005,'words '+plain.words+' '+on.words);
   step='undo';await click('#undo');await ready();await seek(1);assert.deepEqual(await pressed(),[]);assert.deepEqual((await look()).base,plain.base);await click('#redo');await ready();assert.deepEqual(await pressed(),['sunset']);
   step='words';await page.locator('#templateTitle127').fill('Goa');await page.locator('#templateTitle127').blur();await ready();await seek(1);const less=await look();assert.ok(less.words<on.words&&less.words>plain.words+.002,'shorter words at once: '+less.words+' of '+on.words);
   await click('#undo');await ready();assert.equal(await page.locator('#templateTitle127').inputValue(),'Himachal 2027');await click('#redo');await ready();
   if(!(name==='WebKit'&&process.platform==='linux')){step='save';await click('#export');await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:90000}).catch(async()=>{throw Error('not saved: '+await page.locator('#status').textContent());});
    const [d]=await Promise.all([page.waitForEvent('download'),click('#download')]),file=f(name+'.bin');await d.saveAs(file);const size=320*180*3,raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=320:180,format=rgb24','-fps_mode','passthrough','-f','rawvideo','-']);
    // A change between clips does not make the video shorter: 8 seconds.
    assert.equal(raw.length/size,240,'pictures '+raw.length/size);const at=(k,x,y)=>[...raw.subarray(k*size+(y*320+x)*3,k*size+(y*320+x)*3+3)],busy=k=>{const b=at(k,9,9);let n=0;for(let y=0;y<180;y++)for(let x=0;x<320;x++){const p=at(k,x,y);if(p.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)>90)n++;}return n/57600;};
    const got=at(30,9,9);const [png]=await played137(page,[1+.3/30]),one=f(name+'.png');await writeFile(one,png);const shown=[...run('ffmpeg',['-nostdin','-loglevel','error','-i',one,'-vf','scale=320:180,format=rgb24','-f','rawvideo','-']).subarray((9*320+9)*3,(9*320+9)*3+3)];assert.ok(shown.every((v,i)=>Math.abs(v-less.base[i])<=5),'colour in the played file '+shown+' preview '+less.base);assert.ok(Math.abs(busy(30)-less.words)<.02&&busy(30)>.002,'first words in the file '+busy(30)+' preview '+less.words);
    assert.ok(busy(110)<.002,'no words in the middle');assert.ok(busy(195)>.002,'last words');assert.ok(at(0,9,9).reduce((a,b)=>a+b)<got.reduce((a,b)=>a+b)/2,'starts dark');assert.ok(at(239,9,9).reduce((a,b)=>a+b)<got.reduce((a,b)=>a+b)/2,'ends dark');console.log('INFO',name,'file against preview',shown.join(),less.base.join(),busy(30).toFixed(4),less.words.toFixed(4));}
   step='remove';await more('Templates');await page.locator('#templateClear127').click();await ready();await seek(1);const back=await look();assert.deepEqual(await pressed(),[]);assert.deepEqual(back.base,plain.base);assert.ok(back.words<=plain.words+.001);
   step='smart';await more('Smart tools');const names=await page.locator('#smart127 button').evaluateAll(b=>b.map(x=>[x.dataset.smart,x.disabled]));assert.deepEqual(names.map(x=>x[0]),['Make it for me','Highlights and scenes','Auto captions','Auto colour','Cut out','Remove object','Track and steady','Enhance']);
   const leads={'Make it for me':'#autoEditAnalyze','Highlights and scenes':'#smartAnalyze','Auto captions':'#captionAuto','Cut out':'#fxAutoCutout'};
   for(const [n,off] of names){step='smart '+n;if(off){assert.equal(n,'Auto captions');assert.match(await page.locator('[data-smart="'+n+'"]').textContent(),/Needs Chrome on a computer/);continue;}
    await more('Smart tools');await page.locator('[data-smart="'+n+'"]').click();assert.equal(await page.locator('#smart127').isVisible(),false);assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#sheet91 [data-part91]')].some(e=>e.getClientRects().length)),'opens nothing');if(leads[n])assert.equal(await page.locator(leads[n]).isVisible(),true,leads[n]+' '+await page.evaluate(q=>{const o=[];for(let e=document.querySelector(q);e&&e.id!=='sheet91';e=e.parentElement)o.push((e.id||e.className||e.tagName)+(e.hidden?'[hidden]':'')+(e.hasAttribute('data-off91')?'[off '+e.dataset.part91+']':''));return o.join(' < ')+' '+[...document.querySelectorAll('#chips91 [aria-pressed=true]')].map(e=>e.textContent);},leads[n]));}
   // An explanation is part of its tool, not a tool of its own.
   assert.equal(await page.locator('#chips91 button',{hasText:'How this works'}).count(),0);
   assert.deepEqual(errors,[]);console.log('PASS',name,'templates: groups, sizes, colours, words, undo, saved file, remove; smart tools');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
