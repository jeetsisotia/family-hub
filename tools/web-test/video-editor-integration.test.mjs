import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=name=>readFileSync(new URL('../../web/'+name,import.meta.url),'utf8');
test('standalone page has unique controls, local assets and direct separate destination',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 for(const m of script.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'Missing element '+m[1]);
 assert.match(html,/src="\.\/video-studio\.mjs"/);
 assert.match(html,/href="\.\/video-studio\.css"/);
 assert.match(file('local-studio.mjs'),/href="\.\/video-studio\.html"/);
 assert.match(file('local-studio.mjs'),/mountLocalMedia\(container\)/);
 assert.doesNotMatch(html,/https?:\/\//);
});
test('static service worker recognizes standalone page without caching selected media',()=>{
 const sw=file('sw.js');
 for(const asset of ['video-studio.html','video-studio.css','video-editor-core.mjs','video-studio.mjs'])
  assert.match(sw,new RegExp('"'+asset.replaceAll('.','\\.')+'"'));
 assert.match(sw,/studioNavigation \? studioUrl.href/);
 assert.match(sw,/!navigation && !studioNavigation && !shellUrls\.has\(url.href\)/);
 assert.match(sw,/url.origin !== location.origin/);
});
test('editor keeps original data out of persistent storage and network calls',()=>{
 const source=file('video-studio.mjs');
 assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB)\b/);
 assert.match(source,/pagehide',clear/);
 assert.match(source,/URL\.revokeObjectURL\(s.url\)/);
 assert.match(source,/exportAbort\?\.abort\(\)/);
});

test('manual grade controls have unique labels and use one renderer for preview/export',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 for(const key of ['exposure','highlights','shadows','whites','blacks','warmth','tint','vibrance']){
  assert.match(html,new RegExp('id="'+key+'" type="range" min="-100" max="100"'));
  assert.match(html,new RegExp('id="'+key+'Value"'));
 }
 assert.match(script,/applyTone\(image.data,clip.grade\)/);assert.match(script,/drawFrame\(player,canvas,c\)/);
 assert.match(script,/drawFrame\(video,out,plan.clip\)/);assert.match(script,/TONE_KEYS.some\(k=>clip.grade\[k\]\)/);
 assert.match(script,/\$\('tone'\).disabled=.*!canTone/);
 assert.match(script,/TONE_KEYS.some\(k=>c.grade\[k\]\)\?480:960/);
 assert.match(html,/Export with these adjustments is not yet available/);
});

test('inspector options control exactly one existing fieldset, preserve disabled states and handle stale HTML', async()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 const keys=['editor','grades','tone'];
 for(const key of keys)assert.match(html,new RegExp('data-panel="'+key+'" aria-controls="'+key+'"'));
 assert.match(html,/id="quick-panels"[^>]*hidden/);
 const init=script.slice(script.indexOf('function initInspector(){'),script.indexOf('\ninitInspector();'));
 assert.ok(init.startsWith('function initInspector(){'));
 const {runInNewContext}=await import('node:vm');
 const panels=keys.map((id,i)=>({id,hidden:false,disabled:i!==1}));
 const buttons=keys.map(panel=>({
   dataset:{panel},pressed:null,click:null,
   setAttribute(name,value){assert.equal(name,'aria-pressed');this.pressed=value;},
   addEventListener(name,fn){assert.equal(name,'click');this.click=fn;}
 }));
 const picker={hidden:true,querySelectorAll(){return buttons;}};
 const map=new Map([['quick-panels',picker],...panels.map(p=>[p.id,p])]);
 runInNewContext(init+'\ninitInspector();',{$:id=>map.get(id)});
 assert.equal(picker.hidden,false);
 assert.deepEqual(panels.map(p=>p.hidden),[false,true,true]);
 assert.deepEqual(buttons.map(b=>b.pressed),['true','false','false']);
 for(let i=1;i<3;i++){
   buttons[i].click();
   assert.deepEqual(panels.map(p=>p.hidden),keys.map((_,j)=>i!==j));
   assert.deepEqual(buttons.map(b=>b.pressed),keys.map((_,j)=>String(i===j)));
 }
 assert.deepEqual(panels.map(p=>p.disabled),[true,false,true]);
 assert.doesNotThrow(()=>runInNewContext(init+'\ninitInspector();',{$:()=>null}));
});
test('responsive source preserves safe areas, touch targets, landscape layout and explicit hidden state',()=>{
 const css=file('video-studio.css');
 assert.match(css,/safe-area-inset-top/);
 assert.match(css,/min-height:44px/);
 assert.match(css,/@media\(max-width:820px\)/);
 assert.match(css,/@media\(orientation:landscape\)/);
 assert.match(css,/\[hidden\]\s*\{\s*display:none!important/);
 assert.match(css,/#clips\s*\{[^}]*overflow-x:auto/);
 assert.match(css,/prefers-reduced-motion/);
});
test('header and independent editing column share responsive gutters and inspector cannot stretch timeline rows',()=>{
 const html=file('video-studio.html'),css=file('video-studio.css');
 assert.match(html,/<header class="top">\s*<div class="top-inner">/);
 assert.match(html,/<main class="workspace">\s*<div class="editing-column">[\s\S]*?<section class="viewer"[\s\S]*?<section class="timeline"[\s\S]*?<\/section>\s*<\/div>\s*<section class="controls"/);
 assert.match(css,/\.top-inner,\.workspace\s*\{[^}]*max-width:var\(--workspace-max\)[^}]*padding-inline:var\(--gutter\)/);
 assert.match(css,/\.editing-column\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)[^}]*gap:var\(--layout-gap\)/);
 assert.doesNotMatch(css,/grid-row:1\/span 2/);
 assert.match(css,/#preview\s*\{[^}]*width:100%;\s*height:100%;\s*object-fit:contain/);
 assert.match(css,/\.tool-group\s*\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test('unchanged copy chooses before encoder capability, edited export still gated, and share warns about metadata',()=>{
 const script=file('video-studio.mjs');
 const choose=script.slice(script.indexOf('function exportChoice(){'),script.indexOf('function sync(){'));
 assert.ok(choose.indexOf("mode:'original'")<choose.indexOf('exportSupport()'));
 assert.match(choose,/exportPlan\(p\)/);
 assert.match(script,/originalCopyFile\(project\(\),src\?\.file\)/);
 assert.match(script,/Original bytes and metadata retained, including location if present/);
 assert.match(script,/discardResult\(\);status\(errorText\(e\)\)/);
 assert.match(script,/navigator\.canShare/);
});

test('source import uses File references, no byte quota or read-all, and recorder rejects oversized chunks including final chunk',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 assert.match(html,/No fixed import byte, duration, source-count or clip-count quota/);
 assert.match(html,/temporary 100 MiB recording buffer/);
 assert.match(script,/validateFileSize\(file.size\)/);
 assert.match(script,/URL.createObjectURL\(file\)/);
 assert.doesNotMatch(script,/LIMITS\.(fileBytes|bytes)|file\.arrayBuffer\(/);
 const recorder=script.slice(script.indexOf('recorder.ondataavailable='),script.indexOf("const stopped=new Promise"));
 assert.ok(recorder.indexOf('advanceRecordingBytes')<recorder.indexOf('chunks.push'));
 assert.match(recorder,/recordingError=e;chunks.length=0;finishPlayback/);
 assert.match(script,/signalCheck\(signal\);if\(recordingError\)throw recordingError;\s*const type=recorder.mimeType/);
 assert.match(script,/acceptingChunks=false;chunks.length=0/);
});
test('import cancellation preserves completed clips and prior project, clear-race never resurrects discarded media',async()=>{
 const {runInNewContext}=await import('node:vm');
 const m=await import('../../web/video-editor-core.mjs');
 const script=file('video-studio.mjs');
 const source=script.slice(script.indexOf("$('files').onchange=async()=>{"),script.indexOf("$('play').onclick="));
 const prior=m.addClip(m.newProject(),{id:'old',name:'old.mp4',type:'video/mp4',size:1000,duration:10,width:320,height:180},'oldclip');
 async function simulate(clear,collision=false){
   let p=prior,sequence=0;const revoked=[],messages=[],sources=new Map([['old',{url:'url:old',file:{}}]]);
   let entered;const secondEntered=new Promise(resolve=>entered=resolve);
   const files=[{name:'first.mp4',size:1000,type:'video/mp4'},{name:'second.mp4',size:1000,type:'video/mp4'},{name:'third.mp4',size:1000,type:'video/mp4'}];
   const elements={files:{files,value:'chosen'},importProgress:{},cancelImport:{addEventListener(_,fn){this.click=fn;}}};
   const ctx={
     $:id=>elements[id],sources,project:()=>p,busy:()=>!!ctx.importAbort,previewStop(){},previewAbort:null,
     loading:false,previewReady:false,AbortController,generation:0,importAbort:null,selected:'oldclip',
     sync(){},status(s){messages.push(s);},uuid:()=>++sequence===1&&collision?'old':String(sequence),
     document:{createElement:()=>({duration:10,videoWidth:320,videoHeight:180})},
     URL:{createObjectURL:f=>'url:'+f.name,revokeObjectURL:u=>revoked.push(u)},
     loadVideo:async(_,url,signal)=>{
       if(url==='url:second.mp4'){entered();await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('cancel')),{once:true}));}
     },
     unload(){},validateFileSize:m.validateFileSize,mediaFileType:m.mediaFileType,validateSource:m.validateSource,addClip:m.addClip,
     signalCheck:s=>{if(s.aborted)throw new Error('cancel');},errorText:e=>e.message,
     commit:async(next,id)=>{p=next;ctx.selected=id;},choose:async()=>{}
   };
   runInNewContext(source,ctx);const job=elements.files.onchange();await secondEntered;
   if(clear){ctx.generation++;ctx.importAbort.abort();ctx.importAbort=null;for(const item of sources.values())revoked.push(item.url);sources.clear();p=m.newProject();}
   else elements.cancelImport.click();
   await job;
   assert.equal(ctx.importAbort,null);
   if(clear){assert.equal(p.clips.length,0);assert.equal(sources.size,0);}
   else if(collision){
     assert.equal(p.clips.length,1);assert.equal(p.clips[0].id,'oldclip');assert.equal(sources.size,1);
     assert.equal(sources.get('old').url,'url:old');assert.match(messages.at(-1),/Existing project unchanged/);
     assert.equal(revoked.includes('url:first.mp4'),false);
   }else{
     assert.equal(p.clips.length,2);assert.equal(p.clips[0].id,'oldclip');assert.equal(p.clips[1].source.name,'first.mp4');
     assert.equal(sources.size,2);assert.match(messages.at(-1),/Import cancelled. 1 clip/);
   }
   assert.ok(revoked.includes('url:second.mp4'));
   assert.equal(revoked.includes('url:third.mp4'),false);
 }
 await simulate(false);await simulate(true);await simulate(false,true);
});
test('source lifecycle is tied to retained history and manual clear retains current project',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 assert.match(script,/appendHistory\(history,cursor,next\)\);pruneSources\(\)/);
 assert.match(script,/unreferencedSourceIds\(history,sources.keys\(\)\)/);
 assert.match(script,/history=\[project\(\)\];cursor=0;pruneSources\(\);sync\(\)/);
 assert.match(html,/id="clearHistory"[^>]*disabled/);
 assert.match(html,/id="import-panel" hidden/);
 assert.doesNotMatch(script,/LIMITS\.(files|clips)/);
 assert.match(script,/if\(sources.has\(id\)\)throw new Error\('Source ID collision/);
 assert.match(script,/loadVideo\(probe,url,controller.signal,\$\('cancelImport'\)\?null:12000\)/);
});
