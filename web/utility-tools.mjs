import { QrCode, QrSegment } from "./vendor/qrcodegen.mjs";

/** Pure portable tools. Math and units follow Android ui/tools/ToolMath.kt.
 * In particular, Android applies unary signs before exponentiation: -2^2 = 4.
 * No eval, network, exchange-rate feed, sensor reading or cloud write is used.
 */
export class CalculatorError extends Error { constructor(message) { super(message); this.name = "CalculatorError"; } }
export function calculate(expression, radians = false) {
  if (typeof expression !== "string" || !expression.trim()) throw new CalculatorError("Empty expression");
  if (expression.length > 1024) throw new CalculatorError("Use an expression of at most 1,024 characters");
  const s = expression.replaceAll("×", "*").replaceAll("÷", "/").replaceAll("−", "-").replaceAll("π", "pi").replaceAll("√", "sqrt").replaceAll(" ", "");
  let i = 0, depth = 0;
  const peek = () => s[i] || "";
  const digit = (value) => /^[0-9]$/.test(value), letter = (value) => /^[a-zA-Z]$/.test(value);
  const fail = (message) => { throw new CalculatorError(message); };
  function guarded(fn) { if (++depth > 128) fail("The expression is nested too deeply"); try { return fn(); } finally { depth--; } }
  function expr() { let value = term(); while (peek() === "+" || peek() === "-") { const op = s[i++], next = term(); value = op === "+" ? value + next : value - next; } return value; }
  function term() {
    let value = power();
    while (peek() === "*" || peek() === "/") { const op = s[i++], next = power(); if (op === "/" && next === 0) fail("Cannot divide by zero"); value = op === "*" ? value * next : value / next; }
    return value;
  }
  function power() { return guarded(() => { const base = unary(); if (peek() !== "^") return base; i++; return Math.pow(base, power()); }); }
  function unary() { return guarded(() => { if (peek() === "-") { i++; return -unary(); } if (peek() === "+") { i++; return unary(); } return postfix(atom()); }); }
  function postfix(value) {
    while (peek() === "!" || peek() === "%") {
      if (s[i++] === "%") value /= 100;
      else {
        if (value < 0 || value !== Math.floor(value) || value > 170) fail("Factorial needs a whole number 0–170");
        let product = 1; for (let n = 2; n <= value; n++) product *= n; value = product;
      }
    }
    return value;
  }
  function atom() {
    const char = peek();
    if (char === "(") { i++; const value = expr(); if (peek() !== ")") fail("Missing )"); i++; return value; }
    if (digit(char) || char === ".") {
      const start = i; while (digit(peek()) || peek() === ".") i++;
      if (peek() === "E" || peek() === "e" && i + 1 < s.length && (digit(s[i + 1]) || s[i + 1] === "-")) {
        i++; if (peek() === "-" || peek() === "+") i++; while (digit(peek())) i++;
      }
      const text = s.slice(start, i), value = Number(text);
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(text) || Number.isNaN(value)) fail("Bad number");
      return value;
    }
    if (letter(char)) {
      const start = i; while (letter(peek())) i++;
      const name = s.slice(start, i); if (name === "pi") return Math.PI; if (name === "e") return Math.E;
      if (peek() !== "(") fail(`Unknown '${name}'`);
      i++; const value = expr(); if (peek() !== ")") fail("Missing )"); i++;
      const angle = radians ? value : value * Math.PI / 180, inverse = (value) => radians ? value : value * 180 / Math.PI;
      const clean = (value) => Math.abs(value) < 1e-12 ? 0 : value;
      switch (name) {
        case "sin": return clean(Math.sin(angle)); case "cos": return clean(Math.cos(angle)); case "tan": return clean(Math.tan(angle));
        case "asin": return inverse(Math.asin(value)); case "acos": return inverse(Math.acos(value)); case "atan": return inverse(Math.atan(value));
        case "ln": return Math.log(value); case "log": return Math.log10(value);
        case "sqrt": if (value < 0) fail("No square root of a negative"); return Math.sqrt(value);
        case "abs": return Math.abs(value); default: fail(`Unknown '${name}'`);
      }
    }
    fail(char ? `Unexpected '${char}'` : "Incomplete expression");
  }
  const value = expr();
  if (i !== s.length) fail(`Unexpected '${s[i]}'`);
  if (Number.isNaN(value)) fail("Not a number");
  if (!Number.isFinite(value)) fail("Too large or divide by zero");
  return value;
}
export function formatToolNumber(value) {
  if (!Number.isFinite(value)) throw new CalculatorError("The result is not finite");
  if (value === Math.floor(value) && Math.abs(value) < 1e15) return String(value);
  const exponent = value === 0 ? 0 : Math.floor(Math.log10(Math.abs(value)));
  if (exponent < -4 || exponent >= 10) return value.toExponential(9).replace(/e([+-])(\d)$/, "e$10$2");
  return value.toPrecision(10).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}
export const TOOL_UNITS = Object.freeze(Object.fromEntries(Object.entries({
  Length: [["mm", .001], ["cm", .01], ["m", 1], ["km", 1000], ["inch", .0254], ["foot", .3048], ["yard", .9144], ["mile", 1609.344]],
  Weight: [["mg", 1e-6], ["g", .001], ["kg", 1], ["tonne", 1000], ["ounce", .028349523125], ["pound", .45359237]],
  Volume: [["ml", .001], ["litre", 1], ["cup (US)", .2365882365], ["gallon (US)", 3.785411784], ["teaspoon", .00492892159], ["tablespoon", .0147867648]],
  Area: [["sq m", 1], ["sq ft", .09290304], ["sq yard (gaj)", .83612736], ["acre", 4046.8564224], ["hectare", 10000], ["sq km", 1e6]],
  Speed: [["m/s", 1], ["km/h", 1 / 3.6], ["mph", .44704], ["knot", .514444]],
  Data: [["byte", 1], ["KB", 1024], ["MB", 1048576], ["GB", 1073741824], ["TB", 1099511627776]],
  Time: [["second", 1], ["minute", 60], ["hour", 3600], ["day", 86400], ["week", 604800]],
  Temperature: [["°C", 0], ["°F", 0], ["K", 0]],
}).map(([category, units]) => [category, Object.freeze(units.map(([name, toBase]) => Object.freeze({ name, toBase })))])));
function finite(value, label = "Value") {
  if (typeof value === "string" && !value.trim() || !["number", "string"].includes(typeof value)) throw new Error(`Enter a valid ${label.toLowerCase()}.`);
  const result = Number(value); if (!Number.isFinite(result)) throw new Error(`Enter a finite ${label.toLowerCase()}.`); return result;
}
export function convertUnit(category, value, from, to) {
  const units = TOOL_UNITS[category], input = finite(value);
  const first = units?.find((unit) => unit.name === from), last = units?.find((unit) => unit.name === to);
  if (!first || !last) throw new Error("Choose a supported category and both units.");
  let result;
  if (category === "Temperature") { const celsius = from === "°F" ? (input - 32) * 5 / 9 : from === "K" ? input - 273.15 : input; result = to === "°F" ? celsius * 9 / 5 + 32 : to === "K" ? celsius + 273.15 : celsius; }
  else result = input * first.toBase / last.toBase;
  if (!Number.isFinite(result)) throw new Error("This conversion is too large.");
  return result;
}
export function typedCurrency(value, rate, code = "USD") {
  const input = finite(value), typedRate = finite(rate, "rate"), currency = String(code).trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || typedRate <= 0) throw new Error("Enter a three-letter currency code and a positive rate in rupees.");
  const toInr = Math.round(input * typedRate * 100) / 100, fromInr = Math.round(input / typedRate * 10000) / 10000;
  if (!Number.isFinite(toInr) || !Number.isFinite(fromInr)) throw new Error("This conversion is too large.");
  return { code: currency, value: input, rate: typedRate, toInr, fromInr };
}
export function toolClock(ms, tenths = false) {
  const value = Math.max(0, Math.floor(finite(ms, "duration"))), seconds = Math.floor(value / 1000), hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor(seconds % 3600 / 60)).padStart(2, "0"), rest = String(seconds % 60).padStart(2, "0");
  return `${hours ? hours + ":" : ""}${minutes}:${rest}${tenths ? "." + Math.floor(value % 1000 / 100) : ""}`;
}
export const emptyStopwatch = () => ({ running: false, elapsed: 0, startedAt: null, laps: [] });
export function stopwatchElapsed(state, now) { return Math.max(0, state.elapsed + (state.running ? Math.max(0, finite(now) - state.startedAt) : 0)); }
export function stopwatchAction(state, action, now) {
  const at = finite(now), elapsed = stopwatchElapsed(state, at);
  if (action === "start") return state.running ? state : { ...state, running: true, startedAt: at };
  if (action === "pause") return { ...state, running: false, elapsed, startedAt: null };
  if (action === "reset") return emptyStopwatch();
  if (action === "lap") return !state.running ? state : { ...state, laps: [elapsed, ...state.laps].slice(0, 500) };
  throw new Error("Choose a valid stopwatch action.");
}
export const emptyTimer = () => ({ running: false, remaining: 0, deadline: null, completed: false });
export function timerRemaining(state, now) { return state.running ? Math.max(0, state.deadline - finite(now)) : Math.max(0, state.remaining); }
export function timerAction(state, action, now, minutes = 5) {
  const at = finite(now), remaining = timerRemaining(state, at);
  if (action === "reset") return emptyTimer();
  if (action === "tick") return state.running && remaining <= 0 ? { running: false, remaining: 0, deadline: null, completed: true } : state;
  if (action === "pause") return { running: false, remaining, deadline: null, completed: state.completed || state.running && remaining <= 0 };
  if (action === "start") {
    if (state.running) return state;
    const duration = remaining > 0 ? remaining : Math.round(finite(minutes, "minutes") * 60000);
    if (duration <= 0 || duration > 7 * 86400000) throw new Error("Set a countdown longer than zero and no longer than seven days.");
    return { running: true, remaining: duration, deadline: at + duration, completed: false };
  }
  throw new Error("Choose a valid timer action.");
}
export const WORLD_ZONES = Object.freeze([
  ["Asia/Kolkata", "India"], ["Asia/Dubai", "Dubai"], ["Europe/London", "London"], ["Europe/Berlin", "Berlin"], ["America/New_York", "New York"],
  ["America/Los_Angeles", "San Francisco"], ["Asia/Singapore", "Singapore"], ["Asia/Tokyo", "Tokyo"], ["Australia/Sydney", "Sydney"], ["America/Toronto", "Toronto"],
].map(([zone, name]) => Object.freeze({ zone, name })));
export const TRANSLATION_LANGUAGES = Object.freeze([
  ["hi", "Hindi"], ["en", "English"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"], ["mr", "Marathi"],
  ["gu", "Gujarati"], ["kn", "Kannada"], ["ml", "Malayalam"], ["pa", "Punjabi"], ["ur", "Urdu"],
].map(([code, name]) => Object.freeze({ code, name })));
export function translationUrl(text, language = "hi") {
  if (typeof text !== "string" || !text.trim() || text.length > 5000 || !TRANSLATION_LANGUAGES.some((entry) => entry.code === language)) throw new Error("Enter up to 5,000 characters and choose a translation language.");
  return `https://translate.google.com/?sl=auto&tl=${language}&op=translate&text=${encodeURIComponent(text)}`;
}
export function weatherUrl(city = "") { if (typeof city !== "string" || city.length > 200) throw new Error("Enter a short city name."); return `https://www.google.com/search?q=${encodeURIComponent("weather " + city.trim())}`; }
export function worldClocks(now = Date.now(), locale) {
  const date = new Date(finite(now)); if (!Number.isFinite(date.getTime())) throw new Error("Choose a valid clock time.");
  return WORLD_ZONES.map(({ zone, name }) => {
    const formatter = new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit", second: "2-digit" });
    const offset = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
    return { zone, name, time: formatter.format(date), date: new Intl.DateTimeFormat(locale, { timeZone: zone, day: "numeric", month: "short", year: "numeric" }).format(date), offset: offset.replace("GMT", "UTC") + (offset === "GMT" ? "+00:00" : "") };
  });
}

// QR symbols are actual ISO QR encodings from the vendored Nayuki library.
// Unicode byte segments carry UTF-8 ECI 26. Nothing is sent to a QR service.
export function makeQr(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Enter some text or a link for the QR code.");
  for (const character of text) { const point = character.codePointAt(0); if (point >= 0xd800 && point <= 0xdfff) throw new Error("The text contains an incomplete Unicode character."); }
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 2048) throw new Error("Keep the QR content to 2,048 UTF-8 bytes or fewer.");
  const segments = /[^\x00-\x7f]/.test(text) ? [QrSegment.makeEci(26), QrSegment.makeBytes([...bytes])] : QrSegment.makeSegments(text);
  const qr = QrCode.encodeSegments(segments, QrCode.Ecc.MEDIUM);
  return { size: qr.size, version: qr.version, matrix: Array.from({ length: qr.size }, (_, y) => Array.from({ length: qr.size }, (_, x) => qr.getModule(x, y))) };
}
export function qrSvg(qr, border = 4) {
  if (!qr || !Number.isInteger(qr.size) || qr.size < 21 || qr.size > 177 || !Array.isArray(qr.matrix) || qr.matrix.length !== qr.size || qr.matrix.some((row) => !Array.isArray(row) || row.length !== qr.size || row.some((value) => typeof value !== "boolean")) || !Number.isInteger(border) || border < 4 || border > 16) throw new Error("The QR symbol is invalid.");
  const size = qr.size + border * 2, cells = [];
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.matrix[y][x]) cells.push(`M${x + border},${y + border}h1v1h-1z`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 ${size} ${size}" role="img" aria-label="Generated QR code" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="black" d="${cells.join("")}"/></svg>`;
}
let decoder;
export async function decodeQrPixels(data, width, height) {
  if (!(data instanceof Uint8ClampedArray) || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 2048 || height > 2048 || width * height > 2000000 || data.length !== width * height * 4) throw new Error("Choose a smaller, valid QR image.");
  decoder ||= import("./vendor/jsqr.mjs").then((module) => module.default);
  const read = await decoder, result = read(data, width, height, { inversionAttempts: "attemptBoth" });
  return result ? { text: result.data, version: result.version, location: result.location } : null;
}
export async function utilityCapabilities(environment = globalThis) {
  let nativeQr = false, canvas = false;
  try { nativeQr = typeof environment.BarcodeDetector?.getSupportedFormats === "function" && (await environment.BarcodeDetector.getSupportedFormats()).includes("qr_code"); } catch { /* Local decoder remains available. */ }
  try { canvas = !!environment.document?.createElement?.("canvas").getContext("2d"); } catch { /* Report the actual rendering capability. */ }
  return { camera: environment.isSecureContext === true && typeof environment.navigator?.mediaDevices?.getUserMedia === "function", fileScan: canvas, nativeQr,
    clipboard: environment.isSecureContext === true && typeof environment.navigator?.clipboard?.writeText === "function", audio: typeof (environment.AudioContext || environment.webkitAudioContext) === "function" };
}
