// Test-only witness for a real Playwright touchscreen activation. A command
// acknowledgement TimeoutError is not evidence either way: require a trusted
// touch sequence, one trusted click on the exact button, and the caller's
// independent feature outcome. Never dispatch, retry or synthesize input.
import assert from 'node:assert/strict';
export async function verifyTouchActivation(page,selector,verifyOutcome){
  const button=page.locator(selector);
  await button.evaluate(el=>{
    if(window.__sarahTouchWitness)throw new Error('Previous touch witness is still installed.');
    const evidence={start:[],end:[],click:[]},handlers=[
      ['touchstart',e=>evidence.start.push(e.isTrusted)],
      ['touchend',e=>evidence.end.push(e.isTrusted)],
      ['click',e=>evidence.click.push(e.isTrusted)]
    ];
    for(const [type,handler] of handlers)el.addEventListener(type,handler,true);
    window.__sarahTouchWitness={evidence,remove(){for(const [type,handler] of handlers)el.removeEventListener(type,handler,true);}};
  });
  let failure;
  try{await button.tap();}catch(error){failure=error;}
  const observed=await page.evaluate(()=>{
    const witness=window.__sarahTouchWitness;if(!witness)throw new Error('Touch witness missing.');
    witness.remove();delete window.__sarahTouchWitness;return witness.evidence;
  });
  if(failure&&failure.name!=='TimeoutError')throw failure;
  assert.deepEqual(observed,{start:[true],end:[true],click:[true]},'exactly one trusted touch and click on '+selector);
  await verifyOutcome();
  if(failure)console.log('INFO',selector,'input acknowledgement timed out; trusted touchscreen activation and required outcome independently verified');
}
