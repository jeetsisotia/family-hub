// One file that holds a project together with its videos, so an edit can move
// to another phone or survive cleared browser data. Made and read on this
// device only. The videos are not read into memory at once: the file is
// joined from, and cut into, pieces the browser keeps on disk. Bringing back
// in Safari is the one exception, see ownBytes.
//   16 bytes "SARAH-VIDEO-BAK1" · 4 bytes length of the list · the list (JSON) · the files, one after another
import {parseVideoDraft} from './video-draft.mjs';
import {prepareAutosave90,verifyAutosave90,projectName93,projectCover93,copyName93,roomFor90,AUTOSAVE90_LIMITS} from './video-autosave.mjs';
import {fingerprintVideoDraftSource} from './video-draft-fingerprint.mjs';
export const BACKUP_MARK='SARAH-VIDEO-BAK1',BACKUP_ENDING='.sarahvideo';
const HEAD=BACKUP_MARK.length+4,MAX_LIST=4*1024*1024,whole=v=>Number.isSafeInteger(v)&&v>=0,text=(v,max)=>typeof v==='string'&&v.length<=max;
const bad=why=>{throw new Error(why);};
const DAMAGED='This backup file is damaged or incomplete. Nothing was changed.';
// Safari stores a piece of a picked file as the whole file once the page lets go of it, so there
// the bytes themselves are kept, read in small steps. That needs memory, hence a limit.
export const SAFARI_LIMIT=400*1024*1024;
export const keepsWholeFile=(vendor=globalThis.navigator?.vendor)=>/^Apple/.test(vendor??'');
async function ownBytes(blob,signal){
  const parts=[],STEP=8*1024*1024;
  for(let at=0;at<blob.size;at+=STEP){signal?.throwIfAborted();parts.push(new Blob([await blob.slice(at,at+STEP).arrayBuffer()]));}
  return parts;
}
export function backupFileName(name,time=Date.now()){
  const d=new Date(time),day=[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  return ((projectName93(name)??'Video project').replace(/[^\p{L}\p{M}\p{N} _-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,50).trim()||'Video project')+' '+day+BACKUP_ENDING;
}
// Every byte of every video is read once for its fingerprint; that is most of the time this takes.
export async function makeBackup(row,media,{signal,onProgress=()=>{},now=Date.now()}={}){
  await verifyAutosave90(row);
  if(!row.kept.length)bad('The videos of this project are not kept in this browser, so a backup would be empty. Open the project and choose the original videos first.');
  const files=[],parts=[],total=row.kept.reduce((n,id)=>n+(media.get(id)?.size??0),0)||1;let done=0;
  for(const source of row.kept){
    const file=media.get(source);if(!file)bad('A video of this project could not be read. No backup was made.');
    const fingerprint=await fingerprintVideoDraftSource(file,{...(signal?{signal}:{}),onProgress:p=>onProgress(Math.min(1,(done+p.bytesHashed)/total))});
    done+=file.size;files.push({source,name:file.name,type:file.type,modified:file.lastModified,size:file.size,fingerprint});parts.push(file);
  }
  const list=new TextEncoder().encode(JSON.stringify({version:1,made:now,name:projectName93(row.name),cover:projectCover93(row.cover),text:row.text,checksum:row.checksum,missing:row.missing,files}));
  if(list.length>MAX_LIST)bad('This project is too large for a backup file.');
  const size=new Uint8Array(4);new DataView(size.buffer).setUint32(0,list.length);
  return {blob:new Blob([BACKUP_MARK,size,list,...parts],{type:'application/octet-stream'}),name:backupFileName(row.name,now),missing:row.missing.length};
}
// The list is checked strictly before anything is stored. The videos stay in the picked file until then.
export async function readBackup(file){
  if(!(file?.size>HEAD))bad('This is not a Video Studio backup file.');
  const head=new Uint8Array(await file.slice(0,HEAD).arrayBuffer());
  if(new TextDecoder().decode(head.subarray(0,BACKUP_MARK.length))!==BACKUP_MARK)bad('This is not a Video Studio backup file.');
  const length=new DataView(head.buffer).getUint32(BACKUP_MARK.length);if(!length||length>MAX_LIST||HEAD+length>file.size)bad(DAMAGED);
  let list;try{list=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.slice(HEAD,HEAD+length).arrayBuffer()));}catch{bad(DAMAGED);}
  if(list?.version>1)bad('This backup was made by a newer Video Studio. Reload this page and try again.');
  if(list?.version!==1||typeof list.text!=='string'||!Array.isArray(list.files)||!Array.isArray(list.missing)||list.files.length>256)bad(DAMAGED);
  let at=HEAD+length;const seen=new Set(),files=[];
  for(const f of list.files){
    if(!text(f?.source,200)||!f.source||seen.has(f.source)||!text(f.name,1000)||!text(f.type,200)||!whole(f.modified)||!whole(f.size)||!f.size||!text(f.fingerprint,200)||at+f.size>file.size)bad(DAMAGED);
    seen.add(f.source);files.push({...f,data:file.slice(at,at+f.size,f.type)});at+=f.size;
  }
  if(at!==file.size)bad(DAMAGED);
  let sources;try{sources=await verifyAutosave90({schema:'sarah-video-autosave90',id:'backup',text:list.text,checksum:list.checksum,revision:1,time:0,clips:1,kept:[...seen],missing:list.missing});}catch{bad(DAMAGED);}
  const size=new Map(sources.map(s=>[s.id,s.size]));
  for(const f of files)if(size.get(f.source)!==f.size)bad(DAMAGED);
  const absent=sources.filter(s=>!seen.has(s.id));if(absent.some(s=>!list.missing.includes(s.id)))bad(DAMAGED);
  return {name:projectName93(list.name),cover:projectCover93(list.cover),text:list.text,files,missing:absent.length,bytes:files.reduce((n,f)=>n+f.size,0)};
}
// Adds a project; it never replaces one and never pushes an older one out.
// Either the project comes back with every video of the backup, or nothing is kept.
export async function restoreBackup(store,backup,{signal,onProgress=()=>{},id=globalThis.crypto.randomUUID(),estimate=()=>globalThis.navigator?.storage?.estimate?.(),limits=AUTOSAVE90_LIMITS,time=Date.now(),safari=keepsWholeFile()}={}){
  const rows=await store.list();
  if(rows.length>=limits.projects)bad('This browser keeps '+limits.projects+' projects. Delete one first, then bring the backup back.');
  const used=rows.reduce((n,r)=>n+(r.mediaBytes||0),0);
  if(!roomFor90(backup.bytes,used,await Promise.resolve(estimate()).catch(()=>null),limits))bad('There is not enough space on this device for the videos in this backup. Nothing was changed.');
  if(safari&&backup.bytes>SAFARI_LIMIT)bad('Safari can bring back backups of up to 400 MB. Open this one in Chrome or Edge on Android or a computer. Nothing was changed.');
  const media=new Map(),total=backup.bytes||1;let done=0;
  for(const f of backup.files){
    const own=new File(safari?await ownBytes(f.data,signal):[f.data],f.name,{type:f.type,lastModified:f.modified});
    if(await fingerprintVideoDraftSource(own,{...(signal?{signal}:{}),onProgress:p=>onProgress(Math.min(1,(done+p.bytesHashed)/total))})!==f.fingerprint)bad(DAMAGED);
    done+=f.size;media.set(f.source,own);
  }
  signal?.throwIfAborted();
  const prepared=await prepareAutosave90(parseVideoDraft(backup.text).project);
  let row;
  try{({row}=await store.save(id,0,prepared,media,{time,cover:backup.cover,active:()=>!signal?.aborted}));}
  catch(e){await store.remove(id).catch(()=>{});throw e;}
  if(row.missing.length>backup.missing){await store.remove(id).catch(()=>{});bad('This device could not store every video of the backup. Nothing was kept.');}
  const taken=rows.map(r=>r.name),name=backup.name&&taken.includes(backup.name)?copyName93(backup.name,taken):backup.name;
  if(name)await store.describe(id,{name});
  return {...row,name};
}
