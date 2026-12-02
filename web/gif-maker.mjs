// Browser-rendered reaction cards. Model output is limited to drawing parameters.
const colors = { violet:"#523689", ocean:"#185a75", rose:"#92365f", forest:"#226351", sunset:"#98532b" };
const motions = ["bounce", "pulse", "wave", "orbit"];

export function animationPlan(value) {
  if (!value || typeof value.caption !== "string" || !value.caption.trim()) throw Error("No caption");
  return {
    caption:Array.from(value.caption.trim()).slice(0,44).join(""),
    symbol:Array.from(String(value.symbol || "✨")).slice(0,12).join(""),
    color:Object.hasOwn(colors,value.color) ? value.color : "violet",
    motion:motions.includes(value.motion) ? value.motion : "bounce"
  };
}

// GIF89a with a fixed 3:3:2 palette. Clear the LZW table before codes grow past nine bits.
export function renderGif(value) {
  const plan=animationPlan(value), width=200,height=130;
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  const bytes=[],word=n=>bytes.push(n&255,n>>8),ascii=s=>bytes.push(...Array.from(s,c=>c.charCodeAt(0)));
  ascii("GIF89a");word(width);word(height);bytes.push(247,0,0);
  for(let i=0;i<256;i++)bytes.push(Math.round((i>>5)*255/7),Math.round(((i>>2)&7)*255/7),(i&3)*85);
  bytes.push(33,255,11);ascii("NETSCAPE2.0");bytes.push(3,1,0,0,0);
  for(let frame=0;frame<16;frame++){
    const angle=frame*Math.PI/8;
    ctx.fillStyle=colors[plan.color];ctx.fillRect(0,0,width,height);
    ctx.save();ctx.translate(100+(plan.motion==="orbit"?18*Math.cos(angle):0),48+(plan.motion==="bounce"?10*Math.sin(angle):plan.motion==="orbit"?8*Math.sin(angle):0));
    if(plan.motion==="wave")ctx.rotate(.25*Math.sin(angle));
    if(plan.motion==="pulse"){const scale=1+.15*Math.sin(angle);ctx.scale(scale,scale);}
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="44px sans-serif";ctx.fillStyle="white";ctx.fillText(plan.symbol,0,0,128);ctx.restore();
    ctx.fillStyle="white";ctx.textAlign="center";ctx.font="bold 19px sans-serif";
    const words=plan.caption.split(/\s+/),lines=[""];
    for(const word of words){const i=lines.length-1, next=(lines[i]+" "+word).trim();if(i===0 && lines[i] && ctx.measureText(next).width>180)lines.push(word);else lines[i]=next;}
    lines.forEach((line,i)=>ctx.fillText(line,100,lines.length===1?109:94+i*23,184));
    bytes.push(33,249,4,4,8,0,0,0,44);word(0);word(0);word(width);word(height);bytes.push(0,8);
    const rgba=ctx.getImageData(0,0,width,height).data,block=[];
    let bits=0,used=0;
    function code(n){bits|=n<<used;used+=9;while(used>=8){block.push(bits&255);bits>>>=8;used-=8;}}
    for(let i=0;i<width*height;i++){if(i%240===0)code(256);const p=i*4;code((rgba[p]&224)|((rgba[p+1]>>3)&28)|(rgba[p+2]>>6));}
    code(257);if(used)block.push(bits&255);
    for(let i=0;i<block.length;i+=255){const part=block.slice(i,i+255);bytes.push(part.length,...part);}
    bytes.push(0);
  }
  bytes.push(59);
  return new Blob([new Uint8Array(bytes)],{type:"image/gif"});
}

export function mountGifMaker(openButton, shareDialog, picker) {
  const dialog=document.createElement("dialog");
  dialog.className="sarah-chat-dialog";dialog.setAttribute("aria-label","Create a GIF");
  dialog.innerHTML=`<form method="dialog" class="sarah-share-form">
    <h3>Create a GIF</h3><label>Describe your reaction
      <textarea maxlength="300" rows="3" placeholder="A bouncing birthday cake that says Happy Birthday, Anya"></textarea></label>
    <p class="small muted">Create with AI sends this description to Gemini using your confirmed key. Create caption GIF runs on this device.</p>
    <div class="gif-maker-actions"><button type="button" class="btn primary" data-ai>Create with AI</button>
    <button type="button" class="btn" data-local>Create caption GIF</button></div>
    <p role="status"></p><img class="gif-maker-preview" alt="Your animated GIF preview" hidden>
    <div class="sarah-share-actions"><button type="submit" class="btn">Cancel</button>
    <button type="button" class="btn primary" data-send disabled>Send GIF</button></div></form>`;
  document.body.append(dialog);
  const field=dialog.querySelector("textarea"),status=dialog.querySelector('[role="status"]');
  const preview=dialog.querySelector("img"),send=dialog.querySelector("[data-send]");
  let controller=null,blob=null;
  function clear(){
    controller?.abort();controller=null;
    if(preview.src)URL.revokeObjectURL(preview.src);
    preview.removeAttribute("src");preview.hidden=true;send.disabled=true;blob=null;status.textContent="";
  }
  function close(){clear();field.value="";if(dialog.open)dialog.close();}
  async function generate(ai){
    clear();const prompt=field.value.trim();
    if(!prompt){status.textContent="Enter a description first.";field.focus();return;}
    const request=new AbortController();controller=request;
    try {
      let plan={caption:prompt,symbol:"✨",motion:"pulse",color:"ocean"};
      if(ai){
        status.textContent="Designing your GIF…";
        plan=await new Promise((resolve,reject)=>document.dispatchEvent(new CustomEvent("sarah:plan-gif",{detail:{prompt,signal:request.signal,resolve,reject}})));
      }
      if(request.signal.aborted || !dialog.open)return;
      blob=renderGif(plan);preview.src=URL.createObjectURL(blob);preview.hidden=false;send.disabled=false;
      status.textContent="Preview your animation before sending.";
    }catch(error){if(!request.signal.aborted)status.textContent=error instanceof SyntaxError?"Gemini returned an unreadable design. Try again.":error.message;}
    finally{if(controller===request)controller=null;}
  }
  openButton.addEventListener("click",()=>{shareDialog.close();clear();field.value="";dialog.showModal();field.focus();});
  dialog.querySelector("[data-ai]").addEventListener("click",()=>void generate(true));
  dialog.querySelector("[data-local]").addEventListener("click",()=>void generate(false));
  field.addEventListener("input",clear);
  send.addEventListener("click",()=>{
    if(!blob)return;
    const transfer=new DataTransfer();transfer.items.add(new File([blob],"sarah-reaction.gif",{type:"image/gif"}));
    picker.files=transfer.files;picker.dispatchEvent(new Event("change",{bubbles:true}));close();
  });
  dialog.addEventListener("close",()=>{clear();field.value="";});
  document.addEventListener("sarah:chat-reset",close);
  document.addEventListener("sarah:cloud-paused",()=>{if(controller){clear();status.textContent="AI settings changed. Please try again.";}});
  window.addEventListener("hashchange",close);
}
