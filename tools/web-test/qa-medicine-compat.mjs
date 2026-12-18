// QA-owned. Web medicine take/undo on candidate med-redesign: random sequences against an oracle, plus cross-platform shapes.
// Report-only for the confirmed finding WEB-2b unless QA_STRICT_WEB=1. Synthetic data only. Run: node qa-medicine-compat.mjs
import assert from "node:assert/strict";
import { healthPlan, withHealthDocuments } from "../../web/health-tools.mjs";
process.env.TZ = "Asia/Kolkata";
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0).getTime();
const now = at(2026, 12, 18, 22);
let seed = 4242; const rnd = (b) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % b; };
const base = (items) => ({ user: { uid: "u", name: "A" }, familyId: "f", space: "all", items, activity: [], now });
const apply = (state, plan) => { let out = structuredClone(state);
  for (const m of plan.mutations) { const ex = out.items.find((r) => r.id === m.id); const data = { ...ex };
    for (const [k, v] of Object.entries(m.data)) { const i = k.indexOf("."); if (i > 0) data[k.slice(0, i)] = { ...data[k.slice(0, i)], [k.slice(i + 1)]: v }; else data[k] = v; }
    out = withHealthDocuments(out, [{ ...m, data }]); } return out; };
let n = 0, fails = 0; const check = (name, ok, d = "") => { n++; if (!ok) { fails++; if (fails < 30) console.log("FAIL", name, d); } };

const QTY = ["0.5", "1", "1.5"], TIMES = ["08:00", "14:00", "20:00"];
for (let iter = 0; iter < 200; iter++) {
  const start = (rnd(20) + 1) * 0.5; let st = base([{ id: "m", _private: true, type: "medicine", title: "QA", times: TIMES.join(", "), doseQty: QTY.join(", "), startMillis: at(2026, 12, 10), stock: start, keep: "x" }]);
  let stock = start; const took = new Map();
  for (let step = 0; step < 30; step++) {
    const day = 15 + rnd(4), t = rnd(3), take = rnd(2) === 0, slot = `202612${day}_${TIMES[t].replace(":", "")}`;
    const plan = healthPlan({ kind: "medicine-taken", record: { id: "m", private: true }, day: `202612${day}`, time: TIMES[t], taken: take }, st);
    if (take && !took.has(slot)) { const q = Number(QTY[t]), used = Math.min(q, stock); stock -= used; took.set(slot, used); }
    else if (!take && took.has(slot)) { stock += took.get(slot); took.delete(slot); }
    else check("no-op agrees", plan.mutations.length === 0);
    st = apply(st, plan);
    const got = st.items[0].stock;
    check("web stock equals oracle", Math.abs(got - stock) < 1e-6, `got=${got} want=${stock}`);
    check("web stock never negative", got >= 0);
    check("unknown Android fields kept", st.items[0].keep === "x" && st.items[0].title === "QA");
  }
}
// WEB-2b: a short take written by Android (stock 0.5 of 1 needed, markers only) undone on the web
const android = { id: "m", _private: true, type: "medicine", title: "QA", times: "08:00", unit: "tablet", startMillis: at(2026, 12, 10), stock: 0,
  taken: { "20261218_0800": true }, stockUsed: { "20261218_0800": true }, stockShort: { "20261218_0800": true }, markedBy: { "20261218_0800": "t1" }, ledgerBase: 0.5 };
const undone = apply(base([android]), healthPlan({ kind: "medicine-taken", record: { id: "m", private: true }, day: "20261218", time: "08:00", taken: false }, base([android])));
const strict = process.env.QA_STRICT_WEB === "1";
const ok = Math.abs(undone.items[0].stock - 0.5) < 1e-9;
console.log((ok ? "PASS" : "FINDING") + " WEB-2b web undo of an Android short take restores only what was deducted (0.5)" + (ok ? "" : ` [web shows ${undone.items[0].stock}]`));
console.log(fails === 0 ? `ALL PASSED (${n} checks)` : `FAILED ${fails} of ${n}`);
if (fails || (!ok && strict)) process.exit(1);
