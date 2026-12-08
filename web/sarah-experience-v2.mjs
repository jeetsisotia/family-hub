import { APP_DIRECTORY, PRIMARY_TABS, primaryTabFor } from "./app-sections.mjs";
/**
 * SARAH AI / Experience 02
 * A unified, product-led UI. Presentation-only: all data, access controls,
 * family switching, record editors and Firebase writes stay with app.js.
 * No sample financial metrics, remote data calls, new permissions or storage.
 */
const app=document.getElementById("app");
const main=document.getElementById("main");
const home=document.querySelector('.view[data-view="home"]');
const pages=[...document.querySelectorAll("#main .view[data-view]")];
const motion=matchMedia("(prefers-reduced-motion: reduce)");
const make=(tag,className,text)=>{
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!==undefined)el.textContent=text;
  return el;
};
const ROUTES=Object.freeze({
  home:      ["Home","overview","today"],
  today:     ["Today","overview","tasks"],
  inbox:     ["Family Inbox","people","chat"],
  apps:      ["App Hub","discover","tools"],
  money:     ["Money","finance","insights"],
  insights:  ["Insights","finance","money"],
  chat:      ["Chat","people","family"],
  plan:      ["Calendar","time","tasks"],
  tasks:     ["Tasks","time","plan"],
  trips:     ["Travel","journey","docs"],
  family:    ["Family","people","chat"],
  health:    ["Health","wellness","today"],
  notes:     ["Private Notes","ideas","docs"],
  docs:      ["Documents","ideas","records"],
  ai:        ["SARAH AI","intelligence","today"],
  search:    ["Search","discover","apps"],
  settings:  ["Settings","ideas","home"],
  records:   ["Records","ideas","apps"],
  decisions: ["Decisions","people","family"],
  learning:  ["Learning","discover","notes"],
  products:  ["Wishlist","discover","money"],
  memories:  ["Memories","people","family"],
  tools:     ["Utilities","discover","apps"],
  studio:    ["Photo studio","ideas","memories"],
  outdoor:   ["Outdoor activity","journey","trips"]
});
const navItems=Object.keys(PRIMARY_TABS);
function label(key){return ROUTES[key]?.[0]||key}
function navigate(route){
  if(!Object.hasOwn(ROUTES,route))return;
  const native=[...document.querySelectorAll("#sideNav .nav[data-tab],#bottom .nav[data-tab]")]
    .find(node=>node.dataset.tab===route);
  if(native)native.click();
  else location.hash="#"+route;
}
function allButtons(container,cls,routeList){
  for(const key of routeList){
    if(!document.querySelector('.view[data-view="'+key+'"]'))continue;
    const button=make("button",cls,PRIMARY_TABS[key]);button.type="button";button.dataset.sarahRoute=key;
    button.addEventListener("click",()=>navigate(key));container.append(button);
  }
}
function icon(name){
  const original=document.querySelector('#sideNav .nav[data-tab="'+name+'"] .sarah-glyph');
  if(original){const svg=original.cloneNode(true);svg.setAttribute("aria-hidden","true");return svg}
  // Original authored glyph geometry: never interpret text or message content as HTML.
  const paths={
    safety:"M12 3l8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6z M12 8v6 M9 11h6",
    records:"M3 7h7l2 2h9v11H3z M5 4h6l2 2h6",
    decisions:"M5 20v-5c0-5 12-3 12-9 M13 7l4-4 4 4 M5 15V4 M2 7l3-3 3 3",
    learning:"M3 4q5-1 9 3 4-4 9-3v14q-5-1-9 3-4-4-9-3z M12 7v14",
    products:"M6 3h12v18l-6-4-6 4z",
    memories:"M3 4h18v16H3z M4 18l5-6 4 4 3-4 5 6 M15 8h2",
    tools:"M3 6h8m4 0h6 M3 12h2m4 0h12 M3 18h12m4 0h2 M11 4h4v4h-4z M5 10h4v4H5z M15 16h4v4h-4z",
    discover:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    finance:"M6 5h12a3 3 0 0 1 3 3v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a3 3 0 0 1 3-3z M3 11h18 M7 16h4",
    people:"M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M3 20v-2a6 6 0 0 1 12 0v2 M16 5a3 3 0 0 1 0 6 M18 14a5 5 0 0 1 3 4v2",
    time:"M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M12 6v6l4 3",
    wellness:"M20 8c0 6-8 12-8 12S4 14 4 8a5 5 0 0 1 8-3a5 5 0 0 1 8 3z M6 12h4l2-4l2 7l2-3h3",
    journey:"M3 17l8-8l4 4l6-6 M14 7h7v7",
    ideas:"M7 3h8l4 4v14H7z M15 3v4h4 M10 12h6 M10 16h6",
    intelligence:"M12 2l2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3z"
  };
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");
  svg.setAttribute("stroke-width","1.5");svg.setAttribute("stroke-linecap","round");
  svg.setAttribute("stroke-linejoin","round");svg.setAttribute("aria-hidden","true");
  const path=document.createElementNS("http://www.w3.org/2000/svg","path");
  path.setAttribute("d",paths[name]||paths.intelligence);
  svg.append(path);
  return svg;
}
function makeNav(){
  const bar=make("nav","s2-global-nav");bar.id="s2GlobalNav";bar.setAttribute("aria-label","SARAH AI global navigation");
  const inner=make("div","s2-nav-inner");
  const brand=make("button","s2-brand");brand.type="button";brand.setAttribute("aria-label","SARAH AI home");
  const logo=make("img","s2-brand-icon");logo.src="icon-192.png";logo.alt="";logo.width=34;logo.height=34;
  const name=make("strong","s2-brand-name","SARAH");
  const monogram=make("span","s2-brand-ai","AI");const pageIcon=make("span","s2-brand-page-icon");
  pageIcon.setAttribute("aria-hidden","true");
  brand.append(logo,name,monogram,pageIcon);
  brand.addEventListener("click",()=>navigate("home"));
  const links=make("div","s2-global-links");allButtons(links,"s2-global-link",navItems);
  for(const button of links.children){
    button.title=button.textContent;
    button.prepend(icon(button.dataset.sarahRoute));
  }
  const controls=make("div","s2-global-controls");
  const search=make("button","s2-global-icon","⌕");search.type="button";
  search.setAttribute("aria-label","Search SARAH AI");search.title="Search (Ctrl+K)";
  search.addEventListener("click",()=>{
    const command=document.querySelector(".suite-command-button");
    if(command)command.click();else navigate("search");
  });
  const chat=make("button","s2-global-icon s2-global-chat");chat.type="button";
  chat.dataset.sarahRoute="chat";
  chat.setAttribute("aria-label","Open chat");chat.title="Chat";
  chat.append(icon("chat"));
  chat.addEventListener("click",()=>navigate("chat"));
  const emergency=make("a","s2-global-icon s2-global-safety");
  emergency.href="#records/emergency";
  emergency.setAttribute("aria-label","Emergency contacts");emergency.title="Emergency contacts";
  emergency.append(icon("safety"));
  controls.append(search,chat,emergency);inner.append(brand,links,controls);bar.append(inner);
  app.insertBefore(bar,main);
}
function homeHero(){
  const section=make("section","s2-home-hero");section.id="s2HomeHero";
  const copy=make("div","s2-hero-copy");
  copy.append(make("h2","s2-home-headline","How can SARAH help?"));
  const ctas=make("div","s2-hero-actions");
  const start=make("button","s2-button s2-button-gold","Ask Sarah");start.type="button";
  start.addEventListener("click",()=>navigate("ai"));
  ctas.append(start);copy.append(ctas);
  section.dataset.homeWidget="assistant";
  section.append(copy);document.getElementById("homeWidgets").append(section);
}
function pageHero(view){
  const key=view.dataset.view,meta=ROUTES[key];if(!meta||key==="home"||key==="chat")return;
  const hero=make("section","s2-category-hero");
  hero.dataset.sarahVariant=meta[1];hero.setAttribute("aria-label",label(key)+" introduction");
  const copy=make("div","s2-category-copy");
  const emblem=make("span","section-emblem");emblem.setAttribute("aria-hidden","true");emblem.append(icon(key));
  const category=APP_DIRECTORY.find(([,routes])=>routes.includes(key))?.[0] || "App library";
  copy.append(make("p","s2-kicker",category),make("h2",null,label(key)));
  const jump=make("details","section-jump");
  const summary=make("summary",null,"On this page");
  const options=make("div","section-jump-options");
  jump.append(summary,options);
  jump.addEventListener("toggle",()=>{
    options.replaceChildren();
    if(!jump.open)return;
    const headings=[...view.querySelectorAll("h3,h4")].filter(h=>h.getClientRects().length && !h.closest("dialog,.s2-category-hero") && h.textContent.trim());
    for(const heading of headings){
      const prefix=heading.closest("#recordDirectory")?"Records · ":"";
      const item=make("button",null,prefix+heading.textContent.trim());item.type="button";
      item.addEventListener("click",()=>{jump.open=false;heading.tabIndex=-1;heading.focus({preventScroll:true});heading.scrollIntoView({block:"start",behavior:motion.matches?"instant":"smooth"});});
      options.append(item);
    }
    if(!headings.length)options.append(make("span",null,"All controls are shown below."));
  });
  const related=make("button","section-related",label(meta[2]));
  related.type="button";related.addEventListener("click",()=>navigate(meta[2]));
  const actions=make("div","section-actions");actions.append(jump,related);
  document.addEventListener("sarah:chat-reset",()=>{jump.open=false;options.replaceChildren();});
  jump.addEventListener("keydown",event=>{if(event.key==="Escape"){jump.open=false;summary.focus();}});
  jump.addEventListener("focusout",event=>{if(!jump.contains(event.relatedTarget))jump.open=false;});
  hero.append(emblem,copy,actions);view.prepend(hero);
}
function syncNav(){
  const active=pages.find(p=>!p.classList.contains("hidden"))?.dataset.view||"home";
  for(const item of document.querySelectorAll("[data-sarah-route]")){
    const current=item.dataset.sarahRoute===(item.classList.contains("s2-global-link")?primaryTabFor(active):active);
    item.classList.toggle("s2-active",current);
    if(current)item.setAttribute("aria-current","page");else item.removeAttribute("aria-current");
  }
  if(document.body.dataset.sarahPage!==active){
    document.body.dataset.sarahPage=active;
    document.querySelector(".s2-brand-page-icon")?.replaceChildren(icon(active));
    // Keep installed PWA browser chrome aligned with each workspace.
    const chrome = document.querySelector('meta[name="theme-color"]');
    if (chrome) chrome.content = document.documentElement.dataset.theme === "light" ? "#f6f6f6" : "#111111";
  }
  for(const panel of document.querySelectorAll(".section-jump[open]"))panel.open=false;
}
function revealOnEntry(){
  if(!("IntersectionObserver" in window)||motion.matches)return;
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(entry.isIntersecting){entry.target.classList.add("s2-revealed");observer.unobserve(entry.target)}
    }
  },{threshold:.08,rootMargin:"0px 0px 35px 0px"});
  for(const el of document.querySelectorAll(".s2-category-hero,.s2-story-intro,.product-launchpad,.today-hub")) {
    el.classList.add("s2-reveal-target");observer.observe(el);
  }
}
if(app&&main&&home){
  document.body.classList.add("sarah-v2");
  makeNav();
  homeHero();
  document.addEventListener("keydown",event=>{
    if(app.classList.contains("hidden") || !(event.ctrlKey||event.metaKey) || !event.shiftKey || event.key.toLowerCase()!=="a")return;
    event.preventDefault();
    navigate("apps");
    document.getElementById("appSearch")?.focus();
  });
  for(const page of pages)pageHero(page);
  for(const page of pages)new MutationObserver(syncNav).observe(page,{attributes:true,attributeFilter:["class"]});
  syncNav();revealOnEntry();
  let last=0,frame=0;
  function scrollHeader(){
    frame=0;
    const y=scrollY;document.body.classList.toggle("s2-has-scrolled",y>14);
    document.body.classList.toggle("s2-scrolling-down",y>last+3&&y>250);
    if(Math.abs(y-last)>3)last=y;
  }
  addEventListener("scroll",()=>{if(!frame)frame=requestAnimationFrame(scrollHeader)},{passive:true});
  window.addEventListener("hashchange",syncNav);
}
