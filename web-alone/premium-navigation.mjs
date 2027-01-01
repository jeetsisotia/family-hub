// SARAH AI: lightweight, keyboard-friendly reading/navigation affordances.
// Runs entirely on the client; no account data reads, writes, tracking or remote libraries.
const root=document.getElementById("app");
const area=document.getElementById("main");
if(root&&area){
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  const progress=document.createElement("div");
  progress.className="sarah-reading-progress";
  progress.setAttribute("role","progressbar");
  progress.setAttribute("aria-label","Page scroll progress");
  progress.setAttribute("aria-valuemin","0");
  progress.setAttribute("aria-valuemax","100");
  progress.setAttribute("aria-valuenow","0");
  const bar=document.createElement("span");progress.append(bar);
  const top=document.createElement("button");
  top.type="button";top.className="sarah-return-top";
  top.textContent="↑";top.setAttribute("aria-label","Return to top of current page");
  top.addEventListener("click",()=>window.scrollTo({top:0,behavior:reduced.matches?"instant":"smooth"}));
  const skip=document.createElement("a");
  skip.className="sarah-skip-link";skip.href="#main";skip.textContent="Skip to page content";
  area.setAttribute("tabindex","-1");
  skip.addEventListener("click",(event)=>{event.preventDefault();area.focus({preventScroll:true});area.scrollIntoView({block:"start",behavior:"instant"})});
  root.prepend(skip);
  area.prepend(progress);
  area.append(top);
  let scheduled=false;
  function refresh(){
    scheduled=false;
    if(root.classList.contains("hidden"))return;
    const doc=document.scrollingElement||document.documentElement;
    const max=Math.max(0,doc.scrollHeight-window.innerHeight);
    const fraction=max?Math.min(1,Math.max(0,window.scrollY/max)):0;
    progress.style.setProperty("--scroll-progress",String(fraction));
    progress.setAttribute("aria-valuenow",String(Math.round(fraction*100)));
    top.classList.toggle("sarah-return-visible",window.scrollY>450);
  }
  const schedule=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(refresh)};
  window.addEventListener("scroll",schedule,{passive:true});
  window.addEventListener("resize",schedule,{passive:true});
  window.addEventListener("hashchange",schedule);
  new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:["class"]});
  schedule();
}
