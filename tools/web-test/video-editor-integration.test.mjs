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
 assert.match(html,/No fixed import byte or duration quota/);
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
