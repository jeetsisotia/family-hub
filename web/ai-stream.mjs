// Gemini streaming and grounded sources for the web assistant (master spec §D.16), matching Android GeminiClient:
// text arrives as server-sent events; sources come only from Google's grounding data, never from the model's own text.

/** Splits an SSE buffer into complete `data:` JSON payloads and the unfinished remainder. Bad JSON is skipped. */
export function parseSse(buffer) {
  const events = [];
  const parts = String(buffer).replace(/\r\n/g, "\n").split("\n\n");
  const rest = parts.pop();
  for (const block of parts) {
    const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    if (!data || data === "[DONE]") continue;
    try { events.push(JSON.parse(data)); } catch { /* ignore a malformed event */ }
  }
  return { events, rest };
}

/** The text in one streamed chunk (thought parts are not shown). */
export const chunkText = (j) => (j?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");

/** Web sources from grounding metadata: https only, no repeats, at most [max]. */
export function groundingSources(j, max = 8) {
  const chunks = j?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const out = [], seen = new Set();
  for (const c of chunks) {
    const u = String(c?.web?.uri || "");
    if (!/^https:\/\//i.test(u) || seen.has(u)) continue;
    seen.add(u); out.push({ t: String(c.web.title || "").slice(0, 120) || u, u });
    if (out.length >= max) break;
  }
  return out;
}

/** True when Google says it searched the web for this answer. */
export const searched = (j) => {
  const g = j?.candidates?.[0]?.groundingMetadata;
  return !!g && ((g.groundingChunks || []).length > 0 || (g.webSearchQueries || []).length > 0);
};

/** A safe link for a source: only https URLs become links. */
export const safeSourceUrl = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || "")) ? String(u) : null);
