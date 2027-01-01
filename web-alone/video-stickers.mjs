// W122: stickers. Drawn here from plain shapes, so no outside files and no
// licences; emoji are drawn by the device. A chosen sticker becomes a small PNG
// and goes in as an ordinary overlay layer: placing, undo, saving and export
// are the ones every other overlay uses.
const Y='#ffd166',R='#ef476f',B='#3a86ff',G='#06d6a0',P='#8338ec',O='#fb8500',D='#2b2140',W='#ffffff',S='#8ecae6',T='#c08457';
const circle=(x,y,r)=>'M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+2*r+' 0a'+r+' '+r+' 0 1 0 '+-2*r+' 0z';
const star=(n,x,y,a,b)=>'M'+Array.from({length:n*2},(_,i)=>{const r=i%2?b:a,t=Math.PI*i/n-Math.PI/2;return (x+r*Math.cos(t)).toFixed(2)+' '+(y+r*Math.sin(t)).toFixed(2);}).join('L')+'z';
const HEART='M50 86C20 64 10 48 10 33a20 20 0 0 1 40-6 20 20 0 0 1 40 6c0 15-10 31-40 53z';
// [id, name, search words, [colour, path]...] on a 100 by 100 field.
export const STICKERS122=Object.freeze([
  {id:'shapes',name:'Shapes',items:[
    ['heart','Heart','love like',[R,HEART]],
    ['star','Star','favourite gold',[Y,star(5,50,52,42,18)]],
    ['burst','Burst','sale new wow',[O,star(12,50,50,42,31)]],
    ['bubble','Speech bubble','talk say chat',[W,'M14 16h72a6 6 0 0 1 6 6v42a6 6 0 0 1-6 6H46L28 88V70H14a6 6 0 0 1-6-6V22a6 6 0 0 1 6-6z'],[D,circle(30,43,5)],[D,circle(50,43,5)],[D,circle(70,43,5)]],
    ['tick','Tick','yes done correct',[G,circle(50,50,40)],[W,'M28 51l8-8 10 10 20-22 9 8-29 31z']],
    ['cross','Cross','no wrong stop',[R,circle(50,50,40)],[W,'M35 28l15 15 15-15 7 7-15 15 15 15-7 7-15-15-15 15-7-7 15-15-15-15z']],
    ['alert','Attention','warning important',[Y,'M50 10l42 74a4 4 0 0 1-4 6H12a4 4 0 0 1-4-6z'],[D,'M45 34h10l-2 28h-6zM45 68h10v10H45z']],
    ['ring','Circle','mark round highlight',[R,circle(50,50,42)+'M18 50a32 32 0 1 1 64 0a32 32 0 1 1-64 0z','evenodd']]]},
  {id:'arrows',name:'Arrows',items:[
    ['arrow-right','Arrow right','point next',[B,'M8 38h46V18l38 32-38 32V62H8z']],
    ['arrow-left','Arrow left','point back',[B,'M92 38H46V18L8 50l38 32V62h46z']],
    ['arrow-up','Arrow up','point',[G,'M38 92V46H18L50 8l32 38H62v46z']],
    ['arrow-down','Arrow down','point here',[G,'M38 8v46H18l32 38 32-38H62V8z']],
    ['arrow-bend','Bent arrow','turn curve',[O,'M12 88V52a26 26 0 0 1 26-26h16V10l36 27-36 27V48H38a4 4 0 0 0-4 4v36z']],
    ['arrow-both','Two-way arrow','both wide',[P,'M6 50l28-26v16h32V24l28 26-28 26V60H34v16z']],
    ['chevrons','Chevrons','fast forward',[R,'M10 18h18l26 32-26 32H10l26-32zM46 18h18l26 32-26 32H46l26-32z']]]},
  {id:'travel',name:'Travel',items:[
    ['plane','Plane','flight airport trip fly',[S,'M90 10c-6-6-14-2-20 4L56 28 18 18l-8 8 32 18-14 14-12-2-6 6 16 8 8 16 6-6-2-12 14-14 18 32 8-8-10-38 14-14c6-6 10-14 4-20z']],
    ['pin','Place','location map here',[R,'M50 94C30 66 20 52 20 38a30 30 0 0 1 60 0c0 14-10 28-30 56z'],[W,circle(50,38,12)]],
    ['sun','Sun','weather summer day',[O,star(12,50,50,44,28)],[Y,circle(50,50,25)]],
    ['mountain','Mountains','hills himachal trek',[S,'M6 84l26-46 14 22 18-34 30 58z'],[W,'M32 38l-9 16 7-3 5 5 6-4zM64 26l-10 19 8-3 6 6 7-4z']],
    ['tent','Tent','camp',[O,'M50 14l42 72H8z'],[D,'M50 42l18 44H32z']],
    ['camera','Camera','photo picture',[P,'M12 28h18l7-11h26l7 11h18a4 4 0 0 1 4 4v46a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V32a4 4 0 0 1 4-4z'],[W,circle(50,54,19)],[S,circle(50,54,12)]],
    ['palm','Palm tree','beach sea holiday',[T,'M47 40c4 18 4 32 0 50h12c2-18 0-34-6-50z'],[G,'M50 40C40 22 24 18 8 28c12 0 18 4 22 8-10 0-16 6-18 18 10-12 24-14 38-14 14 0 28 2 38 14-2-12-8-18-18-18 4-4 10-8 22-8C76 18 60 22 50 40z']],
    ['car','Car','road drive',[B,'M8 72V52l12-6 10-18h40l12 18 10 6v20z'],[S,'M34 34h14v13H27zM52 34h14l8 13H52z'],[D,circle(28,72,10)],[D,circle(72,72,10)]]]},
  {id:'party',name:'Celebrate',items:[
    ['balloon','Balloon','birthday party',[R,'M50 8a27 32 0 0 1 4 64l5 8H41l5-8A27 32 0 0 1 50 8z'],[W,'M36 26a14 16 0 0 1 9-9l2 5a11 12 0 0 0-6 7z']],
    ['cake','Cake','birthday',[T,'M12 54h76v34H12z'],[W,'M12 46h76v14c-6 8-12 8-19 0-6 8-13 8-19 0-6 8-13 8-19 0-7 8-13 8-19 0z'],[B,'M46 26h8v20h-8z'],[Y,'M50 8c6 8 6 14 0 16-6-2-6-8 0-16z']],
    ['gift','Gift','present birthday',[P,'M12 36h76v52H12z'],[Y,'M44 36h12v52H44zM50 34C30 34 24 14 36 12c8 0 12 10 14 16 2-6 6-16 14-16 12 2 6 22-14 22z']],
    ['crown','Crown','king queen winner',[Y,'M8 26l22 20L50 14l20 32 22-20-8 56H16z'],[R,circle(50,62,6)]],
    ['trophy','Trophy','winner cup first',[Y,'M26 10h48v8h18c0 24-8 32-24 34-4 8-8 11-12 12v12h14v14H30V76h14V64c-4-1-8-4-12-12C16 50 8 42 8 18h18zM26 27h-8c1 9 4 13 9 15zM74 27h8c-1 9-4 13-9 15z','evenodd']],
    ['flower','Flower','wedding spring',...[0,1,2,3,4,5].map(i=>[R,circle(+(50+25*Math.cos(i*Math.PI/3)).toFixed(2),+(50+25*Math.sin(i*Math.PI/3)).toFixed(2),17)]),[Y,circle(50,50,15)]],
    ['fireworks','Fireworks','diwali new year',[Y,star(8,38,40,30,8)],[R,star(8,70,66,24,6)],[B,star(6,74,24,16,5)]],
    ['music','Music','song note dance',[P,'M34 18l50-10v58a14 12 0 1 1-10-11V30L44 36v42a14 12 0 1 1-10-11z']]]},
  {id:'emoji',name:'Emoji',emoji:true,items:[['1F602','Laughing','funny joy'],['1F60D','Heart eyes','love'],['1F60E','Cool','sunglasses'],['1F973','Party face','birthday'],['1F970','Smiling with hearts','love'],['1F62E','Surprised','wow'],['1F622','Crying','sad'],['1F914','Thinking','hmm'],['1F44D','Thumbs up','yes like good'],['1F44F','Clapping','bravo'],['1F64F','Folded hands','thanks namaste please'],['1F4AA','Strong','gym'],['1F525','Fire','hot'],['2728','Sparkles','shine'],['1F389','Party popper','celebrate'],['1F4AF','Hundred','perfect']].map(([code,name,words])=>['emoji-'+code.toLowerCase(),name,words,String.fromCodePoint(parseInt(code,16))])}
].map(g=>Object.freeze({...g,items:Object.freeze(g.items.map(([id,name,words,...art])=>Object.freeze({id,name,words,art:Object.freeze(art),emoji:!!g.emoji})))})));
export const ALL122=Object.freeze(STICKERS122.flatMap(g=>g.items));
export const sticker122=id=>ALL122.find(s=>s.id===id)??null;
export const stickerFile122=s=>'Sticker '+s.name+'.png';
export function findStickers122(text){
  const words=String(text).toLowerCase().split(/\s+/).filter(Boolean);
  return words.length?ALL122.filter(s=>words.every(w=>(s.name+' '+s.words).toLowerCase().split(' ').some(x=>x.startsWith(w)))):[];
}
// The newest first, each once, known ones only.
export function remember122(list,id,most=12){return [id,...(Array.isArray(list)?list:[]).filter(x=>x!==id)].filter(x=>sticker122(x)).slice(0,most);}
export function drawSticker122(ctx,s,size){
  ctx.clearRect(0,0,size,size);ctx.save();
  if(s.emoji){ctx.font=Math.round(size*.76)+'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(s.art[0],size/2,size*.54);ctx.restore();return;}
  // A white edge keeps a sticker clear of any picture.
  ctx.scale(size/112,size/112);ctx.translate(6,6);ctx.lineJoin='round';ctx.lineCap='round';
  const paths=s.art.map(([fill,d,rule])=>[fill,new Path2D(d),rule??'nonzero']);
  ctx.strokeStyle='#fff';ctx.lineWidth=8;for(const [,p] of paths)ctx.stroke(p);
  for(const [fill,p,rule] of paths){ctx.fillStyle=fill;ctx.fill(p,rule);}
  ctx.restore();
}
export async function makeSticker122(s,size=768){
  const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d',{willReadFrequently:true});drawSticker122(x,s,size);
  const d=x.getImageData(0,0,size,size).data;let seen=false;for(let i=3;i<d.length&&!seen;i+=64)seen=d[i]>0;
  const blob=seen?await new Promise(ok=>c.toBlob(ok,'image/png')):null;c.width=c.height=1;
  if(!blob)throw new Error('This device cannot draw that sticker. Choose another one.');
  return new File([blob],stickerFile122(s),{type:'image/png'});
}
