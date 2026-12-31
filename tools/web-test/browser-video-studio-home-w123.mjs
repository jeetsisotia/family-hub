// W123: the start pages. Real projects are made in the editor, then found,
// renamed, copied, deleted and opened again from Home and Projects.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-home-')),pics=process.env.HOME_PICTURES;
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
const film=(name,colour,seconds)=>{const file=join(temp,name+'.mp4'),r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=640x360:r=30:d='+seconds,'-f','lavfi','-i','color='+colour+':s=640x360:r=30:d='+seconds,'-filter_complex','blend=all_mode=average','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',file],{timeout:30000});if(r.status!==0)throw Error(String(r.stderr));return file;};
let failed=0;
try{
 const one=film('one','teal',2),two=film('two','orange',4);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const origin='http://127.0.0.1:'+server.address().port,home=origin+'/video-home.html';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const opened=[];let step='landing';
  // WebKit keeps files only outside Private Browsing, so every browser here has a real profile.
  const profile=async n=>{const c=await engine.launchPersistentContext(join(temp,'profile-'+name+n),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:390,height:844}});opened.push(c);return c;};
  try{
   const context=await profile(1),page=await context.newPage(),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));page.on('console',m=>{if(m.type()==='error'&&/Content Security|Refused/.test(m.text()))errors.push(step+': '+m.text());});
   const shot=async n=>{if(pics)await page.screenshot({path:join(pics,name+'-'+n+'.png')});};
   const fits=async()=>{const w=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(w<=0,step+': '+w+' px too wide');};
   const small=()=>page.evaluate(()=>[...document.querySelectorAll('button,a,input')].filter(e=>e.getClientRects().length&&(e.getBoundingClientRect().height<44||e.getBoundingClientRect().width<44)).map(e=>e.outerHTML.slice(0,90)));
   const said=text=>page.waitForFunction(t=>document.querySelector('#says').textContent.includes(t),text);
   const names=()=>page.locator('#all .words b').allTextContents();
   const loaded=n=>page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#editor').disabled,n);
   // The editor's own list says when a project and its picture are stored.
   const kept=n=>page.waitForFunction(n=>document.querySelectorAll('#galleryList93 li').length===n&&[...document.querySelectorAll('#galleryList93 .cover93')].every(e=>e.style.backgroundImage),n,{timeout:30000});
   await page.goto(home);await page.waitForSelector('#landing:not([hidden])');assert.equal(await page.locator('#pages').isVisible(),false);await fits();assert.deepEqual(await small(),[]);await shot('landing');
   step='first project';await page.locator('#start').click();await page.waitForURL(/video-studio\.html$/);await page.locator('#files').setInputFiles(one);await loaded(1);await kept(1);
   step='home';await page.goto(home);await page.waitForSelector('.hero');assert.equal(await page.locator('#landing').isVisible(),false);assert.match(await page.locator('.hero').textContent(),/\d+ \w+, .*0:02 · edited today/);assert.equal(await page.locator('.hero img:not(.soft)').count(),1);await fits();
   step='second project';await page.locator('#home [data-new]').click();await page.waitForURL(/video-studio/);await page.waitForTimeout(800);assert.equal(await page.locator('#clips li').count(),0,'a new project starts empty');
   await page.locator('#files').setInputFiles(two);await loaded(1);await kept(2);
   step='rename';await page.goto(home+'#projects');await page.waitForFunction(()=>document.querySelectorAll('#all [data-more]').length===2);
   const rename=async(i,to)=>{await page.locator('#all [data-more]').nth(i).click();await page.locator('[data-do=rename]').click();await page.locator('#newName').fill(to);await page.keyboard.press('Enter');await said('Name saved.');};
   await rename(0,'Family trip');await rename(1,'  Himachal   vlog ');assert.deepEqual(await names(),['Family trip','Himachal vlog']);assert.ok(await page.evaluate(()=>document.activeElement?.dataset.more),'the focus is back on the row');
   step='order and search';await page.locator('[data-sort=name]').click();assert.deepEqual(await names(),['Family trip','Himachal vlog']);await page.locator('[data-sort=longest]').click();assert.deepEqual(await names(),['Family trip','Himachal vlog']);
   await page.locator('#find').fill('HIMA');assert.deepEqual(await names(),['Himachal vlog']);await page.locator('#find').fill('zzz');assert.match(await page.locator('#all').textContent(),/No project has this name/);await page.locator('#find').fill('');
   step='copy';await page.locator('[data-sort=latest]').click();await page.locator('#all li',{hasText:'Himachal'}).locator('[data-more]').click();await shot('menu');await page.locator('[data-do=copy]').click();await said('Himachal vlog copy');assert.equal((await names()).length,3);assert.match(await page.locator('#count').textContent(),/3 of 10 projects/);await fits();assert.deepEqual(await small(),[]);await shot('projects');
   step='delete asks first';const copy=page.locator('#all li',{hasText:'Himachal vlog copy'});await copy.locator('[data-more]').click();await page.locator('[data-do=delete]').click();assert.match(await page.locator('#ask').textContent(),/Himachal vlog copy.*cannot be undone/);await shot('delete');
   await page.locator('#ask [data-close]').click();assert.equal((await names()).length,3);await copy.locator('[data-more]').click();await page.keyboard.press('Escape');assert.equal(await page.locator('#menu').isVisible(),false);
   await copy.locator('[data-more]').click();await page.locator('[data-do=delete]').click();await page.locator('#askYes').click();await said('Project deleted.');assert.deepEqual((await names()).sort(),['Family trip','Himachal vlog']);
   assert.equal(await page.evaluate(()=>new Promise(done=>{const r=indexedDB.open('sarah-video-autosave90');r.onsuccess=()=>{const q=r.result.transaction('media').objectStore('media').count();q.onsuccess=()=>{r.result.close();done(q.result);};};})),2,'the copy took its video along, the others keep theirs');
   step='backup';await page.locator('#all li',{hasText:'Himachal'}).locator('[data-more]').click();await page.locator('[data-do=backup]').click();await page.waitForSelector('#workSave:not([hidden])');await fits();await shot('backup');
   const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#workSave').click()]);assert.match(saved.suggestedFilename(),/^Himachal vlog \d{4}-\d\d-\d\d\.sarahvideo$/);const backup=join(temp,name+'.sarahvideo');await saved.saveAs(backup);await page.locator('#workStop').click();
   step='bring back in another browser';{const far=await (await profile(2)).newPage();far.setDefaultTimeout(20000);far.on('pageerror',e=>errors.push(step+': '+e.message));await far.goto(home+'#projects');await far.waitForSelector('#projects:not([hidden])');
    const cut=join(temp,'cut.sarahvideo'),whole=await readFile(backup);await writeFile(cut,whole.subarray(0,whole.length-5));await far.locator('#backupFile').setInputFiles(cut);await far.waitForFunction(()=>/damaged/.test(document.querySelector('#says').textContent));assert.equal(await far.locator('#all [data-more]').count(),0);
    await far.locator('#backupFile').setInputFiles(backup);await far.waitForFunction(()=>/” is back/.test(document.querySelector('#says').textContent));assert.deepEqual(await far.locator('#all .words b').allTextContents(),['Himachal vlog']);assert.equal(await far.locator('#all img').count(),1);
    await far.locator('#all .words').click();await far.waitForURL(/video-studio/);await far.waitForFunction(()=>document.querySelectorAll('#clips li').length===1&&!document.querySelector('#editor').disabled);assert.match(await far.locator('#clips li').first().textContent(),/one/);await far.context().close();}
   step='open the older one';await page.locator('#all li',{hasText:'Himachal'}).locator('.words').click();await page.waitForURL(/video-studio/);await loaded(1);assert.match(await page.locator('#clips li').first().textContent(),/one/);
   step='home from the editor';await page.locator('#shape93 button').first().click({timeout:1500}).catch(()=>{});await page.locator('#menu91').click();await page.locator('#home124').click();await page.waitForURL(/video-home\.html$/);await page.waitForSelector('.hero');assert.equal(await page.evaluate(()=>document.querySelectorAll('#recent li').length),1,'nothing was lost on the way');
   step='home again';await page.goto(home);await page.waitForSelector('.hero');await shot('home');await page.locator('.line a').click();await page.waitForFunction(()=>document.activeElement?.id==='projectsTitle');assert.equal(await page.locator('nav [aria-current]').textContent(),'Projects');await page.goBack();await page.waitForSelector('#home:not([hidden])');
   step='media';await page.goto(home+'?m#media');await page.waitForFunction(()=>document.querySelectorAll('#files li').length===2&&document.querySelectorAll('#files img').length===2);await fits();assert.deepEqual(await small(),[]);await shot('media');
   assert.deepEqual(await page.locator('#kinds button').allTextContents(),['All','Videos']);await page.locator('#findMedia').fill('ONE');assert.equal(await page.locator('#files li').count(),1);
   await page.locator('#files .tile').click();await page.waitForFunction(()=>document.querySelector('#viewBox video')?.videoWidth===640);await shot('view');const [again]=await Promise.all([page.waitForEvent('download'),page.locator('#viewSave').click()]);const same=join(temp,name+'-same.mp4');await again.saveAs(same);assert.ok((await readFile(same)).equals(await readFile(one)),'the copy is the original file');
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#viewBox video')); // a closed video is let go
   step='settings';await page.locator('nav [data-page=settings]').click();await page.waitForFunction(()=>document.querySelectorAll('#spaces li').length===2);assert.match(await page.locator('#space').textContent(),/in 2 projects/);await fits();assert.deepEqual(await small(),[]);await shot('settings');
   await page.locator('#autosave').click();await said('Automatic saving is off');await page.locator('[data-look=current]').click();await said('earlier look');await page.goto(home+'?s');await page.locator('.hero .main').click();await page.waitForURL(/video-studio\.html$/);await loaded(1);assert.equal(await page.evaluate(()=>document.documentElement.dataset.studio??''),'');assert.equal(await page.locator('#autosaveOn90').isChecked(),false);
   await page.goto(home+'?t#settings');assert.equal(await page.locator('#autosave').isChecked(),false);await page.locator('#autosave').click();await page.locator('[data-look=new]').click();assert.equal(await page.evaluate(()=>JSON.stringify([localStorage.getItem('sarah-video-autosave90'),localStorage.getItem('sarah-video-look')])),'[null,"new"]');
   step='full';await page.evaluate(()=>new Promise((ok,no)=>{const r=indexedDB.open('sarah-video-autosave90');r.onsuccess=()=>{const db=r.result,t=db.transaction('projects','readwrite'),s=t.objectStore('projects');s.getAll().onsuccess=e=>{const p=e.target.result[0];for(let i=0;i<8;i++)s.put({...p,id:'x'+i,name:i?'More '+i:'A very long project name that goes on and on without any end',time:1e12+i*1e9,cover:null,kept:[],missing:['m'],mediaBytes:0});};t.oncomplete=()=>{db.close();ok();};t.onabort=no;};}));
   await page.goto(home+'?f');await page.locator('#home [data-new]').click();assert.match(await page.locator('#ask').textContent(),/keeps 10 projects.*A very long project name/);await page.locator('#ask [data-close]').click();assert.match(page.url(),/video-home/);
   for(const [w,h] of [[320,568],[844,390],[768,1024],[1366,768]]){step=w+'x'+h;await page.setViewportSize({width:w,height:h});await page.goto(home+'?'+w+'#projects');await page.waitForSelector('#all li');await fits();assert.deepEqual(await small(),[]);await shot('projects-'+w);await page.goto(home+'?h'+w);await page.waitForSelector('.hero');await fits();await shot('home-'+w);}
   step='delete all';await page.setViewportSize({width:390,height:844});await page.goto(home+'?w#settings');await page.waitForSelector('#spaces li');await page.locator('#wipe').click();assert.match(await page.locator('#ask').textContent(),/10 projects.*cannot be undone/);await page.locator('#ask [data-close]').click();assert.equal(await page.locator('#spaces li').count(),10);
   await page.locator('#wipe').click();await page.locator('#askYes').click();await said('All projects deleted.');assert.equal(await page.locator('#spaces li').count(),0);await page.locator('nav [data-page=media]').click();await page.waitForFunction(()=>/No files yet/.test(document.querySelector('#files').textContent));
   step='storage closed';const other=await context.newPage();await other.addInitScript(()=>{IDBFactory.prototype.open=()=>{throw new Error('blocked here');};});await other.goto(home);await other.waitForSelector('#trouble:not([hidden])');assert.match(await other.locator('#trouble').textContent(),/Nothing was deleted/);
   assert.deepEqual(errors,[]);console.log('PASS',name,'start pages');
  }catch(e){failed++;if(pics)for(const p of opened.flatMap(c=>c.pages()))await p.screenshot({path:join(pics,'fail.png')}).catch(()=>{});console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{for(const c of opened)await c.close().catch(()=>{});}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
