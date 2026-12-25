// Loaded by the release matrix before each browser suite. On Linux it asks
// every WebKit page a trivial question every 5 s. If a page stays silent for
// 10 s it records what the web process is doing, once per page. It observes
// only: no retry, no click, no changed deadline, no effect on pass or fail.
import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {execFile} from 'node:child_process';
const run=(command,args)=>new Promise(resolve=>execFile(command,args,{timeout:25000,maxBuffer:8*1024*1024},(error,out)=>resolve(out||(error?command+' unavailable: '+String(error.message).slice(0,160):''))));
const text=path=>{try{return readFileSync(path,'utf8').trim();}catch(e){return e.code;}};
export function webProcesses(match=/WebProces/){
 return readdirSync('/proc').filter(n=>/^\d+$/.test(n)&&match.test(text('/proc/'+n+'/comm'))).map(Number);
}
export async function processEvidence(pid){
 const threads=[];for(const tid of readdirSync('/proc/'+pid+'/task'))threads.push(tid+' '+text('/proc/'+pid+'/task/'+tid+'/comm')+' '+(text('/proc/'+pid+'/task/'+tid+'/status').match(/^State:\s*(.*)$/m)?.[1]??'?')+' '+text('/proc/'+pid+'/task/'+tid+'/wchan'));
 const stacks=await run('sudo',['-n','gdb','-p',String(pid),'-batch','-nx','-ex','set pagination off','-ex','echo MAIN THREAD\\n','-ex','thread apply 1 bt 60','-ex','echo OTHER THREADS\\n','-ex','thread apply all bt 40']);
 return 'threads:\n'+threads.join('\n')+'\nstacks:\n'+stacks.split('\n').filter(l=>/^(Thread|#|MAIN|OTHER)|unavailable/.test(l)).slice(0,1500).join('\n');
}
const watched=new WeakSet();
export function watchPage(page,{every=5000,silent=10000,inspect=async()=>(await Promise.all(webProcesses().map(async p=>'pid '+p+' '+await processEvidence(p)))).join('\n'),log=console.error}={}){
 if(watched.has(page))return page;watched.add(page);
 let stopped=false,timer=null;const stop=()=>{stopped=true;clearTimeout(timer);};
 const ask=async()=>{
  if(stopped||page.isClosed())return;
  let answered=false,outcome='';const started=Date.now(),reply=page.evaluate(()=>1).then(()=>{outcome='page answered';},e=>{outcome='page gave no answer: '+String(e.message).split('\n')[0];}).finally(()=>{answered=true;});
  const pause=ms=>new Promise(r=>{timer=setTimeout(r,ms);timer.unref();});
  await Promise.race([reply,pause(silent)]);
  // A suite blocks this process while ffmpeg runs. Let a waiting answer in first.
  if(!answered)await Promise.race([reply,pause(1000)]);
  if(!answered&&!stopped&&!page.isClosed()){
   log('WEBKIT STALL no answer for '+(Date.now()-started)+' ms\n'+await inspect().catch(e=>'inspection failed: '+e.message));
   await Promise.race([reply,new Promise(r=>page.once('close',r))]);
   log('WEBKIT STALL '+(outcome||'page closed without an answer')+' after '+(Date.now()-started)+' ms');return stop();
  }
  timer=setTimeout(()=>void ask(),every);timer.unref();
 };
 page.once('close',stop);timer=setTimeout(()=>void ask(),every);timer.unref();return page;
}
if(process.platform==='linux'&&process.env.VIDEO_WEBKIT_WATCHDOG==='1'){
 const {webkit}=createRequire(import.meta.url)('playwright'),launch=webkit.launch.bind(webkit);
 webkit.launch=async(...args)=>{
  const browser=await launch(...args),newPage=browser.newPage.bind(browser),newContext=browser.newContext.bind(browser);
  browser.newPage=async(...a)=>watchPage(await newPage(...a));
  browser.newContext=async(...a)=>{const context=await newContext(...a);context.on('page',page=>watchPage(page));return context;};
  return browser;
 };
}
