import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import {applyAutoEditSuggestion} from '../../web/video-auto-edit-apply.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'Camera.mp4',type:'video/mp4',size:1000,duration:10,width:640,height:360};
const other={...src,id:'t',name:'Second.mp4'};
const p2=()=>m.addClip(m.addClip(m.newProject(),src,'c'),other,'d');
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
test('W61 inventory groups duplicate clips, finds missing sources and filters normalized filenames and bins',()=>{
 let p=m.splitClip(p2(),'c',5,'c2');p=m.assignMediaBin61(p,'s','Cafe\u0301');
 const rows=m.mediaInventory61(p,new Set(['s']));
 assert.equal(rows.length,2);assert.equal(rows[0].uses,2);assert.deepEqual(rows[0].clipIds,['c','c2']);
 assert.equal(rows[1].missing,true);assert.equal(rows[0].bin,'Café');
 assert.deepEqual(m.filterMedia61(rows,{query:'CAFÉ',kind:'video'}).map(r=>r.source.id),['s']);
 assert.deepEqual(m.filterMedia61(rows,{issues:'missing',bin:''}).map(r=>r.source.id),['t']);
 assert.equal(m.filterMedia61(rows,{kind:'audio'}).length,0);
 assert.equal(m.assignMediaBin61(p,'s','Café'),p);
 assert.throws(()=>m.assignMediaBin61(p,'invalid','B'));assert.throws(()=>m.assignMediaBin61(p,'s','x\nY'));
 const dup=m.addClip(p,{...src,id:'copy'},'copy');
 assert.deepEqual(m.filterMedia61(m.mediaInventory61(dup),{issues:'duplicates'}).map(r=>r.source.id),['s','copy']);
 assert.deepEqual(m.duplicateMediaCandidates61(m.mediaInventory61(p)),['s','t']);
 assert.deepEqual(m.duplicateMediaCandidates61(rows),[]);
});
test('W61 bins are undoable, do not pin removed media and preserve export plans',()=>{
 const p=p2(),named=m.assignMediaBin61(p,'s','Camera');
 assert.deepEqual(m.buildTimeline(named),m.buildTimeline(p));
 assert.deepEqual(m.unreferencedSourceIds([named],['s','t','unused']),['unused']);
 const removed=m.pruneMediaBins61(m.removeClip(named,'c'));assert.equal(removed.mediaBins,undefined);
 assert.deepEqual(m.unreferencedSourceIds([removed],['s','t']),['s']);
 const h=m.appendHistory([p],0,named);assert.equal(h.history[0],p);assert.equal(h.history[1],named);
 assert.equal(m.assignMediaBin61(named,'s','').mediaBins,undefined);
});
test('W61 draft bins v50/v51 round-trip, retain old version and reject downgrade or forged references',()=>{
 const p=m.assignMediaBin61(m.assignMediaBin61(p2(),'s','Camera'),'t','B-roll');
 const text=d.serializeVideoDraft(p),raw=JSON.parse(text);assert.equal(raw.version,50);assert.deepEqual(d.parseVideoDraft(text).project,p);
 const fingerprints=raw.sources.map(s=>({sourceId:s.id,fingerprint:alg+':'+ 'a'.repeat(64)}));
 const verified=d.serializeVerifiedVideoDraft(p,fingerprints);assert.equal(JSON.parse(verified).version,51);assert.throws(()=>d.parseVideoDraft(verified));
 assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);assert.equal(d.parsePortableVideoDraft(verified).verification,'content');
 assert.equal(JSON.parse(d.serializeVideoDraft(p2())).version,1);
 for(const change of [r=>r.version=48,r=>delete r.mediaBins,r=>r.mediaBins=[],r=>r.mediaBins[0].sourceId='bad',r=>r.mediaBins.push(r.mediaBins[0]),r=>r.mediaBins[0].bin=' x ',r=>r.mediaBins[0].url='blob:private']){const a=structuredClone(raw);change(a);assert.throws(()=>d.parseVideoDraft(JSON.stringify(a)));}
 const q={id:'q',kind:'caption',start:1,end:2,text:'नमस्ते',language:'hi-IN',style:{...m.TEXT_DEFAULT_STYLE}};
 const advanced=m.setTextCue(p,'c',q);assert.deepEqual(d.parseVideoDraft(d.serializeVideoDraft(advanced)).project,advanced);
});
test('W61 batch prefilter is unique in both directions, skips ambiguities and supports mixed media',()=>{
 const file=(name,size,type)=>({name,size,type});
 const f1=file('Camera.mp4',1000,'video/mp4'),f2=file('Second.mp4',1000,'');
 const audio={id:'a',name:'voice.wav',size:50,type:'audio/wav',duration:2},fa=file('voice.wav',50,'audio/wave');
 const image={id:'i',name:'still.png',size:100,type:'image/png',duration:0,width:2,height:2},fi=file('still.png',100,'');
 assert.deepEqual(m.matchMediaBatch61([src,other,audio,image],[fi,f2,fa,f1]).map(p=>p.sourceId),['s','t','a','i']);
 assert.deepEqual(m.matchMediaBatch61([src,other],[f2]).map(p=>p.sourceId),['t']);
 assert.equal(m.matchMediaBatch61([src,{...src,id:'copy'}],[f1]).length,0);
 assert.equal(m.matchMediaBatch61([src],[f1,{...f1}]).length,0);
 assert.equal(m.matchMediaBatch61([src],[file('Camera.mp4',9,'video/mp4')]).length,0);
});
test('W61 Auto Edit retains bins for used sources and prunes removed bins',()=>{
 const p=m.assignMediaBin61(m.assignMediaBin61(p2(),'s','A'),'t','B');
 const suggestions={mode:'reels',aspect:'9:16',targetSeconds:2,analyzedClips:1,analyzedFrames:1,variants:[{style:'balanced',duration:2,targetReached:true,segments:[{clipId:'c',sourceId:'s',start:1,end:3,speed:1,duration:2,sampleTime:2,score:.6,projectStart:0,projectEnd:2}]}]};
 assert.deepEqual(applyAutoEditSuggestion(p,p,suggestions,0).mediaBins,[{sourceId:'s',bin:'A'}]);
});
test('W61 batch orchestrator stages out of order, never publishes project, preserves pending on failure and cancellation',async()=>{
 const code=script.slice(script.indexOf('async function relinkDraftBatch61('),script.indexOf('function restoreDraft('));
 const job={parsed:{sources:[src,other]},staged:new Map()},ui={status:{textContent:''}},seen=[];let alive=true;
 const run=runInNewContext(code+';relinkDraftBatch61',{draftJob:job,draftUI:()=>ui,activeDraft:()=>alive,pendingDraftSources61:j=>j.parsed.sources.filter(s=>!j.staged.has(s.id)),editorCore:m,sync(){},relinkDraftFile:async(file,id,batch)=>{assert.equal(batch,true);assert.equal(job.batch,true);seen.push(id);if(id==='s')return false;job.staged.set(id,file);return true;}});
 await run([{name:'Second.mp4',size:1000,type:'video/mp4'},{name:'Camera.mp4',size:1000,type:'video/mp4'}]);
 assert.deepEqual(seen,['s','t']);assert.equal(job.staged.size,1);assert.equal(job.batch,false);assert.match(ui.status.textContent,/1 validated, 1 failed checks, 1 still needed/);
 alive=false;await run([{name:'Camera.mp4',size:1000,type:'video/mp4'}]);assert.equal(seen.length,2);
 assert.match(script,/if\(next.mediaBins\)next.mediaBins=next.mediaBins.map\(b=>\(\{\.\.\.b,sourceId:ids.get\(b.sourceId\)\}\)\)/);
});
