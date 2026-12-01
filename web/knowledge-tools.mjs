/** Native LifeScreens Research/Capture contracts, with browser-owned drafts. */
export const KNOWLEDGE_LIMITS = Object.freeze({ captures: 50, text: 100000, fileBytes: 256 * 1024, sources: 30, url: 4096, topic: 4000 });
export const RESEARCH_SYSTEM = "You are a careful researcher. Compare sources, point out where they disagree, separate facts from opinions, and never invent sources or citations. If you could not search the web, say so plainly. End with a short summary.";
const str = (v) => typeof v === "string" ? v : "";
const operationId = (id) => { if (!/^[A-Za-z0-9_-]{8,100}$/.test(str(id))) throw new Error("Start a new draft before saving."); return id; };
const text = (value, max, label, required = false) => { if (typeof value !== "string" || value.length > max || required && !value.trim()) throw new Error(`${label}${required ? " is required and" : ""} must be at most ${max.toLocaleString()} characters.`); return value.trim(); };
export const knowledgeContextKey = (state) => JSON.stringify([state.user?.uid || "", state.familyId || "", state.space || "all"]);

/** Passive, explicit source links only. No URL is fetched by this module. */
export function knowledgeSourceUrl(value) {
  if (typeof value !== "string" || value.length > KNOWLEDGE_LIMITS.url || /[\u0000-\u0020\u007f]/.test(value)) return "";
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password && url.hostname ? url.href : ""; } catch { return ""; }
}
export function firstCaptureUrl(value) {
  const candidates = str(value).match(/https?:\/\/[^\s<>"']+/gi) || [];
  for (const candidate of candidates) { const url = knowledgeSourceUrl(candidate.replace(/[.,;!]+$/, "")); if (url) return url; }
  return "";
}
export function captureDraft({ id, title = "", content, fileName = "", at = Date.now() }) {
  operationId(id); const value = text(content, KNOWLEDGE_LIMITS.text, "Capture text", true);
  if (!Number.isSafeInteger(at) || at <= 0) throw new Error("The capture date is invalid.");
  const filename = text(fileName, 250, "File name"), name = text(title, 200, "Title") || (filename || value.split(/\r?\n/)[0]).slice(0, 60) || "Captured note";
  return { id, title: name, content: value, fileName: filename, at, url: firstCaptureUrl(value) };
}
export function capturedTextFile(bytes, fileName) {
  if (!/\.(?:txt|md|markdown|csv|json)$/i.test(str(fileName))) throw new Error("Choose a plain-text, Markdown, CSV or JSON file. Pictures and PDFs are not read by this capture tool.");
  if (!(bytes instanceof ArrayBuffer) && !ArrayBuffer.isView(bytes)) throw new Error("The text file could not be read.");
  if (bytes.byteLength > KNOWLEDGE_LIMITS.fileBytes) throw new Error("Choose a text file smaller than 256 KB.");
  let value; try { value = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\ufeff/, ""); } catch { throw new Error("Save this text file as UTF-8 first."); }
  if (/\u0000/.test(value)) throw new Error("This does not look like a UTF-8 text file.");
  return text(value, KNOWLEDGE_LIMITS.text, "File contents", true);
}
export function researchRequest(topic, webSearch = false) {
  if (typeof webSearch !== "boolean") throw new Error("Choose whether to allow web search.");
  return { topic: text(topic, KNOWLEDGE_LIMITS.topic, "Research question", true), system: RESEARCH_SYSTEM, webSearch };
}
/** Sources come only from provider metadata, never from URLs invented in prose. */
export function normalizeResearchReply(reply) {
  if (!reply || typeof reply !== "object") throw new Error("The provider returned no research response.");
  const answer = text(reply.text, KNOWLEDGE_LIMITS.text, "Research answer", true), model = text(str(reply.model), 200, "Model name") || "Configured AI provider";
  const sources = [], seen = new Set(); let omittedSources = 0;
  for (const source of Array.isArray(reply.sources) ? reply.sources : []) {
    const url = knowledgeSourceUrl(source?.url);
    if (!url || seen.has(url) || sources.length >= KNOWLEDGE_LIMITS.sources) { omittedSources++; continue; }
    seen.add(url); sources.push({ title: str(source.title).trim().slice(0, 300) || new URL(url).hostname, url });
  }
  return { text: answer, model, searched: reply.searched === true, sources, omittedSources };
}
export function researchKnowledgeContent(reply) {
  const normalized = normalizeResearchReply(reply);
  const content = normalized.text + (normalized.sources.length ? `\n\nSources:\n${normalized.sources.map((source) => `- ${source.title}: ${source.url}`).join("\n")}` : "");
  if (new TextEncoder().encode(content).byteLength > 600000) throw new Error("The research answer and sources are too large to save as one note.");
  return { ...normalized, content };
}
/** Private additive save, deterministic per draft and never an overwrite. */
export function knowledgePlan(intent, state) {
  if (!state.user?.uid || intent?.ownerUid !== state.user.uid || intent.contextKey !== knowledgeContextKey(state)) throw new Error("The account or space changed. Start a new draft in the current space.");
  if (intent.private !== true || intent.confirmed !== true) throw new Error("Confirm saving this draft to your personal Knowledge vault.");
  if (!["save-capture", "save-research"].includes(intent.kind)) throw new Error("Choose a capture or research answer to save.");
  const operation = operationId(intent.operationId), id = `web_knowledge_${operation}`, reference = { collection: "items", id, private: true };
  const existing = (state.items || []).find((row) => row.id === id && row._private === true);
  if (existing) {
    if (existing.type === "knowledge" && existing._knowledgeOperationId === operation) return { reads: [reference], mutations: [], alreadyRecorded: true, result: "This draft is already saved to your Knowledge vault." };
    throw new Error("A record already uses this draft identifier. No saved note was overwritten.");
  }
  let data;
  if (intent.kind === "save-capture") {
    const draft = captureDraft({ ...intent.draft, id: operation });
    data = { type: "knowledge", title: draft.title, kind: draft.url ? "Link" : "Note", url: draft.url, content: draft.content, tags: "capture", ...(draft.fileName ? { sourceFileName: draft.fileName } : {}) };
  } else {
    const topic = researchRequest(intent.topic).topic, reply = researchKnowledgeContent(intent.reply);
    data = { type: "knowledge", title: (str(intent.title).trim() || topic).slice(0, 80), kind: "Research", content: reply.content, tags: "research", researchModel: reply.model, researchSearched: reply.searched };
  }
  const now = state.now ?? Date.now(); if (!Number.isSafeInteger(now) || now <= 0) throw new Error("The current date is unavailable.");
  Object.assign(data, { createdAt: now, createdByUid: state.user.uid, createdByName: state.user.name || state.user.displayName || "", isDeleted: false, _knowledgeOperationId: operation });
  return { reads: [reference], mutations: [{ ...reference, op: "set", createOnly: true, recordType: "knowledge", data }], result: "Saved to your personal Knowledge vault. It will sync with Android." };
}
export function withKnowledgeDocuments(state, documents) {
  const out = { ...state, items: [...(state.items || [])] };
  for (const document of documents) {
    if (document.collection !== "items" || document.private !== true || !/^web_knowledge_[A-Za-z0-9_-]{8,100}$/.test(document.id) || document.data !== null && (!document.data || typeof document.data !== "object" || Array.isArray(document.data))) throw new Error("Invalid private knowledge record.");
    out.items = out.items.filter((row) => row.id !== document.id || row._private !== true);
    if (document.data !== null) out.items.push({ ...document.data, id: document.id, _private: true });
  }
  return out;
}
