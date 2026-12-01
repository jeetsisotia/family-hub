import assert from "node:assert/strict";
import { normalEdit, outputSize, validatePhoto, trackPoint, acceptTrackPoint, distanceMeters, trackDistance, trackGeoJSON, TRACK_MAX_POINTS } from "../../web/local-tools.mjs";

assert.deepEqual(normalEdit({ quarterTurns: -1, crop: 4, brightness: 200, contrast: -200 }), { quarterTurns: 3, flip: false, crop: 10, brightness: 100, contrast: -100 });
assert.deepEqual(outputSize(400, 200, { crop: 50, quarterTurns: 1 }, 1000), { width: 100, height: 200, sourceWidth: 200, sourceHeight: 100 });
assert.deepEqual(outputSize(8000, 4000, {}, 1000), { width: 1000, height: 500, sourceWidth: 8000, sourceHeight: 4000 });
assert.throws(() => outputSize(9000, 30, {}), /too large/);
assert.ok(validatePhoto({ type: "image/png", size: 100 }, 128, 128));
assert.throws(() => validatePhoto({ type: "image/svg+xml", size: 100 }, 128, 128), /JPEG/);
assert.throws(() => validatePhoto({ type: "image/jpeg", size: 20000000 }, 128, 128), /15 MB/);
const gps = (lat, lon, accuracy, timestamp) => trackPoint({ coords: { latitude: lat, longitude: lon, accuracy }, timestamp });
const a = gps(28.61, 77.21, 10, 1000), b = gps(28.611, 77.21, 10, 11000);
assert.equal(acceptTrackPoint([], a), true);
assert.equal(acceptTrackPoint([a], b), true);
assert.equal(acceptTrackPoint([a], gps(28.611, 77.21, 105, 11000)), false);
assert.equal(acceptTrackPoint([a], gps(28.611, 77.21, 10, 1000)), false);
assert.equal(acceptTrackPoint([a], gps(40, 77.21, 10, 11000)), false);
assert.equal(acceptTrackPoint([a], gps(28.6100001, 77.21, 10, 11000)), false);
assert.equal(acceptTrackPoint(Array(TRACK_MAX_POINTS).fill(a), b), false);
assert.equal(trackPoint({ coords: { latitude: 91, longitude: 0, accuracy: 10 }, timestamp: 100 }), null);
assert.equal(trackPoint({ coords: { latitude: null, longitude: 77.21, accuracy: 10 }, timestamp: 1000 }), null,
  "null coordinates may not become 0,0");
assert.equal(trackPoint({ coords: { latitude: 28.61, longitude: "77.21", accuracy: 10 }, timestamp: 1000 }), null,
  "string coordinates are rejected");
assert.equal(trackPoint({ coords: { latitude: 28.61, longitude: 77.21, accuracy: null }, timestamp: 1000 }), null,
  "missing accuracy must not be treated as perfect accuracy");
assert.equal(trackPoint({ coords: { latitude: 28.61, longitude: 77.21, accuracy: 10 }, timestamp: "1000" }), null,
  "timestamps must be genuine numbers");
assert.equal(trackPoint({ coords: { latitude: 28.61, longitude: 77.21, accuracy: 10 }, timestamp: 1000 }).lat, 28.61);
assert.ok(distanceMeters(a, b) > 100 && distanceMeters(a, b) < 120);
assert.ok(trackDistance([a, b]) > 100);
assert.deepEqual(trackGeoJSON([a, b]).features[0].geometry.coordinates, [[77.21, 28.61], [77.21, 28.611]]);
assert.throws(() => trackGeoJSON([a]), /At least two/);
console.log("ALL PASSED: local photo editing bounds, reversible settings and private GPS filters/export.");
