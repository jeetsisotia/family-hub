import test from 'node:test';
import assert from 'node:assert/strict';
import {MUSIC136,SOUNDS136,find136,make136,sound136,soundFile136} from '../../web/video-sounds.mjs';
const top=p=>p.reduce((m,v)=>Math.max(m,Math.abs(v)),0),power=(p,a,b)=>{let s=0;for(let i=a;i<b;i++)s+=(p[i]/32768)**2;return Math.sqrt(s/(b-a));};
test('W136 every sound is heard, never clipped, ends silent, has its length and is always the same',()=>{
 for(const s of SOUNDS136){const p=make136(s.id);assert.equal(p.length,Math.round(s.seconds*48000),s.id);assert.ok(top(p)>24000&&top(p)<=26300,s.id+' '+top(p));assert.ok(Math.abs(p.at(-1))<200,s.id+' end '+p.at(-1));assert.ok(power(p,0,p.length)>.03,s.id);assert.deepEqual(Buffer.from(make136(s.id).buffer).equals(Buffer.from(p.buffer)),true,s.id);}
});
test('W136 music lasts exactly as long as asked, plays all the time and fades away',()=>{
 for(const s of MUSIC136){const p=make136(s.id,20);assert.equal(p.length,960000);assert.ok(top(p)<=23000,s.id);for(let q=0;q<16;q++)assert.ok(power(p,q*48000,(q+1)*48000)>.012,s.id+' silent at '+q);assert.ok(power(p,955200,960000)<power(p,768000,816000)*.2,s.id+' does not fade');}
 assert.equal(make136('calm',.4).length,48000,'a second at least');assert.equal(make136('happy',2.5).length,120000);assert.throws(()=>make136('calm',NaN),/how long/);assert.throws(()=>make136('nothing'),/Unknown/);
});
test('W136 the place where the music repeats makes no click',()=>{
 for(const s of MUSIC136){const bar=240/{calm:76,happy:112,beat:82,dance:124,cinema:66,raga:104}[s.id],at=Math.round(4*bar*48000),p=make136(s.id,4*bar+6);const jump=(a,b)=>{let m=0;for(let i=a;i<b;i++)m=Math.max(m,Math.abs(p[i]-p[i-1]));return m;};assert.ok(Math.abs(p[at]-p[at-1])<=Math.max(900,jump(48000,at-48000)),s.id+' '+(p[at]-p[at-1]));}
});
test('W136 names are single and findable',()=>{
 const all=[...SOUNDS136,...MUSIC136];assert.equal(new Set(all.map(s=>s.id)).size,all.length);assert.equal(new Set(all.map(s=>s.name)).size,all.length);
 assert.deepEqual(find136('party').map(s=>s.id),['dance']);assert.equal(find136('music').length,MUSIC136.length);assert.deepEqual(find136('  '),[]);assert.deepEqual(find136('zebra'),[]);assert.equal(sound136('ding').name,'Ding');
 const f=soundFile136('count',1,(pcm,rate)=>new Blob([pcm]));assert.equal(f.name,'Sound 3 2 1 go.wav');assert.equal(f.type,'audio/wav');
});
