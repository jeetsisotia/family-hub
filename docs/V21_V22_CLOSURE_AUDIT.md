# V2.1 and V2.2 reconciled closure matrix (19 Dec 2026)

Supersedes the keyword first pass. Sources: source at tag `build-366` plus local `med-redesign`, QA's `QA_V21_V22_COMPLETENESS_AUDIT.md` (commits 5c597411, ea11645c), `QA_FINDINGS_REGISTER.md`, and a read of the named screens and engines. Four separate questions per row: **exists** (a screen or engine is there), **functionality** (what it actually does and where it stops), **regression evidence** (unit, CI, emulator), **physical acceptance** (only where behaviour depends on the device: SMS, notifications, OAuth, restore; pure calculations are accepted on unit evidence). A passing unit test or an engine with no screen is never counted as finished.

## Counts (44 rows)

| Class | Count |
|---|---|
| Verified and accepted | 0 |
| Implemented awaiting acceptance | 24 |
| Partially implemented | 15 |
| Missing | 4 |
| Blocked | 0 |
| Explicitly deferred | 0 |
| Continuous engineering responsibility | 1 |

No row is 'Verified and accepted': that needs the owner's device or QA's independent probe and none has closed yet. Counts are of rows in this table, not of features.

## What changed from the first pass
- Annual reports, reimbursements, lending, sinking funds: **exist** (Plans & reviews). First pass wrongly called annual reports unconfirmed.
- Foreign currency is **not missing**: detection, retention and manual rupee review work (FX-1..3). Missing: manual foreign transactions (FX-5) and multi-currency accounts/reporting (FX-6). Exchange-rate handling is a deliberate, undecided partial (FX-4).
- Insurance policies exist; **claims against a policy do not** (the 'claims' tab is reimbursement claims).
- Loan reversal is missing; foreclosure is a calculation, not a workflow.
- Earlier claim that all Money 2.2 was implemented stays corrected.

## Matrix

| ID | Req | Requirement | QA ref | Exists | Functionality and gap | Regression evidence | Physical acceptance | Class | Remaining action | Owner |
|---|---|---|---|---|---|---|---|---|---|---|
| F21-01 | 2.1 | P0 crashes and financial correctness | F21-01 | yes | Crash log, crawl; money engines use paise | EMULATOR crawl shards pass each authorised run; money UNIT suites | no (calc), yes (crash on OnePlus) | Implemented awaiting acceptance | Owner device pass | Primary/QA |
| F21-02 | 2.1 | SMS ingestion and dedupe | F21-02 | yes | Parser, live receiver, historical import, original-SMS note | EMULATOR dedupe PASS earlier; TxnTest, QaParserShapes | yes (real bank SMS, OnePlus) | Partially implemented | Duplicate-import proof (A07/A02) and device acceptance not certified | Primary/QA |
| F21-03 | 2.1 | Exact-record notification deep links | F21-03 NOT AUDITED | yes | Cold-start deep link e2e | EMULATOR e2e | yes | Partially implemented | QA audit of every notification type; device check | QA |
| F21-04 | 2.1 | Account/family isolation, scoped auth, A02 listener/cache audit | F21-04 | yes | SafetyStore isolation; listener audit tool | EMULATOR two-account PASS (safety screen only) | partly | Partially implemented | Extend two-account fixture to money and medicines; startup/listener baseline (R9) | Primary/QA |
| F21-05 | 2.1 | Offline conflict, retry, canonical ids, migration | F21-05 | yes | Medicine event ledger (367, unreleased); other records last-writer-wins with stale-edit guard | EMULATOR S1 concurrent edit, offline recovery; ledger UNIT 83 | no | Partially implemented | Typed events and conflict handling beyond medicines | Primary |
| F21-06 | 2.1 | Backup, export, restore, delete | F21-06 | yes | Backup/restore, account delete in AuthRepository | EMULATOR restore PASS; export format and delete-account NOT AUDITED | yes (restore on device) | Implemented awaiting acceptance | QA audit of export and delete | QA |
| F21-07 | 2.1 | Global undo, drafts, safe recovery | F21-07 | partly | Undo only for finance deletes; drafts only in chat; no module-form draft | none beyond unit | no | Partially implemented | Global undo and form drafts | Primary |
| F21-08 | 2.1 | Application health diagnostics, feature flags | F21-08 | partly | Crash log and notification diagnostics exist; no feature-flag mechanism found | CrashLog use only | no | Partially implemented | Feature flags missing; diagnostics screen scope to confirm | Primary |
| F21-09 | 2.1 | Shared design primitives, activity lifecycle, typed events | F21-09 | partly | Theme tokens and glass components; no typed event/lifecycle layer found (LIVE-01 depends on it) | none | no | Partially implemented | 2.5.0 audit and typed activity lifecycle | Primary |
| F21-10 | 2.1 | Security, signing, release infrastructure, CI efficiency |  | yes | prod_gate, manifest gate, upgrade check, section timings (367) | CI on every release | no | Continuous engineering responsibility | Shard rebalancing from measured timings | Primary+QA |
| F21-11 | 2.1 | Notification reliability, sound, reboot | F21-10 BLOCKED | yes | Diagnostics incl. battery-saving line (367) | reminder-test, notify-test; EMULATOR | yes | Partially implemented | Physical OnePlus/manufacturer acceptance (blocked: no device) | Owner |
| M22-01 | 2.2 | One ledger, exact totals, drill-down | M22-01 | yes | Ledger in paise, FinanceHome and TransactionUi | QaMoney22Test, Forecast, Split property tests | no (calc) | Implemented awaiting acceptance | Verify drill-down reaches every total | QA |
| M22-02 | 2.2 | Split and bulk edit | M22-02 | yes | Split engine and UI; bulk edit screen to locate | Split property 14/14 + 4 new (367) | no | Implemented awaiting acceptance | Bulk edit audit: undo and partial failure | QA |
| M22-03 | 2.2 | Merchant/category intelligence, tags, notes, receipt, SMS provenance | M22-03 NOT AUDITED | yes | MerchantRules, Recategorize, review screens, OriginalSmsNote | MerchantRule tests | no | Implemented awaiting acceptance | QA review of provenance preservation | QA |
| M22-04a | 2.2 | SMS import historical/live/reboot | M22-04 | yes | SmsAuto/SmsInbox, settings screen | EMULATOR dedupe PASS earlier | yes | Partially implemented | See F21-02 | Primary/QA |
| M22-04b | 2.2 | Gmail import | M22-04 | yes | GmailReader and FoundItems | Parser tests; OAuth not exercised | yes (OAuth) | Partially implemented | Provider acceptance | Owner |
| M22-04c | 2.2 | CSV and Excel/PDF statement import | M22-04 NOT AUDITED | yes | StatementParser/Import, import screen | StmtTest, FuzzTest | no | Implemented awaiting acceptance | QA edge cases: merged cells, locale numbers, BOM | QA |
| M22-05 | 2.2 | Duplicate review, ambiguous matches | M22-05 | yes | Duplicates + screen | Existing tests; no independent probe | no | Implemented awaiting acceptance | QA probe: symmetry, never auto-delete | QA |
| M22-06a | 2.2 | Bank, cash, wallet, debit/credit accounts | M22-06 NOT AUDITED | yes | Account and card modules and screens | money-audit, LedgerTest | no | Implemented awaiting acceptance | QA audit | QA |
| M22-06b | 2.2 | Credit card billing cycles, utilisation | M22-06 | yes | cardCycleActivity, statement breakdown (fees, interest, GST), Utilization in Ledger.kt, FinanceScreens card view | LedgerTest covers cycle rows | no | Implemented awaiting acceptance | QA audit | QA |
| M22-06c | 2.2 | Card rewards | M22-06 | partly | Reward points is a manual number field; no reward earning rules | none | no | Partially implemented | Decide scope: manual points only or computed rewards | Owner decision |
| M22-07a | 2.2 | Loans, EMI, EMI link, part payment | M22-07 | yes | EmiLink (exact/partial match), schedule status Paid/Part paid/Overdue | EMI 21/21 | no | Implemented awaiting acceptance |  | QA |
| M22-07b | 2.2 | Prepayment and foreclosure | M22-07 | partly | LoanPrepay.effect: reduce months or EMI; a prepayment at or above the outstanding closes the loan (closes=true). Foreclosure charges are not known and are stated as excluded | prepay property tests | no | Partially implemented | No foreclosure workflow that marks a loan closed or records charges | Primary |
| M22-07c | 2.2 | Loan payment reversal | M22-07 | no | No reversal flow found for EMI or card payments | none | no | Missing | Design reversal (undo a payment link, restore schedule) | Primary |
| M22-08 | 2.2 | Refunds gross/net/cross-month | M22-08 | yes | refundAmount on spend, reimbursed spends | QaMoney22Test | no | Implemented awaiting acceptance | QA independent probe | QA |
| M22-09 | 2.2 | Subscription recognition, recurring, linked payments | M22-09 NOT AUDITED | yes | RecurringFinder, DueActions/DueSummary | recurrence-test | no | Implemented awaiting acceptance | QA audit | QA |
| M22-10a | 2.2 | Insurance policies, premium and expiry reminders | M22-10 | yes | Policies module: insurer, type, premium, cycle, due, expiry; found in SMS/Gmail | reminder-test | no | Implemented awaiting acceptance |  | QA |
| M22-10b | 2.2 | Insurance claims against a policy | M22-10 | no | No claim record linked to a policy. 'Claims' in Plans & reviews are expense reimbursement claims (number, status), not policy claims | QaMoney22Test claim math is reimbursement | no | Missing | Decide scope; add claim records linked to a policy | Primary + owner decision |
| M22-11 | 2.2 | Investments: SIP, FD, PPF, NPS, XIRR | M22-11 | yes | Investments kinds incl. FD, RD, PPF, NPS, EPF; XIRR; UI | XIRR tests | no | Implemented awaiting acceptance | QA depth check on FD/PPF/NPS | QA |
| M22-12a | 2.2 | Net worth history | M22-12 | yes | NetWorthHistory, Financial health screen | tests | no | Implemented awaiting acceptance |  | QA |
| M22-12b | 2.2 | Salary, reimbursements, lending | M22-12, AUD-2/3 CLOSED | yes | Plans & reviews tabs: Year review, Salary, Reimbursements, Lending, Sinking funds (MoneyPlansUi, route money_plans, Money hub) | QA MoneyPlans property checks 23/23 (ea11645c) | no | Implemented awaiting acceptance | Nothing for existence; UI walk on device optional | QA |
| M22-13 | 2.2 | Budgets, sinking and emergency funds, debt, cash-flow forecast | M22-13 | yes | BudgetPace, MoneyPlans sinking funds, Forecast (FC-1 fixed in 367) | BudgetPace, Forecast tests | no | Implemented awaiting acceptance | Emergency fund and debt payoff screens to confirm | QA |
| M22-14a | 2.2 | Annual review / yearly reports (financial or calendar year) | M22-14, AUD-2 | yes | Year review tab (FY from 1 April) | MoneyPlans FY boundary checks | no | Implemented awaiting acceptance | Export of the review not found | Primary |
| M22-14b | 2.2 | Tax records | M22-14 | partly | Tax-related category totals in Year review; no dedicated tax record keeping | none | no | Partially implemented | Decide scope | Owner decision |
| FX-1 | 2.2 | Foreign transaction detection | M22-14 | yes | TxnParser detects 20+ currency codes and symbols in SMS and statements; reference codes are excluded | QaForeignFxTest, QaForeignSmsTest, TxnTest, QaParserShapes | no | Implemented awaiting acceptance |  | QA |
| FX-2 | 2.2 | Original currency and amount retained |  | yes | foreignCurrency and foreignAmount saved on the record and shown in the transaction views | same tests | no | Implemented awaiting acceptance |  | QA |
| FX-3 | 2.2 | INR settlement and manual review |  | yes | When the rupee amount is not in the message the amount is 0, the record is flagged sourceReviewRequired/rupeeAmountMissing and asks the person to enter it; never guessed | same tests | no | Implemented awaiting acceptance | Confirm the flag clears after the amount is entered | Primary |
| FX-4 | 2.2 | Exchange-rate handling |  | partly | Deliberately no conversion of transactions by guess. A converter tool exists in Tools; its screen says there is no live feed; a 'fx' connector is listed (ECB via Frankfurter) but not used for transactions | none | no | Partially implemented | Decide: rate field per transaction vs optional ECB rate with the date shown | Owner decision |
| FX-5 | 2.2 | Manual foreign-currency transaction |  | no | Expense and income forms have no currency or foreign amount fields; only imports carry them | none | no | Missing | Add optional currency + foreign amount + rupee amount fields | Primary |
| FX-6 | 2.2 | Multi-currency accounts and reporting |  | no | Accounts and reports are rupee only | none | no | Missing | Confirm whether the approved roadmap needs this beyond FX-5; report per currency | Owner decision |
| M22-15a | 2.2 | Family split and settle, family goals | M22-15 | yes | Settle flow, shared goals (366) | split-settlement tests, goal tests | no | Implemented awaiting acceptance |  | QA |
| M22-15b | 2.2 | Financial calendar | M22-15 | yes | Dues and alerts (DueSummary, moneyAlerts) | few | no | Partially implemented | A single calendar view of money dates to confirm | Primary |
| M22-15c | 2.2 | Unusual spending | M22-15 | yes | Accuracy and Insights screens | accuracy-test | no | Implemented awaiting acceptance |  | QA |
| M22-16 | 2.2 | Money data backup/restore | M22-16 | yes | Backup export/restore | EMULATOR same- and other-family restore PASS | yes | Implemented awaiting acceptance |  | QA |

## Owner decisions needed (not blocking Build 367)
1. Card rewards: manual points only, or computed rewards? (M22-06c)
2. Insurance claims against a policy: build now? (M22-10b)
3. Tax records scope (M22-14b).
4. Foreign currency: per-transaction rate vs optional ECB rate; multi-currency reporting scope (FX-4, FX-6).

## Priority after Build 367 (before substantial v2.4)
Money correctness first: FX-5 manual foreign entry, loan reversal and foreclosure workflow (M22-07b/c), then F21-07/08/09 (undo, drafts, flags, typed events). Health closure runs alongside.
