import test from 'node:test';
import assert from 'node:assert/strict';
import {BACKUP_MARK,SAFARI_LIMIT,keepsWholeFile,backupFileName,makeBackup,readBackup,restoreBackup} from '../../web/video-backup.mjs';
import {prepareAutosave90} from '../../web/video-autosave.mjs';
import * as core from '../../web/video-editor-core.mjs';
const T=new Date(2027,0,1,9).getTime(),bytes=(n,k)=>new Uint8Array(n).map((_,i)=>(i*k)%251),media=new Map([['s1',new File([bytes(1500000,7)],'my film.mp4',{type:'video/mp4',lastModified:5})],['s2',new File([bytes(900,3)],'b.mp4',{type:'video/mp4',lastModified:6})]]);
const source=(id)=>({id,name:media.get(id).name,type:'video/mp4',size:media.get(id).size,duration:4,width:640,height:360});
const project=()=>{let p=core.newProject();for(const id of ['s1','s2'])p=core.addClip(p,source(id),'c'+id);return p;};
async function row(more={}){const made=await prepareAutosave90(project());return {schema:'sarah-video-autosave90',id:'p',revision:3,time:T,text:made.text,checksum:made.checksum,clips:2,seconds:8,kept:['s1','s2'],missing:[],mediaBytes:1500900,name:'Himachal',cover:null,...more};}
const fakeStore=(rows=[],{drop=null,fail=false}={})=>{const log=[];return {log,rows,list:async()=>rows,remove:async id=>{log.push('remove '+id);},describe:async(id,x)=>{log.push('name '+x.name);return true;},
  save:async(id,rev,prepared,files,{active})=>{if(fail)throw Error('disk');if(!active())throw new DOMException('x','AbortError');log.push('save '+rev);const kept=prepared.sources.map(s=>s.id).filter(s=>files.has(s)&&s!==drop);return {row:{id,revision:1,text:prepared.text,kept,missing:prepared.sources.map(s=>s.id).filter(s=>!kept.includes(s)),files}};}};};
const room={estimate:async()=>({quota:1e12,usage:0}),id:'new'};
const file=async(r)=>new File([(await makeBackup(r??await row(),media,{now:T})).blob],'x.sarahvideo');
test('round trip: the edit and every byte of every video come back, as a new project',async()=>{
  const seen=[],made=await makeBackup(await row(),media,{now:T,onProgress:p=>seen.push(p)});assert.equal(made.name,'Himachal 2027-01-01.sarahvideo');assert.equal(seen.at(-1),1);assert.ok(seen.every((p,i)=>!i||p>=seen[i-1]));
  const back=await readBackup(new File([made.blob],'renamed.bin'));assert.equal(back.name,'Himachal');assert.equal(back.missing,0);
  const store=fakeStore([{id:'p',name:'Himachal',mediaBytes:1}]),r=await restoreBackup(store,back,room);
  assert.equal(r.text,(await row()).text);assert.deepEqual(store.log,['save 0','name Himachal copy']);
  for(const [id,f] of media){const g=r.files.get(id);assert.deepEqual([g.name,g.type,g.lastModified,g.size],[f.name,f.type,f.lastModified,f.size]);assert.ok(Buffer.from(await g.arrayBuffer()).equals(Buffer.from(await f.arrayBuffer())));}
});
test('in Safari the videos come back as bytes of their own, up to a limit it names',async()=>{
  assert.equal(keepsWholeFile('Apple Computer, Inc.'),true);assert.equal(keepsWholeFile('Google Inc.'),false);assert.equal(keepsWholeFile(''),false);
  const back=await readBackup(await file()),big=media.get('s1'),r=await restoreBackup(fakeStore(),back,{...room,safari:true});
  assert.ok(Buffer.from(await r.files.get('s1').arrayBuffer()).equals(Buffer.from(await big.arrayBuffer())));assert.equal(r.files.get('s1').name,big.name);
  const s=fakeStore();await assert.rejects(restoreBackup(s,{...back,bytes:SAFARI_LIMIT+1},{...room,safari:true}),/up to 400 MB/);assert.deepEqual(s.log,[]);
});
test('a changed, cut or longer file is refused and nothing is stored',async()=>{
  const good=Buffer.from(await (await file()).arrayBuffer()),flip=at=>{const b=Buffer.from(good);b[at]^=1;return b;};
  for(const b of [good.subarray(0,good.length-1),Buffer.concat([good,Buffer.from('x')]),flip(40),flip(17),good.subarray(0,30)])await assert.rejects(readBackup(new File([b],'x')),/damaged/);
  for(const b of [Buffer.from('hello'),Buffer.alloc(0),flip(0),Buffer.from('PK'.repeat(40))])await assert.rejects(readBackup(new File([b],'x')),/not a Video Studio backup/);
  const store=fakeStore();await assert.rejects(restoreBackup(store,await readBackup(new File([flip(good.length-1000)],'x')),room),/damaged/);assert.deepEqual(store.log,[]);
});
test('a list that lies about sizes, names or files is refused',async()=>{
  const good=Buffer.from(await (await file()).arrayBuffer()),n=good.readUInt32BE(16),list=JSON.parse(good.subarray(20,20+n)),rest=good.subarray(20+n);
  const with_=change=>{const l=structuredClone(list);change(l);const j=Buffer.from(JSON.stringify(l)),s=Buffer.alloc(4);s.writeUInt32BE(j.length);return new File([BACKUP_MARK,s,j,rest],'x');};
  assert.equal((await readBackup(with_(()=>{}))).files.length,2);
  for(const change of [l=>{l.files[0].size+=100;l.files[1].size-=100;},l=>{l.files[1].source='s1';},l=>{l.files[0].size=-1;},l=>{l.files[0].size=1e300;},l=>{l.files.pop();},l=>{l.text+=' ';},l=>{l.files='no';},l=>{delete l.missing;}])await assert.rejects(readBackup(with_(change)),/damaged/);
  await assert.rejects(readBackup(with_(l=>{l.version=2;})),/newer Video Studio/);
  assert.equal((await readBackup(with_(l=>{l.cover='javascript:alert(1)';l.name='a\u0000b';}))).cover,null);
});
test('ten projects, no space, a store that keeps too little, a failure and a stop leave nothing behind',async()=>{
  const back=await readBackup(await file());
  let s=fakeStore(Array.from({length:10},(_,i)=>({id:'x'+i})));await assert.rejects(restoreBackup(s,back,room),/keeps 10 projects/);assert.deepEqual(s.log,[]);
  s=fakeStore();await assert.rejects(restoreBackup(s,back,{...room,estimate:async()=>({quota:1e6,usage:0})}),/not enough space/);assert.deepEqual(s.log,[]);
  s=fakeStore([],{drop:'s2'});await assert.rejects(restoreBackup(s,back,room),/Nothing was kept/);assert.deepEqual(s.log,['save 0','remove new']);
  s=fakeStore([],{fail:true});await assert.rejects(restoreBackup(s,back,room),/disk/);assert.deepEqual(s.log,['remove new']);
  s=fakeStore();const stop=new AbortController();await assert.rejects(restoreBackup(s,back,{...room,signal:stop.signal,onProgress:()=>stop.abort()}),{name:'AbortError'});assert.deepEqual(s.log,[]);
});
test('a video the browser had not kept is named as missing, a video that vanished stops the backup',async()=>{
  const r=await row({kept:['s1'],missing:['s2']}),back=await readBackup(await file(r));assert.equal(back.missing,1);const s=fakeStore();assert.deepEqual((await restoreBackup(s,back,room)).missing,['s2']);
  await assert.rejects(makeBackup(await row(),new Map([['s1',media.get('s1')]])),/No backup was made/);await assert.rejects(makeBackup(await row({kept:[],missing:['s1','s2']}),media),/would be empty/);await assert.rejects(makeBackup(await row({checksum:'0'.repeat(64)}),media),/damaged/);
});
test('file names are safe on every device',()=>{assert.equal(backupFileName('a/b:c*? "d" ',T),'a b c d 2027-01-01.sarahvideo');assert.equal(backupFileName('हिमाचल',T),'हिमाचल 2027-01-01.sarahvideo');assert.equal(backupFileName('???',T),'Video project 2027-01-01.sarahvideo');});
