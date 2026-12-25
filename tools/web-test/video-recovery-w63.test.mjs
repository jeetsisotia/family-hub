import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import * as r from '../../web/video-project-recovery.mjs';
const source={id:'src',name:'local.mp4',type:'video/mp4',size:42,duration:10,width:640,height:360};
const base=()=>m.addClip(m.newProject(),source,'c');
const edit=(p,title)=>m.editClip(p,'c',{title});
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
const state=(raw,expected,action,payload)=>r.changeRecoveryState63(raw,expected,action,payload).state;
test('W63 snapshot uses strict existing draft versions, bounded metadata and local integrity checksum',async()=>{
 const p=m.assignMediaBin61(edit(base(),'Personal title'),'src','Camera'),payload=await r.prepareRecovery63(p,{time:100});
 assert.equal(payload.clips,1);assert.equal(payload.sources,1);assert.equal(payload.bytes,Buffer.byteLength(payload.text));assert.match(payload.checksum,/^[a-f0-9]{64}$/);
 assert.equal(JSON.parse(payload.text).version,50);assert.deepEqual(d.parseVideoDraft(await r.verifyRecovery63({...payload,id:1})).project,p);
 assert.doesNotMatch(payload.text,/blob:|fingerprint|FileHandle/);
 await assert.rejects(r.prepareRecovery63(m.newProject()));await assert.rejects(r.prepareRecovery63({...p,url:'blob:private'}));
 const modified={...payload,id:1,text:payload.text.replace('Personal','Modified')};
 await assert.rejects(r.verifyRecovery63(modified),/checksum/);
 await assert.rejects(r.verifyRecovery63({...payload,id:1,clips:2}),/invalid/);
});
test('W63 retention, duplicate no-op, compare-and-swap, tombstone and empty journal',async()=>{
 let journal;const p=base();
 for(let i=0;i<8;i++)journal=state(journal,i,'append',await r.prepareRecovery63(edit(p,'v'+i),{time:i}));
 assert.equal(journal.revision,8);assert.deepEqual(journal.versions.map(v=>v.id),[3,4,5,6,7,8]);
 const same=await r.prepareRecovery63(edit(p,'v7'),{time:99});assert.equal(r.changeRecoveryState63(journal,8,'append',same).changed,false);
 assert.throws(()=>state(journal,7,'append',same),r.RecoveryConflict63);
 assert.throws(()=>state(journal,7,'clear'),r.RecoveryConflict63);
 const cleared=state(journal,8,'clear');assert.equal(cleared.revision,9);assert.deepEqual(cleared.versions,[]);
 assert.throws(()=>state(cleared,0,'append',same),r.RecoveryConflict63);
 assert.equal(state(cleared,9,'append',same).revision,10);
 assert.deepEqual(r.readRecoveryState63(undefined).versions,[]);
});
test('W63 payload byte budget evicts oldest snapshots; corrupt snapshot does not hide older valid versions',async()=>{
 let journal;for(let i=0;i<6;i++){const text=String(i).repeat(850000);journal=state(journal,i,'append',{text,checksum:'a'.repeat(64),bytes:Buffer.byteLength(text),time:i,clips:1,sources:1});}
 assert.ok(journal.versions.reduce((n,v)=>n+v.bytes,0)<=r.RECOVERY63_LIMITS.bytes);assert.deepEqual(journal.versions.map(v=>v.id),[3,4,5,6]);
 const a=await r.prepareRecovery63(base()),b=await r.prepareRecovery63(edit(base(),'second'));
 let good=state(undefined,0,'append',a);good=state(good,1,'append',b);
 const corrupt=structuredClone(good);corrupt.versions[1].text+='!';
 assert.equal(r.readRecoveryState63(corrupt).versions.length,2);
 assert.equal(await r.verifyRecovery63(corrupt.versions[0]),a.text);await assert.rejects(r.verifyRecovery63(corrupt.versions[1]));
 assert.throws(()=>r.readRecoveryState63({...good,revision:0}));assert.throws(()=>r.readRecoveryState63({...good,extra:'private'}));
 assert.throws(()=>r.readRecoveryState63({...good,versions:[good.versions[1],good.versions[0]]}));
});
// Minimal injected IndexedDB-style transaction scheduler. Exercises the
// adapter's request/complete/abort ordering, not a real browser implementation.
function fakeFactory(initial){
 let raw=initial,tail=Promise.resolve(),failPut=false;
 const db={objectStoreNames:{contains:()=>true},close(){},transaction(_name,mode){
   let release,started=false,aborted=false,staged,put=false,request;
   const prior=tail;tail=new Promise(resolve=>{release=resolve;});
   const tx={objectStore(){return {get(){request={};return request;},put(value){assert.equal(mode,'readwrite');if(failPut){failPut=false;throw Error('Quota');}staged=structuredClone(value);put=true;}};},abort(){if(aborted)return;aborted=true;queueMicrotask(()=>{tx.onabort?.();release();});}};
   prior.then(()=>{if(aborted)return;started=true;request.result=structuredClone(raw);request.onsuccess?.();queueMicrotask(()=>{if(aborted)return;if(put)raw=staged;tx.oncomplete?.();release();});});
   return tx;
 }};
 return {open(){const request={result:db};queueMicrotask(()=>request.onsuccess?.());return request;},fail(){failPut=true;}};
}
test('W63 storage adapter atomically checks two readers, rejects stale delete and leaves prior data on quota failure',async()=>{
 const factory=fakeFactory(),a=await r.openRecoveryStorage63(factory),b=await r.openRecoveryStorage63(factory);
 const first=await r.prepareRecovery63(base()),second=await r.prepareRecovery63(edit(base(),'next'));
 assert.equal((await a.read()).revision,0);assert.equal((await b.read()).revision,0);
 const outcomes=await Promise.allSettled([a.append(0,first),b.append(0,second)]);
 assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);assert.equal(outcomes.filter(o=>o.status==='rejected'&&o.reason.name==='RecoveryConflict63').length,1);
 const before=await a.read();assert.equal(before.revision,1);await assert.rejects(b.clear(0),r.RecoveryConflict63);
 factory.fail();await assert.rejects(a.append(1,await r.prepareRecovery63(edit(base(),'quota'))),/Quota/);
 assert.deepEqual(await a.read(),before);
 const cleared=await b.clear(1);assert.equal(cleared.revision,2);assert.equal(cleared.versions.length,0);
 await assert.rejects(a.append(0,first),r.RecoveryConflict63);
 await assert.rejects(a.append(2,{...first,text:'forged'}));assert.equal((await a.read()).revision,2);
 a.close();b.close();
});
test('W67 corrupted recovery can be deleted explicitly, never a valid journal created by another tab',async()=>{
 const corrupt={schema:'sarah-video-recovery63',revision:17,versions:[{secret:'unreadable private data'}]};
 const factory=fakeFactory(corrupt),a=await r.openRecoveryStorage63(factory),b=await r.openRecoveryStorage63(factory);
 await assert.rejects(a.read(),{name:'RecoveryInvalid67'});
 const reset=await a.purgeInvalid();assert.equal(reset.versions.length,0);assert.ok(reset.revision>2**47);
 await assert.rejects(b.purgeInvalid(),r.RecoveryConflict63);assert.deepEqual(await b.read(),reset);
 const payload=await r.prepareRecovery63(base());await assert.rejects(b.append(17,payload),r.RecoveryConflict63);
 const saved=await a.append(reset.revision,payload);assert.equal(saved.versions.length,1);
 await assert.rejects(b.purgeInvalid(),r.RecoveryConflict63);assert.deepEqual(await a.read(),saved);
 a.close();b.close();
});
function controller(initial){
 const ids=['recoveryPanel63','recoveryRefresh63','recoveryEnable63','recoveryPause63','recoverySave63','recoveryList63','recoveryRestore63','recoveryClear63','recoveryStatus63'];
 const element=()=>({events:{},value:'',children:[],selectedIndex:-1,addEventListener(name,fn){this.events[name]=fn;},replaceChildren(...nodes){this.children=nodes;}});
 const elems=Object.fromEntries(ids.map(id=>[id,element()]));
 let journal=initial,reads=0,writes=0,timerId=0,prepareGate=null;const timers=new Map(),opened=[];
 const store={async read(){reads++;return r.readRecoveryState63(journal);},async append(expected,payload){writes++;journal=state(journal,expected,'append',payload);return journal;},async clear(expected){journal=state(journal,expected,'clear');return journal;},async purgeInvalid(){journal=r.purgeInvalidRecovery67(journal).state;return journal;},close(){}};
 const fakeModule={...r,openRecoveryStorage63:async()=>store,prepareRecovery63:async p=>{if(prepareGate)await prepareGate;return r.prepareRecovery63(p);}};
 const ctx={File,$:id=>elems[id],owner:base(),project:()=>ctx.owner,generation:0,loading:false,busy:()=>false,draftUI:()=>({}),document:{hidden:false,createElement:element},window:{addEventListener(){}},confirm:()=>true,errorText:e=>e.message,
  setTimeout(fn){const n=++timerId;timers.set(n,fn);return n;},clearTimeout:id=>timers.delete(id),openDraftFile:async f=>opened.push(await f.text())};
 runInNewContext(script.slice(script.indexOf('const recovery63='),script.indexOf('\ninitInspector();'))+';this.r=recovery63;',ctx);
 ctx.r.module=fakeModule;ctx.initRecovery63();
 return {ctx,elems,opened,store,timers,get reads(){return reads;},get writes(){return writes;},setGate(v){prepareGate=v;},state(){return journal;}};
}
test('W63 consent is per page; coalesces edits, preserves latest committed version on clear, restores via the existing confirmation path',async()=>{
 const h=controller(),{ctx,elems}=h;ctx.observeRecovery63();assert.equal(h.reads,0);assert.equal(h.writes,0);assert.equal(elems.recoveryEnable63.disabled,true);
 await ctx.refreshRecovery63();assert.equal(h.reads,1);elems.recoveryEnable63.events.click();assert.equal(ctx.r.enabled,true);
 ctx.owner=edit(ctx.owner,'one');ctx.observeRecovery63();ctx.owner=edit(ctx.owner,'two');ctx.observeRecovery63();assert.equal(h.timers.size,1);
 await ctx.flushRecovery63();assert.equal(h.writes,1);assert.equal(d.parseVideoDraft(h.state().versions[0].text).project.clips[0].title,'two');
 ctx.owner=edit(ctx.owner,'three');ctx.observeRecovery63();await ctx.flushRecovery63();assert.equal(h.state().versions.length,2);
 ctx.suspendRecovery63(false);assert.equal(ctx.r.enabled,false);assert.equal(h.state().versions.length,2);
 elems.recoveryList63.value='1';await ctx.recoverVersion63();assert.equal(h.opened.length,1);assert.equal(d.parseVideoDraft(h.opened[0]).project.clips[0].title,'two');
 assert.equal(ctx.owner.clips[0].title,'three');assert.equal(ctx.r.enabled,false);
 await ctx.clearRecovery63();assert.equal(h.state().versions.length,0);assert.equal(ctx.owner.clips[0].title,'three');
});
test('W63 in-flight save queues newest state, conflict pauses without overwrite, paused pending save is discarded',async()=>{
 const h=controller(),{ctx,elems}=h;await ctx.refreshRecovery63();elems.recoveryEnable63.events.click();
 let release;h.setGate(new Promise(resolve=>{release=resolve;}));const initial=ctx.owner,work=ctx.flushRecovery63();
 ctx.owner=edit(initial,'later');ctx.observeRecovery63();ctx.owner=initial;ctx.observeRecovery63();assert.equal(ctx.r.pending,null);
 release();await work;assert.equal(h.writes,1);assert.equal(ctx.r.pending,null);
 h.setGate(null);const external=await r.prepareRecovery63(edit(initial,'other tab'));await h.store.append(1,external);
 ctx.owner=edit(initial,'conflict');ctx.observeRecovery63();await ctx.flushRecovery63();assert.equal(ctx.r.enabled,false);assert.equal(ctx.r.record,null);assert.match(ctx.r.message,/another tab/);
 assert.equal(d.parseVideoDraft(h.state().versions.at(-1).text).project.clips[0].title,'other tab');
 await ctx.refreshRecovery63();elems.recoveryEnable63.events.click();ctx.suspendRecovery63(false);await ctx.flushRecovery63();assert.equal(h.state().revision,2);
});
test('W63 pause during checksum cancels queued write and cached page resume requires a new lease',async()=>{
 const h=controller(),{ctx,elems}=h;
 await ctx.refreshRecovery63();elems.recoveryEnable63.events.click();
 let release;h.setGate(new Promise(resolve=>{release=resolve;}));
 const work=ctx.flushRecovery63();assert.equal(elems.recoveryPause63.disabled,false);
 elems.recoveryPause63.events.click();release();await work;
 assert.equal(h.writes,0);assert.equal(ctx.r.enabled,false);
 h.setGate(null);elems.recoveryEnable63.events.click();await ctx.flushRecovery63();assert.equal(h.writes,1);
 ctx.suspendRecovery63(true);ctx.resumeRecovery63();
 assert.equal(ctx.r.record,null);assert.equal(elems.recoveryEnable63.disabled,true);
 elems.recoveryEnable63.events.click();assert.equal(ctx.r.enabled,false);
 await ctx.refreshRecovery63();assert.equal(ctx.r.record.revision,1);assert.equal(elems.recoveryEnable63.disabled,false);
});
test('W63 storage verifies and persists the same immutable payload across asynchronous hashing',async()=>{
 const factory=fakeFactory(),store=await r.openRecoveryStorage63(factory);
 const payload=await r.prepareRecovery63(base()),original=payload.text;
 const write=store.append(0,payload);payload.text=payload.text.replace('local.mp4','other.mp4');
 const saved=await write;assert.equal(saved.versions[0].text,original);
 assert.equal(await r.verifyRecovery63(saved.versions[0]),original);store.close();
});

test('W67 unreadable journal offers opt-in deletion without touching the current project',async()=>{
 const h=controller({schema:'bad',versions:[{private:'data'}]}),{ctx,elems}=h,owner=ctx.owner;
 await ctx.refreshRecovery63();assert.equal(ctx.r.invalid,true);assert.equal(elems.recoveryClear63.disabled,false);assert.match(elems.recoveryClear63.textContent,/unreadable/);assert.equal(elems.recoveryEnable63.disabled,true);
 ctx.confirm=()=>false;await ctx.clearRecovery63();assert.equal(ctx.r.invalid,true);assert.equal(h.state().schema,'bad');
 ctx.confirm=()=>true;await ctx.clearRecovery63();assert.equal(ctx.r.invalid,false);assert.equal(ctx.r.enabled,false);assert.equal(h.state().versions.length,0);assert.equal(ctx.owner,owner);
});
