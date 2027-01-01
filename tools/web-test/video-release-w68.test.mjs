import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as core from '../../web/video-editor-core.mjs';
const root=new URL('../../web/',import.meta.url);
const read=name=>readFile(new URL(name,root),'utf8');
const script=await read('video-studio.mjs'),html=await read('video-studio.html'),sw=await read('sw.js');
test('W68 all editor assets are in the service worker allowlist and local module graph',async()=>{
 const assets=(await readdir(root)).filter(n=>/^video-.*\.(mjs|css|html|webmanifest)$/.test(n));
 const shell=JSON.parse(sw.match(/const SHELL = (\[.*?\]);/)?.[1]);
 for(const asset of assets)assert.equal(shell.filter(s=>s===asset).length,1,'shell '+asset);
 for(const asset of assets.filter(n=>n.endsWith('.mjs'))){
   const text=await read(asset);
   for(const match of text.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bnew URL\(\s*)['"]\.\/(video-[^'"]+\.mjs)['"]/g))assert.ok(assets.includes(match[1]),asset+' depends on '+match[1]);
 }
 for(const match of html.matchAll(/(?:src|href)="\.\/(video-[^"]+)"/g))assert.ok(assets.includes(match[1])||/\.(webmanifest|png)$/.test(match[1])&&shell.includes(match[1]),match[1]);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'unique HTML IDs');
 for(const match of html.matchAll(/(?:aria-controls|aria-describedby|aria-labelledby|for)="([^"]+)"/g))for(const id of match[1].split(/\s+/))assert.ok(ids.includes(id),'missing ID '+id);
});
test('W68 invalid export settings are fail-closed and capability re-probes when repaired',()=>{
 const recorder={isTypeSupported:mime=>mime.includes('webm')};
 let invalid=true;
 const ctx={window:{MediaRecorder:recorder,AudioContext:function(){}},MediaRecorder:recorder,canvas:{captureStream(){}},readExportSettings51(){if(invalid)throw new Error('Invalid bitrate');return {format:'webm',fps:30};},editorCore:core};
 runInNewContext(script.slice(script.indexOf('function exportSupport(){'),script.indexOf('function exportChoice(){')),ctx);
 assert.equal(ctx.exportSupport(),null);invalid=false;assert.match(ctx.exportSupport(),/^video\/webm/);
});
test('W68 foreground export availability refresh restores controls and retains inspector form values',()=>{
 const elements={export:{},exportHint:{},title:{value:'unsaved input'}},owner={clips:[{}]},calls=[];
 const ctx={setButtonText88:(el,text)=>{el.textContent=text;},$:id=>elements[id],project:()=>owner,busy:()=>false,loading:false,previewReady:true,hidden:true,exportIssue51:'Keep the editor in the foreground to export.',editorCore:{hasAudioEdits:()=>false,audioExportPlan(){}},exportChoice:()=>ctx.hidden?null:{mode:'original'},syncExport51:(choice,blocked)=>calls.push([choice,blocked])};
 runInNewContext(script.slice(script.indexOf('function syncExportAvailability68('),script.indexOf('function sync(){')),ctx);
 ctx.syncExportAvailability68();assert.equal(elements.export.disabled,true);assert.equal(elements.exportHint.hidden,false);
 ctx.hidden=false;ctx.syncExportAvailability68();assert.equal(elements.export.disabled,false);assert.equal(elements.export.textContent,'Save original');assert.equal(elements.exportHint.hidden,true);
 assert.equal(elements.title.value,'unsaved input');assert.equal(calls.length,2);
 assert.match(script,/visibilitychange[^\n]+syncExportAvailability68\(\)/);
});
test('W68 compatibility matrix lists every browser suite and distinguishes skip/failure/timeout from pass',async()=>{
 const {GROUPS68,result68}=await import('./video-browser-matrix-w68.mjs');
 const files=(await readdir(new URL('./',import.meta.url))).filter(n=>/^browser-video-studio-.*\.mjs$/.test(n)).sort();
 const covered=[...new Set(Object.values(GROUPS68).flat().map(([name])=>'browser-video-studio-'+name+'.mjs'))].sort();
 assert.deepEqual(covered,files);
 assert.ok(Object.values(GROUPS68).flat().every(args=>!args.includes('--oracle-only')&&!args.includes('--system-chromium')));
 assert.equal(result68('good',{status:0,stdout:'PASS Chromium 390\nPASS WebKit 390'}).status,'passed');
 assert.equal(result68('missing engine',{status:0,stdout:'PASS Chromium 390'}).status,'partial');
 assert.equal(result68('skip',{status:0,stdout:'PASS Chromium 390\nSKIP WebKit unsupported'}).status,'partial');
 assert.equal(result68('bad',{status:0,stderr:'FAIL WebKit'}).status,'failed');
 assert.equal(result68('no browser',{status:1,stderr:'browser executable missing'}).status,'failed');
 assert.equal(result68('timeout',{status:null,signal:'SIGTERM',error:Error('timeout')}).status,'failed');
 assert.equal(result68('oracle',{status:0,stdout:'OFFLINE ORACLE ONLY — no browser or release acceptance'}).status,'failed');
});

test('W68 changing a shared browser diagnostic helper triggers release checks',async()=>{
 const workflow=await readFile(new URL('../../.github/workflows/video-export-w55.yml',import.meta.url),'utf8');
 for(const event of ['push','pull_request']){
   const block=workflow.match(new RegExp('^  '+event+':\\n((?:    .*\\n|\\n)+)','m'))?.[1];
   assert.ok(block,event+' event exists');
   for(const helper of ['browser-webkit-watchdog.mjs','browser-stall-evidence.mjs']){
     assert.ok(block.includes("- 'tools/web-test/"+helper+"'"),event+' includes '+helper);
   }
 }
});

test('W68 CI partitions cover every fixture exactly once and reject invalid case selections',async()=>{
 const {GROUPS68,SPLIT68,result68,selectCases68}=await import('./video-browser-matrix-w68.mjs'),{selectedEngines}=await import('./video-browser-engines.mjs');
 const workflow=await readFile(new URL('../../.github/workflows/video-export-w55.yml',import.meta.url),'utf8');
 const entries=[...workflow.matchAll(/\{group: ([^,]+), os: ([^,]+), case: '([^']+)'(?:, engine: ([a-z]+))?\}/g)].map(m=>({group:m[1],os:m[2],index:m[3],engine:m[4]}));
 assert.equal(entries.length,39);assert.equal(entries.length,[...workflow.matchAll(/^\s+- \{group:/gm)].length);
 for(const group of Object.keys(GROUPS68)){
   assert.deepEqual(selectCases68(group),GROUPS68[group]);
   if(group==='smoke')continue; // separate mandatory smoke job
   // Every case must run exactly once in EACH engine, in one job or in two halves.
   for(const engine of ['chromium','webkit']){
     const parts=entries.filter(e=>e.group===group&&(!e.engine||e.engine===engine)).flatMap(e=>selectCases68(group,e.index)).map(c=>c.join(' '));
     assert.deepEqual(parts.sort(),GROUPS68[group].map(c=>c.join(' ')).sort(),group+' '+engine);
   }
 }
 for(const e of entries.filter(e=>e.engine)){
   assert.equal(e.os,{chromium:'ubuntu-24.04',webkit:'macos-26-intel'}[e.engine]);
   for(const [name] of selectCases68(e.group,e.index)){assert.ok(SPLIT68.includes(name),name);assert.match(await readFile(new URL('browser-video-studio-'+name+'.mjs',import.meta.url),'utf8'),/of [^\n]*selectedEngines\(\[\['Chromium',chromium\],\['WebKit',webkit\]\]\)/,name);}
 }
 // A half never passes for the wrong browser, for none, or with a skip.
 assert.equal(result68('half',{status:0,stdout:'PASS Chromium 390'},'Chromium').status,'passed');
 for(const stdout of ['PASS WebKit 390','','PASS Chromium 390\nPASS WebKit 390','PASS Chromium 390\nSKIP Chromium 1280'])assert.equal(result68('half',{status:0,stdout},'Chromium').status,'partial');
 assert.throws(()=>selectedEngines([],'safari'),/Unknown/);assert.equal(selectedEngines([['Chromium'],['WebKit']],'').length,2);assert.deepEqual(selectedEngines([['Chromium'],['WebKit']],'webkit'),[['WebKit']]);
 // Both disk-export viewports and the forced slow device stay mandatory.
 assert.deepEqual(GROUPS68.export.filter(([name])=>name==='export-w54').map(([,arg])=>arg),['--width=390','--width=1280','--slow']);
 // A video over three minutes, without and with a song, in both engines.
 assert.deepEqual(GROUPS68.timeline.filter(([name])=>name==='long-w142').map(([,arg])=>arg),['--plain','--song']);
 for(const invalid of ['', 'x','-1','01','7','NaN','0.5','2-1','0-7','0-','00-1','0-1-2','0-9007199254740992',null,0])assert.throws(()=>selectCases68('audioText',invalid));
 assert.deepEqual(selectCases68('offline','0-1'),GROUPS68.offline.slice(0,2));
 assert.throws(()=>selectCases68('unknown','all'));
 assert.match(workflow,/node tools\/web-test\/video-browser-matrix-w68\.mjs "\$\{\{ matrix\.group \}\}" "\$\{\{ matrix\.case \}\}" "\$\{\{ matrix\.engine \}\}"/);
 assert.match(workflow,/run: bash tools\/web-test\/video-ci-ffmpeg-macos\.sh fetch native-tools/);
 assert.match(workflow,/FFMPEG_SHA256: \$\{\{ needs\.native-tools\.outputs\.ffmpeg \}\}\n\s+FFPROBE_SHA256: \$\{\{ needs\.native-tools\.outputs\.ffprobe \}\}\n\s+run: bash tools\/web-test\/video-ci-ffmpeg-macos\.sh install /);
 assert.match(workflow,/\n  browser:\n    needs: \[native-tools\]\n/);
 // A broken download is fetched again, twice at most; the strict install follows, without a way around it.
 {const steps=workflow.slice(workflow.indexOf('\n  browser:\n'),workflow.indexOf('\n  release-gate:'));
  assert.equal(steps.match(/actions\/download-artifact@/g).length,3);assert.equal(steps.match(/continue-on-error: true\n\s+uses: actions\/download-artifact@/g).length,2);assert.equal(steps.match(/continue-on-error/g).length,2);
  assert.ok(steps.lastIndexOf('download-artifact@')<steps.indexOf('Install signature-verified native fixture tools'));
  assert.match(steps,/- if: runner\.os == 'macOS' && runner\.arch == 'X64'\n\s+name: Install signature-verified native fixture tools/);}
 assert.match(workflow,/brew install --force-bottle ffmpeg/);
 assert.match(workflow,/browser-smoke:[\s\S]*?runs-on: ubuntu-24\.04/);
 // WebKit records only on macOS: no native WebKit case may move to Linux.
 assert.ok(entries.filter(e=>['timeline','export','offline'].includes(e.group)&&e.engine!=='chromium').every(e=>e.os==='macos-26-intel'));
 // Native runner mode must not reduce case coverage or affect Linux jobs.
 assert.match(workflow,/VIDEO_NATIVE_HEADED: '0'/);
 for(const group of ['timeline','offline','export'])for(const [name] of GROUPS68[group]){
   const source=await readFile(new URL('browser-video-studio-'+name+'.mjs',import.meta.url),'utf8');
   assert.match(source,/headless:process\.env\.VIDEO_NATIVE_HEADED!=='1'/,name);
 }
 assert.match(workflow,/needs: \[regression, browser-smoke, browser\]/);
 // The deployment's own list runs without ffmpeg, before it is installed.
 assert.ok(workflow.indexOf('Check the web app as the deployment does')>0&&workflow.indexOf('Check the web app as the deployment does')<workflow.indexOf('install -y ffmpeg'));
 assert.match(workflow,/test "\$MATRIX" = success/);
});


test('W68 fixture deadlines stop even when descendants retain the output pipes',async()=>{
 const {runFixture68,result68}=await import('./video-browser-matrix-w68.mjs');
 const normal=await runFixture68(process.execPath,['-e','console.log("PASS Chromium 390");console.log("PASS WebKit 390")'],{timeout:5000,relay:false});
 assert.equal(result68('normal',normal).status,'passed');
 const started=performance.now();
 const stalled=await runFixture68(process.execPath,['-e','const {spawn}=require("node:child_process");spawn(process.execPath,["-e","setTimeout(()=>{},8000)"],{stdio:"inherit"}).unref();console.log("fixture started");process.exit(0)'],{timeout:500,relay:false});
 assert.equal(result68('stalled',stalled).status,'failed');assert.match(stalled.error.message,/deadline exceeded/);assert.match(stalled.stdout,/fixture started/);
 assert.ok(performance.now()-started<5000,'descendant pipe must not block the release matrix');
 // A browser runs in a group of its own. It must not go on beside the next case.
 const apart=await runFixture68(process.execPath,['-e','const {spawn}=require("node:child_process");const c=spawn(process.execPath,["-e","setTimeout(()=>{},20000)"],{detached:true,stdio:"ignore"});console.log("apart "+c.pid);setTimeout(()=>{},20000)'],{timeout:700,relay:false});
 const pid=Number(/apart (\d+)/.exec(apart.stdout)[1]);assert.equal(apart.signal,'SIGKILL');
 let alive=true;for(let i=0;i<40&&alive;i++){try{process.kill(pid,0);const state=process.platform==='linux'?readFileSync('/proc/'+pid+'/stat','utf8'):'';alive=!/\) Z /.test(state);}catch{alive=false;}if(alive)await new Promise(r=>setTimeout(r,50));}
 assert.equal(alive,false,'the separate process was stopped too');
 const noisy=await runFixture68(process.execPath,['-e','console.log("x".repeat(10000))'],{timeout:5000,maxBuffer:1024,relay:false});
 assert.match(noisy.error.message,/output limit/);assert.equal(result68('noisy',noisy).status,'failed');
});
test('W88 a button keeps its text node when its words change or stay the same, so Safari keeps the click',()=>{
 const at=script.indexOf('function setButtonText88('),ctx={};runInNewContext(script.slice(at,script.indexOf('\n}',at)+2)+'\nthis.set=setButtonText88;',ctx);
 const node={nodeType:3,nextSibling:null,data:'Export clip'},el={firstChild:node,set textContent(v){throw Error('replaced the pressed text');}};
 ctx.set(el,'Export clip');ctx.set(el,'Export project');assert.equal(el.firstChild,node);assert.equal(node.data,'Export project');
 const empty={firstChild:null,textContent:''};ctx.set(empty,'Play');assert.equal(empty.textContent,'Play');
 assert.doesNotMatch(script,/\$\('(export|play|translateRun)'\)\.textContent=/);
});

test('W89 WebKit clip joining uses the production export route, Chromium the recorder alone, with one set of file checks',async()=>{
 const text=await readFile(new URL('./browser-video-studio-sequence.mjs',import.meta.url),'utf8'),body=text.slice(text.indexOf('async function browserCheck('));
 assert.ok(body.includes("production=name==='WebKit',button=production||speedCase;bridged=!button;"));
 assert.ok(body.includes("if(button){\n      assert.equal(await page.locator('#fixtureSequence').count(),0,'the editor must be unmodified');\n      await page.locator('#export').click();"));
 assert.ok(text.includes("dataset.route==='production'\n      ?await renderExport82(")&&text.includes(':await recordSequence(plan,mime,'));
 assert.ok(body.includes("if(production)await page.locator('#fixtureSequence').evaluate(el=>{el.dataset.route='production';});"));
 assert.equal(body.split('verifySequence(path)').length,2,'one unconditional check of the saved file');
 assert.ok(body.includes('\n    const evidence=verifySequence(path);\n'));
 assert.ok(text.includes('is NOT proof of native Safari real-time'));
 // The button people press reaches the same function.
 assert.match(script.slice(script.indexOf("$('export').onclick=async()=>{"),script.indexOf("$('cancel').onclick=")),/await \(typeof exportThroughBreaks92==='function'\?exportThroughBreaks92:renderExport82\)\(typeof exportProject115==='function'\?exportProject115\(\):project\(\),/);
 assert.match(script.slice(script.indexOf('async function exportThroughBreaks92(')),/^[\s\S]{0,1500}return await renderExport82\(p,plan,mime,attempt\.signal,onProgress\);/);
});
