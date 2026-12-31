import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {arrange,calledText,dayText,factsText,lengthText,pushedOut,sizeText} from '../../web/video-home.mjs';
const T=new Date(2026,11,31,12).getTime(),row=(id,name,time,seconds,more={})=>({id,name,time,seconds,mediaBytes:5e6,missing:[],...more});
const rows=[row('a','Zoo',T-3e5,10),row('b','café 10',T,60),row('c','Café 9',T-1e5,300),row('d',null,T-2e5,undefined)];
const ids=x=>x.map(r=>r.id).join('');
test('order: latest, name with numbers, longest; the list itself is not changed',()=>{
  assert.equal(ids(arrange(rows)),'bcda');assert.equal(ids(arrange(rows,{sort:'name'})),'cbda');assert.equal(ids(arrange(rows,{sort:'longest'})),'cbad');assert.equal(ids(rows),'abcd');
});
test('search: any case, accents, several words, projects without a name',()=>{
  assert.equal(ids(arrange(rows,{find:'CAFE'})),'bc');assert.equal(ids(arrange(rows,{find:' 9  caf'})),'c');assert.equal(ids(arrange(rows,{find:'project of'})),'d');assert.equal(ids(arrange(rows,{find:'none'})),'');
});
test('words: days across midnight, lengths, sizes, files that were not kept',()=>{
  assert.equal(dayText(new Date(2026,11,30,23,59).getTime(),new Date(2026,11,31,0,1).getTime()),'yesterday');assert.equal(dayText(T,T),'today');
  assert.equal(dayText(new Date(2025,11,24).getTime(),T,'en-GB'),'24 December 2025');assert.equal(dayText(new Date(2026,11,24).getTime(),T,'en-GB'),'24 December');
  assert.deepEqual([lengthText(36.4),lengthText(59.7),lengthText(3725),lengthText(undefined),lengthText(-1)],['0:36','1:00','1:02:05','','']);
  assert.deepEqual([sizeText(0),sizeText(1),sizeText(5e6),sizeText(1.25e9)],['','1 MB','5 MB','1.3 GB']);
  assert.equal(factsText(row('x','X',T,36,{missing:['1']}),T),'0:36 · edited today · 5 MB · 1 file not kept');assert.match(calledText(rows[3]),/^Project of /);
});
test('the project that a new one would push out is the oldest, and only when all places are taken',()=>{
  assert.equal(pushedOut(rows,5),null);assert.equal(pushedOut(rows,4).id,'a');
});
test('page: no outside address, no inline script or style, every used id exists, nothing unfinished is offered',async()=>{
  const [html,js,css]=await Promise.all(['html','mjs','css'].map(x=>readFile(new URL('../../web/video-home.'+x,import.meta.url),'utf8')));
  assert.doesNotMatch(html+js+css,/https?:\/\/(?!www\.w3\.org\/2000\/svg)|innerHTML|eval\(/);assert.doesNotMatch(html,/ style=|<script(?![^>]*src=)| on\w+=/);assert.match(html,/connect-src 'none'/);
  for(const [,id] of js.matchAll(/\$\('(\w+)'\)/g))assert.ok(html.includes('id="'+id+'"'),id);
  assert.doesNotMatch(html,/Sign in|Templates|Media</);
});
