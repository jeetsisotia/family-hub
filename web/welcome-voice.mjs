// Optional local welcome speech. Never sends a name or account data to a provider.
// Browsers may require a tap before speech; voice selection depends on installed voices.
const key="sarah_voice_welcome_enabled_v1";
const button=document.createElement("button");
button.id="sarahVoiceWelcome";
button.className="sarah-voice-button";
button.type="button";
button.setAttribute("aria-label","Enable spoken welcome");
const greeting=document.getElementById("greet");
const account=document.getElementById("who");
const app=document.getElementById("app");
const demo=new URLSearchParams(location.search).has("demo");
const supported="speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
let enabled=false, spokenFor="", userActivated=false;
try{enabled=localStorage.getItem(key)==="true"}catch(_){}
function render(){
  button.textContent=enabled?"♫ Voice on":"♪ Voice off";
  button.setAttribute("aria-pressed",String(enabled));
  button.setAttribute("aria-label",enabled?"Disable spoken welcome":"Enable spoken welcome");
}
function currentIdentity(){
  if(demo || !app || app.classList.contains("hidden"))return null;
  const info=account?.textContent?.trim()||"";
  const display=info.split(" · ")[0].trim();
  const email=info.split(" · ")[1]?.trim()||"";
  const first=display.split(/\s+/)[0]?.replace(/[^A-Za-zÀ-ÿ'-]/g,"").slice(0,32);
  if(!first || !email.includes("@"))return null;
  return {first,id:email.toLowerCase()};
}
function chooseVoice(){
  const voices=speechSynthesis.getVoices();
  const preferred=["Microsoft Heera","Microsoft Sonia","Google UK English Female","Google हिन्दी","Samantha","Karen","Zira"];
  for(const name of preferred){
    const voice=voices.find(v=>v.name.toLowerCase().includes(name.toLowerCase()));
    if(voice)return voice;
  }
  return voices.find(v=>/^en(-IN|-GB|-US)?$/i.test(v.lang))||null;
}
function speak(){
  if(!enabled||!supported||!userActivated||document.hidden)return;
  const person=currentIdentity();
  if(!person || spokenFor===person.id)return;
  const hour=new Date().getHours();
  const time=hour<12?"Good morning":hour<17?"Good afternoon":"Good evening";
  const utterance=new SpeechSynthesisUtterance(time+", "+person.first+". Welcome to Sarah AI.");
  utterance.lang="en-IN";
  utterance.rate=.91;utterance.pitch=1.07;utterance.volume=.85;
  const selected=chooseVoice();
  if(selected){utterance.voice=selected;utterance.lang=selected.lang}
  try{speechSynthesis.cancel();speechSynthesis.speak(utterance);spokenFor=person.id}
  catch(_){/* speech can be unavailable or blocked by browser */}
}
button.addEventListener("click",()=>{
  userActivated=true;
  enabled=!enabled;
  try{localStorage.setItem(key,String(enabled))}catch(_){}
  if(!enabled && supported)speechSynthesis.cancel();
  if(enabled){spokenFor="";speak()}
  render();
});
if(supported){
  const bar=document.querySelector(".top-right")||document.querySelector("header.top");
  if(bar)bar.append(button);
  render();
  // Returning signed-in users who enabled the voice can hear it after a gesture.
  document.addEventListener("pointerdown",(event)=>{
    if(!event.isTrusted)return;
    userActivated=true;
    if(enabled)speak();
  },{capture:true});
  if(account)new MutationObserver(()=>{spokenFor="";if(enabled)speak()}).observe(account,{childList:true,characterData:true,subtree:true});
  if(app)new MutationObserver(()=>{if(enabled)speak()}).observe(app,{attributes:true,attributeFilter:["class"]});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)speechSynthesis.cancel()});
  window.addEventListener("pagehide",()=>speechSynthesis.cancel());
}
