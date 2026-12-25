limit(){ perl -e 'alarm shift; exec @ARGV' "$@"; echo "END exit $?"; }
cp diag/tools/diag/probe.mjs ./zzprobe.mjs
for k in 1 2; do limit 120 node zzprobe.mjs 2>&1 | cut -c1-600; pkill -9 -f ms-playwright; done
node -e '
const fs=require("fs"),f="tools/web-test/browser-video-studio-breaks-w92.mjs";let s=fs.readFileSync(f,"utf8");
const a="await start(page);await page.waitForFunction(()=>document.querySelector(\"#progress\").value>.2);".replace(/"/g,"\x27");
if(!s.includes(a))throw Error("anchor");
s=s.replaceAll(a,"await start(page);await page.waitForFunction(()=>document.querySelector(\x27#progress\x27).value>.2,null,{timeout:15000}).catch(async e=>{for(let k=0;k<2;k++){console.log(\x27STATE\x27,JSON.stringify(await page.evaluate(async()=>{let raf=0;const t=performance.now();while(performance.now()-t<500){await Promise.race([new Promise(r=>requestAnimationFrame(()=>{raf++;r();})),new Promise(r=>setTimeout(r,100))]);}return {status:document.querySelector(\x27#status\x27).textContent,progress:document.querySelector(\x27#progress\x27).value,panel:document.querySelector(\x27#export-panel\x27).hidden,hidden:document.hidden,raf,videos:[...document.querySelectorAll(\x27video\x27)].map(v=>[v.id,v.currentTime,v.duration,v.readyState,v.networkState,v.paused,v.muted,v.seeking,v.playbackRate,v.error?.message])};})));await page.waitForTimeout(1500);}throw e;});");
fs.writeFileSync("tools/web-test/zz.mjs",s);'
for k in 1 2 3 4 5; do echo "== breaks $k"; VIDEO_ENGINE=webkit limit 110 node tools/web-test/zz.mjs 2>&1 | grep -E "PASS|FAIL|STATE|rror|END" | cut -c1-900; pkill -9 -f ms-playwright; done
