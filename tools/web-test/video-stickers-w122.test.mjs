// W122: the sticker list, search and memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {STICKERS122,ALL122,sticker122,findStickers122,remember122,stickerFile122} from '../../web/video-stickers.mjs';
test('W122 every sticker has its own id and file name, a drawing inside the field and a known colour',()=>{
 assert.equal(new Set(ALL122.map(s=>s.id)).size,ALL122.length);assert.equal(new Set(ALL122.map(stickerFile122)).size,ALL122.length,'a sticker is recognised by its name');
 assert.deepEqual(STICKERS122.map(g=>g.name),['Shapes','Arrows','Travel','Celebrate','Emoji']);
 for(const s of ALL122){assert.ok(s.art.length,s.id);if(s.emoji){assert.match(s.art[0],/\p{Extended_Pictographic}/u);continue;}
  for(const [fill,path,rule] of s.art){assert.match(fill,/^#[0-9a-f]{6}$/);assert.match(path,/^M[\d\s.,MLHVCAZmlhvcaz-]+z$/,s.id);assert.ok(!rule||rule==='evenodd');}}
});
test('W122 search finds words of the name and of what it is used for, from their beginning',()=>{
 const ids=t=>findStickers122(t).map(s=>s.id);
 assert.deepEqual(ids('  '),[]);assert.ok(ids('birthday').length>=3);assert.deepEqual(ids('HEART'),['heart','emoji-1f60d','emoji-1f970']);assert.deepEqual(ids('arrow left'),['arrow-left']);assert.deepEqual(ids('himachal'),['mountain']);assert.deepEqual(ids('art'),[]);assert.deepEqual(ids('.*'),[]);
});
test('W122 recent stickers: newest first, each once, known ones only, never more than asked',()=>{
 assert.deepEqual(remember122(['star','heart','gone'],'heart'),['heart','star']);assert.deepEqual(remember122('broken','sun'),['sun']);assert.equal(remember122(ALL122.map(s=>s.id),'sun').length,12);assert.equal(sticker122('gone'),null);
});
