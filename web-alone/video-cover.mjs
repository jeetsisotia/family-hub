// W126: a thumbnail for a video: one picture with words and stickers, saved as a file.
// It only looks at the project and never changes it. Everything is drawn on this device.
import {TEXT_STYLES124,textStyle124,fontFamily124,drawLetters124,drawBox124} from './video-text-styles.mjs';
import {ALL122,sticker122,drawSticker122,findStickers122} from './video-stickers.mjs';
export const SHAPES126=Object.freeze([['wide','YouTube','16:9',1280,720],['tall','Reel, Short','9:16',1080,1920],['square','Square','1:1',1080,1080],['post','Post','4:5',1080,1350]]);
export const MOST126=12;
const limit=(v,a,b)=>Math.min(b,Math.max(a,v));
export function newCover126(shape='wide'){return {shape,zoom:1,x:.5,y:.5,dark:0,items:[]};}
// The part of the picture that fills the thumbnail: never an empty edge.
export function crop126(pw,ph,w,h,{zoom=1,x=.5,y=.5}={}){
  const k=Math.max(w/pw,h/ph)*limit(zoom,1,4),cw=w/k,ch=h/k;
  return {x:(pw-cw)*limit(x,0,1),y:(ph-ch)*limit(y,0,1),width:cw,height:ch};
}
export function place126(item,x,y){return {...item,x:limit(x,0,1),y:limit(y,0,1)};}
export function fileName126(name,type,time=new Date()){
  const clean=String(name??'').replace(/[^\p{L}\p{M}\p{N} _-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,50).trim(),two=n=>String(n).padStart(2,'0');
  return (clean||'Video')+' thumbnail '+time.getFullYear()+'-'+two(time.getMonth()+1)+'-'+two(time.getDate())+(type==='image/png'?'.png':'.jpg');
}
function sticker126(id,size,cache){
  const key=id+size;if(!cache.has(key)){const c=document.createElement('canvas');c.width=c.height=size;drawSticker122(c.getContext('2d'),sticker122(id),size);if(cache.size>40)cache.clear();cache.set(key,c);}
  return cache.get(key);
}
// Draws everything and says where each thing is, so that a finger can take hold of it.
export function drawCover126(g,w,h,cover,picture,cache=new Map()){
  g.save();g.fillStyle='#1b1630';g.fillRect(0,0,w,h);g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  if(picture){const c=crop126(picture.width,picture.height,w,h,cover);g.drawImage(picture,c.x,c.y,c.width,c.height,0,0,w,h);}
  if(cover.dark){g.fillStyle='rgba(0,0,0,'+cover.dark+')';g.fillRect(0,0,w,h);}
  const base=Math.min(w,h),boxes=[];
  for(const item of cover.items){
    const x=item.x*w,y=item.y*h;
    if(item.sticker){const s=Math.max(8,Math.round(item.size/100*base*2));g.drawImage(sticker126(item.sticker,Math.min(1024,s),cache),x-s/2,y-s/2,s,s);boxes.push({id:item.id,x:x-s/2,y:y-s/2,w:s,h:s});continue;}
    const style=textStyle124(item.style)?.style??TEXT_STYLES124[0].style,lines=item.text.split('\n');let size=item.size/100*base;
    const font=()=>{g.font=(style.bold?'700 ':'400 ')+size+'px '+fontFamily124(style.font);},widest=()=>Math.max(...lines.map(l=>g.measureText(l).width));
    font();const most=w*.94,wide=widest();if(wide>most){size*=most/wide;font();}
    const step=size*1.22,tw=widest(),pad=size*.35,bw=tw+pad*2,bh=step*lines.length+pad;g.textAlign='center';g.textBaseline='middle';
    if(style.backgroundOpacity>0){g.globalAlpha=style.backgroundOpacity;g.fillStyle=style.background;drawBox124(g,style,size,x-bw/2,y-bh/2,bw,bh);g.globalAlpha=1;}
    g.fillStyle=style.color;lines.forEach((l,i)=>drawLetters124(g,style,size,l,x,y+(i-(lines.length-1)/2)*step,most));boxes.push({id:item.id,x:x-bw/2,y:y-bh/2,w:bw,h:bh});
  }
  g.restore();return boxes;
}
// video: {seconds,time,go(time),draw(canvas),name,shape}. Every call may fail and then says why.
export function openCover126({video,make,icon,calm=()=>{},doc=document}){
  let dialog=doc.getElementById('cover126');if(dialog){dialog.showModal();dialog.refresh();return dialog;}
  let cover=newCover126(),chosen=null,picture=null,own=false,boxes=[],page='picture',turn=0,next=1;const cache=new Map(),undo=[];
  const canvas=make('canvas',{id:'coverCanvas126',tabIndex:0}),frame=make('div',{className:'frame126'},canvas),say=make('p',{className:'say126',id:'coverSay126'}),area=make('div',{className:'area126'}),nav=make('div',{className:'chips91 nav126'});
  canvas.setAttribute('role','img');say.setAttribute('role','status');nav.setAttribute('role','group');nav.setAttribute('aria-label','Thumbnail tools');
  const tell=t=>{say.textContent=t;},ratio=()=>SHAPES126.find(s=>s[0]===cover.shape),item=()=>cover.items.find(i=>i.id===chosen)??null;
  const button=(text,go,props={})=>{const b=make('button',{type:'button',textContent:text,...props});b.addEventListener('click',go);return b;};
  const keep=()=>{undo.push(cover);if(undo.length>50)undo.shift();back.disabled=false;},change=(patch,step=true)=>{if(step)keep();cover={...cover,...patch};paint();},edit=(patch,step=true)=>{const i=item();if(i)change({items:cover.items.map(x=>x===i?{...i,...patch}:x)},step);};
  const back=button('Undo',()=>{if(!undo.length)return;cover=undo.pop();back.disabled=!undo.length;if(!item())chosen=null;fill();paint();},{id:'coverUndo126',disabled:true});
  function paint(){
    const [,name,,w,h]=ratio();if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}canvas.style.aspectRatio=w+' / '+h;frame.style.setProperty('--shape126',w/h);
    const g=canvas.getContext('2d');boxes=drawCover126(g,w,h,cover,picture,cache);const b=boxes.find(x=>x.id===chosen);
    canvas.setAttribute('aria-label','Thumbnail, '+name+', '+w+' by '+h+(item()?'. Chosen: '+(item().text??sticker122(item().sticker).name)+'. Arrow keys move it.':''));
    if(b){g.save();g.strokeStyle='#c9b8ff';g.lineWidth=Math.max(3,w/320);g.setLineDash([w/80,w/120]);g.strokeRect(b.x-6,b.y-6,b.w+12,b.h+12);g.restore();}
  }
  const slider=(name,min,max,step,value,show,go)=>{const i=make('input',{type:'range',min,max,step,value}),o=make('output',{textContent:show(value)});let first=true;i.addEventListener('input',()=>{o.textContent=show(Number(i.value));go(Number(i.value),first);first=false;});i.addEventListener('change',()=>{first=true;});return make('label',{className:'slide93'},name,i,o);};
  const percent=v=>Math.round(v*100)+'%',clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'.'+Math.floor(t*10%10);
  // The newest wish wins: an older picture that arrives late is dropped.
  async function take(time){
    const mine=++turn;tell('Taking the picture…');
    try{if(time!==undefined)await video.go(time);if(mine!==turn||!dialog.open)return;const c=doc.createElement('canvas');video.draw(c);if(picture&&picture!==c)picture.close?.();picture=c;own=false;tell('');paint();}
    catch(e){if(mine===turn)tell(e?.message||'The picture could not be taken. Try again.');}
  }
  async function load(file){
    const mine=++turn;try{const image=await createImageBitmap(file,{imageOrientation:'from-image'});if(mine!==turn){image.close();return;}picture?.close?.();picture=image;own=true;keep();cover={...cover,zoom:1,x:.5,y:.5};tell('');fill();paint();}
    catch{if(mine===turn)tell('This photo cannot be opened here. Try a JPG or PNG.');}
  }
  const add=more=>{if(cover.items.length>=MOST126){tell('Up to '+MOST126+' words and stickers fit on one thumbnail. Remove one first.');return;}const it={id:next++,x:.5,y:.5,...more};chosen=it.id;change({items:[...cover.items,it]});fill();};
  const remove=()=>button('Remove',()=>{const i=item();if(!i)return;chosen=null;change({items:cover.items.filter(x=>x!==i)});fill();},{className:'danger',id:'coverRemove126'});
  const pages={
    picture(){
      const file=make('input',{type:'file',accept:'image/*',id:'coverFile126',hidden:true});file.addEventListener('change',()=>{const f=file.files[0];file.value='';if(f)void load(f);});
      const list=[];if(video.seconds()>0)list.push(slider('Moment',0,Math.max(.1,video.seconds()-.05),.1,video.time(),clock,t=>{clearTimeout(pages.wait);pages.wait=setTimeout(()=>void take(t),120);}));
      list.push(make('div',{className:'acts122'},button('Use a photo',()=>file.click(),{id:'coverPhoto126'}),...(own&&video.seconds()>0?[button('Back to the video',()=>{void take().then(()=>fill());},{id:'coverVideo126'})]:[])),file,
        slider('Zoom',1,4,.05,cover.zoom,v=>v.toFixed(2)+'×',(v,s)=>change({zoom:v},s)),slider('Darker',0,.8,.05,cover.dark,percent,(v,s)=>change({dark:v},s)),make('p',{className:'notice',textContent:'Drag the picture to move it.'}));return list;
    },
    words(){
      const i=item(),t=i?.text!==undefined?i:null,list=[button('Add words',()=>{add({text:'Your title',style:'bold',size:16,y:cover.items.length?.5:.75});area.querySelector('textarea')?.select();},{className:'primary',id:'coverAdd126'})];if(!t){if(cover.items.some(x=>x.text!==undefined))list.push(make('p',{className:'notice',textContent:'Tap words on the picture to change them.'}));return list;}
      const words=make('textarea',{value:t.text,maxLength:120,rows:2,id:'coverWords126'});words.setAttribute('aria-label','Words');let first=true;words.addEventListener('input',()=>{edit({text:words.value||' '},first);first=false;});words.addEventListener('blur',()=>{first=true;});
      const styles=make('div',{className:'chips91 styles126'});styles.setAttribute('role','group');styles.setAttribute('aria-label','Style');for(const s of TEXT_STYLES124){const b=button(s.name,()=>{edit({style:s.id});for(const x of styles.children)x.setAttribute('aria-pressed',String(x===b));});b.dataset.coverstyle=s.id;b.setAttribute('aria-pressed',String(s.id===t.style));styles.append(b);}
      return [...list,words,styles,slider('Size',5,40,1,t.size,v=>v+'%',(v,s)=>edit({size:v},s)),remove()];
    },
    stickers(){
      const find=make('input',{type:'search',placeholder:'Search stickers',id:'coverFind126'}),grid=make('div',{className:'stickers126'});find.setAttribute('aria-label','Search stickers');
      const list=()=>{const found=find.value.trim()?findStickers122(find.value):ALL122;grid.replaceChildren(...found.map(s=>{const c=make('canvas',{width:88,height:88});drawSticker122(c.getContext('2d'),s,88);const b=make('button',{type:'button',title:s.name},c);b.setAttribute('aria-label',s.name);b.dataset.coversticker=s.id;b.addEventListener('click',()=>add({sticker:s.id,size:18,x:.75,y:.3}));return b;}));if(!found.length)grid.append(make('p',{className:'notice',textContent:'No sticker has this name.'}));};
      find.addEventListener('input',list);list();const i=item();return [...(i?.sticker?[slider('Size',4,60,1,i.size,v=>v+'%',(v,s)=>edit({size:v},s)),remove()]:[]),find,grid];
    },
    shape(){return [make('div',{className:'pick115 shapes126'},...SHAPES126.map(([id,name,text])=>{const b=make('button',{type:'button'},make('b',{textContent:text}),make('span',{textContent:name}));b.dataset.covershape=id;b.setAttribute('aria-pressed',String(cover.shape===id));b.addEventListener('click',()=>{if(cover.shape!==id)change({shape:id});fill();});return b;}))];}
  };
  function fill(){for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.cover===page));area.replaceChildren(...pages[page]());}
  for(const [id,name] of [['picture','Picture'],['words','Words'],['stickers','Stickers'],['shape','Shape']])nav.append(Object.assign(button(name,()=>{page=id;area.scrollTop=0;fill();}),{}));[...nav.children].forEach((b,i)=>{b.dataset.cover=['picture','words','stickers','shape'][i];});
  // Tap chooses, dragging moves what was tapped, or the picture when nothing is there.
  let drag=null;const spot=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];};
  canvas.addEventListener('pointerdown',e=>{if(drag||e.button)return;const [x,y]=spot(e),px=x*canvas.width,py=y*canvas.height,room=canvas.width/40,hit=[...boxes].reverse().find(b=>px>=b.x-room&&px<=b.x+b.w+room&&py>=b.y-room&&py<=b.y+b.h+room);
    chosen=hit?.id??null;const i=item();drag={id:e.pointerId,x,y,from:i??cover,item:!!i,moved:false};canvas.setPointerCapture(e.pointerId);if(i)page=i.sticker?'stickers':'words';paint();if(i)fill();});
  canvas.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;const [x,y]=spot(e),dx=x-drag.x,dy=y-drag.y;if(!drag.moved&&Math.hypot(dx*canvas.clientWidth,dy*canvas.clientHeight)<4)return;const step=!drag.moved;drag.moved=true;
    if(drag.item){const p=place126(drag.from,drag.from.x+dx,drag.from.y+dy);edit({x:p.x,y:p.y},step);return;}
    if(!picture)return;const c=crop126(picture.width,picture.height,canvas.width,canvas.height,drag.from),rx=picture.width-c.width,ry=picture.height-c.height;change({x:rx>1?limit(drag.from.x-dx*c.width/rx,0,1):.5,y:ry>1?limit(drag.from.y-dy*c.height/ry,0,1):.5},step);});
  const end=e=>{if(drag?.id===e.pointerId)drag=null;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
  canvas.addEventListener('keydown',e=>{const by={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key],i=item();if(!by||!i)return;e.preventDefault();const p=place126(i,i.x+by[0]*.01,i.y+by[1]*.01);edit({x:p.x,y:p.y},!e.repeat);});
  async function save(type){
    const [,,,w,h]=ratio(),out=doc.createElement('canvas');out.width=w;out.height=h;
    try{drawCover126(out.getContext('2d'),w,h,cover,picture,cache);const blob=await new Promise(ok=>out.toBlob(ok,type,.93));if(!blob||blob.type!==type)throw new Error('This browser could not make the picture. Try the other format.');
      const url=URL.createObjectURL(blob),a=make('a',{href:url,download:fileName126(video.name(),type)});dialog.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);tell(w+' × '+h+', '+Math.max(1,Math.round(blob.size/1000))+' KB. The picture was handed to your browser: check your downloads.');}
    catch(e){tell(e?.message||'The picture could not be saved.');}finally{out.width=out.height=1;}
  }
  const close=make('button',{type:'button',className:'tool91',innerHTML:icon('back')});close.setAttribute('aria-label','Close');close.id='coverClose126';close.addEventListener('click',()=>dialog.close());
  const shut=make('div',{className:'saves126'},button('Save JPG',()=>void save('image/jpeg'),{className:'primary',id:'coverSave126'}),button('Save PNG',()=>void save('image/png'),{id:'coverPng126'}));
  dialog=make('dialog',{id:'cover126',className:'cover126'},make('header',{},close,make('h2',{textContent:'Thumbnail'}),back),frame,make('div',{className:'side126'},nav,area,say,shut));dialog.setAttribute('aria-label','Thumbnail');
  // Opened again: the words stay, the picture is the one shown now, unless a photo was chosen.
  dialog.refresh=()=>{fill();paint();if(!own&&video.seconds()>0)void take();else if(!picture)tell('Choose a photo, or close this and add a video first.');};
  dialog.addEventListener('close',()=>{turn++;clearTimeout(pages.wait);});
  cover=newCover126(video.shape()<.7?'tall':video.shape()<.9?'post':video.shape()<1.2?'square':'wide');doc.body.append(dialog);calm(area);dialog.showModal();dialog.refresh();return dialog;
}
