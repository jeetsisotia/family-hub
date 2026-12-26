// Diagnostic only: how one decoded picture is drawn, against the player's own picture.
import {createRequire} from 'node:module';import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';
const pw=createRequire(import.meta.url)('playwright'),root=process.argv[2]+'/web/';
const srv=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(n==='t.html'){r.writeHead(200,{'content-type':'text/html'});return r.end('<!doctype html><input type=file id=f><video id=v muted playsinline style="width:320px"></video>');}const b=await readFile(root+n);r.writeHead(200,{'content-type':'text/javascript'});r.end(b);}catch{r.writeHead(404);r.end();}}).listen(0,'127.0.0.1');await new Promise(r=>srv.once('listening',r));
const b=await pw[process.env.E??'webkit'].launch(),p=await b.newPage();p.on('pageerror',e=>console.log('PAGEERROR',e.message));
for(const clip of process.argv.slice(3)){await p.goto('http://127.0.0.1:'+srv.address().port+'/t.html');await p.setInputFiles('#f',clip);
const out=await p.evaluate(async()=>{
  const m=await import('./video-offline-export.mjs'),file=document.querySelector('#f').files[0],v=document.querySelector('#v'),lines=[];
  v.src=URL.createObjectURL(file);await new Promise((r,j)=>{v.onloadeddata=r;v.onerror=()=>j(new Error('video'));});
  const T=1.0167;await new Promise(r=>{v.onseeked=r;v.currentTime=T;});await new Promise(r=>setTimeout(r,500));
  const W=v.videoWidth,H=v.videoHeight;lines.push(`video ${W}x${H}`);
  const px=(draw,space)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true,...(space?{colorSpace:space}:{})});draw(g);return g.getImageData(0,0,W,H).data;};
  const ref=px(g=>g.drawImage(v,0,0,W,H));
  const cmp=(name,a)=>{let s=0,w=0,sg=[0,0,0],n=0;const ramp={};for(let y=2;y<H;y+=5)for(let x=2;x<W;x+=5){const i=(y*W+x)*4;n++;for(let k=0;k<3;k++){const d=a[i+k]-ref[i+k];s+=Math.abs(d);sg[k]+=d;w=Math.max(w,Math.abs(d));}const l=Math.round((ref[i]+ref[i+1]+ref[i+2])/3/32)*32;(ramp[l]??=[0,0]);ramp[l][0]+=(a[i]+a[i+1]+a[i+2]-ref[i]-ref[i+1]-ref[i+2])/3;ramp[l][1]++;}
    lines.push(`${name}: average ${(s/n/3).toFixed(2)} worst ${w} rgb ${sg.map(x=>(x/n).toFixed(1))} by brightness ${Object.entries(ramp).filter(([,r])=>r[1]>50).map(([l,r])=>l+':'+(r[0]/r[1]).toFixed(1)).join(' ')}`);};
  const index=await m.pictureIndex97(file);
  const bt={primaries:'bt709',matrix:'bt709',fullRange:false};
  const configs={plain:null,srgb:{...bt,transfer:'iec61966-2-1'},t709:{...bt,transfer:'bt709'},t170:{...bt,transfer:'smpte170m'}};
  for(const [name,colorSpace] of Object.entries(configs)){
    class D extends VideoDecoder{configure(c){super.configure(colorSpace?{...c,colorSpace}:c);}}
    const r=m.pictureReader97(index,{Decoder:D});
    try{
      const f=await r.at(T);lines.push(`${name}: format ${f.format} ${JSON.stringify(f.colorSpace)}`);
      const g=(n,d)=>{try{cmp(`${name} ${n}`,d());}catch(e){lines.push(`${name} ${n}: ${e.message}`);}};
      g('drawn',()=>px(c=>c.drawImage(f,0,0,W,H)));
      try{const bm=await createImageBitmap(f);g('bitmap',()=>px(c=>c.drawImage(bm,0,0,W,H)));}catch(e){lines.push('bitmap '+e.message);}
      try{const bm=await createImageBitmap(f,{colorSpaceConversion:'none'});g('bitmap none',()=>px(c=>c.drawImage(bm,0,0,W,H)));}catch(e){lines.push('bitmap '+e.message);}
      g('webgl',()=>{const c=document.createElement('canvas');c.width=W;c.height=H;const q=c.getContext('webgl2'),t=q.createTexture();q.bindTexture(q.TEXTURE_2D,t);q.texImage2D(q.TEXTURE_2D,0,q.RGBA,q.RGBA,q.UNSIGNED_BYTE,f);const fb=q.createFramebuffer();q.bindFramebuffer(q.FRAMEBUFFER,fb);q.framebufferTexture2D(q.FRAMEBUFFER,q.COLOR_ATTACHMENT0,q.TEXTURE_2D,t,0);const a=new Uint8Array(W*H*4);q.readPixels(0,0,W,H,q.RGBA,q.UNSIGNED_BYTE,a);if(q.getError())throw new Error('gl');return a;});
      if(name==='plain')for(const cs of [null,'srgb','t709','t170'])try{
        const size=f.allocationSize(),buf=new Uint8Array(size),t0=performance.now(),layout=await f.copyTo(buf);
        const o={format:f.format,codedWidth:f.visibleRect.width,codedHeight:f.visibleRect.height,timestamp:0,layout};if(cs)o.colorSpace=configs[cs];const n=new VideoFrame(buf,o);
        g(`copy ${cs} (${Math.round(performance.now()-t0)} ms) ${JSON.stringify(n.colorSpace)}`,()=>px(c=>c.drawImage(n,0,0,W,H)));n.close();
        if(!cs){const nv=f.format==='NV12',Y=layout[0],U=layout[1],V=layout[2];
          for(const [mn,kr,kb] of [['709',.2126,.0722],['601',.299,.114]])g('own matrix '+mn,()=>{const a=new Uint8ClampedArray(W*H*4),kg=1-kr-kb;for(let y=0;y<H;y++)for(let x=0;x<W;x++){const l=(buf[Y.offset+y*Y.stride+x]-16)/219,cx=x>>1,cy=y>>1,u=((nv?buf[U.offset+cy*U.stride+2*cx]:buf[U.offset+cy*U.stride+cx])-128)/224,w=((nv?buf[U.offset+cy*U.stride+2*cx+1]:buf[V.offset+cy*V.stride+cx])-128)/224,R=l+2*(1-kr)*w,B=l+2*(1-kb)*u,i=(y*W+x)*4;a[i]=R*255;a[i+2]=B*255;a[i+1]=(l-kr*R-kb*B)/kg*255;}return a;});}
      }catch(e){lines.push(`copy ${cs}: ${e.message}`);}
    }catch(e){lines.push(`${name}: ${e.message}`);}finally{r.close();}
  }
  cmp('player again',px(g=>g.drawImage(v,0,0,W,H)));
  return lines;
}).catch(e=>['FAILED '+e.message.slice(0,300)]);
for(const l of out)console.log('COLOUR',clip.split('/').pop(),l);}
await b.close();srv.close();
