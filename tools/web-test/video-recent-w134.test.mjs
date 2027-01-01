import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const s=readFileSync(new URL('../../web/video-workspace.mjs',import.meta.url),'utf8'),at=s.indexOf('export function lately134('),ctx={};
runInNewContext(s.slice(at,s.indexOf('// Adjust: the six sliders',at)).replaceAll('export ','')+';Object.assign(globalThis,{lately134,kept134});',ctx);
const plain=x=>JSON.parse(JSON.stringify(x));
test('W134 the tool used last comes first, once, and only four stay',()=>{
 let l=[];for(const k of ['a','b','a','c','d','e'])l=ctx.lately134(l,k);assert.deepEqual(plain(l),['e','d','c','a']);
});
test('W134 what is kept on the device is read safely: broken, foreign, double and vanished names are left out',()=>{
 const known=new Set(['a','b']);for(const bad of [null,'','{','{"a":1}','"a"','5'])assert.deepEqual(plain(ctx.kept134(bad,known)),[]);
 assert.deepEqual(plain(ctx.kept134('["b","gone","b",4,null,"a"]',known)),['b','a']);
});
