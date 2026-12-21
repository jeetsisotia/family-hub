// QA-owned. Prints the web's spend decision and net amount for the same corpus (web/finance-tools.mjs purchaseNetAmount; web/app.js isSpend rule).
// Run from a checkout of the candidate:  node web-spend.mjs corpus.txt <path-to-candidate>/web/finance-tools.mjs
import { readFileSync } from "node:fs"; import { pathToFileURL } from "node:url"; import { resolve } from "node:path";
const [, , corpus, mod] = process.argv;
const ft = await import(pathToFileURL(resolve(mod)).href);
const net = ft.purchaseNetAmount || ft.spendAmount;
if (!net) { console.error("no net amount function exported"); process.exit(2); }
for (const line of readFileSync(corpus, "utf8").split("\n").filter(l => l.trim() && !l.startsWith("#"))) {
  const f = line.split("|"); const r = { id: f[0], type: f[1], amountInr: Number(f[2]), dateMillis: 1, isDeleted: false, isPaid: f[6] !== "false" };
  if (f[3]) r.principalPaise = Number(f[3]); if (f[4]) r.refundAmount = Number(f[4]); if (f[5] === "true") r.notExpense = true; if (f[7]) r.excessPaise = Number(f[7]); if (f[8] === "reversed") r.reversed = true;
  const spend = ft.isPosted(r) && r.notExpense !== true && ["EXPENSE", "BILL", "EMI"].includes(r.type.toUpperCase());
  console.log(`${f[0]}\t${spend}\t${Math.round(net(r) * 100)}`);
}
