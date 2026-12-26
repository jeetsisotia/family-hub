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
  const r=m.pictureReader97(index);const f=await r.at(T);lines.push(`format ${f.format} ${JSON.stringify(f.colorSpace)}`);
  try{cmp('drawn',px(c=>c.drawImage(f,0,0,W,H)));
  const buf=new Uint8Array(f.allocationSize()),t0=performance.now(),layout=await f.copyTo(buf);lines.push(`copied in ${Math.round(performance.now()-t0)} ms, ${buf.length} bytes`);
  for(const primaries of ['bt709','smpte170m'])for(const matrix of ['bt709','smpte170m'])for(const transfer of ['bt709','iec61966-2-1'])for(const fullRange of [true,false])try{
    const n=new VideoFrame(buf,{format:f.format,codedWidth:f.visibleRect.width,codedHeight:f.visibleRect.height,timestamp:0,layout,colorSpace:{primaries,matrix,transfer,fullRange}});
    const c=n.colorSpace,kept=c.primaries===primaries&&c.matrix===matrix&&c.transfer===transfer&&c.fullRange===fullRange;
    cmp(`p ${primaries} m ${matrix} t ${transfer} full ${fullRange} kept ${kept}`,px(g=>g.drawImage(n,0,0,W,H)));n.close();
  }catch(e){lines.push(`p ${primaries} m ${matrix} t ${transfer} full ${fullRange}: ${e.message}`);}
  }finally{r.close();}
  cmp('player again',px(g=>g.drawImage(v,0,0,W,H)));
  return lines;
}).catch(e=>['FAILED '+e.message.slice(0,300)]);
for(const l of out)console.log('COLOUR',clip.split('/').pop(),l);}
await b.close();srv.close();
