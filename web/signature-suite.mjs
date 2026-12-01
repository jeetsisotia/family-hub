// SARAH AI Signature Suite — presentation-only navigation.
// Existing application state and routes remain owned by app.js.
// All visible figures are rendered by existing app panels, never invented samples.
const SECTION_DESIGNS = Object.freeze({
  today: ["Today", "Make today count.", "A connected overview of reminders, tasks, events and family activity.", "◷", [["Family Inbox","inbox"],["Calendar","plan"]]],
  inbox: ["Family Inbox", "Every important thing, together.", "Your actionable family updates, grounded in current visible records.", "▧", [["Today","today"],["Chat","chat"]]],
  apps: ["App Hub", "Everything, beautifully connected.", "Discover every tool in your personal and family workspace.", "▦", [["View tools", "tools"],["My records","records"]]],
  records: ["Records", "Your essentials. In one place.", "Find and manage the records that power everyday family life.", "▤", [["App Hub","apps"],["Documents","docs"]]],
  decisions: ["Family decisions", "Better decisions, together.", "Organize the important choices with your family.", "◇", [["Family","family"],["App Hub","apps"]]],
  learning: ["Learning", "Keep growing.", "Make room for learning, goals and progress.", "✧", [["App Hub","apps"],["Tasks","tasks"]]],
  tools: ["Utilities", "Small tools. Big difference.", "Thoughtfully useful helpers for the things you do every day.", "◈", [["App Hub","apps"],["Tasks","tasks"]]],
  studio: ["Photo studio", "Your photos. Your creativity.", "Edit and export images privately, without an upload or subscription.", "◌", [["Memories","memories"],["App Hub","apps"]]],
  outdoor: ["Outdoor activity", "The journey is yours.", "Record a personal GPS route only when you choose, and export it locally.", "✧", [["Travel","trips"],["App Hub","apps"]]],
  notes: ["Private notes", "Your thoughts. Beautifully kept.", "A quiet space for notes and ideas that matter.", "✎", [["Documents","docs"],["Search","search"]]],
  products: ["Wishlist", "Save what inspires you.", "Keep favorite products together in your private collection.", "♡", [["Money","money"],["App Hub","apps"]]],
  memories: ["Memories", "Keep the beautiful moments.", "Your family's moments, collected with care.", "◌", [["Family","family"],["Documents","docs"]]],
  money: ["Money", "Know your money. Grow with intention.", "Track spending, accounts, savings and goals with clarity.", "₹", [["Financial insights","insights"],["Plans","plan"]]],
  insights: ["Insights", "See the bigger picture.", "Understand trends, explore possibilities and make informed decisions.", "◫", [["Money","money"],["Savings goals","money"]]],
  chat: ["Family chat", "Close, wherever you are.", "A shared place for family conversations and moments.", "✉", [["Family","family"],["Memories","memories"]]],
  plan: ["Calendar & plans", "Make space for what matters.", "Keep reminders, events and milestones thoughtfully organized.", "▦", [["Tasks","tasks"],["Travel","trips"]]],
  tasks: ["Tasks & shopping", "Make every day feel lighter.", "Manage to-dos and shopping together, one step at a time.", "✓", [["Calendar","plan"],["Family","family"]]],
  trips: ["Travel", "Go somewhere wonderful.", "Collect trip plans and upcoming journeys in one beautiful space.", "✈", [["Calendar","plan"],["Documents","docs"]]],
  family: ["Family", "Your people. Your world.", "Stay connected to the people and plans that matter most.", "♡", [["Family chat","chat"],["Calendar","plan"]]],
  health: ["Health", "Well-being, thoughtfully.", "Track routines, health records and your fitness plans.", "✚", [["Fitness tools","health"],["Family","family"]]],
  docs: ["Documents", "Everything important, within reach.", "Keep track of documents, records and upcoming renewals.", "▤", [["Private notes","notes"],["Search","search"]]],
  ai: ["SARAH Assistant", "A little intelligence. A lot of help.", "Your personal assistant for your day, your plans and your questions.", "✦", [["Search","search"],["App Hub","apps"]]],
  search: ["Search", "Find what matters.", "Search across your accessible money, records, events and conversations.", "⌕", [["App Hub","apps"],["Home","home"]]],
  settings: ["Settings", "Make it yours.", "Personalize your experience and manage your account preferences.", "⚙", [["Home","home"],["App Hub","apps"]]]
});
const root = document.getElementById("app");
const upperHeader = document.querySelector("header.top");
const mainNav = document.getElementById("sideNav");
const desktop = document.querySelector(".top-right");
const toolbarSearch = document.querySelector(".header-search");
const pageViews = document.querySelectorAll(".view[data-view]");
function goToSection(section) {
  if (!Object.hasOwn(SECTION_DESIGNS, section) && section !== "home") return;
  const button = [...document.querySelectorAll("#sideNav .nav[data-tab], #bottom .nav[data-tab]")].find((b) => b.dataset.tab === section);
  if (button) { button.click(); return; }
  // App pages that aren't in the desktop sidebar are accessible via the existing hash listener.
  location.hash = "#" + section;
}
for (const section of pageViews) {
  const key = section.dataset.view;
  const spec = SECTION_DESIGNS[key];
  if (!spec || section.querySelector(".suite-masthead")) continue;
  const mast = document.createElement("div");
  mast.className = "suite-masthead";
  mast.setAttribute("aria-label", spec[0] + " section");
  const copy = document.createElement("div");
  const kicker = document.createElement("p"); kicker.className = "suite-kicker"; kicker.textContent = spec[0];
  const headline = document.createElement("h3"); headline.textContent = spec[1];
  const intro = document.createElement("p"); intro.className = "suite-description"; intro.textContent = spec[2];
  const shortcuts = document.createElement("div"); shortcuts.className = "suite-shortcuts";
  for (const [label,target] of spec[4]) {
    const button = document.createElement("button");
    button.type = "button"; button.textContent = label + " ↗";
    button.addEventListener("click", () => goToSection(target));
    shortcuts.append(button);
  }
  copy.append(kicker,headline,intro,shortcuts);
  const illustration = document.createElement("div");
  illustration.className = "suite-illustration";
  illustration.setAttribute("aria-hidden","true");
  const symbol = document.createElement("span"); symbol.textContent = spec[3];
  illustration.append(symbol);
  mast.append(copy,illustration);
  section.prepend(mast);
}
// Native command palette. Offers navigation to existing authorized app areas only.
// No private records are indexed outside the original account-aware search.
const dialog = document.createElement("dialog");
dialog.className = "suite-command-dialog";
dialog.setAttribute("aria-label","Navigate SARAH AI");
const commandHeader = document.createElement("div"); commandHeader.className = "suite-command-top";
const commandInput = document.createElement("input");
commandInput.id = "suiteCommandInput"; commandInput.type = "search";
commandInput.placeholder = "Where would you like to go?";
commandInput.setAttribute("aria-label","Search SARAH AI sections");
const commandClose = document.createElement("button");
commandClose.type = "button"; commandClose.textContent = "Esc";
commandClose.className = "suite-command-close";
commandClose.setAttribute("aria-label","Close command palette");
commandHeader.append(commandInput,commandClose);
const resultList = document.createElement("ul"); resultList.id = "suiteCommandResults";
const foot = document.createElement("div"); foot.className = "suite-command-foot";
foot.textContent = "Search sections · Press Enter to open · Esc to close";
dialog.append(commandHeader,resultList,foot);
document.body.append(dialog);
const commandButton = document.createElement("button");
commandButton.type = "button"; commandButton.className = "suite-command-button";
commandButton.setAttribute("aria-label","Search and navigate sections (Ctrl+K)");
const symbol = document.createElement("span"); symbol.setAttribute("aria-hidden","true"); symbol.textContent = "⌕";
const word = document.createElement("span"); word.className = "suite-command-label"; word.textContent = "Search your hub";
const keyHint = document.createElement("kbd"); keyHint.className = "suite-key"; keyHint.textContent = "Ctrl K";
commandButton.append(symbol,word,keyHint);
desktop.insertBefore(commandButton, toolbarSearch);
const commandItems = [["home","Home","⌂"], ...Object.entries(SECTION_DESIGNS).map(([route,s]) => [route,s[0],s[3]])];
let matchItems = [];
function renderCommands() {
  const text = commandInput.value.trim().toLowerCase();
  matchItems = commandItems.filter(([route,title]) => (title + " " + route).toLowerCase().includes(text)).slice(0,15);
  resultList.replaceChildren();
  if (!matchItems.length) {
    const li = document.createElement("li"); li.className = "suite-empty";
    li.textContent = "No matching section. Try the main Search page for your own records.";
    resultList.append(li); return;
  }
  for (const [route,title,sym] of matchItems) {
    const li = document.createElement("li");
    const button = document.createElement("button"); button.type = "button"; button.className = "suite-result";
    const glyph = document.createElement("span"); glyph.className = "suite-result-symbol"; glyph.textContent = sym;
    const label = document.createElement("span"); label.textContent = title;
    button.append(glyph,label);
    button.addEventListener("click", () => { dialog.close(); goToSection(route); });
    li.append(button); resultList.append(li);
  }
}
function openCommands() {
  if (!root || root.classList.contains("hidden") || dialog.open) return;
  commandInput.value = "";
  renderCommands();
  dialog.showModal();
  commandInput.focus();
}
commandButton.addEventListener("click",openCommands);
commandClose.addEventListener("click",()=>dialog.close());
commandInput.addEventListener("input",renderCommands);
commandInput.addEventListener("keydown",(event)=>{
  if (event.key === "Enter" && matchItems.length) {
    event.preventDefault();
    dialog.close();
    goToSection(matchItems[0][0]);
  }
});
document.addEventListener("keydown",(event)=>{
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (dialog.open) dialog.close(); else openCommands();
  }
});
dialog.addEventListener("click",(event)=>{ if (event.target === dialog) dialog.close(); });
// Header and navigation preserve existing sticky/independent scrolling behavior.
if (upperHeader) upperHeader.setAttribute("data-suite","signature");
if (mainNav) mainNav.setAttribute("data-suite","independent-scroll");
