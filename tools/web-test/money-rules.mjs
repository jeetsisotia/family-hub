// Checks the web app uses the same spending and income rules as money/Ledger.kt. Run: node tools/web-test/money-rules.mjs
// (helpers copied from web/app.js; keep in step).
const num = (v) => typeof v === "number" ? v : (v && typeof v.toMillis === "function" ? v.toMillis() : Number(v) || 0);
// Same rules as the phone's money engine (money/Ledger.kt): spending is EXPENSE, plus BILL and EMI once paid;
// transfers, card payments, adjustments and savings never count; a refund lowers spending and is not income.
const T = (r) => String(r.type || "EXPENSE").toUpperCase();
const isSpend = (r) => !r.isDeleted && r.notExpense !== true && (T(r) === "EXPENSE" || ((T(r) === "BILL" || T(r) === "EMI") && r.isPaid !== false));
const isIncome = (r) => !r.isDeleted && r.notExpense !== true && r.isRefund !== true && T(r) === "INCOME";
const isRefund = (r) => !r.isDeleted && r.isRefund === true && T(r) === "INCOME" && !r.refundOf;
const spendAmt = (r) => Math.max(0, num(r.amountInr) - num(r.refundAmount));
const spentOf = (rows) => Math.max(0, rows.filter(isSpend).reduce((s, r) => s + spendAmt(r), 0) - rows.filter(isRefund).reduce((s, r) => s + num(r.amountInr), 0));
const incomeOf = (rows) => rows.filter(isIncome).reduce((s, r) => s + num(r.amountInr), 0);
const isMove = (r) => ["TRANSFER", "CARD_PAYMENT", "ADJUSTMENT", "SAVING"].includes(T(r));


const rows=[{type:"EXPENSE",amountInr:1000},{type:"BILL",amountInr:500},{type:"BILL",amountInr:300,isPaid:false},{type:"EMI",amountInr:200},
{type:"TRANSFER",amountInr:9999},{type:"CARD_PAYMENT",amountInr:5000},{type:"SAVING",amountInr:700},{type:"ADJUSTMENT",amountInr:50},
{type:"INCOME",amountInr:20000},{type:"INCOME",amountInr:100,isRefund:true},{type:"INCOME",amountInr:40,isRefund:true,refundOf:"x"},
{type:"EXPENSE",amountInr:400,refundAmount:150},{type:"EXPENSE",amountInr:10,isDeleted:true},{amountInr:5},{type:"expense",amountInr:1,notExpense:true}];
const s=spentOf(rows), i=incomeOf(rows);
// 1000+500+200+250+5 = 1955 minus refund 100 = 1855
if(s!==1855) {console.log("FAIL spent",s);process.exit(1)}
if(i!==20000) {console.log("FAIL income",i);process.exit(1)}
console.log("web money rules OK", s, i);
