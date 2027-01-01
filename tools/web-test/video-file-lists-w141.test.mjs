import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';
const here=new URL('./',import.meta.url),web=new URL('../../web/',import.meta.url),read=(name,base)=>readFileSync(new URL(name,base),'utf8');
// What the editor asks for without a tap: everything it imports at the top, the list of sounds,
// and the sound encoder that saving falls back to (W144).
function asked(){const all=new Set(),walk=name=>{if(all.has(name))return;all.add(name);for(const m of read(name,web).matchAll(/from\s*'\.\/([\w-]+\.mjs)'/g))walk(m[1]);};walk('video-studio.mjs');for(const n of ['video-sounds.mjs','video-voice.mjs','video-aac.mjs'])all.add(n);return [...all];}
test('W141 a browser test with a fixed list of files knows every file the editor loads by itself',()=>{
 const names=asked();assert.ok(names.length>8);let lists=0;
 for(const f of readdirSync(here).filter(n=>/^browser-video-studio-.*\.mjs$/.test(n))){const s=read(f,here);if(!/['/]video-overlay\.mjs'[,\]]/.test(s))continue;lists++;const gone=names.filter(n=>!s.includes(n));assert.deepEqual(gone,[],f+' does not list '+gone);}
 assert.ok(lists>=30,'lists found: '+lists);
});
