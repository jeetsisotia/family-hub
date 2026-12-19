import { readFileSync, writeFileSync } from "node:fs";
import { healthPlan } from "../../../web/health-tools.mjs";
process.env.TZ = "UTC";
const [,, inp, out, kind] = process.argv;
const doc = { id: "m", _private: true, ...JSON.parse(readFileSync(inp, "utf8")) };
const now = new Date(2026, 11, 18, 22, 0).getTime();
const st = { user: { uid: "u", name: "A" }, familyId: "f", space: "all", items: [doc], activity: [], now };
const plan = healthPlan({ kind: "medicine-taken", record: { id: "m", private: true }, day: process.env.D || "20261218", time: process.env.T || "08:00", taken: kind === "take" }, st);
const d = plan.mutations[0].data; const o = structuredClone(doc);
for (const [k, v] of Object.entries(d)) { const i = k.indexOf("."); if (i > 0) o[k.slice(0, i)] = { ...(o[k.slice(0, i)] || {}), [k.slice(i + 1)]: v }; else o[k] = v; }
delete o.id; delete o._private; writeFileSync(out, JSON.stringify(o)); console.log("WEB_STOCK=" + o.stock);
