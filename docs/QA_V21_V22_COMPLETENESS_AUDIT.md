# QA-owned independent completeness audit: v2.1 Foundation and v2.2 Money Intelligence

Owner: independent QA. Requirement source: `docs/SARAH_AI_VERSION_ROADMAP.md` rows 2.1 and 2.2 (+ #172 roadmap). Evidence labels: SOURCE (read/grep of the code), UNIT, CI, EMULATOR, DEVICE. **This is a living report. Rows marked NOT AUDITED have not been looked at; nothing here certifies a feature.** Primary's closure matrix is not yet available, so no comparison has been made.

Columns: ID | requirement | evidence so far | severity of any gap | expected behaviour | owner | recommended milestone.

## Method and first-pass result (19 Dec, SOURCE only)
1. **Engine-to-screen integration (done, whole `money/` package):** every engine object in `app/.../money/*.kt` has at least one caller outside its own file. My first grep missed aliased imports (`BudgetPace as B`, `val NW = ...NetWorthHistory`); after checking by name, **no orphan engine found.** Screens for Insights, Financial health, Budget planner, Goals and Money plans are registered routes (`ExtraRoutes.kt` "insights", "fin_health", "budget_planner"; `Phase2Screens.kt` "goals"). `MoneyPlansScreen` was checked and is reachable (see AUD-1).
2. **Keyword presence scan for 2.2 items (very weak evidence, only says "a file mentions it")**: FX/currency 20 files, tax 19, reimbursement 2, sinking funds 2, emergency fund 3, financial calendar 2, anomaly/unusual 7, insurance claim 16, PPF/NPS/FD 4, XLSX 3, CSV 10, salary 15, refund 34, tags 26, receipt/proof 21, foreclosure 2, billing cycle/cashback 11. "Annual review" exists as "Year review" in Plans & reviews (see AUD-2); the keyword scan missed it because of the different wording, which shows how weak this scan is.

## 2.2 Money Intelligence checklist (each row to be closed with SOURCE + UNIT + EMULATOR evidence)
| ID | Requirement (abridged) | Status | Next audit step |
|---|---|---|---|
| M22-01 | One ledger: income/expense/transfer; exact totals and drill-down | PARTIAL: Ledger engine, paise sums, strict property tests pass (QaMoney22Test, Forecast, Split) | verify drill-down reaches every total on every screen |
| M22-02 | Split and bulk edit | UNIT: Split property tests pass (14/14); bulk edit NOT AUDITED | find bulk-edit screen, test undo and partial failure |
| M22-03 | Categories, merchant normalisation, tags/notes/receipt, SMS provenance | NOT AUDITED beyond keyword scan | review MerchantRules/Recategorize against provenance field preservation |
| M22-04 | SMS historical/live/reboot import, Gmail/CSV/XLSX | EMULATOR: SMS dedupe passed in earlier runs; XLSX/CSV import NOT AUDITED | audit StatementParser/StatementImport edge cases (merged cells, locale numbers, BOM) |
| M22-05 | Review duplicates and ambiguous matches | UNIT: existing Duplicates tests; independent property probe not written | write probe (symmetry, transitivity, never auto-delete) |
| M22-06 | Accounts: bank/cash/wallet/debit/credit, billing cycles, utilisation, rewards | NOT AUDITED | |
| M22-07 | Loans/EMI, partial/reversal, prepay, foreclose | UNIT: EMI/prepay property tests pass (21/21); reversal and foreclosure NOT AUDITED | |
| M22-08 | Refunds gross/net/cross-month | NOT AUDITED independently (existing QaMoney22Test) | |
| M22-09 | Subscription recognition, linked payments | NOT AUDITED | |
| M22-10 | Insurance policies/claims/renewal | NOT AUDITED | |
| M22-11 | Manual investments/SIP/FD/PPF/NPS, XIRR | UNIT: XIRR passes; FD/PPF/NPS: 4 files mention them, depth unknown | |
| M22-12 | Net worth, salary, reimbursements/lending | UNIT: reimbursement outstanding/clamp/rejected, lending balances, sinking funds pass (QaMoneyPlansPropertyTest); salary detection and net worth NOT independently probed | probe salary (advance/repaid words) and net-worth history |
| M22-13 | Budgets, sinking funds, emergency funds, debt, cash-flow | UNIT: BudgetPace covered by existing tests; sinking/emergency: 2-3 files | |
| M22-14 | FX, tax records, reports/annual review | UNIT: FY/CY boundaries (1 Apr, ms precision, tiling, labels) and year summary pass (QaMoneyPlansPropertyTest 23/23); FX/tax-record depth NOT AUDITED | audit FX and tax-record screens |
| M22-15 | Family split/settle, financial calendar, unusual spending | UNIT: split/settle verified; calendar/anomaly: few files | |
| M22-16 | Import/export of money data (backup/restore) | EMULATOR: same-family and other-family restore passed earlier | |

## 2.1 Foundation checklist
| ID | Requirement (abridged) | Status |
|---|---|---|
| F21-01 | P0 crashes, financial correctness | EMULATOR crawl shards pass on every authorised run (debuggable build); financial UNIT suites pass |
| F21-02 | SMS ingestion/dedupe | EMULATOR PASS (earlier window) |
| F21-03 | Exact-record notification deep links | NOT AUDITED in this report (earlier cold-start deep link e2e exists) |
| F21-04 | A02 listener/cache audit, scoped auth/revocation | partly SOURCE (SafetyStore isolation, EMULATOR two-account PASS for safety screen only) |
| F21-05 | Offline conflict/retry, canonical IDs, schema migration, typed events | EMULATOR: S1 concurrent edit PASS, offline recovery e2e; typed events NOT AUDITED |
| F21-06 | Backup/export/restore/delete | EMULATOR restore PASS; export format and delete-account NOT AUDITED |
| F21-07 | Global undo/drafts, safe recovery | NOT AUDITED |
| F21-08 | Application health diagnostics, feature flags | NOT AUDITED |
| F21-09 | Shared design primitives, activity lifecycle | NOT AUDITED (UX audit spec in QA_BUILD367_ACCEPTANCE_SPECS.md) |
| F21-10 | Physical-device acceptance of notifications and recovery | **BLOCKED: no physical device** |

## Findings to date from this audit
- **AUD-1 (CLOSED, not a gap):** `MoneyPlansScreen` is routed as "money_plans" (`ExtraRoutes.kt:200`) and listed in the Money hub as "Plans & reviews" (`Hubs.kt:78`). My name-based grep only missed it because the file is `MoneyPlansUi.kt`.
- **AUD-2 (CLOSED, not a gap):** "Plans & reviews" (`MoneyPlansUi.kt:60`) has tabs Year review (financial or calendar year), Salary, Reimbursements, Lending, Sinking funds. SOURCE only: the calculations behind these tabs are NOT yet independently tested (next: property probe of `MoneyPlans`).
- **AUD-3 (CLOSED, not a gap):** reimbursements and lending are user-facing tabs of "Plans & reviews"; correctness of their math is NOT yet verified.
Severity and ownership will be revised after verification. Next steps: close AUD-1/2/3 by reading navigation and screens, then take M22 rows in the order above.

## Foreign currency: end-to-end user journey (SOURCE audit, 19 Dec; nothing executed)
Journey tested by reading code: (1) bank SMS or statement line in USD/EUR/GBP... -> (2) parser -> (3) ledger record -> (4) review -> (5) totals/reports.
- Step 1-2 **implemented and unit-tested** (`TxnParser` keeps `foreignCurrency`/`foreignAmount`, never takes the limit as the amount, symbol mapping, stable duplicate key; `QaForeignSmsTest`, `QaForeignFxTest`).
- Step 3 **implemented for imports only**: `StatementImport.kt:83-87` stores `foreignCurrency`, `foreignAmount`, and for a spend whose rupee amount is not stated sets `sourceReviewRequired=true` and `rupeeAmountMissing=true` with amount 0; `TransactionUi` shows the label "USD 25.00".
- **FX-1 (Medium, missing feature, SOURCE):** the Finance form has NO foreign-currency amount/currency/rate field (no `foreign*` reference in `ui/modules`), so a person cannot record a foreign spend manually or correct the currency of an imported one. Foreign data can only arrive by SMS/statement import.
- **FX-2 (Medium, missing feature, SOURCE):** no exchange rate, rate date or rate source is ever stored or applied to a ledger entry. The only rate feature is the stand-alone converter (`ToolsScreens.kt`, `FreeData.kt` "100 usd to inr") which is not linked to transactions. The rupee amount for an SMS without a rupee figure must be typed by hand with no suggested rate.
- **FX-3 (Medium, candidate defect, SOURCE; needs a unit/emulator check before it is confirmed):** `sourceReviewRequired` and `rupeeAmountMissing` are written at import and read by `Accuracy.kt:46,123,219`, but no code path was found that CLEARS them when the person later enters the rupee amount. If the normal edit saves only form fields, the entry stays "review required" forever: it keeps appearing in the accuracy/review list and is skipped by automatic account linking. To verify: edit amount on an imported zero-amount foreign entry and re-read the record.
- **FX-4 (Low, missing feature, SOURCE):** no per-currency totals, no foreign-spend or forex-markup reporting, no foreign amount in exports (not checked beyond grep).
Conclusion: foreign currency is **SMS/statement parsing complete, workflow incomplete** (no entry, no rate, no clearing of the review state, no reporting). Candidate classification: PARTIAL.

## Findings shared for Primary's closure matrix (reconcile later)
Year review, Reimbursements, Lending and Sinking funds exist as tabs of "Plans & reviews" (`MoneyPlansUi.kt:60`, hub entry `Hubs.kt:78`), and their calculations pass 23 independent UNIT checks; salary detection, net worth, tax records, loan foreclosure/reversal, insurance claims/renewal are still to audit.

## Loans: prepayment, foreclosure, partial payments, reversals (19 Dec; UNIT probe of the real `Ledger.loanStatus` on synthetic data + SOURCE)
Synthetic loan: 10,00,000 at 9% for 120 months, first EMI 5 Jan 2026, EMI 12,667.58, "today" 20 May 2026.
| Case | Observed (UNIT, local JVM) |
|---|---|
| 4 EMIs recorded | paid 4, outstanding principal 9,79,095.99 (correct) |
| plus a 2,00,000 lump-sum prepayment recorded as an unnumbered EMI payment | paid 5, **outstanding 9,73,771.63, 115 instalments left**: the lump sum only marks one more instalment paid; principal falls by that instalment's principal (about 5,324), not by 2,00,000 |
| plus 8,00,000 recorded against instalment 5 (a closing payment) | **outstanding still 9,73,771.63, 115 instalments left**: the loan cannot be closed or foreclosed by recording the payment |
- **LOAN-1 (Medium, CONFIRMED at unit level, engine behaviour):** the loan model is a fixed original amortisation schedule plus a count of paid instalments. A prepayment, foreclosure or any payment above the EMI is not applied to principal and the schedule is never re-amortised, so outstanding principal, remaining instalments, interest payable and net worth stay overstated after a real prepayment.
- **LOAN-2 (Medium, SOURCE):** the "What if I prepay?" card is calculation only (`FinanceScreens.kt:993`, "nothing is recorded"); there is no user flow to RECORD a prepayment or a foreclosure and no "loan closed" state found in `loanStatus`. Expected: a recorded prepayment lowers principal immediately and lets the person choose reduce-tenure or reduce-EMI (the same two modes `LoanPrepay` already computes); a closing payment marks the loan closed.
- **LOAN-3 (Low, SOURCE):** partial payments ARE handled: payments to one instalment add up, a rupee or 2% shortfall counts as paid, otherwise status PARTIAL and the instalment stays open. `EmiLinkUi.kt:121` warns when a payment exceeds the EMI. Reversal: a deleted payment un-pays (live filter) and a merged-into entry is excluded; there is no explicit "reversed EMI" state, so a bank reversal must be handled by deleting or editing the entry.
Owner: Primary. Recommended milestone: 2.2 (listed in "loans/EMI partial/reversal/prepay/foreclose"). The unit probe is `/scratch` only, to be turned into `tools/ledger-test/QaLoanPrepaymentGapTest.kt` (report-only until Primary decides) before it is cited as a regression test.
