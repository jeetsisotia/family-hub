// W99: AAC-LC sound at 48 kHz stereo, written in plain JavaScript.
// Safari before version 26 can encode pictures but offers no sound encoder, so
// on those iPhones only a real-time recording was left, and a phone that cannot
// keep up saved nothing. This follows ISO/IEC 14496-3 (long and short blocks,
// mid/side stereo). It works on the finished mix, never in real time, and one
// block of 1024 silent samples comes first (PRIMING99).
export const PRIMING99=1024,CONFIG99=Uint8Array.of(0x11,0x90);
const N=1024,LONG=[0,4,8,12,16,20,24,28,32,36,40,48,56,64,72,80,88,96,108,120,132,144,160,176,196,216,240,264,292,320,352,384,416,448,480,512,544,576,608,640,672,704,736,768,800,832,864,896,928,1024],SHORT=[0,4,8,12,16,20,28,36,44,56,68,80,96,112,128];
// The code tables of the standard: length in base 36, then the code in base 36.
const BOOKS=[
  'b1ko 9dt b1kt as5 72w as0 b1kn 9do b1kl as1 736 as4 738 5h 73a 9dn 730 as6 b1ks 9dd b1kh 9ds 72p 9dy b1ki 9dm b1kr 9du 72x 9dp 73b 5n 733 9di 72s 9dh 72v 5l 72q 5i 10 5k 72t 5m 731 9dl 72r 9dg 72z 5j 735 9df 734 9dv b1ku 9dj b1kj 9dr 72o 9dq b1kg 9de b1kq as3 72y 9dk 739 5g 737 9dw 732 as7 b1km 9dc b1kp as2 72u 9dx b1kv 9dz b1kk',
  '9dv 733 9e5 86j 6z 86i 9dz 86g 9e2 86q 619 734 6w 56 617 732 614 86h 9e1 72u 86w 86f 6r 86p 9dw 72z 9dx 86k 616 730 618 5a 613 72v 6q 86t 610 58 6v 59 30 57 6t 5b 61c 86n 6s 72s 6u 5c 615 86r 61b 86o 9e4 735 9du 86s 6x 86e 86v 72w 9e0 86m 6y 72t 61d 42 612 86l 611 72y 9e3 736 9e6 72x 61a 86u 9e7 731 9dy',
  '10 49 86n 4b 5p 86o 9dn 9di as2 4a 61h 9dr 61g 61j 9dl 9dp 9dj as3 9dq arx d6be 9do 9du b1kp b1ko as8 c35k 48 61k as6 61i 739 as1 arv arw c35g 5o 73a b1kk 61l 738 arz 9dv 9dw b1km 9dk aru d6bg 86q 9dt c35n as5 b1kj c35o 86m as7 fpa6 9ds b1kl fpa5 d6bf ecmy g1ekf 86p as0 ecn0 9dm ary ecmz c35i c35m fpa4 b1ki c35h g1eke as4 b1kn fpa3 c35j c35l fpa2',
  '47 5m 86u 5o 48 86n 9dr 86r b1ko 5p 5n 86l 5l 41 86a 86o 734 as0 9dq 86p b1kq 86m 86c as2 b1km arz b1kt 45 5k 86q 49 44 86d 86s 86g as4 46 42 86f 43 40 72z 86b 72x 9dv 86j 86e as6 732 72y 9dw arw 9ds as9 86t 86k b1kr 86i 733 as7 b1kp as3 c35r 86h 731 as8 730 72w 9dx ary 9du b1kk b1kn as1 c35q arx 9dt b1kl b1ku as5 b1ks',
  'd6bj c35j b1kk b1k8 as1 b1ke b1kp c35k d6bh c35p b1kh ars 9dk 86o 9do ary b1ki c35m c35g arz 9du 86g 734 86k 9ds aru b1kj b1kb 9dn 86i 5q 48 5p 86m 9dr b1kd as0 86q 737 4b 10 4a 735 86r b1k9 b1kf 9dq 86n 5o 49 5r 86j 9dl b1kc b1km arv 9dv 86l 736 86h 9dt arx b1kn c35i b1kg art 9dp 86p 9dm arw b1ko c35l d6bg c35o c35h b1ka as3 as2 b1kl c35n d6bi',
  'b1ku asd 9dt 9dn 9dw 9dm 9ds asc b1kt as6 9dh 86i 730 735 72w 86o 9di as7 9dv 86n 61e 613 614 612 61d 86j 9dz 9dk 733 61a 48 44 46 615 72z 9dq 9dr 736 619 42 40 43 61b 737 9e2 9dj 732 617 47 41 45 618 731 9do 9e1 86m 61c 610 616 611 61f 86k 9du as8 9dg 86l 72y 734 72x 738 86p asa b1kv as9 9dy 9dp 9e0 9dl 9dx asb b1ks',
  '10 35 61j 738 86q 9dn arx b1kn 34 4c 61h 735 86k 86m 9dq 9dx 61i 61g 736 86i 86p 9dl 9dv as5 737 734 86j 86o 9dt 9ds arw asa 86r 86l 9dk 9dr arz as1 as9 b1kr 9dp 86n 9dm 9du as3 as8 b1kp b1ks ary 9do 9dw as4 as7 b1ko c35p c35q b1km as0 as2 as6 b1kq b1kt c35o c35r',
  '5e 45 5g 61c 733 86p 9e2 ase 43 30 44 5i 618 72y 739 86w 5f 42 46 5k 61a 72x 736 86t 61b 5h 5j 616 61e 730 86k 86y 735 617 619 61d 731 734 86q 9e1 86n 72w 61f 72z 732 86m 86x asc 9e0 738 737 86l 86o 86u 9dy 9e5 asd 86r 86s 86v 9dz 9e3 9e4 asf',
  '10 35 61j 86f 9da ar2 ard b1jc b1jh c348 c34t d6as d6b0 34 4c 61h 736 86i 86l 9de ar5 ar7 ark b1js c34f c34l 61i 61g 735 86g 86k 9dd ar3 arh arf b1jk c347 c34k c350 86e 734 86h 9d9 9df ar6 arg b1jg b1je b1jy c34o c356 d6aj 9db 86j 9d8 9di ar9 ari b1jf b1jx b1jw c34d c34y c353 d6ap ar4 9dc 9dg ara b1j9 b1jl b1jv c34i b1k0 c34p c357 d6ar d6ax b1j8 9dh arb b1ja b1jj b1ju c34b c34q c34z c355 d6au d6b7 d6bb b1jn arc arl b1jo b1jt c34j c34u d6al d6ah d6aq d6ay d6b5 d6ba b1jm ar8 are b1jb b1jr b1k2 c34e c34r d6ag d6b2 ecmo d6b8 ecmq b1k1 arj b1jd b1jq c34a c34g c351 c352 d6az d6b3 ecmr ecms ecmt c34w b1ji b1jp c346 c34h c34x d6ao d6aw d6b4 ecmp ecmw ecmu fpa4 c354 b1jz c349 c34n c34s d6ak d6an d6b1 d6b9 ecmx ecmz fpa5 fpa6 d6av c34c c34m c34v d6am d6ai d6at d6b6 ecmy ecmv ecn0 ecn1 fpa7',
  '6y 58 6t 612 72n 85v 9cv ar4 arb arx b1kg b1km c35p 57 40 41 59 6w 72c 72o 85x 864 9d0 ar1 ari b1k7 6s 42 56 5c 6u 614 72j 85p 861 9cu 9d8 ard as1 611 5b 5a 5d 610 72f 72p 85o 865 9cs 9da ar7 arr 72l 6x 6v 6z 613 72h 72s 860 867 9cy 9de arh ary 85t 72d 615 72e 72g 72q 85q 868 86a 9d6 ar8 arn b1kb 9cp 72m 72i 72k 72r 85m 862 9cn 9cq 9dc arf ars b1kc 9df 85u 85n 85s 85z 863 9cm 9d1 9d4 aqy are b1ka b1kh 9dd 85w 85r 85y 866 869 9cw 9d2 ar5 ar9 as2 b1ke b1kr art 9ct 9co 9cr 9cx 9d3 9db ar3 ark arz b1k6 b1ko c35m arv 9d9 9cz 9d5 9d7 ar6 ar0 arg aru b1kd b1kj b1kp c35l b1ki ar2 9dg aqz arc ara arm arp b1k8 b1kk b1kl b1kn c35n b1kq arw arj arl aro arq as0 b1k9 b1kf c35k c35q c35o c35r',
  '40 56 6p 71p 84c 85i 9br apc aqq arj b1k6 b1kj c35n b1kc c35m c35q apa 55 41 58 6k 71j 71u 842 84v 9b5 9bp 9c5 apq aqo apu ar1 b1jq 84u 6n 57 59 6o 71l 71s 83y 84j 854 9bd 9bw 9ch aq9 api aqm aqy 84d 71o 6l 6m 6q 71n 71w 841 84l 85a 9ba 9by 9c9 apt apd apx ar9 844 84a 71i 71k 71m 71t 83w 84b 84w 85f 9bi 9bv 9cc apr apb aq1 ar3 843 85b 71q 71r 71v 71x 84e 84n 855 9b8 9bm 9ca 9cj apy apz aqj ar8 84f 9bk 83z 83x 840 848 84m 852 85g 9bj 9bz 9cf apl aqn aqc aqx arr 84o 9c6 84r 84k 84q 84y 85e 85h 9bc 9bo 9c8 ap8 apw aqs aqu arh ars 84t aq7 9b6 859 858 9b2 9bb 9be 9bn 9c1 ap9 apk aqf ar7 ar5 arf b1jx 850 ari 9bt 9bf 9bg 9bl 9bu 9bx 9c3 ap7 aqa aqg ar2 arl ark b1jm b1k5 853 b1k3 9cb 9bs 9bq 9c0 9c2 9c7 apn apm aqi aqd ara b1jr aro b1js b1ka 856 b1k8 aps 9cd 9c4 ap6 9ck ape aq2 aq8 aqk arb b1jo b1jw b1jv b1jp b1kg 85d b1kr aqw apv aph app aq4 aq6 aqt arc arm arq b1k4 b1k7 b1k0 b1k9 b1kn 9b4 b1ki apf 9ce 9cg apg apj aq5 aqr aqp ar6 b1ju b1jt b1jz b1kb b1kk b1kq 9b9 b1ko aql apo aq3 aq0 aqb aqh ar4 arn arp b1k2 b1jy b1kd b1kh b1kp b1ks 9b7 c35p arg aqe aqv ar0 aqz ard are b1jn b1k1 b1ke b1kf b1kl b1km c35o c35r 9bh 9ci 851 84h 846 847 845 849 84g 84i 84s 84p 84x 84z 857 85c 9b3 54',
  'i5m94 i5m92 i5m93 i5m91 jb8j9 jb8j5 jb8j1 jb8ja jb8j2 jb8j3 jb8j4 jb8jg jb8jh jb8jj jb8ji jb8jb jb8jc jb8jf jb8jd i5m90 jb8je i5m8z h2t4f h2t4g g1ek5 h2t4e g1ek2 g1ek3 g1ek4 g1ek1 fp9y fp9z ecmx ecmt ecmv ecmr ecmu ecmq d6bb d6b9 c35l c35j c35i b1kp c35g b1ko as9 as7 as5 9e0 9dz 86y 86w 86u 73d 61m 61k 5q 4b 34 10 4a 4c 5r 61l 61n 73c 73e 86v 86x 9dy 9e1 as4 as6 as8 b1kl b1kk b1km b1kn c35h c35k d6b8 d6ba d6bc ecmw ecms g1ek0 fp9w g1ek6 fp9x i5m8y jb8ih jb8ii jb8ij jb8ik jb8il jb8im jb8ig jb8ia jb8ib jb8ic jb8id jb8ie jb8j6 jb8in jb8iv jb8iw jb8ix jb8iy jb8iz jb8iu jb8io jb8ip jb8iq jb8ir jb8is jb8it jb8if jb8j0 jb8j8 jb8j7',
].map(t=>{const list=t.split(' ');return {len:Uint8Array.from(list,x=>parseInt(x[0],36)),code:Uint32Array.from(list,x=>parseInt(x.slice(1),36))};});
// size: values per code word, base: values per digit, signed: the sign is part of the code.
const KIND=[[4,3,1],[4,3,1],[4,3,0],[4,3,0],[2,9,1],[2,9,1],[2,8,0],[2,8,0],[2,13,0],[2,13,0],[2,17,0]],MOST=[1,1,2,2,4,4,7,7,12,12,8191];
const escape=v=>2*(31-Math.clz32(v))-3;// bits after the code word of a value from 16 up

// ---- Time to frequency: DCT-IV through a complex FFT of half its size.
function dct4(n){
  const h=n/2,re=new Float64Array(h),im=new Float64Array(h),c=new Float64Array(h),s=new Float64Array(h),tc=new Float64Array(h/2),ts=new Float64Array(h/2),rev=new Uint16Array(h),bits=Math.log2(h);
  for(let k=0;k<h;k++){const a=-Math.PI*(4*k+1)/(4*n);c[k]=Math.cos(a);s[k]=Math.sin(a);let r=0;for(let b=0;b<bits;b++)r|=(k>>b&1)<<(bits-1-b);rev[k]=r;}
  for(let k=0;k<h/2;k++){tc[k]=Math.cos(-2*Math.PI*k/h);ts[k]=Math.sin(-2*Math.PI*k/h);}
  return (u,out)=>{
    for(let k=0;k<h;k++){const a=u[2*k],b=u[n-1-2*k],j=rev[k];re[j]=a*c[k]-b*s[k];im[j]=a*s[k]+b*c[k];}
    for(let size=2;size<=h;size*=2){const half=size/2,step=h/size;
      for(let i=0;i<h;i+=size)for(let k=0;k<half;k++){const p=i+k,q=p+half,w=k*step,x=re[q]*tc[w]-im[q]*ts[w],y=re[q]*ts[w]+im[q]*tc[w];re[q]=re[p]-x;im[q]=im[p]-y;re[p]+=x;im[p]+=y;}}
    for(let k=0;k<h;k++){out[2*k]=re[k]*c[k]-im[k]*s[k];out[n-1-2*k]=-(re[k]*s[k]+im[k]*c[k]);}
  };
}
// n coefficients from 2n windowed samples, at the scale of the standard.
function mdct(n){
  const run=dct4(n),u=new Float64Array(n),h=n/2;
  return (x,out)=>{for(let i=0;i<h;i++){u[i]=-x[3*h-1-i]-x[3*h+i];u[h+i]=x[i]-x[n-1-i];}run(u,out);for(let i=0;i<n;i++)out[i]*=2;};
}
const slope=n=>Float64Array.from({length:n},(_,i)=>Math.sin(Math.PI*(i+.5)/(2*n)));

// ---- What the ear does not notice.
const bark=f=>13*Math.atan(.00076*f)+3.5*Math.atan((f/7500)**2);
const quiet=f=>{const k=Math.max(.05,f/1000);return 3.64*k**-.8-6.5*Math.exp(-.6*(k-3.3)**2)+.001*k**4;};
function model(offsets,n){
  const bands=offsets.length-1,centre=[],floor=new Float64Array(bands),spread=[];
  for(let b=0;b<bands;b++){
    const from=offsets[b]*24000/n,to=offsets[b+1]*24000/n;centre.push(bark((from+to)/2));
    let low=Infinity;for(let i=0;i<4;i++)low=Math.min(low,quiet(from+(to-from)*(i+.5)/4));
    floor[b]=10**(Math.min(low,60)/10-9.6)*(32768*.64*n)**2/8;
  }
  for(let b=0;b<bands;b++)spread.push(Float64Array.from(centre,z=>{const d=centre[b]-z;return 10**(-(d>=0?15*d:-27*d)/10);}));
  return {bands,floor,spread};
}

export class AacEncoder99{
  constructor(bitrate=128000){
    if(!(bitrate>=64000&&bitrate<=320000))throw new Error('Unsupported AAC bit rate.');
    this.mean=bitrate*N/48000;this.store=this.mean*2;this.cut=bitrate<112000?14000:bitrate<176000?16500:20000;
    this.long={run:mdct(N),slope:slope(N),model:model(LONG,N),offsets:LONG};this.short={run:mdct(128),slope:slope(128),model:model(SHORT,128),offsets:SHORT};
    this.past=[null,null];this.type=0;this.bytes=new Uint8Array(8192);
  }
  // Is there a sudden start where only short blocks keep the time before it quiet?
  attack(x){
    let before=0,last=x[319]??0;const energy=[];
    for(let k=0;k<10;k++){let e=0;for(let i=320+k*128;i<448+k*128;i++){const d=x[i]-last;last=x[i];e+=d*d;}energy.push(e);}
    before=energy[0];
    for(let k=1;k<10;k++){if(energy[k]>before*10&&energy[k]>128*2e4)return k;before=Math.max(before*.7,energy[k]);}
    return 0;
  }
  spectrum(x,type){
    const out=new Float64Array(N),w=new Float64Array(2*N);
    if(type===2){
      const s=this.short.slope,y=new Float64Array(128),part=new Float64Array(256);
      for(let k=0;k<8;k++){for(let i=0;i<128;i++){part[i]=x[448+k*128+i]*s[i];part[128+i]=x[576+k*128+i]*s[127-i];}this.short.run(part,y);out.set(y,k*128);}
      return out;
    }
    const l=this.long.slope,s=this.short.slope;
    for(let i=0;i<N;i++){
      w[i]=x[i]*(type===3?(i<448?0:i<576?s[i-448]:1):l[i]);
      w[N+i]=x[N+i]*(type===1?(i<448?1:i<576?s[575-i]:0):l[N-1-i]);
    }
    this.long.run(w,out);return out;
  }
  // channels: two arrays of 2048 samples (16-bit scale), half of them already
  // heard in the block before; next: the block after it, to prepare for a start.
  encode(channels,next){
    const now=channels.some(x=>this.attack(x)),soon=next?.some(x=>this.attack(x));
    const type=now||soon&&this.type===2?2:soon?1:this.type===2?3:0;this.type=type;
    const short=type===2,set=short?this.short:this.long,spectra=channels.map(x=>this.spectrum(x,type));
    let groups=[1];
    if(short){
      // Windows of similar loudness share their scale factors.
      const e=Array.from({length:8},(_,k)=>spectra.reduce((sum,s)=>{for(let i=k*128;i<k*128+128;i++)sum+=s[i]*s[i];return sum;},1));
      groups=[1];for(let k=1;k<8;k++)if(e[k]<e[k-1]*4&&e[k]>e[k-1]/4)groups[groups.length-1]++;else groups.push(1);
    }
    // One list of bands: for short blocks the windows of a group side by side.
    const n=short?128:N,width=24000/n;let last=set.offsets.findIndex(o=>o*width>=this.cut);if(last<0)last=set.offsets.length-1;
    const offsets=[0],home=[];let at=0,window=0;
    const lists=spectra.map(()=>new Float64Array(N));
    for(const [g,count] of groups.entries()){
      for(let b=0;b<last;b++){
        const from=set.offsets[b],size=set.offsets[b+1]-from;
        for(let k=0;k<count;k++){for(const [c,s] of spectra.entries())for(let i=0;i<size;i++)lists[c][at+i]=s[(window+k)*n+from+i];at+=size;}
        offsets.push(at);home.push([g,b,count]);
      }
      window+=count;
    }
    const allowed=lists.map((x,c)=>this.thresholds(x,offsets,home,set.model,last,groups,short,c));
    // Mid and side where that is cheaper, band by band.
    const side=home.map((_,b)=>{
      let el=1e-9,er=1e-9,em=1e-9,es=1e-9;for(let i=offsets[b];i<offsets[b+1];i++){const l=lists[0][i],r=lists[1][i];el+=l*l;er+=r*r;em+=(l+r)**2/4;es+=(l-r)**2/4;}
      const t=Math.min(allowed[0][b],allowed[1][b])/2,cost=(e,t)=>Math.log2(1+e/t);
      if(cost(em,t)+cost(es,t)>=cost(el,allowed[0][b])+cost(er,allowed[1][b]))return 0;
      for(let i=offsets[b];i<offsets[b+1];i++){const l=lists[0][i],r=lists[1][i];lists[0][i]=(l+r)/2;lists[1][i]=(l-r)/2;}
      allowed[0][b]=allowed[1][b]=t;return 1;
    });
    const ready=lists.map((x,c)=>this.prepare(x,offsets,allowed[c]));
    // The finest noise that fits. Room that is left makes the sound better than
    // the ear asks for; a difficult block may use what easy ones have saved.
    const ask=Math.min(11000,this.mean+this.store*.5),spare=Math.min(ask,this.mean*.97+this.store*.05),head=40+side.length;
    const attempt=f=>{const parts=ready.map(r=>this.quantize(r,offsets,home,2**f,short));return {parts,bits:head+parts.reduce((s,p)=>s+p.bits,0)};};
    let best=attempt(0),low=0,high=0,room=ask;
    if(best.bits>ask){
      while((best=attempt(high+=2)).bits>ask){low=high;if(high>=40)throw new Error('The sound could not be encoded.');}
    }else if(best.bits<spare){
      room=spare;let t=null;while(low>-16&&(t=attempt(low-=4)).bits<=spare){best=t;high=low;}
    }
    for(let k=0;k<5&&high-low>.1;k++){const mid=(low+high)/2,t=attempt(mid);if(t.bits<=room){best=t;high=mid;}else low=mid;}
    const data=this.write(best.parts,type,groups,last,side,home,offsets);
    this.store=Math.max(0,Math.min(this.mean*4,this.store+this.mean-data.length*8));
    return data;
  }
  thresholds(x,offsets,home,m,last,groups,short,channel){
    const total=home.length,e=new Float64Array(total),snr=new Float64Array(total),t=new Float64Array(total);
    for(let b=0;b<total;b++){
      let sum=0,logs=0;const n=offsets[b+1]-offsets[b];for(let i=offsets[b];i<offsets[b+1];i++){const p=x[i]*x[i]+1e-3;sum+=p;logs+=Math.log2(p);}
      e[b]=sum;const flat=2**(logs/n)/(sum/n),tone=Math.min(1,Math.max(0,-10*Math.log10(flat)/18));snr[b]=10**(-(8+14*tone)/10);
    }
    for(let b=0;b<total;b++){
      const [g,sfb,count]=home[b],base=b-sfb;let sum=0;for(let k=0;k<last;k++)sum+=e[base+k]*snr[base+k]*m.spread[sfb][k];
      // Never above the band's own share, so that no band is lost to a loud neighbour alone.
      t[b]=Math.max(Math.min(sum,e[b]*.5),m.floor[sfb]*count);
    }
    if(!short){const old=this.past[channel];this.past[channel]=t.slice();if(old)for(let b=0;b<total;b++)t[b]=Math.max(Math.min(t[b],old[b]*4),m.floor[home[b][1]]);}else this.past[channel]=null;
    return t;
  }
  prepare(x,offsets,allowed){
    const p=new Float64Array(N),bands=offsets.length-1,root=new Float64Array(bands),peak=new Float64Array(bands),energy=new Float64Array(bands);
    for(let b=0;b<bands;b++)for(let i=offsets[b];i<offsets[b+1];i++){const a=Math.abs(x[i]),r=Math.sqrt(a);p[i]=r*Math.sqrt(r);root[b]+=r;energy[b]+=a*a;if(p[i]>peak[b])peak[b]=p[i];}
    return {x,p,root,peak,energy,allowed};
  }
  quantize({x,p,root,peak,energy,allowed},offsets,home,factor,short){
    const bands=home.length,q=new Int32Array(N),scale=new Int32Array(bands).fill(-1);
    // Noise of a step 2^(s/4): (4/27) * 2^(3s/8) * sum of the square roots.
    let first=-1,high=0;
    for(let b=0;b<bands;b++){
      const noise=allowed[b]*factor;if(energy[b]<=noise||!root[b])continue;
      let s=Math.floor(8/3*Math.log2(noise*6.75/root[b]));s=Math.max(s,Math.ceil(16/3*Math.log2(peak[b]/8190)));
      scale[b]=Math.max(0,Math.min(255,s+100));if(first<0)first=b;high=Math.max(high,scale[b]);
    }
    // Neighbours may differ by at most 60 steps; finer is always allowed.
    let before=-1;for(let b=0;b<bands;b++)if(scale[b]>=0){if(before>=0)scale[b]=Math.min(scale[b],before+60);before=scale[b];}
    before=-1;for(let b=bands-1;b>=0;b--)if(scale[b]>=0){if(before>=0)scale[b]=Math.min(scale[b],before+60);before=scale[b];}
    let bits=0,sf=-1,global=100;const most=new Int32Array(bands);
    for(let b=0;b<bands;b++){
      if(scale[b]<0)continue;const k=2**(-3/16*(scale[b]-100));let m=0;
      for(let i=offsets[b];i<offsets[b+1];i++){const v=Math.min(8191,Math.floor(p[i]*k+.4054));if(v){q[i]=x[i]<0?-v:v;if(v>m)m=v;}}
      most[b]=m;if(!m){scale[b]=-1;continue;}
      if(sf<0)global=scale[b];else bits+=BOOKS[11].len[scale[b]-sf+60];if(sf<0)bits+=BOOKS[11].len[60];sf=scale[b];
    }
    // The cheapest book for every band, counting what a change of book costs.
    const long=short?7:9,unit=short?7:31,choice=[],INF=1e9;let cost=new Float64Array(12).fill(INF);cost[0]=0;
    for(let b=0;b<bands;b++){
      const start=b===0||home[b][0]!==home[b-1][0],from=new Int8Array(12),now=new Float64Array(12).fill(INF);
      let cheapest=0;for(let c=1;c<12;c++)if(cost[c]<cost[cheapest])cheapest=c;
      for(let c=0;c<12;c++){
        if(c===0?most[b]>0:most[b]>MOST[c-1]||most[b]===0)continue;
        const change=cost[cheapest]+long,stay=start?INF:cost[c];from[c]=change<=stay?cheapest:c;
        now[c]=Math.min(change,stay)+(c?this.count(q,offsets[b],offsets[b+1],c-1):0);
      }
      choice.push(from);cost=now;
    }
    const book=new Uint8Array(bands);let c=0;for(let k=1;k<12;k++)if(cost[k]<cost[c])c=k;bits+=cost[c];
    for(let b=bands-1;b>=0;b--){book[b]=c;c=choice[b][c];}
    // Runs longer than a length field can say take a second one.
    for(let b=0,run=0;b<bands;b++){run=b&&home[b][0]===home[b-1][0]&&book[b]===book[b-1]?run+1:1;if(run%unit===0)bits+=short?3:5;}
    return {q,scale,global,book,bits:bits+11};
  }
  count(q,from,to,c){
    const [size,base,signed]=KIND[c],len=BOOKS[c].len,shift=signed?(base-1)/2:0;let bits=0;
    for(let i=from;i<to;i+=size){
      let k=0;for(let j=0;j<size;j++){let v=q[i+j];if(!signed&&v){bits++;if(v<0)v=-v;if(v>15&&c===10){bits+=escape(v);v=16;}}k=k*base+v+shift;}
      bits+=len[k];
    }
    return bits;
  }
  write(parts,type,groups,last,side,home,offsets){
    const out=this.bytes;let pos=0,hold=0,held=0;const short=type===2,bands=home.length;
    const put=(v,n)=>{while(n>0){const k=Math.min(n,8-held);hold=hold<<k|(v>>>(n-k))&((1<<k)-1);held+=k;n-=k;if(held===8){out[pos++]=hold;hold=held=0;}}};
    put(1,3);put(0,4);put(1,1);put(0,1);put(type,2);put(0,1);
    if(short){put(last,4);let bit=[];groups.forEach(n=>{bit.push(0);for(let i=1;i<n;i++)bit.push(1);});for(const b of bit.slice(1))put(b,1);}else{put(last,6);put(0,1);}
    const some=side.some(Boolean);put(some?1:0,2);if(some)for(const s of side)put(s,1);
    const field=short?3:5,unit=(1<<field)-1;
    for(const {q,scale,global,book} of parts){
      put(global,8);
      for(let b=0;b<bands;){let e=b+1;while(e<bands&&home[e][0]===home[b][0]&&book[e]===book[b])e++;put(book[b],4);let n=e-b;while(n>=unit){put(unit,field);n-=unit;}put(n,field);b=e;}
      let sf=global;for(let b=0;b<bands;b++)if(book[b]){const d=scale[b]-sf+60;put(BOOKS[11].code[d],BOOKS[11].len[d]);sf=scale[b];}
      put(0,3);// no pulses, no noise shaping, no gain control
      for(let b=0;b<bands;b++){
        if(!book[b])continue;const c=book[b]-1,[size,base,signed]=KIND[c],{len,code}=BOOKS[c],shift=signed?(base-1)/2:0;
        for(let i=offsets[b];i<offsets[b+1];i+=size){
          let k=0;for(let j=0;j<size;j++)k=k*base+(signed?q[i+j]+shift:Math.min(Math.abs(q[i+j]),c===10?16:15));
          put(code[k],len[k]);
          if(!signed)for(let j=0;j<size;j++)if(q[i+j])put(q[i+j]<0?1:0,1);
          if(c===10)for(let j=0;j<size;j++){const v=Math.abs(q[i+j]);if(v>15){const e=31-Math.clz32(v);for(let z=4;z<e;z++)put(1,1);put(0,1);put(v-(1<<e),e);}}
        }
      }
    }
    put(7,3);if(held)put(0,8-held);return out.slice(0,pos);
  }
}
// The whole mix as packets. pcm: 48 kHz stereo, an AudioBuffer or a block reader.
export async function encodeAac99(pcm,samples,{bitrate=128000,signal,onProgress=()=>{},pause=()=>new Promise(r=>setTimeout(r))}={}){
  const encoder=new AacEncoder99(bitrate),count=Math.ceil((samples+PRIMING99)/N),packets=[];
  const block=async from=>{
    const out=[new Float64Array(N),new Float64Array(N)],n=Math.min(N,samples-from,pcm.length-from);
    if(from>=0&&n>0){const got=pcm.read?await pcm.read(from,n):[0,1].map(c=>pcm.getChannelData(c).subarray(from,from+n));
      for(let c=0;c<2;c++)for(let i=0;i<n;i++){const v=got[c][i];if(!Number.isFinite(v))throw new Error('Invalid sound sample.');out[c][i]=Math.max(-1,Math.min(1,v))*32767;}}
    return out;
  };
  const join=(a,b)=>a.map((x,c)=>{const y=new Float64Array(2*N);y.set(x);y.set(b[c],N);return y;});
  let a=await block(-N),b=await block(0),rest=Date.now();
  for(let i=0;i<count;i++){
    const c=await block((i+1)*N);packets.push({timestamp:Math.round((i*N-PRIMING99)*1e6/48000),data:encoder.encode(join(a,b),join(b,c))});a=b;b=c;
    if(Date.now()-rest>40){onProgress((i+1)/count);await pause();rest=Date.now();}
    if(signal?.aborted)throw new DOMException('Offline export cancelled.','AbortError');
  }
  onProgress(1);return {description:CONFIG99.slice(),packets};
}
// The same packets with a small header each, as a file a browser can decode.
const RATES=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000];
export function adts99(packets,rate=48000,channels=2){
  const index=RATES.indexOf(rate);if(index<0||channels!==1&&channels!==2)throw new Error('Unsupported AAC sound.');
  const parts=[];for(const data of packets){const n=data.length+7;parts.push(Uint8Array.of(0xff,0xf1,0x40|index<<2,channels<<6|n>>11,n>>3&255,(n&7)<<5|0x1f,0xfc),data);}
  const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;
}
// One silent block: no bands at all, for one or two channels.
const SILENT=[null,Uint8Array.of(0,0xc8,0,7),Uint8Array.of(0x21,0,0x03,0x20,0x64,0x1c)];
const LEAD=4;let lost=null;
const contexts=()=>globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext;
async function decode(packets,rate,channels,signal){
  const Context=contexts();if(typeof Context!=='function')throw new Error('Sound decoding is unavailable in this browser.');
  let timer;const file=adts99(packets,rate,channels).buffer,work=new Context(channels,1,rate).decodeAudioData(file);
  const buffer=await Promise.race([work,new Promise((_,no)=>{timer=setTimeout(()=>no(new Error('Sound decoding timed out.')),15000);})]).finally(()=>clearTimeout(timer));
  if(signal?.aborted)throw new DOMException('Offline export cancelled.','AbortError');
  if(buffer.sampleRate!==rate)throw new Error('Unexpected decoded sound.');return buffer;
}
// Some decoders leave out the start of such a file, each its own number of
// samples. Measure it once with a known noise instead of assuming it.
async function measure(){
  const n=12*N,pcm=new Float32Array(n);let seed=0x46713781,low=0;
  for(let i=0;i<n;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;low=.8*low+.2*(seed/2147483648-1);pcm[i]=low*.8;}
  const {packets}=await encodeAac99({length:n,getChannelData:()=>pcm},n,{bitrate:192000}),heard=(await decode(packets.map(p=>p.data),48000,2)).getChannelData(0);
  let best=-1,second=-1,drop=0;
  for(let d=0;d<=3*N;d++){let xy=0,xx=0,yy=0;for(let i=6*N;i<8*N;i++){const x=pcm[i],y=heard[i+PRIMING99-d];xy+=x*y;xx+=x*x;yy+=y*y;}
    const score=xy/Math.sqrt(xx*yy||1);if(score>best){if(Math.abs(d-drop)>64)second=best;best=score;drop=d;}else if(Math.abs(d-drop)>64&&score>second)second=score;}
  if(!(best>.9&&second<.5))throw new Error('The delay of the sound decoder could not be measured.');return drop;
}
// Packets skip to skip+count of a list, decoded in their exact place. Packets
// before them only warm the decoder up; give one more after them if there is one.
export async function decodeAac99(packets,skip,count,{rate=48000,channels=2,signal}={}){
  lost??=measure().catch(error=>{lost=null;throw error;});const drop=await lost,lead=Math.max(0,LEAD-skip);
  const buffer=await decode([...Array(lead).fill(SILENT[channels]),...packets],rate,channels,signal),from=(lead+skip)*N-drop,to=from+count*N;
  // A decoder may keep back the end of the very last block; that is never more than its delay.
  if(buffer.length<to-(skip+count===packets.length?2*N+drop:0))throw new Error('Missing decoded sound.');
  return Array.from({length:channels},(_,c)=>{const out=new Float32Array(count*N);out.set(buffer.getChannelData(Math.min(c,buffer.numberOfChannels-1)).subarray(from,Math.min(to,buffer.length)));return out;});
}
