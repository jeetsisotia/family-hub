/**
 * Offline-only loan comparison and prepayment planning.
 * This module does not read user records, invoke an AI provider or access Firebase.
 * Amounts are input in INR and computed as integer paise.
 */
function amountPaise(value, name, allowZero = false) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (!allowZero && value === 0) ||
      !Number.isSafeInteger(Math.round(value * 100)) ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
    throw new RangeError(`${name} must be a valid ${allowZero ? "non-negative" : "positive"} INR amount with at most two decimals.`);
  }
  return Math.round(value * 100);
}
function ratePercent(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError("Annual interest rate must be between 0 and 100 percent.");
  }
  return value;
}
function monthsCount(value) {
  if (!Number.isInteger(value) || value < 1 || value > 600) {
    throw new RangeError("Tenure must be between 1 and 600 months.");
  }
  return value;
}
const inr = (paise) => paise / 100;
function installment(principal, monthlyRate, tenure) {
  if (!monthlyRate) return Math.ceil(principal / tenure);
  // Avoid overflow in (1+r)^n and loss of precision near r=0.
  const discount = Math.exp(-tenure * Math.log1p(monthlyRate));
  return Math.ceil(principal * monthlyRate / (1 - discount));
}

/**
 * Simulate a monthly-reducing-balance loan with optional fixed monthly extra
 * principal payments. Interest rounds to nearest paise each month; final
 * payment is reduced to the remaining balance plus that month's interest.
 * @param {{principalInr:number, annualRatePercent:number, tenureMonths:number, extraMonthlyInr?:number}} input
 */
export function loanPlan(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Loan inputs are required.");
  const principal = amountPaise(input.principalInr, "Principal");
  const annualRate = ratePercent(input.annualRatePercent);
  const tenure = monthsCount(input.tenureMonths);
  const extra = amountPaise(input.extraMonthlyInr ?? 0, "Extra monthly payment", true);
  const monthlyRate = annualRate / 1200;
  const regular = installment(principal, monthlyRate, tenure);
  if (!Number.isSafeInteger(regular) || regular <= 0) throw new RangeError("Payment is outside the supported range.");
  let balance = principal, interestPaid = 0, totalPaid = 0;
  const schedule = [];
  for (let month = 1; month <= tenure && balance > 0; month++) {
    const interest = Math.round(balance * monthlyRate);
    const due = balance + interest;
    if (!Number.isSafeInteger(due)) throw new RangeError("Loan balance is outside the supported range.");
    const payment = Math.min(due, regular + extra);
    if (!Number.isSafeInteger(payment) || payment <= interest) throw new RangeError("Payment does not cover interest.");
    const principalPaid = payment - interest;
    balance -= principalPaid;
    interestPaid += interest;
    totalPaid += payment;
    if (![balance, interestPaid, totalPaid].every(Number.isSafeInteger)) {
      throw new RangeError("Loan totals are outside the supported range.");
    }
    schedule.push({month, paymentInr:inr(payment), principalInr:inr(principalPaid),
      interestInr:inr(interest), balanceInr:inr(balance)});
  }
  if (balance !== 0) throw new RangeError("Loan did not amortize within the selected tenure.");
  return {
    principalInr: inr(principal),
    annualRatePercent: annualRate,
    tenureMonths: tenure,
    regularEmiInr: inr(regular),
    extraMonthlyInr: inr(extra),
    monthsToPayoff: schedule.length,
    totalInterestInr: inr(interestPaid),
    totalRepaymentInr: inr(totalPaid),
    schedule,
    assumptions: "Fixed nominal annual rate; monthly reducing balance; interest rounded to paise monthly; extra payment applied to principal after interest. Excludes fees, taxes, insurance, rate resets and lender-specific rules."
  };
}
/** Compares identical loan terms with and without voluntary monthly prepayments. */
export function comparePrepayment(input) {
  const standard = loanPlan({...input, extraMonthlyInr: 0});
  const accelerated = loanPlan(input);
  return {standard, accelerated,
    interestSavedInr: Math.round((standard.totalInterestInr - accelerated.totalInterestInr) * 100) / 100,
    monthsSaved: standard.monthsToPayoff - accelerated.monthsToPayoff};
}
