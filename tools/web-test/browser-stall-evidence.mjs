// Evidence for intermittent WebKit stalls. Observes only: it never retries,
// clicks, extends a deadline or turns a failure into a pass.
export async function watchStalls(page){
 await page.addInitScript(()=>{
  const s=globalThis.__stall={maxGap:0,last:performance.now(),clicks:[]};
  setInterval(()=>{const n=performance.now();s.maxGap=Math.max(s.maxGap,n-s.last);s.last=n;},250);
  addEventListener('click',e=>{s.clicks.push({id:e.target?.id??'',trusted:e.isTrusted,at:Math.round(performance.now())});s.clicks.splice(0,s.clicks.length-5);},true);
 });
}
export async function stallEvidence(page,texts=[]){
 const read=page.evaluate(async ids=>{
  const frame=await Promise.race([new Promise(r=>requestAnimationFrame(()=>r('running'))),new Promise(r=>setTimeout(()=>r('no frame in 2 s'),2000))]);
  const s=globalThis.__stall;
  return {mainThread:'answering',frame,visibility:document.visibilityState,longestMainThreadGapMs:s?Math.round(s.maxGap):null,now:Math.round(performance.now()),lastClicks:s?.clicks??[],
   text:Object.fromEntries(ids.map(id=>[id,document.getElementById(id)?.textContent??null])),
   media:[...document.querySelectorAll('video,audio')].map(v=>({id:v.id,readyState:v.readyState,networkState:v.networkState,seeking:v.seeking,time:v.currentTime,error:v.error?.message??null}))};
 },texts).catch(e=>({mainThread:'evaluate failed',error:e.message}));
 let timer;const late=new Promise(r=>{timer=setTimeout(()=>r({mainThread:'did not answer in 6 s'}),6000);});
 try{return JSON.stringify(await Promise.race([read,late]));}finally{clearTimeout(timer);}
}
