/** Android LifeScreens.kt / PlatformLogic.kt contracts for decisions and Leitner flashcards. */
export const REVIEW_INTERVAL_DAYS = Object.freeze([0, 1, 3, 7, 14, 30]);
const DAY = 86400000;
const active = (row) => row && row.isDeleted !== true;
const finite = (value, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const text = (value) => typeof value === "string" ? value : "";
const privateScope = (row) => row?._private === true;
const inSpace = (row, space) => !space || space === "all" || (space === "personal") === privateScope(row);
export const lifeRecordKey = (row) => `${privateScope(row) ? "private" : "family"}:${row?.id || ""}`;
const validId = (value) => typeof value === "string" && value.length > 0 && value.length <= 700 && !/[\/\u0000-\u001f]/.test(value) && value !== "." && value !== "..";

/** Exact native parsing: comma/newline, trim, distinct, first eight choices. */
export function parseDecisionOptions(value) {
  return [...new Set(text(value).split(/[,\n]/).map((option) => option.trim()).filter(Boolean))].slice(0, 8);
}
export function decisionTally(options, votes = {}) {
  const values = votes && typeof votes === "object" && !Array.isArray(votes) ? Object.values(votes) : [];
  return (Array.isArray(options) ? options : []).filter((option) => typeof option === "string")
    .map((option) => ({ option, votes: values.filter((vote) => vote === option).length }))
    .sort((a, b) => b.votes - a.votes);
}
export function decisionLeader(options, votes) {
  const tally = decisionTally(options, votes);
  return !tally.length || !tally[0].votes || (tally[1] && tally[0].votes === tally[1].votes) ? null : tally[0].option;
}
export function decisionsOverview(state) {
  return (state.items || []).filter((row) => active(row) && row.type === "decision" && inSpace(row, state.space))
    .sort((a, b) => finite(b.createdAt) - finite(a.createdAt))
    .map((row) => ({ ...row, tally: decisionTally(row.options, row.votes), leader: decisionLeader(row.options, row.votes),
      mine: row.votes?.[state.user?.uid] || null, decided: row.status === "Decided",
      canFinalize: row.createdByUid === state.user?.uid || state.admin === true }));
}

export function flashcardStamp(row) {
  const box = Math.max(1, Math.min(5, Math.trunc(finite(row?.box, 1))));
  return { box, nextReview: finite(row?.nextReview) };
}
/** Box 1 -> known -> box 2 -> three days; missed -> box 1 -> one day, as on Android. */
export function reviewFlashcard(row, knew, now = Date.now()) {
  if (typeof knew !== "boolean" || !Number.isSafeInteger(now)) throw new Error("Choose Again or Knew it for this card.");
  const current = flashcardStamp(row), box = knew ? Math.min(current.box + 1, 5) : 1;
  return { box, nextReview: now + REVIEW_INTERVAL_DAYS[box] * DAY };
}
export function dueFlashcards(cards, now = Date.now()) {
  return cards.filter((row) => active(row) && row.type === "flashcard" && flashcardStamp(row).nextReview <= now)
    .sort((a, b) => flashcardStamp(a).box - flashcardStamp(b).box || flashcardStamp(a).nextReview - flashcardStamp(b).nextReview);
}
export function studyOverview(state, deck = null) {
  const now = state.now ?? Date.now();
  const cards = (state.items || []).filter((row) => active(row) && row.type === "flashcard" && inSpace(row, state.space));
  const decks = [...new Set(cards.map((row) => text(row.deck)))].sort();
  const pool = deck === null ? cards : cards.filter((row) => text(row.deck) === deck);
  const due = dueFlashcards(pool, now);
  const future = pool.map((row) => flashcardStamp(row).nextReview).filter((at) => at > now);
  return { decks, pool, due, total: pool.length, nextReview: future.length ? Math.min(...future) : null };
}

function reference(id, isPrivate) {
  if (!validId(id) || typeof isPrivate !== "boolean") throw new Error("This record is unavailable. Refresh before continuing.");
  return { collection: "items", id, private: isPrivate };
}
const refKey = (ref) => `${ref.private ? "private" : "family"}:${ref.id}`;
function find(state, ref) {
  return (state.items || []).find((row) => row.id === ref.id && privateScope(row) === ref.private) || null;
}
export function withLifeDocuments(state, documents) {
  const out = { ...state, items: [...(state.items || [])] };
  for (const document of documents) {
    if (document.collection !== "items") throw new Error("Unsupported life record collection.");
    const ref = reference(document.id, document.private);
    if (document.data !== null && (typeof document.data !== "object" || Array.isArray(document.data))) throw new Error("The record could not be read.");
    out.items = out.items.filter((row) => !(row.id === ref.id && privateScope(row) === ref.private));
    if (document.data !== null) out.items.push({ ...document.data, id: ref.id, _private: ref.private });
  }
  return out;
}
function operationId(value) {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(String(value || ""))) throw new Error("Reopen this form before saving.");
  return value;
}

/**
 * Transaction protocol shared with finance/health: read .reads, overlay withLifeDocuments,
 * recompute, then apply .mutations. The host checks current scope and canWrite(private,recordType)
 * before and inside the transaction. Each vote belongs only to state.user.uid.
 */
export function lifePlan(intent, state) {
  if (!state.user?.uid) throw new Error("Sign in before changing these records.");
  const kinds = ["decision-create", "decision-vote", "decision-finalize", "flashcard-review"];
  if (!intent || !kinds.includes(intent.kind)) throw new Error("Choose a supported decision or learning action.");
  const now = state.now ?? Date.now(), reads = new Map(), mutations = [];
  if (!Number.isSafeInteger(now)) throw new Error("The current time is unavailable.");
  const read = (ref) => { reads.set(refKey(ref), ref); return find(state, ref); };
  const write = (ref, data, recordType) => { const existing = read(ref); mutations.push({ ...ref, op: existing ? "update" : "set", data, recordType, ...(existing ? {} : { createOnly: true }) }); };
  const finish = (result, alreadyRecorded = false) => ({ reads: [...reads.values()], mutations, result, alreadyRecorded });
  const audit = { updatedAt: now, updatedByUid: state.user.uid, updatedByName: state.user.name || state.user.displayName || "" };

  if (intent.kind === "decision-create") {
    if (!state.familyId || state.space === "personal") throw new Error("Choose Everything or Family space to propose a family decision.");
    const op = operationId(intent.operationId), title = text(intent.title).trim(), details = text(intent.details).trim();
    const options = parseDecisionOptions(intent.options);
    if (!title || title.length > 500 || details.length > 10000 || options.length < 2 || options.some((option) => option.length > 500)) {
      throw new Error("Add a title and at least two different options, separated by commas or new lines.");
    }
    const ref = reference(`web_decision_${op}`, false), existing = read(ref);
    if (existing) {
      if (existing.type !== "decision" || existing.createdByUid !== state.user.uid) throw new Error("This proposal ID is already used. Reopen the form.");
      return finish("This proposal is already saved.", true);
    }
    write(ref, { type: "decision", title, options, details, votes: {}, status: "Open", createdAt: now,
      createdByUid: state.user.uid, createdByName: audit.updatedByName, isDeleted: false, ...audit }, "decision");
    return finish("Proposal saved. Family members can now vote.");
  }

  const ref = reference(intent.record?.id, intent.record?.private), current = read(ref);
  const expectedType = intent.kind === "flashcard-review" ? "flashcard" : "decision";
  if (!active(current) || current.type !== expectedType) throw new Error("This record changed or was removed. Refresh before continuing.");
  if (!ref.private && !state.familyId) throw new Error("Choose the family this record belongs to.");

  if (intent.kind === "decision-vote") {
    if (current.status === "Decided") throw new Error("This decision is already recorded; voting is closed.");
    if (!Array.isArray(current.options) || !current.options.includes(intent.option)) throw new Error("Choose one of this proposal's options.");
    const votes = current.votes && typeof current.votes === "object" && !Array.isArray(current.votes) ? current.votes : {};
    if (votes[state.user.uid] === intent.option) return finish("Your vote is already recorded.", true);
    // Recomputed from the transaction's current document, so concurrent votes are preserved.
    write(ref, { votes: { ...votes, [state.user.uid]: intent.option }, ...audit }, "decision");
    return finish("Your vote is saved.");
  }
  if (intent.kind === "decision-finalize") {
    if (current.createdByUid !== state.user.uid && state.admin !== true) throw new Error("Only the person who proposed this or a family manager can record the decision.");
    if (current.status === "Decided") return finish(`Decision already recorded: ${text(current.decidedOption)}.`, true);
    const leader = decisionLeader(current.options, current.votes);
    if (leader === null) throw new Error("There is a tie or no votes yet. A clear leading option is needed.");
    if (intent.option !== leader) throw new Error("The votes changed. Review the current leading option before recording the decision.");
    write(ref, { status: "Decided", decidedOption: leader, decidedAt: now, ...audit }, "decision");
    return finish(`Decision recorded: ${leader}.`);
  }
  const op = operationId(intent.operationId);
  if (current._lastReviewOperation === op) return finish("This review is already saved.", true);
  const stamp = flashcardStamp(current);
  if (!intent.expected || intent.expected.box !== stamp.box || intent.expected.nextReview !== stamp.nextReview) {
    throw new Error("This card was reviewed on another device. Refresh it before grading again.");
  }
  if (stamp.nextReview > now) throw new Error("This card is not due for review yet.");
  const next = reviewFlashcard(current, intent.knew, now);
  write(ref, { ...next, _lastReviewOperation: op, lastReviewedAt: now, ...audit }, "flashcard");
  return finish(`Review saved. Next review in ${REVIEW_INTERVAL_DAYS[next.box]} day${REVIEW_INTERVAL_DAYS[next.box] === 1 ? "" : "s"}.`);
}
