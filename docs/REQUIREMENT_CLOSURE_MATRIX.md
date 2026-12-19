# Canonical requirement closure matrix

Status: 19 Dec 2026. One matrix for every version (v2.1 to v10). It adds acceptance detail under the **existing** 9 families, 48 milestones and 12 engines. It creates no new milestone, family or engine. The detailed v2.1/v2.2 rows with QA references stay in `docs/V21_V22_CLOSURE_AUDIT.md`; this file is the roll-up and the home for v2.3 onwards.

## Lifecycle states (a requirement moves one step at a time)

planned, designed, developed (code written), integrated (merged to main), tested (automated evidence at the stated level), released (in a published build), accepted (owner or QA physical acceptance), closed (accepted and no open defect). Evidence levels are named every time: local, source, unit, CI, emulator, physical device.

## Fields kept per requirement

Requirement ID, milestone, priority, source, owner, dependencies, user journey, implementation, acceptance criteria, evidence, released build, remaining gap, next action. In this file the journey and acceptance criteria share one column, source is the owner direction of 19 Dec 2026 unless stated, owner is Primary Claude unless stated (QA owns the acceptance evidence), and released build is left out of the rows: the 19 Dec work is not in a published build, and builds 345 to 366 have no physical-device acceptance. Priority is P0 for data integrity, security and money accuracy (v2.1, v2.2, v2.3 medicine safety) and P1 or lower elsewhere.

## Classification

- **existing**: already built; only acceptance evidence is missing.
- **existing-extended**: a base exists; acceptance detail is added.
- **new**: nothing exists; genuine missing functionality.

Missing functionality and missing acceptance evidence are counted apart.

## Android evidence review, 19 December 2026

These tags describe the 57 listed journeys. The 48 milestones remain tracked separately. A verified journey requires current Android acceptance evidence. Partial includes source, staged work or limited tests. Missing means the matrix identifies an unmet workflow. Conditional identifies a platform, provider, hardware or scope dependency. Not yet tested means evidence is insufficient to judge coverage. Preserve the separate lifecycle state and historical evidence. No staging branch counts as a release.

## V2.1 Reliability and recovery

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-21-01 | Lost-phone recovery: sign in on a new phone and get every record back with no data loss | existing-extended | F21 recovery | Partial: backup/restore exists; no lost-phone walkthrough | designed | partial | RestorePlan exists. Rehearse lost-phone recovery with synthetic family and private data. |
| RQ-21-02 | Remote session revocation: sign out a lost device from another | new | Auth, Firestore rules | None | planned | conditional | Verify zero-cost account revocation support and propagation to offline clients. |
| RQ-21-03 | New-device migration verification: counts and checksums match old vs new | new | RQ-21-01 | None | planned | missing | Compare manifest counts and integrity on two synthetic installations. |
| RQ-21-04 | Failed-sync dashboard: what is waiting, what failed, retry | existing-extended | Sync engine | Partial: sync status exists | designed | partial | SyncBadge and SyncStatus need per-record failure and retry evidence. |
| RQ-21-05 | Backup integrity: verify a backup restores before relying on it | existing-extended | Backup | Partial: restore tested in CI | developed | partial | Verify corrupted and incomplete synthetic archives are rejected before replacement. |
| RQ-21-06 | Deleted-record recovery (trash) for every module | existing-extended | F21-07/08/09 | Partial: finance deletes undo only | designed | partial | Verify restore, permanent removal and access revocation in every module. |
| RQ-21-07 | Storage health: space, cache size, cleanup advice | new | None | None | planned | missing | Add local storage usage and non-destructive cleanup guidance. |
| RQ-21-08 | Interrupted upgrade safety: a half-finished update never loses data | existing-extended | upgrade-check CI | Upgrade checks 34/344/sms in CI | tested | partial | Repeat interrupted update and rollback checks on the signed candidate. |
| RQ-21-09 | Notification diagnostics: why a reminder did not fire | existing-extended | NotificationDiagnostics | Implemented (battery line added Build 367) | integrated | partial | Settings and channel diagnostics staged at fb2012e4. N-CH-3 and audible delivery remain open. |
| RQ-21-10 | Emergency feature disablement: switch a broken feature off without a release | new | Feature flags (none today) | None | planned | missing | Design safe feature disablement with offline defaults. |

## V2.2 Money accuracy

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-22-01 | Loan accounting: prepayment, closing payment, reversal, partial payment, closure state (QA LOAN-1/2/3) | existing-extended | Ledger.loanStatus | LoanLedgerTest 18/18; recording screen on loan card (source only, not compiled here) | tested | partial | See CODEX_369_INDEPENDENT_REVIEW_2026-12-19. Hold on mixed versions, rules and bank linking. |
| RQ-22-02 | Foreign currency: manual entry, original amount and currency (QA FX-1) | existing-extended | ForeignMoney, finance form | ForeignMoneyTest 21/21; form fields (source only) | tested | partial | Verify round-trip manual entry and editing on Android. |
| RQ-22-03 | Exchange rate amount, date and source, entered by the person, never guessed (FX-2) | new | RQ-22-02 | ForeignMoneyTest | tested | partial | Check manual source, effective date and settlement rounding on device. |
| RQ-22-04 | Missing-rupee review clears once the amount is entered (FX-3) | existing-extended | RQ-22-02 | ForeignMoneyTest incl. stored-document checks (FX-3b: removed fields now deleted in Firestore); not compiled or run on a device yet | developed | partial | Confirm the missing-INR queue clears after a server-acknowledged edit. |
| RQ-22-05 | Per-currency reporting and settlement view (FX-4) | new | RQ-22-02 | FxReportScreen.kt, ExtraRoutes.kt and ForeignMoney.report | developed | partial | Exercise fx_report totals, pending settlements, refunds and CSV privacy. |
| RQ-22-06 | Interest rate change on a floating loan | new | RQ-22-01 | None | planned | missing | Add effective dates and preserve prior payment history. |
| RQ-22-07 | Statements and card fees; refunds and disputes | existing-extended | Card engine | Partial | designed | partial | StatementImportScreen exists. Check fees, disputes and atomic refunds against account balances. |
| RQ-22-08 | Investments, insurance claims against a policy, taxation records | existing-extended | Investments.kt | Partial; policy claims missing | designed | partial | Confirm policy-to-claim linkage and agreed tax boundaries before implementation. |
| RQ-22-09 | Reconciliation and report accuracy (AUD-1/2/3: Year review, reimbursement, lending, sinking funds) | existing | QaMoneyPlansPropertyTest 23/23 | QA-verified at 5c597411, ea11645c; evidence preserved | tested | partial | Retain historical QA evidence and repeat against the changed ledger. |

## V2.3 Health

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-23-01 | Medicine strength vs quantity, batches, expiry | existing-extended | MedicineLedger | Ledger and units 83/83 local; batches and expiry missing | developed | partial | Review d64b9899 course history separately. Batches and expiry remain open. |
| RQ-23-02 | Exact unit conversion L/mL, g/mg; never incompatible without confirmation (M-3) | existing | Units in InventoryEngine | MedicineLedgerTest | tested | partial | Verify incompatible units, explicit confirmation and history after editing. |
| RQ-23-03 | Caregiver administration and duplicate-administration protection | existing-extended | markedBy, ledger ids | Two-phone dedupe tested | tested | partial | Recheck caregiver permissions, simultaneous offline entries and replay. |
| RQ-23-04 | Temporary schedules; travel and time-zone changes | new | Medicine schedule | None | planned | not yet tested | Audit MedicineSchedule across travel, time zones and temporary changes. |
| RQ-23-05 | Prescription history; lab reference ranges | new | None | None | planned | missing | Cover prescription revisions and lab-specific ranges without medical advice. |
| RQ-23-06 | Health-data consent, professional review, stated safety limits (no diagnosis or dosing advice) | existing-extended | Section 8 rule | Rule in force | designed | partial | Prove consent withdrawal and safety messaging across health flows. |
| RQ-23-07 | Narrow web compatibility WEB-1/2/4/6 plus WEB-3/5 interop | existing | web/health-tools.mjs | Node tests 19/19; browser tests need CI | tested | partial | Mandatory compatibility only. Check preserved Android records after cross-client edits. |

## V2.4 Assistant and browser

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-24-01 | In-chat browser with private manual takeover and resumable sessions (source already has a browser with private tabs and an agent panel with Pause, Resume and Take over; this row covers the missing resumable sessions and safety controls) | existing-extended | Browser engine; safety controls (2.4) before any agent action | Existing browser and agent panel (source, not yet device-verified) | planned | conditional | BrowserSessions and BrowserAgentPanel exist. Verify safe resumption and private handoff before enabling. |
| RQ-24-02 | Interactive questions from the assistant | existing-extended | Task centre | Partial | designed | partial | Check correction, cancellation and returning from follow-up questions. |
| RQ-24-03 | Job-application deduplication; booking price reapproval | new | RQ-24-01 | None | planned | missing | Check duplicate applications and reconfirm changed booking totals before execution. |
| RQ-24-04 | Action receipts and uncertain-outcome handling | new | Typed events (none) | None | planned | partial | AiAudit and f1c1c78 contact acknowledgement cover part of this. Test uncertain outcomes and receipts. |
| RQ-24-05 | Website-instruction safety and task-specific permissions | existing-extended | Instruction boundary | Partial | designed | partial | Verify permission boundaries and safe handling of untrusted content. |

## V2.5 Premium design

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-25-01 | All-route inventory and redesigned canonical hierarchy: one discovery parent per feature, direct subcategories in main category; no nested/repeated full directory; Money first, transaction details and all pages audited; preserve real contextual actions, legacy deep links, permissions, Back and search; five-vs-four evaluation after previews | existing-extended | UI-01..09, A04/A05/A11 | Initial source overlap inventory; see master blueprint navigation simplification; implementation and screen/route acceptance pending | planned | partial | 93 direct routes in the 203-route inventory. Render each journey and remove repeated directories. |
| RQ-25-02 | Category styling; dedicated Settings (12 sections) and Notifications | existing-extended | SettingsScreen, NotificationDiagnostics | Partial Android search and system handoff, local SettingsSearchTest. See NAVIGATION_REDESIGN_FIRST_SLICE. Full structure, rendered checks and N-CH-3 open | developed (partial) | partial | See NAVIGATION_REDESIGN_FIRST_SLICE. Label fixes at 2107d7a. Twelve sections and alert acceptance remain open. |
| RQ-25-03 | Large fonts, small screens, regional-language layouts | new | A11y suites | None | planned | not yet tested | Run large text, narrow screens, landscape and regional-language rendering. |
| RQ-25-04 | Visual regression and accessibility checks | existing-extended | QA matrix | Contrast/keyboard suites exist | designed | partial | Add candidate screenshots and TalkBack results for each changed route. |
| RQ-25-05 | Privacy-preserving widgets | existing-extended | AccountScope | HomeWidgets.kt and WidgetPrivacy.kt, source only | developed | partial | Verify launcher refresh after account and family changes, sign-out and restart. |

## V2.6 to V2.9 Family, life, automation

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-26-01 | Temporary caregivers; ownership transitions; household lifecycle | new | Roles | None | planned | missing | Exercise temporary access expiry and ownership succession. |
| RQ-26-02 | Travel disruptions; automation conflict prevention | new | Automation engine | None | planned | missing | Define conflict resolution for disrupted journeys and simultaneous rules. |
| RQ-26-03 | Recovery and cross-manufacturer compatibility matrix (replaces any OnePlus-only assumption; owner device evidence kept) | existing-extended | Notification diagnostics | OnePlus owner evidence only | designed | conditional | Requires multiple Android manufacturers and physical notification evidence. |

## V3 Web parity and clients

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-30-01 | Cross-client transactional compatibility; schema compatibility; concurrent editing | existing-extended | Web transactions (WEB-5) | Partial | designed | partial | Limit current work to shared-data safety. See 2af1bc9 and outstanding mixed-version checks. |
| RQ-30-02 | Browser session controls; shared-computer privacy; offline recovery | new | None | None | planned | conditional | Browser-only work deferred by Android-first scope. |

## V4 AI agents

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-40-01 | Execution budgets, permission boundaries, agent conflict resolution | existing-extended | Orchestrator | Partial | designed | partial | Verify execution limits and permission conflicts across simultaneous actions. |
| RQ-40-02 | Memory correction; provider failure recovery | existing-extended | AI memory | Partial | designed | partial | Check user correction, removal and fallback during provider outages. |
| RQ-40-03 | Duplicate action prevention; verified outcomes | new | RQ-24-04 | None | planned | partial | AiRetryTest and contact preview checks cover only selected actions. Verify retries after interruption. |

## V5 Documents

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-50-01 | Document fidelity, spreadsheet formula preservation, large files | existing-extended | Office tools | Partial | designed | partial | Check fidelity and memory limits with synthetic large files. |
| RQ-50-02 | Collaboration conflicts, template versioning, approval, recovery, sandboxed execution | new | None | None | planned | missing | Test concurrent approval, isolated execution and recovery. |

## V6 Trust and succession

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-60-01 | Trusted contacts, emergency access, revocation | existing-extended | SOS | Partial | designed | partial | SafetyStore and emergency card checks cover privacy. Verify access expiry and revocation. |
| RQ-60-02 | Digital inheritance, ownership succession, incapacity, transparent simulations | new | None | None | planned | missing | Define a transparent simulation without transferring real assets. |

## V7 Devices and sensors

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-70-01 | Device loss, secure re-pairing, ownership transfer | new | RQ-21-02 | None | planned | conditional | Requires supported hardware and a test pairing environment. |
| RQ-70-02 | Sensor deduplication, battery impact, stale-state warnings, sensitive physical-action confirmation | new | None | None | planned | conditional | Requires device measurements, offline sensor data and physical confirmations. |

## V8 Professional workspace

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-80-01 | Authorised professional workspace with strict personal/business separation | new | None | None | planned | conditional | Requires approved professional scope and isolated synthetic accounts. |
| RQ-80-02 | Insurance and customer-service workflows: grievances, claims, SLAs, quality | new | RQ-80-01 | None | planned | missing | Define claim and grievance timelines and evidence retention. |
| RQ-80-03 | Workforce planning, maker-checker, offboarding, audit | new | RQ-80-01 | None | planned | missing | Verify dual approval, audit and access removal during offboarding. |

## V9 Extensions

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-90-01 | Extension permission changes, signed publishers, rollback, isolation, uninstall cleanup | new | None | None | planned | partial | Plugins exists. Verify publisher trust, isolation, rollback and cleanup. |
| RQ-90-02 | Dependency health; emergency revocation | new | RQ-21-10 | None | planned | missing | Map extension dependencies and revocation to RQ-21-10. |

## V10 Autonomy control

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State | Android evidence | Gap or next check |
|---|---|---|---|---|---|---|---|
| RQ-100-01 | Central autonomy controls; global automation pause | new | RQ-21-10 | None | planned | missing | Require working global pause before enabling autonomous operations. |
| RQ-100-02 | Cross-device deduplication, portability, explainability, provider discontinuation, recovery | new | None | None | planned | not yet tested | Verify portability and recovery across devices and provider loss. |

## Counts (from the rows above, nothing estimated)

Requirements listed: 57. By state: planned 27, designed 15, developed 6 (including partial development), integrated 1, tested 8, released 0, accepted 0, closed 0.

By class: existing 3, existing-extended 27, new 27.

Android evidence across the listed requirements: 0 verified end to end, 33 partial, 14 missing, 7 conditional and 3 not yet tested.

Accepted or closed: 0. Released by this matrix's own definition (new work in a published build): 0. "Tested" means automated evidence at source or unit level only (QaMoneyPlansPropertyTest ran in CI; the others ran locally). No row has physical-device acceptance. These rows are the owner's direction for v2.3 onwards; each family's remaining requirements are added under the same IDs as they are audited, so the count is a floor, not the total.

## External dependencies, free capabilities and conditional feasibility

- Cost stays zero. Free capabilities in use: Firebase free tier, Gemini free tier, ECB rates via Frankfurter (not yet used for transactions; the person enters rates today), GitHub Actions.
- Needs conditional feasibility approval before building: in-app browser takeover (RQ-24-01), remote session revocation beyond the free auth quota (RQ-21-02), anything needing a paid push, SMS or storage tier, sensor and wearable integration (v7), signed extension publishers (v9).
- Needs the owner: card rewards (manual or computed), insurance claims against a policy, tax record scope, foreign rate approach (entered per transaction, or optional ECB), multi-currency reporting scope.

## Release sequence and realistic rollout

1. **Historical Build 367 scope**: medicine ledger and units, WEB-1..6, loan prepayment and closure, foreign-currency entry, forecast, split and workout fixes.
2. **Corrective batch after 367**: owner and QA findings from acceptance, RQ-22-05 report verification, RQ-22-06..08.
3. **v2.1 closure (RQ-21-01..10)** in parallel with v2.3 health, then v2.4 and v2.5 previews. v3 onwards follow the owner's order.
No dates are promised. Each step ships only after exact-head review, the release gates and physical acceptance of the steps before it. The earlier rollout estimates recorded locally stay the planning basis.
