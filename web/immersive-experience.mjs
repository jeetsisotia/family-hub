// SARAH AI immersive category experience: visual presentation only.
// Existing routes, record editors, Firebase permissions and synchronization remain owned by app.js.
const VIEWS = {
  home:["Your world, connected.","A beautiful way to move through everything that matters.","photo-1497366754035-f200968a6e72",["apps","today","ai"]],
  apps:["Everything at your fingertips.","Find an existing tool, open it, and pick up where you left off.","photo-1519389950473-47ba0277781c",["money","health","family"]],
  today:["Make today yours.","See what matters and act on the plans already in your workspace.","photo-1500534623283-312aade485b7",["plan","tasks","inbox"]],
  inbox:["Stay close to what matters.","Family updates, decisions and messages together.","photo-1529156069898-49953e39b3ac",["chat","family","today"]],
  money:["A clearer view of money.","Your existing accounts, transactions and goals.","photo-1486406146926-c627a92ad1ab",["insights","plan","records"]],
  insights:["Look further ahead.","Explore the trends and tools already available to you.","photo-1516321318423-f06f85e504b3",["money","records","plan"]],
  chat:["Closer, wherever life goes.","The conversations that keep your people together.","photo-1529156069898-49953e39b3ac",["family","memories","inbox"]],
  family:["Your people. Your world.","Keep the moments and plans you share within reach.","photo-1511895426328-dc8714191300",["chat","plan","memories"]],
  health:["Make space for well-being.","Explore workouts, personal health tools and records.","photo-1506126613408-eca07ce68773",["records","today","plan"]],
  plan:["Live more intentionally.","Your calendar, events and reminders in one place.","photo-1470252649378-9c29740c9fa8",["today","tasks","trips"]],
  tasks:["Good things get done.","Work through your actual tasks and shared lists.","photo-1497366811353-6870744d04b2",["today","plan","family"]],
  trips:["The world is waiting.","Keep the travel plans that matter in one place.","photo-1533105079780-92b9be482077",["plan","docs","family"]],
  docs:["Everything important, protected.","Keep your existing documents and renewals in view.","photo-1456324504439-367cee3b3c32",["records","notes","search"]],
  records:["Your essentials, organized.","Navigate your existing private and family records.","photo-1497366754035-f200968a6e72",["docs","apps","search"]],
  ai:["Imagine what comes next.","Ask SARAH and continue your actual conversations.","photo-1451187580459-43490279c0fa",["today","search","apps"]],
  decisions:["Choose together.","Bring thoughtful family decisions into focus.","photo-1521737711867-e3b97375f902",["family","inbox","tasks"]],
  learning:["Stay curious.","Make room for new knowledge and growth.","photo-1497633762265-9d179a990aa6",["notes","tasks","apps"]],
  notes:["A space for your thoughts.","Your private notes, without distractions.","photo-1456324504439-367cee3b3c32",["docs","search","today"]],
  products:["Save what inspires you.","Your existing wishlist is ready when you are.","photo-1441986300917-64674bd600d8",["money","apps","notes"]],
  memories:["Hold onto the beautiful moments.","Revisit the family memories you choose to keep.","photo-1511895426328-dc8714191300",["family","chat","docs"]],
  studio:["Create with your own photos.","Edit and export a picture locally, without an upload.","photo-1511895426328-dc8714191300",["memories","apps","docs"]],
  outdoor:["Your route, your choice.","Record a temporary GPS route only when you start recording.","photo-1533105079780-92b9be482077",["trips","health","apps"]],
  tools:["Small tools. Big possibilities.","Helpful utilities, thoughtfully arranged.","photo-1519389950473-47ba0277781c",["apps","today","search"]],
  search:["Find your next step.","Search the data and pages you can access.","photo-1497366754035-f200968a6e72",["apps","records","notes"]],
  settings:["Made for you.","Your appearance, privacy and account controls.","photo-1486406146926-c627a92ad1ab",["home","apps","today"]]
};
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const app = document.getElementById("app");
const activeViews = [...document.querySelectorAll(".view[data-view]")];
const make = (tag,cls,txt) => {
  const el = document.createElement(tag);
  if (cls) el.className=cls;
  if (txt !== undefined) el.textContent=txt;
  return el;
};
const routeName = key => document.querySelector('.view[data-view="'+key+'"] .suite-kicker')?.textContent?.trim()
  || ({ai:"SARAH AI",plan:"Calendar",apps:"App Hub"}[key]) || key.replace(/^\w/,c=>c.toUpperCase());
function route(key) {
  const button = [...document.querySelectorAll("#sideNav .nav[data-tab],#bottom .nav[data-tab]")]
    .find(el=>el.dataset.tab===key);
  if (button) button.click();
  else location.hash="#"+key;
}
for (const view of activeViews) {
  const key = view.dataset.view, spec = VIEWS[key];
  if (!spec || view.querySelector(".sarah-cinema")) continue;
  const panel = make("section","sarah-cinema");
  panel.setAttribute("aria-label",routeName(key)+" visual introduction");
  panel.dataset.cinema=key;
  const backdrop = make("div","sarah-cinema-photo");
  backdrop.setAttribute("aria-hidden","true");
  const beam=make("div","sarah-cinema-beam");
  beam.setAttribute("aria-hidden","true");
  const heading=make("div","sarah-cinema-copy");
  heading.append(make("p","sarah-cinema-eyebrow","SARAH AI  /  "+routeName(key).toUpperCase()),
    make("h3",null,spec[0]),make("p","sarah-cinema-description",spec[1]));
  const links=make("div","sarah-cinema-links");
  for (const target of spec[3]) {
    if (!VIEWS[target]) continue;
    const btn=make("button","sarah-cinema-link",routeName(target)+" ↗");
    btn.type="button";
    btn.addEventListener("click",()=>route(target));
    links.append(btn);
  }
  heading.append(links);
  const art=make("div","sarah-cinema-art");
  art.setAttribute("aria-hidden","true");
  const orbit=make("div","sarah-cinema-orbit");
  orbit.append(make("span","sarah-orbit-core","✦"),make("span","sarah-orbit-ring"),make("span","sarah-orbit-ring ring-two"));
  art.append(orbit);
  panel.append(backdrop,beam,heading,art);
  // Keep core actions immediately available: compact banner on functional pages.
  if(key==="home") {
    const hero = view.querySelector(".sarah-hero");
    if(hero) hero.insertAdjacentElement("afterend",panel);
    else view.prepend(panel);
  } else {
    const mast=view.querySelector(".suite-masthead");
    if(mast) mast.insertAdjacentElement("afterend",panel);
    else view.prepend(panel);
  }
}
function currentView() {
  return activeViews.find(v=>!v.classList.contains("hidden") && v.getClientRects().length);
}
let lastView=null, frame=0;
function applyActiveView() {
  const view=currentView();
  if (!view) return;
  if(view !== lastView){
    lastView=view;
    const pane=view.querySelector(".sarah-cinema");
    const spec=VIEWS[view.dataset.view];
    if(pane && spec) {
      const photo=pane.querySelector(".sarah-cinema-photo");
      // Only the visited section downloads an image. No account data is sent.
      const imageUrl="https://images.unsplash.com/"+spec[2]+"?auto=format&fit=crop&w=1800&q=78";
      photo.style.backgroundImage='linear-gradient(90deg,rgba(7,8,13,.94),rgba(7,8,13,.25)),url("'+imageUrl+'")';
      view.style.setProperty("--sarah-page-photo",'url("'+imageUrl+'")');
      view.classList.remove("sarah-entering");
      void view.offsetWidth;
      view.classList.add("sarah-entering");
    }
    document.documentElement.dataset.sarahCategory=view.dataset.view;
  }
  if(!reduceMotion.matches) updateParallax();
}
function updateParallax(){
  const view=currentView();
  if(!view)return;
  const pane=view.querySelector(".sarah-cinema");
  if(!pane)return;
  const r=pane.getBoundingClientRect();
  const progress=Math.max(-1,Math.min(1,(innerHeight*.55-r.top)/Math.max(1,innerHeight)));
  pane.style.setProperty("--cinema-scroll",progress.toFixed(3));
}
function onScroll(){
  if(frame)return;
  frame=requestAnimationFrame(()=>{frame=0;updateParallax()});
}
if(app){
  new MutationObserver(applyActiveView).observe(app,{subtree:true,attributes:true,attributeFilter:["class"]});
}
window.addEventListener("hashchange",()=>requestAnimationFrame(applyActiveView));
window.addEventListener("scroll",onScroll,{passive:true});
window.addEventListener("resize",onScroll,{passive:true});
applyActiveView();
// Animate real content when it enters the viewport. Never suppress content while offscreen.
if("IntersectionObserver" in window && !reduceMotion.matches) {
  const watcher=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      entry.target.classList.add("sarah-revealed");
      watcher.unobserve(entry.target);
    }
  },{threshold:.06,rootMargin:"0px 0px 35px 0px"});
  for(const view of activeViews){
    for(const item of view.querySelectorAll(".sarah-cinema,.suite-masthead,.product-launchpad,.product-actionbar,.home-columns")){
      item.classList.add("sarah-reveal");
      watcher.observe(item);
    }
  }
}
// Replace the phone mock-up with an interactive constellation of real destinations.
// It is intentionally navigational artwork, not a fictitious user dashboard.
const home=document.querySelector('.view[data-view="home"]');
const columns=home?.querySelector(".home-columns");
if(home && columns && !home.querySelector("#sarahUniverse")){
  const stage=make("section","sarah-universe");
  stage.id="sarahUniverse";
  stage.setAttribute("aria-label","Explore your connected SARAH AI world");
  const intro=make("div","sarah-universe-intro");
  intro.append(make("p","sarah-cinema-eyebrow","THE SARAH UNIVERSE"),
    make("h3",null,"Everything in your orbit."),
    make("p",null,"A seamless journey between the parts of life that matter. Scroll to see each connection, or open a destination."));
  const space=make("div","sarah-universe-space");
  const globe=make("div","sarah-universe-globe");
  globe.setAttribute("aria-hidden","true");
  globe.append(make("div","sarah-universe-halo"),make("div","sarah-universe-emblem","S"));
  space.append(globe);
  const chapters=make("div","sarah-universe-chapters");
  const scenes=[
    ["01 / DISCOVER","Your apps. One home.","apps","Explore the App Hub"],
    ["02 / GROW","Money, made clearer.","money","Open Money"],
    ["03 / CONNECT","The people in your world.","family","Open Family"],
    ["04 / CREATE","An assistant for everything.","ai","Meet SARAH AI"]
  ];
  for(const [num,title,target,cta] of scenes){
    const block=make("article","sarah-universe-chapter");
    block.dataset.destination=target;
    block.append(make("small",null,num),make("h4",null,title));
    const button=make("button","sarah-cinema-link",cta+" ↗");
    button.type="button";
    button.addEventListener("click",()=>route(target));
    block.append(button);
    chapters.append(block);
  }
  stage.append(intro,space,chapters);
  columns.insertAdjacentElement("beforebegin",stage);
  const chapterNodes=[...chapters.querySelectorAll(".sarah-universe-chapter")];
  let sceneFrame=0;
  function refreshScene(){
    sceneFrame=0;
    if(!stage.isConnected||stage.closest(".view")?.classList.contains("hidden"))return;
    const middle=(window.visualViewport?.height||innerHeight)*.5;
    let closest=chapterNodes[0],distance=Infinity;
    for(const candidate of chapterNodes){
      const rect=candidate.getBoundingClientRect();
      const offset=Math.abs(rect.top+rect.height*.5-middle);
      if(offset<distance){distance=offset;closest=candidate}
    }
    stage.dataset.scene=closest.dataset.destination;
  }
  function scheduleScene(){
    if(sceneFrame)return;
    sceneFrame=requestAnimationFrame(refreshScene);
  }
  stage.dataset.scene="apps";
  window.addEventListener("scroll",scheduleScene,{passive:true});
  window.addEventListener("resize",scheduleScene,{passive:true});
  window.addEventListener("hashchange",scheduleScene);
  scheduleScene();
}
