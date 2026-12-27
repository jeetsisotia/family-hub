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
