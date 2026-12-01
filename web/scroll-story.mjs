// SARAH AI: accessible scroll-linked app-story showcase.
// All device screens are decorative examples, never a copy of account records.
// The real application routes, account scopes, family data and sync remain untouched.
const storyHome = document.querySelector('.view[data-view="home"]');
const storyAnchor = storyHome?.querySelector(".home-columns");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
function storyEl(tag, cssClass, text) {
  const node = document.createElement(tag);
  if (cssClass) node.className = cssClass;
  if (text !== undefined) node.textContent = text;
  return node;
}
function storyGlyph(route) {
  const icon = document.querySelector('#sideNav .nav[data-tab="' + route + '"] svg.sarah-glyph');
  if (icon) return icon.cloneNode(true);
  const symbol = storyEl("span",null,"✦");
  symbol.setAttribute("aria-hidden","true");
  return symbol;
}
function storyOpen(route) {
  const nav = [...document.querySelectorAll("#sideNav .nav[data-tab], #bottom .nav[data-tab]")]
    .find(button => button.dataset.tab === route);
  if (nav) nav.click();
  else location.hash = "#" + route;
}
const stages = [
  {
    overline: "01 · APP LAUNCHER",
    title: "Open anything in a tap.",
    body: "Not another list of reports. Money, tasks, plans and family are real, connected workspaces with one clear place to begin.",
    link: "Explore the App Hub",
    route: "apps",
    deviceTitle: "Your apps",
    phone: "apps"
  },
  {
    overline: "02 · MONEY",
    title: "Clarity for everyday finances.",
    body: "Reach your accounts, transactions and savings goals directly. Your existing Money workspace stays one tap away.",
    link: "Open Money",
    route: "money",
    deviceTitle: "Money",
    phone: "money"
  },
  {
    overline: "03 · FAMILY",
    title: "Keep what matters close.",
    body: "Switch between Personal and Family spaces, share plans, and jump into family conversations without losing your place.",
    link: "Open Family",
    route: "family",
    deviceTitle: "Together",
    phone: "family"
  }
];
if (storyHome && storyAnchor && !storyHome.querySelector("#sarahScrollStory")) {
  const section = storyEl("section","scroll-story");
  section.id = "sarahScrollStory";
  section.dataset.scene = "0";
  section.setAttribute("aria-label","Explore the mobile SARAH AI experience");

  const top = storyEl("div","story-top");
  const words = storyEl("div","story-top-copy");
  words.append(
    storyEl("small",null,"SARAH AI · ON EVERY SCREEN"),
    storyEl("h3",null,"An app that comes to life as you scroll."),
    storyEl("p",null,"Follow the phone to discover your workspace. The visual changes with each chapter; your actual data stays in your secure app.")
  );
  const skip = storyEl("button","story-skip","Skip preview ↓");
  skip.type = "button";
  skip.addEventListener("click", () => {
    document.getElementById("home-money")?.scrollIntoView({
      behavior: reduceMotion.matches ? "auto" : "smooth",
      block: "start"
    });
  });
  top.append(words,skip);

  const grid = storyEl("div","story-grid");
  const narrative = storyEl("div","story-narrative");
  const chapters = [];
  stages.forEach((item,index)=>{
    const chapter = storyEl("article","story-chapter");
    chapter.dataset.storyStage = String(index);
    chapter.dataset.current = String(index === 0);
    chapter.append(
      storyEl("span","story-count",item.overline),
      storyEl("h4",null,item.title),
      storyEl("p",null,item.body)
    );
    const button = storyEl("button","story-route",item.link+" ↗");
    button.type = "button";
    button.addEventListener("click",()=>storyOpen(item.route));
    chapter.append(button);
    narrative.append(chapter);
    chapters.push(chapter);
  });
  const stage = storyEl("div","story-stage");
  stage.setAttribute("aria-hidden","true");
  const phone = storyEl("div","story-phone");
  const display = storyEl("div","story-phone-display");
  const island = storyEl("div","story-phone-island");
  const status = storyEl("div","story-phone-status");
  status.append(storyEl("span",null,"9:41"),storyEl("span",null,"●●●  ▰"));
  display.append(island,status);
  const screens = [];
  stages.forEach((item,index)=>{
    const screen = storyEl("div","story-screen");
    screen.dataset.scene=String(index);
    screen.append(storyEl("p","phone-overline","SARAH AI  ·  PREVIEW"),storyEl("h5",null,item.deviceTitle));
    if (item.phone === "apps") {
      const apps = storyEl("div","story-app-grid");
      for (const [route,label] of [["money","Money"],["chat","Chat"],["tasks","Tasks"],["plan","Plans"],["family","Family"],["ai","SARAH"]]) {
        const tile=storyEl("div","story-app");
        tile.dataset.app=route;
        const icon=storyEl("span","story-app-icon");
        icon.append(storyGlyph(route));
        tile.append(icon,storyEl("span",null,label));
        apps.append(tile);
      }
      screen.append(apps);
    } else if (item.phone === "money") {
      for (const [route,label] of [["money","Accounts"],["insights","Insights"],["tasks","Goals"]]) {
        const pill=storyEl("div","story-phone-pill");
        pill.append(storyGlyph(route),storyEl("span",null,label),storyEl("strong",null,"↗"));
        screen.append(pill);
      }
      const mini = storyEl("div","story-phone-home");
      for(const [route,label] of [["money","Spending"],["plan","Upcoming"]]){
        const card=storyEl("div","story-phone-mini");
        card.append(storyGlyph(route),storyEl("strong",null,label),storyEl("small",null,"Open details"));
        mini.append(card);
      }
      screen.append(mini);
    } else {
      const mini = storyEl("div","story-phone-home");
      for(const [route,label] of [["family","Family space"],["plan","Shared plans"],["chat","Messages"],["health","Well-being"]]){
        const card=storyEl("div","story-phone-mini");
        card.append(storyGlyph(route),storyEl("strong",null,label));
        mini.append(card);
      }
      screen.append(mini);
      const bubble=storyEl("div","story-phone-bubble");
      bubble.append(document.createTextNode("Your personal and family spaces, "));
      bubble.append(storyEl("em",null,"beautifully together."));
      screen.append(bubble);
    }
    screen.append(storyEl("div","story-phone-footer","CONCEPT PREVIEW"));
    screens.push(screen);
    display.append(screen);
  });
  phone.append(display);
  stage.append(phone);
  grid.append(narrative,stage);
  section.append(top,grid,storyEl("small","story-legend","Illustrative iPhone-style design preview · No sample account data"));
  storyAnchor.insertAdjacentElement("beforebegin",section);

  let currentStage = 0;
  let rafPending = false;
  function updateScrollStory() {
    rafPending = false;
    // A gentle background drift applies to the real page, not a fixed wallpaper.
    const shift = reduceMotion.matches ? 0 : Math.max(-170, -Math.round(window.scrollY * .1));
    document.documentElement.style.setProperty("--sarah-bg-shift",shift+"px");
    if (!section.isConnected) return;
    const r = section.getBoundingClientRect();
    if (r.bottom < -200 || r.top > window.innerHeight + 200) return;
    const height = window.visualViewport?.height || window.innerHeight;
    let nearest = 0;
    let best = Number.POSITIVE_INFINITY;
    chapters.forEach((chapter,index)=>{
      const rect = chapter.getBoundingClientRect();
      const distance = Math.abs(rect.top + rect.height * .5 - height * .5);
      if (distance < best) { best = distance; nearest = index; }
    });
    if (nearest !== currentStage) {
      currentStage = nearest;
      section.dataset.scene=String(currentStage);
      chapters.forEach((chapter,index)=>{chapter.dataset.current=String(index===currentStage);});
    }
    if (!reduceMotion.matches) {
      const progress = Math.max(0,Math.min(1,
        (height *.68-r.top) / Math.max(1,r.height-height*.20)));
      section.style.setProperty("--story-shift",Math.round(-progress*95)+"px");
      section.style.setProperty("--story-glow-y",Math.round(progress*160)+"px");
      section.style.setProperty("--story-glow-x",Math.round(-progress*32)+"px");
      section.style.setProperty("--story-phone-y",Math.round(progress*14-7)+"px");
      section.style.setProperty("--story-rotate",(progress*16-8).toFixed(2)+"deg");
      section.style.setProperty("--story-lean",(progress*2.5-1.25).toFixed(2)+"deg");
      section.style.setProperty("--story-screen-shift",Math.round(-progress*25)+"px");
    }
  }
  function requestUpdate() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(updateScrollStory);
  }
  window.addEventListener("scroll",requestUpdate,{passive:true});
  window.addEventListener("resize",requestUpdate,{passive:true});
  window.visualViewport?.addEventListener("resize",requestUpdate,{passive:true});
  if (typeof reduceMotion.addEventListener === "function") {
    reduceMotion.addEventListener("change",requestUpdate);
  }
  requestUpdate();
}
