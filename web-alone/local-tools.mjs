/** Browser-only, zero-network media and activity contracts. No device data is persisted. */
export const PHOTO_LIMIT_BYTES = 15 * 1024 * 1024;
export const PHOTO_MAX_EDGE = 8192;
export const TRACK_MAX_POINTS = 5000;
export function normalEdit(edit = {}) {
  const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  return Object.freeze({
    quarterTurns: ((Math.round(number(edit.quarterTurns, 0)) % 4) + 4) % 4,
    flip: edit.flip === true,
    crop: clamp(number(edit.crop, 100), 10, 100),
    brightness: clamp(number(edit.brightness, 0), -100, 100),
    contrast: clamp(number(edit.contrast, 0), -100, 100)
  });
}
export function outputSize(width, height, edit, limit = PHOTO_MAX_EDGE) {
  if (![width, height, limit].every(x => Number.isSafeInteger(x) && x > 0)) throw new Error("Invalid image dimensions");
  if (width > PHOTO_MAX_EDGE || height > PHOTO_MAX_EDGE) throw new Error("Image is too large for safe local editing");
  const e = normalEdit(edit);
  const fraction = e.crop / 100;
  const cw = Math.max(1, Math.round(width * fraction)), ch = Math.max(1, Math.round(height * fraction));
  const rotated = e.quarterTurns % 2 === 1;
  const w = rotated ? ch : cw, h = rotated ? cw : ch;
  const scale = Math.min(1, limit / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), sourceWidth: cw, sourceHeight: ch };
}
export function validatePhoto(file, width, height) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP photo.");
  if (!Number.isFinite(file.size) || file.size < 1 || file.size > PHOTO_LIMIT_BYTES) throw new Error("The photo must be under 15 MB.");
  outputSize(width, height, normalEdit());
  return true;
}
export function distanceMeters(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function trackPoint(position) {
  const c = position?.coords;
  // Reject null, strings and empty values instead of Number() coercing them to
  // believable coordinates (e.g. missing latitude/longitude can become 0,0).
  const lat = c?.latitude, lon = c?.longitude;
  const accuracy = c?.accuracy, time = position?.timestamp;
  if (![lat, lon, accuracy, time].every(value => typeof value === "number" && Number.isFinite(value)) ||
      Math.abs(lat) > 90 || Math.abs(lon) > 180 || accuracy < 0 || time <= 0) return null;
  return { lat, lon, accuracy, time };
}
/** Reject imprecise fixes, duplicates, out-of-order samples and implausible GPS jumps. */
export function acceptTrackPoint(points, candidate) {
  if (!candidate || candidate.accuracy > 100 || (points?.length || 0) >= TRACK_MAX_POINTS) return false;
  const last = points?.at(-1);
  if (!last) return true;
  const delta = (candidate.time - last.time) / 1000;
  if (delta <= 0 || delta > 3600) return false;
  const meters = distanceMeters(last, candidate);
  return meters >= 4 && meters / delta <= 40;
}
export function trackDistance(points) {
  return points.slice(1).reduce((total, point, i) => total + distanceMeters(points[i], point), 0);
}
export function trackGeoJSON(points) {
  if (!Array.isArray(points) || points.length < 2 || points.some(p => !trackPoint({ coords: {latitude:p.lat, longitude:p.lon, accuracy:p.accuracy}, timestamp:p.time }))) {
    throw new Error("At least two valid GPS fixes are required.");
  }
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: { source: "SARAH AI local activity", recorded: false, distanceMeters: Math.round(trackDistance(points)) }, geometry: { type: "LineString", coordinates: points.map(p => [p.lon, p.lat]) } }] };
}
