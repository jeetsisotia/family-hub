/**
 * Offline, foreground-only interval training. This does not request location,
 * notifications, microphone, cloud APIs or background execution privileges.
 */
export const INTERVAL_PRESETS = Object.freeze([
  Object.freeze({ name: "Gentle intervals", work: 30, rest: 30, rounds: 6 }),
  Object.freeze({ name: "Tabata", work: 20, rest: 10, rounds: 8 }),
  Object.freeze({ name: "Steady intervals", work: 45, rest: 15, rounds: 8 })
]);

export function validateIntervalPlan(input) {
  const output = {};
  for (const [field, max] of [["work", 600], ["rest", 600], ["rounds", 30]]) {
    const raw = input?.[field];
    if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 1 || raw > max) {
      throw new RangeError(field + " must be a whole number between 1 and " + max + ".");
    }
    output[field] = raw;
  }
  return Object.freeze(output);
}

export function createIntervalSession(clock = () => performance.now()) {
  let plan = null;
  let phase = "idle", round = 0, remaining = 0, deadline = null;
  const snapshot = () => Object.freeze({
    phase, round, totalRounds: plan?.rounds || 0, remaining: Math.max(0, Math.ceil(remaining)),
    active: deadline !== null, complete: phase === "complete"
  });
  const reset = () => { plan = null; phase = "idle"; round = 0; remaining = 0; deadline = null; return snapshot(); };
  const begin = (input) => {
    plan = validateIntervalPlan(input);
    phase = "work"; round = 1; remaining = plan.work; deadline = clock() + remaining * 1000;
    return snapshot();
  };
  const tick = () => {
    if (deadline === null) return snapshot();
    const now = clock();
    if (!Number.isFinite(now)) { deadline = null; return snapshot(); }
    // Monotonic clock elapsed time includes background freezes. The UI pauses
    // on hide and never schedules work while invisible.
    for (let i = 0; i < 2 * (plan?.rounds || 0) + 1 && now >= deadline; i++) {
      if (phase === "work" && round === plan.rounds) {
        phase = "complete"; remaining = 0; deadline = null; return snapshot();
      }
      if (phase === "work") { phase = "rest"; remaining = plan.rest; }
      else { phase = "work"; round += 1; remaining = plan.work; }
      deadline += remaining * 1000;
    }
    if (deadline !== null) remaining = Math.max(0, (deadline - now) / 1000);
    return snapshot();
  };
  const pause = () => {
    tick();
    if (deadline !== null) deadline = null;
    return snapshot();
  };
  const resume = () => {
    if (!plan || deadline !== null || phase === "complete") return snapshot();
    deadline = clock() + remaining * 1000;
    return snapshot();
  };
  return Object.freeze({ snapshot, reset, begin, tick, pause, resume });
}

const esc = (value) => String(value).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Local-only UI; caller must call reset on account changes and pause on route changes. */
export function mountIntervalTimer(container, options = {}) {
  if (!container) throw new Error("An interval timer container is required.");
  const session = createIntervalSession(options.clock);
  let handle = null, lease = null;
  const check = () => {
    if (!lease || !options.isCurrent) return true;
    try { return !!options.isCurrent(lease); } catch { return false; }
  };
  const stopClock = () => { if (handle !== null) clearInterval(handle); handle = null; };
  container.innerHTML = `<div class="card" data-interval-timer>
    <h3>Offline interval training</h3>
    <p class="small muted">A foreground-only HIIT/Tabata timer. No data is uploaded or saved; switching accounts resets your session.</p>
    <form data-interval-form>
      <div class="grid two">
        <label>Preset<select data-interval-preset>
          <option value="custom">Custom</option>
          ${INTERVAL_PRESETS.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join("")}
        </select></label>
        <label>Rounds<input data-interval-rounds type="number" min="1" max="30" step="1" required value="8"></label>
        <label>Work seconds<input data-interval-work type="number" min="1" max="600" step="1" required value="20"></label>
        <label>Rest seconds<input data-interval-rest type="number" min="1" max="600" step="1" required value="10"></label>
      </div>
      <button class="btn primary" type="submit">Start intervals</button>
    </form>
    <div role="status" aria-live="polite" aria-atomic="true" data-interval-status>Ready to train</div>
    <div class="row wrap">
      <button class="btn" type="button" data-interval-pause disabled>Pause</button>
      <button class="btn" type="button" data-interval-resume disabled>Resume</button>
      <button class="btn" type="button" data-interval-reset>Reset</button>
    </div>
    <p class="small muted">Keep this page open. The timer pauses when you leave Health or switch tabs. Stop if you feel unwell.</p>
  </div>`;
  const pick = (name) => container.querySelector(`[data-interval-${name}]`);
  const label = pick("status"), form = pick("form");
  const render = () => {
    const s = session.snapshot();
    label.textContent = s.phase === "idle" ? "Ready to train" :
      s.phase === "complete" ? "Completed all " + s.totalRounds + " rounds" :
      (s.phase === "work" ? "Work" : "Rest") + " · round " + s.round + " of " +
      s.totalRounds + " · " + s.remaining + " seconds" + (s.active ? "" : " (paused)");
    pick("pause").disabled = !s.active;
    pick("resume").disabled = s.active || !["work", "rest"].includes(s.phase);
  };
  const pause = () => { stopClock(); session.pause(); render(); };
  const reset = () => { stopClock(); lease = null; session.reset(); render(); };
  const resetScope = () => { form.reset(); reset(); };
  const pulse = () => {
    if (!check()) { resetScope(); return; }
    const s = session.tick();
    if (s.complete) stopClock();
    render();
  };
  const startClock = () => {
    stopClock();
    handle = setInterval(pulse, 200);
    render();
  };
  const onVisibility = () => { if (document.hidden) pause(); };
  document.addEventListener("visibilitychange", onVisibility);
  pick("preset").addEventListener("change", () => {
    const p = INTERVAL_PRESETS[Number(pick("preset").value)];
    if (!p || pick("preset").value === "custom") return;
    for (const key of ["work", "rest", "rounds"]) pick(key).value = String(p[key]);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const scope = options.captureScope?.() ?? null;
      if (scope && options.isCurrent && !options.isCurrent(scope)) throw Error("Session changed.");
      const input = Object.fromEntries(["work", "rest", "rounds"].map(k => [k, Number(pick(k).value)]));
      stopClock(); session.begin(input); lease = scope; startClock();
    } catch (error) { label.textContent = error.message; }
  });
  pick("pause").addEventListener("click", pause);
  pick("resume").addEventListener("click", () => {
    if (!check()) { resetScope(); return; }
    session.resume(); startClock();
  });
  pick("reset").addEventListener("click", reset);
  render();
  return Object.freeze({ pause, reset: resetScope, snapshot: session.snapshot, destroy: () => {
    reset(); document.removeEventListener("visibilitychange", onVisibility);
    container.replaceChildren();
  } });
}
