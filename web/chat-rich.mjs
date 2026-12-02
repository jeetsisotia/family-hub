import { createShareScope } from "./chat-share-scope.mjs";
// SARAH AI family chat enhancements.
// Compatibility: all new shares use the existing text composer and current family
// chat writer, preserving Android rendering and verified family permissions.
// No new Firebase collections, permissions, provider keys or background tracking.
const chat=document.querySelector('.view[data-view="chat"] .chat');
const form=document.getElementById("chatForm");
const input=document.getElementById("chatText");
const attach=document.getElementById("btnAttach");
const sticker=document.getElementById("btnStickers");
const picker=document.getElementById("attachFile");
const messages=document.getElementById("msgs");
const isPreview=()=>new URLSearchParams(location.search).has("demo");
const toast=(message)=>{
  const node=document.getElementById("toast");
  if(node){node.textContent=message;node.classList.add("show");setTimeout(()=>node.classList.remove("show"),3600);}
};
const dom=(tag,cls,content)=>{
  const el=document.createElement(tag);if(cls)el.className=cls;
  if(content!==undefined)el.textContent=content;
  return el;
};
const emojis=[
["😀","grinning smile happy"],["😃","smile happy"],["😄","laugh smile"],["😁","beaming happy"],["😆","laugh"],["😅","sweat smile"],["😂","joy tears laugh"],["🤣","rofl laughing"],["😊","blush smile"],["🥰","love hearts"],["😍","heart eyes love"],["😘","kiss"],["😎","cool sunglasses"],["🥹","tears grateful"],["🥲","smiling tear"],["😢","cry sad"],["😭","sob crying"],["🥺","pleading"],["😡","angry"],["🤔","thinking"],["🫡","salute"],["🤗","hug"],["🤩","star eyes"],["😴","sleep"],["🥳","party"],["😇","angel"],["🤯","mind blown"],["🙄","eye roll"],["😌","relieved"],["😋","yum"],["🙏","thanks prayer"],["👍","thumbs up yes"],["👎","thumbs down"],["👏","clap"],["🙌","celebrate"],["👋","wave hello"],["🤝","handshake"],["💪","strong"],["🫶","heart hands"],["❤️","red heart love"],["🩷","pink heart"],["💛","yellow heart"],["💚","green heart"],["💙","blue heart"],["💜","purple heart"],["🖤","black heart"],["💔","broken heart"],["💕","hearts"],["💯","hundred"],["🔥","fire"],["✨","sparkles"],["⭐","star"],["🎉","celebration"],["🎂","birthday"],["🎁","gift"],["🌹","rose"],["🌻","sunflower"],["🌈","rainbow"],["☀️","sun"],["🌙","moon"],["☕","coffee"],["🍕","pizza"],["🍔","burger"],["🍰","cake"],["🍫","chocolate"],["🎵","music"],["🎬","movie"],["⚽","football"],["🏏","cricket"],["🚗","car"],["✈️","airplane travel"],["🏠","home"],["📍","location"],["📞","phone"],["📸","camera"],["💬","chat"],["✅","check"],["❌","cross"],["❗","alert"],["💡","idea"],["💰","money"],["👨‍👩‍👧‍👦","family"],["🐶","dog"],["🐱","cat"]
];
if(chat&&form&&input&&attach&&sticker&&picker){
  const shareScope=createShareScope();
  const mayCompleteShare=ticket=>shareScope.isCurrent(ticket) &&
    !document.getElementById("app")?.classList.contains("hidden") &&
    !chat.closest(".view")?.classList.contains("hidden");
  const menu=dom("div","sarah-chat-menu hidden");
  menu.id="sarahChatMore";
  menu.setAttribute("role","group");menu.setAttribute("aria-label","Share to family chat");
  const actions=[
    ["📷","Photo / video","media"],["📄","File / document","document"],
    ["📍","Current location","location"],["👤","Contact","contact"],
    ["🎞","GIF","gif"],["😊","Search emojis","emoji"]
  ];
  for(const [glyph,label,action] of actions){
    const btn=dom("button","sarah-chat-share-action");
    btn.type="button";btn.dataset.share=action;
    btn.append(dom("span","sarah-chat-action-icon",glyph),dom("span",null,label));
    menu.append(btn);
  }
  const panel=dom("div","sarah-emoji-panel hidden");
  panel.id="sarahEmojiPanel";
  const tabs=dom("div","sarah-emoji-tabs");
  const emojiButton=dom("button","sarah-emoji-tab", "Emoji");
  emojiButton.type="button";emojiButton.setAttribute("aria-pressed","true");
  const stickerButton=dom("button","sarah-emoji-tab","Stickers");
  stickerButton.type="button";tabs.append(emojiButton,stickerButton);
  const find=dom("input","sarah-emoji-search");
  find.type="search";find.placeholder="Search emoji (love, smile, travel…)";find.setAttribute("aria-label","Search emojis");
  const grid=dom("div","sarah-emoji-grid");grid.setAttribute("role","group");grid.setAttribute("aria-label","Available emojis");
  panel.append(tabs,find,grid);
  const extras=dom("div","sarah-chat-extras");
  extras.append(menu,panel);
  form.insertAdjacentElement("beforebegin",extras);
  const auxiliary=dom("button","btn sarah-more-button","＋");
  auxiliary.type="button";auxiliary.setAttribute("aria-label","More sharing options");
  auxiliary.setAttribute("aria-expanded","false");auxiliary.setAttribute("aria-controls","sarahChatMore");
  attach.insertAdjacentElement("beforebegin",auxiliary);
  // Reuse the sticker trigger as an emoji/sticker palette. Existing sticker selection remains intact.
  sticker.setAttribute("aria-label","Emoji and stickers");
  function close(){menu.classList.add("hidden");panel.classList.add("hidden");auxiliary.setAttribute("aria-expanded","false");}
  document.addEventListener("sarah:chat-scope-reset",()=>{shareScope.invalidate();close();if(modal.open)modal.close();});
  function toggleMenu(){const open=menu.classList.contains("hidden");close();if(open){menu.classList.remove("hidden");auxiliary.setAttribute("aria-expanded","true");}}
  function showEmoji(){close();panel.classList.remove("hidden");find.focus();renderEmoji();}
  function renderEmoji(){
    const term=find.value.trim().toLowerCase();
    const results=emojis.filter(([symbol,words])=>!term||words.includes(term)||symbol.includes(term));
    grid.replaceChildren();
    for(const [symbol,words] of results.slice(0,84)){
      const b=dom("button","sarah-emoji-choice",symbol);b.type="button";
      b.title=words;b.setAttribute("aria-label",words.split(" ")[0]);
      b.addEventListener("click",()=>{
        const a=input.selectionStart??input.value.length, z=input.selectionEnd??a;
        input.setRangeText(symbol,a,z,"end");input.dispatchEvent(new Event("input",{bubbles:true}));
        input.focus();
      });grid.append(b);
    }
    if(!results.length)grid.append(dom("p","small muted","No matching emojis"));
  }
  const modal=dom("dialog","sarah-chat-dialog");modal.id="sarahChatShareDialog";
  modal.setAttribute("aria-label","Share contact or GIF");
  const modalForm=dom("form","sarah-share-form");modalForm.method="dialog";
  const title=dom("h3",null,"Share");const note=dom("p","small muted");
  const first=dom("input");first.required=true;first.maxLength=120;
  const second=dom("input");second.maxLength=160;
  const gifSearch=dom("div","sarah-gif-search hidden");
  const gifTerm=dom("input");gifTerm.type="search";gifTerm.placeholder="Search GIFs (e.g. thank you)";gifTerm.setAttribute("aria-label","Search GIFs online");
  const gifBrowse=dom("button","btn","Find GIFs ↗");gifBrowse.type="button";
  gifBrowse.addEventListener("click",()=>{
    const term=gifTerm.value.trim().slice(0,100);
    window.open("https://tenor.com/search/"+encodeURIComponent(term||"reactions")+"-gifs","_blank","noopener,noreferrer");
  });
  gifSearch.append(gifTerm,gifBrowse);
  const submit=dom("button","btn primary","Add to message");submit.type="submit";
  const cancel=dom("button","btn","Cancel");cancel.type="button";cancel.addEventListener("click",()=>modal.close());
  const options=dom("div","sarah-share-actions");options.append(cancel,submit);
  modalForm.append(title,note,gifSearch,first,second,options);modal.append(modalForm);document.body.append(modal);
  let mode="";
  function dialogMode(type){
    mode=type;modalForm.reset();gifSearch.classList.toggle("hidden",type!=="gif");
    if(type==="contact"){
      title.textContent="Share a contact";
      note.textContent="Only the name and phone number you choose will be posted to this family chat.";
      first.placeholder="Contact name";first.setAttribute("aria-label","Contact name");first.type="text";
      second.placeholder="Phone number (include country code)";second.setAttribute("aria-label","Phone number");second.type="tel";second.required=true;
    }else{
      title.textContent="Share a GIF link";
      note.textContent="Choose a GIF from a trusted source, then paste its direct HTTPS link. Family members on Android will see the link.";
      first.placeholder="https://media.tenor.com/…gif";first.setAttribute("aria-label","Direct GIF URL");first.type="url";
      second.placeholder="Caption (optional)";second.setAttribute("aria-label","GIF caption");second.type="text";second.required=false;
    }
    modal.showModal();first.focus();
  }
  function insertText(text){
    // Never silently submit: preview what will be shared before explicit send.
    const value=input.value.trim();
    if(value && value.length+text.length>4000){toast("Message is too long");return}
    input.value=value?value+"\n"+text:text;input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();
  }
  const safeGif=url=>{
    try{
      const u=new URL(url);
      return u.protocol==="https:" &&
       /^(media(\d+)?\.giphy\.com|i\.giphy\.com|media\.tenor\.com|c\.tenor\.com)$/i.test(u.hostname) &&
       /\.(gif|webp)(\?|$)/i.test(u.pathname+u.search) && u.href.length<1500;
    }catch{return false}
  };
  modalForm.addEventListener("submit",(event)=>{
    event.preventDefault();
    if(mode==="contact"){
      const name=first.value.trim().replace(/[\r\n]/g," ").slice(0,90);
      const phone=second.value.trim().replace(/[\s().-]/g,"");
      if(!name||!/^\+?[0-9]{7,15}$/.test(phone)){toast("Enter a valid contact name and phone number");return}
      insertText("👤 Contact: "+name+"\nPhone: "+phone);
    }else{
      const url=first.value.trim(),caption=second.value.trim().slice(0,100);
      if(!safeGif(url)){toast("Use a direct HTTPS GIF from GIPHY or Tenor");return}
      insertText("🎞 GIF"+(caption?" — "+caption:"")+"\n"+url);
    }
    modal.close();
  });
  // Restore the broad file chooser when the original paperclip is used.
  attach.addEventListener("click",()=>{picker.accept="image/*,application/pdf,audio/*,video/*,.doc,.docx,.xls,.xlsx,.txt,.gif"},true);
  auxiliary.addEventListener("click",toggleMenu);
  sticker.addEventListener("click",()=>{document.getElementById("stickerPanel")?.classList.add("hidden");showEmoji();});
  // Existing native sticker panel is still available via the Stickers tab.
  emojiButton.addEventListener("click",()=>{emojiButton.setAttribute("aria-pressed","true");stickerButton.setAttribute("aria-pressed","false");document.getElementById("stickerPanel")?.classList.add("hidden");panel.classList.remove("hidden");});
  stickerButton.addEventListener("click",()=>{stickerButton.setAttribute("aria-pressed","true");emojiButton.setAttribute("aria-pressed","false");panel.classList.add("hidden");document.getElementById("stickerPanel")?.classList.remove("hidden");});
  find.addEventListener("input",renderEmoji);
  async function shareLocation(){
    if(!navigator.geolocation){toast("Location is not available in this browser");return}
    if(!window.isSecureContext){toast("Location requires an HTTPS connection");return}
    const accept=confirm("Share your current location once with the selected family? Your location will be visible to family chat members. This does not start live tracking.");
    if(!accept)return;
    const ticket=shareScope.capture();
    navigator.geolocation.getCurrentPosition(
      position=>{
        if(!mayCompleteShare(ticket))return;
        // Four decimals limit precision to roughly 11 metres; do not store GPS in browser storage.
        const lat=position.coords.latitude.toFixed(4);
        const lon=position.coords.longitude.toFixed(4);
        insertText("📍 Shared location\nhttps://www.openstreetmap.org/?mlat="+lat+"&mlon="+lon+"#map=16/"+lat+"/"+lon);
        toast("Location added. Press Send to share.");
      },
      error=>{if(mayCompleteShare(ticket))toast(error.code===1?"Location permission denied":"Could not get current location")},
      {enableHighAccuracy:false,maximumAge:0,timeout:12000}
    );
  }
  menu.addEventListener("click",async e=>{
    const a=e.target.closest("[data-share]")?.dataset.share;if(!a)return;
    close();
    if(a==="media"){picker.accept="image/*,video/*";picker.click()}
    if(a==="document"){picker.accept="application/pdf,audio/*,.doc,.docx,.xls,.xlsx,.txt,.zip";picker.click()}
    if(a==="location")shareLocation();
    if(a==="contact"){
      const ticket=shareScope.capture();
      if(navigator.contacts?.select){
        try{
          const people=await navigator.contacts.select(["name","tel"],{multiple:false});
          if(!mayCompleteShare(ticket))return;
          const person=people?.[0];
          if(person?.name?.[0] && person.tel?.[0]){
            insertText("👤 Contact: "+String(person.name[0]).slice(0,90)+"\nPhone: "+String(person.tel[0]).slice(0,32));
            return;
          }
        }catch{/* Cancelled or unsupported contact picker: manual entry remains available. */}
      }
      if(mayCompleteShare(ticket))dialogMode("contact");
    }
    if(a==="gif")dialogMode("gif");
    if(a==="emoji")showEmoji();
  });
  document.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
  document.addEventListener("pointerdown",e=>{
    if(!e.target.closest("#sarahChatMore,#sarahEmojiPanel,#chatForm"))close();
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)close()});
  window.addEventListener("hashchange",()=>{shareScope.invalidate();close();});
  // Trusted GIF links are rendered only after user opts into loading third-party media.
  // Until then the existing escaped text remains visible on both web and Android.
  function enhanceMessages(){
    for(const element of messages.querySelectorAll(".msg[data-mid]")){
      if(element.querySelector(".sarah-contact-card"))continue;
      const match=(element.textContent||"").match(/👤 Contact: ([^\n]+)\s+Phone: (\+?[0-9]{7,15})/);
      if(!match)continue;
      const card=dom("div","sarah-contact-card");
      const avatar=dom("span","sarah-contact-avatar",match[1].trim().slice(0,1).toUpperCase());
      const detail=dom("div","sarah-contact-details");
      detail.append(dom("strong",null,match[1].slice(0,90)),dom("span",null,match[2]));
      // Never build a navigable URL from DOM-derived chat text.
      // A contact card presents the already-visible number as text only.
      card.append(avatar,detail);element.append(card);
    }

    // Link verified one-time map locations without interpreting arbitrary HTML.
    for(const element of messages.querySelectorAll(".msg[data-mid]")){
      if(element.querySelector(".sarah-map-link"))continue;
      const match=(element.textContent||"").match(/https:\/\/www\.openstreetmap\.org\/\?mlat=(-?\d+\.\d+)&mlon=(-?\d+\.\d+)#map=16\/(-?\d+\.\d+)\/(-?\d+\.\d+)/);
      if(!match)continue;
      const lat=Number(match[1]),lon=Number(match[2]);
      if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)continue;
      const a=dom("a","sarah-map-link","📍 Open shared location ↗");
      a.href="https://www.openstreetmap.org/?mlat="+lat+"&mlon="+lon+"#map=16/"+lat+"/"+lon;
      a.target="_blank";a.rel="noopener noreferrer";element.append(a);
    }

    for(const element of messages.querySelectorAll(".msg[data-mid]")){
      if(element.querySelector(".sarah-gif-preview"))continue;
      const text=element.textContent||"";
      const match=text.match(/https:\/\/(?:media\d*\.giphy\.com|i\.giphy\.com|media\.tenor\.com|c\.tenor\.com)\/[^\s]+/i);
      if(!match||!safeGif(match[0]))continue;
      const container=dom("div","sarah-gif-preview");
      const action=dom("button","sarah-gif-load","▶ Preview GIF");
      action.type="button";
      action.addEventListener("click",()=>{
        action.replaceWith(Object.assign(dom("img","sarah-gif-image"),{src:match[0],alt:"Shared GIF",loading:"lazy",referrerPolicy:"no-referrer"}));
      });
      container.append(action);element.append(container);
    }
  }
  const observer=new MutationObserver(enhanceMessages);
  observer.observe(messages,{childList:true});
  enhanceMessages();
}
