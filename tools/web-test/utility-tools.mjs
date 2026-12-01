import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { calculate, CalculatorError, formatToolNumber, TOOL_UNITS, convertUnit, typedCurrency,
  toolClock, emptyStopwatch, stopwatchElapsed, stopwatchAction, emptyTimer, timerRemaining, timerAction,
  WORLD_ZONES, worldClocks, TRANSLATION_LANGUAGES, translationUrl, weatherUrl, makeQr, qrSvg, decodeQrPixels, utilityCapabilities } from "../../web/utility-tools.mjs";

const close = (actual, expected, tolerance = 1e-10) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);
test("calculator matches native precedence, postfix operators, constants and scientific functions", () => {
  assert.equal(calculate("2+3*4"), 14); assert.equal(calculate("(2+3)×4"), 20);
  assert.equal(calculate("2^3^2"), 512); assert.equal(calculate("-2^2"), 4); assert.equal(calculate("-(2^2)"), -4);
  assert.equal(calculate("2^-3"), .125); assert.equal(calculate("-3!"), -6); assert.equal(calculate("0!"), 1);
  assert.equal(calculate("200×10%"), 20); assert.equal(calculate("50%%"), .005);
  close(calculate("sin(30)"), .5); assert.equal(calculate("cos(90)"), 0); close(calculate("tan(45)"), 1);
  close(calculate("asin(.5)"), 30); close(calculate("acos(0)"), 90); close(calculate("atan(1)"), 45);
  close(calculate("sin(pi/2)", true), 1); close(calculate("acos(0)", true), Math.PI / 2);
  close(calculate("ln(e)"), 1); assert.equal(calculate("log(1000)"), 3); assert.equal(calculate("√(81)+abs(−4)"), 13);
  close(calculate("π"), Math.PI); assert.equal(calculate("1E+3 + 2e-2"), 1000.02);
});
test("calculator rejects arbitrary code, malformed/domain expressions and resource exhaustion", () => {
  for (const value of ["", "1/0", "sqrt(-1)", "ln(-1)", "acos(2)", "171!", "1.5!", "(-2)!", "1..2", "1E", "1e+2", "2(3)", "sin(30", "process.exit()", "globalThis.alert(1)", "1;2", "Math.random()", "constructor.constructor('return 1')()"])
    assert.throws(() => calculate(value), CalculatorError, value);
  assert.throws(() => calculate("(".repeat(160) + "1" + ")".repeat(160)), /nested/);
  assert.throws(() => calculate("1".repeat(1025)), /1,024/);
  assert.throws(() => calculate("1e308*1e308"), /Too large/);
});
test("formatting follows native significant digits and integer/exponent rules", () => {
  assert.equal(formatToolNumber(Math.PI), "3.141592654"); assert.equal(formatToolNumber(1000), "1000");
  assert.equal(formatToolNumber(1e-5), "1.000000000e-05"); assert.equal(formatToolNumber(1.2e20), "1.200000000e+20");
  assert.equal(formatToolNumber(1.25), "1.25"); assert.equal(formatToolNumber(-0), "0");
});
test("all 43 units and exact native factors are kept in the web catalog", () => {
  const source = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/ui/tools/ToolMath.kt", import.meta.url), "utf8");
  const native = [...source.matchAll(/"([^"]+)" to listOf\((.+)\)/g)].map(([, category, values]) => [category,
    [...values.matchAll(/Measure\("([^"]+)",\s*([^)]*)\)/g)].map(([, name, value]) => ({ name, toBase: calculate(value) }))]);
  assert.deepEqual(TOOL_UNITS, Object.fromEntries(native));
  assert.equal(Object.values(TOOL_UNITS).flat().length, 43);
  close(convertUnit("Length", 1, "mile", "km"), 1.609344); close(convertUnit("Weight", 1, "pound", "kg"), .45359237);
  close(convertUnit("Area", 1, "acre", "sq ft"), 43560, 1e-8); assert.equal(convertUnit("Data", 1, "GB", "MB"), 1024);
  close(convertUnit("Temperature", 32, "°F", "°C"), 0); close(convertUnit("Temperature", 0, "°C", "K"), 273.15);
  assert.throws(() => convertUnit("Length", "", "m", "km"), /valid/); assert.throws(() => convertUnit("Imaginary", 1, "a", "b"), /supported/);
});
test("currency uses only a supplied rate, rounds native directions, and rejects absent rates", () => {
  assert.deepEqual(typedCurrency(10, 82.1234, "usd"), { code: "USD", value: 10, rate: 82.1234, toInr: 821.23, fromInr: .1218 });
  for (const rate of ["", 0, -1, Infinity]) assert.throws(() => typedCurrency(1, rate), /rate/);
  assert.throws(() => typedCurrency(1, 10, "<x>"), /currency code/);
});
test("stopwatch counts monotonic elapsed time, pauses, resumes and retains cumulative laps", () => {
  let state = stopwatchAction(emptyStopwatch(), "start", 1000);
  assert.equal(stopwatchElapsed(state, 3500), 2500);
  state = stopwatchAction(state, "lap", 3500); state = stopwatchAction(state, "lap", 5000);
  assert.deepEqual(state.laps, [4000, 2500]); state = stopwatchAction(state, "pause", 6000);
  assert.equal(stopwatchElapsed(state, 99000), 5000);
  state = stopwatchAction(state, "start", 100000); assert.equal(stopwatchElapsed(state, 101500), 6500);
  assert.equal(toolClock(3661123, true), "1:01:01.1"); assert.equal(toolClock(-1), "00:00");
  assert.deepEqual(stopwatchAction(state, "reset", 120000), emptyStopwatch());
});
test("timer uses a deadline so throttled callbacks do not drift or ring repeatedly", () => {
  let state = timerAction(emptyTimer(), "start", 1000, .5);
  assert.equal(timerRemaining(state, 11000), 20000);
  state = timerAction(state, "pause", 11000); assert.equal(timerRemaining(state, 999999), 20000);
  state = timerAction(state, "start", 200000, 99); assert.equal(state.deadline, 220000);
  state = timerAction(state, "tick", 230000); assert.equal(state.completed, true); assert.equal(state.running, false);
  assert.equal(timerAction(state, "tick", 240000), state);
  assert.equal(timerAction(state, "start", 250000, 1).deadline, 310000);
  assert.throws(() => timerAction(emptyTimer(), "start", 0, 0), /longer than zero/);
});
test("world clock zones and external tool languages match Android; DST comes from time-zone data", () => {
  const source = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/ui/tools/ToolsScreens.kt", import.meta.url), "utf8");
  const zones = source.slice(source.indexOf("private val ZONES"), source.indexOf("private fun WorldClock"));
  assert.deepEqual(WORLD_ZONES, [...zones.matchAll(/"([^"]+)" to "([^"]+)"/g)].map(([, zone, name]) => ({ zone, name })));
  const langs = source.slice(source.indexOf("val langs ="), source.indexOf("OutlinedTextField(text", source.indexOf("val langs =")));
  assert.deepEqual(TRANSLATION_LANGUAGES, [...langs.matchAll(/"([^"]+)" to "([^"]+)"/g)].map(([, code, name]) => ({ code, name })));
  const winter = worldClocks(Date.UTC(2026, 0, 15, 12), "en-US"), summer = worldClocks(Date.UTC(2026, 6, 15, 12), "en-US");
  assert.equal(winter.find((row) => row.zone === "Asia/Kolkata").offset, "UTC+05:30");
  assert.equal(winter.find((row) => row.zone === "America/New_York").offset, "UTC-05:00");
  assert.equal(summer.find((row) => row.zone === "America/New_York").offset, "UTC-04:00");
  assert.equal(new URL(translationUrl("hello&tl=xx", "hi")).searchParams.get("text"), "hello&tl=xx");
  assert.equal(new URL(weatherUrl("Delhi&x=<script>")).searchParams.get("q"), "weather Delhi&x=<script>");
});
function pixels(qr, scale = 6, inverted = false) {
  const border = 4, width = (qr.size + border * 2) * scale, data = new Uint8ClampedArray(width * width * 4);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const row = Math.floor(y / scale) - border, column = Math.floor(x / scale) - border, dark = qr.matrix[row]?.[column] === true;
    const value = dark !== inverted ? 0 : 255, index = (y * width + x) * 4;
    data[index] = data[index + 1] = data[index + 2] = value; data[index + 3] = 255;
  }
  return { data, width };
}
test("actual generated QR codes independently decode as ASCII, URL and UTF-8 text", async () => {
  for (const text of ["SARAH AI", "1234567890", "https://example.test/family?name=Asha&count=2", "नमस्ते परिवार ❤️", "家族の思い出 🌼", "line 1\nline 2 <script>", "<SCRIPT>alert(1)</SCRIPT>", '<ScRiPt src="x"/>']) {
    const qr = makeQr(text), image = pixels(qr), decoded = await decodeQrPixels(image.data, image.width, image.width);
    assert.equal(decoded?.text, text); assert.equal(decoded.version, qr.version);
    const svg = qrSvg(qr); assert.match(svg, /viewBox="0 0 \d+ \d+"/); assert.doesNotMatch(svg, /<script\b/i);
  }
  const inverse = pixels(makeQr("Inverted code"), 6, true);
  assert.equal((await decodeQrPixels(inverse.data, inverse.width, inverse.width))?.text, "Inverted code");
});
test("QR input/size limits fail clearly and blank images do not create a fake reading", async () => {
  assert.throws(() => makeQr(""), /Enter some text/); assert.throws(() => makeQr("a".repeat(2049)), /2,048/);
  assert.throws(() => makeQr("\ud800"), /Unicode/); assert.throws(() => qrSvg({ size: 21, matrix: [] }), /invalid/);
  assert.throws(() => qrSvg(makeQr("A"), 0), /invalid/);
  assert.equal(await decodeQrPixels(new Uint8ClampedArray(64 * 64 * 4).fill(255), 64, 64), null);
  await assert.rejects(() => decodeQrPixels(new Uint8ClampedArray(4), 100, 100), /valid QR image/);
});
test("camera capability checks never request permission and the local decoder covers missing BarcodeDetector", async () => {
  let requested = 0;
  const environment = { isSecureContext: true, navigator: { mediaDevices: { getUserMedia() { requested++; } } }, document: { createElement: () => ({ getContext: () => ({}) }) } };
  const status = await utilityCapabilities(environment);
  assert.equal(status.camera, true); assert.equal(status.fileScan, true); assert.equal(status.nativeQr, false); assert.equal(requested, 0);
  assert.equal((await utilityCapabilities({ ...environment, isSecureContext: false })).camera, false);
  assert.equal((await utilityCapabilities({ ...environment, BarcodeDetector: { getSupportedFormats: async () => ["qr_code"] } })).nativeQr, true);
});
test("vendored QR code retains its upstream license and pinned source digest", () => {
  const encoderSource = readFileSync(new URL("../vendor/qrcodegen.ts", import.meta.url), "utf8"), encoder = readFileSync(new URL("../../web/vendor/qrcodegen.mjs", import.meta.url), "utf8");
  const digest = createHash("sha256").update(encoderSource).digest("hex");
  assert.ok(encoder.includes(`SHA-256 ${digest}`)); assert.ok(encoder.includes("Copyright (c) Project Nayuki")); assert.ok(encoder.includes("MIT License"));
  assert.match(readFileSync(new URL("../../web/vendor/LICENSE-jsqr.txt", import.meta.url), "utf8"), /Apache License/);
  const decoder = readFileSync(new URL("../../web/vendor/jsqr.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(decoder, /\beval\s*\(|new Function\s*\(|XMLHttpRequest|\bfetch\s*\(/);
});
