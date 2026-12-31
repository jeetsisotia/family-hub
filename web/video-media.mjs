// The files that the saved projects keep on this device: shown, played and
// saved as a copy. Nothing here changes or removes a file.
export const kindOf=type=>/^(video|image|audio)\//.exec(type??'')?.[1]??'other';
export const KINDS=Object.freeze([['all','All'],['video','Videos'],['image','Photos'],['audio','Sounds']]);
// The same file may be kept by several projects (a copy has its own). Each is
// listed, as each takes its own space and belongs to its own project.
export async function mediaList(store,rows){
  const all=[];
  for(const row of rows){
    // One project that is being saved right now must not hide the others.
    let files;try{files=await store.media(row.id,{revision:row.revision});}catch{continue;}
    for(const [source,file] of files)all.push({key:row.id+'/'+source,row,file,kind:kindOf(file.type)});
  }
  return all;
}
export const pickMedia=(all,kind,find='')=>{const words=find.toLocaleLowerCase().split(/\s+/).filter(Boolean);return all.filter(m=>(kind==='all'||m.kind===kind)&&words.every(w=>m.file.name.toLocaleLowerCase().includes(w)));};
export function spaceRows(rows){const total=rows.reduce((n,r)=>n+(r.mediaBytes||0),0);return {total,rows:[...rows].sort((a,b)=>(b.mediaBytes||0)-(a.mediaBytes||0)).map(row=>({row,bytes:row.mediaBytes||0,share:total?(row.mediaBytes||0)/total:0}))};}
// One small picture at a time: a phone can only hold a few open videos.
export function pictures(doc=document){
  const made=new Map();let line=Promise.resolve();
  const frame=file=>new Promise(done=>{
    const url=URL.createObjectURL(file),v=doc.createElement('video');let timer;
    const end=value=>{clearTimeout(timer);v.onloadeddata=v.onseeked=v.onerror=null;v.removeAttribute('src');v.load();URL.revokeObjectURL(url);done(value);};
    timer=setTimeout(()=>end(null),6000);v.muted=true;v.playsInline=true;v.preload='auto';v.onerror=()=>end(null);
    v.onloadeddata=()=>{v.onseeked=()=>{try{const k=Math.min(1,320/Math.max(v.videoWidth,v.videoHeight)),c=doc.createElement('canvas');c.width=Math.max(1,Math.round(v.videoWidth*k));c.height=Math.max(1,Math.round(v.videoHeight*k));c.getContext('2d').drawImage(v,0,0,c.width,c.height);end(c.toDataURL('image/jpeg',.7));}catch{end(null);}};v.currentTime=Math.min(.5,(v.duration||1)/2);};
    v.src=url;
  });
  const photo=async file=>{try{const b=await createImageBitmap(file,{resizeWidth:320,resizeQuality:'medium'}),c=doc.createElement('canvas');c.width=b.width;c.height=b.height;c.getContext('2d').drawImage(b,0,0);b.close();return c.toDataURL('image/jpeg',.7);}catch{return null;}};
  // wanted() says whether the tile is still on the page when its turn comes.
  return (item,wanted)=>{if(made.has(item.key))return Promise.resolve(made.get(item.key));
    const next=line.then(async()=>{if(made.has(item.key))return made.get(item.key);if(!wanted())return null;const p=item.kind==='video'?await frame(item.file):item.kind==='image'?await photo(item.file):null;made.set(item.key,p);return p;});line=next.catch(()=>null);return next;};
}
