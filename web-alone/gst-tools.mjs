/**
 * Zero-network GST arithmetic. User supplies rate and transaction type;
 * this is an estimate, not an automatic legal tax classification.
 * All intermediate calculations use integer paise and BigInt.
 */
const MAX_PAISE = 100_000_000_000n; // INR 1 billion safety cap per estimate.

export function amountToPaise(value) {
  const input = String(value ?? "").trim().replaceAll(",", "");
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(input)) throw new Error("Enter an amount in rupees with up to two decimals.");
  const [whole, fraction = ""] = input.split(".");
  const paise = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (paise > MAX_PAISE) throw new Error("The amount is above the supported range.");
  return paise;
}

export function percentBasisPoints(value) {
  const input = String(value ?? "").trim();
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(input)) throw new Error("Enter a percentage from 0 to 100 with up to two decimals.");
  const [whole, fraction = ""] = input.split(".");
  const basisPoints = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (basisPoints > 10_000n) throw new Error("The GST percentage must be between 0 and 100.");
  return basisPoints;
}

function roundDivide(numerator, denominator) {
  return (numerator + denominator / 2n) / denominator; // nonnegative values only
}

export function estimateGst({ amount, rate, inclusive = false, interstate = false }) {
  const supplied = amountToPaise(amount);
  const basisPoints = percentBasisPoints(rate);
  const base = inclusive ? roundDivide(supplied * 10_000n, 10_000n + basisPoints) : supplied;
  const total = inclusive ? supplied : base + roundDivide(base * basisPoints, 10_000n);
  const tax = total - base;
  const central = interstate ? 0n : tax / 2n;
  const state = interstate ? 0n : tax - central;
  const integrated = interstate ? tax : 0n;
  return {
    basePaise: Number(base),
    taxPaise: Number(tax),
    totalPaise: Number(total),
    cgstPaise: Number(central),
    sgstPaise: Number(state),
    igstPaise: Number(integrated)
  };
}

export function formatPaise(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid calculated amount.");
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value / 100);
}
