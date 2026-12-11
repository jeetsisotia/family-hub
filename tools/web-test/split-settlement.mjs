import assert from "node:assert/strict";
import test from "node:test";
import { splitBalance, splitMemberFields, splitPartyName, splitPaymentIdentity } from "../../web/split-settlement.mjs";

const members = [{ uid: "a", name: "Asha" }, { uid: "b", name: "Asha" }];
const invoice = { id: "invoice", amountInr: 100.01, paidBy: "Asha (member 1)", updatedAt: 100 };
const stored = { paidByUid: "a", splitSharesPaise: { a: 5001, b: 5000 },
  splitPartyNames: { a: "Asha (member 1)", b: "Asha (member 2)" } };
const payment = { from: "member:b", to: "member:a", amount: 50 };

test("same-name members keep their own allocations and ambiguous legacy payer names stop settlements", () => {
  assert.deepEqual(splitMemberFields(invoice, members), stored);
  assert.equal(splitBalance([{ ...invoice, paidBy: "Asha" }], members).skipped, 1);
  assert.equal(splitBalance([invoice], members).skipped, 1);
  assert.deepEqual(splitBalance([{ ...invoice, paidBy: "Asha" }, { ...invoice, ...stored }], members).payments, []);
});

test("member revocation keeps old allocations and recording payment leaves shared spending unchanged", () => {
  const active = [{ uid: "a", name: "Renamed" }], row = { ...invoice, ...stored };
  assert.equal(splitPartyName("member:b", active, [row]), "Asha (member 2)");
  assert.deepEqual(splitBalance([row], active).payments, [payment]);
  const recorded = { id: "payment", paidByUid: "b", amountInr: 50, splitSharesPaise: { a: 5000 }, isPayment: true };
  assert.deepEqual(splitBalance([row, recorded], active), { net: [], spent: 100.01, skipped: 0, payments: [] });
});

test("mobile and Web derive the same payment ID for the same checked snapshot", async () => {
  assert.equal(await splitPaymentIdentity(payment, [invoice]),
    "split_pay_a7e6bf49d4d6ebc0fa89984875ebb9d8ad34811b2ef880263a61a09647281f6a");
});
