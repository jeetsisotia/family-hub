import {
  decisionsOverview, studyOverview, lifePlan, lifeRecordKey, flashcardStamp, reviewFlashcard, REVIEW_INTERVAL_DAYS
} from "./life-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const operationId = () => crypto.randomUUID();
const selector = (row) => ({ id: row.id, private: row._private === true });
const stampKey = (row) => JSON.stringify([lifeRecordKey(row), row.front, row.back, flashcardStamp(row)]);

/**
 * mode: "decisions" or "study". Adapter matches the finance/health panels:
 * {getState,captureScope,assertScope,canWrite(private,recordType),commitIntent,openRecords?}.
 * State: {items,user:{uid,name},familyId,space,admin,now?}; records carry _private.
 * commitIntent must read lifePlan().reads, overlay withLifeDocuments, recompute, then atomically write.
 */
export function mountLifePanel(container, adapter, { mode = "decisions" } = {}) {
  if (!container || !["decisions", "study"].includes(mode) || !adapter?.getState || !adapter.captureScope ||
      !adapter.assertScope || !adapter.canWrite || !adapter.commitIntent) throw new Error("Decision and learning tools need scoped transaction adapters.");
  container.dataset.lifePanel = mode;
  container.innerHTML = `<style>
    [data-life-panel] .life-form {display:grid;gap:12px}
    [data-life-panel] label {display:grid;gap:6px}
    [data-life-panel] textarea {font:inherit;color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:12px;padding:11px;width:100%;min-height:82px;resize:vertical}
    [data-life-panel] .life-options {display:grid;gap:8px;margin:16px 0}
    [data-life-panel] .life-vote {display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;white-space:normal}
    [data-life-panel] .life-vote[aria-pressed="true"] {border-color:var(--accent);background:var(--accent-soft,rgba(115,104,245,.1))}
    [data-life-panel] .life-detail {white-space:pre-wrap;overflow-wrap:anywhere}
    [data-life-panel] .life-card {margin-bottom:14px}
    [data-life-panel] .life-card h4 {font-size:1.1rem;margin:0 0 6px;overflow-wrap:anywhere}
    [data-life-panel] .life-vote-count {font-variant-numeric:tabular-nums;font-weight:700}
    [data-life-panel] .study-face {width:100%;min-height:230px;text-align:left;cursor:pointer;padding:26px;border:1px solid var(--line);border-radius:20px;background:var(--card);color:var(--fg);font:inherit}
    [data-life-panel] .study-front {display:block;font-size:clamp(1.3rem,2.4vw,2rem);line-height:1.45;font-weight:650;white-space:pre-wrap;overflow-wrap:anywhere;margin:18px 0}
    [data-life-panel] .study-back {display:block;padding-top:20px;margin-top:20px;border-top:1px solid var(--line);font-size:1.15rem;white-space:pre-wrap;overflow-wrap:anywhere}
    [data-life-panel] .study-actions {display:flex;gap:12px;margin:16px 0;flex-wrap:wrap}
    [data-life-panel] .study-actions .btn {flex:1;min-width:140px;padding:14px}
    [data-life-panel] .life-empty {text-align:center;padding:32px 20px}
  </style>
  <div class="card"><div class="eyebrow">${mode === "study" ? "A little progress, every day" : "Make plans together"}</div>
    <h3>${mode === "study" ? "Your learning space" : "Family decision board"}</h3>
    <p class="small muted">${mode === "study" ? "Reveal the answer, then choose Again or Knew it. Your review schedule stays in sync with Android." : "Propose options, vote together, and record a clear decision. Everyone’s latest vote stays in sync."}</p>
    <p data-life="status" class="small muted" role="status" aria-live="polite"></p>
  </div>
  ${mode === "decisions" ? `<details class="card" open><summary><b>Propose something</b></summary>
    <form class="life-form" data-life="form" style="margin-top:16px">
      <label>What should we decide?<input data-life="title" maxlength="500" required placeholder="Where shall we spend the weekend?"></label>
      <label>Options<textarea data-life="options" required placeholder="Beach, Mountains, Stay home"></textarea></label>
      <p class="small muted">Up to eight different options, separated by commas or new lines.</p>
      <label>Details (optional)<textarea data-life="details" maxlength="10000" placeholder="Budget, dates, or anything the family should know"></textarea></label>
      <div class="row wrap"><button class="btn primary" type="submit" data-life="propose">Propose to family</button><button class="btn" type="button" data-life="clear">Clear</button></div>
      <p class="small muted" data-life="access"></p>
    </form></details><p class="small muted" data-life="summary"></p><div data-life="decisions"></div>`
    : `<div class="card"><div class="row wrap"><label class="grow">Deck<select data-life="decks"><option value="__all__">All decks</option></select></label>
      <button class="btn" type="button" data-life="manage">Add or edit cards</button></div><p class="small muted" data-life="summary"></p></div>
      <div data-life="study"></div>`}`;
  const $ = (name) => container.querySelector(`[data-life="${name}"]`);
  const events = [];
  const on = (target, event, handler) => { target.addEventListener(event, handler); events.push(() => target.removeEventListener(event, handler)); };
  let contextKey = "", lifetime = 0, disposed = false, busy = false, proposalId = operationId(), decisions = new Map();
  let deck = null, currentCard = null, currentStamp = "", revealed = false, reviewId = operationId(), reviewed = 0;
  const localReviews = new Map();
  const permitted = (isPrivate, type) => adapter.canWrite(isPrivate, type) === true;
  const currentContext = (state) => JSON.stringify([state.user?.uid || "", state.familyId || "", state.space || "all"]);
  function reset() {
    lifetime++; busy = false; decisions.clear(); proposalId = operationId();
    currentCard = null; currentStamp = ""; revealed = false; reviewId = operationId(); reviewed = 0; deck = null; localReviews.clear();
    $("status").textContent = "";
    if (mode === "decisions") { $("form").reset(); $("decisions").replaceChildren(); }
    else $("study").replaceChildren();
  }
  function render() {
    if (disposed) return;
    const state = adapter.getState(), nextContext = currentContext(state);
    if (contextKey && contextKey !== nextContext) reset();
    contextKey = nextContext;
    if (mode === "decisions") renderDecisions(state); else renderStudy(state);
  }
  function renderDecisions(state) {
    const rows = decisionsOverview(state), editable = !!state.user && !!state.familyId && state.space !== "personal" && permitted(false, "decision");
    decisions = new Map(rows.map((row) => [lifeRecordKey(row), row]));
    $("propose").disabled = busy || !editable;
    $("clear").disabled = busy;
    $("access").textContent = state.space === "personal" ? "Choose Everything or Family space to propose a family decision."
      : !editable ? "You can view decisions here. Family information edit access is needed to propose or vote." : "";
    $("summary").textContent = `${rows.filter((row) => !row.decided).length} open · ${rows.filter((row) => row.decided).length} decided`;
    const html = rows.map((row) => {
      const key = esc(lifeRecordKey(row)), writable = permitted(row._private === true, "decision");
      return `<article class="card life-card"><div class="row wrap"><h4 class="grow">${esc(row.title || "Proposal")}</h4><span class="chip">${row.decided ? "Decided" : "Open"}</span></div>
        <p class="small muted">By ${esc(row.createdByName || "Family member")} · ${row._private ? "Only me" : "Family"}</p>
        ${row.details ? `<p class="life-detail">${esc(row.details)}</p>` : ""}
        <div class="life-options">${row.tally.map((choice, index) => `<button class="btn life-vote" type="button" data-life-vote="${key}" data-choice="${index}" aria-pressed="${row.mine === choice.option}" ${busy || row.decided || !writable ? "disabled" : ""}>
          <span>${row.mine === choice.option ? "✓ " : ""}${esc(choice.option)}</span><span class="life-vote-count">${choice.votes}</span></button>`).join("")}</div>
        ${row.decided ? `<p><b>Decision: ${esc(row.decidedOption)}</b></p>` : row.canFinalize && writable
          ? `<button class="btn" type="button" data-life-finalize="${key}" ${busy || row.leader === null ? "disabled" : ""}>${row.leader === null ? "Tie or no votes yet" : "Record decision: " + esc(row.leader)}</button>`
          : `<p class="small muted">${row.leader ? "Leading: " + esc(row.leader) : "No clear leading option yet."}</p>`}
      </article>`;
    }).join("") || '<div class="card life-empty"><h4>No proposals in this space yet</h4><p class="small muted">Bring the next family plan here and give everyone a voice.</p></div>';
    if ($("decisions").innerHTML !== html) $("decisions").innerHTML = html;
  }
  function renderStudy(state) {
    let overview = studyOverview(state, deck);
    if (deck !== null && !overview.decks.includes(deck)) { deck = null; overview = studyOverview(state, deck); }
    const options = '<option value="__all__">All decks</option>' + overview.decks.map((name, index) => `<option value="${index}">${esc(name || "Unsorted")}</option>`).join("");
    if ($("decks").innerHTML !== options) $("decks").innerHTML = options;
    $("decks").value = deck === null ? "__all__" : String(overview.decks.indexOf(deck));
    $("decks").disabled = busy;
    $("manage").disabled = busy || !adapter.openRecords;
    for (const row of overview.pool) if (localReviews.has(lifeRecordKey(row)) && localReviews.get(lifeRecordKey(row)) !== stampKey(row)) localReviews.delete(lifeRecordKey(row));
    const due = overview.due.filter((row) => localReviews.get(lifeRecordKey(row)) !== stampKey(row));
    currentCard = due[0] || null;
    const nextStamp = currentCard ? stampKey(currentCard) : "";
    if (nextStamp !== currentStamp) { revealed = false; reviewId = operationId(); currentStamp = nextStamp; }
    $("summary").textContent = `${due.length} to study now · ${overview.total} in this deck${reviewed ? ` · ${reviewed} reviewed this session` : ""}`;
    if (!currentCard) {
      $("study").innerHTML = `<div class="card life-empty"><h3>${overview.total ? "All caught up" : "Start your first deck"}</h3><p class="muted">${overview.total
        ? overview.nextReview ? "Next review: " + esc(new Date(overview.nextReview).toLocaleString()) : "Your cards return when they’re due."
        : "Add a question and an answer in Flashcards, then study them here."}</p></div>`;
      return;
    }
    const stamp = flashcardStamp(currentCard), writable = permitted(currentCard._private === true, "flashcard");
    const nextKnown = reviewFlashcard(currentCard, true, state.now ?? Date.now());
    $("study").innerHTML = `<button type="button" class="study-face" data-life-reveal aria-expanded="${revealed}" ${busy ? "disabled" : ""}>
      <span class="small muted">${esc(currentCard.deck || "Unsorted")} · Box ${stamp.box} · ${currentCard._private ? "Only me" : "Family"}</span>
      <span class="study-front">${esc(currentCard.front)}</span>
      ${revealed ? `<span class="study-back">${esc(currentCard.back)}</span>` : '<span class="small muted">Reveal answer ↗</span>'}
    </button>${revealed ? `<div class="study-actions"><button class="btn" type="button" data-life-grade="again" ${busy || !writable ? "disabled" : ""}>Again · 1 day</button>
      <button class="btn primary" type="button" data-life-grade="known" ${busy || !writable ? "disabled" : ""}>Knew it · ${REVIEW_INTERVAL_DAYS[nextKnown.box]} days</button></div>` : ""}
      ${!writable ? '<p class="small muted">You can reveal the answer. Recording a review needs edit access to this card.</p>' : ""}`;
  }
  async function perform(intent, onSuccess = () => {}) {
    if (busy || disposed) return;
    if (currentContext(adapter.getState()) !== contextKey) {
      reset(); render(); $("status").textContent = "Account or space changed. Review the current records before saving."; return;
    }
    let scope;
    const generation = lifetime;
    try {
      scope = adapter.captureScope(); adapter.assertScope(scope);
      const state = adapter.getState(), type = intent.kind === "flashcard-review" ? "flashcard" : "decision";
      if (!permitted(intent.kind === "decision-create" ? false : intent.record.private, type)) throw new Error("Edit access is needed for this action.");
      lifePlan(intent, state); // Validate the user's intended action before starting a transaction.
      busy = true; $("status").textContent = "Saving…"; render();
      const result = await adapter.commitIntent(intent, scope);
      adapter.assertScope(scope);
      if (disposed || lifetime !== generation) return;
      onSuccess();
      $("status").textContent = result.result || "Saved.";
    } catch (error) {
      if (disposed || lifetime !== generation) return;
      try { if (scope) adapter.assertScope(scope); } catch { return; }
      $("status").textContent = error.message || "Could not save. Please try again.";
    } finally {
      if (!disposed && lifetime === generation) { busy = false; render(); }
    }
  }
  if (mode === "decisions") {
    on($("form"), "submit", (event) => {
      event.preventDefault();
      void perform({ kind: "decision-create", operationId: proposalId, title: $("title").value, options: $("options").value, details: $("details").value },
        () => { $("form").reset(); proposalId = operationId(); });
    });
    on($("clear"), "click", () => { $("form").reset(); proposalId = operationId(); });
    on($("decisions"), "click", (event) => {
      const vote = event.target.closest("[data-life-vote]"), finalize = event.target.closest("[data-life-finalize]");
      if (vote && !vote.disabled) {
        const row = decisions.get(vote.dataset.lifeVote), choice = row?.tally[Number(vote.dataset.choice)];
        if (choice) void perform({ kind: "decision-vote", record: selector(row), option: choice.option });
      } else if (finalize && !finalize.disabled) {
        const row = decisions.get(finalize.dataset.lifeFinalize);
        if (row?.leader) void perform({ kind: "decision-finalize", record: selector(row), option: row.leader });
      }
    });
  } else {
    on($("decks"), "change", () => {
      const all = studyOverview(adapter.getState());
      deck = $("decks").value === "__all__" ? null : all.decks[Number($("decks").value)] ?? null;
      revealed = false; currentStamp = ""; render();
    });
    on($("manage"), "click", () => adapter.openRecords?.("flashcard"));
    on($("study"), "click", (event) => {
      if (busy || !currentCard) return;
      if (event.target.closest("[data-life-reveal]")) { revealed = !revealed; render(); container.querySelector("[data-life-reveal]")?.focus?.(); return; }
      const grade = event.target.closest("[data-life-grade]");
      if (!grade || grade.disabled || !revealed) return;
      const card = currentCard, shownStamp = currentStamp;
      void perform({ kind: "flashcard-review", operationId: reviewId, record: selector(card), expected: flashcardStamp(card), knew: grade.dataset.lifeGrade === "known" },
        () => { localReviews.set(lifeRecordKey(card), shownStamp); revealed = false; reviewed++; });
    });
  }
  render();
  return { render, reset, destroy() { disposed = true; reset(); events.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.lifePanel; } };
}
