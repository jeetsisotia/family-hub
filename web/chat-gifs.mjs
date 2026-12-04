export const reactions = [
  ["hello", "Hello", "hi wave greetings"],
  ["thanks", "Thank you", "thanks grateful"],
  ["cheers", "Cheers", "celebrate congratulations party"],
  ["love", "Love", "heart affection"],
  ["birthday", "Happy birthday", "cake party"],
  ["morning", "Good morning", "sunrise hello"],
  ["night", "Good night", "sleep moon"],
  ["coffee", "Coffee time", "chai tea break"],
  ["well-done", "Well done", "proud congratulations"],
  ["hugs", "Big hugs", "support comfort"],
  ["yes", "Yes!", "approve agree"],
  ["wow", "Wow!", "surprise amazing"],
];

export function gifPreview(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.href.length > 1500) return null;
  if (/^(media\d*\.giphy\.com|i\.giphy\.com|c\.tenor\.com|media\.tenor\.com)$/.test(url.hostname) &&
      /\.(gif|webp)$/i.test(url.pathname)) return { image: url.href };
  if (["giphy.com", "www.giphy.com"].includes(url.hostname)) {
    const id = url.pathname.match(/^\/gifs\/(?:[\w-]+-)?([a-zA-Z0-9]+)\/?$/)?.[1];
    if (id) return { image: "https://media.giphy.com/media/" + id + "/giphy.gif" };
  }
  if (["tenor.com", "www.tenor.com"].includes(url.hostname)) {
    const id = url.pathname.match(/^\/view\/(?:[\w-]+-)?(\d+)\/?$/)?.[1];
    if (id) return { frame: "https://tenor.com/embed/" + id };
  }
  return null;
}

// A GIF shared as a Tenor/GIPHY link or pasted as Tenor's "Embed" HTML snippet (same rules as Android
// SharedGifs.kt). Chat text is never rendered as HTML; the snippet is shown as a GIF and sent as its link.
const EMBED = /class\s*=\s*["']tenor-gif-embed["']/i;
// One pass, so "&amp;lt;" becomes "&lt;" and is never decoded twice.
const ENTITIES = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">" };
const unescapeHtml = (s) => s.replace(/&(?:amp|quot|#39|lt|gt);/g, (m) => ENTITIES[m]).replace(/\s+/g, " ").trim();
export function sharedGif(text) {
  const t = String(text ?? "").trim();
  if (EMBED.test(t)) {
    const page = t.match(/https:\/\/(?:www\.)?tenor\.com\/view\/[A-Za-z0-9_-]{1,200}/)?.[0]
      || (t.match(/data-postid\s*=\s*["'](\d{1,25})["']/i)?.[1] ? "https://tenor.com/view/gif-" + t.match(/data-postid\s*=\s*["'](\d{1,25})["']/i)[1] : "");
    if (!page) return null;
    const link = t.match(/<a\b[^>]*>([^<]{1,200})<\/a>/i)?.[1];
    const title = link ? unescapeHtml(link).replace(/ GIF$/i, "").trim().slice(0, 80) : "";
    return { url: page, title };
  }
  if (/^https:\/\/\S{1,1500}$/.test(t) && (/^https:\/\/(?:www\.)?(?:tenor\.com\/view\/[A-Za-z0-9_-]+|giphy\.com\/gifs\/[A-Za-z0-9_-]+)\/?$/.test(t) || gifPreview(t)?.image)) return { url: t, title: "" };
  return null;
}
export const gifLabel = (text) => { const g = sharedGif(text); return g ? (g.title ? "🎞️ GIF: " + g.title : "🎞️ GIF") : null; };
export const normalizeGifText = (text) => (EMBED.test(String(text ?? "")) ? sharedGif(text)?.url || text : text);
