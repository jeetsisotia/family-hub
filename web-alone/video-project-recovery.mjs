// W63: opt-in local metadata recovery. No File/Blob, URL, media bytes,
// credentials, account data, network calls or persistent permission requests.
import {serializeVideoDraft,parseVideoDraft,VIDEO_DRAFT_LIMITS} from './video-draft.mjs';
export const RECOVERY63_LIMITS=Object.freeze({versions:6,bytes:4*1024*1024,versionBytes:VIDEO_DRAFT_LIMITS.bytes});
const DB='sarah-video-recovery63',STORE='journal',KEY='state',SCHEMA='sarah-video-recovery63';
const utf8=new TextEncoder(),own=(v,k)=>Object.hasOwn(v,k);
export class RecoveryInvalid67 extends Error{constructor(){super('Local recovery history is invalid. Existing data was not overwritten.');this.name='RecoveryInvalid67';}}
const fail=()=>new RecoveryInvalid67();
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>own(v,k)&&Object.getOwnPropertyDescriptor(v,k)?.enumerable&&own(Object.getOwnPropertyDescriptor(v,k),'value'));
export class RecoveryConflict63 extends Error{
  constructor(){super('Recovery history changed in another tab. Autosave paused; check saved versions before retrying.');this.name='RecoveryConflict63';}
}
function bytes(text){return utf8.encode(text);}
async function digest(text,crypto=globalThis.crypto){
  if(!crypto?.subtle)throw new Error('Secure local checksum support is unavailable.');
  const result=await crypto.subtle.digest('SHA-256',bytes(text));
  return [...new Uint8Array(result)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const payloadKeys=['text','checksum','bytes','time','clips','sources'];
function checkPayload(v,entry=false,strictBytes=true){
  if(!exact(v,entry?[...payloadKeys,'id']:payloadKeys)||typeof v.text!=='string'||v.text.length>RECOVERY63_LIMITS.versionBytes||
     !nonnegative(v.bytes)||v.bytes<1||v.bytes>RECOVERY63_LIMITS.versionBytes||
     typeof v.checksum!=='string'||!/^[a-f0-9]{64}$/.test(v.checksum)||
     !nonnegative(v.time)||v.time>8640000000000000||!Number.isInteger(v.clips)||v.clips<1||v.clips>VIDEO_DRAFT_LIMITS.clips||
     !Number.isInteger(v.sources)||v.sources<1||v.sources>VIDEO_DRAFT_LIMITS.sources||entry&&(!nonnegative(v.id)||!v.id))throw fail();
  const actual=bytes(v.text).byteLength;if(actual<1||actual>RECOVERY63_LIMITS.versionBytes||strictBytes&&actual!==v.bytes)throw fail();
  return v;
}
export async function prepareRecovery63(project,{time=Date.now(),crypto=globalThis.crypto}={}){
  const text=serializeVideoDraft(project),parsed=parseVideoDraft(text);
  if(!parsed.project.clips.length)throw new Error('There are no clips to recover.');
  return checkPayload({text,checksum:await digest(text,crypto),bytes:bytes(text).byteLength,time,clips:parsed.project.clips.length,sources:parsed.sources.length});
}
export async function verifyRecovery63(entry,crypto=globalThis.crypto){
  const v={...checkPayload(entry,true)};
  if(await digest(v.text,crypto)!==v.checksum)throw new Error('Recovery snapshot checksum does not match. Try an older version.');
  const parsed=parseVideoDraft(v.text);
  if(parsed.project.clips.length!==v.clips||parsed.sources.length!==v.sources)throw fail();
  return v.text;
}
export function readRecoveryState63(raw){
  if(raw===undefined)return {schema:SCHEMA,revision:0,versions:[]};
  if(!exact(raw,['schema','revision','versions'])||raw.schema!==SCHEMA||!nonnegative(raw.revision)||!Array.isArray(raw.versions)||raw.versions.length>RECOVERY63_LIMITS.versions||Reflect.ownKeys(raw.versions).length!==raw.versions.length+1)throw fail();
  let previous=0,total=0;
  for(const v of raw.versions){
    checkPayload(v,true,false);if(v.id<=previous||v.id>raw.revision)throw fail();previous=v.id;total+=bytes(v.text).byteLength;
  }
  if(total>RECOVERY63_LIMITS.bytes)throw fail();
  return raw;
}
// Compare and swap is evaluated inside the same database write transaction
// as the put. A cleared journal leaves a revision tombstone to prevent ABA.
export function changeRecoveryState63(raw,expected,action,payload){
  const state=readRecoveryState63(raw);
  if(!nonnegative(expected)||state.revision!==expected)throw new RecoveryConflict63();
  if(!['append','clear'].includes(action))throw fail();
  if(action==='append'){
    checkPayload(payload);
    if(state.versions.at(-1)?.text===payload.text&&state.versions.at(-1)?.checksum===payload.checksum&&['bytes','clips','sources'].every(k=>state.versions.at(-1)[k]===payload[k]))return {state,changed:false};
  }
  const revision=state.revision+1;if(!nonnegative(revision))throw fail();
  const versions=action==='clear'?[]:[...state.versions,{...payload,id:revision}];
  let total=versions.reduce((sum,v)=>sum+bytes(v.text).byteLength,0);
  while(versions.length>RECOVERY63_LIMITS.versions||total>RECOVERY63_LIMITS.bytes)total-=bytes(versions.shift().text).byteLength;
  return {state:{schema:SCHEMA,revision,versions},changed:true};
}
// A destructive reset is separate from normal revision-based clear. Only
// an invalid journal is eligible, checked again inside the write transaction.
// Choose a fresh high-entropy revision so stale leases cannot restart at 0.
export function purgeInvalidRecovery67(raw,crypto=globalThis.crypto){
  try{readRecoveryState63(raw);}catch(error){
    if(!(error instanceof RecoveryInvalid67))throw error;
    if(!crypto?.getRandomValues)throw new Error('Secure recovery reset is unavailable.');
    const random=crypto.getRandomValues(new Uint32Array(2));
    const revision=2**48+(random[0]&0xffff)*2**32+random[1];
    return {state:{schema:SCHEMA,revision,versions:[]},changed:true};
  }
  throw new RecoveryConflict63();
}
export function openRecoveryStorage63(factory=globalThis.indexedDB){
  if(!factory||typeof factory.open!=='function')return Promise.reject(new Error('Local recovery storage is unavailable in this browser.'));
  return new Promise((resolve,reject)=>{
    let request,done=false,timer;
    const finish=(error,value)=>{if(done){if(value)value.close();return;}done=true;clearTimeout(timer);error?reject(error):resolve(value);};
    try{request=factory.open(DB,1);}catch(e){finish(e);return;}
    timer=setTimeout(()=>finish(new Error('Local recovery storage did not open.')),8000);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
    request.onblocked=()=>finish(new Error('Local recovery storage upgrade is blocked by another tab.'));
    request.onerror=()=>finish(request.error??new Error('Local recovery storage failed.'));
    request.onsuccess=()=>{
      const db=request.result;db.onversionchange=()=>db.close();
      const transact=(mode,fn)=>new Promise((resolve,reject)=>{
        let tx,request,result,error,timer;
        try{tx=db.transaction(STORE,mode);request=tx.objectStore(STORE).get(KEY);}catch(e){reject(e);return;}
        timer=setTimeout(()=>{error=new Error('Local recovery transaction timed out. Check saved versions before retrying.');try{tx.abort();}catch{}reject(error);},8000);
        tx.oncomplete=()=>{clearTimeout(timer);error?reject(error):resolve(result);};
        tx.onabort=()=>{clearTimeout(timer);reject(error??tx.error??new Error('Local recovery transaction aborted.'));};
        tx.onerror=()=>{error??=tx.error??new Error('Local recovery write failed.');};
        request.onsuccess=()=>{
          try{const value=fn(request.result);result=value.state;if(value.changed)tx.objectStore(STORE).put(result,KEY);}
          catch(e){error=e;try{tx.abort();}catch{clearTimeout(timer);reject(error);}}
        };
        request.onerror=()=>{error=request.error??new Error('Local recovery read failed.');};
      });
      const api={
        read:()=>transact('readonly',raw=>({state:readRecoveryState63(raw),changed:false})),
        append:async(expected,payload)=>{const snapshot={...checkPayload(payload)};await verifyRecovery63({...snapshot,id:1});return transact('readwrite',raw=>changeRecoveryState63(raw,expected,'append',snapshot));},
        clear:expected=>transact('readwrite',raw=>changeRecoveryState63(raw,expected,'clear')),
        purgeInvalid:()=>transact('readwrite',raw=>purgeInvalidRecovery67(raw)),
        close:()=>db.close()
      };
      if(done)db.close();else finish(null,api);
    };
  });
}
