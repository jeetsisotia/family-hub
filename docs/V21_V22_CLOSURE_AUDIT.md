# V2.1 and V2.2 closure audit (first pass, 19 Dec 2026)

Scope: source at tag `build-366` (the last published build) plus local `med-redesign` where noted. Method: requirement list from the roadmap rows 2.1 and 2.2, candidate locations found by searching source, UI and tests, then judged. **This is a first pass, not a line-by-line walk-through.** Nothing here has physical-device acceptance, so no row is 'Verified and accepted'. A passing unit test or an isolated engine is never counted as finished user-facing functionality: rows with a screen but no acceptance are 'Implemented awaiting acceptance'.

## Counts (31 requirement groups, not features)

| Class | Count |
|---|---|
| Verified and accepted | 0 |
| Implemented awaiting acceptance | 16 |
| Partially implemented | 12 |
| Missing | 1 |
| Blocked | 0 |
| Explicitly deferred | 0 |
| Continuous engineering responsibility | 2 |
| Total | 31 |

## Correction of earlier statements
- 'All Money 2.2 functionality implemented' is **not supported**. Foreign currency is missing; foreclosure/reversal workflows, insurance claims, annual reports and Gmail/provider acceptance are partial or unconfirmed; every Money item still lacks physical acceptance.
- Build 358 was a candidate PR (#280) that was never published. The tracker now says 'on main as of Build 366'.

## Requirement table

| ID | Requirement | Class | Candidate source | Screen | Test evidence | Released | Missing / remaining | Owner |
|---|---|---|---|---|---|---|---|---|
| 2.1-01 | Record identity and editing (canonical ids, edit, stale-edit protection) | Implemented awaiting acceptance | none found | ModuleScreen.kt | AiRetryTest.kt<br>check.py<br>VitalsTrendTest.kt | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.1-02 | Personal, family and account isolation | Implemented awaiting acceptance | TaskSummarySync.kt<br>GeminiClient.kt<br>KeyVault.kt<br>Providers.kt | AiAudit.kt<br>UniversalChat.kt<br>BrowserStore.kt | e2e.py<br>AuthIsolationTest.kt<br>CallSessionIsolationTest.kt | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.1-03 | Synchronisation and offline conflict handling | Partially implemented | FamilyReadGate.kt<br>AuthRepository.kt<br>ChatRepository.kt<br>RecordRepository.kt | SyncBadge.kt | e2e.py<br>QaMedicineEngineReviewTest.kt<br>LedgerTest.kt | on main at 366 (not accepted) | Conflict-safe event ledger exists for medicines only (367, unreleased). Other records are last-writer-wins with edit-time stale checks. | Primary |
| 2.1-04 | Listener, cache and performance audits (A02) | Partially implemented | DemoActivity.kt<br>AuthRepository.kt<br>CallRepository.kt<br>ChatRepository.kt | none found | check.py | on main at 366 (not accepted) | Audit tool in tools/listener-audit; startup/performance baseline (R9) not measured. | Primary |
| 2.1-05 | Notification reliability, sound, navigation, reboot | Partially implemented | DebugFixtures.kt<br>MainActivity.kt<br>Platform.kt<br>SmsAuto.kt | FamilyScreens.kt | none found | on main at 366 (not accepted) | Diagnostics exist; delivery on real manufacturers, sound and reboot have no physical-device evidence. | Primary |
| 2.1-06 | Backup, restoration, deletion and recovery | Implemented awaiting acceptance | AgentStore.kt<br>FitnessCoachLogic.kt<br>FitnessCoachScreen.kt | ExtraRoutes.kt<br>AiActions.kt<br>ChatCloud.kt | none found | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.1-07 | Migration, undo, drafts, retry safety | Partially implemented | AgentBrowserActivity.kt<br>AgentLogic.kt<br>GeminiErrors.kt<br>Providers.kt | AgentHubScreen.kt<br>AgentScreens.kt<br>AiActions.kt | AgentTest.kt<br>browser-fixture-runner.mjs<br>life-panel.mjs | on main at 366 (not accepted) | Legacy migration and drafts exist; undo is per feature (medicine ledger new in 367), no global undo. | Primary |
| 2.1-08 | Security, signing, release infrastructure (gates, upgrade check) | Continuous engineering responsibility | none found | none found | prod_gate.py<br>test_prod_gate.py<br>test_repository_guard.py | on main at 366 (not accepted) | Continuous; gates run per release | Primary + QA |
| 2.1-09 | Shared design foundations | Partially implemented | AgentBrowserActivity.kt<br>DemoActivity.kt<br>HealthPermissionsActivity.kt<br>MainActivity.kt | none found | none found | on main at 366 (not accepted) | Tokens and components partial; 2.5.0 audit is the owner of the rest. | Primary |
| 2.1-10 | CI efficiency and regression coverage | Continuous engineering responsibility | none found | none found | README.md<br>count_run.py<br>report.py | on main at 366 (not accepted) | Shard balancing from measured timings pending | Primary + QA |
| 2.2-01 | Income, expense, transfer ledger | Implemented awaiting acceptance | DemoActivity.kt<br>MainActivity.kt<br>BrowserAgentLogic.kt<br>AiContext.kt | none found | README.md<br>category-merge.mjs<br>finance-tools.mjs | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-02 | Split and bulk edit | Implemented awaiting acceptance | DemoActivity.kt<br>MainActivity.kt<br>AgentHub.kt<br>AgentIntents.kt | none found | none found | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-03 | Reconciliation (opening balances, statements, transfer pairing) | Implemented awaiting acceptance | AgentHub.kt<br>Ledger.kt<br>Reconciliation.kt<br>FinanceHome.kt | none found | AccuracyTest.kt<br>e2e.py<br>LedgerTest.kt | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-04 | SMS import (historical/live/reboot) with original-SMS provenance | Partially implemented | MainActivity.kt<br>SmsAuto.kt<br>SmsE2e.kt<br>SmsInbox.kt | AutoSmsSettings.kt<br>ImportScreen.kt<br>OriginalSmsNote.kt | README.md<br>run.sh | on main at 366 (not accepted) | Parsers and import exist. Duplicate-import proof (A07/A02) and OnePlus acceptance not certified. | Primary |
| 2.2-05 | Gmail import | Partially implemented | GmailReader.kt<br>ImportScreen.kt<br>ReminderWorker.kt | ExtraRoutes.kt<br>ImportScreen.kt<br>StatementImportScreen.kt | GmailIsolationTest.kt<br>run-gmail.sh<br>agent-hub.mjs | on main at 366 (not accepted) | Reader exists; live OAuth/provider acceptance not evidenced. | Primary |
| 2.2-06 | CSV and Excel/statement import | Implemented awaiting acceptance | RecordRepository.kt<br>SmsAuto.kt<br>StatementImport.kt<br>StatementParser.kt | ExtraRoutes.kt<br>StatementImportScreen.kt | README.md | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-07 | Merchant and category intelligence (normalisation, rules, recategorise) | Implemented awaiting acceptance | AiContext.kt<br>Accuracy.kt<br>MerchantRecategorize.kt<br>MerchantRules.kt | CategoryChanges.kt<br>FinanceHome.kt<br>TransactionUi.kt | AccuracyTest.kt<br>LedgerTest.kt<br>MerchantBulkTest.kt | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-08 | Duplicate review and ambiguous matches | Implemented awaiting acceptance | AgentLogic.kt<br>PageStyles.kt<br>RecordRepository.kt<br>Accuracy.kt | ExtraRoutes.kt<br>DuplicatesScreen.kt | AccuracyTest.kt<br>AgentTest.kt<br>build_matrix.py | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-09 | Bank accounts, cards, wallets, cash | Partially implemented | DemoActivity.kt<br>MainActivity.kt<br>AgentStore.kt<br>AiContext.kt | none found | README.md<br>check.py<br>category-merge.mjs | on main at 366 (not accepted) | Accounts, cards, wallets exist as records and screens; wallet/cash flows not walked through. | Primary |
| 2.2-10 | Credit card billing cycles, utilisation, rewards | Partially implemented | Ledger.kt<br>FinanceScreens.kt | none found | README.md<br>check.py<br>test_check.py | on main at 366 (not accepted) | Utilisation and reward points are shown (Ledger.kt, FinanceScreens); billing-cycle statement logic needs line-by-line confirmation. | Primary |
| 2.2-11 | Loans, EMI, partial/reversal, prepayment, foreclosure | Partially implemented | Accuracy.kt<br>EmiLink.kt<br>Forecast.kt<br>Ledger.kt | none found | AccuracyTest.kt<br>LedgerTest.kt<br>finance-tools.mjs | on main at 366 (not accepted) | Prepayment calculator and EMI link exist. No foreclosure or reversal workflow found; foreclosure charges are only mentioned in text. | Primary |
| 2.2-12 | Refunds gross/net/cross-month | Implemented awaiting acceptance | DemoActivity.kt<br>AiContext.kt<br>Platform.kt<br>RecordRepository.kt | none found | AccuracyTest.kt<br>AutoSmsTest.kt<br>recurring.tsv | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-13 | Subscriptions and recurring transactions | Implemented awaiting acceptance | Phase3Logic.kt<br>RecurringFinder.kt<br>PlannerAnswers.kt<br>Phase1Screens.kt | DueActions.kt<br>DueSummary.kt<br>FinanceScreens.kt | build_matrix.py<br>matrix.json<br>README.md | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-14 | Insurance policies, claims, renewals | Partially implemented | DemoActivity.kt<br>AgentHub.kt<br>AgentLogic.kt<br>AiContext.kt | none found | qa-sections-documents-location.test.mjs<br>HomeBriefTest.kt<br>ChatMediaTest.kt | on main at 366 (not accepted) | Insurance renewal records exist; claims workflow not found in money code, confirm. | Primary |
| 2.2-15 | Investments, SIP, FD, PPF, NPS | Implemented awaiting acceptance | DemoActivity.kt<br>AgentHub.kt<br>Investments.kt<br>MoneyPlans.kt | none found | matrix.json<br>LedgerTest.kt | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-16 | Net worth, salary, reimbursements, lending | Implemented awaiting acceptance | MoneyPlans.kt<br>NetWorthHistory.kt<br>FinHealthScreen.kt<br>MoneyPlansUi.kt | ExtraRoutes.kt<br>FinHealthScreen.kt | FinHealthTest.kt<br>LedgerTest.kt<br>QaMoney22Test.kt | on main at 366 (not accepted) | Acceptance on a physical device | Primary |
| 2.2-17 | Budgets, sinking and emergency funds, debt, cash-flow forecast | Implemented awaiting acceptance | Connectors.kt<br>FreeData.kt<br>InventoryEngine.kt<br>MedicineSchedule.kt | ExtraRoutes.kt<br>ForecastScreen.kt | AccuracyTest.kt<br>ForecastTest.kt<br>QaMedicineEngineReviewTest.kt | on main at 366 (not accepted) | FC-1 fixed in 367 | Primary |
| 2.2-18 | Foreign currency | Missing | Connectors.kt<br>FreeData.kt<br>Models.kt<br>StatementImport.kt | none found | AccuracyTest.kt<br>AgentTest.kt<br>debug_fixture_gate.py | on main at 366 (not accepted) | No foreign-currency conversion or rate handling found in source. Missing. | Primary |
| 2.2-19 | Tax records, annual reports, financial calendar | Partially implemented | AgentHub.kt<br>AgentIntents.kt<br>CategoryEmoji.kt<br>PlatformLogic.kt | none found | AgentTest.kt<br>e2e.py<br>StmtTest.kt | on main at 366 (not accepted) | Tax and financial-year summaries partly in MoneyPlans; annual report screen not found, calendar not confirmed. | Primary |
| 2.2-20 | Shared expenses, settlement, family goals | Implemented awaiting acceptance | DemoActivity.kt<br>MainActivity.kt<br>AgentHub.kt<br>AgentIntents.kt | none found | build_matrix.py<br>e2e.py<br>matrix.json | on main at 366 (not accepted) | Shared goals batch 366 | Primary |
| 2.2-21 | Unusual spending alerts, exact totals and drill-down | Implemented awaiting acceptance | DemoActivity.kt<br>MainActivity.kt<br>AgentHub.kt<br>PageStyles.kt | ExtraRoutes.kt<br>AccuracyScreen.kt<br>InsightsScreen.kt | FinHealthTest.kt<br>ForecastTest.kt | on main at 366 (not accepted) | Acceptance on a physical device | Primary |

## Not covered by this pass
Candidate file names come from a keyword search and can include unrelated files; each row must be confirmed by reading the code and walking the screen before it is moved to 'accepted'. Rows not listed above (for example SMS originals, merchant logos, receipts, tags and notes, global search of money, family goals depth) are not yet audited and are counted nowhere.

## Next
1. Confirm the Partial and Missing rows line by line (credit-card billing, loans, insurance claims, tax/annual, FX).
2. Fix security, data-integrity and financial-correctness gaps found before substantial v2.4 work.
3. Owner physical-device checklist: `docs/OWNER_DEVICE_ACCEPTANCE_CHECKLIST.md`.
