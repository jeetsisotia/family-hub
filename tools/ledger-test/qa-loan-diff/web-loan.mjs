// QA-owned: web loanStatus for the same corpus. Run: node web-loan.mjs corpus.txt <candidate>/web/finance-tools.mjs
import { readFileSync } from "node:fs"; import { pathToFileURL } from "node:url"; import { resolve } from "node:path";
const ft = await import(pathToFileURL(resolve(process.argv[3])).href);
const ms = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12, 0).getTime(); };
const now = ms("2027-06-01");
for (const line of readFileSync(process.argv[2], "utf8").split("\n").filter(l => l.trim() && !l.startsWith("#"))) {
  const f = line.split("|");
  const loan = { id: "L1", type: "loan", title: "QA", principal: Number(f[1]), interestRate: Number(f[2]), tenureMonths: Number(f[3]), startMillis: ms(f[4]), isDeleted: false };
  const base = ft.loanStatus(loan, [], now); const recs = [];
  for (let i = 1; i <= Number(f[5]); i++) recs.push({ id: "p" + i, type: "EMI", loanId: "L1", installmentNo: i, amountInr: base.emi, isPaid: true, isDeleted: false, dateMillis: base.schedule[i - 1].dueMillis });
  if (f[6] !== "NONE") {
    const st0 = ft.loanStatus(loan, recs, now); const on = ms(f[4]) + Number(f[8]) * 86400000;
    const amt = Math.max(1, Math.round(st0.outstandingPrincipal * Number(f[7]) * 100) / 100);
    const e = { id: "ev", type: "EMI", loanId: "L1", loanEvent: f[6], prepayMode: f[9], amountInr: amt, isPaid: true, isDeleted: false, dateMillis: on, principalPaise: Math.round(amt * 100) };
    if (f[10] === "reversed") e.reversed = true; recs.push(e);
  }
  const s = ft.loanStatus(loan, recs, now);
  console.log([f[0], Math.round(s.outstandingPrincipal * 100), s.paidCount, s.schedule.filter(r => r.status === "OVERDUE").length, s.schedule.length].join("\t"));
}
