import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {spawnSync} from 'node:child_process';
import {webcrypto} from 'node:crypto';
import {MessageChannel} from 'node:worker_threads';
const web=new URL('../../web/',import.meta.url),source=await readFile(new URL('sw.js',web),'utf8');
const studio=JSON.parse(source.match(/^const STUDIO_SHA256 = (.*);$/m)[1]);
const assets=new Map(await Promise.all(Object.keys(studio).map(async name=>[name,await readFile(new URL(name,web))])));
const scope='https://editor.test/app/',scopeTag=':'+encodeURIComponent(scope);
const cacheName=source.match(/^const CACHE = "([^"]+)";$/m)[1]+scopeTag;
const mime=name=>name.endsWith('.html')||name===''?'text/html':name.endsWith('.css')?'text/css':name.endsWith('.webmanifest')?'application/manifest+json':/\.m?js$/.test(name)?'text/javascript':'application/octet-stream';
const key=request=>typeof request==='string'?request:request.url;
function harness(){
 const handlers={},stores=new Map(),calls=[],wrong=new Map();let online=true,installError=false;
 const reply=async request=>{
  if(!online)throw Error('offline');const url=new URL(key(request)),name=url.pathname.slice('/app/'.length);
  if(wrong.has(name))return wrong.get(name)();
  return new Response(assets.get(name)??'parent application fixture',{headers:{'Content-Type':mime(name)}});
 };
 const caches={async open(name){
  if(!stores.has(name))stores.set(name,new Map());const entries=stores.get(name);
  return {async addAll(requests){
   const staged=new Map();
   for(const req of requests){assert.equal(req.cache,'reload');if(installError)throw Error('install unavailable');const r=await reply(req);if(!r.ok)throw Error('install HTTP failure');staged.set(req.url,r);}
   for(const [k,v] of staged)entries.set(k,v);
  },async match(request){return entries.get(key(request))?.clone();},async put(request,response){entries.set(key(request),response.clone());}};
 },async keys(){return [...stores.keys()];},async delete(name){return stores.delete(name);}};
 let windows=null;const early={count:0};
 const self={registration:{scope},addEventListener:(name,fn)=>{const before=handlers[name];handlers[name]=before?e=>{before(e);fn(e);}:fn;},skipWaiting(){if(!windows)throw Error('must not activate early');early.count++;},clients:{claim(){throw Error('must not claim existing tabs');},matchAll:async()=>windows??[{id:'editor',url:scope+'video-studio.html'}]}};
 const ctx={self,caches,location:{origin:new URL(scope).origin},URL,Request,Response,crypto:webcrypto,Uint8Array,fetch:async(request,opts)=>{calls.push([key(request),opts]);return reply(request);}};
 runInNewContext(source,ctx);
 const lifecycle=name=>{let work;handlers[name]({waitUntil:p=>work=p});return work;};
 const request=(name,mode='same-origin',method='GET')=>{let response;handlers.fetch({request:{url:new URL(name,scope).href,mode,method},respondWith:p=>response=p});return response;};
 const status=async(url=scope+'video-studio.html',kind='VIDEO_OFFLINE_STATUS_69',origin=new URL(scope).origin)=>{let work,message;handlers.message({data:{kind},origin,source:{url},ports:[{postMessage:v=>message=v}],waitUntil:p=>work=p});await work;return message;};
 const update=async(id,url=scope+'video-studio.html',origin=new URL(scope).origin)=>{const works=[];let message;handlers.message({data:{kind:'VIDEO_UPDATE_144'},origin,source:{id,url},ports:[{postMessage:v=>message=v}],waitUntil:p=>works.push(p)});await Promise.all(works);return message?.ok;};
 return {early,update,windows:v=>windows=v,stores,calls,wrong,lifecycle,request,status,offline:()=>online=false,online:()=>online=true,failInstall:()=>installError=true};
}
test('W69 shell manifest contains exact bytes and content version is deterministic',()=>{
 const result=spawnSync(process.execPath,[new URL('./update-video-shell-w69.mjs',import.meta.url).pathname],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);assert.ok(result.stdout.includes(Object.keys(studio).length+' verified manifest entries'));
});
test('W69 installs complete verified editor, preserves active previous cache until activation, cleans only same scope',async()=>{
 const h=harness(),previous='sara-web-v197-older'+scopeTag,other='sara-web-v197-other:'+encodeURIComponent('https://editor.test/other/');
 h.stores.set(previous,new Map());h.stores.set(other,new Map());h.stores.set('unrelated',new Map());h.stores.set('sara-web-v196',new Map());
 await h.lifecycle('install');assert.ok(h.stores.has(previous));assert.ok((await h.status()).ready);
 await h.lifecycle('activate');assert.equal(h.stores.has(previous),false);assert.ok(h.stores.has(other));assert.ok(h.stores.has('unrelated'));assert.ok(h.stores.has('sara-web-v196'));
 assert.ok(h.stores.has(cacheName));assert.equal(await h.status('https://outside.test/'),undefined);
 // The message event's own origin must also be this worker's origin, even when the claimed source URL is in scope.
 assert.equal(await h.status(scope+'video-studio.html','VIDEO_OFFLINE_STATUS_69','https://outside.test'),undefined);assert.equal(await h.status(scope+'video-studio.html','VIDEO_OFFLINE_STATUS_69',''),undefined);
});
test('W69 partial or mismatched installation fails closed without deleting previous working release',async()=>{
 for(const bad of [()=>new Response('wrong bytes',{headers:{'Content-Type':'text/javascript'}}),()=>new Response(assets.get('video-studio.mjs'),{headers:{'Content-Type':'text/html'}}),()=>new Response('missing',{status:404})]){
  const h=harness(),old='sara-web-v197-prior'+scopeTag;h.stores.set(old,new Map());h.wrong.set('video-studio.mjs',bad);
  await assert.rejects(h.lifecycle('install'));assert.ok(h.stores.has(old));assert.equal(h.stores.has(cacheName),false);
 }
});
test('the install description of Video Studio is checked like its code: at install, when ready is asked, and later',async()=>{
 const name='video-studio.webmanifest',type={headers:{'Content-Type':'application/manifest+json'}};
 for(const bad of [()=>new Response('<html>fallback</html>',{headers:{'Content-Type':'text/html'}}),()=>new Response('{}',type)]){
  const h=harness();h.wrong.set(name,bad);await assert.rejects(h.lifecycle('install'),/Invalid Video Studio release asset/);assert.equal(h.stores.has(cacheName),false);
 }
 const h=harness();await h.lifecycle('install');h.wrong.set(name,()=>new Response('{}',type));assert.equal(await (await h.request(name)).text(),assets.get(name).toString(),'a later answer does not replace it');
 h.stores.get(cacheName).delete(scope+name);assert.equal((await h.status()).ready,false);assert.equal((await h.request(name)).type,'error');
 h.wrong.delete(name);assert.equal(await (await h.request(name)).text(),assets.get(name).toString());assert.ok((await h.status()).ready);h.offline();assert.equal((await h.request(name)).status,200);
});
test('W69 parent shell installation rejects host HTML fallback for JavaScript',async()=>{
 const h=harness();h.wrong.set('app.js',()=>new Response('<html>fallback</html>',{headers:{'Content-Type':'text/html'}}));
 await assert.rejects(h.lifecycle('install'),/Invalid application shell asset/);assert.equal(h.stores.has(cacheName),false);
});
test('W69 editor cache is release-pinned offline and online; missing modules repair only exact release bytes',async()=>{
 const h=harness();await h.lifecycle('install');h.wrong.set('video-editor-core.mjs',()=>new Response('next release',{headers:{'Content-Type':'text/javascript'}}));
 const first=await h.request('video-editor-core.mjs');assert.equal(await first.text(),assets.get('video-editor-core.mjs').toString());assert.equal(h.calls.length,0);
 h.offline();assert.equal((await h.request('video-studio.html?untrusted=1','navigate')).status,200);
 const entries=h.stores.get(cacheName);entries.delete(scope+'video-editor-core.mjs');assert.equal((await h.status()).ready,false);
 h.online();assert.equal((await h.request('video-editor-core.mjs')).type,'error');assert.equal(entries.has(scope+'video-editor-core.mjs'),false);
 h.wrong.delete('video-editor-core.mjs');assert.equal(await (await h.request('video-editor-core.mjs')).text(),assets.get('video-editor-core.mjs').toString());assert.ok((await h.status()).ready);
 entries.set(scope+'video-editor-core.mjs',new Response('corrupt',{headers:{'Content-Type':'text/javascript'}}));assert.equal((await h.status()).ready,false);
 assert.equal(await (await h.request('video-editor-core.mjs')).text(),assets.get('video-editor-core.mjs').toString());assert.ok((await h.status()).ready);
 entries.delete(scope+'video-draft.mjs');const before=h.calls.length;assert.equal((await h.status()).ready,false);assert.equal(h.calls.length,before,'ordinary check is local only');
 assert.equal((await h.status(scope+'video-studio.html','VIDEO_OFFLINE_PREPARE_69')).ready,true);assert.equal(h.calls.length,before+1);
 h.offline();entries.delete(scope+'video-studio.html');const page=await h.request('video-studio.html','navigate');assert.equal(page.status,503);assert.match(await page.text(),/Reconnect/);
});
test('W69 unlisted media, APIs, cross-origin and non-GET requests never enter shell cache',async()=>{
 const h=harness();await h.lifecycle('install');
 for(const [url,mode,method] of [['blob:https://editor.test/uuid'],['private.mp4'],['api/account'],['https://elsewhere.test/video-studio.mjs'],['video-studio.mjs?x=1'],['video-studio.mjs','same-origin','POST']])assert.equal(h.request(url,mode,method),undefined,url);
 const old=await (await h.request('app.js?v=265')).text();h.wrong.set('app.js',()=>new Response('<html>unexpected fallback</html>',{headers:{'Content-Type':'text/html'}}));await h.request('app.js?v=261');
 h.offline();assert.equal(await (await h.request('app.js?v=265')).text(),old);
});
test('W69 offline status is honest about uncontrolled pages, missing cache and waiting updates',()=>{
 const script=assets.get('video-studio.mjs').toString(),ctx={};
 runInNewContext(script.slice(script.indexOf('function offlineStatusText69('),script.indexOf('function initOffline69(')),ctx);
 const status=ctx.offlineStatusText69;
 assert.match(status({registered:false}),/not prepared/);
 assert.match(status({registered:true,report:{ready:true}}),/close and reopen/);
 assert.match(status({registered:true,controlled:true,report:{ready:true},waiting:true}),/No automatic reload/);
 assert.match(status({registered:true,report:{ready:false}}),/missing/);
 assert.match(status({registered:true,controlled:true,report:{ready:true},online:false}),/no network connection/);
});

test('W69 unresponsive service worker controls time out and malformed status reports are not trusted',async()=>{
 const script=assets.get('video-studio.mjs').toString(),ctx={MessageChannel,setTimeout,clearTimeout};
 runInNewContext(script.slice(script.indexOf('function offlineOperation69('),script.indexOf('function offlineStatusText69(')),ctx);
 await assert.rejects(ctx.offlineOperation69(new Promise(()=>{}),10),/time/);
 assert.equal(await ctx.offlineOperation69(Promise.resolve('ready'),100),'ready');
 const valid={kind:'VIDEO_OFFLINE_STATUS_69',version:'sara-web-v197-'+ 'a'.repeat(20),ready:true};
 const worker=data=>({postMessage(_message,[port]){port.postMessage(data);port.close();}});
 assert.equal((await ctx.offlineWorkerStatus69(worker(valid),1000)).ready,true);
 assert.equal(await ctx.offlineWorkerStatus69(worker({...valid,ready:'true'}),1000),null);
 assert.equal(await ctx.offlineWorkerStatus69({postMessage(){}},10),null);
});

test('W144 a new release starts at once only where no editor is open, and by request only when a single one is',async()=>{
 const url=scope+'video-studio.html',h=harness();h.windows([{id:'app',url:scope}]);await h.lifecycle('install');assert.equal(h.early.count,1,'the app alone does not hold it back');
 const k=harness();k.windows([{id:'a',url:url+'?studio=new'}]);await k.lifecycle('install');assert.equal(k.early.count,0,'an open editor does');
 assert.equal(await k.update('a',url,'https://outside.test'),undefined);assert.equal(await k.update('a','https://outside.test/'),undefined);assert.equal(k.early.count,0);
 assert.equal(await k.update('a'),true);assert.equal(k.early.count,1);
 k.windows([{id:'a',url},{id:'b',url}]);assert.equal(await k.update('a'),false,'a second editor may hold work');assert.equal(k.early.count,1);
});
