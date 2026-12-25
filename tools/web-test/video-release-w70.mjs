// Local and browser release gates. No credentials, live traffic or deployment.
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {GROUPS68} from './video-browser-matrix-w68.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
process.chdir(root);
const args=new Set(process.argv.slice(2));
if([...args].some(a=>!['--local-only','--require-shell'].includes(a))){
 console.error('Usage: node tools/web-test/video-release-w70.mjs [--local-only] [--require-shell]');
 process.exit(2);
}
const results=[];
function record(name,status,detail){
 results.push({name,status,detail});console.log(status.toUpperCase(),name,detail);
}
function run(name,command,argv,timeout=180000){
 const p=spawnSync(command,argv,{encoding:'utf8',timeout,maxBuffer:20*1024*1024});
 const ok=p.status===0&&!p.error&&!p.signal;
 if(!ok){process.stdout.write(p.stdout??'');process.stderr.write(p.stderr??'');}
 const summary=(p.stdout??'').split(/\r?\n/).filter(l=>/^([ℹ#] (tests|pass|fail|skipped|cancelled)|MATRIX RESULTS|OFFLINE ORACLE ONLY|sara-web-v)/.test(l)).join('; ');
 record(name,ok?'passed':'failed',p.error?.message??(ok?summary||'exit 0':`exit ${p.status}, signal ${p.signal}`));
 return ok;
}
const node=process.execPath;
const scripts=readdirSync('tools/web-test').filter(f=>f.endsWith('.mjs')).map(f=>'tools/web-test/'+f);
const shipping=readdirSync('web').filter(f=>/\.(js|mjs)$/.test(f)).map(f=>'web/'+f);
let syntax=true;
for(const file of [...shipping,...scripts]){
 const p=spawnSync(node,['--check',file],{encoding:'utf8',timeout:10000});
 if(p.status!==0||p.error){syntax=false;console.error(file,p.error?.message??p.stderr);}
}
record('JavaScript syntax',syntax?'passed':'failed',`${shipping.length+scripts.length} files checked`);
run('Service worker integrity manifest',node,['tools/web-test/update-video-shell-w69.mjs']);
run('JavaScript regression',node,['--test',...scripts.filter(f=>f.endsWith('.test.mjs'))]);
run('Python regression',process.env.PYTHON??'python',['-m','unittest','discover','-s','tools/video','-p','test_*.py']);
for(const [caseName,...flags] of [['grade'],['auto-edit'],['sequence'],['sequence','--speed']]){
 run('Offline oracle '+[caseName,...flags].join(' '),node,['tools/web-test/browser-video-studio-'+caseName+'.mjs','--oracle-only',...flags]);
}
const list=JSON.parse(readFileSync('web/sw.js','utf8').match(/^const SHELL = (\[.*\]);$/m)[1]);
const missing=[...new Set(list.map(path=>path==='./'?'index.html':path.split('?')[0]))].filter(path=>!existsSync('web/'+path));
record('Complete parent static shell',missing.length?'blocked':'passed',missing.length?`${missing.length} shell paths absent in checkout`:`${list.length} manifest URLs have files`);
if(args.has('--local-only')){
 record('Chromium/WebKit browser matrix','not-run','Local-only mode; actual browser tests are separate release gates.');
}else{
 let available=true;
 try{
  const {chromium,webkit}=createRequire(import.meta.url)('playwright');
  for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
   try{const browser=await engine.launch({headless:true,timeout:15000});await browser.close();record(name+' launch','passed','Real browser process launched');}
   catch(e){available=false;record(name+' launch','blocked',String(e.message).split('\n')[0]);}
  }
 }catch(e){available=false;record('Playwright','blocked',String(e.message).split('\n')[0]);}
 if(available)for(const group of Object.keys(GROUPS68))run('Browser matrix '+group,node,['tools/web-test/video-browser-matrix-w68.mjs',group],3600000);
 else record('Chromium/WebKit browser matrix','blocked','Both browser engines must launch before full matrix.');
}
record('Production host and physical device acceptance','manual','See tools/video/README.md; not verified by local or emulated testing.');
const localOnly=args.has('--local-only');
const failure=results.some(r=>r.status==='failed'||(r.status==='blocked'&&(!localOnly||args.has('--require-shell'))));
const report={scope:localOnly?'local':'automated',passed:!failure,releaseApproved:false,results};
if(process.env.VIDEO_RELEASE_REPORT)writeFileSync(process.env.VIDEO_RELEASE_REPORT,JSON.stringify(report,null,2)+'\n');
console.log(failure?'RELEASE GATES INCOMPLETE':localOnly?'LOCAL GATES PASSED — full release checks pending':'AUTOMATED GATES PASSED — manual acceptance required');
if(failure)process.exitCode=1;
