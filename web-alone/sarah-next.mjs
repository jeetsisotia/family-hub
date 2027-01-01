// SARAH AI signature icon system and mobile chat viewport adaptation.
// Presentation only: no changes to record ownership, permissions or Firebase data.
const ICONS = Object.freeze({
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  today:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18m-13 6 2 2 5-5"/>',
  apps:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  money:'<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M3 10h18m-14-4V4a1 1 0 0 1 1-1h11"/><path d="M16 15h3"/>',
  insights:'<path d="M4 20V12m6 8V9m6 11V5m4 15V3"/>',
  chat:'<path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5 8 8 0 0 1-4-.9L3 21l1.7-4.6A8.5 8.5 0 1 1 20 11.5z"/>',
  plan:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-12 5h6"/>',
  tasks:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  trips:'<path d="m21 3-8 18-3.7-7.3L2 10z"/><path d="m10 14 11-11"/>',
  family:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 5a4 4 0 0 1 3 4v1"/>',
  health:'<path d="M20 5.8a5.5 5.5 0 0 0-8 0 5.5 5.5 0 0 0-8 0c-3 3.5 1 8 8 14.2 7-6.2 11-10.7 8-14.2z"/><path d="M3.6 12h4l2-3 3.4 6 2.2-3H21"/>',
  notes:'<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4"/>',
  docs:'<path d="M7 2h8l5 5v15H7zM15 2v6h5M10 13h7M10 17h7"/>',
  ai:'<path d="m12 2 2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
  settings:'<circle cx="12" cy="12" r="3.5"/><path d="M10 2h4l.7 2.5 2 1 2.4-1.1 2.8 3-.9 2.5 1 2.1-.7 2.4-2.3.7-.9 2.1 1 2.4-2.9 2.7-2.5-.9-2 1-1 2.5h-4l-.7-2.5-2.1-1-2.5.9-2.8-2.7 1-2.4-1-2.1L2 14l-.7-2.4 2.4-.7.9-2.1-1-2.5 2.9-2.9 2.5 1.1 2-1z"/>',
  more:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  phone:'<path d="M6 3h4l1 5-2.5 1.8a15 15 0 0 0 5.7 5.7L16 13l5 1v4a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z"/>',
  video:'<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-4v12l-6-4"/>',
  attach:'<path d="m20 11-8.6 8.6a5 5 0 0 1-7-7L14 3a3.5 3.5 0 0 1 5 5l-9.5 9.5a2 2 0 0 1-3-3L15 6"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8"/>',
  smile:'<circle cx="12" cy="12" r="9"/><path d="M8 14c2 3 6 3 8 0M8 9h.01M16 9h.01"/>',
  inbox:'<path d="M3 4h18v13H3zM3 13h5l2 3h4l2-3h5M6 21h12"/>',
  back:'<path d="m15 18-6-6 6-6"/>'
});
function glyph(key) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  svg.classList.add("sarah-glyph");
  // All SVG fragments are static, hardcoded icon artwork.
  svg.innerHTML = ICONS[key] || ICONS.apps;
  return svg;
}
document.querySelectorAll("#sideNav .nav[data-tab], #bottom .nav[data-tab]").forEach(button => {
  const first = button.querySelector("span");
  if (first) first.replaceChildren(glyph(button.dataset.tab));
});
document.querySelectorAll(".suite-masthead .suite-illustration > span").forEach(span => {
  const section = span.closest(".view[data-view]")?.dataset.view;
  if (section && ICONS[section]) span.replaceChildren(glyph(section));
});
const labels = [
  ["btnCallVoice","phone","Voice call"],
  ["btnCallVideo","video","Video call"],
  ["btnGroupCall","family","Group call"],
  ["btnAttach","attach","Attach photo or file"],
  ["btnMic","mic","Record voice message"],
  ["btnStickers","smile","Open stickers"]
];
for (const [id,icon,label] of labels) {
  const button = document.getElementById(id);
  if (!button) continue;
  button.setAttribute("aria-label",label);
  button.replaceChildren(glyph(icon));
  if (id.startsWith("btnCall")) {
    const caption=document.createElement("span");
    caption.className="sarah-call-label";
    caption.textContent = label;
    button.append(caption);
  }
}
const chatView = document.querySelector('.view[data-view="chat"]');
const app = document.getElementById("app");
// An on-screen keyboard removes at least this many CSS px. Smaller changes are browser toolbars.
const KEYBOARD_MIN_PX = 120;
// Below this visible height the full thread header leaves too little room for messages and composer.
const COMPACT_BELOW_PX = 560;
// Layout height with no text field focused, at the current width. Browsers that resize the layout
// viewport for the keyboard are compared against it. Reset when the width changes (rotation, split screen).
const chatBaseline = { width: 0, height: 0 };
function editableFocused() {
  const el = document.activeElement;
  return Boolean(el && (el.isContentEditable || el.tagName === "TEXTAREA" ||
    (el.tagName === "INPUT" && !/^(button|checkbox|radio|range|color|file|submit|reset|image)$/i.test(el.type || ""))));
}
function updateMobileChatViewport() {
  const isChat = window.innerWidth <= 760 && app && !app.classList.contains("hidden") &&
    chatView && !chatView.classList.contains("hidden");
  document.body.classList.toggle("sarah-chat-view", Boolean(isChat));
  if (!isChat) {
    document.body.classList.remove("sarah-chat-compact", "sarah-chat-keyboard");
    document.documentElement.style.removeProperty("--sarah-chat-top");
    document.documentElement.style.removeProperty("--sarah-chat-height");
    return;
  }
  const viewport = window.visualViewport;
  const height = viewport ? viewport.height : window.innerHeight;
  const top = viewport ? viewport.offsetTop : 0;
  const typing = editableFocused();
  if (Math.abs(window.innerWidth - chatBaseline.width) > 1) { chatBaseline.width = window.innerWidth; chatBaseline.height = 0; }
  if (!typing || !chatBaseline.height) chatBaseline.height = window.innerHeight;
  // Chrome on Android keeps innerHeight and shrinks only the visual viewport. Pinch zoom also shrinks the
  // visual viewport, so compare at scale 1. Other browsers shrink innerHeight itself while a field is focused.
  const unzoomed = height * (viewport?.scale || 1);
  const keyboard = window.innerHeight - unzoomed >= KEYBOARD_MIN_PX ||
    (typing && chatBaseline.height - window.innerHeight >= KEYBOARD_MIN_PX);
  document.body.classList.toggle("sarah-chat-keyboard", keyboard);
  document.body.classList.toggle("sarah-chat-compact", keyboard || height < COMPACT_BELOW_PX);
  document.documentElement.style.setProperty("--sarah-chat-top", Math.max(0, top) + "px");
  document.documentElement.style.setProperty("--sarah-chat-height", Math.max(240, height) + "px");
}
if (chatView && app) {
  new MutationObserver(updateMobileChatViewport).observe(chatView,{attributes:true,attributeFilter:["class"]});
  new MutationObserver(updateMobileChatViewport).observe(app,{attributes:true,attributeFilter:["class"]});
  window.addEventListener("resize",updateMobileChatViewport,{passive:true});
  window.visualViewport?.addEventListener("resize",updateMobileChatViewport,{passive:true});
  window.visualViewport?.addEventListener("scroll",updateMobileChatViewport,{passive:true});
  updateMobileChatViewport();
}
