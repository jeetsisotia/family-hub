// Keeps the current edit and its media on this device, so a reload, a closed
// tab or low memory does not lose work. IndexedDB only: no network calls.
// One record per project. The edit text is committed only in a transaction
// that also confirms every media file it says is kept, so a half-finished
// save is never offered.
import {serializeVideoDraft,parseVideoDraft} from './video-draft.mjs';
export const AUTOSAVE90_LIMITS=Object.freeze({projects:10,headroom:64*1024*1024,mediaBytes:4*1024*1024*1024,strayMs:10*60*1000});
const DB='sarah-video-autosave90',PROJECTS='projects',MEDIA='media',META='coordination',SCHEMA='sarah-video-autosave90';
// The on/off choice is remembered here. Storage may be blocked; then it is on
// for this visit only and nothing can be saved anyway.
const CHOICE='sarah-video-autosave90';
export function autosaveChoice90(store=()=>globalThis.localStorage){try{return store().getItem(CHOICE)!=='off';}catch{return true;}}
export function rememberAutosave90(on,store=()=>globalThis.localStorage){try{on?store().removeItem(CHOICE):store().setItem(CHOICE,'off');return true;}catch{return false;}}
export class AutosaveConflict90 extends Error{constructor(){super('This edit was also changed in another tab.');this.name='AutosaveConflict90';}}
export class AutosaveDeleted90 extends Error{constructor(){super('Saved edits were deleted in another tab. Your open edit is still here.');this.name='AutosaveDeleted90';}}
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function digest(text,crypto=globalThis.crypto){
  if(!crypto?.subtle)throw new Error('Automatic saving needs a secure (https) page.');
  return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
}
const text=v=>typeof v==='string'&&v.length>0,count=v=>Number.isSafeInteger(v)&&v>=0;
export function readAutosave90(row){
  return row?.schema===SCHEMA&&text(row.id)&&text(row.text)&&/^[a-f0-9]{64}$/.test(row.checksum)&&count(row.revision)&&count(row.time)&&
    count(row.clips)&&row.clips>0&&Array.isArray(row.kept)&&Array.isArray(row.missing)&&[...row.kept,...row.missing].every(text)?row:null;
}
// Reads the project back through the strict draft reader before it is saved.
export async function prepareAutosave90(project,{crypto=globalThis.crypto}={}){
  const body=serializeVideoDraft(project),parsed=parseVideoDraft(body);
  if(!parsed.project.clips.length)throw new Error('There are no clips to save.');
  return {text:body,checksum:await digest(body,crypto),clips:parsed.project.clips.length,seconds:parsed.project.clips.reduce((n,c)=>n+(c.end-c.start)/(c.speed??1),0),sources:parsed.sources};
}
// W93 gallery: what a project is called and looks like. Unknown or broken
// values are dropped, so a saved edit always opens.
export function projectName93(value){const name=typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,60).trim():'';return name||null;}
export function copyName93(name,taken=[]){
  const base=(projectName93(name)??'Project').replace(/ copy(?: \d+)?$/,'').slice(0,50).trim();
  for(let n=1;;n++){const next=base+' copy'+(n>1?' '+n:'');if(!taken.includes(next))return next;}
}
export function projectCover93(value){return typeof value==='string'&&value.length<=24000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)?value:null;}
export async function verifyAutosave90(row,crypto=globalThis.crypto){
  if(!readAutosave90(row)||await digest(row.text,crypto)!==row.checksum)throw new Error('The saved edit is damaged and cannot be opened.');
  return parseVideoDraft(row.text).sources;
}
export function roomFor90(size,used,estimate,limits=AUTOSAVE90_LIMITS){
  if(used+size>limits.mediaBytes)return false;
  const {quota,usage}=estimate??{};
  return !(Number.isFinite(quota)&&Number.isFinite(usage))||quota-usage-limits.headroom>=size;
}
// Include unfinished additions to an existing edit, not just failed first
// saves. Preserve every committed source. If a project record cannot be read,
// keep its media for explicit recovery/deletion rather than guessing.
export function strayMediaKeys104(rows,keys){
  const owned=new Map(rows.map(row=>[row.id,readAutosave90(row)?new Set(row.kept):null]));
  return keys.filter(([id,source])=>!owned.has(id)||owned.get(id)?.has(source)===false);
}
export function openAutosave90(factory=globalThis.indexedDB,{limits=AUTOSAVE90_LIMITS,estimate=()=>globalThis.navigator?.storage?.estimate?.()}={}){
  if(typeof factory?.open!=='function')return Promise.reject(new Error('This browser cannot save edits on the device.'));
  return new Promise((resolve,reject)=>{
    let request,done=false;
    const timer=setTimeout(()=>finish(new Error('Storage on this device did not open.')),8000);
    const finish=(error,value)=>{if(done){value?.close();return;}done=true;clearTimeout(timer);error?reject(error):resolve(value);};
    try{request=factory.open(DB,2);}catch(e){finish(e);return;}
    request.onupgradeneeded=e=>{
      const db=request.result;
      if(e.oldVersion===0){db.createObjectStore(PROJECTS,{keyPath:'id'});db.createObjectStore(MEDIA,{keyPath:['project','source']}).createIndex('project','project');}
      // Upgrade closes old connections: an old writer must never ignore the
      // durable fence. Existing project and media records are unchanged.
      db.createObjectStore(META,{keyPath:'id'});
      request.transaction.objectStore(MEDIA).createIndex('size','size');
    };
    request.onblocked=()=>finish(new Error('Storage is in use by another tab.'));
    request.onerror=()=>finish(request.error??new Error('Storage on this device failed.'));
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();finish(null,api(db));};
  });
  function api(db){
    // body(tx,set,fail) issues requests; the promise settles only when the
    // whole transaction has committed.
    const run=(mode,body)=>new Promise((resolve,reject)=>{
      let value,error;const tx=db.transaction([PROJECTS,MEDIA,META],mode);
      const fail=e=>{error??=e;try{tx.abort();}catch{}};
      tx.oncomplete=()=>resolve(value);
      tx.onabort=()=>reject(error??tx.error??new Error('Saving on this device failed.'));
      try{body(tx,v=>{value=v;},fail);}catch(e){fail(e);}
    });
    const dropMedia=(tx,id,keep=null)=>{
      tx.objectStore(MEDIA).index('project').openKeyCursor(IDBKeyRange90(id)).onsuccess=e=>{
        const c=e.target.result;if(!c)return;if(!keep?.has(c.primaryKey[1]))tx.objectStore(MEDIA).delete(c.primaryKey);c.continue();
      };
    };
    const IDBKeyRange90=id=>globalThis.IDBKeyRange.only(id);
    const projectFenceKey=id=>'project:'+id;
    const readFence=(tx,id,callback)=>{
      const meta=tx.objectStore(META);
      meta.get('deletion').onsuccess=e=>{
        const clear=e.target.result?.epoch??0;
        if(id===null){callback({clear,id,project:0});return;}
        meta.get(projectFenceKey(id)).onsuccess=e=>callback({clear,id,project:e.target.result?.epoch??0});
      };
    };
    const generation=(id=null)=>run('readonly',(tx,set)=>readFence(tx,id,set));
    const fenced=(tx,epoch,fail,callback)=>readFence(tx,epoch.id,current=>{
      if(current.clear!==epoch.clear||current.project!==epoch.project){fail(new AutosaveDeleted90());return;}callback();
    });
    const bumpFence=(tx,id,callback)=>{
      const meta=tx.objectStore(META),key=id===null?'deletion':projectFenceKey(id);
      meta.get(key).onsuccess=e=>{
        meta.put({id:key,epoch:(e.target.result?.epoch??0)+1});
        // After a global clear the old project tombstones are redundant.
        if(id===null)meta.openKeyCursor().onsuccess=e=>{const c=e.target.result;if(c){if(c.primaryKey!==key)meta.delete(c.primaryKey);c.continue();}};
        callback();
      };
    };
    // Count every stored file, including unfinished staging writes. A key-only
    // index cursor avoids loading video blobs just to account for their bytes.
    const mediaUsage=(tx,callback,fail)=>{
      const media=tx.objectStore(MEDIA);let bytes=0,entries=0;
      media.index('size').openKeyCursor().onsuccess=e=>{
        const c=e.target.result;
        if(c){if(!count(c.key)||!Number.isSafeInteger(bytes+c.key)){fail(new Error('Saved media size is invalid.'));return;}
          bytes+=c.key;entries++;c.continue();return;}
        media.count().onsuccess=e=>{if(e.target.result!==entries){fail(new Error('Saved media size is missing.'));return;}callback(bytes);};
      };
    };
    const list=()=>run('readonly',(tx,set)=>{tx.objectStore(PROJECTS).getAll().onsuccess=e=>set(e.target.result.filter(readAutosave90).sort((a,b)=>b.time-a.time));});
    // Read the committed revision and its file keys together. A key alone
    // may belong to a different, incomplete save and must not be adopted.
    const mediaKeys=(id,revision,epoch)=>run('readonly',(tx,set,fail)=>fenced(tx,epoch,fail,()=>{
      tx.objectStore(PROJECTS).get(id).onsuccess=e=>{
        const row=e.target.result;
        if(!row&&revision>0){fail(new AutosaveDeleted90());return;}
        if((row?.revision??0)!==revision||row&&!readAutosave90(row)){fail(new AutosaveConflict90());return;}
        const committed=new Set(row?.kept??[]);
        tx.objectStore(MEDIA).index('project').getAllKeys(IDBKeyRange90(id)).onsuccess=e=>{
          const have=new Set(e.target.result.map(k=>k[1]));
          set({have,committed});
        };
      };
    }));
    return {
      list,generation,
      // files: Map(source id -> File). Returns {row,refused}: refused means the
      // browser would not store media although there was room, as Safari does in
      // Private Browsing.
      async save(id,revision,prepared,files,{time=Date.now(),active=()=>true,cover=null,epoch:expectedEpoch}={}){
        const epoch=expectedEpoch??await generation(id);
        const {have,committed}=await mediaKeys(id,revision,epoch),kept=[],missing=[],added=[];
        // A nonce is stored beside each new file. The final metadata
        // transaction verifies the exact staging lease even if a sweep and
        // another writer have replaced a very old, unfinished file.
        const lease=hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));let mediaBytes=0,refused=false;
        for(const source of prepared.sources){
          if(!active())throw new DOMException('Saving stopped.','AbortError');
          if(have.has(source.id)&&!committed.has(source.id))throw new AutosaveConflict90();
          // If an existing committed file vanished, do not let a replacement
          // masquerade as an old committed file for a concurrent reader.
          if(committed.has(source.id)&&!have.has(source.id)&&files.has(source.id))throw new AutosaveConflict90();
          if(!have.has(source.id)){
            const file=files.get(source.id);
            if(!file||!roomFor90(file.size,0,await Promise.resolve(estimate()).catch(()=>null),limits)){missing.push(source.id);continue;}
            try{
              // A slow file write can resume after another tab has committed
              // a newer revision. Check the lease in this same transaction,
              // before storing bytes, not only at the later metadata commit.
              // add() also refuses a same-key write from another in-flight
              // save; never replace the other tab's media with this File.
              const stored=await run('readwrite',(tx,set,fail)=>fenced(tx,epoch,fail,()=>{
                tx.objectStore(PROJECTS).get(id).onsuccess=e=>{
                  if(!e.target.result&&revision>0){fail(new AutosaveDeleted90());return;}
                  if((e.target.result?.revision??0)!==revision){fail(new AutosaveConflict90());return;}
                  mediaUsage(tx,used=>{
                    if(!roomFor90(file.size,used,null,limits)){set(false);return;}
                    try{tx.objectStore(MEDIA).add({project:id,source:source.id,name:file.name,type:file.type,modified:file.lastModified,size:file.size,stored:Date.now(),lease,file});set(true);}catch(e){fail(e);}
                  },fail);
                };
              }));
              if(!stored){missing.push(source.id);continue;}added.push(source.id);
            }catch(e){
              if(e?.name==='AutosaveConflict90'||e?.name==='AutosaveDeleted90')throw e;
              if(e?.name==='ConstraintError')throw new AutosaveConflict90();
              if(e?.name!=='QuotaExceededError')refused=true;missing.push(source.id);continue;
            }
          }
          kept.push(source.id);mediaBytes+=source.size;
        }
        if(!active())throw new DOMException('Saving stopped.','AbortError');
        return run('readwrite',(tx,set,fail)=>fenced(tx,epoch,fail,()=>{
          const projects=tx.objectStore(PROJECTS);
          projects.getAll().onsuccess=e=>{
            const rows=e.target.result,old=rows.find(r=>r.id===id);
            if(!old&&revision>0){fail(new AutosaveDeleted90());return;}
            if((old?.revision??0)!==revision){fail(new AutosaveConflict90());return;}
            tx.objectStore(MEDIA).index('project').getAllKeys(IDBKeyRange90(id)).onsuccess=e=>{
              const stored=new Set(e.target.result.map(k=>k[1]));
              if(kept.some(k=>!stored.has(k))){fail(new AutosaveConflict90());return;}
              const commit=()=>{
                const row={schema:SCHEMA,id,revision:revision+1,time,text:prepared.text,checksum:prepared.checksum,clips:prepared.clips,kept,missing,mediaBytes,name:projectName93(old?.name),cover:projectCover93(cover)??projectCover93(old?.cover),seconds:prepared.seconds};
                projects.put(row);set({row,refused});dropMedia(tx,id,new Set(kept));
                for(const r of rows.filter(r=>r.id!==id).sort((a,b)=>b.time-a.time).slice(limits.projects-1)){projects.delete(r.id);dropMedia(tx,r.id);}
              };
              const confirm=i=>{
                if(i===added.length){commit();return;}
                // Read only new files, one at a time; never read their bytes.
                tx.objectStore(MEDIA).get([id,added[i]]).onsuccess=e=>{
                  if(e.target.result?.lease!==lease){fail(new AutosaveConflict90());return;}
                  confirm(i+1);
                };
              };confirm(0);
            };
          };
        }));
      },
      // Restoring an edit requires its exact committed revision. Internal
      // diagnostics may omit the revision to inspect raw, unfinished media.
      media:(id,{revision}={})=>run('readonly',(tx,set,fail)=>{
        const read=kept=>{tx.objectStore(MEDIA).index('project').getAll(IDBKeyRange90(id)).onsuccess=e=>set(new Map(e.target.result.filter(r=>(!kept||kept.has(r.source))&&r.file?.size===r.size).map(r=>[r.source,new File([r.file],r.name,{type:r.type,lastModified:r.modified})])));};
        if(revision===undefined){read(null);return;}
        tx.objectStore(PROJECTS).get(id).onsuccess=e=>{
          const row=readAutosave90(e.target.result);
          if(!row||row.revision!==revision){fail(new AutosaveConflict90());return;}
          read(new Set(row.kept));
        };
      }),
      // Name and picture only: never the edit, its media or its revision.
      describe:(id,{name,cover}={})=>run('readwrite',(tx,set)=>{
        const projects=tx.objectStore(PROJECTS);set(false);projects.get(id).onsuccess=e=>{const row=readAutosave90(e.target.result);if(!row)return;
          const next={...row,...(name===undefined?{}:{name:projectName93(name)}),...(projectCover93(cover)?{cover}:{})};projects.put(next);set(true);};
      }),
      // A second project with its own files, so changing or deleting one never
      // touches the other. It never pushes an older project out. Placed right
      // behind the open project, which stays the one offered after a reload.
      async copy(id,newId,{open=null,time=Date.now()}={}){
        const epoch=await generation(id),capacity=await Promise.resolve(estimate()).catch(()=>null);
        return run('readwrite',(tx,set,fail)=>fenced(tx,epoch,fail,()=>{
          const projects=tx.objectStore(PROJECTS),media=tx.objectStore(MEDIA);
          projects.getAll().onsuccess=e=>{
            const all=e.target.result,now=all.find(r=>r.id===id);
            if(!readAutosave90(now)){fail(new Error('This project is no longer on the device.'));return;}
            if(all.some(r=>r.id===newId)){fail(new AutosaveConflict90());return;}
            if(all.length>=limits.projects){fail(new Error('This browser keeps '+limits.projects+' projects. Delete one first, then copy.'));return;}
            media.index('project').getAll(IDBKeyRange90(id)).onsuccess=e=>{
              const files=e.target.result.filter(f=>now.kept.includes(f.source));
              if(files.length!==now.kept.length){fail(new Error('Some files of this project are missing. Nothing was copied.'));return;}
              mediaUsage(tx,used=>{
                const bytes=files.reduce((n,f)=>n+f.size,0);
                if(!roomFor90(bytes,used,capacity,limits)){fail(new Error('There is not enough space for a copy. Deleting an older project makes room.'));return;}
                for(const f of files)media.add({...f,project:newId,stored:Date.now()});
                const near=all.find(r=>r.id===open)?.time,next={...now,id:newId,revision:1,time:near?Math.min(time,near-1):time,name:copyName93(now.name,all.map(r=>r.name))};
                projects.put(next);set(next);
              },fail);
            };
          };
        }));
      },
      remove:id=>run('readwrite',tx=>bumpFence(tx,id,()=>{tx.objectStore(PROJECTS).delete(id);dropMedia(tx,id);})),
      // WebKit keeps the files on disk after IDBObjectStore.clear(); deleting
      // each one frees the space and really removes the person's video.
      clear:()=>run('readwrite',tx=>bumpFence(tx,null,()=>{
        for(const name of [PROJECTS,MEDIA])tx.objectStore(name).openKeyCursor().onsuccess=e=>{const c=e.target.result;if(c){tx.objectStore(name).delete(c.primaryKey);c.continue();}};
      })),
      // Interrupted first and subsequent saves can leave media not referenced
      // by any committed revision. Recent writes may belong to a live tab;
      // compare the committed rows and media keys in the same transaction.
      sweep:(now=Date.now())=>run('readwrite',(tx,set)=>{
        const media=tx.objectStore(MEDIA);let removed=0;set(0);
        tx.objectStore(PROJECTS).getAll().onsuccess=e=>{const rows=e.target.result;
          media.getAllKeys().onsuccess=e=>{for(const key of strayMediaKeys104(rows,e.target.result))media.get(key).onsuccess=e=>{
            const stored=e.target.result?.stored;
            if(!count(stored)||now-stored<limits.strayMs)return;media.delete(key);set(++removed);};};};
      }),
      close:()=>db.close()
    };
  }
}
// Which look of the editor this device uses, and the edit to open again right
// after changing it. Only these two words are stored, never media.
export function savedLook93(){try{return localStorage.getItem('sarah-video-look')==='current'?'current':'new';}catch{return 'new';}}
export function rememberLook93(value){try{localStorage.setItem('sarah-video-look',value==='new'?'new':'current');return true;}catch{return false;}}
export function reopenNext93(id){try{sessionStorage.setItem('sarah-video-reopen',id);return true;}catch{return false;}}
export function reopenNow93(){try{const id=sessionStorage.getItem('sarah-video-reopen');sessionStorage.removeItem('sarah-video-reopen');return id;}catch{return null;}}
