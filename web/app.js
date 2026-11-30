// SARA AI web: the same family data as the Android app, in any modern browser (Windows, Linux, Chromebook, Android).
// Plain ES modules and the Firebase JS SDK from Google's CDN: no build step, nothing paid.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, setDoc, updateDoc, deleteDoc,
  collection, query, orderBy, limit, onSnapshot, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Public web identifiers of the Firebase project (not secrets; access is enforced by Firestore rules).
const firebaseConfig = {
  apiKey: "AIzaSyDdjQRc94C8at8dZWcZQXQYEImr4jfwAx8",
  authDomain: "family-hub-1465f.firebaseapp.com",
  projectId: "family-hub-1465f",
  messagingSenderId: "1070062203046",
  appId: "1:1070062203046:web:22007d3bde3f7df3928467"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try {
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
  db = initializeFirestore(app, {});
}

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const DAY = 86400000;
const fmtDate = (ms) => ms ? new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
const fmtTime = (ms) => ms ? new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";
const num = (v) => typeof v === "number" ? v : (v && typeof v.toMillis === "function" ? v.toMillis() : Number(v) || 0);
const monthKey = (ms) => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
const noon = (dateStr) => { const [y, m, d] = dateStr.split("-").map(Number); return new Date(y, m - 1, d, 12, 0, 0).getTime(); };
const todayStr = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
let toastTimer;
function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3500); }
function vibrate() { try { navigator.vibrate && navigator.vibrate(8); } catch (e) {} }

// Same rules as the phone's money engine (money/Ledger.kt): spending is EXPENSE, plus BILL and EMI once paid;
// transfers, card payments, adjustments and savings never count; a refund lowers spending and is not income.
const T = (r) => String(r.type || "EXPENSE").toUpperCase();
const isSpend = (r) => !r.isDeleted && r.notExpense !== true && (T(r) === "EXPENSE" || ((T(r) === "BILL" || T(r) === "EMI") && r.isPaid !== false));
const isIncome = (r) => !r.isDeleted && r.notExpense !== true && r.isRefund !== true && T(r) === "INCOME";
const isRefund = (r) => !r.isDeleted && r.isRefund === true && T(r) === "INCOME" && !r.refundOf;
const spendAmt = (r) => Math.max(0, num(r.amountInr) - num(r.refundAmount));
const spentOf = (rows) => Math.max(0, rows.filter(isSpend).reduce((s, r) => s + spendAmt(r), 0) - rows.filter(isRefund).reduce((s, r) => s + num(r.amountInr), 0));
const incomeOf = (rows) => rows.filter(isIncome).reduce((s, r) => s + num(r.amountInr), 0);
const isMove = (r) => ["TRANSFER", "CARD_PAYMENT", "ADJUSTMENT", "SAVING"].includes(T(r));

const CATEGORIES = ["Groceries", "Dining", "Fuel", "Shopping", "Utilities", "Rent", "Health", "Education", "Entertainment", "Transport", "Travel", "Bills", "EMI", "Investment", "Salary", "Gift", "Other"];
const FIN_TYPES = ["account", "card", "debit_card"];

// Chat stickers: same list and codes as the phone (core/chat/Stickers.kt).
const STICKERS = { love: ["❤️", "#FF8FA3", "#FF4D6D", "Love"], thanks: ["🙏", "#FFE29F", "#FFA99F", "Thank you"], ok: ["👍", "#9BE15D", "#00C9A7", "OK"],
  lol: ["😂", "#FFF59D", "#FFCA28", "Laughing"], party: ["🎉", "#E0C3FC", "#8EC5FC", "Celebrate"], birthday: ["🎂", "#FBC2EB", "#A6C1EE", "Happy birthday"],
  hug: ["🤗", "#FFD3A5", "#FD6585", "Hug"], chai: ["☕", "#D7B98E", "#8D6E63", "Chai time"], food: ["🍽️", "#FFE0B2", "#FF8A65", "Food is ready"],
  onmyway: ["🚗", "#89F7FE", "#66A6FF", "On my way"], home: ["🏠", "#C2E9FB", "#A1C4FD", "Reached home"], strong: ["💪", "#FFCC80", "#FF7043", "You can do it"],
  sad: ["😢", "#B3E5FC", "#4FC3F7", "Sad"], morning: ["🌞", "#FFF176", "#FFB74D", "Good morning"], night: ["🌙", "#5C6BC0", "#1A237E", "Good night"],
  sleep: ["😴", "#D1C4E9", "#9575CD", "Sleepy"] };
const stickerOf = (t) => { const m = /^\[sticker:([a-z]+)]$/.exec(String(t || "").trim()); return m && STICKERS[m[1]] ? m[1] : null; };
const stickerHtml = (id, px = 110) => { const [e, a, b, label] = STICKERS[id]; return `<div class="sticker" role="img" aria-label="Sticker: ${label}" style="width:${px}px;height:${px}px;font-size:${px / 2}px;background:linear-gradient(135deg,${a},${b})">${e}</div>`; };
const previewText = (t) => { const s = stickerOf(t); return s ? STICKERS[s][0] + " Sticker" : t; };

// ---------- state ----------
const S = {
  user: null, profile: null, families: [], familyId: "",
  shared: { expenses: [], items: [], events: [], tasks: [], trips: [] }, mine: { expenses: [], items: [], events: [], tasks: [] },
  // Personal space = only my "Only me" records; Family space = records shared with the selected family.
  space: localStorage.getItem("fh_space") || "all",
  messages: [], unsub: [], errors: new Set()
};
const inSpace = (r) => S.space === "all" || (S.space === "personal") === !!r._private;
const merged = (k) => [...(S.shared[k] || []), ...(S.mine[k] || []).map((r) => ({ ...r, _private: true }))].filter((r) => !r.isDeleted && inSpace(r));
const allExpenses = () => merged("expenses").sort((a, b) => num(b.dateMillis) - num(a.dateMillis));
const allItems = () => merged("items");
const allEvents = () => merged("events");
const itemsOf = (types) => allItems().filter((r) => types.includes(r.type));

// ---------- theme ----------
function applyTheme(v) {
  const dark = v === "dark" || (v === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#070B1A" : "#f4f6fb";
}
const savedTheme = localStorage.getItem("fh_theme") || "auto";
applyTheme(savedTheme);
document.querySelectorAll('input[name="theme"]').forEach((r) => {
  r.checked = r.value === savedTheme;
  r.addEventListener("change", () => { localStorage.setItem("fh_theme", r.value); applyTheme(r.value); });
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(localStorage.getItem("fh_theme") || "auto"));

// ---------- navigation ----------
const TITLES = { home: "Home", money: "Money", chat: "Family chat", plan: "Reminders", tasks: "Tasks and shopping", trips: "Travel", docs: "Documents", ai: "Assistant", search: "Search", settings: "Settings" };
function show(tab) {
  if (tab === "more") tab = "settings";
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.dataset.view !== tab));
  document.querySelectorAll(".nav").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab || (tab === "settings" && b.dataset.tab === "more")));
  $("title").textContent = TITLES[tab] || "";
  if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
  if (tab === "chat") setTimeout(() => { const m = $("msgs"); m.scrollTop = m.scrollHeight; $("chatText").focus(); }, 30);
  if (tab === "search") $("q").focus();
  render();
}
document.querySelectorAll(".nav").forEach((b) => b.addEventListener("click", () => { vibrate(); show(b.dataset.tab); }));
// Bottom bar "More" opens a small sheet with the remaining sections.
const more = document.querySelector('#bottom [data-tab="more"]');
more.addEventListener("click", (e) => {
  e.stopImmediatePropagation();
  let sheet = $("moreSheet");
  if (!sheet) {
    sheet = document.createElement("div"); sheet.id = "moreSheet"; sheet.className = "sheet card";
    sheet.innerHTML = ["plan", "tasks", "trips", "docs", "search", "settings"].map((t) => `<button class="btn" data-go="${t}">${TITLES[t]}</button>`).join("");
    sheet.addEventListener("click", (ev) => { const go = ev.target.dataset.go; if (go) { sheet.remove(); show(go); } });
    document.body.appendChild(sheet);
  } else sheet.remove();
}, true);

// ---------- welcome (once per browser session) ----------
const splashFull = !sessionStorage.getItem("sara_welcome") && !DEMO_QUICK();
function DEMO_QUICK() { return new URLSearchParams(location.search).has("nowelcome"); }
if (!splashFull) $("loading").classList.add("quick");
sessionStorage.setItem("sara_welcome", "1");
const splashUntil = performance.now() + (splashFull ? 3600 : 1100);
let splashGreeted = false;
function splashGreet(name) {
  const n = String(name || "").trim().split(/\s+/)[0]; if (!n || splashGreeted) return; splashGreeted = true;
  const h = new Date().getHours();
  $("splashHello").textContent = (h >= 5 && h < 12 ? "Good morning" : h < 17 && h >= 12 ? "Good afternoon" : h >= 17 && h < 22 ? "Good evening" : "Welcome back") + ", " + n;
  $("splashHello").classList.add("show");
}
function hideSplash() {
  const el = $("loading"); if (!el || el.classList.contains("hide")) return;
  setTimeout(() => { el.classList.add("hide"); setTimeout(() => el.classList.add("hidden"), 480); }, Math.max(0, splashUntil - performance.now()));
}

// ---------- sign in ----------
$("btnSignIn").addEventListener("click", async () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") await signInWithRedirect(auth, provider);
    else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") toast("Could not sign in: " + (e.message || e.code));
  }
});
$("btnSignOut").addEventListener("click", async () => { stopListening(); await signOut(auth); });

// Demo (?demo): sample data, no sign-in, nothing saved. Lets anyone (and CI) see every screen.
const DEMO = new URLSearchParams(location.search).has("demo");
function startDemo() {
  const now = Date.now(), d = DAY;
  S.user = { uid: "demo", displayName: "Demo User", email: "demo@example.com" };
  S.profile = { name: "Demo User" };
  S.families = [{ id: "demo", name: "Demo family", monthlyBudget: 60000 }];
  S.familyId = "demo";
  const tx = (title, cat, amt, days, extra = {}) => ({ id: title + days, type: "EXPENSE", title, category: cat, amountInr: amt, dateMillis: now - days * d, account: "None", card: "None", paymentMethod: "UPI", ...extra });
  S.shared.expenses = [
    tx("DMart", "Groceries", 2450, 1, { card: "HDFC Millennia", paymentMethod: "Credit card" }),
    tx("Swiggy", "Dining", 640, 2), tx("Indian Oil", "Fuel", 1800, 3, { card: "ICICI Amazon Pay", paymentMethod: "Credit card" }),
    tx("FASTag recharge", "Transport", 500, 4, { paymentMethod: "FASTag" }), tx("Electricity bill", "Utilities", 3120, 6, { account: "SBI Savings" }),
    { id: "cp", type: "CARD_PAYMENT", title: "HDFC card bill paid", category: "Bills", amountInr: 18400, dateMillis: now - 2 * d, account: "SBI Savings", card: "None" },
    { id: "sal", type: "INCOME", title: "Salary", category: "Salary", amountInr: 125000, dateMillis: now - 5 * d, account: "SBI Savings", card: "None" }
  ];
  S.mine.expenses = [tx("Gym", "Health", 1500, 2)];
  S.shared.items = [
    { id: "a1", type: "account", title: "SBI Savings", category: "Savings", bank: "SBI", last4: "3270" },
    { id: "c1", type: "card", title: "HDFC Millennia", bank: "HDFC", last4: "9007" },
    { id: "c2", type: "card", title: "ICICI Amazon Pay", bank: "ICICI", last4: "8071" },
    { id: "r1", type: "reminder", title: "Pay HDFC card bill", dateMillis: now + d, time: "10:00", repeat: "Monthly", done: false },
    { id: "r2", type: "reminder", title: "Car service", dateMillis: now + 6 * d, time: "", repeat: "None", done: false },
    { id: "doc1", type: "document", title: "Car insurance", category: "Insurance", expiryMillis: now + 20 * d },
    { id: "doc2", type: "document", title: "Passport", category: "Identity", memberName: "Demo User", expiryMillis: now + 900 * d }
  ];
  S.shared.events = [{ id: "e1", title: "Mom's birthday dinner", category: "Birthday", startTimeMillis: now + 3 * d }];
  S.shared.tasks = [{ id: "t1", type: "TASK", title: "Book car service", assignedToName: "Ravi", dueDateMillis: now + d, isCompleted: false },
    { id: "t2", type: "SHOPPING", title: "Milk", listName: "Groceries", isCompleted: false }, { id: "t3", type: "SHOPPING", title: "Atta 5 kg", isCompleted: true }];
  S.mine.tasks = [{ id: "t4", type: "TASK", title: "Renew passport", dueDateMillis: now - d, isCompleted: false }];
  S.shared.trips = [{ id: "tr1", destination: "Jaipur", startDateMillis: now + 20 * d, endDateMillis: now + 23 * d, estimatedBudgetInr: 40000, travellers: "Asha, Ravi" }];
  S.messages = [
    { id: "m1", senderUid: "x", senderName: "Priya", text: "Groceries done, ₹2,450 at DMart", clientAt: now - 3600e3 },
    { id: "m2", senderUid: "demo", senderName: "Demo User", text: "Thanks! I'll pay the card bill tomorrow.", clientAt: now - 1800e3 },
    { id: "m3", senderUid: "x", senderName: "Priya", text: "[sticker:love]", clientAt: now - 1700e3 }
  ];
  hideSplash(); $("signin").classList.add("hidden"); $("app").classList.remove("hidden");
  $("greet").textContent = "Demo · nothing is saved"; $("who").textContent = "Demo mode";
  $("family").innerHTML = `<option value="demo">Demo family</option>`; $("family").classList.add("hidden");
  show((location.hash || "#home").slice(1) in TITLES ? location.hash.slice(1) : "home");
}
// In demo, writes are not sent anywhere.
const demoGuard = (e) => { if (!DEMO) return false; e.preventDefault(); e.stopImmediatePropagation(); toast("Demo: nothing is saved"); if (e.target.closest("dialog")) e.target.closest("dialog").close(); return true; };
["chatForm", "remForm", "txForm"].forEach((id) => $(id).addEventListener("submit", (e) => { if (!(e.submitter && e.submitter.value === "cancel")) demoGuard(e); }, true));
$("remList").addEventListener("change", (e) => { if (DEMO) { e.stopImmediatePropagation(); toast("Demo: nothing is saved"); } }, true);
if (DEMO) setTimeout(startDemo, 0);

onAuthStateChanged(auth, async (user) => {
  if (DEMO) return;
  S.user = user;
  if (!user) {
    hideSplash(); $("app").classList.add("hidden"); $("signin").classList.remove("hidden");
    return;
  }
  $("signin").classList.add("hidden");
  splashGreet(user.displayName);
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    S.profile = snap.exists() ? snap.data() : {};
  } catch (e) { S.profile = {}; }
  const ids = [...new Set([S.profile.activeFamilyId, ...(S.profile.familyIds || [])].filter(Boolean))];
  S.families = [];
  for (const id of ids) {
    try { const f = await getDoc(doc(db, "families", id)); if (f.exists()) S.families.push({ id, ...f.data() }); }
    catch (e) { /* a family this person is no longer in */ }
  }
  hideSplash(); $("app").classList.remove("hidden");
  const name = (S.profile.name || user.displayName || "").split(" ")[0];
  const h = new Date().getHours();
  $("greet").textContent = (h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening") + (name ? ", " + name : "");
  $("who").textContent = (user.displayName || "") + " · " + (user.email || "");
  const sel = $("family");
  sel.innerHTML = S.families.map((f) => `<option value="${esc(f.id)}">${esc(f.name || "Family")}</option>`).join("");
  sel.classList.toggle("hidden", S.families.length < 2);
  if (!S.families.length) {
    toast("No family found for this account. Create or join one in the SARA AI app first.");
  }
  const want = localStorage.getItem("fh_family");
  S.familyId = S.families.some((f) => f.id === want) ? want : (S.profile.activeFamilyId && S.families.some((f) => f.id === S.profile.activeFamilyId) ? S.profile.activeFamilyId : (S.families[0]?.id || ""));
  sel.value = S.familyId;
  // Follow the phone's active family if this browser had a different one remembered.
  if (S.profile.activeFamilyId && S.profile.activeFamilyId !== S.familyId && S.families.some((f) => f.id === S.profile.activeFamilyId)) { S.familyId = S.profile.activeFamilyId; sel.value = S.familyId; }
  listen(); watchProfile(user.uid);
  show((location.hash || "#home").slice(1) in TITLES ? location.hash.slice(1) : "home");
});
// One active family for the account: switching here switches the phone app too, and the other way round
// (users/{uid}.activeFamilyId, which the Android app already follows live).
function switchFamily(id, fromOtherDevice) {
  if (!id || id === S.familyId || !S.families.some((f) => f.id === id)) return;
  S.familyId = id; localStorage.setItem("fh_family", id); $("family").value = id;
  S.aiPending = ""; listen(); render();
  if (fromOtherDevice) toast("Switched to " + (S.families.find((f) => f.id === id)?.name || "family") + " (changed on another device)");
  else if (!DEMO) updateDoc(doc(db, "users", S.user.uid), { activeFamilyId: id }).catch(() => {});
}
$("family").addEventListener("change", (e) => switchFamily(e.target.value, false));
let profileUnsub = null, lastActive = null;
function watchProfile(uid) {
  if (profileUnsub) profileUnsub();
  profileUnsub = onSnapshot(doc(db, "users", uid), async (snap) => {
    const p = snap.data() || {}; const a = p.activeFamilyId || null;
    if (lastActive === null) { lastActive = a; return; }
    if (a === lastActive) return; lastActive = a;
    if (a && !S.families.some((f) => f.id === a)) {
      try { const f = await getDoc(doc(db, "families", a)); if (f.exists()) { S.families.push({ id: a, ...f.data() });
        $("family").innerHTML = S.families.map((x) => `<option value="${esc(x.id)}">${esc(x.name || "Family")}</option>`).join(""); $("family").classList.toggle("hidden", S.families.length < 2); } } catch (e) {}
    }
    switchFamily(a, true);
  }, () => {});
}

// ---------- live data ----------
function stopListening() { S.unsub.forEach((u) => { try { u(); } catch (e) {} }); S.unsub = []; }
function watch(ref, onRows, tag) {
  S.unsub.push(onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
    S.errors.delete(tag);
    onRows(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    $("sync").classList.toggle("pending", snap.metadata.hasPendingWrites);
    $("sync").title = snap.metadata.hasPendingWrites ? "Saving…" : (snap.metadata.fromCache ? "Offline copy" : "Up to date");
    render();
  }, (err) => { S.errors.add(tag); console.warn(tag, err.code); render(); }));
}
function listen() {
  stopListening();
  S.shared = { expenses: [], items: [], events: [], tasks: [], trips: [] }; S.mine = { expenses: [], items: [], events: [], tasks: [] }; S.messages = [];
  const uid = S.user.uid, f = S.familyId;
  watch(collection(db, "users", uid, "expenses"), (r) => (S.mine.expenses = r), "my expenses");
  watch(collection(db, "users", uid, "items"), (r) => (S.mine.items = r), "my items");
  watch(collection(db, "users", uid, "events"), (r) => (S.mine.events = r), "my events");
  watch(collection(db, "users", uid, "tasks"), (r) => (S.mine.tasks = r), "my tasks");
  watch(collection(db, "users", uid, "aiChats"), (r) => { S.aiChats = r; aiSynced = true; }, "AI conversations");
  if (!f) return;
  watch(collection(db, "families", f, "expenses"), (r) => (S.shared.expenses = r), "expenses");
  watch(collection(db, "families", f, "items"), (r) => (S.shared.items = r), "items");
  watch(collection(db, "families", f, "events"), (r) => (S.shared.events = r), "events");
  watch(collection(db, "families", f, "tasks"), (r) => (S.shared.tasks = r), "tasks");
  watch(collection(db, "families", f, "trips"), (r) => (S.shared.trips = r), "trips");
  watch(query(collection(db, "families", f, "chats", "family", "messages"), orderBy("clientAt", "desc"), limit(150)),
    (r) => (S.messages = r.reverse()), "chat");
}

// ---------- rendering ----------
let renderQueued = false;
function render() { if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; doRender(); }); }
function doRender() {
  if (!S.user) return;
  try { renderAi(); } catch (e) { console.warn("ai", e); }
  try { renderTasks(); renderTrips(); } catch (e) { console.warn("tasks", e); }
  const tab = (location.hash || "#home").slice(1);
  const ex = allExpenses();
  const mk = monthKey(Date.now());
  const thisMonth = ex.filter((r) => monthKey(num(r.dateMillis)) === mk);
  const spent = spentOf(thisMonth);
  const income = incomeOf(thisMonth);
  const fam = S.families.find((x) => x.id === S.familyId) || {};
  const rems = remindersList();
  const due = rems.filter((r) => !r.done && num(r.dateMillis) < Date.now() + DAY).length;

  if (tab === "home") {
    $("hSpent").textContent = inr(spent);
    $("hIncome").textContent = inr(income);
    $("hDue").textContent = String(due);
    const budget = num(fam.monthlyBudget);
    const fc = forecast(ex);
    $("hBudget").textContent = (budget ? `${Math.round((spent / budget) * 100)}% of ${inr(budget)} budget · ` : "") +
      `Month end: about ${inr(fc.projected)}` + (budget && fc.projected > budget ? ` (${inr(fc.projected - budget)} over)` : "");
    const last = S.messages[S.messages.length - 1];
    $("hChat").textContent = last ? `${last.senderName || ""}: ${last.deletedForAll ? "Message deleted" : previewText(last.text)}` : "No messages yet";
    bars($("hCats"), byCategory(thisMonth.filter(isSpend)));
    const upcoming = [
      ...rems.filter((r) => !r.done).map((r) => ({ at: num(r.dateMillis), t: r.title, k: "Reminder" + (r.time ? " · " + r.time : "") })),
      ...allEvents().map((e) => ({ at: num(e.startTimeMillis), t: e.title, k: e.category || "Event" }))
    ].filter((x) => x.at > Date.now() - DAY).sort((a, b) => a.at - b.at).slice(0, 8);
    $("hUpcoming").innerHTML = upcoming.length ? upcoming.map((x) => `<li><div><b>${esc(x.t)}</b><div class="small muted">${esc(x.k)}</div></div><span class="small">${fmtDate(x.at)}</span></li>`).join("") : `<li class="muted">Nothing coming up.</li>`;
  }

  if (tab === "money") renderMoney(ex);
  if (tab === "chat") renderChat();
  if (tab === "plan") renderPlan(rems);
  if (tab === "docs") renderDocs();
  if (tab === "search") renderSearch();
  const blocked = [...S.errors].filter((t) => !t.startsWith("my "));
  if (blocked.length && !S._warned) { S._warned = true; toast("Some sections are not shared with you: " + blocked.join(", ")); }
}
// Month-end forecast, same method as the phone (money/Forecast.kt): usual daily spending of the last 3 complete
// months for the days left (this month's own pace with no history).
function forecast(ex, now = Date.now()) {
  const d = new Date(now), ms = (y, m) => new Date(y, m, 1).getTime();
  const start = ms(d.getFullYear(), d.getMonth()), end = ms(d.getFullYear(), d.getMonth() + 1) - 1;
  const days = Math.round((end + 1 - start) / DAY), today = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start) / DAY) + 1;
  const left = Math.max(0, days - today);
  const inRange = (a, b) => ex.filter((r) => num(r.dateMillis) >= a && num(r.dateMillis) <= b);
  const first = Math.min(...ex.map((r) => num(r.dateMillis)).filter(Boolean));
  const hist = [1, 2, 3].map((k) => [ms(d.getFullYear(), d.getMonth() - k), ms(d.getFullYear(), d.getMonth() - k + 1) - 1])
    .filter(([a]) => first <= a + 7 * DAY && ex.some((r) => num(r.dateMillis) >= a && num(r.dateMillis) < a + 40 * DAY));
  const med = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
  const so = spentOf(inRange(start, now)), usual = med(hist.map(([a, b]) => spentOf(inRange(a, b))));
  const toCome = hist.length ? usual / days * left : (today ? so / today * left : 0);
  return { projected: so + toCome, usual, hist: hist.length, left };
}

function byCategory(rows) {
  const m = new Map(); rows.forEach((r) => m.set(r.category || "Other", (m.get(r.category || "Other") || 0) + spendAmt(r)));
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
}
function bars(el, pairs) {
  const max = Math.max(1, ...pairs.map((p) => p[1]));
  el.innerHTML = pairs.length ? pairs.map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><div class="track"><div class="fill" style="width:${Math.max(2, (v / max) * 100)}%"></div></div><b>${inr(v)}</b></div>`).join("") : `<p class="muted">No spending this month yet.</p>`;
}
// Same matching as the phone (Ledger.touchesCard / touchesAccount): by saved id first, then by name.
function touches(t, item) {
  if (item.type === "account") return (t.accountId && t.accountId === item.id) || (!!item.title && t.account === item.title);
  const ref = t.cardId || t.card;
  return !!ref && ref !== "None" && (ref === item.id || ref === item.title);
}
function sourceOf(r) { return (r.card && r.card !== "None") ? r.card : (r.account && r.account !== "None") ? r.account : (r.paymentMethod || ""); }

function renderMoney(ex) {
  const monthSel = $("txMonth");
  const months = [...new Set(ex.map((r) => monthKey(num(r.dateMillis))))].sort().reverse();
  if (!months.includes(monthKey(Date.now()))) months.unshift(monthKey(Date.now()));
  const cur = monthSel.value || monthKey(Date.now());
  const opts = `<option value="all">All months</option>` + months.map((m) => `<option value="${m}">${new Date(m + "-01T12:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</option>`).join("");
  if (monthSel.dataset.sig !== opts) { monthSel.innerHTML = opts; monthSel.dataset.sig = opts; monthSel.value = cur; }
  const srcSel = $("txSource");
  const srcs = [...new Set(ex.map(sourceOf).filter(Boolean))].sort();
  const sOpts = `<option value="">All cards and accounts</option>` + srcs.map((s) => `<option>${esc(s)}</option>`).join("");
  if (srcSel.dataset.sig !== sOpts) { const v = srcSel.value; srcSel.innerHTML = sOpts; srcSel.dataset.sig = sOpts; srcSel.value = v; }
  const q = $("txFilter").value.trim().toLowerCase();
  const rows = ex.filter((r) => (monthSel.value === "all" || monthKey(num(r.dateMillis)) === monthSel.value) &&
    (!srcSel.value || sourceOf(r) === srcSel.value) &&
    (!q || [r.title, r.category, r.notes, sourceOf(r), r.memberName].join(" ").toLowerCase().includes(q)));
  const spent = spentOf(rows);
  const income = incomeOf(rows);
  $("mSpent").textContent = inr(spent); $("mIncome").textContent = inr(income); $("mCount").textContent = String(rows.length);
  S.shownTx = rows;
  $("txList").innerHTML = rows.slice(0, 300).map((r) => `<li data-id="${esc(r.id)}" data-priv="${!!r._private}">${S.selecting ? `<input type="checkbox" class="sel" aria-label="Select" ${S.sel.has(r.id + "|" + !!r._private) ? "checked" : ""}>` : ""}<div class="grow"><b>${esc(r.title || r.category)}</b>${r._private ? ' <span class="tag">Only me</span>' : ""}<div class="small muted">${esc(r.category || "")} · ${esc(sourceOf(r) || "Untagged")} · ${fmtDate(num(r.dateMillis))}</div></div><span class="amt ${T(r) === "INCOME" ? "in" : isMove(r) ? "move" : ""}">${T(r) === "INCOME" ? "+" : isMove(r) ? "⇄ " : "−"}${inr(r.amountInr)}</span></li>`).join("") || `<li class="muted">No transactions match.</li>`;
  const mkNow = monthKey(Date.now());
  const usedOf = (r) => ex.filter((t) => touches(t, r) && monthKey(num(t.dateMillis)) === mkNow && isSpend(t)).reduce((s, t) => s + spendAmt(t), 0);
  const src = itemsOf(FIN_TYPES).sort((a, b) => usedOf(b) - usedOf(a) || String(a.title).localeCompare(String(b.title)));
  $("srcList").innerHTML = src.map((r) => {
    const kind = r.type === "card" ? "Credit card" : r.type === "debit_card" ? "Debit card" : (r.category || "Account");
    const used = ex.filter((t) => touches(t, r) && monthKey(num(t.dateMillis)) === monthKey(Date.now()) && isSpend(t)).reduce((s, t) => s + spendAmt(t), 0);
    return `<li data-id="${esc(r.id)}"><div><b>${esc(r.title)}</b><div class="small muted">${esc(kind)}${r.last4 ? " ••" + esc(r.last4) : ""}${r.bank ? " · " + esc(r.bank) : ""}</div></div><span class="small">${used ? inr(used) + " this month" : ""}</span></li>`;
  }).join("") || `<li class="muted">Add your cards and accounts in the app (Money → Accounts).</li>`;
}
["txFilter", "txMonth", "txSource"].forEach((id) => $(id).addEventListener("input", render));

function renderChat() {
  const uid = S.user.uid;
  const el = $("msgs");
  const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  el.innerHTML = S.messages.map((m) => {
    const mine = m.senderUid === uid;
    const body = m.deletedForAll ? "<i>Message deleted</i>" : esc(m.text) + (m.attachment ? `<div class="small muted">📎 ${esc(m.attachment.name || m.attachment.kind)} (open in the app)</div>` : "") +
      (m.pollOptions ? `<div class="small muted">Poll: ${m.pollOptions.map(esc).join(" · ")}</div>` : "");
    const st = !m.deletedForAll && !m.attachment && stickerOf(m.text);
    if (st) return `<div class="msg sticker-msg ${mine ? "me" : ""}">${mine ? "" : `<div class="who">${esc(m.senderName)}</div>`}${stickerHtml(st)}<div class="when">${fmtTime(num(m.clientAt))}</div></div>`;
    return `<div class="msg ${mine ? "me" : ""}">${mine ? "" : `<div class="who">${esc(m.senderName)}</div>`}${m.replyToText ? `<div class="reply">${esc(m.replyToName)}: ${esc(m.replyToText)}</div>` : ""}<div>${body}</div><div class="when">${fmtTime(num(m.clientAt))}</div></div>`;
  }).join("") || `<p class="muted center-text">Say hello to your family.</p>`;
  if (atBottom) el.scrollTop = el.scrollHeight;
}
$("btnStickers").addEventListener("click", () => $("stickerPanel").classList.toggle("hidden"));
$("stickerPanel").innerHTML = Object.keys(STICKERS).map((id) => `<button type="button" class="stk" data-st="${id}" title="${STICKERS[id][3]}">${stickerHtml(id, 56)}</button>`).join("");
$("stickerPanel").addEventListener("click", (e) => {
  const b = e.target.closest("[data-st]"); if (!b) return;
  $("stickerPanel").classList.add("hidden");
  $("chatText").value = `[sticker:${b.dataset.st}]`; $("chatForm").requestSubmit();
});
$("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("chatText").value.trim().slice(0, 4000);
  if (!text || !S.familyId) return;
  $("chatText").value = ""; vibrate();
  const uid = S.user.uid, f = S.familyId;
  const chatRef = doc(db, "families", f, "chats", "family");
  try {
    const c = await getDoc(chatRef);
    if (!c.exists()) await setDoc(chatRef, { type: "group", title: "Family", createdByUid: uid, lastAt: serverTimestamp() });
    const id = newId();
    const b = writeBatch(db);
    b.set(doc(chatRef, "messages", id), { senderUid: uid, senderName: S.profile.name || S.user.displayName || "", text, at: serverTimestamp(), clientAt: Date.now() });
    b.set(chatRef, { lastText: text.slice(0, 160), lastSenderUid: uid, lastAt: serverTimestamp() }, { merge: true });
    b.set(doc(chatRef, "reads", uid), { at: serverTimestamp() });
    await b.commit();
  } catch (err) { toast("Not sent: " + (err.code || err.message)); $("chatText").value = text; }
});

function remindersList() { return itemsOf(["reminder"]).sort((a, b) => num(a.dateMillis) - num(b.dateMillis)); }
function renderPlan(rems) {
  // Grouped like the phone: Overdue · Due today · Upcoming · Snoozed · Done (archived ones are hidden).
  const now = Date.now(), t0 = new Date().setHours(0, 0, 0, 0), t1 = t0 + DAY;
  const live = rems.filter((r) => !r.archived);
  const snoozed = live.filter((r) => !r.done && num(r.snoozedUntil) > now);
  const open = live.filter((r) => !r.done && !(num(r.snoozedUntil) > now));
  const groups = [["Overdue", open.filter((r) => num(r.dateMillis) < t0)], ["Due today", open.filter((r) => num(r.dateMillis) >= t0 && num(r.dateMillis) < t1)],
    ["Upcoming", open.filter((r) => num(r.dateMillis) >= t1)], ["Snoozed", snoozed], ["Done", live.filter((r) => r.done).slice(-10).reverse()]];
  const li = (r, late) => `<li class="${r.done ? "done" : ""}"><label class="check"><input type="checkbox" data-rem="${esc(r.id)}" data-priv="${r._private ? 1 : 0}" ${r.done ? "checked" : ""}> <span><b>${esc(r.title)}</b><div class="small ${late ? "warn" : "muted"}">${fmtDate(num(r.dateMillis))}${r.time ? " · " + esc(r.time) : " · All day"}${r.repeat && r.repeat !== "None" ? " · " + esc(r.repeat) : ""}${r.category ? " · " + esc(r.category) : ""}${r._private ? " · Only me" : ""}</div></span></label></li>`;
  $("remList").innerHTML = groups.filter(([, l]) => l.length).map(([h, l]) => `<li class="group-h small muted">${h} (${l.length})</li>` + l.map((r) => li(r, h === "Overdue")).join("")).join("")
    || `<li class="muted">No reminders.</li>`;
  const evs = allEvents().filter((e) => num(e.startTimeMillis) > Date.now() - DAY).sort((a, b) => num(a.startTimeMillis) - num(b.startTimeMillis)).slice(0, 30);
  $("evList").innerHTML = evs.map((e) => `<li><div><b>${esc(e.title)}</b><div class="small muted">${esc(e.category || "")}</div></div><span class="small">${fmtDate(num(e.startTimeMillis))} ${fmtTime(num(e.startTimeMillis))}</span></li>`).join("") || `<li class="muted">No upcoming events.</li>`;
}
$("remDate").value = todayStr();
$("remList").addEventListener("change", async (e) => {
  const id = e.target.dataset.rem; if (!id) return;
  vibrate();
  const ref = e.target.dataset.priv === "1" ? doc(db, "users", S.user.uid, "items", id) : doc(db, "families", S.familyId, "items", id);
  try { await updateDoc(ref, { done: e.target.checked, updatedAt: Date.now() }); } catch (err) { toast("Could not update: " + err.code); }
});
$("remForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const priv = $("remPrivate").checked || !S.familyId;
  const data = {
    type: "reminder", title: $("remTitle").value.trim(), dateMillis: noon($("remDate").value), time: $("remTime").value || "",
    repeat: "None", done: false, familyId: S.familyId, isDeleted: false,
    createdByUid: S.user.uid, createdByName: S.profile.name || S.user.displayName || "", createdAt: Date.now(), updatedAt: Date.now()
  };
  if (!data.title) return;
  const id = newId();
  const ref = priv ? doc(db, "users", S.user.uid, "items", id) : doc(db, "families", S.familyId, "items", id);
  $("remTitle").value = ""; vibrate();
  try { await setDoc(ref, data); toast("Reminder added. Your phone app will ring at that time."); } catch (err) { toast("Could not add: " + err.code); }
});

// ---------- tasks and shopping ----------
const allTasks = () => merged("tasks");
const done = (t) => t.isCompleted === true || /^(done|completed)$/i.test(t.status || "");
function taskLi(t) {
  const due = num(t.dueDateMillis); const late = due && !done(t) && due < Date.now() - DAY / 2;
  return `<li data-id="${esc(t.id)}" data-p="${t._private ? 1 : 0}"><label class="check grow"><input type="checkbox" ${done(t) ? "checked" : ""} aria-label="Done">
    <span class="${done(t) ? "muted strike" : ""}">${esc(t.title || "")}</span></label>
    <span class="small ${late ? "danger" : "muted"}">${[t.assignedToName, due ? fmtDate(due) : "", t.listName && t.listName !== "Groceries" ? t.listName : "", t._private ? "Only me" : ""].filter(Boolean).map(esc).join(" · ")}</span></li>`;
}
function renderTasks() {
  if (!$("taskList")) return;
  const all = allTasks().sort((a, b) => (done(a) - done(b)) || (num(a.dueDateMillis) || 9e15) - (num(b.dueDateMillis) || 9e15));
  const tasks = all.filter((t) => String(t.type || "TASK").toUpperCase() !== "SHOPPING"), shop = all.filter((t) => String(t.type).toUpperCase() === "SHOPPING");
  const lim = (l) => [...l.filter((t) => !done(t)), ...l.filter(done).slice(0, 15)];
  $("taskList").innerHTML = lim(tasks).map(taskLi).join("") || `<li class="muted small">No tasks.</li>`;
  $("shopList").innerHTML = lim(shop).map(taskLi).join("") || `<li class="muted small">Shopping list is empty.</li>`;
}
const taskRef = (id, priv) => priv ? doc(db, "users", S.user.uid, "tasks", id) : doc(db, "families", S.familyId, "tasks", id);
["taskList", "shopList"].forEach((id) => $(id).addEventListener("change", async (e) => {
  const li = e.target.closest("li[data-id]"); if (!li || DEMO) return;
  const on = e.target.checked;
  try { await updateDoc(taskRef(li.dataset.id, li.dataset.p === "1"), { isCompleted: on, status: on ? "Done" : "Pending", updatedAt: Date.now() }); vibrate(); }
  catch (err) { toast("Not saved: " + err.code); e.target.checked = !on; }
}));
$("taskForm").addEventListener("submit", async (e) => {
  e.preventDefault(); if (DEMO) return toast("Demo: nothing is saved");
  const title = $("taskTitle").value.trim(); if (!title) return;
  const priv = $("taskPrivate").checked || !S.familyId || S.space === "personal";
  const shop = $("taskType").value === "SHOPPING";
  const data = { type: shop ? "SHOPPING" : "TASK", title, isCompleted: false, status: "Pending", createdAt: Date.now(), updatedAt: Date.now(),
    createdByUid: S.user.uid, createdByName: S.profile.name || S.user.displayName || "", assignedToName: $("taskWho").value.trim(), isDeleted: false };
  if (shop) data.listName = "Groceries";
  if ($("taskDue").value) data.dueDateMillis = noon($("taskDue").value);
  $("taskTitle").value = "";
  try { await setDoc(taskRef(newId(), priv), data); toast(shop ? "Added to shopping" : "Task added"); } catch (err) { toast("Could not add: " + err.code); }
});
function renderTrips() {
  if (!$("tripList")) return;
  const trips = (S.space === "personal" ? [] : (S.shared.trips || [])).filter((t) => !t.isDeleted).sort((a, b) => num(a.startDateMillis || a.startMillis) - num(b.startDateMillis || b.startMillis));
  $("tripList").innerHTML = trips.map((t) => { const st = num(t.startDateMillis || t.startMillis), en = num(t.endDateMillis || t.endMillis);
    return `<li><div><b>${esc(t.title || t.destination || "Trip")}</b><div class="small muted">${[t.title && t.destination && t.destination !== t.title ? t.destination : "", st ? fmtDate(st) : "", en ? "to " + fmtDate(en) : "", num(t.estimatedBudgetInr || t.budget) ? "Budget " + inr(num(t.estimatedBudgetInr || t.budget)) : "", t.travellers || ""].filter(Boolean).map(esc).join(" · ")}</div></div></li>`; }).join("")
    || `<li class="muted small">${S.space === "personal" ? "Trips are family records. Switch to Everything or Family space." : "No trips yet."}</li>`;
}
$("space").value = S.space;
$("space").addEventListener("change", (e) => { S.space = e.target.value; localStorage.setItem("fh_space", S.space); toast(S.space === "personal" ? "Personal space: only your Only-me records" : S.space === "family" ? "Family space: records shared with the family" : "Everything you can see"); render(); });

$("evDate").value = todayStr();
$("evForm").addEventListener("submit", async (e) => {
  e.preventDefault(); if (DEMO) return toast("Demo: nothing is saved");
  const title = $("evTitle").value.trim(); if (!title) return;
  const [y, m, d] = $("evDate").value.split("-").map(Number); const [hh, mm] = ($("evTime").value || "09:00").split(":").map(Number);
  const mins = Number($("evDur").value); const start = mins >= 1440 ? new Date(y, m - 1, d, 0, 0).getTime() : new Date(y, m - 1, d, hh, mm).getTime();
  const priv = $("evPrivate").checked || !S.familyId || S.space === "personal";
  const data = { title, familyId: priv ? "" : S.familyId, category: "Family", startTimeMillis: start, endTimeMillis: start + mins * 60000, recurrence: "NONE", isDeleted: false,
    reminderMinutesBefore: 30, createdByUid: S.user.uid, createdByName: S.profile.name || S.user.displayName || "", notes: "", createdAt: Date.now(), updatedAt: Date.now() };
  const id = newId(); const ref = priv ? doc(db, "users", S.user.uid, "events", id) : doc(db, "families", S.familyId, "events", id);
  $("evTitle").value = "";
  try { await setDoc(ref, data); toast("Event added. It shows on the phone at once."); } catch (err) { toast("Could not add: " + err.code); }
});

function renderDocs() {
  const docs = itemsOf(["document", "vault", "policy", "vehicle"]).sort((a, b) => String(a.title).localeCompare(String(b.title)));
  $("docList").innerHTML = docs.map((r) => {
    const exp = num(r.expiryMillis || r.expiryDateMillis || r.renewalMillis || r.dueMillis);
    const soon = exp && exp < Date.now() + 30 * DAY;
    return `<li><div><b>${esc(r.title)}</b><div class="small muted">${esc(r.category || r.type)}${r.memberName ? " · " + esc(r.memberName) : ""}${r._private ? " · Only me" : ""}</div></div><span class="small ${soon ? "warn" : ""}">${exp ? (exp < Date.now() ? "Expired " : "Renews ") + fmtDate(exp) : ""}</span></li>`;
  }).join("") || `<li class="muted">No documents saved yet.</li>`;
}

function renderSearch() {
  const q = $("q").value.trim().toLowerCase();
  if (q.length < 2) { $("qList").innerHTML = `<li class="muted">Type at least 2 letters.</li>`; return; }
  const hit = (...xs) => xs.join(" ").toLowerCase().includes(q);
  const out = [];
  allExpenses().filter((r) => hit(r.title, r.category, r.notes, sourceOf(r))).slice(0, 30).forEach((r) => out.push(["Money", r.title || r.category, inr(r.amountInr) + " · " + fmtDate(num(r.dateMillis)), "money"]));
  S.messages.filter((m) => !m.deletedForAll && hit(m.text)).slice(-20).forEach((m) => out.push(["Chat", m.text, (m.senderName || "") + " · " + fmtDate(num(m.clientAt)), "chat"]));
  allItems().filter((r) => hit(r.title, r.notes, r.category, r.bank)).slice(0, 40).forEach((r) => out.push([String(r.type || "item").replace("_", " "), r.title, r.category || "", r.type === "reminder" ? "plan" : FIN_TYPES.includes(r.type) ? "money" : "docs"]));
  allEvents().filter((e) => hit(e.title)).slice(0, 20).forEach((e) => out.push(["Event", e.title, fmtDate(num(e.startTimeMillis)), "plan"]));
  $("qList").innerHTML = out.map(([k, t, s, go]) => `<li class="click" data-go="${go}"><div><b>${esc(t)}</b><div class="small muted">${esc(s)}</div></div><span class="tag">${esc(k)}</span></li>`).join("") || `<li class="muted">Nothing found.</li>`;
}
$("q").addEventListener("input", render);
$("qList").addEventListener("click", (e) => { const li = e.target.closest("[data-go]"); if (li) show(li.dataset.go); });

// ---------- add, edit and delete transactions ----------
$("txCategory").innerHTML = CATEGORIES.map((c) => `<option>${c}</option>`).join("");
let editing = null; // the transaction being edited, or null when adding
function paidOptions() {
  return `<option value="UPI|">UPI (no card or account)</option><option value="Cash|">Cash</option><option value="Wallet|">Wallet</option><option value="FASTag|">FASTag</option>` +
    itemsOf(FIN_TYPES).map((r) => `<option value="${r.type}|${esc(r.id)}">${esc(r.title)}${r.last4 && !String(r.title).includes(r.last4) ? " ••" + esc(r.last4) : ""}</option>`).join("");
}
function openTx(rec) {
  editing = rec || null;
  $("txPaid").innerHTML = paidOptions();
  const cats = new Set(CATEGORIES); if (rec && rec.category && !cats.has(rec.category)) $("txCategory").insertAdjacentHTML("beforeend", `<option>${esc(rec.category)}</option>`);
  $("txHead").textContent = rec ? "Edit transaction" : "Add transaction";
  $("txDelete").classList.toggle("hidden", !rec); $("txDelete").textContent = "Delete"; delete $("txDelete").dataset.armed;
  $("txPrivateRow").classList.toggle("hidden", !!rec);
  const t = rec ? T(rec) : "EXPENSE";
  $("txKindRow").classList.toggle("hidden", !!rec && t !== "EXPENSE" && t !== "INCOME");
  document.querySelector(`input[name="kind"][value="${t === "INCOME" ? "INCOME" : "EXPENSE"}"]`).checked = true;
  $("txTitle").value = rec ? (rec.title || "") : "";
  $("txAmount").value = rec ? num(rec.amountInr) : "";
  const dt = rec ? new Date(num(rec.dateMillis)) : new Date();
  $("txDate").value = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  $("txCategory").value = rec ? (rec.category || "Other") : "Groceries";
  let paid = "UPI|";
  if (rec) {
    const item = itemsOf(FIN_TYPES).find((it) => touches(rec, it));
    if (item) paid = item.type + "|" + item.id;
    else if (["Cash", "Wallet", "FASTag"].includes(rec.paymentMethod)) paid = rec.paymentMethod + "|";
  }
  $("txPaid").value = paid; if (!$("txPaid").value) $("txPaid").value = "UPI|";
  $("txPaid").dataset.initial = $("txPaid").value;
  // Card bill payments, transfers and other moves keep where the money went; only their details are edited here.
  $("txPaid").classList.toggle("hidden", !!rec && t !== "EXPENSE" && t !== "INCOME");
  $("txDialog").showModal(); $("txTitle").focus();
}
$("btnAddTx").addEventListener("click", () => openTx(null));
$("txList").addEventListener("click", (e) => {
  const li = e.target.closest("li[data-id]"); if (!li) return;
  const rec = allExpenses().find((r) => r.id === li.dataset.id && String(!!r._private) === li.dataset.priv);
  if (rec) openTx(rec);
});
const txRef = (rec) => rec._private ? doc(db, "users", S.user.uid, "expenses", rec.id) : doc(db, "families", S.familyId, "expenses", rec.id);
$("txDelete").addEventListener("click", async () => {
  const b = $("txDelete");
  if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Tap again to delete"; return; }
  const rec = editing; $("txDialog").close(); vibrate();
  if (DEMO) { toast("Demo: nothing is saved"); return; }
  try {
    // Same as the phone: "Only me" entries go at once; family entries are hidden (admins can restore them).
    if (rec._private) await deleteDoc(txRef(rec));
    else await updateDoc(txRef(rec), { isDeleted: true, deletedAt: Date.now(), deletedByUid: S.user.uid });
    toast("Deleted");
  } catch (err) { toast("Could not delete: " + err.code); }
});
$("txForm").addEventListener("submit", async (e) => {
  if (e.submitter && e.submitter.value === "cancel") return;
  e.preventDefault();
  const amt = Number($("txAmount").value);
  if (!(amt > 0)) { toast("Enter an amount"); return; }
  const kind = document.querySelector('input[name="kind"]:checked').value;
  const [ptype, pref] = $("txPaid").value.split("|");
  const item = itemsOf(FIN_TYPES).find((r) => r.id === pref);
  const cat = $("txCategory").value;
  const data = {
    title: $("txTitle").value.trim() || cat, amountInr: amt, category: cat, dateMillis: noon($("txDate").value), updatedAt: Date.now(),
    account: "None", card: "None", accountId: "", cardId: "", paymentMethod: "UPI"
  };
  if (!editing || T(editing) === "EXPENSE" || T(editing) === "INCOME") data.type = kind;
  if (item && item.type === "card") { data.card = item.title; data.cardId = item.id; data.paymentMethod = "Credit card"; }
  else if (item && item.type === "debit_card") { data.card = item.title; data.cardId = item.id; data.paymentMethod = "Debit card"; }
  else if (item && item.type === "account") { data.account = item.title; data.accountId = item.id; data.paymentMethod = editing && editing.paymentMethod && !["Credit card", "Debit card", "Cash"].includes(editing.paymentMethod) ? editing.paymentMethod : "UPI"; }
  else if (["Cash", "Wallet", "FASTag"].includes(ptype)) data.paymentMethod = ptype;
  if (editing && ($("txPaid").value === $("txPaid").dataset.initial || $("txPaid").classList.contains("hidden"))) {
    ["account", "card", "accountId", "cardId", "paymentMethod"].forEach((k) => delete data[k]);
  }
  $("txDialog").close(); vibrate();
  try {
    if (editing) { await updateDoc(txRef(editing), data); toast("Saved"); return; }
    Object.assign(data, {
      isDeleted: false, isPaid: true, familyId: S.familyId, memberUid: S.user.uid, memberName: S.profile.name || S.user.displayName || "",
      createdByUid: S.user.uid, createdByName: S.profile.name || S.user.displayName || "", createdAt: Date.now()
    });
    const priv = $("txPrivate").checked || !S.familyId;
    const id = newId();
    await setDoc(priv ? doc(db, "users", S.user.uid, "expenses", id) : doc(db, "families", S.familyId, "expenses", id), data);
    toast("Saved");
  } catch (err) { toast("Could not save: " + err.code); }
});

// ---------- what a card or account is ----------
let editingSrc = null;
$("srcList").addEventListener("click", (e) => {
  const li = e.target.closest("li[data-id]"); if (!li) return;
  editingSrc = itemsOf(FIN_TYPES).find((r) => r.id === li.dataset.id); if (!editingSrc) return;
  $("srcHead").textContent = editingSrc.title;
  const same = itemsOf(FIN_TYPES).filter((r) => r !== editingSrc && r.last4 && r.last4 === editingSrc.last4);
  $("srcInfo").textContent = (editingSrc.bank ? editingSrc.bank + " · " : "") + (editingSrc.last4 ? "ending " + editingSrc.last4 : "") +
    (same.length ? ` · also saved with the same last 4 digits: ${same.map((r) => r.title).join(", ")}` : "");
  $("srcType").value = editingSrc.type;
  $("srcDialog").showModal();
});
$("srcForm").addEventListener("submit", async (e) => {
  if (e.submitter && e.submitter.value === "cancel") return;
  e.preventDefault();
  const rec = editingSrc, type = $("srcType").value;
  $("srcDialog").close();
  if (!rec || type === rec.type) return;
  if (DEMO) { toast("Demo: nothing is saved"); return; }
  const upd = { type, updatedAt: Date.now() };
  if (type === "account" && !rec.category) upd.category = "Savings";
  const ref = rec._private ? doc(db, "users", S.user.uid, "items", rec.id) : doc(db, "families", S.familyId, "items", rec.id);
  try { await updateDoc(ref, upd); toast("Saved as " + $("srcType").selectedOptions[0].text.toLowerCase()); } catch (err) { toast("Could not change: " + err.code); }
});


// ---------- desktop tools: select and set category, export, print, shortcuts, reminder alerts ----------
S.sel = new Set(); S.selecting = false;
$("bulkCat").innerHTML = CATEGORIES.map((c) => `<option>${c}</option>`).join("");
function updateBulk() { $("bulkBar").classList.toggle("hidden", !S.selecting); $("bulkCount").textContent = `${S.sel.size} selected`; $("btnSelect").textContent = S.selecting ? "Done" : "Select"; }
$("btnSelect").addEventListener("click", () => { S.selecting = !S.selecting; S.sel.clear(); updateBulk(); render(); });
$("txList").addEventListener("click", (e) => {
  if (!S.selecting) return;
  const li = e.target.closest("li[data-id]"); if (!li) return;
  e.stopImmediatePropagation();
  const k = li.dataset.id + "|" + (li.dataset.priv === "true");
  if (S.sel.has(k)) S.sel.delete(k); else S.sel.add(k);
  const cb = li.querySelector(".sel"); if (cb) cb.checked = S.sel.has(k);
  updateBulk();
}, true);
$("btnBulkApply").addEventListener("click", async () => {
  if (!S.sel.size) { toast("Select some transactions first"); return; }
  if (DEMO) { toast("Demo: nothing is saved"); return; }
  const cat = $("bulkCat").value; let n = 0;
  const b = writeBatch(db);
  for (const k of S.sel) {
    const [id, p] = k.split("|");
    b.update(p === "true" ? doc(db, "users", S.user.uid, "expenses", id) : doc(db, "families", S.familyId, "expenses", id), { category: cat, updatedAt: Date.now() }); n++;
    if (n >= 450) break; // a batch holds 500 writes
  }
  try { await b.commit(); toast(`${n} set to ${cat}`); S.sel.clear(); S.selecting = false; updateBulk(); render(); } catch (err) { toast("Could not change: " + err.code); }
});
function download(name, text, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const csvCell = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? "'" : "") + t.replace(/"/g, '""')}"` : t; };
function exportRows() { return (S.shownTx || []).map((r) => ({ date: new Date(num(r.dateMillis)).toISOString().slice(0, 10), type: T(r), title: r.title || "", category: r.category || "",
  amount: num(r.amountInr), paidFrom: sourceOf(r), paymentMethod: r.paymentMethod || "", onlyMe: !!r._private, notes: r.notes || "" })); }
$("btnCsv").addEventListener("click", () => {
  const rows = exportRows(); if (!rows.length) { toast("Nothing to export"); return; }
  const head = Object.keys(rows[0]);
  download(`sara-ai-transactions-${todayStr()}.csv`, "﻿" + [head.join(","), ...rows.map((r) => head.map((k) => csvCell(r[k])).join(","))].join("\n"), "text/csv");
});
$("btnJson").addEventListener("click", () => {
  const rows = exportRows(); if (!rows.length) { toast("Nothing to export"); return; }
  download(`sara-ai-transactions-${todayStr()}.json`, JSON.stringify({ app: "SARA AI", exportedAt: new Date().toISOString(), transactions: rows }, null, 2), "application/json");
});
$("btnPrint").addEventListener("click", () => window.print());
let gPending = 0;
document.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (e.key === "Escape") { const sh = $("moreSheet"); if (sh) sh.remove(); return; }
  if (tag === "input" || tag === "textarea" || tag === "select" || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]") || !S.user) return;
  const go = { h: "home", m: "money", c: "chat", r: "plan", d: "docs", a: "ai", s: "settings" };
  if (gPending && go[e.key]) { e.preventDefault(); gPending = 0; show(go[e.key]); return; }
  gPending = 0;
  if (e.key === "g") { gPending = 1; setTimeout(() => (gPending = 0), 1200); }
  else if (e.key === "/") { e.preventDefault(); show("search"); }
  else if (e.key === "n") { e.preventDefault(); show("money"); $("btnAddTx").click(); }
  else if (e.key === "?") toast("/ search · n new · g h Home, g m Money, g c Chat, g r Reminders");
});
const notified = new Set();
function notifyState() { $("notifyState").textContent = !("Notification" in window) ? "Not supported in this browser" : Notification.permission === "granted" ? "On" : Notification.permission === "denied" ? "Blocked in browser settings" : "Off"; }
notifyState();
$("btnNotify").addEventListener("click", async () => { if ("Notification" in window) { await Notification.requestPermission(); notifyState(); } });
function reminderAt(r) {
  const d = new Date(num(r.dateMillis)); const [h, m] = String(r.time || "").split(":").map(Number);
  return Number.isFinite(h) ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m || 0).getTime() : null;
}
setInterval(() => {
  if (!S.user || !("Notification" in window) || Notification.permission !== "granted") return;
  const now = Date.now();
  for (const r of remindersList()) {
    const at = reminderAt(r); if (r.done || at == null || notified.has(r.id + at)) continue;
    if (at <= now && at > now - 120000) { notified.add(r.id + at); try { new Notification("SARA AI reminder", { body: r.title, icon: "icon-192.png", tag: r.id }); } catch (err) {} }
  }
}, 30000);

// ---------- assistant (the person's own free Gemini key, kept in this browser only) ----------
$("geminiKey").value = localStorage.getItem("fh_gemini") ? "••••••••" : "";
$("btnSaveKey").addEventListener("click", () => {
  const v = $("geminiKey").value.trim();
  if (v && !v.startsWith("••")) { localStorage.setItem("fh_gemini", v); toast("Key saved in this browser"); }
  else if (!v) { localStorage.removeItem("fh_gemini"); toast("Key removed"); }
  $("geminiKey").value = localStorage.getItem("fh_gemini") ? "••••••••" : "";
  aiNote();
});
function aiNote() { $("aiNote").textContent = localStorage.getItem("fh_gemini") ? "Answers use your own Gemini key. Only a short summary of your data is sent." : "Add your free Gemini key in Settings to ask anything. Money questions below are answered here without AI."; }
aiNote();
// Conversations are shared with the Android app: users/{uid}/aiChats/{id}, owner only. Fields: t title, u updated
// (ms), p pinned, ar archived, del deleted (tombstone), m messages as JSON text in the app's format
// ({me, x text, md model, l handled without AI, e error, s sources, ac action cards}). Start on one device, continue on the other.
let aiSynced = false;
S.aiChats = []; S.aiCur = null; // the open conversation: {id, t, u, p, ar, msgs}
function aiParse(r) { let m = []; try { m = JSON.parse(r.m || "[]"); } catch (e) {} return { id: r.id, t: r.t || "", u: num(r.u), p: !!r.p, ar: !!r.ar, msgs: m }; }
function aiList() { return S.aiChats.filter((r) => !r.del).map(aiParse); }
function aiSave(c) {
  c.u = Date.now();
  if (!c.t) c.t = (c.msgs.find((m) => m.me)?.x || "Conversation").slice(0, 48);
  const msgs = c.msgs.slice(-200);
  const rec = { id: c.id, t: c.t, u: c.u, p: c.p, ar: c.ar, del: false, n: msgs.length, m: JSON.stringify(msgs), dev: "web" };
  if (DEMO) { S.aiChats = [rec, ...S.aiChats.filter((r) => r.id !== c.id)]; render(); return Promise.resolve(); }
  return setDoc(doc(db, "users", S.user.uid, "aiChats", c.id), { t: c.t, u: c.u, p: c.p, ar: c.ar, del: false, n: msgs.length,
    m: JSON.stringify(msgs), dev: "web", at: serverTimestamp() }).catch((e) => toast("Not saved: " + e.code));
}
function aiDelete(id) {
  if (DEMO) { S.aiChats = S.aiChats.filter((r) => r.id !== id); render(); return Promise.resolve(); }
  return setDoc(doc(db, "users", S.user.uid, "aiChats", id), { t: "", u: Date.now(), p: false, ar: false, del: true, n: 0, m: "[]", dev: "web", at: serverTimestamp() });
}
function aiMsgEl(m) {
  const d = document.createElement("div"); d.className = "msg " + (m.me ? "me" : ""); d.textContent = m.x || "";
  if (!m.me && m.s?.length) { const s = document.createElement("div"); s.className = "src"; s.textContent = "Sources: " + m.s.map((x) => x.t || x.u).join(" · "); d.appendChild(s); }
  if (!m.me && m.ac?.length) { const s = document.createElement("div"); s.className = "src"; s.textContent = "Action card: open on the phone to run or undo."; d.appendChild(s); }
  return d;
}
function renderAi() {
  if (!$("aiConvs")) return;
  const all = aiList(); const showAr = $("aiArchived").checked; const f = $("aiFind").value.trim().toLowerCase();
  if (S.aiCur) { const live = all.find((c) => c.id === S.aiCur.id); if (live && live.u > S.aiCur.u && !S.aiBusy) S.aiCur = live;
    if (!live && S.aiChats.some((r) => r.id === S.aiCur.id && r.del)) S.aiCur = null; }
  const list = all.filter((c) => c.ar === showAr).filter((c) => !f || c.t.toLowerCase().includes(f) || c.msgs.some((m) => (m.x || "").toLowerCase().includes(f)))
    .sort((a, b) => (b.p - a.p) || (b.u - a.u));
  $("aiConvs").innerHTML = list.map((c) => `<li data-id="${esc(c.id)}" class="${S.aiCur?.id === c.id ? "on" : ""}" tabindex="0">${c.p ? "📌 " : ""}<span class="t">${esc(c.t || "Conversation")}</span><span class="d">${fmtDate(c.u)}</span></li>`).join("")
    || `<li class="muted small">${showAr ? "No archived conversations." : "No conversations yet."}</li>`;
  $("aiSync").textContent = aiSynced ? "Synced with your account: the same conversations as the SARA AI app." : "Connecting…";
  $("aiTitle").textContent = S.aiCur?.t || "New conversation";
  const log = $("aiLog"); const key = JSON.stringify(S.aiCur?.msgs || []) + (S.aiPending || "");
  if (log.dataset.key === key) return; log.dataset.key = key; log.innerHTML = "";
  (S.aiCur?.msgs || []).forEach((m) => log.appendChild(aiMsgEl(m)));
  if (S.aiPending) log.appendChild(aiMsgEl({ me: false, x: S.aiPending }));
  log.scrollTop = 1e9;
}
$("aiConvs").addEventListener("click", (e) => { const li = e.target.closest("li[data-id]"); if (!li) return; S.aiCur = aiList().find((c) => c.id === li.dataset.id) || null; renderAi(); });
$("aiConvs").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.click(); });
$("aiFind").addEventListener("input", renderAi); $("aiArchived").addEventListener("change", renderAi);
$("aiNew").addEventListener("click", () => { S.aiCur = null; renderAi(); $("aiText").focus(); });
$("aiMore").addEventListener("click", () => { if (!S.aiCur) return toast("Open a conversation first"); const m = $("aiMenu");
  m.querySelector('[data-act="pin"]').textContent = S.aiCur.p ? "Unpin" : "Pin"; m.querySelector('[data-act="archive"]').textContent = S.aiCur.ar ? "Restore" : "Archive"; m.classList.toggle("hidden"); });
document.addEventListener("click", (e) => { if (!e.target.closest("#aiMenu, #aiMore")) $("aiMenu").classList.add("hidden"); });
$("aiMenu").addEventListener("click", async (e) => {
  const act = e.target.dataset.act; const c = S.aiCur; $("aiMenu").classList.add("hidden"); if (!act || !c) return;
  if (act === "pin") { c.p = !c.p; await aiSave(c); }
  if (act === "archive") { c.ar = !c.ar; await aiSave(c); S.aiCur = null; }
  if (act === "rename") { const t = prompt("Conversation title", c.t); if (t != null && t.trim()) { c.t = t.trim().slice(0, 80); await aiSave(c); } }
  if (act === "export") { const text = c.msgs.map((m) => (m.me ? "You: " : "SARA AI: ") + m.x).join("\n\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = (c.t || "conversation").replace(/[^\w -]/g, "") + ".txt"; a.click(); }
  if (act === "delete") { if (!confirm("Delete this conversation on all your devices?")) return; await aiDelete(c.id); S.aiCur = null; toast("Conversation deleted"); }
  renderAi();
});
function context() {
  const ex = allExpenses(); const mk = monthKey(Date.now());
  const m = ex.filter((r) => monthKey(num(r.dateMillis)) === mk);
  const spent = spentOf(m);
  const cats = byCategory(m.filter(isSpend)).map(([k, v]) => `${k} ${inr(v)}`).join(", ");
  const recent = ex.slice(0, 25).map((r) => `${fmtDate(num(r.dateMillis))} ${T(r) === "INCOME" ? "+" : isMove(r) ? "move " : "-"}${Math.round(num(r.amountInr))} ${r.title} [${r.category}; ${sourceOf(r)}]`).join("\n");
  const rem = remindersList().filter((r) => !r.done).slice(0, 15).map((r) => `${fmtDate(num(r.dateMillis))} ${r.time || ""} ${r.title}`).join("\n");
  return `Today ${new Date().toDateString()}. Currency INR.\nThis month spent ${inr(spent)}. By category: ${cats}.\nRecent transactions:\n${recent}\nOpen reminders:\n${rem}`;
}
function localAnswer(q) {
  const s = q.toLowerCase();
  if (/spen|expense|kharch/.test(s)) {
    const mk = monthKey(Date.now()); const m = allExpenses().filter((r) => monthKey(num(r.dateMillis)) === mk && isSpend(r));
    const tot = m.reduce((a, r) => a + spendAmt(r), 0);
    return `This month you have spent ${inr(tot)} across ${m.length} entries. Top: ${byCategory(m).slice(0, 3).map(([k, v]) => `${k} ${inr(v)}`).join(", ") || "none"}.`;
  }
  if (/remind|due|today/.test(s)) {
    const r = remindersList().filter((x) => !x.done).slice(0, 5);
    return r.length ? "Next reminders: " + r.map((x) => `${x.title} (${fmtDate(num(x.dateMillis))}${x.time ? " " + x.time : ""})`).join("; ") : "No open reminders.";
  }
  return "";
}
// Action gateway (same rules as the Android app's ActionIntent): "remove/delete/archive … reminders older than …"
// is an action with a preview and confirmation, never a list of bills. Only reminders change; Undo is offered.
function gatewayParse(text) {
  const s = " " + text.toLowerCase().replace(/\s+/g, " ").trim() + " ";
  if (!/\b(reminders?|alerts?|alarms?|nudges?)\b/.test(s)) return null;
  const verb = /\b(remove|delete|clear|erase|get rid of|clean ?up|hata(o|do)?|mita(o|do)?)\b/.test(s) ? "delete"
    : /\barchive\b/.test(s) ? "archive" : /\b(mark|set)\b.{0,40}\b(done|complete|completed|paid)\b/.test(s) ? "done" : null;
  if (!verb) return null;
  const N = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 }, U = { day: 1, week: 7, month: 30, year: 365 };
  const m = s.match(/\b(older than|more than|over|before)\s+(a|an|one|two|three|four|\d+)\s*(day|week|month|year)s?\b/) || s.match(/\b()(a|an|one|two|three|four|\d+)\s*(day|week|month|year)s?\s+(old|ago)\b/);
  const older = m ? (N[m[2]] || parseInt(m[2]) || 1) * U[m[3]] : null;
  const overdue = /\b(overdue|past|old|expired|missed|previous)\b/.test(s) || older != null;
  const kw = []; for (const k of ["credit card", "card", "bill", "emi", "loan", "insurance", "premium", "rent", "electricity", "recharge", "subscription", "medicine", "birthday", "tax", "fee", "school"])
    if (new RegExp("\\b" + k + "s?\\b").test(s) && !kw.some((x) => x.includes(k))) kw.push(k);
  return { verb, older, overdue, kw, all: /\b(all|every|each)\b/.test(s) };
}
function gatewaySelect(a, rems, now) {
  return rems.filter((r) => {
    const d = r.dateMillis == null ? null : num(r.dateMillis);
    const dateOk = a.older != null ? d != null && d < now - a.older * DAY : a.overdue ? d != null && d < now : a.all;
    const t = ((r.title || "") + " " + (r.category || "")).toLowerCase();
    return dateOk && (!a.kw.length || a.kw.some((k) => t.includes(k) || (k === "bill" && /\b(emi|card|electricity|recharge|rent|premium|insurance|due)\b/.test(t))));
  });
}
async function gatewayRun(q) {
  const a = gatewayParse(q); if (!a) return null;
  if (a.older == null && !a.overdue && !a.all) return "Which reminders? Say for example \"older than a week\", \"overdue\" or \"all card reminders\". Nothing has been changed.";
  const picked = gatewaySelect(a, remindersList().filter((r) => a.verb !== "done" || !r.done), Date.now());
  const what = (a.kw.length ? a.kw.join(" / ") + " " : "") + "reminders" + (a.older != null ? ` dated more than ${a.older} day(s) ago` : a.overdue ? " whose date has passed" : "");
  if (!picked.length) return `I found no ${what}. Nothing was changed.`;
  const list = picked.slice(0, 12).map((r) => `• ${r.title || "Reminder"} (${fmtDate(num(r.dateMillis))})`).join("\n") + (picked.length > 12 ? `\n…and ${picked.length - 12} more.` : "");
  const word = a.verb === "delete" ? "Remove" : a.verb === "archive" ? "Archive" : "Mark done";
  if (!confirm(`${word} ${picked.length} ${what}?\n\n${list}\n\nOnly these reminders change. Bills, payments and transactions are not touched.`))
    return `I found ${picked.length} ${what}:\n${list}\n\nNot changed (you cancelled).`;
  if (DEMO) return `Demo: would ${word.toLowerCase()} ${picked.length} reminders. Nothing is saved.`;
  const now = Date.now(); const f = a.verb === "delete" ? { isDeleted: true, deletedAt: now, updatedAt: now } : a.verb === "archive" ? { archived: true, done: true, updatedAt: now } : { done: true, updatedAt: now };
  const undoF = a.verb === "delete" ? { isDeleted: false, updatedAt: now } : a.verb === "archive" ? { archived: false, done: false, updatedAt: now } : { done: false, updatedAt: now };
  const ref = (r) => r._private ? doc(db, "users", S.user.uid, "items", r.id) : doc(db, "families", S.familyId, "items", r.id);
  const b = writeBatch(db); picked.forEach((r) => b.update(ref(r), f)); await b.commit();
  S.lastGateway = () => { const u = writeBatch(db); picked.forEach((r) => u.update(ref(r), undoF)); return u.commit(); };
  toast(`${word}: ${picked.length} reminders. Type "undo" to restore.`);
  return `${word === "Remove" ? "Removed" : word === "Archive" ? "Archived" : "Marked done"} ${picked.length} ${what}:\n${list}\n\nType "undo" to restore them.`;
}
$("aiForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("aiText").value.trim(); if (!q || S.aiBusy) return;
  $("aiText").value = "";
  const c = S.aiCur || { id: crypto.randomUUID(), t: "", u: 0, p: false, ar: false, msgs: [] };
  S.aiCur = c;
  if (/^undo\b/i.test(q) && S.lastGateway) { const u = S.lastGateway; S.lastGateway = null; await u().catch(() => {});
    c.msgs.push({ me: true, x: q, l: true }, { me: false, x: "Restored.", l: true }); await aiSave(c); renderAi(); return; }
  const g = await gatewayRun(q).catch((err) => "Could not change reminders: " + (err.code || err.message));
  if (g) { c.msgs.push({ me: true, x: q, l: true }, { me: false, x: g, l: true }); await aiSave(c); renderAi(); return; }
  const key = localStorage.getItem("fh_gemini");
  const local = localAnswer(q);
  if (!key || (local && /spen|expense|kharch|remind|due/.test(q.toLowerCase()) && q.length < 60)) {
    c.msgs.push({ me: true, x: q, l: true }, { me: false, x: local || "Add your free Gemini key in Settings for full answers.", l: true });
    await aiSave(c); renderAi(); return;
  }
  c.msgs.push({ me: true, x: q }); aiSave(c);
  S.aiBusy = true; S.aiPending = "…"; renderAi();
  // The conversation so far (not answers made without AI, not errors), so follow-up questions keep their context.
  const turns = c.msgs.filter((m) => !m.l && !m.e).slice(-12);
  const contents = turns.map((m, i) => ({ role: m.me ? "user" : "model", parts: [{ text: i === turns.length - 1 ? context() + "\n\nQuestion: " + m.x : m.x }] }));
  const body = { systemInstruction: { parts: [{ text: "You are SARA AI, a warm, concise family assistant. Use the family data given. Use ₹ and Indian number format. Never invent transactions." }] }, contents };
  let answer = null, model = "", err = "";
  for (const m of ["gemini-flash-lite-latest", "gemini-flash-latest"]) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body)
      });
      const j = await r.json();
      if (!r.ok) { err = "Gemini: " + (j.error?.message || r.status); if (r.status === 429 || r.status === 404 || r.status >= 500) continue; break; }
      answer = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim() || "No answer."; model = m; break;
    } catch (ex) { err = "Could not reach Gemini: " + ex.message; }
  }
  S.aiBusy = false; S.aiPending = "";
  if (answer) c.msgs.push({ me: false, x: answer, md: model });
  else c.msgs.push({ me: false, x: local || err || "Gemini is busy right now. Try again in a minute.", e: !local, l: !!local });
  await aiSave(c); renderAi();
});

// ---------- install as an app ----------
let installEvt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; $("btnInstall").disabled = false; });
$("btnInstall").addEventListener("click", async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $("btnInstall").disabled = true; });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
window.addEventListener("hashchange", () => { const t = location.hash.slice(1); if (t in TITLES) show(t); });
window.addEventListener("online", () => toast("Back online"));
window.addEventListener("offline", () => toast("Offline: changes are saved and sent later"));
