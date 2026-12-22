import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
const source={id:'s',name:'source.mp4',type:'video/mp4',size:100,duration:12,width:640,height:360};
function project(){
 let p=m.addClip(m.addClip(m.addClip(m.newProject(),source,'a'),{...source,id:'b-src'},'b'),{...source,id:'c-src'},'c');
 p=m.editClip(p,'a',{start:2,end:6,speed:.5});p=m.editClip(p,'b',{start:2,end:6,speed:2});return m.editClip(p,'c',{start:1,end:5});
}
test('W62 range-aware snapping picks the nearest legal cut and respects exact/excluded/empty boundaries',()=>{
 let p=m.newProject();for(let i=0;i<4;i++)p=m.addClip(p,{...source,id:'s'+i,duration:.2},'c'+i);
 const t=m.buildTimeline(p);
 assert.equal(m.snapTimelineBoundary62(t,.38,.25,{min:0,max:.25}),.2);
 assert.equal(m.snapTimelineBoundary62(t,.39,.25,{exclude:.4}),.2);
 assert.equal(m.snapTimelineBoundary62(t,.4,0),.4);
 assert.equal(m.snapTimelineBoundary62(t,.4,0,{exclude:.4}),null);
 assert.equal(m.snapTimelineBoundary62(t,0,.9,{min:1,max:2}),null);
 const cuts=t.segments.map(s=>s.projectStart).concat(t.duration);
 // Compare binary search to exhaustive reference over a deterministic grid.
 for(let k=0;k<90;k++)for(let j=0;j<20;j++){
   const time=(k-10)/80,tolerance=j/40,min=(j%5)/10,max=.3+j/30,exclude=cuts[k%cuts.length];
   const expected=cuts.filter(c=>c!==exclude&&c>=min&&c<=max&&Math.abs(c-time)<=tolerance).sort((a,b)=>Math.abs(a-time)-Math.abs(b-time)||a-b)[0]??null;
   assert.equal(m.snapTimelineBoundary62(t,time,tolerance,{min,max,exclude}),expected);
 }
});
test('W62 mixed-speed incoming and outgoing rolls preserve duration, other source edits and later cuts',()=>{
 const p=project(),t=m.buildTimeline(p),out=m.timelineHandleEdit62(p,'a','end','roll',.5);
 assert.equal(out.clips[0].end,6.25);assert.equal(out.clips[1].start,3);
 assert.equal(m.totalDuration(out),t.duration);assert.equal(out.clips[2],p.clips[2]);
 const same=m.timelineHandleEdit62(p,'b','start','roll',.5);assert.deepEqual(same,out);
 assert.equal(m.timelineHandleBounds62(p,'a','start','roll'),null);
 assert.equal(m.timelineHandleBounds62(p,'c','end','roll'),null);
 assert.throws(()=>m.timelineHandleEdit62(p,'a','start','roll',1));
 const clamp=m.timelineHandleEdit62(p,'b','start','roll',999);
 assert.equal(m.totalDuration(clamp),t.duration);assert.ok(m.clipDuration(clamp.clips[1])>=.1-1e-9);
 assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(out)).project,out);
});
test('W62 slip uses playback offsets, clamps to media, leaves source-timed edits attached and does not move any cut',()=>{
 const p=project(),cue={id:'q',kind:'caption',start:3,end:4,text:'test',style:{...m.TEXT_DEFAULT_STYLE}},withCue=m.setTextCue(p,'a',cue);
 const moved=m.timelineHandleEdit62(withCue,'a','end','slip',2);
 assert.equal(moved.clips[0].start,3);assert.equal(moved.clips[0].end,7);assert.deepEqual(moved.clips[0].textCues,withCue.clips[0].textCues);
 const intervals=x=>m.buildTimeline(x).segments.map(s=>[s.projectStart,s.projectEnd]);assert.deepEqual(intervals(moved),intervals(withCue));
 const clamped=m.timelineHandleEdit62(withCue,'a','start','slip',99);assert.equal(clamped.clips[0].end,12);assert.deepEqual(intervals(clamped),intervals(withCue));
 assert.equal(m.timelineHandleEdit62(clamped,'a','start','slip',2),clamped);
});
test('W62 ripple to playhead uses project time, respects minimum source/playback spans and preserves independent offsets',()=>{
 const p=project(),t=m.buildTimeline(p),inTrim=m.rippleToPlayhead62(p,'a','start',2);
 assert.equal(inTrim.clips[0].start,3);assert.equal(m.totalDuration(inTrim),t.duration-2);
 const outTrim=m.rippleToPlayhead62(p,'b','end',9);assert.equal(outTrim.clips[1].end,4);assert.equal(m.totalDuration(outTrim),t.duration-1);
 const min=m.rippleToPlayhead62(p,'a','end',0);assert.ok(m.clipDuration(min.clips[0])>=.1-1e-9);
 assert.throws(()=>m.rippleToPlayhead62(p,'b','end',2));
 const audio={id:'track',kind:'audio',source:{id:'wav',name:'voice.wav',type:'audio/wav',size:200,duration:4},start:0,end:4,speed:1,offset:6,volume:1,audio:{muted:false,fadeIn:0,fadeOut:0}};
 const withAudio={...p,audioTracks:[audio]};assert.equal(m.rippleToPlayhead62(withAudio,'a','start',2).audioTracks,withAudio.audioTracks);
});
test('W62 selection ranges always follow timeline order and reject missing clips',()=>{
 const p=project();assert.deepEqual(m.clipSelectionRange62(p,'c','a'),['a','b','c']);
 assert.deepEqual(m.clipSelectionRange62(p,'b','b'),['b']);assert.throws(()=>m.clipSelectionRange62(p,'a','missing'));
});
