import assert from "node:assert/strict";
import { buildFitnessPlan } from "../../web/fitness-coach.mjs";

const base = { age: 30, height: "172", weight: "74", goal: "Improve fitness", level: "Beginner", setting: "Home", days: 3, minutes: 30, equipment: "Bodyweight", limitations: "" };
const home = buildFitnessPlan(base);
assert.equal(home.sessions.length, 3);
assert.ok(home.sessions.every(s => s.moves.length > 0));
assert.ok(home.sessions.flatMap(s => s.moves).every(m => !["Lat pulldown", "Barbell deadlift"].includes(m.name)));

const knee = buildFitnessPlan({ ...base, limitations: "Knee" });
assert.ok(knee.sessions.flatMap(s => s.moves).every(m => !["Chair squat", "Goblet squat", "Leg press", "Brisk walk"].includes(m.name)));

const outdoor = buildFitnessPlan({ ...base, setting: "Outdoor", goal: "Improve stamina" });
assert.ok(outdoor.cardioMinutes > 0);

const advanced = buildFitnessPlan({ ...base, level: "Advanced", days: 5, minutes: 60 });
assert.equal(advanced.sessions.length, 5);
assert.ok(advanced.sessions.flatMap(s => s.moves).every(m => m.sets === 4));

const restricted = buildFitnessPlan({ ...base, limitations: "Knee, Back, Shoulder, Wrist, Ankle" });
assert.ok(restricted.sessions.every(s => s.moves.length === 0));
const minor = buildFitnessPlan({ ...base, age: 16 });
assert.match(minor.safety, /under 18/);
const minorGym = buildFitnessPlan({ ...base, age: 16, setting: "Gym", equipment: "Dumbbells, Gym machines" });
assert.ok(minorGym.sessions.flatMap(s => s.moves).every(m => !["Dumbbell row", "Dumbbell floor press", "Goblet squat", "Lat pulldown", "Seated cable row", "Leg press", "Dumbbell shoulder press", "Barbell deadlift"].includes(m.name)));
const mobility = buildFitnessPlan({ ...base, goal: "Mobility & flexibility" });
assert.ok(mobility.sessions.flatMap(s => s.moves).every(m => ["Seated cat-cow", "Standing hip flexor stretch", "Chest opener stretch", "Seated hamstring stretch", "Ankle circles"].includes(m.name)));
console.log("Web fitness coach checks: 10 passed");
