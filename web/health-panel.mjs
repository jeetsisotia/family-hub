import {
  healthOverview, healthPlan, healthDayKey, healthRecordKey, periodDayKind,
  GYM_EXERCISES, GYM_PLANS, PERIOD_FLOWS, PERIOD_SYMPTOMS, gymVolume, medicineFrequency,
} from "./health-tools.mjs";
import { recordDateInput, recordDateToMillis } from "./record-catalog.mjs";
import { stepTrend, summarizePrivateSteps } from "./steps-activity.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const dateLabel = (millis) => Number.isFinite(millis) ? new Date(millis).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Date not recorded";
const count = (value) => Number.isFinite(value) ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value) : "—";
const privacy = (row) => row._private ? "Only me" : "Family";
const selector = (row) => ({ id: row.id, private: !!row._private });
const operationId = () => crypto.randomUUID();

/**
 * Adapter: {getState,captureScope,assertScope,canWrite,commitIntent,openRecord?}.
 * State: {items,activity,user:{uid,name|displayName},familyId,space,now?}.
 * activity is users/{uid}/activity, an array of {id,...data,_private:true}.
 * canWrite(private,type) maps habit to Tasks and the other records to Health.
 * commitIntent re-reads healthPlan.reads, overlays withHealthDocuments and
 * recomputes inside a transaction before writing. Nothing writes from this UI
 * without that adapter. reset() must run on account/family lifetime changes.
 */
export function mountHealthPanel(container, adapter) {
  if (!container || !adapter?.getState || !adapter.captureScope || !adapter.assertScope || !adapter.canWrite || !adapter.commitIntent) throw new Error("Health tools require state, permission, session and transaction adapters.");
  container.dataset.healthPanel = "";
  const addButton = (type, title) => adapter.openRecord ? `<button class="btn" type="button" data-health-add="${type}">${title}</button>` : "";
  container.innerHTML = `
    <style>
      [data-health-panel] .health-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}
      [data-health-panel] .health-tabs [aria-pressed="true"]{color:var(--accent);border-color:var(--accent);background:color-mix(in srgb,var(--accent) 10%,transparent)}
      [data-health-panel] .health-number{font-size:1.8rem;font-weight:750;letter-spacing:-.04em;margin:10px 0}
      [data-health-panel] .health-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:14px;margin-bottom:16px}
      [data-health-panel] .health-list li{gap:12px;align-items:flex-start;flex-wrap:wrap}
      [data-health-panel] .health-list li>div:first-child{flex:1 1 180px;min-width:0;overflow-wrap:anywhere}
      [data-health-panel] .health-form{display:grid;gap:12px}
      [data-health-panel] .health-form label{display:grid;gap:5px}
      [data-health-panel] .health-form :is(input,select,textarea){width:100%;min-width:0}
      [data-health-panel] .health-symptoms{display:flex;gap:8px 14px;flex-wrap:wrap;border:1px solid var(--line);border-radius:12px;padding:12px}
      [data-health-panel] .health-symptoms label{display:flex;align-items:center;gap:6px;font-size:.86rem}
      [data-health-panel] .health-symptoms input{width:auto}
      [data-health-panel] .health-calendar{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:4px;text-align:center;font-size:.86rem}
      [data-health-panel] .health-calendar td{height:38px;border-radius:8px;background:color-mix(in srgb,var(--line) 40%,transparent)}
      [data-health-panel] .health-calendar [data-kind="period"]{background:#b82750;color:white}
      [data-health-panel] .health-calendar [data-kind="predicted"]{outline:1px dashed #b82750;outline-offset:-2px}
      [data-health-panel] .health-calendar [data-kind="fertile"]{background:color-mix(in srgb,#17968a 25%,transparent)}
      [data-health-panel] .health-calendar [data-kind="ovulation"]{background:color-mix(in srgb,#8861cf 35%,transparent)}
      [data-health-panel] .health-calendar [aria-current="date"]{box-shadow:inset 0 0 0 2px var(--accent);font-weight:750}
      [data-health-panel] .health-calendar td:empty{background:none}
      [data-health-panel] .health-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
      [data-health-panel] .health-session{border-left:3px solid var(--accent)}
      [data-health-panel] dialog{max-height:calc(100dvh - 32px);overflow:auto}
      [data-health-panel] .health-exercise-library{max-height:320px;overflow:auto}
      [data-health-panel] .health-set-row{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
      [data-health-panel] .health-table-wrap{overflow-x:auto}
      [data-h="stepRing"]{width:64px;height:64px;display:grid;place-items:center;border-radius:50%;color:var(--fg);
        background:radial-gradient(circle closest-side,var(--card) 74%,transparent 76%),conic-gradient(var(--good) var(--step-progress,0%),var(--line) 0);}
      [data-h="stepRing"][hidden]{display:none}
      [data-h="stepDays"]{display:flex;overflow-x:auto;padding:4px;margin-bottom:8px;gap:4px}
      [data-h="stepDays"] li{flex:1 0 44px;display:block;border:0;padding:0}
      [data-h="stepDays"] li:only-child:not(:has(button)){flex:1 0 auto}
      .step-mark{width:100%;height:122px;display:grid;grid-template-rows:1fr auto;gap:6px;justify-items:center;
        background:none;color:var(--fg);border:1px solid transparent;border-radius:8px;padding:4px;cursor:pointer}
      .step-mark[aria-pressed="true"]{border-color:var(--accent);background:var(--surface,var(--card))}
      .step-mark .step-bar{width:65%;height:max(3px,var(--step-value));align-self:end;border-radius:5px 5px 0 0;background:var(--good)}
      .step-mark[data-missing] .step-bar{background:var(--line)}
    </style>
    <div class="card"><div class="eyebrow">Small daily check-ins</div><h3>Your health journal</h3>
      <p class="small muted">Log what you did and see the records you entered. Water, periods and gym sessions are saved Only me. Medicine and habit check-ins keep each record's chosen privacy.</p>
      <p data-h="status" class="small" role="status" aria-live="polite"></p>
    </div>
    <nav class="health-tabs" aria-label="Health tools">${[["today", "Today"], ["steps", "Steps & activity"], ["periods", "Periods"], ["gym", "Gym journal"], ["food", "Food diary"]].map(([key, label]) => `<button class="btn" type="button" data-health-tab="${key}" aria-pressed="${key === "today"}">${label}</button>`).join("")}</nav>
    <section data-health-view="today">
      <div class="health-summary">
        <article class="card"><div class="small muted">Water · Only me</div><div class="health-number" data-h="water"></div><p class="small muted" data-h="waterNote"></p><div class="health-actions"><button class="btn" type="button" data-h="waterMinus" aria-label="Remove one logged glass">−1 glass</button><button class="btn primary" type="button" data-h="waterPlus">+1 glass</button></div></article>
        <article class="card"><div class="small muted">Medicine check-ins today</div><div class="health-number" data-h="dosesCount"></div><p class="small muted" data-h="adherence"></p></article>
        <article class="card"><div class="small muted">Logged activity · last 7 days</div><div class="health-number" data-h="minutes"></div><p class="small muted">Minutes from your own workout records.</p>${addButton("workout", "Log a workout")}</article>
        <article class="card"><div class="small muted">Synced steps · Only me</div><div class="health-number" data-h="stepToday">—</div><p class="small muted" data-h="stepTodayNote">Activity appears when the Android app syncs.</p></article>
      </div>
      <article class="card"><div class="row wrap"><h3 class="grow">Medicines today<span data-h="dosesDay"></span></h3>${addButton("medicine", "Add medicine")}</div><ul class="list health-list" data-h="doses"></ul>
        <div class="hidden" data-h="medicineNotesBox"><h4>Packs and stock</h4><ul class="list health-list" data-h="medicineNotes"></ul></div></article>
      <article class="card"><div class="row wrap"><h3 class="grow">Daily habits</h3>${addButton("habit", "Add habit")}</div><ul class="list health-list" data-h="habits"></ul></article>
    </section>
    <section data-health-view="steps" class="hidden">
      <article class="card hidden" data-h="stepBoard"><h3>Steps shared by your family</h3><ul class="list" data-h="stepMembers"></ul></article>
      <div class="health-summary">
        <article class="card"><div class="small muted">Today's synced steps · Only me</div><div class="row wrap"><span data-h="stepRing" hidden></span><div class="health-number" data-h="stepTodayDetail">—</div></div><p class="small muted" data-h="stepGoal">Daily goal comes from your phone.</p></article>
        <article class="card"><div class="small muted">Steps in recorded days · last 7 days</div><div class="health-number" data-h="stepSeven">—</div><p class="small muted" data-h="stepCoverage">No days synced yet.</p></article>
      </div>
      <article class="card" data-h="connectedDevices"><h3>Connected devices</h3>
        <p class="small muted">Your Android app syncs step totals from its configured sources. Manage Health Connect and wearable sources in Android.</p>
        <p class="small muted" data-h="stepLastSync"></p></article>
      <article class="card"><div class="row wrap"><h3 class="grow">Step trends</h3><label>Period <select data-h="stepPeriod"><option value="day">Day</option><option value="week" selected>Week</option><option value="month">Month</option><option value="year">Year</option></select></label><label>Ending on <input type="date" data-h="stepDate"></label></div>
        <ul class="list" data-h="stepDays" aria-label="Private step counts"></ul>
        <p data-h="stepSelection" aria-live="polite"></p>
      </article>
    </section>
    <section data-health-view="periods" class="hidden">
      <article class="card"><div class="row wrap"><h3 class="grow">Period tracker</h3><span class="tag">Only me</span></div><p data-h="periodSummary"></p><p class="small muted" data-h="periodEstimate"></p>
        <div class="health-actions"><button class="btn primary" type="button" data-h="periodToday">Period started today</button><button class="btn" type="button" data-h="periodAdd">Add a past period</button></div>
        <p class="small muted">Calendar estimates only. They are not a diagnosis or a method of contraception.</p>
      </article>
      <div class="grid two"><article class="card"><div class="row wrap"><button class="btn" type="button" data-h="monthPrev" aria-label="Previous period calendar month">‹</button><h3 class="grow" data-h="monthTitle"></h3><button class="btn" type="button" data-h="monthNext" aria-label="Next period calendar month">›</button></div>
        <div data-h="calendar"></div><p class="small muted">Filled pink: logged · outlined: estimated period · teal: estimated fertile window · purple: estimated ovulation.</p></article>
        <article class="card"><h3>Period history</h3><ul class="list health-list" data-h="periods"></ul></article></div>
    </section>
    <section data-health-view="gym" class="hidden">
      <article class="card"><div class="row wrap"><h3 class="grow">Set-by-set workout journal</h3><span class="tag">Only me</span></div>
        <p class="small muted">Choose an existing app plan or log your own session. Save actual weights and repetitions; exercise descriptions come from the mobile app.</p>
        <div class="health-form"><label>Session plan<select data-h="gymPlan"><option value="">My own session</option>${GYM_PLANS.map((plan, i) => `<option value="${i}">${esc(plan.name)}</option>`).join("")}</select></label>
        <div data-h="planDetails"></div><button class="btn primary" type="button" data-h="gymStart">Start session</button></div>
      </article>
      <article class="card health-session hidden" data-h="gymSession">
        <div class="row wrap"><h3 class="grow" data-h="gymTitle">Workout</h3><span class="tag" data-h="elapsed"></span></div>
        <form class="health-form" data-h="setForm"><div class="grid two"><label>Exercise<input data-h="exercise" list="sarahHealthExercises" required maxlength="160" autocomplete="off"><datalist id="sarahHealthExercises">${GYM_EXERCISES.map((row) => `<option value="${esc(row.name)}">`).join("")}</datalist></label>
        <label>Weight (kg; 0 for body weight)<input data-h="weight" type="number" min="0" step="any" value="0" required></label>
        <label>Repetitions (seconds for holds)<input data-h="reps" type="number" min="1" max="100000" step="1" required></label><button class="btn primary" type="submit">Log set</button></div></form>
        <p class="small muted" data-h="exerciseHelp"></p><div data-h="sets"></div>
        <div class="health-actions"><span data-h="rest" role="timer">Rest timer</span>${[60,90,120,180].map((seconds) => `<button class="btn" type="button" data-health-rest="${seconds}">${seconds}s</button>`).join("")}<button class="btn" type="button" data-h="skipRest">Skip rest</button></div>
        <form class="health-form" data-h="gymForm"><div class="grid two"><label>Workout date<input data-h="gymDate" type="date" required></label><label>Minutes (optional; uses session timer if empty)<input data-h="gymMinutes" type="number" min="1" max="1440" step="1" placeholder="From session timer"></label></div>
          <div class="health-actions"><button class="btn" type="button" data-h="gymDiscard">Discard session</button><button class="btn primary" type="submit" data-h="gymSave">Finish and save privately</button></div></form>
      </article>
      <article class="card"><h3>Workout history</h3><p class="small muted" data-h="bests"></p><ul class="list health-list" data-h="gymHistory"></ul></article>
      <details class="card"><summary>Exercise library from the mobile app</summary><div class="health-exercise-library"><ul class="list health-list">${GYM_EXERCISES.map((row) => `<li><div><b>${esc(row.name)}</b><div class="small muted">${esc(row.muscle)} · ${esc(row.equipment)}</div><p class="small">${esc(row.how)}</p></div></li>`).join("")}</ul></div></details>
    </section>
    <section data-health-view="food" class="hidden"><div class="health-summary">
      <article class="card"><div class="small muted">Calories entered today</div><div class="health-number" data-h="foodToday"></div><p class="small muted" data-h="foodMissing"></p></article>
      <article class="card"><div class="small muted">7-day average</div><div class="health-number" data-h="foodAverage"></div><p class="small muted" data-h="foodDays"></p></article></div>
      <article class="card"><div class="row wrap"><h3 class="grow">Today's food diary</h3>${addButton("food", "Add food entry")}</div><p class="small muted">Totals include only your own meals with calories entered, in the selected space. No calories are estimated and no diet target is inferred.</p><ul class="list health-list" data-h="foods"></ul></article>
    </section>
    <dialog data-h="periodDialog" aria-label="Private period log"><form class="health-form" data-h="periodForm"><h3 data-h="periodTitle">Add period</h3><p class="small muted">Only you can see this log.</p>
      <div class="grid two"><label>Started on<input data-h="periodStart" type="date" required></label><label>Ended on (optional)<input data-h="periodEnd" type="date"></label></div>
      <label>Flow<select data-h="periodFlow"><option value="">Not recorded</option>${PERIOD_FLOWS.map((value) => `<option>${value}</option>`).join("")}</select></label>
      <fieldset class="health-symptoms"><legend>Symptoms (optional)</legend>${PERIOD_SYMPTOMS.map((value) => `<label><input type="checkbox" data-health-symptom="${esc(value)}">${esc(value)}</label>`).join("")}</fieldset>
      <p class="small" data-h="periodState" role="status"></p><div class="health-actions"><button class="btn" type="button" data-h="periodCancel">Cancel</button><button class="btn danger" type="button" data-h="periodRemove">Remove log</button><button class="btn primary" type="submit" data-h="periodSave">Save privately</button></div>
    </form></dialog>`;

  const $ = (name) => container.querySelector(`[data-h="${name}"]`), listeners = [];
  const on = (node, event, handler) => { node.addEventListener(event, handler); listeners.push(() => node.removeEventListener(event, handler)); };
  const setHtml = (node, html) => { if (node.dataset.rendered !== html) { node.innerHTML = html; node.dataset.rendered = html; } };
  let selectedStep = "", stepEnd = "";
  let tab = "today", contextKey = "", revision = 0, disposed = false, busy = false, monthOffset = 0, periodEditor = null, gymSession = null, restUntil = 0;
  let doseMap = new Map(), habitMap = new Map(), periodMap = new Map(), itemMap = new Map();
  const allowed = (privateScope, type) => !!adapter.canWrite(!!privateScope, type);
  function state() {
    const snapshot = adapter.getState(), visible = (row) => !["personal", "family"].includes(snapshot.space) || (snapshot.space === "personal") === !!row._private;
    return { ...snapshot, items: (snapshot.items || []).filter(visible), activity: snapshot.space === "family" ? [] : (snapshot.activity || []), now: snapshot.now ?? Date.now() };
  }
  function current(scope) { try { adapter.assertScope(scope); return !disposed; } catch { return false; } }
  function hasPersonalTools(snapshot = state()) { return snapshot.space !== "family" && allowed(true, "health"); }
  function say(message) { $("status").textContent = message; }
  function show(next) {
    if (!["today", "steps", "periods", "gym", "food"].includes(next)) return;
    tab = next;
    for (const button of container.querySelectorAll("[data-health-tab]")) button.setAttribute("aria-pressed", String(button.dataset.healthTab === tab));
    for (const view of container.querySelectorAll("[data-health-view]")) view.classList.toggle("hidden", view.dataset.healthView !== tab);
    render();
  }
  function reset() {
    revision++; busy = false; contextKey = ""; periodEditor = null; gymSession = null; restUntil = 0; monthOffset = 0;
    if ($("periodDialog").open) $("periodDialog").close();
    $("gymSession").classList.add("hidden"); $("gymMinutes").value = ""; $("setForm").reset();
    $("periodState").textContent = ""; say(""); doseMap.clear(); habitMap.clear(); periodMap.clear(); itemMap.clear();
    selectedStep = ""; stepEnd = ""; $("stepPeriod").value = "week";
    $("stepRing").hidden = true; $("stepRing").textContent = ""; $("stepRing").style.removeProperty("--step-progress");
    $("stepSelection").textContent = "";
    $("stepBoard").classList.add("hidden");
    for (const name of ["stepToday","stepTodayDetail","stepTodayNote","stepGoal","stepSeven","stepCoverage","stepLastSync","water","dosesCount","minutes","adherence","waterNote","periodSummary","periodEstimate","foodToday","foodMissing","foodAverage","foodDays","bests"]) $(name).textContent = "";
    for (const name of ["stepDays","stepMembers","doses","medicineNotes","habits","periods","calendar","gymHistory","foods","sets"]) { $(name).innerHTML = ""; delete $(name).dataset.rendered; }
    $("periodForm").reset(); $("gymDiscard").textContent = "Discard session";
  }
  function calendar(snapshot, overview) {
    const first = new Date(snapshot.now); first.setDate(1); first.setHours(12, 0, 0, 0); first.setMonth(first.getMonth() + monthOffset);
    $("monthTitle").textContent = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    $("monthNext").disabled = monthOffset >= 6;
    const last = new Date(first); last.setMonth(last.getMonth() + 1, 0);
    let cells = Array.from({ length: first.getDay() }, () => "<td></td>");
    for (let day = 1; day <= last.getDate(); day++) {
      const date = new Date(first); date.setDate(day);
      const kind = periodDayKind(date.getTime(), overview.periods, overview.prediction), label = ({ period: "logged period", predicted: "estimated period", fertile: "estimated fertile window", ovulation: "estimated ovulation" })[kind] || "";
      cells.push(`<td data-kind="${kind}" ${healthDayKey(date.getTime()) === healthDayKey(snapshot.now) ? 'aria-current="date"' : ""}><span title="${esc(dateLabel(date.getTime()) + (label ? ` · ${label}` : ""))}">${day}</span></td>`);
    }
    while (cells.length % 7) cells.push("<td></td>");
    const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join("")}</tr>`);
    setHtml($("calendar"), `<table class="health-calendar" aria-label="${esc($("monthTitle").textContent)} period calendar"><thead><tr>${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((day) => `<th scope="col">${day}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`);
  }
  function renderPlan() {
    const plan = $("gymPlan").value === "" ? null : GYM_PLANS[Number($("gymPlan").value)];
    setHtml($("planDetails"), plan ? `<p class="small muted">${esc(plan.about)}</p><div class="health-actions">${plan.items.map((item) => `<button class="btn" type="button" data-health-exercise="${esc(item.exercise)}">${esc(item.exercise)} · ${esc(item.target)}</button>`).join("")}</div>` : '<p class="small muted">Add the exercises and sets you actually complete.</p>');
  }
  function renderSession() {
    $("gymSession").classList.toggle("hidden", !gymSession);
    $("gymPlan").disabled = !!gymSession;
    $("gymStart").disabled = busy || !!gymSession || !hasPersonalTools();
    if (!gymSession) return;
    $("gymTitle").textContent = gymSession.name;
    setHtml($("sets"), gymSession.sets.map((set, i) => `<div class="health-set-row"><span><b>${esc(set.exercise)}</b> · ${count(set.weight)} kg × ${set.reps}</span><button class="btn" type="button" data-health-remove-set="${i}" ${busy ? "disabled" : ""} aria-label="Remove set ${i + 1}">Remove</button></div>`).join("") + `<p class="small muted">${gymSession.sets.length} sets · ${count(gymVolume(gymSession.sets))} kg recorded volume</p>`);
    $("gymSave").disabled = busy || !gymSession.sets.length;
    $("gymDiscard").disabled = busy;
    tick();
  }
  function render() {
    if (disposed) return;
    const snapshot = state(), nextKey = `${snapshot.user?.uid || ""}|${snapshot.familyId || ""}|${snapshot.space || "all"}`;
    if (contextKey && contextKey !== nextKey) reset(); contextKey = nextKey;
    const overview = healthOverview(snapshot), personal = hasPersonalTools(snapshot);
    itemMap = new Map(snapshot.items.map((row) => [healthRecordKey(row), row]));
    const access = snapshot.access;
    const shared = snapshot.space !== "personal" && access?.verified && access.active &&
      access.uid === snapshot.user?.uid && access.familyId === snapshot.familyId &&
      (access.admin || access.perms?.health !== "none");
    $("stepBoard").classList.toggle("hidden", !shared);
    const members = shared ? (snapshot.members || []).filter(member =>
      (member.status ?? "ACTIVE") === "ACTIVE" && member.dailyStepDate === overview.day &&
      Number.isSafeInteger(member.dailyStepCount) && member.dailyStepCount >= 0
    ).sort((a, b) => b.dailyStepCount - a.dailyStepCount) : [];
    setHtml($("stepMembers"), shared ? members.map(member => {
      const week = Number.isSafeInteger(member.weeklyStepCount) && member.weeklyStepCount >= 0 ? " · " + count(member.weeklyStepCount) + " this week" : "";
      return '<li><div><b>' + esc(member.name || "Family member") + '</b><div class="small">' +
        count(member.dailyStepCount) + ' today' + week + '</div></div></li>';
    }).join("") || '<li class="muted">No family member has shared steps for today.</li>' : "");
    const privateSpace = snapshot.space !== "family";
    $("connectedDevices").hidden = !privateSpace;
    const stepReport = summarizePrivateSteps(privateSpace ? snapshot.activity : [], snapshot.now, 7);
    const recordedToday = privateSpace && stepReport.today.recorded;
    const todayText = recordedToday ? count(stepReport.today.steps) + " steps" : "—";
    const lastStepUpload = privateSpace && stepReport.latest?.updatedAt
      ? "Last step update: " + new Date(stepReport.latest.updatedAt).toLocaleString()
      : "No uploaded step timestamp available.";
    $("stepToday").textContent = todayText;
    $("stepTodayDetail").textContent = todayText;
    $("stepTodayNote").textContent = !privateSpace ? "Private steps are hidden in Family space." :
      recordedToday ? lastStepUpload : "No phone step total synced for today.";
    $("stepGoal").textContent = recordedToday && stepReport.today.goal !== null
      ? "Phone goal: " + count(stepReport.today.goal) + " steps." : "No phone step goal recorded for today.";
    $("stepSeven").textContent = privateSpace && stepReport.totalSteps !== null
      ? count(stepReport.totalSteps) + " steps" : "—";
    $("stepCoverage").textContent = !privateSpace ? "Switch to Personal or Everything to see your private steps." :
      stepReport.recordedDays + " of " + stepReport.days.length + " days have recorded readings.";
    $("stepLastSync").textContent = !privateSpace ? "Private daily step logs are only visible in Personal or Everything." :
      lastStepUpload;
    const ring = $("stepRing");
    const goal = recordedToday ? stepReport.today.goal : null;
    const percent = goal === null ? null : Math.round(stepReport.today.steps * 100 / goal);
    ring.hidden = percent === null;
    ring.textContent = percent === null ? "" : percent + "%";
    ring.style.setProperty("--step-progress", Math.min(percent ?? 0, 100) + "%");
    ring.setAttribute("aria-label", percent === null ? "" : percent + "% of daily step goal");
    ring.setAttribute("role", "img");
    const period = $("stepPeriod").value;
    $("stepPeriod").disabled = !privateSpace;
    const trendDate = $("stepDate");
    trendDate.disabled = !privateSpace;
    trendDate.max = recordDateInput(snapshot.now);
    if (stepEnd > trendDate.max) stepEnd = "";
    trendDate.value = stepEnd || trendDate.max;
    const end = stepEnd ? recordDateToMillis(stepEnd) : snapshot.now;
    const points = privateSpace ? stepTrend(snapshot.activity, end, period) : [];
    const selected = points.find(point => point.day === selectedStep) ?? points.findLast(point => point.steps !== null) ?? points.at(-1);
    const dateLabel = point => new Date(point.day + (period === "year" ? "-01T12:00:00" : "T12:00:00"))
      .toLocaleDateString(undefined, period === "year" ? { month: "long", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" });
    const describe = point => dateLabel(point) + " · " + (point.steps === null ? "No synced reading" : count(point.steps) + " steps");
    const peak = Math.max(1, ...points.map(point => point.steps ?? 0));
    setHtml($("stepDays"), !privateSpace ? '<li class="muted">Step records are private to your account.</li>' :
      points.map(point => {
        const label = period === "year" ? dateLabel(point).split(" ")[0].slice(0, 3) : point.day.slice(-2);
        return '<li><button type="button" class="step-mark" data-step-day="' + esc(point.day) + '" aria-label="' + esc(describe(point)) +
          '"' + (point.steps === null ? ' data-missing' : '') + '><span class="step-bar" aria-hidden="true" style="--step-value:' +
          (100 * (point.steps ?? 0) / peak) + '%"></span><small aria-hidden="true">' + esc(label) + '</small></button></li>';
      }).join(""));
    for (const button of $("stepDays").querySelectorAll("[data-step-day]")) button.setAttribute("aria-pressed", String(button.dataset.stepDay === selected?.day));
    $("stepSelection").textContent = selected ? describe(selected) : "";
    $("water").textContent = overview.water.recorded ? `${count(overview.water.value)} glasses` : "—";
    $("waterNote").textContent = snapshot.space === "family" ? "Switch to Personal or Everything to see your private log." : overview.water.recorded ? "Your glasses entered today." : "No water logged today.";
    $("waterMinus").disabled = busy || !personal || !overview.water.recorded || overview.water.value <= 0;
    $("waterPlus").disabled = busy || !personal || overview.water.value >= 30;
    // After midnight the same times stand here for the new day.
    $("dosesDay").textContent = `, ${new Date(snapshot.now).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
    $("dosesCount").textContent = overview.doses.length ? `${overview.doses.filter((row) => row.taken).length} / ${overview.doses.length}` : "—";
    $("adherence").textContent = overview.adherence.percent == null ? "No doses due in the last 7 days." : `${overview.adherence.percent}% of scheduled doses logged in the last 7 days; recent doses have a one-hour grace period.`;
    $("minutes").textContent = `${count(overview.activeMinutes)} min`;
    doseMap = new Map(overview.doses.map((dose, i) => [String(i), dose]));
    setHtml($("doses"), overview.doses.map((dose, i) => `<li><div><b>${esc(dose.medicine.title)}</b> <span class="tag">${privacy(dose.medicine)}</span><div class="small muted">${esc([dose.time, medicineFrequency(dose.medicine) === "Every day" ? "" : medicineFrequency(dose.medicine), dose.medicine.dose, dose.medicine.food, dose.medicine.memberName].filter(Boolean).join(" · "))}</div>${Number.isFinite(dose.medicine.stock) ? `<div class="small muted">Stock recorded: ${count(dose.medicine.stock)}</div>` : ""}${dose.skipped ? '<div class="small muted">Skipped</div>' : ""}</div><div class="health-actions">${dose.taken || dose.skipped ? "" : `<button class="btn" type="button" data-health-skip="${i}" aria-label="${esc(`Skip ${dose.medicine.title}, ${dose.time}`)}" ${busy || !allowed(dose.medicine._private, "medicine") ? "disabled" : ""}>Skip</button>`}<button class="btn ${dose.taken ? "" : "primary"}" type="button" data-health-dose="${i}" aria-pressed="${dose.taken}" ${busy || !allowed(dose.medicine._private, "medicine") ? "disabled" : ""}>${dose.taken ? "Taken ✓ · undo" : "Mark taken"}</button></div></li>`).join("") || '<li class="muted">No scheduled doses today. Add a medicine with its times to start logging.</li>');
    setHtml($("doses"), $("doses").innerHTML + (overview.asNeeded || []).map((m) => `<li><div><b>${esc(m.title)}</b> <span class="tag">As needed</span><div class="small muted">No reminders. Log a dose from the phone app.</div></div></li>`).join("") + (overview.needsReview || []).map((m) => `<li><div><b>${esc(m.title)}</b> <span class="tag">Times need review</span><div class="small muted">The times text "${esc(m.times)}" can be read two ways. Open the medicine and save clear 24-hour times such as 08:00, 20:00. Nothing was changed.</div></div></li>`).join(""));
    $("medicineNotesBox").classList.toggle("hidden", !overview.medicineNotes.length);
    setHtml($("medicineNotes"), overview.medicineNotes.map(({ medicine, supply, packs }) => `<li><div><b>${esc(medicine.title)}</b> <span class="tag">${privacy(medicine)}</span>${medicine.memberName ? `<div class="small muted">${esc(medicine.memberName)}</div>` : ""}${supply ? `<div class="small">${esc(supply)}</div>` : ""}${packs.map((pack) => `<div class="small">${esc(pack.expiry)} · ${esc(pack.text)}</div>`).join("")}</div></li>`).join(""));
    habitMap = new Map(overview.habits.map((habit) => [healthRecordKey(habit), habit]));
    setHtml($("habits"), overview.habits.map((habit) => `<li><div><b>${esc(habit.title)}</b> <span class="tag">${privacy(habit)}</span><div class="small muted">${habit.streak ? `${habit.streak}-day streak` : "Start a streak with today's check-in"}</div></div><button class="btn ${habit.done ? "" : "primary"}" type="button" data-health-habit="${esc(healthRecordKey(habit))}" aria-pressed="${habit.done}" ${busy || !allowed(habit._private, "habit") ? "disabled" : ""}>${habit.done ? "Done ✓ · undo" : "Done today"}</button></li>`).join("") || '<li class="muted">No habits in this space yet. Add a habit to check it off each day.</li>');
    const prediction = overview.prediction;
    $("periodSummary").textContent = snapshot.space === "family" ? "Period logs are private. Switch to Personal or Everything." : overview.currentPeriod ? `Current period began ${dateLabel(overview.currentPeriod.startMillis)}.` : prediction ? `Next calendar estimate: ${dateLabel(prediction.nextStart)}.` : "Log a period to begin your private history.";
    $("periodEstimate").textContent = prediction ? `${prediction.loggedCycles} logged · ${prediction.avgCycle}-day ${prediction.usedDefaultCycle ? "default interval until enough cycles are logged" : "average cycle"} · ${prediction.avgLength}-day ${prediction.usedDefaultLength ? "default length until an end date is logged" : "average length"}. Estimated ovulation: ${dateLabel(prediction.ovulation)}.` : "";
    $("periodToday").textContent = overview.currentPeriod ? "Period ended today" : "Period started today";
    $("periodToday").disabled = busy || !personal; $("periodAdd").disabled = busy || !personal;
    periodMap = new Map(overview.periods.map((row) => [row.id, row]));
    setHtml($("periods"), overview.periods.map((row) => `<li><div><b>${esc(dateLabel(row.startMillis))}</b><div class="small muted">${row.endMillis ? `to ${esc(dateLabel(row.endMillis))}` : "End date not recorded"}${row.flow ? ` · ${esc(row.flow)}` : ""}</div><div class="small muted">${esc(Array.isArray(row.symptoms) ? row.symptoms.join(" · ") : "")}</div></div><button class="btn" type="button" data-health-period="${esc(row.id)}" ${busy || !personal ? "disabled" : ""}>Edit log</button></li>`).join("") || '<li class="muted">No private period logs in this view.</li>');
    calendar(snapshot, overview);
    $("foodToday").textContent = overview.food.todayRows.length && overview.food.todayKcal > 0 ? `${count(overview.food.todayKcal)} kcal` : "—";
    $("foodMissing").textContent = overview.food.todayWithoutKcal ? `${overview.food.todayWithoutKcal} ${overview.food.todayWithoutKcal === 1 ? "entry has" : "entries have"} no calories entered.` : overview.food.todayRows.length ? "Total of the calories entered for your own meals." : "No food entries today.";
    $("foodAverage").textContent = overview.food.weekAverageKcal == null ? "—" : `${count(overview.food.weekAverageKcal)} kcal`;
    $("foodDays").textContent = overview.food.loggedDays ? `Average across ${overview.food.loggedDays} ${overview.food.loggedDays === 1 ? "day" : "days"} with calories entered, within the last 7 days.` : "No calories entered in the last 7 days.";
    setHtml($("foods"), overview.food.todayRows.map((row) => `<li><div><b>${esc(row.title)}</b> <span class="tag">${privacy(row)}</span><div class="small muted">${esc([row.meal, row.memberName].filter(Boolean).join(" · "))} · ${row.kcal > 0 ? `${count(row.kcal)} kcal entered` : "Calories not entered"}</div></div>${adapter.openRecord ? `<button class="btn" type="button" data-health-edit="${esc(healthRecordKey(row))}" ${!allowed(row._private, "food") ? "disabled" : ""}>Edit</button>` : ""}</li>`).join("") || '<li class="muted">Add a food diary entry to see it here.</li>');
    $("bests").textContent = overview.gym.bests.length ? "Your personal bests (estimated 1-rep max): " + overview.gym.bests.slice(0, 10).map((row) => `${row.exercise} ${count(row.value)} kg`).join(" · ") : "Save a gym session to see your set history.";
    setHtml($("gymHistory"), overview.gym.history.slice(0, 50).map((row) => `<li><div><b>${esc(dateLabel(row.dateMillis))}</b> <span class="tag">${privacy(row)}</span><div class="small muted">${row.memberName ? `${esc(row.memberName)} · ` : ""}${count(row.minutes)} min · ${row.gymSets.length} sets · ${count(row.volumeKg)} kg volume</div><details><summary>View sets</summary><p class="small">${row.gymSets.filter(Boolean).map((set) => `${esc(set.exercise)}: ${count(set.weight)} kg × ${esc(set.reps)}`).join("<br>")}</p></details></div></li>`).join("") || '<li class="muted">No gym sessions in this space yet.</li>');
    for (const button of container.querySelectorAll("[data-health-add]")) button.disabled = busy || !allowed(snapshot.space !== "family", button.dataset.healthAdd);
    renderPlan(); renderSession();
  }

  async function commit(intent, { scope = adapter.captureScope(), onSuccess } = {}) {
    if (busy) return false;
    const token = revision;
    try {
      adapter.assertScope(scope);
      const plan = healthPlan(intent, state());
      if (plan.mutations.some((change) => !allowed(change.private, change.recordType))) throw new Error("You do not have permission to change this record.");
      busy = true; say("Saving your log…"); render();
      const result = await adapter.commitIntent(intent, scope);
      if (token !== revision || !current(scope)) return false;
      say(result?.result || plan.result);
      onSuccess?.();
      return true;
    } catch (error) {
      if (token === revision && current(scope)) {
        const message = error?.message || "Could not save. Check your connection and access.";
        say(message); if (periodEditor) $("periodState").textContent = message;
      }
      return false;
    } finally { if (token === revision && current(scope)) { busy = false; render(); } }
  }
  function openPeriod(row = null, start = null) {
    if (!hasPersonalTools()) return say("Switch to a personal space to edit your private period log.");
    const scope = adapter.captureScope(); adapter.assertScope(scope);
    periodEditor = { row, scope, revision, operationId: operationId(), armed: false };
    $("periodTitle").textContent = row ? "Edit period" : "Add period";
    $("periodStart").value = recordDateInput(row?.startMillis ?? start ?? state().now);
    $("periodEnd").value = recordDateInput(row?.endMillis);
    $("periodStart").max = $("periodEnd").max = recordDateInput(state().now);
    $("periodFlow").value = row?.flow || "";
    for (const box of container.querySelectorAll("[data-health-symptom]")) box.checked = !!row?.symptoms?.includes(box.dataset.healthSymptom);
    $("periodState").textContent = ""; $("periodRemove").classList.toggle("hidden", !row); $("periodRemove").textContent = "Remove log";
    $("periodSave").disabled = false; $("periodDialog").showModal();
  }
  function tick() {
    if (!gymSession || disposed) return;
    const elapsed = Math.max(0, Math.floor((Date.now() - gymSession.started) / 1000));
    $("elapsed").textContent = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")} elapsed`;
    const left = Math.max(0, Math.ceil((restUntil - Date.now()) / 1000));
    $("rest").textContent = left ? `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : restUntil ? "Rest timer finished" : "Rest timer";
  }
  on(container, "click", (event) => {
    const button = event.target.closest("button"); if (!button || !container.contains(button) || button.disabled) return;
    if (button.dataset.healthTab) show(button.dataset.healthTab);
    if (button.dataset.stepDay) { selectedStep = button.dataset.stepDay; render(); }
    if (button.dataset.healthAdd) adapter.openRecord?.(button.dataset.healthAdd, null);
    if (button.dataset.healthEdit) { const row = itemMap.get(button.dataset.healthEdit); if (row) adapter.openRecord?.(row.type, row); }
    if (button.dataset.healthDose != null) { const dose = doseMap.get(button.dataset.healthDose); if (dose) void commit({ kind: "medicine-taken", record: selector(dose.medicine), time: dose.time, day: healthDayKey(state().now), taken: !dose.taken }); }
    if (button.dataset.healthSkip != null) { const dose = doseMap.get(button.dataset.healthSkip); if (dose) void commit({ kind: "medicine-skip", record: selector(dose.medicine), time: dose.time, day: healthDayKey(state().now) }); }
    if (button.dataset.healthHabit) { const habit = habitMap.get(button.dataset.healthHabit); if (habit) void commit({ kind: "habit-done", record: selector(habit), day: healthDayKey(state().now), done: !habit.done }); }
    if (button.dataset.healthPeriod) { const row = periodMap.get(button.dataset.healthPeriod); if (row) openPeriod(row); }
    if (button.dataset.healthRest) { restUntil = Date.now() + Number(button.dataset.healthRest) * 1000; tick(); }
    if (button.dataset.healthRemoveSet != null && gymSession && !busy) { gymSession.sets.splice(Number(button.dataset.healthRemoveSet), 1); renderSession(); }
    if (button.dataset.healthExercise) { $("exercise").value = button.dataset.healthExercise; $("exerciseHelp").textContent = GYM_EXERCISES.find((row) => row.name === button.dataset.healthExercise)?.how || ""; if (gymSession) $("reps").focus(); }
  });
  on($("stepPeriod"), "change", () => { selectedStep = ""; render(); });
  on($("stepDate"), "change", event => {
    stepEnd = event.target.validity.valid ? event.target.value : "";
    selectedStep = "";
    render();
  });
  on($("waterPlus"), "click", () => void commit({ kind: "water", delta: 1, day: healthDayKey(state().now), operationId: operationId() }));
  on($("waterMinus"), "click", () => void commit({ kind: "water", delta: -1, day: healthDayKey(state().now), operationId: operationId() }));
  on($("monthPrev"), "click", () => { monthOffset--; render(); });
  on($("monthNext"), "click", () => { monthOffset = Math.min(6, monthOffset + 1); render(); });
  on($("periodAdd"), "click", () => openPeriod());
  on($("periodToday"), "click", () => {
    const snapshot = state(), currentPeriod = healthOverview(snapshot).currentPeriod, today = recordDateToMillis(recordDateInput(snapshot.now));
    if (currentPeriod) void commit({ kind: "period-save", record: selector(currentPeriod), values: { endMillis: today } });
    else openPeriod(null, today);
  });
  on($("periodCancel"), "click", () => { if (!busy) { periodEditor = null; $("periodDialog").close(); } });
  on($("periodDialog"), "cancel", (event) => { if (busy) event.preventDefault(); else periodEditor = null; });
  on($("periodForm"), "submit", (event) => {
    event.preventDefault(); const editor = periodEditor; if (!editor || busy) return;
    const values = { startMillis: $("periodStart").value, endMillis: $("periodEnd").value, flow: $("periodFlow").value,
      symptoms: [...container.querySelectorAll("[data-health-symptom]")].filter((box) => box.checked).map((box) => box.dataset.healthSymptom) };
    $("periodSave").disabled = true;
    void commit({ kind: "period-save", ...(editor.row ? { record: selector(editor.row) } : { operationId: editor.operationId }), values }, { scope: editor.scope, onSuccess: () => { if (periodEditor === editor) { periodEditor = null; $("periodDialog").close(); } } })
      .finally(() => { if (periodEditor === editor && current(editor.scope)) $("periodSave").disabled = false; });
  });
  on($("periodRemove"), "click", () => {
    const editor = periodEditor; if (!editor?.row || busy) return;
    if (!editor.armed) { editor.armed = true; $("periodRemove").textContent = "Confirm remove"; return; }
    void commit({ kind: "period-remove", record: selector(editor.row) }, { scope: editor.scope, onSuccess: () => { if (periodEditor === editor) { periodEditor = null; $("periodDialog").close(); } } });
  });
  on($("gymPlan"), "change", renderPlan);
  on($("exercise"), "input", () => { $("exerciseHelp").textContent = GYM_EXERCISES.find((row) => row.name === $("exercise").value)?.how || ""; });
  on($("gymStart"), "click", () => {
    if (!hasPersonalTools() || gymSession) return;
    const plan = $("gymPlan").value === "" ? null : GYM_PLANS[Number($("gymPlan").value)], scope = adapter.captureScope();
    adapter.assertScope(scope);
    gymSession = { name: plan?.name || "Gym", scope, operationId: operationId(), started: Date.now(), sets: [] };
    $("gymDate").value = recordDateInput(state().now); $("gymDate").max = recordDateInput(state().now); $("gymMinutes").value = "";
    $("exercise").value = plan?.items[0]?.exercise || ""; $("exerciseHelp").textContent = GYM_EXERCISES.find((row) => row.name === $("exercise").value)?.how || "";
    $("gymDiscard").textContent = "Discard session"; renderSession(); $("exercise").focus();
  });
  on($("setForm"), "submit", (event) => {
    event.preventDefault(); if (!gymSession || busy || !current(gymSession.scope)) return;
    const exercise = $("exercise").value.trim(), weight = Number($("weight").value), reps = Number($("reps").value);
    if (!exercise || !Number.isFinite(weight) || weight < 0 || !Number.isInteger(reps) || reps < 1 || reps > 100000) return say("Enter an exercise, weight of zero or more, and whole repetitions.");
    gymSession.sets.push({ exercise, weight, reps }); restUntil = Date.now() + 90000;
    $("gymDiscard").textContent = "Discard session"; renderSession();
  });
  on($("skipRest"), "click", () => { restUntil = 0; tick(); });
  on($("gymDiscard"), "click", () => {
    if (busy) return;
    if (gymSession?.sets.length && $("gymDiscard").textContent !== "Confirm discard") { $("gymDiscard").textContent = "Confirm discard"; return; }
    gymSession = null; restUntil = 0; renderSession();
  });
  on($("gymForm"), "submit", (event) => {
    event.preventDefault(); const session = gymSession; if (!session || busy) return;
    const minutes = $("gymMinutes").value.trim() ? Number($("gymMinutes").value) : Math.max(1, Math.floor((Date.now() - session.started) / 60000));
    void commit({ kind: "gym-save", operationId: session.operationId, name: session.name, dateMillis: $("gymDate").value, minutes, sets: session.sets.map((set) => ({ ...set })) },
      { scope: session.scope, onSuccess: () => { if (gymSession === session) { gymSession = null; restUntil = 0; renderSession(); } } });
  });
  let lastDay = healthDayKey(state().now);
  const timer = setInterval(() => {
    const day = healthDayKey(state().now);
    if (day !== lastDay) {
      lastDay = day;
      render();
    } else {
      tick();
    }
  }, 1000);
  render();
  return { render, reset, show, destroy() { disposed = true; clearInterval(timer); reset(); listeners.forEach((remove) => remove()); container.innerHTML = ""; } };
}
