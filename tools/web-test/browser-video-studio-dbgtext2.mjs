// W124: "Add text", ready styles as pictures, words and settings that show at once,
// the same letters in the saved file, settings without an Apply button, two rows in Filter.
import {createServer} from 'node:http';
import {writeFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {openTool} from './studio-tools-w121.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
import {played137} from './played-w137.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web-alone/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-text-')),clip=join(temp,'scene.mp4');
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
   const click=id=>page.locator(id).evaluate(e=>e.click()),near=async(value,least,text)=>{let v;for(let i=0;i<30;i++){v=await value();if(v>least)return;await page.waitForTimeout(100);}throw Error(text+': '+v);};
   step='add';await openTool(page,'text');await seek(1);const plain=await look(),apart=async()=>off(plain,await look());assert.ok((await page.locator('#addText124').boundingBox()).height>=56,'a large button');
   await page.locator('#addText124').click();await ready();await near(async()=>await apart(),.05,'the text is on the picture');
   assert.equal(await page.evaluate(()=>document.activeElement.id),'textWords124','ready to type');
   step='typing';const one=await look();await page.locator('#textWords124').fill('Mountain road');await near(async()=>off(one,await look()),.05,'words show while typing');
   assert.equal(await page.locator('#addText124').isVisible(),false);await page.locator('#textWords124').blur();await ready();assert.equal(await page.locator('#textWords124').inputValue(),'Mountain road');
   step='styles';const seen=new Set(),styles=await page.locator('[data-textstyle]').evaluateAll(l=>l.map(e=>e.dataset.textstyle));assert.equal(styles.length,16);
   for(const id of styles){step='style '+id;await page.locator('[data-textstyle='+id+']').click();await ready();await page.waitForTimeout(250);assert.equal(await page.locator('[data-textstyle='+id+']').getAttribute('aria-pressed'),'true');assert.ok(await apart()>.05,id+' is visible where the picture stands');seen.add((await look()).map(Math.round).join());}
   assert.ok(seen.size>=15,'styles look different: '+seen.size);
   for(const [kind,n] of [['title',4],['box',4],['fun',4],['quiet',4],['all',16]]){await page.locator('[data-words='+kind+']').click();assert.equal(await page.locator('[data-textstyle]:visible').count(),n,kind);}
   step='undo';await click('#undo');await ready();assert.equal(await page.locator('[data-textstyle='+styles.at(-2)+']').getAttribute('aria-pressed'),'true');
   step='size';await page.locator('[data-textstyle=bold]').click();await ready();await page.locator('[data-page=font]').click();await slide('#textSize124',5,['input','change']);await ready();await page.waitForTimeout(200);const small=await look();
   await slide('#textSize124',12,['input']);await near(async()=>off(small,await look()),.3,'larger while the slider moves');await slide('#textSize124',12,['change']);await ready();
   for(const f of ['serif','mono','round','narrow','hand','sans']){step='font '+f;await page.locator('#textPages124 [data-pick='+f+']').click();await ready();assert.equal(await page.locator('#textPages124 [data-pick='+f+']').getAttribute('aria-pressed'),'true');}
   step='colour';await page.locator('[data-page=colour]').click();await page.waitForTimeout(150);const white=await look();await page.locator('.inkrow124').nth(0).locator('[data-ink="#ff5c5c"]').click();await ready();await near(async()=>off(white,await look()),.2,'other letters');
   await page.locator('.inkrow124').nth(2).locator('[data-ink="#4d8dff"]').click();await ready();await slide('#textShadow124',60,['input','change']);await ready();await page.locator('#textPages124 [data-pick=yes]:visible').click();await ready();
   step='place';await page.locator('[data-page=place]').click();const middle=await look();await page.locator('#textPages124 [data-pick=top]').click();await ready();await near(async()=>off(middle,await look()),.5,'moved up');
   step='move';await page.locator('[data-page=move]').click();await page.locator('#textPages124 [data-pick=pop]').click();await ready();assert.equal(await page.locator('#textPages124 [data-pick=pop]').getAttribute('aria-pressed'),'true');
   step='time';await page.locator('[data-page=time]').click();await page.locator('#textAll124').click();await ready();assert.match(await page.locator('#textWhen124').textContent(),/0\.0 to 6\.0/);await seek(4);await page.locator('#textUntil124').click();await ready();assert.match(await page.locator('#textWhen124').textContent(),/0\.0 to 4\.0/);await seek(5);assert.ok(await apart()<.1,'gone afterwards');
   step='second';await page.locator('#textMore124').click();await ready();await page.locator('#textWords124').fill('Second line');await page.locator('#textWords124').blur();await ready();assert.equal(await page.locator('[data-text]:visible').count(),2);
   await page.locator('[data-textstyle=neon]').click();await ready();await page.locator('[data-text]',{hasText:'Mountain'}).click();await ready();assert.equal(await page.locator('#textWords124').inputValue(),'Mountain road');
   // An empty box never wipes the words.
   await page.locator('#textWords124').fill('');await page.locator('#textWords124').blur();await ready();assert.equal(await page.locator('#textWords124').inputValue(),'Mountain road');
   step='file';const saves=!(name==='WebKit'&&process.platform==='linux'),times=[20,60,100,140];if(saves){
    const small=async(own=null)=>{const png=join(temp,name+'.png');await writeFile(png,own??Buffer.from((await page.evaluate(()=>document.querySelector('#preview').toDataURL('image/png'))).split(',')[1],'base64'));return [...run('ffmpeg',['-nostdin','-loglevel','error','-i',png,'-vf','format=gbrp,scale=80:48:flags=area,format=rgb24','-f','rawvideo','-'])];};
    const want=[];for(const f of times){await seek((f+.3)/30);await page.waitForTimeout(200);want.push(await small());}
    await click('#export');await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:90000});
    const [d]=await Promise.all([page.waitForEvent('download'),click('#download')]),file=join(temp,name+'.bin');await d.saveAs(file);const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','format=gbrp,scale=80:48:flags=area,format=rgb24','-fps_mode','passthrough','-f','rawvideo','-']),size=80*48*3;assert.equal(raw.length,180*size,'every picture');
    // Shown by the same browser as the preview: at the edges of letters colours and making smaller do not mix.
    const played=[];for(const png of await played137(page,times.map(f=>(f+.3)/30)))played.push(await small(png));
    {const cells=(w,g)=>{const o=[];for(let k=0;k<80*48;k++){const A=w.slice(k*3,k*3+3),B=g.slice(k*3,k*3+3),d=A.map((v,c)=>B[c]-v);const e=d.reduce((n,v)=>n+Math.max(0,Math.abs(v)-5),0);if(e)o.push([e,k%80,k/80|0,A.join('/'),B.join('/')]);}return o.sort((x,y)=>y[0]-x[0]);};
     for(const [i,f] of times.entries()){const c=cells(want[i],played[i]),by={};for(const x of c){const z=x[3].split('/').map(v=>Math.round(v/24)*24).join('/');(by[z]??=[0,0]);by[z][0]+=x[0];by[z][1]++;}
      console.log('CELLS',f,c.length,'sum',c.reduce((n,x)=>n+x[0],0),'worst',c.slice(0,12).map(x=>x.slice(1).join(' ')).join(' | '));console.log('BYCOLOUR',f,Object.entries(by).sort((x,y)=>y[1][0]-x[1][0]).slice(0,8).map(x=>x[0]+': '+x[1]).join(' ; '));
      const M=[];for(let y=0;y<48;y++){let r='';for(let x=0;x<80;x++){const e=c.find(q=>q[1]===x&&q[2]===y);r+=e?(e[0]>20?'#':e[0]>6?'+':'.'):' ';}M.push(r);}if(i===0)console.log(M.map(r=>'MAP|'+r+'|').join('\n'));
      const spots=[[10,5],[10,40],[40,20],[62,10],[12,36],[8,12],[55,38]];console.log('SPOTS',f,spots.map(([x,y])=>{const k=(y*80+x)*3;return x+','+y+' '+want[i].slice(k,k+3).join('/')+'>'+played[i].slice(k,k+3).join('/');}).join(' | '));}}
    for(const [i,f] of times.entries()){const got=played[i],own=want[i].reduce((n,v,k)=>n+Math.max(0,Math.abs(v-got[k])-5),0)/size;console.log('INFO',name,'text at picture',f,'preview and file differ by',own.toFixed(2));assert.ok(own<.4,'picture '+f+': '+own);}
   }
   step='remove';await page.locator('#textRemove124').click();await ready();assert.equal(await page.locator('[data-text]:visible').count(),1);await click('#undo');await ready();
   // Settings are kept without an Apply button.
   step='at once';await openTool(page,'clipfx');await page.locator('#chips91 button',{hasText:'Fades, zoom'}).click();assert.equal(await page.locator('#visualEffectsApply').isVisible(),false);await page.locator('#visualFadeIn').fill('1');await page.locator('#visualFadeIn').blur();await ready();
   await seek(.1);assert.ok((await look()).reduce((a,b)=>a+b)/plain.reduce((a,b)=>a+b)<.5,'the fade is there');
   await openTool(page,'audio');await page.locator('#chips91 button',{hasText:'Clip sound'}).click();assert.equal(await page.locator('#clipApplyAudio').isVisible(),false);await page.locator('#clipMute').check();await ready();await page.waitForTimeout(200);await click('#undo');await ready();assert.equal(await page.locator('#clipMute').isChecked(),false,'the mute was one step');
   step='filter';await openTool(page,'effects');assert.equal(await page.locator('#chips91').isVisible(),false);await page.locator('#looks124').click();assert.equal(await page.locator('[data-look]').first().isVisible(),true);await page.locator('#chips91 button',{hasText:'Presets'}).click();assert.equal(await page.locator('[data-preset]').first().isVisible(),true);
   step='reload';if(name==='Chromium'){await page.waitForTimeout(1500);await page.reload();await page.locator('#continueOpen90').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready();await openTool(page,'text');assert.equal(await page.locator('[data-text]:visible').count(),2);await page.locator('[data-text]',{hasText:'Second'}).click();await ready();assert.equal(await page.locator('[data-textstyle=neon]').getAttribute('aria-pressed'),'true');}
   assert.deepEqual(errors,[]);console.log('PASS',name,'text');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
