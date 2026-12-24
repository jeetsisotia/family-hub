// Opens the capability page in real Mobile Safari (iPhone Simulator). Synthetic frames only, localhost only.
import {createServer} from 'node:http';import {readFileSync,writeFileSync} from 'node:fs';import {execFileSync as x} from 'node:child_process';
const sim=(...a)=>x('xcrun',['simctl',...a],{encoding:'utf8'});
const d=JSON.parse(sim('list','devices','available','--json')).devices;
const phones=Object.entries(d).filter(([k])=>k.includes('iOS')).flatMap(([k,v])=>v.filter(p=>/^iPhone/.test(p.name)).map(p=>({os:k.split('.').pop(),...p})));
console.log('IPHONES',[...new Set(phones.map(p=>p.os))].join(', '));
const num=o=>o.replace('iOS-','').split('-').map(Number);phones.sort((a,b)=>num(b.os)[0]-num(a.os)[0]||num(b.os)[1]-num(a.os)[1]);
const p=phones[0];if(!p)throw Error('No iPhone simulator');console.log('USING',p.name,p.os);
let done;const got=new Promise(s=>done=s);
const srv=createServer((q,s)=>{if(q.method==='POST'){let b='';q.on('data',c=>b+=c);q.on('end',()=>{s.end();done(b);});}else{s.setHeader('Content-Type','text/html');s.end(readFileSync(new URL('page.html',import.meta.url)));}});
await new Promise(s=>srv.listen(8123,'127.0.0.1',s));
sim('boot',p.udid);x('xcrun',['simctl','bootstatus',p.udid,'-b'],{stdio:'inherit',timeout:480000});
let r=null;for(let i=0;i<4&&!r;i++){try{sim('openurl',p.udid,'http://localhost:8123/');}catch(e){console.log('openurl retry',String(e).slice(0,200));}r=await Promise.race([got,new Promise(s=>setTimeout(()=>s(null),45000))]);}
try{sim('io',p.udid,'screenshot','ios-probe.png');}catch{}
srv.close();console.log('RESULT',r);if(!r)process.exit(1);writeFileSync('ios-probe.json',r);process.exit(0);
