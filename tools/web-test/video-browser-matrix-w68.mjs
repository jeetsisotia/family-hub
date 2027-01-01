// Run independent acceptance cases without treating missing browser binaries,
// oracle-only runs, unsupported capabilities or process timeouts as passes.
// Each case uses synthetic media only. No credentials or live site needed.
import {engineFor} from './video-browser-engines.mjs';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
export const GROUPS68=Object.freeze({
 smoke:[['release-w68'],['layout'],['service-worker-w69']],
 timeline:[['roll'],['roll','--w62'],['roll','--w64'],['motion'],['media-w61'],['recovery-w63'],['autosave-w90'],['gallery-w93'],['workspace-w91'],['looks-w93'],['compare-w93'],['notices-w94'],['jump-w94'],['accuracy-w95'],['light-w95'],['dissolve-w95'],['photos-w95'],['overlay-w95'],['colour-w96'],['fullhd-w99'],['ordered-w97'],['sound-w99'],['original-w99'],['fullhd-w99','--4k'],['presets-w112'],['song-w114','--short'],['song-w114','--long'],['export-screen-w115'],['speed-mix-w92','--wide'],['stills-w117'],['transitions-w119'],['sound-only-w120'],['editor-w121'],['stickers-w122'],['effects-w123'],['text-w124'],['home-w123'],['formats-w125'],['cover-w126'],['templates-w127'],['atonce-w128'],['frame-w129'],['path-w131'],['voice-w118'],['recent-w134'],['hide-w135'],['sounds-w136'],['phone-w144'],['picked-w146'],['long-w142','--plain'],['long-w142','--song']],
 audioText:[['audio'],['audio','--w59'],['text'],['text','--w57'],['text-w39'],['text-w39','--w60'],['transcript-w40']],
 effects:[['grade'],['auto-edit'],['smart-w41'],['effects-w42'],['effects-w42','--w58'],['mask-w43'],['repair-w44'],['layers'],['stall-recovery']],
 color:[['enhance-w45'],['restore-w46'],['color-w47'],['color-w48'],['color-w49'],['color-w50'],['basic-colour-w92']],
 export:[['export'],['export-w51'],['export-w54','--width=390'],['export-w54','--width=1280'],['export-w54','--slow'],['export-w55'],['format-w90'],['sync-w91'],['speed-mix-w92'],['breaks-w92']],
 offline:[['offline-w52'],['offline-w53'],['sequence'],['sequence','--speed'],['offline-dissolve'],['slow-device','--width=390'],['slow-device','--width=1280'],['offline-iphone-w86'],['reverse-w93'],['framing-w93','--shapes'],['framing-w93','--rest']]
});
// These fixtures can run one engine per job. A half passes only for the engine
// it was asked to run; the workflow must require both halves of every case.
export const SPLIT68=Object.freeze(['sequence','motion','offline-dissolve','export-w54','slow-device','compare-w93','notices-w94','jump-w94','accuracy-w95','light-w95','dissolve-w95','photos-w95','overlay-w95','colour-w96','fullhd-w99','original-w99','ordered-w97','sound-w99','reverse-w93','framing-w93','presets-w112','song-w114','export-screen-w115','speed-mix-w92','stills-w117','transitions-w119','sound-only-w120','editor-w121','stickers-w122','effects-w123','text-w124','home-w123','formats-w125','cover-w126','templates-w127','atonce-w128','frame-w129','path-w131','voice-w118','recent-w134','hide-w135','sounds-w136','phone-w144','picked-w146','long-w142']);
export function result68(caseName,result,engine=null){
 const output=String(result.stdout??'')+'\n'+String(result.stderr??'');
 const skips=output.split(/\r?\n/).filter(line=>/^SKIP\b/i.test(line));
 const failed=result.status!==0||!!result.error||result.signal!=null||/^FAIL\b/m.test(output)||/^OFFLINE ORACLE ONLY\b/m.test(output);
 const engines=['Chromium','WebKit'].filter(name=>output.split(/\r?\n/).some(line=>line.startsWith('PASS '+name+' ')));
 return {case:caseName,status:failed?'failed':skips.length||(engine?engines.join()!==engine:engines.length!==2)?'partial':'passed',engines,...(engine?{engine}:{}),exitCode:result.status,signal:result.signal??null,skips,error:result.error?.message??null};
}
// A job may run an indexed case or a bounded contiguous range. Ordinary
// local group runs still run every case. Reject invalid/empty selections.
export function selectCases68(group,selection='all'){
 if(!Object.hasOwn(GROUPS68,group))throw new Error('Select a matrix group: '+Object.keys(GROUPS68).join(', '));
 if(selection==='all')return GROUPS68[group];
 const invalid=()=>new Error('Invalid matrix case for '+group+': '+String(selection));
 if(typeof selection!=='string'||!/^(0|[1-9][0-9]*)(?:-(0|[1-9][0-9]*))?$/.test(selection))throw invalid();
 const [first,last]=selection.split('-').map(Number),end=last??first;
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(end)||first>end||end>=GROUPS68[group].length)throw invalid();
 return GROUPS68[group].slice(first,end+1);
}
// Stream fixture output and enforce a deadline even if a browser descendant
// keeps stdout/stderr open. spawnSync can remain blocked on inherited pipes
// after killing its immediate child (observed two hour-long macOS jobs).
// A browser is started in a group of its own, so stopping the case alone can
// leave it running beside the next one. On a macOS CI machine Safari's helpers
// belong to the system, not to the case; there, everything the case added is
// found by the folder the test browsers live in.
// The list has a limit of its own: the deadline below must never wait for it.
function processes93(){
 const out=spawnSync('ps',['-Ao','pid=,ppid=,command='],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:10000,killSignal:'SIGKILL'}).stdout??'';
 return [...out.matchAll(/^ *(\d+) +(\d+) +(.*)$/gm)].map(m=>({pid:+m[1],ppid:+m[2],browser:/[/\\]ms-playwright[/\\]/.test(m[3])}));
}
function leftovers93(root,before){
 const all=processes93(),found=new Set([root]);
 for(let size=0;size!==found.size;){size=found.size;for(const p of all)if(found.has(p.ppid))found.add(p.pid);}
 if(process.platform==='darwin'&&process.env.CI)for(const p of all)if(p.browser&&!before.has(p.pid))found.add(p.pid);
 found.delete(root);return [...found];
}
export function runFixture68(command,args,{timeout=300000,maxBuffer=10*1024*1024,relay=true}={}){
 return new Promise(resolve=>{
  const before=new Set(process.platform==='win32'?[]:processes93().map(p=>p.pid));
  const group=process.platform!=='win32';
  const child=spawn(command,args,{detached:group,stdio:['ignore','pipe','pipe']});
  const buffers={stdout:[],stderr:[]},sizes={stdout:0,stderr:0};
  let done=false,timer;
  const finish=(status,signal,error)=>{
   if(done)return;done=true;clearTimeout(timer);
   resolve({status,signal,error,stdout:Buffer.concat(buffers.stdout).toString('utf8'),stderr:Buffer.concat(buffers.stderr).toString('utf8')});
  };
  const stop=error=>{
   if(done)return;
   // Kill the fixture's process group, not unrelated browser processes. Close
   // our own pipe handles even if a reparented descendant escaped the group.
   const left=group&&child.pid?leftovers93(child.pid,before):[];
   try{if(group&&child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{try{child.kill('SIGKILL');}catch{}}
   for(const pid of left)try{process.kill(pid,'SIGKILL');}catch{}
   if(relay)console.log('STOPPED '+args.join(' ')+' with '+left.length+' other processes: '+error.message);
   child.stdout?.destroy();child.stderr?.destroy();child.unref();
   finish(null,'SIGKILL',error);
  };
  for(const key of ['stdout','stderr'])child[key]?.on('data',chunk=>{
   if(done)return;
   sizes[key]+=chunk.length;
   if(sizes[key]>maxBuffer){stop(Error('Fixture '+key+' exceeded its output limit.'));return;}
   buffers[key].push(chunk);if(relay)process[key].write(chunk);
  });
  child.once('error',e=>{child.stdout?.destroy();child.stderr?.destroy();finish(null,null,e);});
  child.once('close',(code,signal)=>finish(code,signal,null));
  timer=setTimeout(()=>stop(Error('Fixture deadline exceeded ('+timeout+' ms).')),timeout);
 });
}
async function main(){
 const group=process.argv[2],selection=process.argv[3]??'all';
 let cases,engine;
 try{cases=selectCases68(group,selection);engine=engineFor(process.argv[4]);if(engine&&cases.some(([name])=>!SPLIT68.includes(name)))throw new Error('This case has no single-engine half: '+selection);}catch(e){console.error(e.message);process.exitCode=2;return;}
 if(engine)process.env.VIDEO_ENGINE=engine.toLowerCase();else delete process.env.VIDEO_ENGINE;
 const outcomes=[];
 for(const [name,...args] of cases){
  const label=[name,...args].join(' ');console.log('\n=== '+label+' ===');
  const started=performance.now();
  // A Mac draws and saves 195 seconds in 5 to 6.5 minutes (run 53115634842).
  const result=await runFixture68(process.execPath,['--import',new URL('browser-webkit-watchdog.mjs',import.meta.url).href,fileURLToPath(new URL('browser-video-studio-'+name+'.mjs',import.meta.url)),...args],{timeout:['export-w54','long-w142'].includes(name)?600000:300000});
  const outcome={...result68(label,result,engine),elapsedMs:Math.round(performance.now()-started)};
  outcomes.push(outcome);console.log('CASE',JSON.stringify(outcome));
 }
 const report={group,selection,...(engine?{engine}:{}),outcomes};
 if(process.env.VIDEO_MATRIX_REPORT)writeFileSync(process.env.VIDEO_MATRIX_REPORT,JSON.stringify(report,null,2)+'\n');
 const failed=outcomes.filter(o=>o.status==='failed').length,partial=outcomes.filter(o=>o.status==='partial').length;
 console.log('MATRIX RESULTS',JSON.stringify({group,passed:outcomes.length-failed-partial,partial,failed}));
 // Partial coverage is a release gap, not a green full-coverage result.
 if(failed||partial)process.exitCode=1;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
