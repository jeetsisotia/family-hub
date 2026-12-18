import { readFileSync } from "node:fs";
import { medicineTimes, canonicalMedicineTimes, medicineNeedsReview } from "../../../web/health-tools.mjs";
for (const l of readFileSync(process.argv[2], "utf8").split("\n").slice(0, -1)) {
  const c = canonicalMedicineTimes(l);
  console.log([l, medicineTimes(l).join(","), c.times.join(",") + (c.bad.length ? " BAD=" + c.bad.join("|") : ""), medicineNeedsReview({ times: l }) ? "REVIEW" : ""].join("\t")); }
