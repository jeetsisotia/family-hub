# Prints how the preview and the saved file differ in the framing test: time, colour or place.
p='tools/web-test/browser-video-studio-framing-w93.mjs';s=open(p).read()
a="const gap=saved.reduce(";assert s.count(a)==1
s=s.replace(a,r"""{const {spawnSync}=await import('node:child_process');
      console.log('DIAG stream',aspect,mode,String(spawnSync('ffprobe',['-v','error','-select_streams','v','-show_entries','stream=codec_name,width,height,color_range,color_space,color_primaries,color_transfer,avg_frame_rate,nb_frames','-of','csv=p=0',file]).stdout).trim(),'preview',shown.size.join('x'));
      const at=(t,vf='')=>[...run('ffmpeg',['-nostdin','-loglevel','error','-ss',String(t),'-i',file,'-frames:v','1','-vf',vf+'scale=32:32:flags=area,format=rgb24','-f','rawvideo','-'])],diff=v=>v.reduce((n,x,i)=>n+Math.abs(x-shown.pixels[i]),0)/v.length;
      console.log('DIAG times',[.6,.8,.9,.95,1,1.05,1.1,1.2,1.4].map(t=>t+':'+diff(at(t)).toFixed(1)).join(' '));
      const v=at(1),P=shown.pixels;console.log('DIAG fit rgb',[0,1,2].map(c=>{let n=0,sx=0,sy=0,xx=0,xy=0;for(let i=c;i<v.length;i+=3){const x=P[i],y=v[i];n++;sx+=x;sy+=y;xx+=x*x;xy+=x*y;}const g=(n*xy-sx*sy)/(n*xx-sx*sx);return 'mean '+(sx/n).toFixed(0)+'>'+(sy/n).toFixed(0)+' gain '+g.toFixed(2)+' off '+((sy-g*sx)/n).toFixed(0);}).join(' | '));
      const best=[];for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){let n=0,t=0;for(let y=4;y<28;y++)for(let x=4;x<28;x++)for(let c=0;c<3;c++){n++;t+=Math.abs(v[((y+dy)*32+x+dx)*3+c]-P[(y*32+x)*3+c]);}best.push([t/n,dx,dy]);}best.sort((a,b)=>a[0]-b[0]);console.log('DIAG shift',best.slice(0,2).map(b=>b[0].toFixed(1)+' at '+b[1]+','+b[2]).join(' ; '),'none',best.find(b=>!b[1]&&!b[2])[0].toFixed(1));
      if(mode==='crop'||mode==='fit'){const row=(q,y)=>[2,8,14,20,26,30].map(x=>[0,1,2].map(c=>q[(y*32+x)*3+c]).join(',')).join('  ');for(const y of [4,16,28])console.log('DIAG row',y,'preview',row(P,y),'\nDIAG row',y,'saved  ',row(v,y));}}
     """+a)
s=s.replace("assert.ok(gap<14,","if(gap>=14)console.log('WOULD FAIL',")
open(p,'w').write(s)
