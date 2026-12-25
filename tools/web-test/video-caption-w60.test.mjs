import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'clip.mp4',duration:10,width:640,height:360,size:1000,type:'video/mp4'};
const one=()=>m.addClip(m.newProject(),src,'c');
const cue=(patch={})=>({id:'q',kind:'caption',start:1,end:5,text:'नमस्ते दुनिया',style:{...m.TEXT_DEFAULT_STYLE},...patch});
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');

test('W60 typewriter reveals complete graphemes and handles multilingual direction',()=>{
 const text='a\u0301👩🏽‍💻🇮🇳नमस्ते',parts=m.captionGraphemes60(text);
 assert.equal(parts.join(''),text);assert.equal(parts[0],'a\u0301');assert.equal(parts[1],'👩🏽‍💻');assert.equal(parts[2],'🇮🇳');
 const q=cue({text,style:{...m.TEXT_DEFAULT_STYLE,animation:'typewriter'}});
 const prefixes=new Set(parts.map((_,i)=>parts.slice(0,i+1).join('')).concat(''));
 for(let t=1;t<3;t+=.01)assert.ok(prefixes.has(m.textCueAnimation(q,t).text));
 assert.equal(m.captionDirection60('123 مرحبا world'),'rtl');assert.equal(m.captionDirection60('123 नमस्ते'),'ltr');assert.equal(m.captionDirection60('English','rtl'),'rtl');
 assert.equal(m.mixedCaptionDirection60('مرحبا world'),true);assert.equal(m.mixedCaptionDirection60('नमस्ते दुनिया'),false);
});

test('W60 language/direction metadata canonicalizes, survives draft v48/v49 and cannot downgrade',()=>{
 const p=m.setTextCue(one(),'c',cue({language:'HI-in',direction:'rtl'}));assert.equal(p.clips[0].textCues[0].language,'hi-IN');
 const plain=d.serializeVideoDraft(p);assert.equal(JSON.parse(plain).version,48);assert.deepEqual(d.parseVideoDraft(plain).project,p);
 const verified=d.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:algorithm+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,49);assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);
 for(const v of [18,20,42,46])assert.throws(()=>d.parseVideoDraft(JSON.stringify({...JSON.parse(plain),version:v})));
 for(const patch of [{language:'xx_invalid'},{direction:'auto'},{language:''}])assert.throws(()=>m.setTextCue(one(),'c',cue(patch)));
 const translated=m.replaceTranslatedCaption(p,'c','q','Bonjour','fr-FR').clips[0].textCues[0];assert.equal(translated.language,'fr-FR');assert.equal(translated.direction,undefined);
 assert.equal(m.exportPlan(p).clip.textCues[0].language,'hi-IN');
});

test('W60 audit reviews source trims, playback speed, overlap, rate and nominal contrast without mutation',()=>{
 let p=m.editClip(one(),'c',{start:2,end:8,speed:2});
 p=m.setTextCue(p,'c',cue({start:1,end:2.6,text:'This is a very very long caption',style:{...m.TEXT_DEFAULT_STYLE,color:'#777777',background:'#888888',backgroundOpacity:.1}}));
 p=m.setTextCue(p,'c',cue({id:'q2',start:2.2,end:4}));p=m.setTextCue(p,'c',cue({id:'hidden',start:8.5,end:9}));
 const before=structuredClone(p),rows=m.captionAudit60(p),row=rows.find(r=>r.cueId==='q');
 assert.ok(Math.abs(row.duration-.3)<1e-9);assert.equal(row.start,0);for(const flag of ['Clipped by trim','Short display','Fast reading rate','Overlapping captions','Low nominal contrast','Background contrast depends on footage'])assert.ok(row.flags.includes(flag),flag);
 assert.equal(rows.find(r=>r.cueId==='hidden').visible,false);assert.deepEqual(p,before);
});

test('W60 nudges are playback-time bounded, preserve timed words and are no-op at clip edge',()=>{
 let p=m.editClip(one(),'c',{start:1,end:9,speed:2}),q=cue({start:2,end:4,language:'hi-IN'});q.words=m.estimateCaptionWords(q);p=m.setTextCue(p,'c',q);
 const shifted=m.shiftCaption60(p,'c','q',.5),a=shifted.clips[0].textCues[0];assert.equal(a.start,3);assert.equal(a.end,5);
 assert.deepEqual(a.words.map(w=>[w.start,w.end]),q.words.map(w=>[w.start+1,w.end+1]));
 const edge=m.shiftCaption60(shifted,'c','q',100);assert.equal(edge.clips[0].textCues[0].end,9);assert.equal(m.shiftCaption60(edge,'c','q',.5),edge);
 assert.throws(()=>m.shiftCaption60(p,'c','q',NaN));assert.throws(()=>m.shiftCaption60(m.editClip(p,'c',{start:3}),'c','q',.5));
});

test('W60 UTF-8 and BOM UTF-16 subtitles decode strictly and replacement cleans stale text tracker',()=>{
 const text='1\r\n00:00:01,000 --> 00:00:02,000\r\nनमस्ते दुनिया\r\n',le=Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')]),be=Buffer.from(le);be.swap16();
 for(const bytes of [Buffer.from(text,'utf8'),le,be])assert.equal(m.parseSubtitles(m.decodeSubtitleBytes60(bytes),'srt')[0].text,'नमस्ते दुनिया');
 assert.throws(()=>m.decodeSubtitleBytes60(new Uint8Array([0xc0,0xaf])));
 let p=m.setTextCue(one(),'c',cue());p=m.setClipTools(p,'c',{track:{points:[{time:1,x:.5,y:.5}],textId:'q',layerId:null,mask:false}});
 const result=m.importProjectCaptions(p,[{start:1,end:2,text:'New'}],()=> 'replacement');
 assert.equal(result.project.clips[0].effects42,undefined);assert.equal(p.clips[0].effects42.track.textId,'q');
});

test('W60 mixed-direction karaoke highlights the active line without inaccurate substring clipping',()=>{
 const draw=runInNewContext(script.slice(script.indexOf('function drawTimedText('),script.indexOf('let textOwner='))+';drawTimedText',{editorCore:m,clipSpeed:m.clipSpeed});
 const q=cue({text:'مرحبا world',language:'ar',style:{...m.TEXT_DEFAULT_STYLE,animation:'karaoke'}});q.words=m.estimateCaptionWords(q);
 const c=m.setTextCue(one(),'c',q).clips[0],calls=[],ctx={save(){},restore(){},measureText(s){return {width:s.length*5};},fillRect(){},fillText(s){calls.push([this.direction,this.fillStyle,s]);},beginPath(){throw Error('mixed bidi must not clip approximate ranges');}};
 draw(ctx,640,360,c,2,'caption');assert.ok(calls.some(a=>a[0]==='rtl'&&a[1]==='#ffe45c'&&a[2]===q.text));
});

test('W60 opt-in live caption announcements update only when text changes and preserve common language',()=>{
 const body=script.slice(script.indexOf('function updateCaptionLive60('),script.indexOf('function syncCaptionReview60('));
 let writes=0,value='';const live={lang:'',get textContent(){return value;},set textContent(x){writes++;value=x;}};
 const check={checked:true},fn=runInNewContext(body+';updateCaptionLive60',{$:id=>id==='captionLive60'?live:check});
 const c=m.setTextCue(one(),'c',cue({language:'hi-IN'})).clips[0];
 fn(c,1.2);assert.equal(value,c.textCues[0].text);assert.equal(live.lang,'hi-IN');assert.equal(writes,1);
 fn(c,1.3);assert.equal(writes,1);fn(c,5);assert.equal(value,'');assert.equal(writes,2);
 check.checked=false;fn(c,2);assert.equal(value,'');assert.equal(writes,2);
});
