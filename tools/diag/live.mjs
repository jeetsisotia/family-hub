// How often does a live recording in Safari's engine refuse at the start, and what stalls?
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {spawnSync,execSync} from 'node:child_process';import {loadavg} from 'node:os';
const pw=createRequire(process.cwd()+'/x.js')('playwright'),srv=createServer(async(q,r)=>{try{const n=q.url.split('?')[0].slice(1),b=await readFile('web/'+n);r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});await new Promise(k=>srv.listen(0,'127.0.0.1',k));
spawnSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','testsrc2=s=360x640:r=30:d=2','-f','lavfi','-i','sine=f=440:r=48000:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest','live.mp4']);
setTimeout(()=>{console.log('LIVE stopped, out of time');process.exit(1);},+process.env.LIMIT||420000).unref();
const b=await pw.webkit.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let bad=0;const N=+process.env.N||16;
for(let i=1;i<=N;i++){const p=await b.newPage({viewport:{width:390,height:844}});
 await p.addInitScript(()=>{if(typeof VideoEncoder==='function')VideoEncoder.isConfigSupported=async c=>({supported:false,config:c});
  const log=window.__log=[];let raf=performance.now(),tick=raf;const f=()=>{const n=performance.now();if(window.__on&&n-raf>90)log.push('page drew nothing for '+Math.round(n-raf)+' ms at '+Math.round(n-window.__on));raf=n;requestAnimationFrame(f);};requestAnimationFrame(f);
  setInterval(()=>{const n=performance.now();if(window.__on&&n-tick>90)log.push('page asleep for '+Math.round(n-tick)+' ms at '+Math.round(n-window.__on));tick=n;},10);
  const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){if(window.__on)log.push('play at '+Math.round(performance.now()-window.__on));for(const e of ['playing','waiting','seeked'])this.addEventListener(e,()=>window.__on&&log.push(e+' at '+Math.round(performance.now()-window.__on)+' position '+this.currentTime.toFixed(3)),{once:true});return play.call(this);};});
 await p.goto('http://127.0.0.1:'+srv.address().port+'/video-studio.html');await p.locator('#files').setInputFiles('live.mp4');await p.waitForFunction(()=>document.querySelectorAll('#clips li').length===1&&!document.querySelector('#editor').disabled);
 await p.evaluate(()=>{for(const [k,v] of [['exportProfile','compact'],['exportFormat51','mp4']]){const e=document.getElementById(k);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));}});await p.waitForFunction(()=>!document.querySelector('#export').disabled);
 await p.evaluate(()=>{window.__on=performance.now();document.querySelector('#export').click();});
 await p.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:30000}).catch(()=>{});
 const o=await p.evaluate(()=>({ok:!document.querySelector('#download').closest('[hidden]'),said:document.querySelector('#status').textContent.slice(0,150),took:Math.round(performance.now()-window.__on),log:window.__log.slice(0,14)}));if(!o.ok)bad++;
 console.log('LIVE',i,o.ok?'saved':'REFUSED',o.took+' ms','load',loadavg()[0].toFixed(1),o.ok?'':o.said,'|',o.log.join('; '));
 if(!o.ok)console.log('LIVE busiest',execSync("ps -Ao pcpu,etime,comm -r | sed -n 2,6p").toString().replace(/\s+/g,' ').slice(0,420));
 await p.close();}
console.log('LIVE refused',bad,'of',N);process.exit(0);
