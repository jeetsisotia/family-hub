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

## V2.1 Reliability and recovery

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-21-01 | Lost-phone recovery: sign in on a new phone and get every record back with no data loss | existing-extended | F21 recovery | Partial: backup/restore exists; no lost-phone walkthrough | designed |
| RQ-21-02 | Remote session revocation: sign out a lost device from another | new | Auth, Firestore rules | None | planned |
| RQ-21-03 | New-device migration verification: counts and checksums match old vs new | new | RQ-21-01 | None | planned |
| RQ-21-04 | Failed-sync dashboard: what is waiting, what failed, retry | existing-extended | Sync engine | Partial: sync status exists | designed |
| RQ-21-05 | Backup integrity: verify a backup restores before relying on it | existing-extended | Backup | Partial: restore tested in CI | developed |
| RQ-21-06 | Deleted-record recovery (trash) for every module | existing-extended | F21-07/08/09 | Partial: finance deletes undo only | designed |
| RQ-21-07 | Storage health: space, cache size, cleanup advice | new | None | None | planned |
| RQ-21-08 | Interrupted upgrade safety: a half-finished update never loses data | existing-extended | upgrade-check CI | Upgrade checks 34/344/sms in CI | tested |
| RQ-21-09 | Notification diagnostics: why a reminder did not fire | existing-extended | NotificationDiagnostics | Implemented (battery line added Build 367) | integrated |
| RQ-21-10 | Emergency feature disablement: switch a broken feature off without a release | new | Feature flags (none today) | None | planned |

## V2.2 Money accuracy

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-22-01 | Loan accounting: prepayment, closing payment, reversal, partial payment, closure state (QA LOAN-1/2/3) | existing-extended | Ledger.loanStatus | LoanLedgerTest 18/18; recording screen on loan card (source only, not compiled here) | tested |
| RQ-22-02 | Foreign currency: manual entry, original amount and currency (QA FX-1) | existing-extended | ForeignMoney, finance form | ForeignMoneyTest 21/21; form fields (source only) | tested |
| RQ-22-03 | Exchange rate amount, date and source, entered by the person, never guessed (FX-2) | new | RQ-22-02 | ForeignMoneyTest | tested |
| RQ-22-04 | Missing-rupee review clears once the amount is entered (FX-3) | existing-extended | RQ-22-02 | ForeignMoneyTest incl. stored-document checks (FX-3b: removed fields now deleted in Firestore); not compiled or run on a device yet | developed |
| RQ-22-05 | Per-currency reporting and settlement view (FX-4) | new | RQ-22-02 | Helper tested; no report screen yet | developed |
| RQ-22-06 | Interest rate change on a floating loan | new | RQ-22-01 | None | planned |
| RQ-22-07 | Statements and card fees; refunds and disputes | existing-extended | Card engine | Partial | designed |
| RQ-22-08 | Investments, insurance claims against a policy, taxation records | existing-extended | Investments.kt | Partial; policy claims missing | designed |
| RQ-22-09 | Reconciliation and report accuracy (AUD-1/2/3: Year review, reimbursement, lending, sinking funds) | existing | QaMoneyPlansPropertyTest 23/23 | QA-verified at 5c597411, ea11645c; evidence preserved | tested |

## V2.3 Health

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-23-01 | Medicine strength vs quantity, batches, expiry | existing-extended | MedicineLedger | Ledger and units 83/83 local; batches and expiry missing | developed |
| RQ-23-02 | Exact unit conversion L/mL, g/mg; never incompatible without confirmation (M-3) | existing | Units in InventoryEngine | MedicineLedgerTest | tested |
| RQ-23-03 | Caregiver administration and duplicate-administration protection | existing-extended | markedBy, ledger ids | Two-phone dedupe tested | tested |
| RQ-23-04 | Temporary schedules; travel and time-zone changes | new | Medicine schedule | None | planned |
| RQ-23-05 | Prescription history; lab reference ranges | new | None | None | planned |
| RQ-23-06 | Health-data consent, professional review, stated safety limits (no diagnosis or dosing advice) | existing-extended | Section 8 rule | Rule in force | designed |
| RQ-23-07 | Narrow web compatibility WEB-1/2/4/6 plus WEB-3/5 interop | existing | web/health-tools.mjs | Node tests 19/19; browser tests need CI | tested |

## V2.4 Assistant and browser

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-24-01 | In-chat browser with private manual takeover and resumable sessions (source already has a browser with private tabs and an agent panel with Pause, Resume and Take over; this row covers the missing resumable sessions and safety controls) | existing-extended | Browser engine; safety controls (2.4) before any agent action | Existing browser and agent panel (source, not yet device-verified) | planned |
| RQ-24-02 | Interactive questions from the assistant | existing-extended | Task centre | Partial | designed |
| RQ-24-03 | Job-application deduplication; booking price reapproval | new | RQ-24-01 | None | planned |
| RQ-24-04 | Action receipts and uncertain-outcome handling | new | Typed events (none) | None | planned |
| RQ-24-05 | Website-instruction safety and task-specific permissions | existing-extended | Instruction boundary | Partial | designed |

## V2.5 Premium design

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-25-01 | All-route inventory and redesigned canonical hierarchy: one discovery parent per feature, direct subcategories in main category; no nested/repeated full directory; Money first, transaction details and all pages audited; preserve real contextual actions, legacy deep links, permissions, Back and search; five-vs-four evaluation after previews | existing-extended | UI-01..09, A04/A05/A11 | Initial source overlap inventory; see master blueprint navigation simplification; implementation and screen/route acceptance pending | planned |
| RQ-25-02 | Category styling; dedicated Settings (12 sections) and Notifications | existing-extended | SettingsScreen, NotificationDiagnostics | Partial Android search and system handoff, local SettingsSearchTest. See NAVIGATION_REDESIGN_FIRST_SLICE. Full structure, rendered checks and N-CH-3 open | developed (partial) |
| RQ-25-03 | Large fonts, small screens, regional-language layouts | new | A11y suites | None | planned |
| RQ-25-04 | Visual regression and accessibility checks | existing-extended | QA matrix | Contrast/keyboard suites exist | designed |
| RQ-25-05 | Privacy-preserving widgets | new | None | None | planned |

## V2.6 to V2.9 Family, life, automation

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-26-01 | Temporary caregivers; ownership transitions; household lifecycle | new | Roles | None | planned |
| RQ-26-02 | Travel disruptions; automation conflict prevention | new | Automation engine | None | planned |
| RQ-26-03 | Recovery and cross-manufacturer compatibility matrix (replaces any OnePlus-only assumption; owner device evidence kept) | existing-extended | Notification diagnostics | OnePlus owner evidence only | designed |

## V3 Web parity and clients

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-30-01 | Cross-client transactional compatibility; schema compatibility; concurrent editing | existing-extended | Web transactions (WEB-5) | Partial | designed |
| RQ-30-02 | Browser session controls; shared-computer privacy; offline recovery | new | None | None | planned |

## V4 AI agents

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-40-01 | Execution budgets, permission boundaries, agent conflict resolution | existing-extended | Orchestrator | Partial | designed |
| RQ-40-02 | Memory correction; provider failure recovery | existing-extended | AI memory | Partial | designed |
| RQ-40-03 | Duplicate action prevention; verified outcomes | new | RQ-24-04 | None | planned |

## V5 Documents

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-50-01 | Document fidelity, spreadsheet formula preservation, large files | existing-extended | Office tools | Partial | designed |
| RQ-50-02 | Collaboration conflicts, template versioning, approval, recovery, sandboxed execution | new | None | None | planned |

## V6 Trust and succession

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-60-01 | Trusted contacts, emergency access, revocation | existing-extended | SOS | Partial | designed |
| RQ-60-02 | Digital inheritance, ownership succession, incapacity, transparent simulations | new | None | None | planned |

## V7 Devices and sensors

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-70-01 | Device loss, secure re-pairing, ownership transfer | new | RQ-21-02 | None | planned |
| RQ-70-02 | Sensor deduplication, battery impact, stale-state warnings, sensitive physical-action confirmation | new | None | None | planned |

## V8 Professional workspace

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-80-01 | Authorised professional workspace with strict personal/business separation | new | None | None | planned |
| RQ-80-02 | Insurance and customer-service workflows: grievances, claims, SLAs, quality | new | RQ-80-01 | None | planned |
| RQ-80-03 | Workforce planning, maker-checker, offboarding, audit | new | RQ-80-01 | None | planned |

## V9 Extensions

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-90-01 | Extension permission changes, signed publishers, rollback, isolation, uninstall cleanup | new | None | None | planned |
| RQ-90-02 | Dependency health; emergency revocation | new | RQ-21-10 | None | planned |

## V10 Autonomy control

| ID | Journey and acceptance | Class | Depends on | Implementation and evidence | State |
|---|---|---|---|---|---|
| RQ-100-01 | Central autonomy controls; global automation pause | new | RQ-21-10 | None | planned |
| RQ-100-02 | Cross-device deduplication, portability, explainability, provider discontinuation, recovery | new | None | None | planned |

## Counts (from the rows above, nothing estimated)

Requirements listed: 57. By state: planned 29, designed 15, developed 3, integrated 1, tested 9, released 0, accepted 0, closed 0.

By class: existing 3, existing-extended 24, new 30.

Accepted or closed: 0. Released by this matrix's own definition (new work in a published build): 0. "Tested" means automated evidence at source or unit level only (QaMoneyPlansPropertyTest ran in CI; the others ran locally). No row has physical-device acceptance. These rows are the owner's direction for v2.3 onwards; each family's remaining requirements are added under the same IDs as they are audited, so the count is a floor, not the total.

## External dependencies, free capabilities and conditional feasibility

- Cost stays zero. Free capabilities in use: Firebase free tier, Gemini free tier, ECB rates via Frankfurter (not yet used for transactions; the person enters rates today), GitHub Actions.
- Needs conditional feasibility approval before building: in-app browser takeover (RQ-24-01), remote session revocation beyond the free auth quota (RQ-21-02), anything needing a paid push, SMS or storage tier, sensor and wearable integration (v7), signed extension publishers (v9).
- Needs the owner: card rewards (manual or computed), insurance claims against a policy, tax record scope, foreign rate approach (entered per transaction, or optional ECB), multi-currency reporting scope.

## Release sequence and realistic rollout

1. **Build 367** (held until QA posts WINDOW CLOSED): medicine ledger and units, WEB-1..6, loan prepayment and closure, foreign-currency entry, forecast, split and workout fixes.
2. **Corrective batch after 367**: owner and QA findings from acceptance, RQ-22-05 report screen, RQ-22-06..08.
3. **v2.1 closure (RQ-21-01..10)** in parallel with v2.3 health, then v2.4 and v2.5 previews. v3 onwards follow the owner's order.
No dates are promised. Each step ships only after exact-head review, the release gates and physical acceptance of the steps before it. The earlier rollout estimates recorded locally stay the planning basis.
