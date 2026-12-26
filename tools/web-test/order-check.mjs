import {createRequire} from 'node:module';import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';
const pw=createRequire(import.meta.url)('playwright'),root=process.argv[2]+'/web/';
import {writeFileSync} from 'node:fs';
const srv=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);const b=await readFile(root+n);r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});await new Promise(r=>srv.listen(0,r));
const b=await pw[process.env.E??'chromium'].launch(),p=await b.newPage();if(process.env.WR)await p.addInitScript(()=>{globalThis.WR97=true;});if(process.env.OLD)await p.addInitScript(()=>{delete window.VideoDecoder;});await p.goto('http://127.0.0.1:'+srv.address().port+'/video-studio.html');await p.setInputFiles('#files',process.argv[3]);
const ready=()=>p.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#export').disabled,null,{timeout:20000});await ready();
const set=async o=>{for(const [id,v] of Object.entries(o)){await p.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]);await ready();}};
for(const [n,o] of JSON.parse(process.argv[4])){await set(o);const t=Date.now();await p.evaluate(()=>document.querySelector('#export').click());await p.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:90000});
 const s=await p.evaluate(async()=>{const v=document.createElement('video');v.src=document.querySelector('#download').href;await new Promise(r=>v.onloadedmetadata=r);return v.videoWidth+'x'+v.videoHeight+' '+v.duration.toFixed(2)+' s';});console.log(process.argv[3],n,((Date.now()-t)/1000).toFixed(1)+' s for',s,JSON.stringify(await p.evaluate(()=>performance.getEntriesByName('pictures97').at(-1)?.detail??null)));}
console.log('TIMES',JSON.stringify(await p.evaluate(()=>Object.fromEntries(Object.entries(globalThis.P97??{}).map(([k,v])=>[k.trim(),Math.round(v)])))));
await b.close();srv.close();
