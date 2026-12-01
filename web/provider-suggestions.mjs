/* Google grounding display boundary. API HTML is untrusted; it never enters the
 * app document. Keep the allowlist and sandbox together when changing this file. */
const MAX_HTML = 64_000;
const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ELEMENTS = new Set("div span p a b strong em small ul ol li br svg g path circle rect line polyline polygon ellipse defs clippath".split(" "));
const DROP = new Set("script iframe frame frameset object embed applet form input button textarea select option link meta base template noscript audio video source track canvas img image use foreignobject animate animatemotion animatetransform set".split(" "));
const SVG_ATTRIBUTES = new Map(Object.entries({ viewbox: "viewBox", d: "d", fill: "fill", stroke: "stroke", "stroke-width": "stroke-width", "fill-rule": "fill-rule", "clip-rule": "clip-rule", "stroke-linecap": "stroke-linecap", "stroke-linejoin": "stroke-linejoin", cx: "cx", cy: "cy", r: "r", x: "x", y: "y", x1: "x1", x2: "x2", y1: "y1", y2: "y2", rx: "rx", ry: "ry", width: "width", height: "height", points: "points", transform: "transform", opacity: "opacity" }));

export function providerSuggestionsSupported(environment = globalThis) {
  try { return typeof environment.document?.createElement === "function" && !!environment.document.createElement("template").content && "srcdoc" in environment.document.createElement("iframe"); } catch { return false; }
}

/** Deliberately narrow: Google Search suggestions cannot load any resource. */
export function providerSearchUrl(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== "https:" || !["google.com", "www.google.com"].includes(url.hostname) || url.username || url.password || url.port || url.pathname !== "/search" || !url.searchParams.get("q") || url.href.length > 4096) return "";
    return url.href;
  } catch { return ""; }
}

function safeCss(value) {
  const css = String(value).replace(/\/\*[\s\S]*?\*\//g, "");
  if (css.length > 24_000 || /[\\<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(css) || /(?:url\s*\(|image\s*\(|image-set\s*\(|src\s*\(|expression\s*\(|behavior\s*:|-moz-binding|javascript\s*:)/i.test(css)) return "";
  // Retain the supplied light/dark theme, but no imports, fonts or other at-rules.
  if (css.replace(/@media\s*\(\s*prefers-color-scheme\s*:\s*(?:dark|light)\s*\)/gi, "").includes("@")) return "";
  let depth = 0;
  for (const char of css) { if (char === "{") depth++; else if (char === "}" && --depth < 0) return ""; if (depth > 8) return ""; }
  return depth === 0 ? css : "";
}

/** Walk an inert, parsed document. Exported to test the trust boundary without
 * adding a production HTML parser dependency to this static application. */
export function sanitizeProviderSuggestionDocument(document) {
  let nodes = 0, links = 0;
  function walk(node, depth = 0) {
    if (++nodes > 1500 || depth > 32) throw new Error("The search suggestions are too large to display safely.");
    if (node.nodeType === 3) return esc(node.textContent);
    if (node.nodeType !== 1) return "";
    const tag = String(node.localName || node.tagName || "").toLowerCase();
    if (DROP.has(tag)) return "";
    if (tag === "style") { const css = safeCss(node.textContent); return css ? `<style>${css}</style>` : ""; }
    const children = [...(node.childNodes || [])].map((child) => walk(child, depth + 1)).join("");
    if (!ELEMENTS.has(tag)) return children;
    let attributes = "";
    for (const attribute of [...(node.attributes || [])]) {
      const name = attribute.name.toLowerCase(), value = attribute.value;
      if (["class", "id"].includes(name) && /^[a-zA-Z0-9_\-\s]{1,1000}$/.test(value)) attributes += ` ${name}="${esc(value)}"`;
      else if (["title", "aria-label"].includes(name)) attributes += ` ${name}="${esc(value.slice(0,1000))}"`;
      else if (name === "role" && ["img", "presentation", "list", "listitem"].includes(value)) attributes += ` role="${value}"`;
      else if (name === "style") { const css = safeCss(value); if (css && !/[{}@]/.test(css)) attributes += ` style="${esc(css)}"`; }
      else if (SVG_ATTRIBUTES.has(name) && value.length < 3000 && /^[-a-zA-Z0-9.,%#()\s]+$/.test(value) && !/url|expression|javascript/i.test(value)) attributes += ` ${SVG_ATTRIBUTES.get(name)}="${esc(value)}"`;
    }
    if (tag === "a") {
      const href = providerSearchUrl(node.getAttribute?.("href"));
      if (!href) return children;
      links++;
      attributes += ` href="${esc(href)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"`;
    }
    return tag === "br" ? "<br>" : `<${tag}${attributes}>${children}</${tag}>`;
  }
  // Accept an inert fragment (body) or a parsed-document fixture (head + body).
  const html = [...(document.head?.childNodes || []), ...(document.body?.childNodes || [])].map((node) => walk(node)).join("");
  if (!links) throw new Error("No safe Google Search suggestions were supplied.");
  return html;
}

export function sanitizeProviderSuggestions(html, { environment = globalThis } = {}) {
  if (typeof html !== "string" || !html.trim() || html.length > MAX_HTML || typeof environment.document?.createElement !== "function") throw new Error("Search suggestions cannot be displayed safely in this browser.");
  // DOMParser's detached HTML documents can still fetch image/frame URLs. A
  // template fragment stays inert, even while hostile resource nodes are parsed.
  // Never attach this template or any of its original nodes to a live document.
  const template = environment.document.createElement("template");
  if (!template.content) throw new Error("Inert search suggestion parsing is unavailable.");
  template.innerHTML = html;
  return sanitizeProviderSuggestionDocument({ body: template.content });
}

/** Required snippets must render before a grounded answer is shown. Do not
 * persist snippets in records or inject them into the surrounding application. */
export function renderProviderSuggestions(container, suggestions, { environment = globalThis } = {}) {
  container?.replaceChildren();
  const required = typeof suggestions?.html === "string" && !!suggestions.html.trim();
  const empty = { required, rendered: !required, destroy() { container?.replaceChildren(); } };
  if (!required) return empty;
  if (!container || !providerSuggestionsSupported(environment)) return { ...empty, rendered: false, reason: "Safe Google Search suggestions are not supported in this browser." };
  try {
    const safe = sanitizeProviderSuggestions(suggestions.html, { environment });
    const frame = environment.document.createElement("iframe");
    frame.title = "Google Search suggestions";
    frame.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.setAttribute("loading", "lazy");
    frame.style.cssText = "display:block;width:100%;height:180px;border:0;background:transparent;border-radius:10px";
    frame.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer"><style>body{margin:8px;font:14px system-ui,sans-serif}a{overflow-wrap:anywhere}svg{max-width:100%;max-height:48px}</style></head><body>${safe}</body></html>`;
    container.replaceChildren(frame);
    return { required: true, rendered: true, destroy() { if (frame.parentNode === container) container.removeChild(frame); } };
  } catch {
    return { ...empty, rendered: false, reason: "The provider's search suggestions could not be displayed safely. Please ask again with web search off." };
  }
}
