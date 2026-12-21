# Roadmap reconciliation — 19 Dec 2026

Reconciles the canonical blueprint ([SARAH_AI_VERSION_ROADMAP.md](SARAH_AI_VERSION_ROADMAP.md)), the tracker ([ROADMAP_TRACKER.md](ROADMAP_TRACKER.md)), the Health addendum ([HEALTH_INTELLIGENCE_ROADMAP_ADDENDUM.md](HEALTH_INTELLIGENCE_ROADMAP_ADDENDUM.md)), the medicine specification ([MEDICINE_MANAGEMENT_REDESIGN.md](MEDICINE_MANAGEMENT_REDESIGN.md)) and the owner approvals on #172 (18 Dec: health addendum 7831778925, version-specific refinements 7831935388, release strategy 7832109501). **No new milestone, engine or version family is added.** Anything below that is future scope is marked *planned* and is **not part of the current release**.

Evidence levels are never merged: **source**, **unit** (local JVM), **CI**, **emulator**, **physical device**. Nothing in this file is claimed released or physically verified unless it says so.

## The nine version families and 48 milestones

| Family | Milestones | State |
|---|---|---|
| v2 Android | 2.1 – 2.9 | Active. 2.1 foundation, 2.2 money, 2.3 health (medicine redesign in this batch), 2.4–2.8 partial, 2.9 final acceptance not started |
| v3 Web | 3.0 – 3.4 | Planned; starts only after 2.9 owner acceptance. Android-only rule applies until then |
| v4 Intelligence | 4.0 – 4.5 | Planned; reuses the 2.4 assistant, routing and approval contracts |
| v5 Workspace | 5.0 – 5.5 | Planned |
| v6 Digital Life | 6.0 – 6.4 | Planned; 6.1 Secure Digital Vault is the home of medical documents |
| v7 Devices | 7.0 – 7.4 | Planned / conditional (feasibility, owner authorisation, zero cost) |
| v8 Professional | 8.0 – 8.3 | Planned; needs an approved use case and employer authorisation |
| v9 Extensions | 9.0 – 9.3 | Planned |
| v10 Operating layer | 10.0 – 10.3 | Planned; needs mature earlier milestones |

Release policy (approved 18 Dec): one consolidated public acceptance release per family, with verified hotfixes as the exception. Builds 345–366 were published before this policy; they stay valid and tags are never renamed.

## Future Health requirements, placed under existing milestones

All rows are **planned, outside the current release**, and share these binding rules: no diagnosis, no autonomous medicine or dose changes, no test orders, no unsafe dietary advice, no assurance that a combination is safe; recorded values distinguished from estimates, clinician instructions from AI suggestions, confirmed from extracted fields; explicit confirmation before extracted data becomes a record, reminder or plan; no health data leaves the phone for external processing without separate owner approval and a privacy/security review; zero added cost; Android first.

| Requirement | Home | Prerequisites and gates |
|---|---|---|
| Prescription and report uploads (photo, PDF, scan) with extraction | 6.1 Secure Digital Vault (storage, encryption, expiry); 2.7 documents and local OCR (capture) | On-device OCR first; every extracted field shown for confirmation; member identity check; original kept unchanged; retention and export authorisation; QA scope: OCR ambiguity, wrong member, offline retries |
| AI-assisted health explanations (plain-language report and trend explanation) | 2.4 Unified SARAH AI, using the Files & Search and Health specialist contracts | Source, date and uncertainty shown; says when clinician review is needed; urgent-care escalation only from verified guidance; no external egress of protected data; hallucination and unsafe-output tests |
| Medicine information (identity, side effects, interactions, allergy and duplicate-ingredient flags) | 2.3 Health with 2.4 | Authoritative, cited sources only; flags for pharmacist or clinician review; never "safe" assurance; never changes a dose, schedule or stock |
| Nutrition guidance (educational food and lifestyle information) | 2.3 nutrition and food diary with 2.4 | Educational only, known zero kept distinct from unknown; no personalised dietary prescription; unsafe-advice tests |
| Clinician-reviewed follow-up test suggestions | 2.3 with 2.7 reminders and appointments | Two classes kept apart: tests a clinician ordered (tracked as reminders) and AI "topics to discuss with your clinician" (never an order, never a reminder without confirmation); clinician-ready summary export |
| Appointments, follow-ups, discharge instructions, vaccines, family history, growth, elder care, pregnancy and chronic records | 2.3 with 2.7 and 6.2 Family Intelligence | Optional structured history; per-person scope and consent |
| ABHA/ABDM, connected devices | 7.1 Wearables (conditional) | Feasibility, owner authorisation, zero cost, privacy review |

## Medicine redesign: what this batch contains (source and unit evidence only)

Phases refer to the specification. Phase 1 (pure engines) was written by QA; phases 2–5 are implemented in this batch.

| Phase | Content | State |
|---|---|---|
| 1 | Inventory, schedule and migration engines | Done (QA), reviewed; reused unchanged |
| 2 | Per-time amount, unit, before/after food; frequency; status; as-needed; validation | Implemented in source; unit-tested (`MedicineLedgerTest`, 46 checks). Not yet built in CI, not emulator-tested |
| 3 | Event ledger for stock: take, undo, skip, refill, adjust with stable event ids; unit change starts a new count; history kept | Implemented and unit-tested (two phones offline, stale undo, 100 − 10 − 5 − 10 = 75 ml) |
| 4 | Reminders, today list, refill forecast and adherence read the same schedule (status, repeat pattern, quantities, skipped, schedule-change date) | Implemented in source; not yet compiled in CI |
| 5 | Web and import writers, backup/restore, caregiver rights | Not started: see open decisions |

Crosswalk of the QA matrix: H4, H8, H8b, H8c, H9, H10, H11, H12, H13 are addressed in source and unit tests; MEDENG-1 (stable take/undo references) is resolved by the ledger. The QA matrix test still reads the old `DoseRules` path and so still reports H8, H8b, H10, H11, H4 as findings; it should be pointed at `MedicineLedger` and `MedicineModel` (QA-owned file, to be agreed on #118). H14 and H15 are Web and blocked by the Android-only rule.

Older medicines keep working unchanged: an amount that was never entered counts as one unit per dose and the screen says so.

## Other reconciled items in this batch

| Item | Status |
|---|---|
| WK-1, WK-2, WK-3, WT-1 (Health v2.3) | Fixed in source; QA strict probe passes locally (unit) |
| FC-1 forecast with thin history | Fixed: no projection before day 7 without a complete earlier month; unit-tested |
| Valid splits refused | Found and fixed: 33.33% for three people (99.99 total) and shares written as "2x"; unit-tested |
| Notification sound diagnostics | Diagnostics screen released in 366; behaviour on real manufacturers still needs physical-device checks |
| CI | Per-section timing added to the smoke shards (measurement only). No saving is claimed until a run reports it; no gate or check removed |

## Open items and owner decisions

1. **H14 / H15 Web parity** for medicines (mark taken, stock, out-of-stock) needs browser changes, which the Android-only rule forbids until 3.x. Decision: keep deferred to 3.1 (recommended), or allow a narrow exception.
2. S4 legacy captures and the v2.7 recurrence UI: unchanged, still owner decisions.
3. Android 16 call check as a publish dependency: to be decided with the CI measurements.
4. Physical-device evidence for builds 345–366 and for this batch: pending the owner.

## Web compatibility of the medicine ledger (owner decision, 19 Dec)

Finding: the browser writes dose markers (`taken.<slot>`) and a plain `stock` number, never ledger events. Left alone, a browser "mark taken" or stock edit would have drifted the ledger-derived count (data-integrity risk, caught before release, not shipped).

Mitigation (Android only, web untouched, web write paths unchanged):
- `MedicineLedger` derives events from browser-style changes on records that already have a ledger: a taken marker with no event becomes a take, an unmark of a take becomes an undo, a changed stock number becomes an adjustment applied after the other events. Ids and times are deterministic, so every phone derives the same events; they are stored on the next write.
- A stale phone write is not mistaken for a browser change (this phone always writes `stockUsed.<slot>` with its marker).
- Markers older than the ledger start are ignored. Records without a ledger behave as before.
- Evidence: `MedicineLedgerTest` 57 checks pass locally (11 new web-interop checks). Not yet run on a device or against the real browser.
- Full web parity for H14/H15 stays under 3.1.

## QA WEB-1..6 reconciliation (19 Dec, source and local unit level)
Each phone dose marker now carries `markedBy.<slot>` (the event that wrote it) so a browser change can be told apart from a late phone write.
| Finding | Android result | Evidence | Remaining |
|---|---|---|---|
| WEB-1 negative stock | Ledger stock never below 0; web take at 0 becomes a short take; web's -1 number ignored | MedicineLedgerTest | Web still shows -1 until a phone write refreshes it (web display) |
| WEB-2 undo inflates | Undo restores only what that take deducted; a web +1 on a short dose is explained by the marker change, not applied as a count | MedicineLedgerTest | Web number briefly shows +1 |
| WEB-3 duplicates, lost updates | Web dose transaction re-reads and updates field-wise; phone and web doses on the same record both count once; late phone undo never undoes a newer take (MEDENG-1) | MedicineLedgerTest, web code read | Not run against real two-client Firestore |
| WEB-4 time reading | Android reads "08:00 20:00" as 08:20 under the legacy-until-reviewed rule (TIME-8); web reads no dose; "0800" is unreadable on Android | local probe | Needs a narrow web change (below) |
| WEB-5 field loss | Web edit goes through serialize + transaction with existing record merged, `assertUnchangedRecord` stops stale edits; new fields kept (`record-catalog.mjs` assertion) | node test + code read | Real browser edit not run |
| WEB-6 paused shown as active | Android never schedules or lists them. Web still lists and offers "taken" | source | Needs a narrow web change (below) |

**Narrow web changes requested (not made; need owner approval, all in `web/`)**
1. `web/health-tools.mjs medicineDoses`: skip records whose `status` is Paused, Discontinued or Archived and `frequency` As needed (WEB-6). Also hide them in `web/app.js:1919` list.
2. `web/health-tools.mjs:223`: floor the stock number at 0 and add one back on undo only when `stockUsed.<slot>` is not false (WEB-1/2 display).
3. `web/health-tools.mjs medicineTimes` and `record-catalog.mjs:529`: reject medicine times text that is not "HH:mm" separated by comma, semicolon, slash or newline (WEB-4).
Without them Android data stays correct; the web shows wrong numbers or an extra dose. Full web parity stays in v3.1.

Not yet verified: unit conversion (the engine never converts units; a unit change starts a new count; QA M-3 expects L to mL conversion, an open question for QA/owner), 1,000 take/undo drift, two-phone merge on a device.


## Corrections from QA roadmap review, pass 1 (applied)

1. **RQ-24-01** now says the source already has a browser with private tabs and an agent panel (Pause, Resume, Take over); the open work is resumable sessions and the safety controls.
2. **2.1 feature flags and typed events:** neither exists today (F21-08, F21-09 are partly implemented). 2.4 depends on both, so they are scheduled before any 2.4 agent action rather than listed as current 2.1 scope.
3. **Browser in 2.4 and 2.8:** the browser appears in both; its safety controls (approval, takeover, private-tab clearing, revocation) are a precondition of 2.4 agent actions and are tested again in 2.8 (see the v2.6 to v2.8 privacy table in SHARED_ACCEPTANCE_REQUIREMENTS.md).
4. **2.5 navigation:** the app already has four bar tabs and ten destinations. "Four proposed tabs" means the proposed regrouping of those destinations, evaluated after previews (five versus four tabs stays open). Explore is discovery, Dashboard is summary, List is find, Details is understand, Edit is change, Advanced is occasional, Settings is behaviour.
5. **2.9 device matrix:** RQ-26-03 replaces the OnePlus-only assumption with a cross-manufacturer matrix; OnePlus owner evidence is kept as one row, not the standard.
6. **RQ-22-04 (FX-3)** is `developed` until the FX-3b fix is compiled and verified.

## Update after Build 368 (19 Dec 2026, evening)

Implemented, tested and released in Build 368 (unit, source, CI and cloud emulator; **not physically verified**): loan prepayment and closing payments as one atomic record (principal, interest, charge split; date; paying account; per-operation id), closing and part payments after maturity, web loan accounting aligned with Android (WEB-7), LOAN-4 exact principal, H11b/c effective-dated medicine schedules, exact legacy medicine undo, Money features directory, FX report, one title per route.

Implemented and tested on branch `emi-split`, not yet released (Build 369 candidate): scheduled EMI breakdown, distinct principal / interest / fee / penalty / foreclosure charge / refundable excess / unallocated parts, partial EMI payments left unallocated, edits that keep the parts exact, bank-debit matching and unlinking with a choice when several debits fit, reverse and restore, refundable excess as money due back in net worth, account or card choice (searchable) apart from payment method.

Still open (owner list, in order): searchable category selector; remaining Money Overview and transaction-detail redesign with screen previews for owner acceptance; credit-card rewards, insurance claims and tax record screens (engines exist and are tested); v2.1/v2.2 closure (undo, drafts, feature flags, typed events); Health v2.3; shared premium UI foundations; QA pass 2 for 4.0-10.3. Roadmap checkboxes stay unticked until acceptance evidence exists.
