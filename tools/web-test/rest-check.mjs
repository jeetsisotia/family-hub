// Diagnostic only, not part of a release: which picture stands after playing and going back to 1 s?
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';
const pw=createRequire(import.meta.url)('playwright'),[,,dir,clip]=process.argv;
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);const b=await readFile(dir+'/web/'+n);r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404);r.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await pw.webkit.launch();
for(let n=0;n<4;n++){
 const page=await browser.newPage({viewport:{width:1280,height:860}});await page.goto('http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new');await page.waitForSelector('#stage91');
 await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
 const to=v=>page.evaluate(v=>{const e=document.querySelector('#seek');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},v);
 const read=()=>page.evaluate(()=>{const v=document.querySelector('#player'),c=document.querySelector('#preview'),t=document.createElement('canvas');t.width=64;t.height=36;const g=t.getContext('2d'),sum=x=>{g.drawImage(x,0,0,64,36);return g.getImageData(0,0,64,36).data.reduce((n,q)=>(n*31+q)>>>0,0).toString(36);};return [c.width,sum(c),'video',sum(v),v.currentTime.toFixed(3),v.paused?'':'playing'].join(' ');});
 await to('1');await page.waitForTimeout(700);const out=[await read()];
 for(let k=0;k<5;k++){await to('0');await page.waitForTimeout(500);await page.evaluate(()=>document.querySelector('#play').click());await page.waitForTimeout(1500);await page.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});await to('1');const at=[];for(const w of [600,900,1500]){await page.waitForTimeout(w);at.push(await read());}out.push(at[0]===at[2]?at[0]:at.join(' => '));}
 console.log('REST',dir.split('/').pop(),n,[...new Set(out)].join(' | '));await page.close();
}
await browser.close();server.close();
