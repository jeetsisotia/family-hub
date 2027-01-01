import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as m from '../../web/video-editor-core.mjs';
const settings=m.exportSettings51({profile:'compact',format:'auto',fps:30,bitrate:0,audioBitrate:128000,mode:'auto',encoder:'auto'});
const video=(seconds,width=1920,height=1080)=>m.addClip(m.newProject(),{id:'v',name:'a.mp4',type:'video/mp4',size:9e6,duration:seconds,width,height},'c');
const song=p=>m.addImportedAudio(p,{id:'s',name:'s.mp3',type:'audio/mpeg',size:4e6,duration:200},'t');
test('W115 without sound: every sound is gone, everything else and the edit itself stay',()=>{
 const p=song(m.editClipAudio(m.editClip(video(20),'c',{speed:2}),'c',{fadeIn:1})),before=JSON.stringify(p),q=m.withoutSound115(p);
 assert.equal(JSON.stringify(p),before);assert.equal(q.clips[0].volume,0);assert.equal(m.hasAudioEdits(q),false);assert.equal(q.clips[0].speed,2);
 const {volume:a,...rest}=q.clips[0],{volume:b,audio,...own}=p.clips[0];assert.deepEqual(rest,own);
 assert.equal(m.originalCopyPlan(video(20))!==null,true);assert.equal(m.originalCopyPlan(m.withoutSound115(video(20))),null,'the original has sound, so it is not copied');
 // Up to 180 seconds without sound needs no exact sound mixing.
 assert.equal(m.advancedExportPlan51(q,m.longSequenceExportPlan54(m.withoutSound115(song(video(150)))),settings).exactOnly92,undefined);
});
test('W115 a size that adds nothing is marked, both shapes',()=>{
 const more=p=>m.sizeChoices115(p).filter(x=>x.more).map(x=>x.id);
 assert.deepEqual(more(video(5)),['compact','balanced','standard','fullhd']);assert.deepEqual(more(video(5,2160,3840)),['compact','balanced','standard','fullhd','qhd','uhd']);
 assert.deepEqual(more(video(5,640,360)),['compact']);assert.equal(m.sizeChoices115(m.newProject()).length,6);
 for(const s of m.sizeChoices115(video(5,2160,3840))){const f=m.fileSize93(video(5,2160,3840),s.id);assert.deepEqual([s.width,s.height],[f.width,f.height]);}
});
test('W115 one line says what will be saved',()=>{
 const plan={width:1280,height:720,fps:30,videoBitrate:8e6,audioBitrate:128000,duration:65};
 assert.equal(m.exportSay115({plan,mime:'video/mp4'}),'1280 × 720 · 30 pictures a second · MP4 · 1:05 · up to about 63 MB');
 assert.match(m.exportSay115({plan,mime:'video/webm;codecs=vp9'},false),/WebM.*no sound$/);assert.match(m.exportSay115({plan:{...plan,offline52:true},mime:'video/mp4'}),/no sound$/);
 assert.match(m.exportSay115({mode:'original'}),/as it is/);assert.equal(m.exportSay115(null),'');
});
test('W115 messages use the names on the screen, and every advised choice exists there',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),look=await readFile(new URL('../../web/video-workspace.mjs',import.meta.url),'utf8');
 const from=script.indexOf('function explainExport82('),tips=m.plainExport115(script.slice(from,script.indexOf('function projectSeconds82')).replace(/\[\/\^.*?\/,/g,'['));
 assert.doesNotMatch(tips,/Real-time with audio|Browser-managed|WebCodecs|Export settings/);
 for(const name of ['Expert settings','More export choices','Automatic','Picture by picture'])assert.ok(look.includes(name),name);
 assert.equal(m.plainExport115('Nothing to change.'),'Nothing to change.');
});
