// A small problem log held in memory for the current signed-in session.
const KEY = "sarah.crashlog.v1";
const MAX_ENTRIES = 8;
const errorTypes = new Set(["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError", "URIError", "AggregateError", "AbortError", "NetworkError", "QuotaExceededError", "SecurityError"]);
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").slice(0, n);

export function sessionStorageFor(activeSession) {
  let owner = null, value = null;
  function refresh() {
    const key = activeSession();
    if (key !== owner) { owner = key; value = null; }
    return !!owner;
  }
  return {
    getItem: () => refresh() ? value : null,
    setItem: (_, next) => { if (refresh()) value = next; },
    removeItem: () => { value = null; },
  };
}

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

function safeType(error) {
  try { return errorTypes.has(error?.name) ? error.name : "Unknown error"; }
  catch { return "Unknown error"; }
}

function safeLocation(win, event) {
  try {
    const url = new URL(event.filename, win.location.href);
    if (url.origin !== win.location.origin) return "";
    const script = url.pathname.split("/").at(-1);
    if (!/^[a-z][a-z0-9-]*\.m?js$/.test(script)) return "";
    return `${script}:${Number.isSafeInteger(event.lineno) && event.lineno > 0 ? event.lineno : 0}`;
  } catch { return ""; }
}

export function install(win, storage, now = () => Date.now(), onRecord = () => {}) {
  win.addEventListener("error", event => {
    record(storage, "error", safeType(event.error), safeLocation(win, event), now());
    onRecord();
  });
  win.addEventListener("unhandledrejection", event => {
    record(storage, "promise", safeType(event.reason), "", now());
    onRecord();
  });
}

export function reportText(rows, app = "SARAH AI web", ua = "") {
  if (!rows.length) return "";
  return [`${app} problem report`, clip(ua, 200), ...rows.map((r) =>
    `\n${new Date(r.t).toISOString()} ${r.kind}${r.count > 1 ? ` x${r.count}` : ""}\n${r.message}${r.where ? `\n${r.where}` : ""}${r.stack ? `\n${r.stack}` : ""}`)].join("\n");
}
