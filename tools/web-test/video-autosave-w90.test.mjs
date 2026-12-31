import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as a from '../../web/video-autosave.mjs';
import * as m from '../../web/video-editor-core.mjs';
const text=readFileSync(new URL('../../web/video-autosave.mjs',import.meta.url),'utf8'),html=readFileSync(new URL('../../web/video-studio.html',import.meta.url),'utf8');
const project=()=>m.addClip(m.newProject(),{id:'s',name:'home.mp4',type:'video/mp4',size:1000,duration:6,width:640,height:360},'c');
test('W90 saved edits never leave the device: the module has no way to send anything',()=>{
 assert.doesNotMatch(text,/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeerConnection|https?:|postMessage|caches)\b/);
 assert.deepEqual([...text.matchAll(/from '([^']+)'/g)].map(x=>x[1]),['./video-draft.mjs']);
 assert.match(html,/kept in this browser, on this device only/);
});
test('W90 a saved edit is read back before saving, and a changed copy is refused',async()=>{
 const p=await a.prepareAutosave90(project()),row={schema:'sarah-video-autosave90',id:'x',revision:1,time:5,text:p.text,checksum:p.checksum,clips:p.clips,kept:['s'],missing:[]};
 assert.deepEqual((await a.verifyAutosave90(row)).map(s=>s.id),['s']);
 await assert.rejects(a.verifyAutosave90({...row,text:row.text.replace('home','work')}),/damaged/);
 for(const bad of [null,{},{...row,schema:'other'},{...row,clips:0},{...row,kept:null},{...row,checksum:'x'}])assert.equal(a.readAutosave90(bad),null);
 await assert.rejects(a.prepareAutosave90(m.newProject()),/no clips/);
});
test('W90 media is kept only when there is room, with space left for the browser',()=>{
 const MB=1024*1024;
 assert.equal(a.roomFor90(100*MB,0,{quota:1000*MB,usage:0}),true);assert.equal(a.roomFor90(100*MB,0,{quota:150*MB,usage:0}),false);
 assert.equal(a.roomFor90(100*MB,0,null),true,'no figures: let the browser decide');assert.equal(a.roomFor90(1,a.AUTOSAVE90_LIMITS.mediaBytes,null),false);
});
test('W90 the off choice is remembered, and blocked storage does not break the editor',()=>{
 const map=new Map(),store=()=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}),blocked=()=>{throw Error('blocked');};
 assert.equal(a.autosaveChoice90(store),true);assert.equal(a.rememberAutosave90(false,store),true);assert.equal(a.autosaveChoice90(store),false);
 a.rememberAutosave90(true,store);assert.equal(a.autosaveChoice90(store),true);assert.equal(a.autosaveChoice90(blocked),true);assert.equal(a.rememberAutosave90(false,blocked),false);
});
test('W95 a copied project gets a name that is free',async()=>{
 const {copyName93:name}=await import('../../web/video-autosave.mjs');
 assert.equal(name('Trip'),'Trip copy');assert.equal(name('Trip',['Trip copy']),'Trip copy 2');assert.equal(name('Trip copy 2',['Trip copy','Trip copy 2']),'Trip copy 3');
 assert.equal(name(null),'Project copy');assert.ok(name('x'.repeat(60)).length<=60);
});

test('help texts agree that edits are saved automatically',()=>{
  const html=readFileSync(new URL('../../web/video-studio.html',import.meta.url),'utf8');
  assert.doesNotMatch(html,/projects are temporary on this page|Autosave is off on every new page|active edits are not saved/);
  assert.match(html,/id="limits">With automatic saving on, your last 10 projects stay in this browser/);
});

// Runtime refresh must leave the static retention notice intact. This covers
// the text the editor shows after importing or editing, not only the HTML.
test('W101 retention and export guidance stays truthful after capability refresh',async()=>{
 const {runInNewContext}=await import('node:vm');
 const script=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const footer=html.match(/<p id="limits">([\s\S]*?)<\/p>/)[1];
 assert.match(footer,/Leaving this page keeps saved edits and videos/);
 assert.match(footer,/Turning automatic saving off does not delete previous saves/);
 assert.match(footer,/Anyone sharing this browser profile can open them/);
 assert.match(footer,/Discard project removes the open project and its saved copy/);
 assert.match(footer,/Light changes, looks, colour layers and cross-dissolves can use exact rendering at up to 4K/);
 assert.match(footer,/Speed changes require exact rendering/);
 assert.doesNotMatch(script,/Clear or leave this page to remove local media|Ordinary speed edits remain preview-only/);
 const fixed={textContent:footer},note={textContent:'',hidden:true},ctx={
   $:id=>id==='limitsCapability101'?note:fixed,canColour:false,canTone:false,exportSupport:()=>null
 };
 runInNewContext(script.slice(script.indexOf('function syncLimits101(){'),script.indexOf('function sync(){')),ctx);
 ctx.syncLimits101();assert.match(note.textContent,/Live recording is unavailable/);assert.equal(note.hidden,false);assert.equal(fixed.textContent,footer);
 Object.assign(ctx,{canColour:true,canTone:true,exportSupport:()=>'video/mp4'});
 ctx.syncLimits101();assert.equal(note.textContent,'');assert.equal(note.hidden,true);assert.equal(fixed.textContent,footer);
 assert.match(script,/confirm\('Discard the temporary project and its saved copy on this device\?/);
});
test('W101 discarding reports a saved-copy deletion failure and never deletes on page leave',async()=>{
 const {runInNewContext}=await import('node:vm');
 const script=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const simulate=({fails=false,leaving=false,startsAnother=false}={})=>{
  const removed=[],states=[],notices=[],gallery={textContent:''},a={on:true,id:'open-edit',saving:Promise.resolve(),epoch:0,pending:{},timer:null};
  const ctx={autosave90:a,clearTimeout,forgetFailed90(){},flushAutosave90:()=>Promise.resolve(),autosaveState90:(...x)=>states.push(x),autosaveStore90:async()=>({remove:async id=>{removed.push(id);if(fails)throw Error('storage unavailable');}}),showGallery93:async()=>{},status:value=>notices.push(value),$:()=>gallery};
  runInNewContext(script.slice(script.indexOf('function releaseAutosave90('),script.indexOf('async function offerAutosave90(')),ctx);
  const task=ctx.releaseAutosave90(leaving);
  if(startsAnother)a.id='new-edit';
  return Promise.resolve(task).then(()=>({removed,states,notices,gallery}));
 };
 const left=await simulate({leaving:true});assert.deepEqual(left.removed,[]);assert.equal(left.gallery.textContent,'');
 const discarded=await simulate();assert.deepEqual(discarded.removed,['open-edit']);assert.equal(discarded.gallery.textContent,'');
 const failed=await simulate({fails:true});assert.deepEqual(failed.removed,['open-edit']);assert.equal(failed.states.at(-1)[0],'not deleted');assert.match(failed.gallery.textContent,/may still be saved/);assert.match(failed.notices[0],/could not be confirmed deleted/);
 const later=await simulate({fails:true,startsAnother:true});assert.equal(later.states.at(-1)[0],'on');assert.deepEqual(later.notices,[]);assert.match(later.gallery.textContent,/may still be saved/);
});
test('W104 storage sweep finds interrupted additions without touching saved or unreadable edits',()=>{
 const row={schema:'sarah-video-autosave90',id:'saved',revision:1,time:5,text:'valid',checksum:'0'.repeat(64),clips:1,kept:['kept'],missing:['missing']};
 const keys=[['saved','kept'],['saved','missing'],['saved','new'],['never-saved','first'],['unreadable','unknown']];
 assert.deepEqual(a.strayMediaKeys104([row,{id:'unreadable',text:'broken'}],keys),keys.slice(1,4));
 assert.deepEqual(a.strayMediaKeys104([row],[['saved','kept']]),[]);
});

// Model the subset of IndexedDB used by save(). Requests run in serial
// transactions, including those queued in a success callback. This tests
// the actual save implementation; the browser fixture below covers native IDB.
function saveStorage105(){
 const projects=new Map(),media=new Map(),coordination=new Map();
 let tail=Promise.resolve();
 const db={close(){},transaction(){
   let start,finish;const ready=tail;tail=new Promise(r=>finish=r);
   const queue=[];let aborted=false;
   const tx={error:null,abort(){aborted=true;},objectStore(name){
     const data=name==='projects'?projects:name==='coordination'?coordination:media,key=row=>name==='media'?JSON.stringify([row.project,row.source]):row.id;
     const request=work=>{const req={};queue.push(()=>{let result;try{result=work();}catch(error){tx.error=error;aborted=true;return;}req.onsuccess?.({target:{result}});});return req;};
     const rows=id=>[...media.values()].filter(r=>r.project===id);
     return {get:id=>request(()=>data.get(name==='media'?JSON.stringify(id):id)),getAll:()=>request(()=>[...data.values()]),getAllKeys:()=>request(()=>[...data.values()].map(r=>name==='media'?[r.project,r.source]:r.id)),put:row=>request(()=>data.set(key(row),row)),add:row=>request(()=>{if(data.has(key(row)))throw new DOMException('Key already exists','ConstraintError');data.set(key(row),row);}),delete:k=>request(()=>data.delete(name==='media'?JSON.stringify(k):k)),count:()=>request(()=>data.size),
       openKeyCursor:()=>{const req={};const keys=[...data.values()].map(r=>name==='media'?[r.project,r.source]:r.id);const next=()=>queue.push(()=>req.onsuccess?.({target:{result:keys.length?{primaryKey:keys.shift(),continue:next}:null}}));next();return req;},
       index:name=>name==='size'?{openKeyCursor:()=>{const req={};const sizes=[...media.values()].map(r=>r.size);const next=()=>queue.push(()=>req.onsuccess?.({target:{result:sizes.length?{key:sizes.shift(),continue:next}:null}}));next();return req;}}:({getAllKeys:id=>request(()=>rows(id).map(r=>[r.project,r.source])),getAll:id=>request(()=>rows(id)),
          openKeyCursor:id=>{const req={};const keys=rows(id).map(r=>[r.project,r.source]);const next=()=>queue.push(()=>req.onsuccess?.({target:{result:keys.length?{primaryKey:keys.shift(),continue:next}:null}}));next();return req;}})};
   }};
   start=()=>{for(let i=0;i<queue.length&&!aborted;i++)queue[i]();aborted?tx.onabort?.():tx.oncomplete?.();finish();};
   ready.then(()=>setImmediate(start));return tx;
 }};
 return {factory:{open(){const req={result:db};setImmediate(()=>req.onsuccess?.());return req;}},projects,media};
}
test('W105 stale and simultaneous media writers cannot overwrite a committed or in-flight source',async()=>{
 const originalRange=globalThis.IDBKeyRange;globalThis.IDBKeyRange={only:id=>id};
 try{
  const {factory}=saveStorage105();
  const prepared=(...ids)=>({text:'t',checksum:'a'.repeat(64),clips:1,sources:ids.map(id=>({id,size:3}))});
  const files=(...pairs)=>new Map(pairs.map(([id,bytes])=>[id,new File([bytes],id+'.mp4')]));
  const stable=await a.openAutosave90(factory,{estimate:()=>null});
  await stable.save('edit',0,prepared('old'),files(['old','old']));
  let reached,resume;const entered=new Promise(r=>reached=r),gate=new Promise(r=>resume=r);
  const stale=await a.openAutosave90(factory,{estimate:()=>{reached();return gate;}});
  const attempt=stale.save('edit',1,prepared('old','new'),files(['old','old'],['new','BAD']));
  await entered;
  const winner=await stable.save('edit',1,prepared('old','new'),files(['old','old'],['new','WIN']));
  assert.equal(winner.row.revision,2);
  const refused=assert.rejects(attempt,{name:'AutosaveConflict90'});resume(null);await refused;
  assert.equal((await stable.list())[0].revision,2);
  assert.equal(await (await stable.media('edit')).get('new').text(),'WIN');
  assert.equal(await (await stable.media('edit')).get('old').text(),'old');

  // Both saves start on the same revision and see no media. One writes
  // 'shared' then waits before committing; the conflicting key must fail.
  let started,release;const paused=new Promise(r=>started=r),hold=new Promise(r=>release=r);let estimates=0;
  const first=await a.openAutosave90(factory,{estimate:()=>++estimates===2?(started(),hold):null});
  let secondStarted,secondRelease;const secondPaused=new Promise(r=>secondStarted=r),secondHold=new Promise(r=>secondRelease=r);
  const second=await a.openAutosave90(factory,{estimate:()=>{secondStarted();return secondHold;}});
  const loser=second.save('same',0,prepared('shared'),files(['shared','BAD']));await secondPaused;
  const inFlight=first.save('same',0,prepared('shared','other'),files(['shared','WIN'],['other','two']));await paused;
  const rejected=assert.rejects(loser,{name:'AutosaveConflict90'});secondRelease(null);await rejected;
  release(null);assert.equal((await inFlight).row.revision,1);
  assert.equal(await (await stable.media('same')).get('shared').text(),'WIN');
  assert.equal(await (await stable.media('same')).get('other').text(),'two');
 }finally{if(originalRange===undefined)delete globalThis.IDBKeyRange;else globalThis.IDBKeyRange=originalRange;}
});

test('W106 unfinished files cannot become committed or be restored, even after sweep and replacement',async()=>{
 const originalRange=globalThis.IDBKeyRange;globalThis.IDBKeyRange={only:id=>id};
 try{
  const {factory}=saveStorage105(),stable=await a.openAutosave90(factory,{estimate:()=>null});
  const draft=(...ids)=>({text:'t',checksum:'a'.repeat(64),clips:1,sources:ids.map(id=>({id,size:3}))});
  const files=(...pairs)=>new Map(pairs.map(([id,data])=>[id,new File([data],id+'.mp4')]));
  const abandon=async(id,revision,p,f)=>{
    let active=true;const store=await a.openAutosave90(factory,{estimate:()=>{active=false;return null;}});
    await assert.rejects(store.save(id,revision,p,f,{active:()=>active}),{name:'AbortError'});
  };
  // The missing source is in the edit text, but not in its committed media.
  await stable.save('edit',0,draft('old','new'),files(['old','old']));
  await abandon('edit',1,draft('old','new'),files(['old','old'],['new','BAD']));
  assert.equal(await (await stable.media('edit')).get('new').text(),'BAD','raw staging fixture');
  const recovered=await stable.media('edit',{revision:1});
  assert.deepEqual([...recovered.keys()],['old'],'only committed media can restore');
  await assert.rejects(stable.media('edit',{revision:0}),{name:'AutosaveConflict90'});
  await assert.rejects(stable.save('edit',1,draft('old','new'),files(['old','old'],['new','WIN'])),{name:'AutosaveConflict90'});
  const saved=(await stable.list())[0];assert.equal(saved.revision,1);assert.deepEqual(saved.missing,['new']);
  assert.equal(await stable.sweep(Date.now()+a.AUTOSAVE90_LIMITS.strayMs+1),1);
  assert.equal((await stable.save('edit',1,draft('old','new'),files(['old','old'],['new','WIN']))).row.revision,2);
  assert.equal(await (await stable.media('edit',{revision:2})).get('new').text(),'WIN');
  await assert.rejects(stable.media('edit',{revision:1}),{name:'AutosaveConflict90'});

  // A long save's staging key is swept and later reused before its commit.
  // The other writer aborts, so the revision is unchanged. Check the lease,
  // not just key existence, rather than committing the replacement's bytes.
  let ready,resume;const entered=new Promise(r=>ready=r),gate=new Promise(r=>resume=r);let estimates=0;
  const slow=await a.openAutosave90(factory,{estimate:()=>++estimates===2?(ready(),gate):null});
  const pending=slow.save('same',0,draft('shared','other'),files(['shared','WIN'],['other','two']));await entered;
  assert.equal(await stable.sweep(Date.now()+a.AUTOSAVE90_LIMITS.strayMs+1),1);
  await abandon('same',0,draft('shared'),files(['shared','BAD']));
  const refused=assert.rejects(pending,{name:'AutosaveConflict90'});resume(null);await refused;
  assert.ok(!(await stable.list()).some(r=>r.id==='same'));
  assert.equal(await (await stable.media('same')).get('shared').text(),'BAD');
 }finally{if(originalRange===undefined)delete globalThis.IDBKeyRange;else globalThis.IDBKeyRange=originalRange;}
});

test('W107 delayed autosave recovery never cancels or relinks into a newer draft or changed project',async()=>{
 const {runInNewContext}=await import('node:vm'),script=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const section=script.slice(script.indexOf('async function continueAutosave90()'),script.indexOf('// Is the open edit'));
 const make=({wait='none',missing=false}={})=>{
  const row={id:'saved',revision:3,text:'t',time:123,missing:missing?['b']:[]},a={offer:row,saving:false},source=[{id:'a',name:'a.mp4'},{id:'b',name:'b.mp4'}];
  const ui={offer:{},info:{},open:{},remove:{},later:{}},events=[],elements=new Map(),original={clips:[]};let current=original;
  let ready,resume;const entered=new Promise(r=>ready=r),gate=new Promise(r=>resume=r);
  const file=new File(['abc'],'a.mp4'),files=new Map([['a',file],...(!missing?[['b',file]]:[])]);
  const owned={parsed:{sources:source},captured:original};const replacement={parsed:{sources:source},captured:original};
  a.module={verifyAutosave90:async()=>{if(wait==='storage'){ready();await gate;}return source;}};
  a.store={media:async()=>files};
  const ctx={autosave90:a,autosaveUI90:()=>ui,project:()=>current,generation:1,loading:false,draftJob:null,
   busy:()=>!!ctx.draftJob,activeDraft:j=>ctx.draftJob===j&&j.captured===current,
   File,errorText:e=>e.message,$:id=>{if(!elements.has(id))elements.set(id,{textContent:'draft status',scrollIntoView(){}});return elements.get(id);},
   openDraftFile:async()=>{events.push('open');ctx.draftJob=owned;return owned;},
   relinkDraftFile:async(_,id)=>{events.push('relink-'+id);if(wait==='relink'&&id==='a'){ready();await gate;return false;}return true;},
   cancelDraft:()=>{events.push('cancel');ctx.draftJob=null;},
   restoreDraft:()=>{events.push('restore');ctx.draftJob=null;current={clips:[{}]};},
   autosaveState90:()=>events.push('state'),showGallery93:()=>{},savedAt90:()=>'',clearTimeout};
  runInNewContext(section,ctx);return {ctx,a,ui,events,owned,replacement,entered,resume,change:()=>{current={clips:[{new:true}]};}};
 };
 // A separate manual draft starts while the saved edit is being read.
 const late=make({wait:'storage'}),read=late.ctx.continueAutosave90();await late.entered;
 late.ctx.draftJob=late.replacement;late.resume();await read;
 assert.equal(late.ctx.draftJob,late.replacement);assert.deepEqual(late.events,[]);assert.equal(late.ui.open.disabled,false);
 // The editor changes, but generation remains the same.
 const edited=make({wait:'storage'}),pending=edited.ctx.continueAutosave90();await edited.entered;
 edited.change();edited.resume();await pending;assert.deepEqual(edited.events,[]);
 // A canceled older relink must not retry on the new manual draft.
 const moved=make({wait:'relink'}),link=moved.ctx.continueAutosave90();await moved.entered;
 moved.ctx.draftJob=moved.replacement;moved.resume();await link;
 assert.equal(moved.ctx.draftJob,moved.replacement);assert.deepEqual(moved.events,['open','relink-a']);
 // A complete saved edit still restores; a partial one still offers relink.
 const good=make();await good.ctx.continueAutosave90();assert.deepEqual(good.events,['open','relink-a','relink-b','restore','state']);assert.equal(good.a.id,'saved');assert.equal(good.a.revision,3);
 const partial=make({missing:true});await partial.ctx.continueAutosave90();assert.equal(partial.ctx.draftJob,partial.owned);assert.deepEqual(partial.events,['open','relink-a']);
});

test('W110 explicit deletion invalidates paused writes and pre-deletion debounce stamps',async()=>{
 const originalRange=globalThis.IDBKeyRange;globalThis.IDBKeyRange={only:id=>id};
 try{
  const {factory,projects,media}=saveStorage105();
  const draft={text:'t',checksum:'a'.repeat(64),clips:1,sources:[{id:'s',size:3}]};
  const files=new Map([['s',new File(['abc'],'s.mp4')]]);
  let ready,resume;const entered=new Promise(r=>ready=r),gate=new Promise(r=>resume=r);
  const a=await aModule(factory,{estimate:()=>{ready();return gate;}}),b=await aModule(factory,{estimate:()=>null});
  const before=await a.generation(),pending=a.save('first',0,draft,files,{epoch:before});
  await entered;await b.clear();
  const cancelled=assert.rejects(pending,{name:'AutosaveDeleted90'});resume(null);await cancelled;
  assert.equal(projects.size,0);assert.equal(media.size,0);
  await assert.rejects(a.save('debounced',0,draft,files,{epoch:before}),{name:'AutosaveDeleted90'});
  await b.save('new-edit',0,draft,files);
  const savedStamp=await b.generation('new-edit');await a.remove('new-edit');
  await assert.rejects(b.save('new-edit',1,draft,files,{epoch:savedStamp}),{name:'AutosaveDeleted90'});
  await assert.rejects(b.save('new-edit',1,draft,files),{name:'AutosaveDeleted90'});
  assert.equal(projects.size,0);assert.equal(media.size,0);
  await b.save('intentional',0,draft,files,{epoch:await b.generation()});
  assert.equal(projects.size,1);assert.equal(media.size,1);
  const unrelated=await b.generation('intentional');
  await a.remove('some-other-project');
  assert.equal((await b.save('intentional',1,draft,files,{epoch:unrelated})).row.revision,2);
  const fresh=await b.generation();await a.remove('intentional');
  await b.save('new-project',0,draft,files,{epoch:fresh});
  assert.deepEqual((await b.list()).map(row=>row.id),['new-project']);
 }finally{if(originalRange===undefined)delete globalThis.IDBKeyRange;else globalThis.IDBKeyRange=originalRange;}
});
const aModule=(...args)=>a.openAutosave90(...args);
test('W110 aggregate cap counts staged bytes and prevents concurrent saves or copies exceeding it',async()=>{
 const originalRange=globalThis.IDBKeyRange;globalThis.IDBKeyRange={only:id=>id};
 try{
  const {factory,media}=saveStorage105(),limits={...a.AUTOSAVE90_LIMITS,mediaBytes:5};
  const draft={text:'t',checksum:'a'.repeat(64),clips:1,sources:[{id:'s',size:3}]};
  const files=new Map([['s',new File(['abc'],'s.mp4')]]);
  let ready,resume;const entered=new Promise(r=>ready=r),gate=new Promise(r=>resume=r);
  const slow=await a.openAutosave90(factory,{limits,estimate:()=>{ready();return gate;}}),fast=await a.openAutosave90(factory,{limits,estimate:()=>null});
  const pending=slow.save('one',0,draft,files);await entered;
  await fast.save('two',0,draft,files);resume(null);
  assert.deepEqual((await pending).row.missing,['s']);
  assert.equal([...media.values()].reduce((n,r)=>n+r.size,0),3);
  await assert.rejects(fast.copy('two','copy'),/not enough space/);
  await fast.clear();
  let reached,release;const second=new Promise(r=>reached=r),hold=new Promise(r=>release=r);let estimates=0;
  const staged=await a.openAutosave90(factory,{limits,estimate:()=>++estimates===2?(reached(),hold):null});
  const two={...draft,sources:[{id:'s',size:3},{id:'t',size:3}]};
  const staging=staged.save('staged',0,two,new Map([...files,['t',new File(['def'],'t.mp4')]]));await second;
  assert.deepEqual((await fast.save('other',0,draft,files)).row.missing,['s']);
  release(null);assert.deepEqual((await staging).row.missing,['t']);
  assert.equal([...media.values()].reduce((n,r)=>n+r.size,0),3);
 }finally{if(originalRange===undefined)delete globalThis.IDBKeyRange;else globalThis.IDBKeyRange=originalRange;}
});

test('W110 UI deletion never auto-copies or retries the same edit, but a new edit can save',async()=>{
 const {runInNewContext}=await import('node:vm'),script=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const initial={clips:[{}]},later={clips:[{}]};let current=initial,stamp=0,ids=0,unavailable=false;
 const a={on:true,id:null,revision:0,epoch:0,tries:0,store:null,module:{prepareAutosave90:async()=>({sources:[]})}};
 const calls=[],states=[],timers=new Map();let key=0;
 const store={generation:async()=>{if(unavailable)throw Error('temporarily unavailable');return {clear:stamp,id:null,project:0};},save:async(id,revision,prepared,files,options)=>{
   calls.push([id,revision,options.epoch.clear]);if(options.epoch.clear!==stamp)throw Object.assign(new Error('deleted'),{name:'AutosaveDeleted90'});
   return {row:{id,revision:1,time:0,missing:[],cover:true},refused:false};
 }};
 a.store=store;
 const ctx={autosave90:a,autosaveUI90:()=>({}),autosaveState90:(...x)=>states.push(x),autosaveStore90:async()=>store,project:()=>current,busy:()=>false,sources:new Map(),
   clearTimeout:id=>timers.delete(id),setTimeout:(fn,ms)=>{timers.set(++key,{fn,ms});return key;},uuid:()=>('id'+(++ids)),cover93:()=>null,showGallery93:async()=>{},savedAt90:()=> 'saved',navigator:{userAgent:'Firefox'},errorText:e=>e.message};
 runInNewContext(script.slice(script.indexOf('function forgetFailed90()'),script.indexOf('// Leaving the page keeps the saved edit.')),ctx);
 ctx.observeAutosave90();stamp=1;await ctx.flushAutosave90();
 assert.deepEqual(calls,[['id1',0,0]]);assert.equal(a.id,null);assert.equal(a.retry,null);assert.equal(a.deleted,initial);
 ctx.observeAutosave90();assert.equal(a.pending,null);assert.equal(timers.size,0);
 current=later;ctx.observeAutosave90();await ctx.flushAutosave90();
 assert.deepEqual(calls,[['id1',0,0],['id2',0,1]]);assert.equal(a.last,later);assert.equal(a.deleted,null);
 unavailable=true;current={clips:[{}]};const noStamp=current;ctx.observeAutosave90();await ctx.flushAutosave90();
 assert.equal(a.deleted,noStamp);assert.equal(a.retry,null);assert.match(states.at(-1)[1],/could not confirm/);
 unavailable=false;ctx.observeAutosave90();assert.equal(a.pending,null);assert.equal(timers.size,0);
 current={clips:[{}]};ctx.observeAutosave90();await ctx.flushAutosave90();
 assert.equal(calls.length,3);assert.equal(a.last,current);
});
