# Feature audit and recalculated path, 25 Dec 2026

Source checked: `main` at `65b7e432` (Build 370). First written against Build 369 and updated at 03:45 IST. Scope: all 48 milestones in [SARAH_AI_VERSION_ROADMAP.md](SARAH_AI_VERSION_ROADMAP.md). Nothing is removed or deferred by this file. It proposes a schedule; section 9 of `CONSOLIDATED_SCHEDULE_2026-12-24.md` stays in force until Primary adopts a change.

## How each feature was classified
The roadmap text was split into 325 features. Every "built" or "partly built" claim names a source file that a script confirmed on `main`. "Built and tested" also needs an automated suite that refers to the feature and runs in CI. A feature that failed that check was moved down.

**Limits of this method.** Features differ in size. Resource files and the manifest were searched for every row marked "not built", and four rows were corrected. A second script looked for code that nothing uses: account deletion had been counted as built, but no screen calls it, so it is now "partly built". The script proves that code and a test exist, not that the test is thorough. "Partly built" is a reading of the code against the roadmap wording. No feature has been accepted on a physical phone.

**Released and physically verified.** Everything in the first three columns is in the source of published Build 370. Branch work is not released. Physically verified: none.

## Count and dates of 2 Jan 2027, Build 399 (`87375232`)
Seven rows changed since Build 391. This section replaces the totals and dates below.

| Row | Was | Now | Test |
|---|---|---|---|
| Recently deleted for every module | Partly built | Built and tested | `PrivateBinTest` (Build 393). Diary entries and period records are deleted at once, on purpose |
| Food barcode lookup | Not built | Built and tested | `FoodBarcodeTest` (Build 392) |
| Health goals | Partly built | Built and tested | `GoalWeekTest` (Builds 392 and 396) |
| Repeating-reminder editing | Partly built | Built and tested | `RecurrenceEditTest` (Build 397) |
| App shortcuts | Partly built | Built and tested | `ShortcutsTest` (Build 397) |
| Focus | Partly built | Built and tested | `FocusTimerTest` (Build 398) |
| Fuel, mileage and running cost | Not built | Built and tested | `FuelLogTest` (Build 398) |

Not moved: "Temporary caregivers and ownership change" (the hand-over is released, temporary caregivers are not built); "Account deletion" (rules drafted, nothing offered). Gym plans, supersets, steps by hour, dose history, visit questions, stickers and the emoji keyboard extend rows that already counted or are not in the roadmap list. AI pictures from a description are left out by the owner ("Keep it free", per the Health lane on #172).

| Measure | v2 (251) | v2 to v10 (325) |
|---|---|---|
| Built and released | 154 (61%) | 155 (48%) |
| Of these, with an own test | 95 (38%) | 95 (29%) |
| Partly built | 54 | 76 |
| On a branch | 1 | 1 |
| Not built | 39 | 74 |
| Conditional | 3 | 19 |
| Accepted on a phone | 0 | 0 |

**Pace:** 43 v2 features in the 16 days from 17 December to 1 January, 2.7 a day (2.4 on 26 December). 94 v2 features remain.

| Milestone | Date of 26 Dec | At 2.7 a day | If the pace falls back to 2.4 |
|---|---|---|---|
| v2 final candidate | 1 Mar 2027 | 21 Feb 2027 | 27 Feb 2027 |
| v10 | 11 May 2027 | 25 Apr 2027 | 9 May 2027 |

Same assumptions as before: v2 adds 30% for harder work and 5 days for the final candidate; each of the 57 later features counts as three. Both are judgements. What is left in v2 is harder than what was finished (redesign, languages, automation, live updates), v3 waits for the owner's phone acceptance, and 19 conditional features have no date. **Earliest possible,** at 3.75 features a day without rework or waiting: 21 March 2027, two days later than said on 26 December, because little was finished from 28 to 30 December.

## Check of 31 Dec 2026, Build 391 (`c70723cf`): no row changed
Builds 382 to 391 made released features safer (category changes, undo, sync status, larger buttons, reminders after a process end) but completed no further register row. "Undo across the app", "Failed-sync dashboard" and "Notification reliability and sound" stay partly built. The counts below hold for Build 391. The dates are recalculated on 2 January.

## Count of 27 Dec 2026, Build 381 (`74b44507`) and web `3c081400`
Four rows changed since Build 378. The dates stay until the recalculation on 2 January.

| Row | Was | Now | Test |
|---|---|---|---|
| Breathing and break reminders | Partly built | Built and tested | `BreathingTest`, `BreakPlanTest` (Build 379) |
| Symptom and mood diary | Partly built | Built and tested | `HealthDiaryTest` (Build 380) |
| Day, week, month and year charts | Partly built | Built and tested | A day opens from the charts, `HealthDayTest` (Build 380) |
| GPS walks, runs and rides | Not built | Built and tested | `RouteTrackTest` (Build 381). The route itself is not kept: the owner has not decided |

Not moved: "Health goals" (still steps and water only), "Prescription and report capture" (lab report PDFs are read, prescriptions are not), "Temporary and travel schedules" (a day can still be one late on a few long journeys).

| Measure | v2 (251) | v2 to v10 (325) |
|---|---|---|
| Built and released | 147 (59%) | 148 (46%) |
| Of these, with an own test | 88 (35%) | 88 (27%) |
| Partly built | 59 | 81 |
| On a branch | 1 | 1 |
| Not built | 41 | 76 |
| Conditional | 3 | 19 |
| Accepted on a phone | 0 | 0 |

## Count of 27 Dec 2026, Build 378 (`5a9953ef`) and web `0f7c5db5`
Nine rows changed since the section below. The dates there stay until the recalculation on 2 January.

| Row | Was | Now | Test |
|---|---|---|---|
| Computed card rewards | Partly built | Built and tested | `CardRewardsTest` |
| Insurance claims | Partly built | Built and tested | `InsuranceClaimsTest` |
| Tax records | Partly built | Built and tested | `TaxRecordsTest` |
| Medicine batches and expiry | On a branch | Built and tested | `MedicinePacksTest` |
| Lab results and ranges | On a branch | Built and tested | `LabRecordsTest` |
| Adherence across course changes | On a branch | Built and tested | `MedicineHistoryTest` |
| HIIT timer | Not built | Built and tested | `IntervalTimerTest` |
| Health export | Not built | Built and tested | `HealthSummaryTest` |
| Breathing and break reminders | Not built | Partly built | Breathing is released; break reminders are planned for Build 379 |

| Measure | v2 (251) | v2 to v10 (325) |
|---|---|---|
| Built and released | 143 (57%) | 144 (44%) |
| Of these, with an own test | 84 (33%) | 84 (26%) |
| Partly built | 62 | 84 |
| On a branch | 1 | 1 |
| Not built | 42 | 77 |
| Conditional | 3 | 19 |
| Accepted on a phone | 0 | 0 |

Six of the eight newly built features had tested engines before; the pace of these two days should not be used for the dates.

## Update of 26 Dec 2026, Build 375 (`f0c8c891`)
This section replaces the totals and dates below. The method and the register rows stay as they were unless listed here.

**Re-check of the old 41%.** A script confirmed again that every "built" row names a file that is in the released source. It also looked for "built and tested" rows whose test never names their code; those ten were read by hand. Two were moved down.

| Row | Was | Now | Why |
|---|---|---|---|
| Self-checking backup v4 and atomic restore | On a branch | Built and tested | Build 372, `BackupIntegrityTest` |
| Settings in twelve sections | On a branch | Built and tested | Build 375, `SettingsSearchTest`; the test covers the search |
| Storage health and cleanup advice | On a branch | Built and tested | Build 375, `AppHealthTest` |
| Crash log and app diagnostics | Partly built | Built and tested | App health page, Build 375 |
| Canonical navigation and four tabs | On a branch | Partly built | One Explore catalogue in Build 373; the rest is open |
| Private, family and group chat | Built and tested | Built, no own test | The test covers mentions, media and keys, not sending messages |
| Smart Day planner | Built and tested | Built, no own test | The test covers the focus list only |

| Measure | v2 (251) | v2 to v10 (325) |
|---|---|---|
| Built and released | 135 (54%) | 136 (42%) |
| Of these, with an own test | 76 (30%) | 76 (23%) |
| Partly built | 64 | 86 |
| On a branch | 4 | 4 |
| Not built | 45 | 80 |
| Conditional | 3 | 19 |
| Accepted on a phone | 0 | 0 |

The four on a branch are labs, medicine packs, dose history (all in Build 376) and FASTag. Video Studio is a separate product and is not counted.

**Pace.** 24 v2 features in the 10 days from 17 to 26 December, 2.4 a day. 110 v2 features remain before final acceptance.

| Part | Planned finish | Part | Planned finish |
|---|---|---|---|
| 376: labs, packs, dose history | 30 Dec 2026 | 2.9 final candidate | 1 Mar 2027 |
| 2.1 and 2.2 | 7 Jan 2027 | v3 | 16 Mar 2027 |
| 2.3 | 14 Jan 2027 | v4 | 1 Apr 2027 |
| 2.4 | 22 Jan 2027 | v5 | 14 Apr 2027 |
| 2.5 | 1 Feb 2027 | v6 | 24 Apr 2027 |
| 2.6 | 5 Feb 2027 | v7, the two that need no device | 26 Apr 2027 |
| 2.7 | 14 Feb 2027 | v9 | 2 May 2027 |
| 2.8 | 24 Feb 2027 | v10 | 11 May 2027 |

v8 and the other conditional features have no date. v2 adds 30% for harder work and 5 days for the final candidate; each later feature counts as three. Both are judgements. v3 also waits for the owner's phone acceptance.

**Earliest possible:** 19 March 2027 for everything without a condition. That needs 3.75 features a day, 1.6 times the measured pace, with no rework and no waiting. v10 by 28 February would need about 4.4 a day.

**Parallel work that saves time**
1. Card rewards, insurance claims and tax records have tested engines and need screens only. They touch no health file.
2. Browser tools, widgets and shortcuts (2.8) are independent of the assistant and the redesign.
3. v4 can start after 2.4 and v6 after 2.7; neither needs v3.
4. Redesign previews (2.5) can be prepared now, because they wait for the owner's approval.
5. Review by a session that did not write the change stays required. It limits the pace more than the test machines do.

## Result of 25 Dec (Build 370)
| Family | Features | Built and tested | Built, no dedicated test | Partly built | Built on a branch, not merged | Not built | Conditional |
|---|---|---|---|---|---|---|---|
| 2.1 Stability and recovery | 24 | 8 | 0 | 9 | 2 | 5 | 0 |
| 2.2 Money | 41 | 26 | 9 | 4 | 1 | 1 | 0 |
| 2.3 Health | 34 | 10 | 7 | 6 | 3 | 7 | 1 |
| 2.4 SARAH assistant | 32 | 6 | 10 | 10 | 0 | 5 | 1 |
| 2.5 Premium design | 22 | 2 | 2 | 10 | 2 | 6 | 0 |
| 2.6 Family and communication | 26 | 10 | 8 | 6 | 0 | 2 | 0 |
| 2.7 Daily life | 40 | 9 | 13 | 10 | 0 | 7 | 1 |
| 2.8 Tools and automation | 27 | 1 | 8 | 9 | 0 | 9 | 0 |
| 2.9 Final acceptance | 5 | 2 | 0 | 0 | 0 | 3 | 0 |
| **v2 Android** | 251 | 74 | 57 | 64 | 8 | 45 | 3 |
| v3 Web | 13 | 0 | 1 | 8 | 0 | 4 | 0 |
| v4 Intelligence | 14 | 0 | 0 | 6 | 0 | 7 | 1 |
| v5 Workspace | 12 | 0 | 0 | 2 | 0 | 8 | 2 |
| v6 Digital life | 8 | 0 | 0 | 3 | 0 | 5 | 0 |
| v7 Devices | 9 | 0 | 0 | 0 | 0 | 2 | 7 |
| v8 Professional | 6 | 0 | 0 | 0 | 0 | 0 | 6 |
| v9 Extensions | 5 | 0 | 0 | 1 | 0 | 4 | 0 |
| v10 Operating layer | 7 | 0 | 0 | 2 | 0 | 5 | 0 |
| **All** | 325 | 74 | 58 | 86 | 8 | 80 | 19 |

| Measure | v2 Android | v2 to v10 |
|---|---|---|
| Built (first two columns) | 52% | 41% |
| Built and tested | 29% | 23% |
| Accepted on a phone | 0% | 0% |

**Why this differs from 14%.** That figure scores 57 closure requirements, mostly the gaps found after a feature already existed. It has 3 rows for all of 2.6 to 2.9 and does not count features that already worked. Both figures are right for what they measure. Neither says the app is accepted.

## Findings that change the plan
1. **v4 does not need to wait for v3.** The approved roadmap makes 4.0 depend on 2.4 and 6.0 on 2.7. Section 9 chains v3 to v4 to v5 to v6. Primary has agreed to correct it. 5.0 does depend on 3.x, and 3.0 waits for the owner to accept Android (2.9).
2. **Three tested engines existed in one workspace only.** `card-rewards`, `insurance-claims` and `tax-records` were pushed to GitHub on 25 December after this audit asked for them. They have no screens yet.
3. **The 55-branch triage covers `codex/*` only.** The other branches were checked too. Useful Android work outside it: `feature/sarah-link02-fastag-classification-20261203` (FASTag engine and test, one conflict in the workflow file), `feature/browser-agent-job-workflows` and `feature/agent-resume-and-compact-panel` (parts of a resumable browser agent, 578 commits behind, port by hand), and the QA property tests on `claude/adoring-mccarthy-xn2ulh`. GPS and HIIT branches change web files only.
4. **Recovered Settings and navigation do not merge as they are.** `codex/settings-twelve-sections` has 18 conflicting files against the Build 372 branch and `codex/navigation-entrypoint-audit` has 12, mostly from older ledger work. Port their own commits, not the branches.
5. **A QA guard fails without stopping CI.** `tools/android-qa/selftest.py` exits with an error on `main` (2 checks), but the workflow pipes it to `tee`. See the note on #118.
6. **An event bus already exists** (`core/platform/Platform.kt`). RQ-24-04 lists typed events as none. The work is to type them, not to start.

## Measured pace
- By the first appearance of each built feature's code in `main`, 20 v2 features arrived in the 8 days from 17 to 24 December: **2.5 a day**. All of them landed from 17 to 19 December.
- Most were Money and Health engines on existing screens. The remaining work includes larger items (one assistant, redesign, Live Island, encryption), so pace may fall.
- A release takes about 30 minutes to build after about 50 minutes of emulator checks. Runner time does not limit Android. **Independent review does:** one reviewer covers Video Studio and every Android build.

## Remaining work and dates
114 v2 features remain before final acceptance: 8 to merge, 64 to finish, 42 to build. Three more are conditional.

| Pace | v2 features finished |
|---|---|
| 2.5 a day (measured) | 9 Feb 2027 |
| 3.75 a day (two lanes) | 25 Jan 2027 |
| 5 a day (three lanes, no review queue) | 17 Jan 2027 |
| Needed for 31 Dec | about 16 a day, over six times the measured pace |

| Target | Best case | Planning date | Confidence |
|---|---|---|---|
| v2 signed final candidate | 1 Feb 2027 | 28 Feb 2027 | Medium-low |
| v3 to v10, without the conditional features | April 2027 | mid-May 2027 | Low |
| Conditional features (19) | none | none | Needs a decision or a device |

**How the planning dates are built.** v2: measured pace, plus 30% because the remaining items are larger, plus 5 days for the final candidate. Later families: 57 open features, each counted as three v2 features, at the measured pace after v2. The 30% and the factor of three are judgements, not measurements. Recalculate weekly from real merges.

## Critical path
1. Action registry, typed events and feature switches (2.1).
2. One assistant with verified actions (2.4).
3. Redesign previews accepted by the owner (2.5).
4. Family, daily life and tools built on both (2.6 to 2.8), in parallel.
5. Final candidate and acceptance (2.9).

Money, Health, recovery, browser tools and widgets are off this path and can run at any time.

## Proposed lanes
| Lane | Now | After Video Studio ships |
|---|---|---|
| Primary | Builds 370 to 372, releases | Assistant and action registry |
| Claude Code | Video Studio, then review | Navigation, Settings, then 2.6 |
| Health lane | Labs and expiry | Rest of 2.3, then 2.7 |
| Audit lane | App health, this register | Browser tools, widgets and automation (2.8) |

**To shorten the review queue:** the Health and audit lanes review each other's exact heads, and Claude Code reviews money, security and release heads. Nobody approves their own work. No gate is removed.

## Conditional features
- 2.3 Food photo estimate: Accuracy and privacy review
- 2.4 Research with sources: Web search is off: no verified free route
- 2.7 Live flight or train status: No free data source verified
- 4.5 On-phone AI models: Phone support and free licence
- 5.3 Free image, audio and video creation: No verified free provider
- 5.4 Isolated code execution: Security review
- 7.1 Wear OS app and tiles: Needs a watch to test
- 7.1 Watch, ring and workout file import: feasibility
- 7.2 Smart home (Matter, MQTT): Needs devices
- 7.2 OBD-II and Android Auto: Needs a car and platform approval
- 7.3 TV, speaker and glasses: Needs devices
- 7.3 iOS Live Activities: Needs separate approval and a paid Apple account
- 7.4 Local device network and hub: feasibility
- 8.0 Separate work space and access rules: Employer authorisation
- 8.1 Operations and CRM: Employer authorisation
- 8.1 Insurance service and claims workflow: Employer authorisation
- 8.2 HR, attendance and invoices: Employer authorisation
- 8.2 MIS and KPI dashboards: Employer authorisation
- 8.3 SOPs, approvals and audits: Employer authorisation

## Register

### 2.1 Stability and recovery

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Crash log and app diagnostics | Partly built | `core/CrashLog.kt` | No single diagnostics screen |
| Money totals in paise | Built and tested | `money/Ledger.kt`, test `ledger-test` |  |
| Bank SMS reading and duplicate check | Built and tested | `money/SmsAuto.kt`, test `autosms-test` | Real OnePlus SMS not accepted |
| Notification opens the exact record | Built and tested | `MainActivity.kt`, test `android-qa` | Emulator only |
| Account and family isolation | Built and tested | `core/security/AccountSessionGate.kt`, test `security-test` |  |
| Listener and cache audit | Built and tested | `data/remote/RecordReadScope.kt`, test `listener-audit` |  |
| Offline conflict and retry for every record | Partly built | `data/remote/SyncMath.kt` | Medicines complete; money guard on build371 |
| Record schema version and migration | Not built |  | No schema version in records |
| Typed event contract | Partly built | `core/platform/Platform.kt` | One event bus exists; event kinds are free text |
| Backup, export and restore | Built and tested | `data/remote/RestorePlan.kt`, test `restore-test` |  |
| Self-checking backup v4 and atomic restore | Built on a branch, not merged | branch `build372-backup` | Build 372 |
| Account deletion | Partly built | `data/remote/AuthRepository.kt` | No screen calls it, and it would leave "Only me" records on the server |
| Undo across the app | Partly built | `ui/money/PendingDeletes.kt` | Money and assistant only |
| Form drafts across the app | Partly built | `ui/ai/AiDraft.kt` | Chat and AI only |
| Recently deleted for every module | Partly built | `ui/settings/DataToolsScreen.kt` | Shared entries only |
| Feature flags and emergency switch-off | Not built |  |  |
| Sign out a lost phone remotely | Not built |  |  |
| Storage health and cleanup advice | Built on a branch, not merged | branch `codex/android-storage-health-foundation` |  |
| Failed-sync dashboard | Partly built | `data/remote/SyncStatus.kt` | Status shown; no list or retry |
| New-phone migration check | Not built |  |  |
| Interrupted upgrade safety | Built and tested | `update/UpdateMath.kt`, test `update-test` |  |
| Live activity lifecycle foundation | Not built |  | Needed by Live Island |
| Notification reliability and sound | Partly built | `notify/NotificationDiagnostics.kt` | Channel defaults on build371 |
| QA matrix and emulator shards | Built and tested | `DebugFixtures.kt`, test `android-qa` |  |

### 2.2 Money

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Income, expense and transfer ledger | Built and tested | `money/Ledger.kt`, test `ledger-test` |  |
| Split transactions | Built and tested | `money/Split.kt`, test `split-test` |  |
| Bulk edit | Built, no dedicated test | `ui/money/FinanceHome.kt` |  |
| Categories and merchant rules | Built and tested | `money/MerchantRules.kt`, test `ledger-test` |  |
| Tags, notes and receipts | Built, no dedicated test | `ui/money/TransactionNotesDialog.kt` |  |
| Original SMS kept with the entry | Built, no dedicated test | `money/SmsOriginals.kt` |  |
| SMS import: past, live and after restart | Built and tested | `money/SmsInbox.kt`, test `autosms-test` |  |
| Gmail import | Built, no dedicated test | `money/GmailReader.kt` | Google sign-in path not automated |
| CSV, Excel and PDF statements | Built and tested | `money/StatementImport.kt`, test `import-test` |  |
| Duplicate and ambiguous review | Built and tested | `money/Duplicates.kt`, test `ledger-test` |  |
| Bank balance reconciliation | Built and tested | `money/Reconciliation.kt`, test `ledger-test` |  |
| Bank, cash, wallet and card accounts | Built and tested | `ui/money/FinanceScreens.kt`, test `ledger-test` |  |
| Card cycles and utilisation | Built and tested | `money/Ledger.kt`, test `ledger-test` |  |
| Computed card rewards | Partly built | `ui/money/FinanceScreens.kt` | Manual points only; engine and tests on branch `card-rewards` |
| Loans, EMI and part payment | Built and tested | `money/EmiLink.kt`, test `ledger-test` |  |
| Loan reversal | Built and tested | `money/LoanPayments.kt`, test `ledger-test` |  |
| Prepayment and foreclosure | Built and tested | `money/LoanPrepay.kt`, test `ledger-test` |  |
| Floating-rate loan changes | Not built |  |  |
| Loan excess and lender credits | Built and tested | `money/LoanPayments.kt`, test `ledger-test` | Released in Build 370; "Not a lender credit" not pressed in a running app |
| Refunds: gross, net, cross-month | Built and tested | `money/Ledger.kt`, test `ledger-test` |  |
| Recurring and subscription finder | Built and tested | `money/RecurringFinder.kt`, test `phase1-test` |  |
| Dues linked to payments | Built and tested | `ui/money/DueActions.kt`, test `ledger-test` |  |
| Card fees and disputes | Partly built | `ui/money/FinanceScreens.kt` | No dispute record |
| Insurance policies and premiums | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Insurance claims | Partly built | `ui/money/MoneyPlansUi.kt` | Reimbursement claims linked to a policy; engine and tests on branch `insurance-claims` |
| Investments: SIP, FD, PPF, NPS, XIRR | Built and tested | `money/Investments.kt`, test `ledger-test` |  |
| Net worth history | Built and tested | `money/NetWorthHistory.kt`, test `ledger-test` |  |
| Salary, reimbursement and lending | Built and tested | `money/MoneyPlans.kt`, test `ledger-test` |  |
| Budgets, pace and sinking funds | Built and tested | `money/BudgetPace.kt`, test `ledger-test` |  |
| Emergency fund and debt payoff | Built and tested | `money/FinHealth.kt`, test `accuracy-test` |  |
| Cash-flow forecast | Built and tested | `money/Forecast.kt`, test `accuracy-test` |  |
| Foreign currency entry | Built and tested | `money/ForeignMoney.kt`, test `ledger-test` |  |
| Foreign currency report | Built, no dedicated test | `ui/money/FxReportScreen.kt` |  |
| Tax records | Partly built | `ui/money/MoneyPlansUi.kt` | Summary only; engine and tests on branch `tax-records` |
| Reports and export | Built, no dedicated test | `ui/family/Phase3Screens.kt` |  |
| Year review | Built and tested | `money/MoneyPlans.kt`, test `ledger-test` |  |
| Family split and settle | Built and tested | `money/Split.kt`, test `split-test` |  |
| Due and money calendar | Built, no dedicated test | `ui/money/FinanceScreens.kt` |  |
| Unusual spending | Built and tested | `money/Accuracy.kt`, test `accuracy-test` |  |
| Searchable category chooser | Built, no dedicated test | `ui/money/CategoryChanges.kt` | Released in Build 370 |
| FASTag toll and top-up classification | Built on a branch, not merged | branch `feature/sarah-link02-fastag-classification-20261203` | Not in the 55-branch triage |

### 2.3 Health

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Steps and activity rings | Built and tested | `health/StepTracker.kt`, test `health-test` |  |
| Distance, calories and exercise | Built and tested | `health/HealthMath.kt`, test `health-test` |  |
| Day, week, month and year charts | Partly built | `ui/health/HealthSummary.kt` | No tap-through per date |
| Workout log | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Gym sets, records and rest timer | Built and tested | `health/WorkoutRecords.kt`, test `health-test` |  |
| Fitness coach | Built and tested | `fitness/FitnessCoachLogic.kt`, test `fitness-test` |  |
| HIIT timer | Not built |  | Exists on web only |
| GPS walks, runs and rides | Not built |  |  |
| Health Connect | Built, no dedicated test | `health/HealthConnectSync.kt` |  |
| Source duplicate removal | Partly built | `health/HealthConnectSync.kt` |  |
| Sleep view | Built, no dedicated test | `ui/health/HealthSummary.kt` |  |
| Recovery estimate | Not built |  |  |
| Food diary and meals | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Food barcode lookup | Not built |  | Free database needs checking |
| Food photo estimate | Conditional |  | Accuracy and privacy review |
| Water tracking | Built and tested | `health/WaterSync.kt`, test `health-test` |  |
| Vitals and BMI trends | Built and tested | `health/VitalsTrend.kt`, test `health-test` |  |
| Medicine doses, stock and refill | Built and tested | `health/MedicineLedger.kt`, test `health-test` |  |
| Medicine units | Built and tested | `health/inventory/InventoryEngine.kt`, test `health-test` |  |
| Caregiver and double-dose protection | Built, no dedicated test | `health/MedicineLedger.kt` |  |
| Medicine batches and expiry | Built on a branch, not merged | branch `claude/health-labs-expiry-engine` | Third session working on it now |
| Lab results and ranges | Built on a branch, not merged | branch `claude/health-labs-expiry-engine` | Third session working on it now |
| Adherence across course changes | Built on a branch, not merged | branch `codex/health-history-course-dates` |  |
| Temporary and travel schedules | Partly built | `health/schedule/MedicineSchedule.kt` | Course end dates exist; no time-zone travel handling |
| Prescription and report capture | Partly built | `ui/modules/ModuleDefs.kt` | Manual record only; no text extraction |
| Appointments and vaccines | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Symptom and mood diary | Partly built | `ui/health/PeriodScreen.kt` | Inside period tracker only |
| Period tracker | Built and tested | `health/PeriodRules.kt`, test `health-test` |  |
| Breathing and break reminders | Not built |  |  |
| Health goals | Partly built | `ui/health/HealthScreen.kt` | Steps and water only |
| Emergency medical card | Built and tested | `safety/SafetyStore.kt`, test `safety-test` |  |
| Health export | Not built |  |  |
| Shared family health summary | Built, no dedicated test | `ui/health/HealthScreen.kt` |  |
| Live workout | Not built |  |  |

### 2.4 SARAH assistant

| Feature | State | Evidence | Gap |
|---|---|---|---|
| One composer: ask, search, do | Partly built | `ui/ai/UniversalChat.kt` | Three separate assistant screens today |
| Chat history, search, pin, rename | Built, no dedicated test | `ui/ai/UniversalChat.kt` |  |
| Folders and projects | Not built |  |  |
| Drafts | Partly built | `ui/ai/AiDraft.kt` |  |
| Streaming and stop | Built and tested | `core/ai/GeminiClient.kt`, test `ai-test` |  |
| Regenerate | Built, no dedicated test | `ui/ai/UniversalChat.kt` |  |
| Edit a sent prompt | Not built |  |  |
| Copy, share and export | Built, no dedicated test | `ui/ai/UniversalChat.kt` |  |
| Voice input | Built, no dedicated test | `ui/ai/AssistantScreen.kt` |  |
| Spoken replies with interruption | Not built |  |  |
| Camera, picture and PDF input | Built, no dedicated test | `ui/ai/UniversalChat.kt` |  |
| Spreadsheet and slide input | Not built |  |  |
| Link input | Partly built | `ui/ai/SmartLinks.kt` |  |
| Memory controls | Built, no dedicated test | `ui/platform/AiExtras.kt` |  |
| Free model routing | Built and tested | `core/platform/PlatformLogic.kt`, test `platform-test` |  |
| Model Lab and second opinions | Built, no dedicated test | `ui/platform/AiExtras.kt` |  |
| Usage limits | Built, no dedicated test | `core/ai/AiLimiter.kt` |  |
| Specialist agents and hub | Built and tested | `core/agent/AgentHub.kt`, test `agent-test` |  |
| Shared tool registry | Partly built | `core/agent/AgentLogic.kt` | Agents registered; actions are not |
| Browser agent that resumes | Partly built | `ui/browser/BrowserAgentPanel.kt` | Does not survive restart; older branch has part of it |
| Task centre | Built and tested | `core/agent/AgentLogic.kt`, test `agent-test` |  |
| Connected apps | Built, no dedicated test | `ui/platform/ConnectorsScreen.kt` |  |
| Research with sources | Conditional | `ui/platform/LifeScreens.kt` | Web search is off: no verified free route |
| Hindi and other languages | Partly built | `core/theme/Lang.kt` | Interface strings partly translated |
| Daily suggestions | Built and tested | `ui/home/HomeBrief.kt`, test `brief-test` |  |
| Capture from share menu | Built and tested | `ui/platform/CaptureRules.kt`, test `capture-test` |  |
| Clipboard capture | Partly built | `ui/ai/SmartLinks.kt` |  |
| Action receipts and undo | Partly built | `ui/ai/AiAudit.kt` | Expense receipts on build371 |
| Assistant asks follow-up choices | Partly built | `ui/platform/AgentRouting.kt` |  |
| Job duplicate and price re-approval checks | Partly built | `core/agent/AgentLogic.kt` | Job duplicates done; price re-approval missing |
| Unsafe-instruction protection | Built, no dedicated test | `ui/ai/UniversalChat.kt` |  |
| Live voice and task progress | Not built |  |  |

### 2.5 Premium design

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Design tokens and shared components | Built, no dedicated test | `core/theme/DesignSystem.kt` |  |
| Light, Dark and Follow phone | Built, no dedicated test | `ui/home/AppearanceScreen.kt` |  |
| Premium redesign previews | Not built |  | Your approval needed before roll-out |
| Compact Home | Partly built | `ui/home/HomeScreen.kt` | Redesign pending |
| Smart Inbox | Partly built | `ui/home/NotificationCentre.kt` | Grouped list; no actions in place |
| Quick Add | Partly built | `ui/home/HomeScreen.kt` | Shortcuts, not one smart form |
| Canonical navigation and four tabs | Built on a branch, not merged | branch `codex/navigation-entrypoint-audit` |  |
| Eight workspaces | Partly built | `ui/hub/Hubs.kt` |  |
| Settings in twelve sections | Built on a branch, not merged | branch `codex/settings-twelve-sections` |  |
| Smart forms | Partly built | `ui/common/Fields.kt` |  |
| Saved views | Not built |  |  |
| Contextual modes | Not built |  |  |
| Smart Dock | Built and tested | `ui/home/SmartDock.kt`, test `nav-test` |  |
| Universal search | Built and tested | `core/search/SearchIndex.kt`, test `search-test` |  |
| Money redesign | Partly built | `ui/money/FinanceHome.kt` |  |
| Health redesign | Partly built | `ui/health/HealthScreen.kt` |  |
| Life and Family redesign | Partly built | `ui/hub/Hubs.kt` |  |
| Assistant and chat redesign | Partly built | `ui/ai/AiGlass.kt` |  |
| Large text and screen reader pass | Partly built | `core/theme/Theme.kt` |  |
| Automatic visual checks | Not built |  |  |
| In-app Live Island | Not built |  |  |
| Android 16 live updates | Not built |  |  |

### 2.6 Family and communication

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Roles and section access | Built and tested | `family/Permissions.kt`, test `perms-test` |  |
| QR invitations | Built, no dedicated test | `ui/common/InviteQr.kt` |  |
| Guardian approvals | Built and tested | `core/platform/PlatformLogic.kt`, test `platform-test` |  |
| Private, family and group chat | Built and tested | `data/remote/ChatRepository.kt`, test `chat-test` |  |
| Photos, camera and voice notes | Built, no dedicated test | `ui/chat/ChatAttachments.kt` |  |
| GIF, emoji and stickers | Built and tested | `core/chat/Stickers.kt`, test `chat-test` |  |
| Reply, forward, edit, delete, pin, react | Built, no dedicated test | `ui/chat/ChatScreens.kt` |  |
| Read receipts | Partly built | `data/remote/ChatRepository.kt` |  |
| Message search and drafts | Built, no dedicated test | `ui/chat/ChatScreens.kt` |  |
| Polls | Built, no dedicated test | `ui/chat/ChatScreens.kt` |  |
| Disappearing messages | Built and tested | `core/chat/Disappearing.kt`, test `agent-test` |  |
| Voice and video calls | Built and tested | `calling/CallManager.kt`, test `call-test` | Beta; two-phone test pending |
| Group calls | Built and tested | `calling/GroupCallMath.kt`, test `call-test` |  |
| Picture-in-picture | Built, no dedicated test | `MainActivity.kt` |  |
| Android phone-app call controls | Not built |  |  |
| Opt-in chat translation, replies, summaries | Partly built | `ui/chat/ChatScreens.kt` |  |
| End-to-end encryption and key recovery | Not built |  | Review first |
| Albums and memories | Built and tested | `family/MemoryMath.kt`, test `memory-test` |  |
| SOS | Built and tested | `safety/SafetyLogic.kt`, test `safety-test` |  |
| Emergency plans | Partly built | `ui/modules/ModuleDefs.kt` |  |
| Live location with consent | Built, no dedicated test | `safety/LocationShare.kt` |  |
| Arrival check-in | Built, no dedicated test | `ui/sos/SafetyScreen.kt` |  |
| Privacy centre | Partly built | `ui/platform/PlatformScreens.kt` | No sessions or export |
| Emergency stop and activity log | Built and tested | `core/platform/Platform.kt`, test `platform-test` |  |
| Temporary caregivers and ownership change | Partly built | `data/remote/AuthRepository.kt` | Ownership checked before deletion; no temporary caregivers |
| Family responsibilities | Partly built | `ui/modules/ModuleDefs.kt` |  |

### 2.7 Daily life

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Calendar | Built and tested | `ui/family/Phase2Screens.kt`, test `phase2-test` |  |
| Birthdays and occasions | Built and tested | `family/OccasionProjection.kt`, test `occasion-test` |  |
| Tasks | Built, no dedicated test | `ui/modules/ModuleScreen.kt` |  |
| Subtasks and dependencies | Partly built | `ui/modules/SuperModules.kt` | Text only, in projects |
| Reminders | Built and tested | `work/ReminderRules.kt`, test `reminder-test` |  |
| Repeating-reminder editing | Partly built | `work/RecurrenceEdit.kt` | Engine tested; screen missing |
| Habits | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Goals | Built, no dedicated test | `ui/modules/SuperModules.kt` |  |
| Focus | Partly built | `core/platform/PlannerFocusStore.kt` | Focus list; no focus timer |
| Smart Day planner | Built and tested | `ui/tools/PlannerScreen.kt`, test `planner-test` |  |
| Journal and mood | Not built |  |  |
| Voice reflections | Not built |  |  |
| Life timeline | Built and tested | `family/Timeline.kt`, test `phase1-test` |  |
| Notes and knowledge | Built, no dedicated test | `ui/modules/SuperModules.kt` |  |
| Saved articles | Not built |  |  |
| Documents and expiry | Built and tested | `family/DocExpiry.kt`, test `phase1-test` |  |
| On-phone text recognition (OCR) | Not built |  |  |
| Collections and related records | Partly built | `ui/modules/ModuleScreen.kt` |  |
| Home inventory and warranties | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Shopping lists | Built and tested | `ui/family/Phase2Screens.kt`, test `phase2-test` |  |
| Saved products, orders and returns | Built, no dedicated test | `ui/modules/SuperModules.kt` |  |
| Maintenance and property | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Utility bills | Partly built | `family/Phase4Logic.kt` |  |
| Meal planner | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Pets | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Trips and planner | Built and tested | `core/agent/AgentLogic.kt`, test `agent-test` |  |
| Travel wallet and offline itinerary | Partly built | `ui/modules/ModuleDefs.kt` | Text fields only |
| Packing lists | Partly built | `ui/modules/ModuleDefs.kt` |  |
| Flight, train, bus, hotel, cab hand-offs | Built, no dedicated test | `ui/browser/ServicesScreen.kt` |  |
| Live flight or train status | Conditional |  | No free data source verified |
| Vehicles, RC, PUC, insurance | Built, no dedicated test | `ui/modules/ModuleDefs.kt` |  |
| Fuel, mileage and running cost | Not built |  |  |
| Parking | Partly built | `ui/modules/SuperModules.kt` |  |
| Jobs and application tracker | Built and tested | `core/agent/AgentLogic.kt`, test `agent-test` |  |
| Resume, ATS and interview help | Partly built | `core/agent/AgentHub.kt` | Prompt only |
| Study planner and flashcards | Built, no dedicated test | `ui/platform/LifeScreens.kt` |  |
| Quizzes and coding practice | Partly built | `core/agent/AgentHub.kt` | Prompt only |
| Meeting notes | Built, no dedicated test | `ui/modules/SuperModules.kt` |  |
| Record templates | Not built |  |  |
| Live timers and journeys | Not built |  |  |

### 2.8 Tools and automation

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Home-screen widgets | Built, no dedicated test | `widget/HomeWidgets.kt` | Three widgets |
| Smart Stack and widget studio | Not built |  |  |
| App shortcuts | Partly built | `MainActivity.kt` | SOS only, in res/xml/shortcuts.xml |
| Quick Settings tiles | Partly built | `safety/SosTileService.kt` | SOS only |
| Charging and StandBy view | Not built |  |  |
| Guided feature tour | Partly built | `onboarding/OnboardingUi.kt` | First-run only |
| Word, Excel and PowerPoint export | Partly built | `ui/screens/FinanceReportExporter.kt` | PDF and CSV only |
| Photo and media editing | Not built |  | Web only |
| Browser tabs, private, history, bookmarks | Built, no dedicated test | `ui/browser/BrowserScreen.kt` |  |
| Downloads | Partly built | `ui/browser/BrowserScreen.kt` | No pause or resume |
| Site permissions and clear data | Built, no dedicated test | `ui/browser/BrowserScreen.kt` |  |
| Tab groups and speed dial | Partly built | `ui/browser/BrowserScreen.kt` |  |
| Reader view | Not built |  |  |
| Tracker blocking | Not built |  |  |
| Page translation | Not built |  |  |
| Calculator, converter, clock, timer, alarm | Built, no dedicated test | `ui/tools/ToolsScreens.kt` |  |
| Compass, torch, QR, scanner | Built, no dedicated test | `ui/tools/ToolsScreens.kt` |  |
| Weather, device and network | Built, no dedicated test | `ui/tools/ToolsScreens.kt` |  |
| Voice notes and translator | Built, no dedicated test | `ui/tools/ToolsScreens.kt` |  |
| Default assistant role | Not built |  |  |
| Optional keyboard | Not built |  |  |
| Service hand-offs | Built, no dedicated test | `ui/browser/ServicesScreen.kt` |  |
| Automations | Partly built | `core/platform/PlatformLogic.kt` | Run only while the app is open; stored on one phone |
| Automation templates and limits | Built and tested | `core/platform/PlatformLogic.kt`, test `platform-test` |  |
| Automation history | Partly built | `core/platform/Platform.kt` |  |
| Automation conflict prevention | Not built |  |  |
| Extension contract | Partly built | `core/platform/Plugins.kt` | Built-in only |

### 2.9 Final acceptance

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Route reachability crawl | Built and tested | `ui/ExtraRoutes.kt`, test `android-qa` |  |
| Signed in-place upgrade check | Built and tested | `update/UpdateMath.kt`, test `update-test` |  |
| Full acceptance suite on one final build | Not built |  | Needs all 2.x |
| Phone maker compatibility matrix | Not built |  |  |
| Your phone acceptance | Not built |  | No build accepted yet |

### 3.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Web app and installable PWA | Built, no dedicated test | `app.js` | Large app already live |
| Shared data and calculation contracts | Partly built | `record-catalog.mjs` | Checked for medicines and loans only |

### 3.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Money parity | Partly built | `app.js` |  |
| Health and medicine parity | Partly built | `health-tools.mjs` |  |
| Assistant parity | Partly built | `ai-stream.mjs` |  |
| Life and family parity | Partly built | `app.js` |  |

### 3.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Responsive layouts and keyboard | Partly built | `app.js` |  |
| Tablet, foldable and split-pane chat | Not built |  |  |

### 3.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Sync and offline on web | Partly built | `sw.js` |  |
| Draft and task continuity | Not built |  |  |
| Activity panel and clipboard hand-off | Not built |  |  |

### 3.4

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Browser and install acceptance | Partly built | `sw.js` |  |
| Shared-computer privacy and session controls | Not built |  |  |

### 4.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Model evaluation and context contracts | Partly built | `core/agent/AgentLogic.kt` |  |
| Typed tools with safe concurrency | Not built |  |  |

### 4.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Permission-aware knowledge graph | Not built |  |  |
| Local semantic index | Not built |  |  |
| Advanced editable memory | Partly built | `ui/platform/AiExtras.kt` |  |

### 4.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Twelve specialist groups | Partly built | `core/agent/AgentHub.kt` | Several are prompts only |
| Coordinated multi-agent tasks | Partly built | `core/agent/AgentLogic.kt` | Trips only |
| Verified outcomes and duplicate prevention | Not built |  |  |

### 4.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Proactive companion | Partly built | `core/agent/TaskSuggester.kt` |  |
| Scheduled briefs | Partly built | `work/MorningBriefWorker.kt` |  |

### 4.4

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Workflow versions and dependencies | Not built |  |  |
| Safe simulation and recovery | Not built |  |  |

### 4.5

| Feature | State | Evidence | Gap |
|---|---|---|---|
| On-phone AI models | Conditional |  | Phone support and free licence |
| Prediction with explanations | Not built |  |  |

### 5.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Common files, versions and collaboration | Not built |  |  |

### 5.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Word, Excel, PowerPoint and PDF editing | Not built |  | Export of meeting notes exists on web |
| Formulas, charts and report builder | Not built |  |  |

### 5.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Project dashboards and research notes | Partly built | `ui/modules/SuperModules.kt` |  |
| Consented meeting transcripts | Not built |  |  |

### 5.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Tutors, exams and languages | Not built |  |  |
| Creative writing and photo editing | Partly built | `app.js` | Web photo tools only |
| Free image, audio and video creation | Conditional |  | No verified free provider |

### 5.4

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Code workspace and GitHub review | Not built |  | Read-only GitHub connection exists |
| Isolated code execution | Conditional |  | Security review |

### 5.5

| Feature | State | Evidence | Gap |
|---|---|---|---|
| App, site and form builders | Not built |  |  |
| Agent, skill, theme and widget builders | Not built |  |  |

### 6.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Linked life records | Not built |  |  |

### 6.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Encrypted document vault | Partly built | `ui/modules/ModuleDefs.kt` | Private records; no separate encryption |
| Vault expiry and access review | Partly built | `family/DocExpiry.kt` |  |

### 6.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Family tree and history | Not built |  |  |
| Elder care | Not built |  |  |

### 6.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| What-if scenarios | Partly built | `money/LoanPrepay.kt` | Loans only |

### 6.4

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Universal life commands | Not built |  |  |
| Emergency access and digital legacy | Not built |  |  |

### 7.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Device registry and trust | Not built |  |  |

### 7.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Wear OS app and tiles | Conditional |  | Needs a watch to test |
| Watch, ring and workout file import | Conditional |  |  |

### 7.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Smart home (Matter, MQTT) | Conditional |  | Needs devices |
| OBD-II and Android Auto | Conditional |  | Needs a car and platform approval |
| Opt-in place triggers | Not built |  |  |

### 7.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| TV, speaker and glasses | Conditional |  | Needs devices |
| iOS Live Activities | Conditional |  | Needs separate approval and a paid Apple account |

### 7.4

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Local device network and hub | Conditional |  |  |

### 8.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Separate work space and access rules | Conditional |  | Employer authorisation |

### 8.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Operations and CRM | Conditional |  | Employer authorisation |
| Insurance service and claims workflow | Conditional |  | Employer authorisation |

### 8.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| HR, attendance and invoices | Conditional |  | Employer authorisation |
| MIS and KPI dashboards | Conditional |  | Employer authorisation |

### 8.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| SOPs, approvals and audits | Conditional |  | Employer authorisation |

### 9.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Extension sandbox and permissions | Partly built | `core/platform/Plugins.kt` | Built-in manifests only |

### 9.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Reusable mini apps, agents and templates | Not built |  |  |

### 9.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Developer kit and signed plugins | Not built |  |  |
| MCP tools with per-call approval | Not built |  |  |

### 9.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Private marketplace | Not built |  |  |

### 10.0

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Unified operating layer | Not built |  |  |

### 10.1

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Natural commands and dynamic interfaces | Partly built | `ui/ai/AppCommands.kt` | Basic app commands |
| Collaborative agents | Not built |  |  |

### 10.2

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Trusted-device continuity | Not built |  |  |
| Unified automation across devices | Not built |  |  |

### 10.3

| Feature | State | Evidence | Gap |
|---|---|---|---|
| Monitored improvement and recovery | Not built |  |  |
| Central autonomy controls | Partly built | `core/platform/Platform.kt` | Emergency stop only |
