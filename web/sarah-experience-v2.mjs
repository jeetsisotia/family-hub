import { APP_DIRECTORY, appSearchNames } from "./app-sections.mjs";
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
  home:      ["Home","One life. Beautifully connected.","The people, plans and possibilities that matter — finally in one place.","overview","today","Your world"],
  today:     ["Today","Make room for today.","The plans, little wins and important things worth your attention.","overview","tasks","Your day"],
  inbox:     ["Family Inbox","Nothing important gets lost.","The updates and conversations your family needs, in one thoughtful place.","people","chat","Stay connected"],
  apps:      ["App Hub","Everything, in its place.","The apps and tools already in your world, beautifully organized.","discover","tools","Explore"],
  money:     ["Money","A clearer picture of your money.","Your accounts, spending and goals. All yours, all together.","finance","insights","Your finances"],
  insights:  ["Insights","Clarity changes everything.","Explore the meaningful patterns in your existing financial information.","finance","money","Understand"],
  chat:      ["Chat","The people who matter.","Private conversations, shared moments and connection.","people","family","Together"],
  plan:      ["Calendar","Make time for what matters.","Keep your plans, reminders and upcoming moments in view.","time","tasks","Your moments"],
  tasks:     ["Tasks","A little less to think about.","Thoughtfully organize tasks, shopping and things to get done.","time","plan","Get it done"],
  trips:     ["Travel","Make room for the extraordinary.","Your next journeys, the details and everything that goes with them.","journey","docs","Go further"],
  family:    ["Family","Life is better together.","Your people, your shared space and the moments that connect you.","people","chat","Your circle"],
  health:    ["Health","Take care of what matters.","A calmer way to explore personal well-being, routines and records.","wellness","today","Well-being"],
  notes:     ["Private Notes","A little space to think.","Keep ideas, thoughts and important notes close at hand.","ideas","docs","Your thoughts"],
  docs:      ["Documents","Everything important, within reach.","The important documents and renewals, all in their place.","ideas","records","Your essentials"],
  ai:        ["SARAH AI","Intelligence for real life.","A personal assistant connected to the things you choose to manage.","intelligence","today","Meet SARAH"],
  search:    ["Search","Find it, beautifully fast.","Search the information and tools you can access.","discover","apps","Find anything"],
  settings:  ["Settings","Make it feel like yours.","Your experience, your preferences and your controls.","ideas","home","Personalize"],
  records:   ["Records","Your world, organized.","Manage the real records that power everyday life.","ideas","apps","Your records"],
  decisions: ["Decisions","Better choices. Together.","Keep important family decisions clear, thoughtful and connected.","people","family","Decide together"],
  learning:  ["Learning","Never stop discovering.","A place to keep growing, learning and exploring new ideas.","discover","notes","Keep growing"],
  products:  ["Wishlist","Good things, saved.","Keep the things worth remembering in one place.","discover","money","Find inspiration"],
  memories:  ["Memories","Keep the moments that matter.","Your family's moments, thoughtfully kept together.","people","family","Remember"],
  tools:     ["Utilities","Simple things, beautifully done.","The useful tools that make every day a little easier.","discover","apps","Everyday tools"],
  studio:    ["Photo studio","Your photos, your creativity.","Edit, preview and export images privately on your own device.","ideas","memories","Create privately"],
  outdoor:   ["Outdoor activity","The journey is yours.","Record a route only when you choose. Your location stays on device.","journey","trips","Explore your world"]
});
const navItems=["home","today","apps","money","chat","family","health","ai"];
const groups=[["Overview",["home","apps","records"]], ...APP_DIRECTORY];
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
    const button=make("button",cls,label(key));button.type="button";button.dataset.sarahRoute=key;
    button.addEventListener("click",()=>navigate(key));container.append(button);
  }
}
function icon(name){
  const original=document.querySelector('#sideNav .nav[data-tab="'+name+'"] .sarah-glyph');
  if(original){const svg=original.cloneNode(true);svg.setAttribute("aria-hidden","true");return svg}
  // Original authored glyph geometry: never interpret text or message content as HTML.
  const paths={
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
  const more=make("button","s2-global-more","All apps");more.type="button";
  more.setAttribute("aria-label","Open all categories and apps");more.setAttribute("aria-haspopup","dialog");
  const moreIcon=make("span","s2-more-grid","▦");more.append(moreIcon);
  controls.append(search,more);inner.append(brand,links,controls);bar.append(inner);
  app.insertBefore(bar,main);
  return more;
}
function makeLauncher(opener){
  const dialog=make("dialog","s2-launcher");dialog.id="s2Launcher";dialog.setAttribute("aria-label","Explore all SARAH AI apps");
  const header=make("div","s2-launcher-header");
  const title=make("div");title.append(make("h2",null,"App library"));
  const close=make("button","s2-launcher-close","✕");close.type="button";close.setAttribute("aria-label","Close app library");
  close.addEventListener("click",()=>dialog.close());header.append(title,close);
  const finder=make("input","s2-launcher-search");finder.type="search";finder.placeholder="Search apps, tools and categories…";
  finder.setAttribute("aria-label","Find an app or category");
  const grid=make("div","s2-launcher-groups");
  const results=[];
  for(const [group,routes] of groups){
    const section=make("section","s2-launcher-group");const heading=make("h3",null,group);
    const tiles=make("div","s2-launcher-tiles");
    for(const key of routes){
      if(!document.querySelector('.view[data-view="'+key+'"]'))continue;
      const button=make("button","s2-launcher-item");button.type="button";button.dataset.sarahRoute=key;
      const emblem=make("span","s2-launcher-glyph");emblem.append(icon(key));
      const copy=make("span","s2-launcher-copy");copy.append(make("strong",null,label(key)),make("small",null,ROUTES[key][5]));
      const arrow=make("span","s2-launcher-arrow","↗");arrow.setAttribute("aria-hidden","true");
      button.append(emblem,copy,arrow);
      button.addEventListener("click",()=>{dialog.close();navigate(key)});
      tiles.append(button);results.push([button,[group,label(key),appSearchNames[key],...ROUTES[key].slice(1)].join(" ").toLowerCase()]);
    }
    section.append(heading,tiles);grid.append(section);
  }
  const noResults=make("p","s2-empty-results hidden","No matching app. Try the main Search for records and messages.");
  dialog.append(header,finder,grid,noResults);document.body.append(dialog);
  const find=()=>{
    const query=finder.value.trim().toLowerCase();let visible=0;
    for(const [node,words] of results){
      const matched=!query||words.includes(query);
      node.classList.toggle("hidden",!matched);if(matched)visible++;
    }
    for(const section of grid.children){
      section.classList.toggle("hidden",!section.querySelector(".s2-launcher-item:not(.hidden)"));
    }
    noResults.classList.toggle("hidden",visible>0);
  };
  finder.addEventListener("input",find);
  function open(){
    if(app.classList.contains("hidden"))return;
    finder.value="";find();dialog.showModal();finder.focus();
  }
  opener.addEventListener("click",open);
  dialog.addEventListener("click",(event)=>{if(event.target===dialog)dialog.close()});
  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&dialog.open)dialog.close();
    if((event.ctrlKey||event.metaKey)&&event.shiftKey&&event.key.toLowerCase()==="a"){
      event.preventDefault();if(dialog.open)dialog.close();else open();
    }
  });
  return dialog;
}
function makeArtwork(variant,key,compact=false){
  const scene=make("div","s2-scene s2-scene-"+variant+(compact?" s2-scene-compact":""));
  scene.setAttribute("aria-hidden","true");
  scene.append(make("div","s2-scene-ambient"),make("div","s2-scene-ellipse s2-ellipse-1"),
    make("div","s2-scene-ellipse s2-ellipse-2"),make("div","s2-scene-halo"));
  const crystal=make("div","s2-crystal");
  const lens=make("div","s2-crystal-inner");
  lens.append(icon(key==="home"?"intelligence":key));
  crystal.append(lens);scene.append(crystal);
  const glass=make("div","s2-scene-glass");
  glass.append(make("span","s2-glass-line"),make("span","s2-glass-line second"),make("span","s2-glass-dot"));
  scene.append(glass);
  scene.append(make("span","s2-scene-caption","SARAH / "+label(key).toUpperCase()));
  return scene;
}
function homeHero(){
  const section=make("section","s2-home-hero");section.id="s2HomeHero";
  const copy=make("div","s2-hero-copy");
  copy.append(make("h2","s2-home-headline","How can Sarah help?"),
    make("p","s2-home-description","Ask about your plans, spending, or family updates."));
  const ctas=make("div","s2-hero-actions");
  const start=make("button","s2-button s2-button-gold","Ask Sarah");start.type="button";
  start.addEventListener("click",()=>navigate("ai"));
  const day=make("button","s2-button s2-button-outline","Today’s overview");day.type="button";
  day.addEventListener("click",()=>document.getElementById("homeToday")?.scrollIntoView({behavior:motion.matches?"instant":"smooth",block:"start"}));
  ctas.append(start,day);copy.append(ctas);
  section.append(copy);home.prepend(section);
}
function story(){
  const wrap=make("section","s2-story");wrap.id="s2Story";wrap.setAttribute("aria-label","Discover your SARAH AI experience");
  const intro=make("div","s2-story-intro");
  intro.append(make("p","s2-kicker","BEAUTIFULLY SIMPLE"),make("h3",null,"One world. Every possibility."),
    make("p",null,"From the little moments to the big plans, everything stays connected."));
  const layout=make("div","s2-story-layout");
  const visual=make("div","s2-story-visual");const sticky=make("div","s2-story-sticky");
  const device=make("div","s2-story-device");
  const deviceHeader=make("div","s2-device-header");
  deviceHeader.append(make("span","s2-device-mark","✦"),make("strong",null,"SARAH AI"),make("span","s2-device-dots","•••"));
  const deviceContent=make("div","s2-device-content");
  deviceContent.append(make("p","s2-device-eyebrow","YOUR EVERYDAY"),
    make("h4",null,"Together, in one place."),
    make("div","s2-device-feature"),
    make("div","s2-device-bars"));
  const list=deviceContent.querySelector(".s2-device-feature");
  const icons=["money","plan","chat","family"];
  for(const key of icons){
    const row=make("div","s2-device-tile");const emblem=make("span","s2-device-icon");
    emblem.append(icon(key));row.append(emblem,make("span",null,label(key)),make("span","s2-device-chevron","↗"));list.append(row);
  }
  device.append(deviceHeader,deviceContent);
  const orbit=make("div","s2-device-orbit");orbit.setAttribute("aria-hidden","true");sticky.append(orbit,device);
  visual.append(sticky);
  const chapters=make("div","s2-story-chapters");
  const items=[
    ["01 / YOUR EVERYDAY","Less switching. More living.","Move between the tools that matter, without losing your place.","apps","Explore all apps"],
    ["02 / YOUR PEOPLE","Closer, in every moment.","Your family conversations, plans and shared moments stay in the same world.","family","Explore Family"],
    ["03 / YOUR INTELLIGENCE","A little help goes a long way.","Ask SARAH, act on your plans and keep everything within reach.","ai","Meet SARAH AI"]
  ];
  for(const [eyebrow,heading,description,key,cta] of items){
    const article=make("article","s2-story-chapter");article.dataset.sarahScene=key;
    article.append(make("p","s2-eyebrow",eyebrow),make("h4",null,heading),make("p","s2-chapter-description",description));
    const open=make("button","s2-story-cta",cta+" ↗");open.type="button";open.addEventListener("click",()=>navigate(key));
    article.append(open);chapters.append(article);
  }
  layout.append(visual,chapters);wrap.append(intro,layout);
  // Real family/day data is more important than the optional product narrative.
  // Keep functional dashboard content immediately after the app launcher.
  const anchor=home.querySelector("#homeQuickTools")||home.querySelector(".home-columns")||home.querySelector(".product-actionbar")||home.querySelector(".product-launchpad");
  if(anchor)anchor.insertAdjacentElement("afterend",wrap);
  else home.append(wrap);
  const chapterNodes=[...chapters.children];let frame=0;
  function refresh(){
    frame=0;if(!wrap.isConnected||home.classList.contains("hidden"))return;
    const midpoint=innerHeight*.53;
    let best=chapterNodes[0],distance=Infinity;
    for(const node of chapterNodes){
      const rect=node.getBoundingClientRect();
      const d=Math.abs(rect.top+rect.height/2-midpoint);
      if(d<distance){distance=d;best=node}
    }
    const index=chapterNodes.indexOf(best);wrap.dataset.active=String(index);
    for(const node of chapterNodes)node.classList.toggle("s2-is-active",node===best);
    if(!motion.matches){
      const rect=wrap.getBoundingClientRect();
      const progress=Math.max(0,Math.min(1,(-rect.top+innerHeight*.5)/Math.max(1,rect.height)));
      wrap.style.setProperty("--s2-story-progress",String(progress));
      wrap.style.setProperty("--s2-story-rotate",Math.round(progress*100)+"deg");
      wrap.style.setProperty("--s2-device-tilt",(-8+progress*14).toFixed(2)+"deg");
    }
  }
  function schedule(){if(frame)return;frame=requestAnimationFrame(refresh)}
  addEventListener("scroll",schedule,{passive:true});addEventListener("resize",schedule,{passive:true});
  motion.addEventListener("change",schedule);
  new MutationObserver(schedule).observe(home,{attributes:true,attributeFilter:["class"]});
  refresh();
}
function pageHero(view){
  const key=view.dataset.view,meta=ROUTES[key];if(!meta||key==="home"||key==="chat")return;
  const hero=make("section","s2-category-hero");
  hero.dataset.sarahVariant=meta[3];hero.setAttribute("aria-label",label(key)+" introduction");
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
  const related=make("button","section-related",label(meta[4]));
  related.type="button";related.addEventListener("click",()=>navigate(meta[4]));
  const actions=make("div","section-actions");actions.append(jump,related);
  document.addEventListener("sarah:chat-reset",()=>{jump.open=false;options.replaceChildren();});
  jump.addEventListener("keydown",event=>{if(event.key==="Escape"){jump.open=false;summary.focus();}});
  jump.addEventListener("focusout",event=>{if(!jump.contains(event.relatedTarget))jump.open=false;});
  hero.append(emblem,copy,actions);view.prepend(hero);
}
function syncNav(){
  const active=pages.find(p=>!p.classList.contains("hidden"))?.dataset.view||"home";
  for(const item of document.querySelectorAll("[data-sarah-route]")){
    const current=item.dataset.sarahRoute===active;
    item.classList.toggle("s2-active",current);
    if(current)item.setAttribute("aria-current","page");else item.removeAttribute("aria-current");
  }
  if(document.body.dataset.sarahPage!==active){
    document.body.dataset.sarahPage=active;
    document.querySelector(".s2-brand-page-icon")?.replaceChildren(icon(active));
    // Keep installed PWA browser chrome aligned with each workspace.
    const chrome = document.querySelector('meta[name="theme-color"]');
    if (chrome) chrome.content = document.documentElement.dataset.theme === "light" ? "#f8f4ec" : (["money","records","insights","ai","settings"].includes(active) ? "#141822" : "#090a0d");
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
  const more=makeNav();makeLauncher(more);
  homeHero();story();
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
