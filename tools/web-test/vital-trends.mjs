import test from "node:test";
import assert from "node:assert/strict";
import { vitalValue, vitalSeries } from "../../web/vital-trends.mjs";

test("native text readings parse paired pressure and explicit units without fabricating values", () => {
  assert.deepEqual(vitalValue({ kind: "Blood pressure", value: "120/80 mmHg" }), { values: [120, 80], unit: "mmHg", labels: ["Systolic", "Diastolic"] });
  assert.equal(vitalValue({ kind: "Temperature", value: "98.6 F" }).unit, "°F");
  assert.equal(vitalValue({ kind: "Temperature", value: "37 °C" }).unit, "°C");
  assert.equal(vitalValue({ kind: "Sugar fasting", value: "5.6 mmol/L" }).unit, "mmol/L");
  for (const value of ["", "not measured", "120/unknown", "1e999", "<script>1</script>"]) assert.equal(vitalValue({ kind: "Blood pressure", value }), null);
  assert.equal(vitalValue({ kind: "Weight (kg)", value: "160 lb" }), null);
});
test("vital trends never combine different people, units, scopes or deleted measurements", () => {
  const base = { id: "same", type: "vital", kind: "Temperature", memberName: "Alice", dateMillis: 1800000000000 };
  const items = [{ ...base, value: "37 C", _private: true }, { ...base, value: "98 F", _private: true }, { ...base, value: "37 C", _private: false },
    { ...base, memberName: "Bob", value: "36 C", _private: false }, { ...base, value: "38 C", _private: true, isDeleted: true }];
  assert.equal(vitalSeries({ items, space: "all" }).length, 4);
  assert.equal(vitalSeries({ items, space: "personal" }).length, 2);
  assert.equal(vitalSeries({ items, space: "family" }).length, 2);
});
test("zero remains a recorded numeric value while missing dates remain unplotted", () => {
  const groups = vitalSeries({ items: [{ type: "vital", kind: "Sleep (hours)", value: "0", dateMillis: null, _private: true }], space: "personal" });
  assert.deepEqual(groups[0].rows[0].values, [0]); assert.equal(groups[0].rows[0].at, null);
});
test("malformed historical dates remain readable without breaking the Health screen", () => {
  for (const dateMillis of ["not-a-date", "2026-02-30", NaN, Infinity]) {
    const groups = vitalSeries({ items: [{ type: "vital", kind: "Heart rate", value: "72", dateMillis, _private: true }] });
    assert.equal(groups[0].rows[0].at, null); assert.deepEqual(groups[0].rows[0].values, [72]);
  }
});
