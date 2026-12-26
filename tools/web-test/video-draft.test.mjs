import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as core from '../../web/video-editor-core.mjs';
import {VIDEO_DRAFT_SCHEMA,VIDEO_DRAFT_VERSION,VIDEO_DRAFT_VERIFIED_VERSION,VIDEO_DRAFT_LIMITS,
  serializeVideoDraft,parseVideoDraft,serializeVerifiedVideoDraft,parsePortableVideoDraft,
  checkVideoDraftRelinkCandidate} from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM,fingerprintVideoDraftSource} from '../../web/video-draft-fingerprint.mjs';

const source=(id='s1',patch={})=>({id,name:'holiday.mp4',type:'video/mp4',size:5,duration:12,width:1920,height:1080,...patch});
const one=()=>core.addClip(core.newProject(),source(),'c1');
const manifest=p=>JSON.parse(serializeVideoDraft(p??one()));
const rejectDocument=value=>assert.throws(()=>parseVideoDraft(JSON.stringify(value)));
const decoded=src=>({duration:src.duration,width:src.width,height:src.height});

test('versioned metadata-only roundtrip preserves mixed source cuts, split source, grade, audio, title, speed and aspect',()=>{
  let p=core.addClip(core.newProject(),source('s1',{name:'लंबा \'<img>\' {"x":[]}.mp4'}),'c1');
  p=core.editClip(p,'c1',{start:.25,end:10.75,speed:.75,volume:.3,grade:{brightness:23,contrast:-40,saturation:8,exposure:-22,shadows:13,tint:6},title:'Trip 🌴 \\"day 1"'});
  p=core.splitClip(p,'c1',5,'c2');
  p=core.addClip(p,source('s2',{name:'iPhone.MOV',type:'video/quicktime',width:1080,height:1920,duration:20}),'c3');
  p=core.editClip(p,'c3',{start:1.234,end:16.5555,speed:2,volume:0,grade:{warmth:33},title:'Portrait'});
  p=core.moveClip(p,'c3',-1);p=core.setProjectAspect(p,'9:16');
  const before=structuredClone(p),text=serializeVideoDraft(p),doc=JSON.parse(text),restored=parseVideoDraft(text);
  assert.deepEqual(p,before);assert.equal(doc.schema,VIDEO_DRAFT_SCHEMA);assert.equal(doc.version,VIDEO_DRAFT_VERSION);
  assert.deepEqual(Object.keys(doc),['schema','version','sources','clips','aspect']);
  assert.deepEqual(doc.sources.map(s=>s.id),['s1','s2']);assert.deepEqual(doc.clips.map(c=>c.sourceId),['s1','s2','s1']);
  assert.ok(doc.clips.every(c=>!Object.hasOwn(c,'source')));assert.deepEqual(restored.project,p);
  assert.deepEqual(restored.sources,doc.sources);assert.equal(serializeVideoDraft(restored.project),text);
  assert.deepEqual(core.buildTimeline(restored.project),core.buildTimeline(p));
  assert.throws(()=>core.exportPlan(restored.project),/Multi-clip export is not ready/);
  restored.sources[0].name='Changed source list';restored.project.clips[0].grade.brightness=99;
  restored.project.clips[0].source.name='Changed separate clip';
  assert.deepEqual(p,before);assert.equal(restored.project.clips[2].source.name,p.clips[2].source.name);
});

test('serialization is deterministic over property order, preserves signed zero and never strips explicit export-gating state',()=>{
  const p=one(),reverse=o=>Object.fromEntries(Object.entries(o).reverse());
  const reordered={clips:[reverse({...p.clips[0],source:reverse(p.clips[0].source),grade:reverse(p.clips[0].grade)})]};
  assert.equal(serializeVideoDraft(reordered),serializeVideoDraft(p));
  assert.deepEqual(parseVideoDraft(serializeVideoDraft(core.newProject())),{project:core.newProject(),sources:[]});
  assert.ok(core.originalCopyPlan(parseVideoDraft(serializeVideoDraft(p)).project));
  const explicit={...p,aspect:'source',clips:[{...p.clips[0],speed:1,start:-0,volume:-0,grade:{...p.clips[0].grade,brightness:-0}}]};
  const result=parseVideoDraft(serializeVideoDraft(explicit)).project;
  assert.deepEqual(result,explicit);assert.equal(core.originalCopyPlan(result),null);
  const speedOnly={clips:[{...p.clips[0],speed:1}]};
  const speedRestored=parseVideoDraft(serializeVideoDraft(speedOnly)).project;
  assert.deepEqual(speedRestored,speedOnly);assert.equal(core.originalCopyPlan(speedRestored),null);
  assert.throws(()=>core.exportPlan(speedRestored),/Speed-adjusted export is held/);
  const manual=core.editClip(p,'c1',{grade:{exposure:12}});
  // An older saved project with light sliders opens and can be saved.
  const lightPlan=core.exportPlan(parseVideoDraft(serializeVideoDraft(manual)).project);assert.equal(lightPlan.light95,true);assert.equal(lightPlan.clip.grade.exposure,12);
});

test('document bounds are checked separately from media sizes and durations',()=>{
  const long=core.addClip(core.newProject(),source('s1',{size:Number.MAX_SAFE_INTEGER,duration:36000}),'c1');
  assert.deepEqual(parseVideoDraft(serializeVideoDraft(long)).project,long);
  assert.throws(()=>parseVideoDraft('x'.repeat(VIDEO_DRAFT_LIMITS.bytes+1)),/document size/);
  assert.throws(()=>parseVideoDraft('é'.repeat(VIDEO_DRAFT_LIMITS.bytes/2+1)),/document size/);
  const c=one().clips[0];
  const max={clips:Array.from({length:VIDEO_DRAFT_LIMITS.clips},(_,i)=>({...c,id:'c'+i}))};
  assert.equal(parseVideoDraft(serializeVideoDraft(max)).project.clips.length,VIDEO_DRAFT_LIMITS.clips);
  const excess={clips:[...max.clips,{...c,id:'overflow'}]};
  assert.throws(()=>serializeVideoDraft(excess),/clip list/);
  const excessDoc=manifest(max);excessDoc.clips.push({...excessDoc.clips[0],id:'extra'});rejectDocument(excessDoc);
  const excessSources={clips:Array.from({length:VIDEO_DRAFT_LIMITS.sources+1},(_,i)=>({...c,id:'c'+i,source:source('s'+i)}))};
  assert.throws(()=>serializeVideoDraft(excessSources),/source count/);
  const sourceDoc=manifest();sourceDoc.sources=excessSources.clips.map(c=>c.source);rejectDocument(sourceDoc);
  assert.throws(()=>parseVideoDraft('['.repeat(VIDEO_DRAFT_LIMITS.depth+1)+'0'+']'.repeat(VIDEO_DRAFT_LIMITS.depth+1)),/document structure/);
  assert.throws(()=>parseVideoDraft('['+'{},'.repeat(VIDEO_DRAFT_LIMITS.containers)+'{}]'),/document structure/);
});

test('parse rejects unsupported schema/version, fields, malformed data, unused/missing sources and duplicate IDs',()=>{
  const edits=[
    d=>{d.schema='unrelated-draft';},d=>{d.version=2;},d=>{d.version='1';},d=>{d.aspect='7:2';},
    d=>{d.mediaUrl='https://example.test/video';},d=>{d.clips[0].advancedGrade={hsl:12};},
    d=>{d.clips[0].grade.texture=40;},d=>{delete d.clips[0].grade.whites;},d=>{d.clips[0].grade.tint='10';},
    d=>{d.clips[0].speed=.2;},d=>{d.clips[0].start=-1;},d=>{d.clips[0].end=20;},d=>{d.clips[0].end=.12;d.clips[0].speed=2;},
    d=>{d.clips[0].volume=1.1;},d=>{d.clips[0].title='x'.repeat(121);},d=>{d.clips[0].id='bad id';},
    d=>{d.clips.push({...d.clips[0]});},d=>{d.clips[0].sourceId='unknown';},d=>{d.sources=[];},
    d=>{d.sources.push({...d.sources[0]});},d=>{d.sources.push({...d.sources[0],id:'unused'});},
    d=>{d.sources[0].name='x'.repeat(201);},d=>{d.sources[0].type='text/html';},d=>{d.sources[0].size=.5;},
    d=>{d.sources[0].duration=null;},d=>{d.sources[0].width=2.5;},d=>{d.sources[0].height=4097;},d=>{d.sources[0].url='blob:private';},
    d=>{delete d.clips[0].title;},d=>{d.clips=[null];},d=>{d.sources={0:d.sources[0]};}
  ];
  for(const edit of edits){const d=manifest();edit(d);rejectDocument(d);}
  for(const value of [null,[],{},'bad',3,true])rejectDocument(value);
  for(const text of ['{','[1,]','"unterminated','[]{}','{"x":1e999,}','{"x":1} trailing'])assert.throws(()=>parseVideoDraft(text));
  const overflow=manifest();overflow.sources[0].duration=Number.MAX_SAFE_INTEGER;overflow.clips[0].end=Number.MAX_SAFE_INTEGER;
  overflow.clips[0].speed=.5;rejectDocument(overflow);
});

test('JSON preflight rejects duplicate members even with escapes and no prototype-pollution keys are admitted',()=>{
  const text=serializeVideoDraft(one());
  assert.throws(()=>parseVideoDraft(text.replace('"version":1','"version":2,"version":1')),/duplicate JSON member/);
  assert.throws(()=>parseVideoDraft(text.replace('"version":1','"vers\\u0069on":2,"version":1')),/duplicate JSON member/);
  assert.throws(()=>parseVideoDraft(text.replace('"brightness":0','"brightness":1,"brightness":0')),/duplicate JSON member/);
  assert.throws(()=>parseVideoDraft(text.replace('"clips":[','"__proto__":{"polluted":true},"clips":[')));
  assert.throws(()=>parseVideoDraft(text.replace('"brightness":0','"constructor":{"prototype":{"polluted":true}},"brightness":0')));
  assert.equal(Object.prototype.polluted,undefined);
});

test('serialize fails closed on conflicting split-source metadata and hostile object/array descriptors',()=>{
  const p=one(),c=p.clips[0];
  const unknown=[{...p,unknown:true},{...p,aspect:undefined},{clips:[{...c,advancedGrade:{}}]},
    {clips:[{...c,grade:{...c.grade,unknown:99}}]},{clips:[{...c,source:{...c.source,url:'blob:x'}}]},
    {clips:[c,{...c,id:'c2',source:{...c.source,width:2000}}]},{clips:[c,{...c}]},
    {clips:[{...c,source:source('s1',{name:'x'.repeat(201)})}]},{clips:[{...c,grade:{...c.grade,tint:Infinity}}]}];
  for(const candidate of unknown)assert.throws(()=>serializeVideoDraft(candidate));
  let reads=0;const getter={...c};Object.defineProperty(getter,'source',{get(){reads++;return c.source;},enumerable:true});
  assert.throws(()=>serializeVideoDraft({clips:[getter]}));assert.equal(reads,0);
  const grade={...c.grade};Object.defineProperty(grade,'brightness',{get(){reads++;return 0;},enumerable:true});
  assert.throws(()=>serializeVideoDraft({clips:[{...c,grade}]}));assert.equal(reads,0);
  class EvilArray extends Array{map(){reads++;return [c];}}
  assert.throws(()=>serializeVideoDraft({clips:new EvilArray(c)}));assert.equal(reads,0);
  const sparse=new Array(1);assert.throws(()=>serializeVideoDraft({clips:sparse}));
  const array=[c];array[Symbol('extra')]=true;assert.throws(()=>serializeVideoDraft({clips:array}));
  const custom=Object.create({hidden:'unsupported'});Object.assign(custom,p);assert.throws(()=>serializeVideoDraft(custom));
  const wrong={...c};Object.defineProperty(wrong,'title',{value:'Hidden',enumerable:false});assert.throws(()=>serializeVideoDraft({clips:[wrong]}));
  const proxy=new Proxy(c,{get(){reads++;throw Error('do not execute a get trap');}});
  assert.deepEqual(parseVideoDraft(serializeVideoDraft({clips:[proxy]})).project,p);assert.equal(reads,0);
});

test('explicit local File relink checks name, type, size and decoded metadata but never establishes content identity',()=>{
  const src=source(),metadata=decoded(src),file=new File(['abcde'],src.name,{type:src.type});
  const another=new File(['xxxxx'],src.name,{type:src.type});
  Object.defineProperty(another,'arrayBuffer',{value(){throw Error('No file bytes may be read for metadata matching');}});
  const expected={sourceId:src.id,file,match:'metadata-only',identityVerified:false,requiresConfirmation:true};
  assert.deepEqual(checkVideoDraftRelinkCandidate(src,file,metadata),expected);
  assert.deepEqual(checkVideoDraftRelinkCandidate(src,another,metadata),{...expected,file:another});
  assert.deepEqual(checkVideoDraftRelinkCandidate({...src,id:'s2'},file,metadata),{...expected,sourceId:'s2'});
  const guessedType=new File(['abcde'],src.name);
  assert.deepEqual(checkVideoDraftRelinkCandidate(src,guessedType,metadata),{...expected,file:guessedType});
  const name='x'.repeat(200)+'.MOV',longSource=source('s3',{name:name.slice(0,200),type:'video/quicktime'}),longFile=new File(['abcde'],name);
  assert.equal(checkVideoDraftRelinkCandidate(longSource,longFile,decoded(longSource)).identityVerified,false);
  class FakeFile extends File{}
  for(const candidate of [new Blob(['abcde'],{type:src.type}),new File(['abcd'],src.name,{type:src.type}),new File(['abcde'],'other.mp4',{type:src.type}),
    new File(['abcde'],src.name,{type:'video/webm'}),{...src},Object.create(File.prototype),new FakeFile(['abcde'],src.name,{type:src.type}),'blob:src']){
    assert.throws(()=>checkVideoDraftRelinkCandidate(src,candidate,metadata));
  }
  const spoofed=new File(['abcde'],'wrong.mp4',{type:src.type});Object.defineProperty(spoofed,'name',{value:src.name});
  assert.throws(()=>checkVideoDraftRelinkCandidate(src,spoofed,metadata));
  for(const wrong of [{...metadata,duration:12.001},{...metadata,width:1080},{...metadata,height:1920},{...metadata,url:'blob:x'},null])
    assert.throws(()=>checkVideoDraftRelinkCandidate(src,file,wrong));
  let reads=0;const withGetter={...metadata};Object.defineProperty(withGetter,'duration',{get(){reads++;return 12;},enumerable:true});
  assert.throws(()=>checkVideoDraftRelinkCandidate(src,file,withGetter));assert.equal(reads,0);
});

test('advanced grade draft v2 preserves canonical nonneutral grade and v1 remains unmodified',()=>{
 const neutral=one(),legacy=serializeVideoDraft(neutral),p=core.editClip(neutral,'c1',{advancedGrade:{texture:25,redHue:-6,skinGlow:12},speed:.75,grade:{exposure:8}});
 const split=core.splitClip(p,'c1',6,'c2'),text=serializeVideoDraft(split),doc=JSON.parse(text);
 assert.equal(doc.version,2);assert.equal(JSON.parse(legacy).version,1);
 assert.equal(serializeVideoDraft(parseVideoDraft(legacy).project),legacy);
 assert.deepEqual(parseVideoDraft(text).project,split);
 assert.equal(serializeVideoDraft(parseVideoDraft(text).project),text);
 const restored=parseVideoDraft(text).project;
 assert.ok(restored.clips.every(c=>Object.isFrozen(c.advancedGrade)));
 assert.notEqual(restored.clips[0].advancedGrade,restored.clips[1].advancedGrade);
 const single=core.editClip(p,'c1',{speed:1}),roundtrip=parseVideoDraft(serializeVideoDraft(single)).project;
 assert.equal(core.originalCopyPlan(roundtrip),null);assert.deepEqual(core.sequenceRenderPlan(roundtrip).segments.map(s=>s.clip.advancedGrade),roundtrip.clips.map(c=>c.advancedGrade));
 const clean=core.editClip(p,'c1',{speed:1,grade:core.NEUTRAL,advancedGrade:core.ADVANCED_GRADE_NEUTRAL});
 assert.equal(serializeVideoDraft(clean),legacy);
});

test('advanced document rejects partial, neutral, hostile, out-of-range, duplicate, explicit invalid zero and version-mismatched advanced grades',()=>{
 const p=core.editClip(one(),'c1',{advancedGrade:{skinGlow:15}}),text=serializeVideoDraft(p),doc=JSON.parse(text);
 const edits=[
  d=>d.version=1,d=>delete d.clips[0].advancedGrade,d=>d.clips[0].advancedGrade=core.ADVANCED_GRADE_NEUTRAL,
  d=>d.clips[0].advancedGrade={skinGlow:15},d=>d.clips[0].advancedGrade=null,d=>d.clips[0].advancedGrade.skinGlow=-1,
  d=>d.clips[0].advancedGrade.texture=101,d=>d.clips[0].advancedGrade.noiseReduction=-1,
  d=>d.clips[0].advancedGrade.unrecognized=3,d=>d.clips[0].advancedGrade.skinGlow='15',
  d=>delete d.clips[0].advancedGrade.redHue
 ];
 for(const edit of edits){const copy=structuredClone(doc);edit(copy);rejectDocument(copy);}
 assert.throws(()=>parseVideoDraft(text.replace('"skinGlow":15','"skinGlow":0,"skinGlow":15')),/duplicate JSON member/);
 assert.throws(()=>parseVideoDraft(text.replace('"skinGlow":15','"skinGl\\u006fw":0,"skinGlow":15')),/duplicate JSON member/);
 assert.throws(()=>parseVideoDraft(text.replace('"texture":0','"texture":-0')),/Invalid/);
 let reads=0;const getter={...p.clips[0].advancedGrade};Object.defineProperty(getter,'skinGlow',{enumerable:true,get(){reads++;return 15;}});
 assert.throws(()=>serializeVideoDraft({clips:[{...p.clips[0],advancedGrade:getter}]}));
 assert.equal(reads,0);
 assert.throws(()=>serializeVideoDraft({clips:[{...p.clips[0],advancedGrade:core.ADVANCED_GRADE_NEUTRAL}]}));
});

test('v2 lexical bounds accommodate maximum clip and source counts with full advanced records',()=>{
 const p=core.editClip(one(),'c1',{advancedGrade:{texture:100,skinHue:-10,noiseReduction:12}});
 const clips=Array.from({length:VIDEO_DRAFT_LIMITS.clips},(_,i)=>({...p.clips[0],id:'c'+i,source:source('s'+(i%VIDEO_DRAFT_LIMITS.sources))}));
 const text=serializeVideoDraft({clips}),parsed=parseVideoDraft(text);
 assert.equal(parsed.project.clips.length,VIDEO_DRAFT_LIMITS.clips);
 assert.equal(parsed.sources.length,VIDEO_DRAFT_LIMITS.sources);
 assert.equal(serializeVideoDraft(parsed.project),text);assert.deepEqual(parsed.project.clips.at(-1).advancedGrade,p.clips[0].advancedGrade);
});

const digest=n=>VIDEO_DRAFT_FINGERPRINT_ALGORITHM+':'+n.toString(16).padStart(64,'0');
const binding=(sourceId,n)=>({sourceId,fingerprint:digest(n)});
const portableManifest=(p=one(),bindings=[binding('s1',5)])=>JSON.parse(serializeVerifiedVideoDraft(p,bindings));

test('portable reader preserves exact W23 v1/v2 bytes and legacy API shape, explicitly marks metadata-only',()=>{
  const p=one(),v2=core.splitClip(core.editClip(p,'c1',{advancedGrade:{skinGlow:15,redHue:-7},
    grade:{exposure:-10},speed:.75,volume:.4,title:'Trip 🌴'}),'c1',6,'c2');
  // Fixed byte hashes captured from the exact W23 writer before editing.
  const goldens=['da228acbb2f697ac8c55c738441af47a4e4e5b8cdad5ff2fa201b6f816c37de1',
    'b472e410cbf023ce7b456b726b26a402916b68dcadaf37795495e433bf152666'];
  for(const [i,project] of [p,v2].entries()){
    const text=serializeVideoDraft(project),legacy=parseVideoDraft(text);
    assert.equal(createHash('sha256').update(text).digest('hex'),goldens[i]);
    assert.deepEqual(Object.keys(legacy),['project','sources']);
    assert.deepEqual(parsePortableVideoDraft(text),{...legacy,verification:'metadata',fingerprints:[]});
    assert.equal(serializeVideoDraft(parsePortableVideoDraft(text).project),text);
    assert.equal(JSON.parse(text).version,i+1);
  }
});

test('v3 requires content comparison and separate API even with current parser in old cached UI',()=>{
  let p=core.editClip(one(),'c1',{advancedGrade:{skinGlow:15,texture:-40},speed:.75,grade:{brightness:-0}});
  p=core.addClip(core.splitClip(p,'c1',6,'c2'),source('s2',{name:'second.mov',type:'video/quicktime'}),'c3');
  p=core.setProjectAspect(core.moveClip(p,'c3',-1),'9:16');
  const bindings=[binding('s2',6),binding('s1',5)],text=serializeVerifiedVideoDraft(p,bindings);
  const doc=JSON.parse(text),parsed=parsePortableVideoDraft(text);
  assert.equal(doc.version,VIDEO_DRAFT_VERIFIED_VERSION);
  assert.deepEqual(doc.sources.map(s=>[s.id,s.fingerprint]),[['s1',digest(5)],['s2',digest(6)]]);
  assert.deepEqual(parsed.project,p);assert.equal(parsed.verification,'content');
  assert.deepEqual(parsed.fingerprints,[binding('s1',5),binding('s2',6)]);
  assert.ok(Object.isFrozen(parsed.fingerprints));assert.ok(Object.isFrozen(parsed.fingerprints[0]));
  assert.deepEqual(parsed.sources,[p.clips[0].source,p.clips[1].source]);
  assert.ok(parsed.project.clips.every(c=>!Object.hasOwn(c.source,'fingerprint')));
  assert.equal(serializeVerifiedVideoDraft(parsed.project,parsed.fingerprints),text);
  assert.throws(()=>parseVideoDraft(text),/schema\/version/);
  assert.throws(()=>parseVideoDraft(text,true),/schema\/version/);
  assert.equal(core.originalCopyPlan(parsed.project),null);
  assert.ok(parsed.project.clips[0].advancedGrade);
  const neutral=serializeVerifiedVideoDraft(one(),[binding('s1',5)]);
  assert.deepEqual(parsePortableVideoDraft(neutral).project,one());
  assert.throws(()=>parseVideoDraft(neutral),/schema\/version/);
  // Identical bytes in deliberately duplicated source IDs are permitted:
  // each slot still has its own required matching fingerprint.
  const duplicate=core.addClip(one(),source('s2'),'c2');
  assert.deepEqual(parsePortableVideoDraft(serializeVerifiedVideoDraft(duplicate,[binding('s1',5),binding('s2',5)])).fingerprints,
    [binding('s1',5),binding('s2',5)]);
});

test('v3 writer rejects incomplete, conflicting, unused, malformed and hostile fingerprint inputs without reading getters',()=>{
  const p=core.addClip(one(),source('s2'),'c2'),valid=[binding('s1',5),binding('s2',6)];
  for(const entries of [null,{},undefined,[],[valid[0]],[valid[0],valid[0]],[valid[0],binding('other',6)],
    [...valid,binding('extra',7)],[{...valid[0],id:'s1'},valid[1]],
    [{sourceId:'s1',fingerprint:'abc'},valid[1]],[{sourceId:'s1',fingerprint:digest(5)+'\n'},valid[1]],
    [{sourceId:'s1',fingerprint:digest(5).toUpperCase()},valid[1]],[{sourceId:'s1',fingerprint:42},valid[1]],
    [{sourceId:'s1'},valid[1]],[binding('bad id',5),valid[1]]]){
    assert.throws(()=>serializeVerifiedVideoDraft(p,entries));
  }
  let reads=0;
  const getter={sourceId:'s1'};Object.defineProperty(getter,'fingerprint',{enumerable:true,get(){reads++;return digest(5);}});
  const getterArray=[valid[0],valid[1]];
  Object.defineProperty(getterArray,0,{enumerable:true,get(){reads++;return valid[0];}});
  const sparse=[,valid[1]],extra=[...valid];extra[Symbol('hidden')]=true;
  class HostileList extends Array {map(){reads++;return [];}}
  for(const entries of [[getter,valid[1]],getterArray,sparse,extra,new HostileList(...valid),
    [Object.create(valid[0]),valid[1]],[{...valid[0],toJSON(){reads++;return valid[0];}},valid[1]]]){
    assert.throws(()=>serializeVerifiedVideoDraft(p,entries));
  }
  assert.equal(reads,0);
  assert.throws(()=>serializeVerifiedVideoDraft(core.newProject(),[]),/fingerprint/);
});

test('v3 parsing fails closed for unsupported, downgraded, unknown, missing or duplicate source bindings',()=>{
  const d=portableManifest(),text=JSON.stringify(d);
  const changes=[
    x=>{x.version=1;},x=>{x.version=2;},x=>{x.version=4;},x=>{x.version='3';},
    x=>{delete x.sources[0].fingerprint;},x=>{x.sources[0].fingerprint=null;},
    x=>{x.sources[0].fingerprint=digest(5).toUpperCase();},x=>{x.sources[0].fingerprint=digest(5)+'\n';},
    x=>{x.sources[0].fingerprint='different:'+digest(5);},x=>{x.sources[0].fingerprints=[digest(5)];},
    x=>{x.sources[0].url='blob:private';},x=>{x.sources[0].id='other';},
    x=>{x.sources.push({...x.sources[0]});},x=>{x.sources.push({...x.sources[0],id:'unused'});},
    x=>{x.clips[0].fingerprint=digest(5);},x=>{x.clips[0].sourceId='unknown';},
    x=>{x.clips[0].advancedGrade={skinGlow:12};},x=>{x.fingerprints=[binding('s1',5)];},
    x=>{x.sources=[];x.clips=[];}
  ];
  for(const change of changes){const invalid=structuredClone(d);change(invalid);assert.throws(()=>parsePortableVideoDraft(JSON.stringify(invalid)));}
  for(const key of ['fingerprint','fingerpr\\u0069nt']){
    assert.throws(()=>parsePortableVideoDraft(text.replace('"fingerprint":','"'+key+'":"'+digest(9)+'","fingerprint":')),/duplicate JSON member/);
  }
  assert.throws(()=>parsePortableVideoDraft(text.replace('"version":3','"version":1,"version":3')),/duplicate JSON member/);
  const bare=manifest();bare.version=3;assert.throws(()=>parsePortableVideoDraft(JSON.stringify(bare)));
  const legacy=manifest();legacy.sources[0].fingerprint=digest(5);assert.throws(()=>parsePortableVideoDraft(JSON.stringify(legacy)));
  // No fallback on failure: legacy parse must reject the valid v3 text too.
  assert.throws(()=>parseVideoDraft(text));
});

test('verified metadata bounds allow maximum supported document and enormous source metadata, not a media size quota',()=>{
  const p=core.editClip(one(),'c1',{advancedGrade:{texture:100,skinHue:-10,noiseReduction:12}});
  const clips=Array.from({length:VIDEO_DRAFT_LIMITS.clips},(_,i)=>({...p.clips[0],id:'c'+i,source:source('s'+(i%VIDEO_DRAFT_LIMITS.sources),{size:Number.MAX_SAFE_INTEGER})}));
  const bindings=Array.from({length:VIDEO_DRAFT_LIMITS.sources},(_,i)=>binding('s'+i,i));
  const text=serializeVerifiedVideoDraft({clips},bindings),parsed=parsePortableVideoDraft(text);
  assert.equal(parsed.sources.length,VIDEO_DRAFT_LIMITS.sources);
  assert.equal(parsed.project.clips.length,VIDEO_DRAFT_LIMITS.clips);
  assert.deepEqual(parsed.fingerprints,bindings);
  assert.equal(serializeVerifiedVideoDraft(parsed.project,parsed.fingerprints),text);
  assert.throws(()=>parsePortableVideoDraft(' '.repeat(VIDEO_DRAFT_LIMITS.bytes)+text),/document size/);
});

test('matching metadata alone cannot distinguish content; v3 preserves the exact expected full-content fingerprint',async()=>{
  const p=one(),src=p.clips[0].source,a=new File(['abcde'],src.name,{type:src.type});
  const b=new File(['xxxxx'],src.name,{type:src.type}),fp=await fingerprintVideoDraftSource(a);
  const parsed=parsePortableVideoDraft(serializeVerifiedVideoDraft(p,[{sourceId:src.id,fingerprint:fp}]));
  assert.equal(checkVideoDraftRelinkCandidate(parsed.sources[0],a,decoded(src)).match,'metadata-only');
  assert.equal(checkVideoDraftRelinkCandidate(parsed.sources[0],b,decoded(src)).match,'metadata-only');
  assert.equal(parsed.fingerprints[0].fingerprint,await fingerprintVideoDraftSource(a));
  assert.notEqual(parsed.fingerprints[0].fingerprint,await fingerprintVideoDraftSource(b));
});

test('W32 audio v4 and verified v5 drafts preserve separate local audio sources, clip settings and detached source references',()=>{
 let p=core.editClipAudio(one(),'c1',{fadeIn:.5,fadeOut:1});
 p=core.detachClipAudio(p,'c1','det');
 p=core.addImportedAudio(p,{id:'audio',name:'music.wav',type:'audio/wav',size:20,duration:6},'music',3);
 p=core.editIndependentAudio(p,'music',{start:1,end:5,offset:2,volume:.4,audio:{muted:true,fadeOut:2}});
 const text=serializeVideoDraft(p),doc=JSON.parse(text),result=parseVideoDraft(text);
 assert.equal(doc.version,4);assert.equal(doc.sources.length,2);assert.deepEqual(result.project,p);
 assert.equal(serializeVideoDraft(result.project),text);
 const binds=result.sources.map((s,i)=>({sourceId:s.id,fingerprint:'sarah-video-draft-sha256-chain-v1:'+String(i).repeat(64)}));
 const verified=serializeVerifiedVideoDraft(p,binds);
 assert.equal(JSON.parse(verified).version,5);assert.throws(()=>parseVideoDraft(verified));
 const portable=parsePortableVideoDraft(verified);assert.deepEqual(portable.project,p);assert.deepEqual(portable.fingerprints,binds);
 for(const edit of [
  d=>d.version=1,d=>d.version=3,d=>d.audioTracks[1].sourceId='s1',d=>d.audioTracks[1].id='c1',
  d=>d.audioTracks[1].audio.fadeIn=-1,d=>d.audioTracks[1].sourceId='missing',d=>d.audioTracks[1].url='blob:x',
  d=>d.audioTracks[0].originClipId='bad id',d=>d.sources[1].width=10,d=>delete d.audioTracks
 ]){const bad=structuredClone(doc);edit(bad);assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));}
 const audio=result.sources[1],file=new File([new Uint8Array(20)],'music.wav',{type:'audio/wav'});
 assert.equal(checkVideoDraftRelinkCandidate(audio,file,{duration:6}).sourceId,'audio');
 assert.throws(()=>checkVideoDraftRelinkCandidate(audio,file,{duration:7}),/decoded metadata mismatch/);
 let reads=0;const hostile={...p.audioTracks[0]};Object.defineProperty(hostile,'audio',{enumerable:true,get(){reads++;return p.audioTracks[0].audio;}});
 assert.throws(()=>serializeVideoDraft({...p,audioTracks:[hostile]}));assert.equal(reads,0);
});

test('W33 keyframe drafts v6/v7 retain automation and crossfade while old schemas reject new settings',()=>{
 let p=core.editClipAudio(one(),'c1',{keyframes:[{time:0,gain:.4},{time:8,gain:1}]});
 const audio={id:'music',name:'music.wav',type:'audio/wav',size:20,duration:5};
 p=core.addImportedAudio(p,audio,'a',1);p=core.addImportedAudio(p,audio,'b',0);
 p=core.crossfadeAudioTracks(p,'a','b',1);
 p=core.editIndependentAudio(p,'b',{audio:{keyframes:[{time:0,gain:0},{time:2,gain:.8}]}});
 const text=serializeVideoDraft(p),doc=JSON.parse(text);
 assert.equal(doc.version,6);assert.deepEqual(parseVideoDraft(text).project,p);
 const binds=doc.sources.map((s,i)=>({sourceId:s.id,fingerprint:'sarah-video-draft-sha256-chain-v1:'+String(i).repeat(64)}));
 const verified=serializeVerifiedVideoDraft(p,binds);assert.equal(JSON.parse(verified).version,7);
 assert.throws(()=>parseVideoDraft(verified));assert.deepEqual(parsePortableVideoDraft(verified).project,p);
 for(const edit of [d=>d.version=4,d=>d.clips[0].audio.keyframes[1].time=0,d=>d.audioTracks[1].audio.keyframes[0].gain=2,d=>d.clips[0].audio.keyframes[0].url='blob:x']){
   const bad=structuredClone(doc);edit(bad);assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));
 }
});

test('W34 mix drafts v8/v9 preserve stereo pan and fade curves; older draft schemas reject them',()=>{
 let p=core.editClipAudio(one(),'c1',{pan:-.3,fadeIn:2,fadeInCurve:'equal-power'});
 const audio={id:'music',name:'music.wav',type:'audio/wav',size:20,duration:5};
 p=core.addImportedAudio(core.addImportedAudio(p,audio,'a',1),audio,'b',0);
 p=core.crossfadeAudioTracks(p,'a','b',1,'equal-power');
 p=core.editIndependentAudio(p,'b',{audio:{pan:.75,keyframes:[{time:0,gain:0},{time:2,gain:.8}]}});
 const text=serializeVideoDraft(p),doc=JSON.parse(text);
 assert.equal(doc.version,8);assert.deepEqual(parseVideoDraft(text).project,p);
 const binds=doc.sources.map((s,i)=>({sourceId:s.id,fingerprint:'sarah-video-draft-sha256-chain-v1:'+String(i).repeat(64)}));
 const verified=serializeVerifiedVideoDraft(p,binds);assert.equal(JSON.parse(verified).version,9);
 assert.throws(()=>parseVideoDraft(verified));assert.deepEqual(parsePortableVideoDraft(verified).project,p);
 for(const edit of [d=>d.version=6,d=>d.clips[0].audio.pan=2,d=>d.audioTracks[1].audio.fadeInCurve='custom',d=>d.clips[0].audio.url='blob:x']){
   const bad=structuredClone(doc);edit(bad);assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));
 }
});

test('W35 processing metadata v10/v11 roundtrips without widening older schemas',()=>{
 let p=core.editClipAudio(one(),'c1',{normalization:2,eq:'voice',compress:true});
 p=core.addImportedAudio(p,{id:'music',name:'music.wav',type:'audio/wav',size:20,duration:5},'a',0);
 p=core.editIndependentAudio(p,'a',{audio:{normalization:.8,eq:'low-cut',compress:true}});
 const text=serializeVideoDraft(p),doc=JSON.parse(text);
 assert.equal(doc.version,10);assert.deepEqual(parseVideoDraft(text).project,p);
 const binds=doc.sources.map((s,i)=>({sourceId:s.id,fingerprint:'sarah-video-draft-sha256-chain-v1:'+String(i).repeat(64)}));
 const verified=serializeVerifiedVideoDraft(p,binds);assert.equal(JSON.parse(verified).version,11);
 assert.deepEqual(parsePortableVideoDraft(verified).project,p);assert.throws(()=>parseVideoDraft(verified));
 for(const edit of [d=>d.version=8,d=>d.version=4,d=>d.clips[0].audio.normalization=6,d=>d.audioTracks[0].audio.eq='fake',d=>d.audioTracks[0].audio.compress=1]){
   const bad=structuredClone(doc);edit(bad);assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));
 }
});

test('W36 image layers use v12/v13 source references, preserve audio edits and reject forged references',()=>{
 const f=new File(['image'],'logo.png',{type:'image/png'}),img={id:'logo',name:f.name,type:f.type,size:f.size,duration:0,width:12,height:8};
 let p=core.addVisualLayer(one(),'c1',img,'layer');p=core.editVisualLayer(p,'c1','layer',{start:2,end:5,rotation:45,opacity:.7});
 p=core.editClipAudio(p,'c1',{eq:'voice'});p=core.splitClip(p,'c1',6,'c2');
 const text=serializeVideoDraft(p),doc=JSON.parse(text);
 assert.equal(doc.version,12);assert.deepEqual(doc.sources.map(s=>s.id),['s1','logo']);
 assert.equal(doc.clips[0].visualLayers[0].sourceId,'logo');assert.ok(!('source' in doc.clips[0].visualLayers[0]));
 assert.deepEqual(parseVideoDraft(text).project,p);
 const binds=doc.sources.map((s,i)=>({sourceId:s.id,fingerprint:'sarah-video-draft-sha256-chain-v1:'+String(i).repeat(64)}));
 const verified=serializeVerifiedVideoDraft(p,binds);assert.equal(JSON.parse(verified).version,13);
 assert.deepEqual(parsePortableVideoDraft(verified).project,p);assert.throws(()=>parseVideoDraft(verified));
 const candidate=checkVideoDraftRelinkCandidate(img,f,{duration:0,width:12,height:8});assert.equal(candidate.file,f);
 assert.throws(()=>checkVideoDraftRelinkCandidate(img,f,{duration:0,width:13,height:8}));
 for(const edit of [d=>d.version=10,d=>d.clips[0].visualLayers[0].sourceId='s1',d=>d.clips[0].visualLayers[0].opacity=2,d=>d.sources[1].duration=1,d=>d.clips[0].visualLayers[0].url='blob:bad']){
   const bad=structuredClone(doc);edit(bad);assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));
 }
});
test('W36.1 moving layers roundtrip in v14/v15, older layer schemas and invalid loop state reject',()=>{
 const video={id:'pip',name:'pip.mp4',type:'video/mp4',size:10,duration:2,width:640,height:360};
 let p=core.addVisualLayer(one(),'c1',video,'v');
 p=core.editVisualLayer(p,'c1','v',{mediaStart:.25,loop:true,end:10});
 const text=serializeVideoDraft(p),doc=JSON.parse(text);assert.equal(doc.version,14);
 assert.deepEqual(parseVideoDraft(text).project,p);
 const binds=doc.sources.map((s,i)=>({sourceId:s.id,fingerprint:'sarah-video-draft-sha256-chain-v1:'+String(i).repeat(64)}));
 const verified=serializeVerifiedVideoDraft(p,binds);assert.equal(JSON.parse(verified).version,15);
 assert.deepEqual(parsePortableVideoDraft(verified).project,p);assert.throws(()=>parseVideoDraft(verified));
 for(const edit of [d=>d.version=12,d=>d.clips[0].visualLayers[0].loop=false,d=>delete d.clips[0].visualLayers[0].mediaStart,d=>d.sources[1].duration=9,d=>d.clips[0].visualLayers[0].mediaStart=2]){
   const bad=structuredClone(doc);edit(bad);assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));
 }
});
test('W37 transition, motion and stepped-ramp drafts use v16/v17 and reject old or malformed state',()=>{
 let p=core.editVisualEffects(one(),'c1',{fadeIn:.5,fadeOut:1,dissolve:1});
 p=core.setMotionKey(p,'c1',{time:0,zoom:1,x:.5,y:.5});p=core.setMotionKey(p,'c1',{time:12,zoom:2,x:.8,y:.3});
 p=core.applySteppedSpeedRamp(p,'c1',[.5,1,2],['c2','c3']);
 const text=serializeVideoDraft(p),doc=JSON.parse(text);assert.equal(doc.version,16);assert.deepEqual(parseVideoDraft(text).project,p);
 const binds=doc.sources.map((s,i)=>({sourceId:s.id,fingerprint:'sarah-video-draft-sha256-chain-v1:'+String(i).repeat(64)}));
 const verified=serializeVerifiedVideoDraft(p,binds);assert.equal(JSON.parse(verified).version,17);
 assert.deepEqual(parsePortableVideoDraft(verified).project,p);assert.throws(()=>parseVideoDraft(verified));
 for(const edit of [d=>d.version=14,d=>d.clips[0].motionKeys[1].time=0,d=>d.clips[0].motionKeys[1].zoom=5,d=>d.clips[0].visualEffects.fadeIn=6,d=>d.clips[0].rampStep=false]){
   const bad=structuredClone(doc);edit(bad);assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));
 }
});
