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
