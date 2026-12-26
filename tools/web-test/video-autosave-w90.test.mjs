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
