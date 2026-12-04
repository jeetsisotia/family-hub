// Family activity timeline: the same rules as Android family/Timeline.kt, built from records already loaded
// (no extra reads). Privacy: "Only me" records, private shares and health, ID, account, card and note-type records
// never appear; documents show only their name and category; amounts appear for money entries.
export const KINDS = Object.freeze({ MONEY: "Money", TASK: "Tasks", EVENT: "Calendar", REMINDER: "Reminders", DOCUMENT: "Documents" });
const HIDDEN_TYPES = new Set(["medicine", "vital", "period", "habit", "health", "emergency", "vault", "note", "memory", "food", "workout",
  "category", "card", "account", "debit_card", "loan", "lab", "doctor", "allergy"]);
const EDIT_GAP_MS = 2 * 60_000;
const str = (r, k) => (typeof r?.[k] === "string" ? r[k].trim() : "");
const ms = (v) => (typeof v === "number" && Number.isFinite(v) ? v : v && typeof v.toMillis === "function" ? v.toMillis() : null);
const inr = (v) => "₹" + Math.round(v).toLocaleString("en-IN");

export const shareable = (r) => r?._private !== true && str(r, "visibility").toLowerCase() !== "only me" && !HIDDEN_TYPES.has(str(r, "type").toLowerCase());

function kindOf(collection, r) {
  if (collection === "expenses") return "MONEY";
  if (collection === "tasks") return "TASK";
  if (collection === "events") return "EVENT";
  if (collection === "items") return { reminder: "REMINDER", document: "DOCUMENT", subscription: "MONEY", bill: "MONEY", policy: "MONEY" }[str(r, "type")] || null;
  return null;
}
// Web pages for each kind (Android opens its own screens).
const ROUTES = { MONEY: "money", TASK: "tasks", EVENT: "plan", REMINDER: "plan", DOCUMENT: "docs" };
const NOUNS = { MONEY: "a money entry", TASK: "a task", EVENT: "an event", REMINDER: "a reminder", DOCUMENT: "a document" };
export const sentence = (e) => `${e.who} ${e.action} ${NOUNS[e.kind]}: ${e.title}`;

/** Entries newest first. data: { expenses, tasks, events, items } arrays; names: uid -> name. */
export function buildTimeline(data, names = {}, { limit = 300, now = Date.now() } = {}) {
  const out = [];
  const nameOf = (uid) => (uid && names[uid]) || "";
  for (const [collection, recs] of Object.entries(data || {})) {
    for (const r of recs || []) {
      if (!shareable(r)) continue;
      const kind = kindOf(collection, r); if (!kind) continue;
      const title = str(r, "title") || str(r, "destination"); if (!title) continue;
      const detail = kind === "MONEY" ? [typeof r.amountInr === "number" ? inr(r.amountInr) : "", str(r, "category")].filter(Boolean).join(" · ")
        : kind === "DOCUMENT" ? str(r, "category") : "";
      const route = ROUTES[kind], deleted = r.isDeleted === true;
      const creatorUid = str(r, "createdByUid") || str(r, "memberUid");
      const creator = str(r, "createdByName") || str(r, "memberName") || nameOf(creatorUid) || "Someone";
      const created = ms(r.createdAt) ?? ms(r.createdAtMillis);
      if (created != null && !deleted) out.push({ at: created, kind, action: "added", title, detail, who: creator, whoUid: creatorUid, route });
      const updated = ms(r.updatedAt), completed = ms(r.completedAt), doneNow = r.isCompleted === true || r.done === true;
      if (completed != null && doneNow) {
        const uid = str(r, "completedByUid");
        out.push({ at: completed, kind, action: "completed", title, detail, who: str(r, "completedByName") || nameOf(uid) || "Someone", whoUid: uid, route });
      }
      if (updated != null && !deleted && (created == null || updated - created > EDIT_GAP_MS) && (completed == null || Math.abs(updated - completed) > EDIT_GAP_MS)) {
        const uid = str(r, "updatedByUid");
        out.push({ at: updated, kind, action: "updated", title, detail, who: str(r, "updatedByName") || nameOf(uid) || "Someone", whoUid: uid, route });
      }
    }
  }
  // A future time is a date typed into the record, not when someone acted: never shown.
  return out.filter((e) => e.at <= now + 5 * 60_000).sort((a, b) => b.at - a.at).slice(0, limit);
}
export const filterTimeline = (entries, kind, who) => entries.filter((e) => (!kind || e.kind === kind) && (!who || e.who.toLowerCase() === who.toLowerCase()));
