// Built-in free connectors for the web assistant, same sources and phrasing rules as Android core/connectors/FreeData.kt
// and FreeParse.kt: weather (Open-Meteo), currency (Frankfurter, ECB rates) and Wikipedia. No keys, no cost, nothing from the
// family's data is sent: only the city, the currency pair or the topic the person typed. Browsers can't read Google News RSS, so news stays on the phone.
export const HOSTS = Object.freeze(["geocoding-api.open-meteo.com", "api.open-meteo.com", "api.frankfurter.dev", "en.wikipedia.org"]);

const FX = /^\s*(?:convert\s+)?([0-9][0-9,]*(?:\.[0-9]+)?)\s*([a-z]{3})\s+(?:to|in|into)\s+([a-z]{3})\s*\??\s*$/i;
const WEATHER1 = /^(?:what'?s|what is|how'?s|how is|show|tell me)?\s*(?:me\s+)?(?:the\s+)?(?:weather|temperature|mausam)(?:\s+(?:in|at|of|for)\s+([a-z .'-]{2,30}?))?(?:\s+(?:today|now|tomorrow))?$/i;
const WEATHER2 = /^([a-z .'-]{2,30}?)\s+(?:weather|ka mausam|mausam)(?:\s+(?:today|now))?$/i;
const WIKI = /^\s*(?:wiki(?:pedia)?|who is|who was|what is|what was)\s+(?:the\s+)?([^?]{2,60}?)\s*\??\s*$/i;

export function parseFx(t) {
  const m = FX.exec(String(t)); if (!m) return null;
  return { amount: Number(m[1].replace(/,/g, "")), from: m[2].toUpperCase(), to: m[3].toUpperCase() };
}
/** "weather", "weather in Pune", "Pune weather" → city ("" = saved city); null otherwise. */
export function parseWeatherCity(t) {
  const q = String(t).trim().replace(/[?.!]+$/, "").trim();
  let m = WEATHER1.exec(q); if (m) return (m[1] || "").trim();
  m = WEATHER2.exec(q); if (m) return m[1].trim().replace(/^the\s+/i, "").trim();
  return null;
}
/** Only explicit "wiki …" requests go to Wikipedia from here; "who is …" is left to the AI unless the person said wiki. */
export function parseWiki(t) {
  const m = WIKI.exec(String(t)); if (!m) return null;
  return /^\s*wiki/i.test(t) ? m[1].trim() : null;
}
export function describe(code) {
  if (code === 0) return "Clear"; if (code === 1 || code === 2) return "Partly cloudy"; if (code === 3) return "Cloudy";
  if (code === 45 || code === 48) return "Fog"; if (code >= 51 && code <= 57) return "Drizzle"; if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow"; if (code >= 80 && code <= 82) return "Showers"; if (code >= 95 && code <= 99) return "Thunderstorm";
  return "Weather";
}
const inr = (n, d = 2) => n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

async function getJson(fetchFn, url, signal) {
  const host = new URL(url).hostname;
  if (!HOSTS.includes(host)) throw new Error("Host not allowed");
  const r = await fetchFn(url, { signal, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
const q = encodeURIComponent;

/**
 * Answers a currency, weather or "wiki …" question from free public sources, or returns null when the text is not such a
 * question. [remembered] is the last city used; [remember] is told the city that worked.
 */
export async function quickAnswer(text, { fetchFn, signal, remembered = "", remember = () => {} } = {}) {
  const fx = parseFx(text);
  if (fx) {
    if (fx.from === fx.to) return `${inr(fx.amount)} ${fx.from} = **${inr(fx.amount)} ${fx.to}**`;
    try {
      const j = await getJson(fetchFn, `https://api.frankfurter.dev/v2/rate/${fx.from}/${fx.to}`, signal);
      return `${inr(fx.amount)} ${fx.from} = **${inr(fx.amount * Number(j.rate))} ${fx.to}**\n\nECB reference rate (Frankfurter), updated on working days.`;
    } catch { return "Could not get that exchange rate right now. Check the currency codes (like USD or INR) and try again."; }
  }
  const city = parseWeatherCity(text);
  if (city !== null) {
    const name = city || remembered;
    if (!name) return "Which city? Try “weather in Pune”.";
    try {
      const g = await getJson(fetchFn, `https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${q(name)}`, signal);
      const p = g.results?.[0]; if (!p) return `I could not find a place called “${name}”.`;
      const w = await getJson(fetchFn, `https://api.open-meteo.com/v1/forecast?latitude=${Number(p.latitude)}&longitude=${Number(p.longitude)}` +
        "&current=temperature_2m,apparent_temperature,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1", signal);
      remember(name);
      const place = p.name + (p.admin1 ? ", " + p.admin1 : "");
      return `**${place}**: ${describe(w.current.weather_code)}, ${Math.trunc(w.current.temperature_2m)}°C (feels ${Math.trunc(w.current.apparent_temperature)}°C). ` +
        `High ${Math.trunc(w.daily.temperature_2m_max[0])}°, low ${Math.trunc(w.daily.temperature_2m_min[0])}°, rain chance ${Math.trunc(w.daily.precipitation_probability_max?.[0] ?? 0)}%.\n\nOpen-Meteo.`;
    } catch { return "Could not get the weather right now. Try again in a moment."; }
  }
  const topic = parseWiki(text);
  if (topic) {
    try {
      const s = await getJson(fetchFn, `https://en.wikipedia.org/w/api.php?action=opensearch&format=json&limit=1&origin=*&search=${q(topic)}`, signal);
      const title = s?.[1]?.[0]; if (!title) return `Wikipedia has no page for “${topic}”.`;
      const o = await getJson(fetchFn, "https://en.wikipedia.org/api/rest_v1/page/summary/" + q(title).replace(/%20/g, "%20"), signal);
      const url = /^https:\/\/en\.(m\.)?wikipedia\.org\//.test(o.content_urls?.desktop?.page || "") ? o.content_urls.desktop.page : "https://en.wikipedia.org/wiki/" + q(title);
      return `**${o.title || title}**\n\n${String(o.extract || "").slice(0, 700)}\n\n${url}`;
    } catch { return "Could not reach Wikipedia right now. Try again in a moment."; }
  }
  return null;
}
