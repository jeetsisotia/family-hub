// A small on-device problem log for the web app (parity with the Android crash log).
// It keeps the last few uncaught errors in this browser only; nothing is uploaded. The person can copy the report.
const KEY = "sarah.crashlog.v1";
const MAX_ENTRIES = 8;
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").slice(0, n);

export function readLog(storage) {
  try {
    const rows = JSON.parse(storage.getItem(KEY) || "[]");
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r.message === "string").slice(-MAX_ENTRIES) : [];
  } catch { return []; }
}

export function record(storage, kind, error, where = "", now = Date.now()) {
  try {
    const message = clip(error?.message ?? error, 300) || "Unknown error";
    const stack = clip(error?.stack, 1200);
    const rows = readLog(storage);
    const last = rows[rows.length - 1];
    if (last && last.message === message && last.kind === kind && now - last.t < 2000) { last.count = (last.count || 1) + 1; }
    else rows.push({ t: now, kind: clip(kind, 20), message, where: clip(where, 200), stack, count: 1 });
    storage.setItem(KEY, JSON.stringify(rows.slice(-MAX_ENTRIES)));
  } catch { /* the logger must never throw */ }
}

export function clearLog(storage) { try { storage.removeItem(KEY); } catch { /* ignore */ } }

export function install(win, storage, now = () => Date.now()) {
  win.addEventListener("error", (e) => record(storage, "error", e.error || e.message, `${e.filename || ""}:${e.lineno || 0}`, now()));
  win.addEventListener("unhandledrejection", (e) => record(storage, "promise", e.reason, "", now()));
}

export function reportText(rows, app = "SARAH AI web", ua = "") {
  if (!rows.length) return "";
  return [`${app} problem report`, clip(ua, 200), ...rows.map((r) =>
    `\n${new Date(r.t).toISOString()} ${r.kind}${r.count > 1 ? ` x${r.count}` : ""}\n${r.message}${r.where ? `\n${r.where}` : ""}${r.stack ? `\n${r.stack}` : ""}`)].join("\n");
}
