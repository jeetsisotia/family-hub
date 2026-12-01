// SARAH AI Product Experience
// Lightweight, accessible, functional launcher for existing routes and editors.
// No new storage, sync listeners, auth changes or fabricated dashboard metrics.
const home = document.querySelector('.view[data-view="home"]');
const hero = home?.querySelector(".sarah-hero");
const side = document.getElementById("sideNav");
function openRoute(route, focusId) {
  const nav = [...document.querySelectorAll("#sideNav .nav[data-tab], #bottom .nav[data-tab]")]
    .find(btn => btn.dataset.tab === route);
  if (nav) nav.click();
  else location.hash = "#" + route;
  if (focusId) {
    requestAnimationFrame(() => {
      const input = document.getElementById(focusId);
      if (input && input.getClientRects().length) {
        input.focus({ preventScroll: false });
      }
    });
  }
}
function makeIcon(route) {
  const svg = side?.querySelector('.nav[data-tab="' + route + '"] svg.sarah-glyph');
  if (svg) return svg.cloneNode(true);
  const span = document.createElement("span");
  span.textContent = "✦";
  span.setAttribute("aria-hidden","true");
  return span;
}
function el(tag,className,text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
if (home && hero && !home.querySelector(".product-launchpad")) {
  const line = hero.querySelector(".hero-eyebrow");
  if (line) line.textContent = "SARAH AI · YOUR PERSONAL WORKSPACE";
  const title = hero.querySelector("h3");
  if (title) title.innerHTML = "Life, in <em>one place.</em>";
  const description = hero.querySelector(".hero-description");
  if (description) description.textContent = "Open an app, take action, and stay connected to what matters.";
  const explore = hero.querySelector("#homeAppHub");
  if (explore) explore.textContent = "Open App Hub ↗";

  const launcher = el("section","product-launchpad");
  launcher.setAttribute("aria-label","Open SARAH AI apps");
  const header = el("div","product-launchpad-head");
  const heading = el("div");
  heading.append(el("h3",null,"Your apps"),el("p",null,"Everything you use, one tap away."));
  const viewAll = el("button","product-more","All apps ↗");
  viewAll.type = "button";
  viewAll.addEventListener("click",()=>openRoute("apps"));
  header.append(heading,viewAll);
  const grid = el("div","product-launchpad-list");
  const apps = [
    ["money","Money","Expenses & savings"],
    ["chat","Chat","Stay in touch"],
    ["tasks","Tasks","Get things done"],
    ["plan","Calendar","Events & reminders"],
    ["family","Family","Your people"],
    ["health","Health","Well-being"],
    ["insights","Insights","See your trends"],
    ["ai","SARAH AI","Your assistant"]
  ];
  for (const [route,name,description] of apps) {
    const button = el("button","product-app");
    button.type = "button";
    button.setAttribute("aria-label","Open "+name);
    button.dataset.app = route;
    const tile = el("span","product-icon");
    tile.append(makeIcon(route));
    button.append(tile,el("span","product-app-label",name),el("span","product-app-sub",description));
    button.addEventListener("click",()=>openRoute(route));
    grid.append(button);
  }
  launcher.append(header,grid);
  hero.insertAdjacentElement("afterend",launcher);

  const actions = el("section","product-actionbar");
  actions.setAttribute("aria-label","Quick actions");
  actions.append(el("span","product-actionbar-title","QUICK ACTIONS"));
  const shortcuts = [
    ["money","Add expense","btnAddTx",true],
    ["tasks","New task","taskTitle",false],
    ["plan","Set reminder","remTitle",false],
    ["chat","Family chat","chatText",false],
    ["ai","Ask SARAH","aiText",false]
  ];
  for (const [route,label,target,important] of shortcuts) {
    const button = el("button","product-action"+(important?" primary":""));
    button.type = "button";
    button.dataset.app = route;
    button.append(makeIcon(route),document.createTextNode(label));
    button.addEventListener("click",()=>{
      openRoute(route);
      if (target === "btnAddTx") requestAnimationFrame(()=>document.getElementById(target)?.click());
      else requestAnimationFrame(()=>document.getElementById(target)?.focus({preventScroll:false}));
    });
    actions.append(button);
  }
  launcher.insertAdjacentElement("afterend",actions);
}
// Preserve original home sidebar routing and all service listeners.
// Every launcher control opens a real existing page or editor; no inert tiles.
