// W136: sounds and simple music that are calculated on the device. Nothing is
// downloaded and nobody holds rights in them. The same name always gives the same
// samples, so an edit sounds the same again.
export const RATE136=48000,MUSIC_LIMIT136=420;
const TAU=Math.PI*2,hz=n=>440*2**((n-69)/12);
// Always the same noise: no chance, and no two sounds share it.
function noise(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/2147483648-1;};}
const attack=(t,s)=>t<s?t/s:1;
// Adds f(seconds) to the buffer from a moment on. What runs over the end comes in at
// the beginning when the piece is repeated.
function put(b,at,len,f,wrap=false){const from=Math.round(at*RATE136),n=Math.round(len*RATE136);for(let i=0;i<n;i++){let k=from+i;if(k>=b.length){if(!wrap)break;k%=b.length;}b[k]+=f(i/RATE136);}}
const VOICES={
  keys:(f,v,l)=>t=>v*attack(t,.004)*Math.min(1,(l-t)/.03)*Math.exp(-t*2.4)*(Math.sin(TAU*f*t)+.45*Math.exp(-t*3)*Math.sin(TAU*2*f*t)+.18*Math.exp(-t*6)*Math.sin(TAU*3*f*t)+.08*Math.exp(-t*9)*Math.sin(TAU*4.01*f*t)),
  pluck:(f,v,l)=>t=>v*attack(t,.002)*Math.min(1,(l-t)/.02)*Math.exp(-t*7)*(Math.sin(TAU*f*t)+.6*Math.exp(-t*8)*Math.sin(TAU*2*f*t)+.35*Math.exp(-t*14)*Math.sin(TAU*3*f*t)),
  pad:(f,v,l)=>t=>v*Math.min(1,t/.6,(l-t)/.6)*(Math.sin(TAU*f*t)+.7*Math.sin(TAU*f*1.004*t+1)+.25*Math.sin(TAU*2*f*.998*t))/1.6,
  bass:(f,v,l)=>t=>v*attack(t,.006)*Math.min(1,(l-t)/.04)*Math.exp(-t*1.6)*(Math.sin(TAU*f*t)+.3*Math.sin(TAU*2*f*t)+.1*Math.sin(TAU*3*f*t))
};
const LENGTH={keys:1.8,pluck:.7,pad:0,bass:.5};
function drum(kind,v,seed){const n=noise(seed);let last=0,low=0;
  if(kind==='kick')return [.28,t=>v*Math.exp(-t*14)*attack(t,.001)*Math.sin(TAU*(48*t+(1-Math.exp(-t*38))*3.1))];
  if(kind==='snare')return [.2,t=>v*(Math.exp(-t*22)*.75*n()+Math.exp(-t*26)*.5*Math.sin(TAU*185*t))];
  if(kind==='clap')return [.22,t=>{const x=n();low+=(x-low)*.45;return v*(x-low)*1.3*(t<.03?Math.exp(-(t%.01)*220):Math.exp(-(t-.03)*24));}];
  return [.06,t=>{const x=n(),h=x-last;last=x;return v*h*.6*Math.exp(-t*70);}];
}
function hits(b,kind,v,seed,at){const [len,f]=drum(kind,v,seed);put(b,at,len,f,true);}
// The length of a sound, then what is heard at each moment.
const bell=(f,v,d,parts=[1,2.76,5.4])=>t=>v*attack(t,.002)*parts.reduce((s,p,i)=>s+Math.exp(-t*d*(1+i*1.4))*Math.sin(TAU*f*p*t)/(1+i*1.3),0);
const EFFECTS=[
  ['whoosh','Whoosh','swipe change fast',.7,b=>{const n=noise(11);let a=0,c=0;put(b,0,.7,t=>{const k=Math.sin(Math.PI*t/.7)**2,q=.02+.3*k;a+=(n()-a)*q;c+=(a-c)*.04;return (a-c)*k*2.2;});}],
  ['pop','Pop','bubble appear',.16,b=>put(b,0,.16,t=>.8*attack(t,.002)*Math.exp(-t*30)*Math.sin(TAU*(380*t+1500*t*t)))],
  ['click','Click','button tap',.05,b=>{const n=noise(5);put(b,0,.05,t=>Math.exp(-t*190)*(.5*n()+.6*Math.sin(TAU*1900*t)));}],
  ['ding','Ding','bell idea right',1.4,b=>put(b,0,1.4,bell(1318.5,.55,3.2))],
  ['chime','Success','win done right',1.5,b=>[72,76,79,84].forEach((n,i)=>put(b,i*.11,1.1,VOICES.keys(hz(n),.42,1.1)))],
  ['wrong','Wrong','fail no error',.7,b=>[[0,55],[.24,50]].forEach(([at,n])=>put(b,at,.38,t=>.4*attack(t,.005)*Math.min(1,(.38-t)/.05)*Math.tanh(3*Math.sin(TAU*hz(n)*t))))],
  ['boom','Boom','impact deep trailer',2,b=>{const n=noise(21);let a=0;put(b,0,2,t=>{a+=(n()-a)*.03;return attack(t,.002)*(.8*Math.exp(-t*2.6)*Math.sin(TAU*(34*t+(1-Math.exp(-t*9))*3))+1.8*a*Math.exp(-t*5));});}],
  ['riser','Riser','build tension before',2.5,b=>{const n=noise(31);let a=0;put(b,0,2.5,t=>{const k=t/2.5;a+=(n()-a)*(.03+.4*k*k);return Math.min(1,(2.5-t)/.04)*k*k*(.7*a+.22*Math.sin(TAU*(180*t+110*t*t)));});}],
  ['drums','Drum roll','wait surprise',2.2,b=>{for(let i=0;i<44;i++){const [l,f]=drum('snare',.16+.5*(i/44)**2,100+i);put(b,i*.045,l,f);}const [l,f]=drum('kick',.9,1);put(b,1.98,Math.min(l,.21),f);}],
  ['applause','Applause','clap crowd bravo',3,b=>{const n=noise(41);for(let i=0;i<340;i++){const at=Math.abs(n())*2.7,[l,f]=drum('clap',.09+.05*Math.abs(n()),200+i);put(b,at,l,f);}const L=b.length;for(let i=0;i<L;i++)b[i]*=Math.min(1,i/9600,(L-i)/43200);}],
  ['camera','Camera','photo shutter picture',.32,b=>{const n=noise(51);for(const [at,v] of [[0,.8],[.11,.5],[.17,.65]]){let q=0;put(b,at,.09,t=>{const x=n(),y=x-q;q=x;return v*y*.5*Math.exp(-t*85);});}}],
  ['count','3, 2, 1, go','countdown start timer',3.6,b=>{for(let i=0;i<3;i++)put(b,i,.16,t=>.5*attack(t,.003)*Math.min(1,(.16-t)/.02)*Math.sin(TAU*880*t));put(b,3,.55,t=>.5*attack(t,.003)*Math.min(1,(.55-t)/.05)*Math.sin(TAU*1760*t));}]
];
// Four bars that repeat. Chords as notes; the melody in eighths, 0 is a rest.
const MUSIC=[
  {id:'calm',name:'Calm',words:'soft slow quiet travel',bpm:76,chords:[[57,60,64,67],[53,57,60,64],[48,55,60,64],[55,59,62,67]],melody:'76 0 72 0 71 0 67 0 69 0 72 0 76 0 0 0 79 0 76 0 74 0 72 0 71 0 0 0 67 0 0 0',lead:'keys',pad:.13,bass:.2},
  {id:'happy',name:'Happy',words:'fun light children summer',bpm:112,chords:[[48,52,55],[55,59,62],[57,60,64],[53,57,60]],melody:'72 76 79 0 76 0 72 0 74 79 0 74 71 0 74 0 72 76 81 0 79 76 72 0 77 0 76 74 72 0 67 0',lead:'pluck',pad:.05,bass:.26,beat:['k...c...k.k.c...','x.x.x.x.x.x.x.x.']},
  {id:'beat',name:'Relaxed beat',words:'lofi study chill vlog',bpm:82,chords:[[50,53,57,60],[55,59,62,65],[48,52,55,59],[57,60,64,67]],melody:'0 0 77 76 0 72 0 0 0 0 74 0 71 0 0 0 0 0 76 74 0 71 0 0 72 0 0 0 0 0 0 0',lead:'keys',pad:.1,bass:.3,beat:['k...s...kk..s...','x.xxx.x.x.xxx.x.']},
  {id:'dance',name:'Dance',words:'party upbeat fast energy',bpm:124,chords:[[57,60,64],[53,57,60],[48,52,55],[55,59,62]],melody:'81 0 81 79 0 76 0 72 77 0 77 76 0 72 0 69 76 0 76 74 0 72 0 67 74 0 74 71 0 74 76 0',lead:'pluck',pad:.07,bass:.32,off:true,beat:['k...k...k...k...','..x...x...x...x.','clap']},
  {id:'cinema',name:'Cinematic',words:'epic emotional story film',bpm:66,chords:[[45,57,60,64],[41,53,57,60],[48,55,60,64],[43,55,59,62]],melody:'0 0 0 0 76 0 0 0 0 0 0 0 72 0 74 0 0 0 0 0 79 0 0 0 0 0 0 0 74 0 71 0',lead:'keys',pad:.24,bass:.26,beat:['k...............','................']},
  {id:'raga',name:'Festive',words:'indian celebration wedding diwali',bpm:104,chords:[[50,57,62],[50,57,62],[55,62,67],[50,57,62]],melody:'74 75 78 0 79 78 75 74 78 79 81 0 79 0 78 0 82 81 79 78 79 0 81 0 78 75 74 0 75 0 74 0',lead:'pluck',pad:.1,bass:.24,beat:['k..k..k.k.k.c...','x.xx.x.xx.xx.xxx']}
];
export const SOUNDS136=Object.freeze(EFFECTS.map(([id,name,words,seconds])=>Object.freeze({id,name,words,seconds,music:false})));
export const MUSIC136=Object.freeze(MUSIC.map(m=>Object.freeze({id:m.id,name:m.name,words:m.words,music:true})));
export const sound136=id=>[...SOUNDS136,...MUSIC136].find(s=>s.id===id)??null;
export function find136(text){const w=String(text).toLowerCase().split(/\s+/).filter(Boolean),all=[...SOUNDS136,...MUSIC136];return w.length?all.filter(s=>w.every(x=>(s.name+' '+s.words+(s.music?' music':'')).toLowerCase().split(/[\s,]+/).some(y=>y.startsWith(x)))):[];}
const DRUMS={k:'kick',s:'snare',c:'clap'},steps=text=>Array.from(text,c=>DRUMS[c]??'');
function loop(m){
  const beat=60/m.bpm,bar=4*beat,b=new Float32Array(Math.round(4*bar*RATE136)),lead=m.melody.split(' ').map(Number);
  m.chords.forEach((c,i)=>{
    for(const n of c)put(b,i*bar,bar+.5,VOICES.pad(hz(n),m.pad/Math.sqrt(c.length),bar+.5),true);
    const root=hz(c[0]>=48?c[0]-12:c[0]);for(let q=0;q<8;q++)if(m.off?q%2===1:q===0||q===3||q===4&&!!m.beat)put(b,i*bar+q*beat/2,LENGTH.bass,VOICES.bass(root,m.bass,LENGTH.bass),true);
    if(!m.beat)[0,1,2,3,2,1].forEach((k,q)=>put(b,i*bar+q*bar/6,1.6,VOICES.keys(hz(c[k%c.length]+12),.1,1.6),true));
    if(m.beat){const main=steps(m.beat[0]);for(let q=0;q<16;q++){const at=i*bar+q*beat/4;if(main[q])hits(b,main[q],main[q]==='kick'?.5:.24,300+i*16+q,at);if(m.beat[1][q]==='x')hits(b,'hat',q%4===2?.13:.08,400+i*16+q,at);}
      if(m.beat[2])for(const q of [1,3])hits(b,m.beat[2],.22,500+q,i*bar+q*beat);}
  });
  lead.forEach((n,q)=>{if(n)put(b,q*beat/2,LENGTH[m.lead],VOICES[m.lead](hz(n),.2,LENGTH[m.lead]),true);});
  return b;
}
// One height for all, never beyond the limit of the file.
function level(b,to){let top=0;for(const v of b)top=Math.max(top,Math.abs(v));if(!(top>0))throw new Error('This device could not make that sound.');const k=to/top;for(let i=0;i<b.length;i++)b[i]*=k;return b;}
// Whole samples for a WAV file. Music lasts as long as asked and fades away at its end.
export function make136(id,seconds=30){
  let b;const e=EFFECTS.find(x=>x[0]===id),m=MUSIC.find(x=>x.id===id);
  if(e){b=new Float32Array(Math.round(e[3]*RATE136));e[4](b);level(b,.8);const n=Math.min(480,b.length>>2);for(let i=0;i<n;i++)b[b.length-1-i]*=i/n;}
  else if(m){
    if(!Number.isFinite(seconds)||seconds<=0)throw new Error('Choose how long the music lasts.');
    const one=level(loop(m),.7),n=Math.round(Math.min(MUSIC_LIMIT136,Math.max(1,seconds))*RATE136),out=Math.min(n,Math.round(Math.min(3,n/RATE136/3)*RATE136));
    b=new Float32Array(n);for(let i=0;i<n;i++)b[i]=one[i%one.length]*Math.min(1,i/480)*Math.min(1,(n-1-i)/out);
  }else throw new Error('Unknown sound.');
  const pcm=new Int16Array(b.length);for(let i=0;i<b.length;i++)pcm[i]=Math.round(Math.max(-1,Math.min(1,b[i]))*32767);return pcm;
}
export function soundFile136(id,seconds,wav){const s=sound136(id);if(!s)throw new Error('Unknown sound.');return new File([wav(make136(id,seconds),RATE136)],(s.music?'Music ':'Sound ')+s.name.replace(/[^\w ]+/g,'')+'.wav',{type:'audio/wav'});}
