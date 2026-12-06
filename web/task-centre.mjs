// Web task centre (read-only): the phone's AI tasks, shown after the owner unlocks the encrypted summary with
// their passphrase (see task-summary.mjs). Status names and labels match Android AgentLogic.TaskStatus (master spec §D.21).
export const STATUS = Object.freeze([
  ["DRAFT", "Draft"], ["AWAITING_INFO", "Awaiting information"], ["QUEUED", "Queued"], ["RUNNING", "Running"],
  ["AWAITING_APPROVAL", "Awaiting approval"], ["PAUSED", "Paused"], ["COMPLETED", "Completed"], ["FAILED", "Failed"],
  ["CANCELLED", "Cancelled"], ["BLOCKED", "Blocked"],
]);
const LABEL = new Map(STATUS);
export const label = (s) => LABEL.get(s) || "Unknown";
const CLOSED = new Set(["COMPLETED", "CANCELLED"]);

/** Per-status counts, only for statuses that have tasks. */
export function counts(tasks) {
  const out = [];
  for (const [id, name] of STATUS) { const n = tasks.filter((t) => t.s === id).length; if (n) out.push({ id, name, n }); }
  return out;
}
/** Open tasks first (newest change first), then finished ones; a status filter narrows both. */
export function arrange(tasks, filter = "") {
  const list = tasks.filter((t) => !filter || t.s === filter).slice().sort((a, b) => b.u - a.u);
  return { open: list.filter((t) => !CLOSED.has(t.s)), done: list.filter((t) => CLOSED.has(t.s)) };
}
export const taskHtml = (t, esc, when) => `<li><div><b>${esc(t.t)}</b><div class="small muted">${esc(label(t.s))}${t.u ? " · " + esc(when(t.u)) : ""}</div>` +
  `${t.b ? `<div class="small">⛔ ${esc(t.b)}</div>` : ""}</div></li>`;
