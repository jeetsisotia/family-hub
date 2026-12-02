// SARAH AI chat camera: user-initiated, temporary camera preview.
// Captured stills go through the existing Android-compatible attachment flow.
// No uploads, permissions or devices are opened until a user clicks Camera.
const picker=document.getElementById("attachFile");
const trigger=document.getElementById("btnChatCamera");
const app=document.getElementById("app");
if(picker&&trigger&&app){
  const el=(tag,className,text)=>{
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(text!==undefined)node.textContent=text;
    return node;
  };
  const dialog=el("dialog","sarah-camera-dialog");
  dialog.id="sarahCameraDialog";dialog.setAttribute("aria-label","Take a photo for family chat");
  const heading=el("div","sarah-camera-heading");
  const titles=el("div");
  titles.append(el("p","sarah-camera-eyebrow","PRIVATE CAMERA"),el("h2",null,"Share a moment."));
  const close=el("button","sarah-camera-close","✕");close.type="button";
  close.setAttribute("aria-label","Close camera");
  heading.append(titles,close);
  const stage=el("div","sarah-camera-stage");
  const preview=el("video","sarah-camera-preview");preview.autoplay=true;
  preview.muted=true;preview.playsInline=true;preview.setAttribute("aria-label","Live camera preview");
  const fallbackArt=el("div","sarah-camera-placeholder","📷");
  fallbackArt.setAttribute("aria-hidden","true");
  stage.append(preview,fallbackArt);
  const note=el("p","sarah-camera-status","The camera opens only after you allow permission.");
  note.id="sarahCameraStatus";note.setAttribute("role","status");
  dialog.setAttribute("aria-describedby","sarahCameraStatus");
  const actions=el("div","sarah-camera-actions");
  const flip=el("button","btn sarah-camera-flip","Switch camera");flip.type="button";
  const fallback=el("button","btn sarah-camera-native","Use phone camera / choose photo");fallback.type="button";
  const capture=el("button","btn primary sarah-camera-capture","Capture & send photo");capture.type="button";
  capture.disabled=true;actions.append(flip,fallback,capture);
  const hint=el("p","sarah-camera-hint",
    "Only the photo you choose to capture is sent to the selected family chat using the existing attachment flow. Live preview stays on your device.");
  dialog.append(heading,stage,note,actions,hint);
  document.body.append(dialog);
  let stream=null,opening=0,facing="environment",capturing=false;
  function stopTracks(){
    const old=stream;stream=null;
    if(old)for(const track of old.getTracks())track.stop();
    preview.pause();preview.srcObject=null;
    capture.disabled=true;stage.classList.remove("sarah-camera-ready");
  }
  function closeCamera(){
    opening++;stopTracks();
    if(dialog.open)dialog.close();
  }
  function status(message){note.textContent=message;}
  async function startPreview(){
    const generation=++opening;
    stopTracks();capture.disabled=true;
    status("Requesting camera permission…");
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
      status("Live preview needs HTTPS and a compatible camera. Use the device camera or choose a photo below.");
      return;
    }
    try{
      const live=await navigator.mediaDevices.getUserMedia({
        audio:false,video:{facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:960}}
      });
      if(generation!==opening||!dialog.open||app.classList.contains("hidden")){
        for(const track of live.getTracks())track.stop();return;
      }
      stream=live;preview.srcObject=live;
      try{await preview.play()}catch{/* Some platforms start preview automatically. */}
      if(generation!==opening||!dialog.open)return;
      stage.classList.add("sarah-camera-ready");
      capture.disabled=false;status("Camera ready. Tap Capture & send photo when you are ready.");
    }catch(error){
      if(generation!==opening||!dialog.open)return;
      status(error?.name==="NotAllowedError"?"Camera permission was denied. You can still choose a photo.":
        "Camera preview is unavailable. Try the device camera or photo picker.");
    }
  }
  function openCamera(){
    if(app.classList.contains("hidden"))return;
    if(dialog.open)return;
    capturing=false;facing="environment";
    dialog.showModal();void startPreview();
  }
  trigger.addEventListener("click",openCamera);
  document.addEventListener("sarah:camera",openCamera);
  close.addEventListener("click",closeCamera);
  dialog.addEventListener("close",()=>{opening++;stopTracks()});
  dialog.addEventListener("cancel",()=>{opening++;stopTracks()});
  flip.addEventListener("click",()=>{
    facing=facing==="environment"?"user":"environment";
    void startPreview();
  });
  fallback.addEventListener("click",()=>{
    closeCamera();
    picker.accept="image/*";
    picker.setAttribute("capture","environment");
    picker.click();
  });
  capture.addEventListener("click",async()=>{
    if(capturing||!stream||!preview.videoWidth||!preview.videoHeight)return;
    capturing=true;capture.disabled=true;
    const generation=opening;
    status("Preparing your photo…");
    try{
      const scale=Math.min(1,1280/Math.max(preview.videoWidth,preview.videoHeight));
      const canvas=el("canvas");
      canvas.width=Math.max(1,Math.round(preview.videoWidth*scale));
      canvas.height=Math.max(1,Math.round(preview.videoHeight*scale));
      const context=canvas.getContext("2d");
      if(!context)throw Error("Camera could not prepare the photo.");
      context.drawImage(preview,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.86));
      if(!blob)throw Error("Camera could not capture the photo.");
      if(generation!==opening||!dialog.open||app.classList.contains("hidden"))return;
      if(typeof DataTransfer!=="function"||typeof File!=="function"){
        status("This browser cannot attach a captured photo automatically. Use the device camera button below.");
        return;
      }
      const file=new File([blob],"sarah-photo-"+Date.now()+".jpg",{type:"image/jpeg"});
      const transfer=new DataTransfer();transfer.items.add(file);
      picker.removeAttribute("capture");picker.accept="image/jpeg";picker.files=transfer.files;
      closeCamera();
      // Same listener, validation and account/session gates as any gallery attachment.
      picker.dispatchEvent(new Event("change",{bubbles:true}));
    }catch(error){
      if(generation===opening)status(error?.message||"Photo could not be captured.");
    }finally{
      capturing=false;
      if(dialog.open&&stream)capture.disabled=false;
    }
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)closeCamera()});
  window.addEventListener("hashchange",closeCamera);
  new MutationObserver(()=>{if(app.classList.contains("hidden"))closeCamera()})
    .observe(app,{attributes:true,attributeFilter:["class"]});
}
