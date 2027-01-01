// Pictures of the saved video as this browser's own player shows them: the preview is
// read the same way. Safari on Apple devices hands out every video a little lighter than
// the plain values in the file, so a file read by another program cannot be compared
// with its preview. Returns one PNG (Buffer) per moment.
export async function played137(page,times){
  const urls=await page.evaluate(async times=>{
    const v=document.createElement('video');v.muted=v.playsInline=true;v.style.cssText='position:fixed;left:0;top:0;width:160px;height:90px;z-index:2147483647';document.body.append(v);
    const once=type=>new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('saved file: no '+type+' in 15 s')),15000);v.addEventListener(type,()=>{clearTimeout(t);ok();},{once:true});});
    try{
      const open=once('loadeddata');v.src=document.querySelector('#download').href;v.load();await open;const out=[];
      for(const at of times){if(Math.abs(v.currentTime-at)>1e-4){const there=once('seeked');v.currentTime=at;await there;}await new Promise(r=>setTimeout(r,250));
        const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);out.push(c.toDataURL('image/png'));}
      return out;
    }finally{v.removeAttribute('src');v.load();v.remove();}
  },times);
  return urls.map(u=>Buffer.from(u.split(',')[1],'base64'));
}
