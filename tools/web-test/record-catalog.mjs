// Cross-platform contract: fail when an Android item module or field is added,
// removed or changed without updating the browser catalog or a named exception.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { smartDockCards, smartDockHasDueGoal } from "../../web/app-sections.mjs";
import { fileURLToPath } from "node:url";
import {
  RECORD_SPECS, SPECIALIZED_RECORDS, getRecordDefaults, isRecordFieldVisible,
  resolveFieldOptions, recordDateToMillis, recordDateInput, normalizeRecordTime, serializeRecordValues,
  mergeRecordValues, RecordValidationError, isDiaryRecord,
} from "../../web/record-catalog.mjs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const moduleFiles = ["app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt", "app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt"];

// Scan the small declarative Kotlin contract, respecting quoted strings and
// nested calls/lambdas. These tests do not depend on the generated browser data.
function withoutComments(source) {
  let out = "", quote = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      out += c;
      if (c === "\\") out += source[++i] || "";
      else if (c === '"') quote = false;
    } else if (c === '"') { quote = true; out += c; }
    else if (source.startsWith("//", i)) {
      const end = source.indexOf("\n", i); i = end === -1 ? source.length : end - 1;
    } else if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2); i = end === -1 ? source.length : end + 1;
    } else out += c;
  }
  return out;
}

function inside(source, start) {
  let depth = 0, quote = false;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === '"') quote = false;
    } else if (c === '"') quote = true;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return source.slice(start + 1, i);
  }
  throw new Error("Unbalanced Kotlin constructor");
}

function splitArguments(source) {
  let depth = 0, quote = false, start = 0;
  const parts = [];
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === '"') quote = false;
    } else if (c === '"') quote = true;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === "," && depth === 0) { parts.push(source.slice(start, i).trim()); start = i + 1; }
  }
  if (source.slice(start).trim()) parts.push(source.slice(start).trim());
  return parts;
}

function argumentsOf(source) {
  const named = {}, positional = [];
  for (const part of splitArguments(source)) {
    const match = /^(\w+)\s*=\s*([\s\S]*)$/.exec(part);
    if (match) named[match[1]] = match[2];
    else positional.push(part);
  }
  return { named, positional };
}

const quoted = (source) => [...source.matchAll(/"(?:\\.|[^"\\])*"/g)].map(([value]) => JSON.parse(value));
const base = withoutComments(read(moduleFiles[0]));
const repeatRules = withoutComments(read("app/src/main/java/com/familyhub/app/work/ReminderRules.kt"));
const splitRules = withoutComments(read("app/src/main/java/com/familyhub/app/money/Split.kt"));
const challengeRules = withoutComments(read("app/src/main/java/com/familyhub/app/money/Challenges.kt"));
function listIn(source, name) {
  const match = new RegExp(`val ${name}\\s*(?::[^=]+)?=\\s*listOf\\(`).exec(source);
  assert.ok(match, `Native list ${name} exists`);
  const body = inside(source, match.index + match[0].length - 1);
  if (body.includes('"')) return quoted(body);
  const constants = Object.fromEntries([...source.matchAll(/const val (\w+)\s*=\s*("(?:\\.|[^"\\])*")/g)].map((m) => [m[1], JSON.parse(m[2])]));
  return splitArguments(body).map((key) => { assert.ok(constants[key], key); return constants[key]; });
}
const optionSources = {
  PAYMENT_METHODS: listIn(base, "PAYMENT_METHODS"), VITAL_KINDS: listIn(base, "VITAL_KINDS"), WORKOUT_KINDS: listIn(base, "WORKOUT_KINDS"),
  "com.familyhub.app.work.ReminderRules.REPEATS": listIn(repeatRules, "REPEATS"),
  "com.familyhub.app.work.ReminderRules.EARLY_ALERTS.map { it.first }": listIn(repeatRules, "EARLY_ALERTS"),
  "com.familyhub.app.money.Split.MODES": listIn(splitRules, "MODES"),
  "com.familyhub.app.money.Challenges.KINDS": listIn(challengeRules, "KINDS"),
};
const kinds = { TEXT: "text", MULTILINE: "area", NUMBER: "number", DATE: "date", MEMBER: "member", BOOL: "boolean", TIME: "time", TIMES: "text" };
const seen = new Set();
// Fields that exist only in the Android app by an owner rule ("ANDROID ONLY": the browser app is not changed in this phase).
// A record the browser re-saves keeps these fields, the dose ledger and the dose markers (mergeRecordValues starts from the existing record; asserted below).
// Medicine redesign: the unit the amounts and stock are counted in, how often, and the status (paused / stopped / archived).
// Health labs: the optional result, unit, range and test date of a medical report, and the expiry date on a medicine pack.
const ANDROID_ONLY_FIELDS = { medicine: ["unit", "frequency", "status", "expiry"], health: ["labValue", "labUnit", "labLow", "labHigh", "labDateMillis"] };
// Whole record types that exist only in the Android app under the same rule. The browser app does not offer them.
const ANDROID_ONLY_TYPES = new Set(["taxRecord", "insuranceClaim", "rewardRule"]);
let nativeFieldCount = 0;
for (const path of moduleFiles) {
  const source = withoutComments(read(path));
  for (const match of source.matchAll(/val\s+(\w+Module)\s*=\s*ModuleDef\(/g)) {
    const { named: module } = argumentsOf(inside(source, match.index + match[0].length - 1));
    if (module.collection !== '"items"') continue;
    const type = JSON.parse(module.typeValue);
    seen.add(type);
    if (ANDROID_ONLY_TYPES.has(type)) { assert.ok(!RECORD_SPECS[type] && !SPECIALIZED_RECORDS[type], `${type} is Android-only: do not half-add it to the browser`); continue; }
    if (SPECIALIZED_RECORDS[type]) continue;
    const spec = RECORD_SPECS[type];
    assert.ok(spec, `Android module ${type} needs a browser schema or documented specialist mapping`);
    assert.equal(spec.route, JSON.parse(module.route), `${type} route`);
    assert.equal(spec.moduleTitle, JSON.parse(module.title), `${type} module title`);
    assert.equal(spec.privateDefault, module.privateByDefault === "true", `${type} privacy default`);
    assert.equal(spec.titleKey, JSON.parse(module.titleKey || '"title"'), `${type} title key`);
    assert.equal(!!spec.autoCreatedAt, module.autoCreatedAt === "true", `${type} creation timestamp`);
    const nativeKeys = new Set();
    for (const fieldMatch of module.fields.matchAll(/FieldDef\(/g)) {
      const { named, positional } = argumentsOf(inside(module.fields, fieldMatch.index + fieldMatch[0].length - 1));
      const key = JSON.parse(positional[0]), label = JSON.parse(positional[1]);
      const nativeKind = positional[2]?.split(".").at(-1) || "TEXT";
      nativeKeys.add(key);
      if (nativeKind === "PHOTO") {
        assert.ok(spec.externalMediaFields?.some((field) => field.key === key), `${type}.${key} remains explicitly preserved media`);
        continue;
      }
      if (ANDROID_ONLY_FIELDS[type]?.includes(key)) { assert.ok(!spec.fields.some(([name]) => name === key), `${type}.${key} is Android-only: do not half-add it to the browser`); continue; }
      nativeFieldCount++;
      const field = spec.fields.find(([name]) => name === key);
      assert.ok(field, `Missing browser field ${type}.${key}`);
      assert.equal(field[1], label, `${type}.${key} label/units`);
      if (nativeKind === "CHOICE") {
        const expression = named.options || positional[3];
        const choices = expression.startsWith("listOf(") ? quoted(expression) : optionSources[expression];
        assert.ok(choices, `Resolve native choices ${expression}`);
        assert.deepEqual(field[2], choices, `${type}.${key} stored choices`);
      } else assert.equal(field[2], kinds[nativeKind], `${type}.${key} storage kind`);
      assert.equal(!!field[3], named.required === "true" || positional[4] === "true", `${type}.${key} required`);
      if (named.dynamic) assert.equal(spec.fieldMeta?.[key]?.dynamic, JSON.parse(named.dynamic), `${type}.${key} dynamic source`);
      if (named.showIf) assert.ok(spec.fieldMeta?.[key]?.when, `${type}.${key} visibility is mapped`);
    }
    for (const [key] of spec.fields) assert.ok(nativeKeys.has(key) || spec.webOnlyFields?.includes(key), `${type}.${key} is an explicit compatibility field`);
    assert.equal(new Set(spec.fields.map(([key]) => key)).size, spec.fields.length, `${type} unique field keys`);
  }
}
for (const type of Object.keys(RECORD_SPECS)) assert.ok(seen.has(type), `No invented mobile item type: ${type}`);
assert.equal(SPECIALIZED_RECORDS.travel.col, "trips");
{
  const kept = mergeRecordValues("medicine", { title: "Syrup", times: "08:00, 20:00" },
    { existing: { unit: "mL", frequency: "Weekdays (Mon–Fri)", status: "Paused", doseQty: "10, 5", ledger: { a: { k: "take" } }, taken: { "20261218_0800": true }, ledgerBase: 100 } });
  assert.equal(kept.unit, "mL"); assert.equal(kept.status, "Paused"); assert.equal(kept.doseQty, "10, 5");
  assert.deepEqual(kept.ledger, { a: { k: "take" } }); assert.equal(kept.ledgerBase, 100);
  const lab = { labValue: "131", labUnit: "mg/dL", labLow: "", labHigh: "130", labDateMillis: 1798000000000 };
  const report = mergeRecordValues("health", { memberName: "Asha", category: "Medical report", title: "LDL", notes: "Edited in the browser" }, { existing: { ...lab, title: "LDL" } });
  for (const [key, value] of Object.entries(lab)) assert.equal(report[key], value, `browser edit keeps ${key}`);
  assert.equal(mergeRecordValues("medicine", { title: "Syrup", times: "08:00" }, { existing: { expiry: "08/2027" } }).expiry, "08/2027");
}

const now = new Date(2026, 10, 30, 18, 4).getTime();
const noon = recordDateToMillis("2026-11-30");
assert.equal(new Date(noon).getHours(), 12);
assert.equal(recordDateInput(noon), "2026-11-30");
assert.throws(() => recordDateToMillis("2026-02-30"));
assert.throws(() => recordDateToMillis("not a date"));
assert.equal(recordDateToMillis(""), null);
assert.equal(recordDateInput(recordDateToMillis("2028-02-29")), "2028-02-29");
assert.equal(normalizeRecordTime("8:30 pm"), "20:30");
assert.equal(normalizeRecordTime("20.15"), "20:15");
assert.equal(normalizeRecordTime("12 am"), "00:00");
assert.equal(normalizeRecordTime("25:00"), "");
assert.equal(getRecordDefaults("workout", { now, userName: "Asha" }).memberName, "Asha");
assert.equal(getRecordDefaults("reminder", { now }).dateMillis, noon);
assert.equal(getRecordDefaults("birthday", { now }).repeat, "Yearly");
assert.equal(getRecordDefaults("staff").repeat, "MONTHLY");
assert.equal(getRecordDefaults("project").planKind, "Project");
assert.equal(RECORD_SPECS.project.privateDefault, true);
const goal = { type: "project", planKind: "Goal", status: "Planned", _private: true, dueMillis: now };
assert.equal(serializeRecordValues("project", { ...getRecordDefaults("project"), title: "Read one book", planKind: "Goal" }).planKind, "Goal");
assert.equal(smartDockHasDueGoal([goal], now), true);
assert.equal(smartDockHasDueGoal([{ ...goal, _private: false }, { ...goal, status: "Done" }, { ...goal, dueMillis: null }], now), false);
assert.equal(smartDockCards(8, false, false, null, [], true)[0].id, "goals");
assert.ok(smartDockCards(8, false, true, "goals", [], true).every(card => card.id !== "goals"));


const original = { id: "native-id", _private: true, type: "vehicle", title: "Car", createdByUid: "owner", familyId: "family", receiptPhoto: "device-photo", futureField: { list: [1, 2] } };
const saved = mergeRecordValues("vehicle", { title: "My car", receiptPhoto: "attack", createdByUid: "other", familyId: "other", futureField: false }, { existing: original });
assert.equal(saved.title, "My car");
assert.equal(saved.createdByUid, "owner");
assert.equal(saved.familyId, "family");
assert.equal(saved.receiptPhoto, "device-photo");
assert.deepEqual(saved.futureField, { list: [1, 2] });
assert.ok(!("id" in saved) && !("_private" in saved));
assert.equal(original.title, "Car", "No mutation of an open native record");
assert.deepEqual(serializeRecordValues("vehicle", { title: "Edit" }, { existing: original }), { title: "Edit" });
assert.equal(serializeRecordValues("food", { title: "Lunch", kcal: "251.8" }, { now }).kcalText, "251 kcal");
assert.equal(serializeRecordValues("workout", { minutes: "30.7" }, { now }).minutesText, "30 min");
assert.equal(serializeRecordValues("goal", { title: "Trip", amountInr: 10, archived: "false" }, { now }).archived, false);
assert.equal(serializeRecordValues("account", { title: "Cash", openingBalance: "-5.25" }, { now }).openingBalance, -5.25);
assert.equal(new Date(serializeRecordValues("account", { title: "Cash", openingBalance: "10" }, { now }).openingDateMillis).getHours(), 0);
const loan = serializeRecordValues("loan", { title: "Loan", principal: "12000", interestRate: "0", tenureMonths: "12", emiAmount: "" }, { now });
assert.equal(loan.emiAmount, 1000);
assert.equal(loan.amountInr, 12000);
assert.equal(serializeRecordValues("loan", { title: "Loan", principal: "100000", interestRate: "12", tenureMonths: "12" }, { now }).emiAmount, 8884.88);
assert.equal(serializeRecordValues("account", { title: "Bank", last4: "0012" }, { now }).last4, "0012");
assert.throws(() => serializeRecordValues("account", { title: "Bank", last4: "123456789" }), RecordValidationError);
assert.throws(() => serializeRecordValues("workout", { minutes: "Infinity" }), RecordValidationError);
assert.throws(() => serializeRecordValues("card", { title: "Card", statementDay: "32", dueDay: 12 }), RecordValidationError);
assert.throws(() => serializeRecordValues("reminder", { title: "Call", time: "25:00" }), RecordValidationError);
assert.equal(isRecordFieldVisible("reminder", "everyDays", { repeat: "Monthly" }), false);
assert.deepEqual(serializeRecordValues("reminder", { everyDays: "bad" }, { existing: { title: "Call", repeat: "Daily", everyDays: 7, done: false } }), {});
assert.equal(isRecordFieldVisible("account", "bank", { category: "Cash" }), false);
assert.equal(isRecordFieldVisible("settle", "splitDetail", { splitMode: "Equally" }), false);
assert.equal(isRecordFieldVisible("challenge", "length", { kind: "52-week challenge" }), false);
assert.deepEqual(resolveFieldOptions("debit_card", "account", { items: [{ type: "account", title: "Bank" }, { type: "account", title: "Hidden", isDeleted: true }], currentValue: "Old bank" }), ["Old bank", "None", "Bank"]);
assert.ok(resolveFieldOptions("category", "parent", { items: [{ type: "category", title: "Garden" }] }).includes("Garden"));
assert.ok(resolveFieldOptions("birthday", "repeat", { currentValue: "YEARLY" }).includes("YEARLY"));
assert.ok(!("createdByUid" in serializeRecordValues("habit", { title: "Walk", createdByUid: "intruder" })));

for (const [type, spec] of Object.entries(RECORD_SPECS)) {
  const values = getRecordDefaults(type, { now, userName: "Asha" });
  for (const [key, , kind, required] of spec.fields) {
    if (required && !values[key]) values[key] = kind === "number" ? 1 : Array.isArray(kind) ? kind[0] : type === "medicine" && key === "times" ? "08:00" : "Example";
  }
  const record = serializeRecordValues(type, values, { now, userName: "Asha" });
  assert.ok(!("id" in record || "_private" in record || "familyId" in record), `${type}: editor cannot change storage scope`);
  if (spec.autoCreatedAt) assert.equal(record.createdAtMillis, now);
}

// WEB-4: medicine times are validated and saved canonically; unchanged legacy text is never rewritten
assert.equal(serializeRecordValues("medicine", { title: "A", times: "8am; 20:30 /21:15" }).times, "08:00, 20:30, 21:15");
assert.equal(serializeRecordValues("medicine", { title: "A", times: "08:00 20:00" }).times, "08:00, 20:00");
assert.throws(() => serializeRecordValues("medicine", { title: "A", times: "08:00, soon" }), RecordValidationError);
assert.throws(() => serializeRecordValues("medicine", { title: "A", times: "0800" }), RecordValidationError);
assert.equal(serializeRecordValues("medicine", { title: "A2", times: "08:00 20:00" }, { existing: { type: "medicine", title: "A", times: "08:00 20:00" } }).times, "08:00 20:00");

// The phone's private diary: no list, search or form of the browser gets it, and it cannot be saved for a family.
assert.ok(isDiaryRecord({ type: "health", category: " Diary" }) && !isDiaryRecord({ type: "health", category: "Lab report" }) && !isDiaryRecord({ type: "note", category: "Diary" }) && !isDiaryRecord(null));
{
  const app = read("web/app.js"), kotlin = read("app/src/main/java/com/familyhub/app/health/HealthDiary.kt");
  assert.match(kotlin, /const val CATEGORY = "Diary"/);
  const part = app.slice(app.indexOf("const scopedRows = "), app.indexOf("const allExpenses"));
  const diary = { id: "d", type: "health", category: "Diary", title: "Mood: Low" }, report = { id: "r", type: "health", category: "Lab report" };
  const { scopedRows, merged } = new Function("S", "isDiaryRecord", "inSpace", part + "; return { scopedRows, merged };")(
    { shared: { items: [{ ...diary, id: "shared" }] }, mine: { items: [diary, report] } }, isDiaryRecord, () => true);
  assert.deepEqual(scopedRows("items").map((row) => row.id), ["shared", "r"], "a shared entry stays visible, so it can be deleted");
  assert.deepEqual(merged("items").map((row) => row.id), ["shared", "r"]);
  const save = app.slice(app.indexOf("async function saveCatalogRecord"), app.indexOf('$("recForm").addEventListener("submit"'));
  assert.ok(save.indexOf("!privateScope && isDiaryRecord({ ...rec, ...values, type })") > 0 && save.indexOf("isDiaryRecord") < save.indexOf("runTransaction"));
}

console.log(`record-catalog: ${Object.keys(RECORD_SPECS).length} browser schemas, ${nativeFieldCount} native fields, specialist exclusions and serialization contracts passed (${fileURLToPath(root)})`);
