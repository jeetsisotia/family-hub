import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {selectedEngines} from './video-browser-engines.mjs';
const P=createRequire(import.meta.url)('playwright'),root=new URL('../../web/',import.meta.url);
const server=createServer(async(q,r)=>{try{const n=q.url.slice(1);if(!n){r.writeHead(200,{'content-type':'text/html'});r.end('<p>x');return;}const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':'text/javascript'});r.end(b);}catch{r.writeHead(404);r.end();}});await new Promise(k=>server.listen(0,'127.0.0.1',k));
const e=process.env.VIDEO_ENGINE||'webkit',b=await P[e].launch(),p=await b.newPage();await p.goto('http://127.0.0.1:'+server.address().port+'/');
const rows=await p.evaluate(async()=>{const m=await import('./video-text-styles.mjs'),out=[];
 for(const outline of [null,'#4d8dff'])for(const way of ['native','alone'])for(const wide of [640,960,1280])for(const read of [true,false]){
  const c=document.createElement('canvas');c.width=wide;c.height=wide*9/16;const g=c.getContext('2d',read?{willReadFrequently:true}:undefined),size=wide/640*43;
  g.fillStyle='#808080';g.fillRect(0,0,c.width,c.height);g.font='bold '+size+'px sans-serif';g.textAlign='center';g.textBaseline='top';g.fillStyle='#fff';
  const s={shadow:.6,...(outline?{outline}:{})};
  if(way==='native')m.drawLetters124(g,s,size,'Mountain road',wide/2,wide*.1,wide*.84);
  else{m.shadowAlone137(g,.85*.6,size*.16,size*.05,()=>{if(outline){g.strokeStyle=outline;g.lineWidth=size*.16;g.lineJoin='round';g.miterLimit=2;g.strokeText('Mountain road',wide/2,wide*.1,wide*.84);}else g.fillText('Mountain road',wide/2,wide*.1,wide*.84);});m.drawLetters124(g,{...s,shadow:0},size,'Mountain road',wide/2,wide*.1,wide*.84);}
  const t=document.createElement('canvas');t.width=640;t.height=360;const k=t.getContext('2d',{willReadFrequently:true});k.imageSmoothingQuality='high';k.drawImage(c,0,0,640,360);
  const line=y=>{const d=k.getImageData(200,y,240,1).data;let n=0;for(let i=0;i<d.length;i+=4)n+=d[i];return Math.round(n/240);};
  out.push([outline?'outline':'plain',way,wide,read?'read':'gpu',[56,58,60,62,64,96,98,100,102,104,106,108,110,112].map(line).join(' ')].join(' '));}
 return out;});
console.log(rows.map(r=>'SHADOW '+r).join('\n'));await b.close();server.close();
