import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyTouchActivation} from './video-browser-trusted-input.mjs';
const actual={start:[true],end:[true],click:[true]};
const timeout=Object.assign(new Error('tap acknowledgement timed out'),{name:'TimeoutError'});
function page(evidence,error){
  const state={armed:0,taps:0,read:0};
  return {state,locator(selector){assert.equal(selector,'#action');return {async evaluate(){state.armed++;},async tap(){state.taps++;if(error)throw error;}};},async evaluate(){state.read++;return evidence;}};
}
test('trusted touch acceptance requires actual input and feature outcome, even on acknowledgement timeout',async()=>{
  for(const error of [undefined,timeout]){
    const p=page(actual,error);let verified=0;
    await verifyTouchActivation(p,'#action',async()=>{verified++;});
    assert.deepEqual(p.state,{armed:1,taps:1,read:1});assert.equal(verified,1);
  }
});
test('missing, synthetic, incomplete or duplicate activation never passes; no synthetic retry',async()=>{
  for(const evidence of [{start:[],end:[],click:[]},{...actual,click:[false]},{...actual,end:[]},{...actual,click:[true,true]}]){
    const p=page(evidence,timeout);
    await assert.rejects(verifyTouchActivation(p,'#action',()=>assert.fail('outcome cannot be used without genuine input')),/trusted touch/);
    assert.equal(p.state.taps,1);
  }
});
test('a failed feature outcome or a non-timeout input failure remains a failure',async()=>{
  await assert.rejects(verifyTouchActivation(page(actual,timeout),'#action',async()=>{throw Error('wrong output');}),/wrong output/);
  await assert.rejects(verifyTouchActivation(page(actual,Error('browser closed')),'#action',()=>assert.fail('non-timeout failure cannot pass')),/browser closed/);
});
