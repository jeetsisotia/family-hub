# Shared acceptance requirements (15 cross-cutting concerns)

Status: 19 Dec 2026. Reconciles QA's traceability report (`docs/QA_ROADMAP_TRACEABILITY_AUDIT.md` at 73b1146f, a keyword screen) with a manual reading of what each milestone family actually does. Each concern is defined **once** (SR-1 to SR-15) and inherited by the milestones it applies to. Nothing here is a defect in a future milestone: it is acceptance criteria to be met when that milestone is built. Evidence levels are always stated separately: source, unit, CI, emulator, physical device. A check that cannot run reports BLOCKED, never PASSED.

## How to read the applicability table

A = applies, acceptance required before the milestone closes. C = applies only if the milestone adds that capability (say which in its acceptance list). N = does not apply (reason in the exceptions). A keyword mention was not used to decide; the decision follows what the milestone does.

| Concern | 2.1 | 2.2 | 2.3 | 2.4 | 2.5 | 2.6 | 2.7 | 2.8 | 2.9 | 3.x | 4.x | 5.x | 6.x | 7.x | 8.x | 9.x | 10.x |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SR-1 Account and device lifecycle | A | C | C | A | N | A | C | C | C | A | C | C | A | A | A | C | A |
| SR-2 Permissions and revocation | A | A | A | A | C | A | A | A | A | A | A | A | A | A | A | A | A |
| SR-3 Concurrency and duplicates | A | A | A | A | N | A | C | A | N | A | A | A | C | A | A | C | A |
| SR-4 Offline and recovery | A | A | A | C | N | A | A | A | A | A | C | A | A | A | C | N | A |
| SR-5 Financial and medical integrity | A | A | A | C | N | C | C | C | A | A | A | C | A | C | A | C | C |
| SR-6 Web and AI action safety | N | N | N | A | N | C | N | A | C | C | A | A | N | C | A | A | A |
| SR-7 Approval and confirmation | C | A | A | A | N | A | A | A | A | A | A | A | A | A | A | A | A |
| SR-8 Credentials and private documents | A | A | A | A | N | A | A | A | A | A | A | A | A | N | A | A | A |
| SR-9 Export, deletion, portability | A | A | A | A | N | A | A | C | A | A | A | A | A | C | A | A | A |
| SR-10 Android device and accessibility | A | A | A | A | A | A | A | A | A | N | C | C | C | A | C | C | A |
| SR-11 Automation failure recovery | C | C | C | A | N | C | C | A | C | N | A | C | N | A | A | A | A |
| SR-12 Cross-platform | C | C | C | C | N | C | N | N | A | A | C | A | N | N | C | C | A |
| SR-13 Shared device and organisation separation | A | C | C | A | N | A | C | C | C | A | C | C | C | C | A | C | C |
| SR-14 Upgrade, migration, rollback | A | A | A | A | A | A | A | A | A | A | C | A | A | C | A | A | A |
| SR-15 Cost and provider dependency | A | A | A | A | C | A | A | A | A | A | A | A | A | A | A | A | A |

(2.9 adds no scope: it runs the applicable tests of 2.1 to 2.8 together on real devices, so a cell is A only where it needs its own device evidence. 3.x means 3.0 to 3.4, 4.x 4.0 to 4.5, and so on to 10.x.)

## The shared requirements

**SR-1 Account and device lifecycle.** Sign-in on a new device, sign-out of a lost one, and account removal each leave data intact or deleted exactly as promised. Test: new-device restore matches record counts; a revoked session cannot read or write. Exception: v2.5 is visual only.

**SR-2 Permissions and revocation.** Every grant (a person, device, extension, assistant, trusted contact) can be viewed and withdrawn, and withdrawal takes effect on the next action. Test: revoke, then try the action: refused, nothing written.

**SR-3 Concurrency and duplicates.** A second writer (second phone, browser, assistant, automation, sensor) never double-counts: retried actions apply once, stale writes are rejected, derived records are deterministic. Test: duplicate tap, two devices on one record, offline replay. Already proven for medicine (MedicineLedgerTest 83/83) and loans in source only.

**SR-4 Offline and recovery.** Work done offline reaches the server exactly once, an interrupted operation resumes or reports, and backups restore. Exception: v9 extensions need not run offline; their stored data must still survive.

**SR-5 Financial and medical integrity.** Money in paise, quantities exact, no guessed conversion, no silent rewrite of existing records, no medical advice or automatic dose change, independent regression tests, migration-safe changes. Applies in full to 2.2 and 2.3, and wherever an assistant, import or second client writes money or health records.

**SR-6 Web and AI action safety.** Website text and tool output are data, never instructions; an action's outcome is verified, and an uncertain one is reported as uncertain. Exception: milestones with no assistant or browser action (2.1 to 2.3, 2.5, 2.7, 6.x).

**SR-7 Approval and confirmation.** Each action that spends, sends, deletes, shares or changes a medicine, document or website is approved per action. Test: an unapproved action is impossible; a rejected one leaves no side effect; an approved one is logged once even after a retry. Exception: v2.5 changes layout only.

**SR-8 Credentials and private documents.** Nothing secret in logs, exports, screenshots, crash reports or public artifacts; private notes and originals stay private. Exception: v7 holds no credentials beyond device pairing, covered by SR-2.

**SR-9 Export, deletion, portability.** A person can take their data out and delete it, and the vault and document records are included or removed as stated. Test: delete or export, then nothing readable is left or nothing is missing.

**SR-10 Android device and accessibility.** TalkBack names, 48dp targets, 200 percent text, focus order, colour never the only signal, and a broader manufacturer matrix (not OnePlus only) while keeping owner-device evidence. Physical checks stay BLOCKED until a device is available. Exception: v3.x is web, so browser accessibility replaces it.

**SR-11 Automation failure recovery.** A failed automation reports, retries safely or stops, and a global pause exists. Test: kill mid-run, then resume without duplicates.

**SR-12 Cross-platform.** A record written on one client stays safe when edited on another. Until v3.1, web edits touch only the approved fields (WEB-1/2/4/6 plus the recurrence change).

**SR-13 Shared device and organisation separation.** Personal and business data never mix; a shared computer leaves nothing behind. Applies strongly to 8.x (strict separation) and 3.x (shared computers).

**SR-14 Upgrade, migration, rollback.** Any milestone that changes a record shape ships a migration, a test with legacy data, and a safe path back. Signed in-place upgrades only.

**SR-15 Cost and provider dependency.** Zero added cost: every external provider has a free limit, a fallback and a stop condition. A feature that needs a paid tier waits for conditional feasibility approval.

## Privacy, deletion, export and revocation in v2.6 to v2.8 (SR-2, SR-8, SR-9 made concrete)

Each row is an acceptance criterion with the test that proves it. A criterion applies to its milestone only; "none stored" is a valid answer and is itself tested.

| Milestone | Data it creates | Revocation | Deletion | Export | Test |
|---|---|---|---|---|---|
| 2.6 calls and journeys | Call log references, journey plans and places, trusted contacts, SMS-driven records | A trusted contact, a shared journey and each permission (phone, location, SMS) can be listed and removed; removal stops the feature at once | Deleting a journey or call note removes its places, notes and reminders; an account deletion removes all of it | Journeys and notes export with dates and places; call content is never stored beyond what the person saved | Remove a contact mid-journey: nothing is sent afterwards; delete, then search the database and the export: nothing readable is left |
| 2.7 timers, travel, transfers | Timers, trip records, documents and tickets, transfer records between accounts | A shared trip or document link can be revoked; a transfer reminder can be cancelled | Deleting a trip removes its tickets, documents and linked reminders; transfers keep their financial records only as stated | Trip and transfer export (dates, amounts in paise, places); documents as the original files | Revoke a share and open the old link: refused; delete a trip: no orphan ticket, reminder or alarm remains |
| 2.8 widgets, browser and agent safety | Widget data snapshots, browser tabs and sessions, agent task logs, saved sessions | Each widget, each saved session and each agent permission has an off switch; pausing or taking over stops the agent immediately | Clearing a private tab or session removes cookies, history and form data; deleting an agent task removes its log and screenshots | Agent task logs and widget settings export; passwords and tokens are never exported | Close a private tab: nothing is left on disk; revoke a permission, then ask the agent to act: refused; widget shows no private record when the phone is locked |

Applies on top of SR-2 (one list of every grant), SR-8 (no secret in logs, exports or crash reports) and SR-9 (take out, then delete, then prove nothing is left).

## Evidence-based progress (today)

- v2.1/v2.2: `docs/V21_V22_CLOSURE_AUDIT.md` (44 rows: 0 verified and accepted). The canonical matrix (`docs/REQUIREMENT_CLOSURE_MATRIX.md`) has 57 rows, none accepted or closed.
- Source and local unit evidence exist for medicine ledger and units, loan accounting, foreign currency entry and report, web recurrence. Android compile validation on PR #285 passed at head ed6a41d1; the rest of CI and QA's emulator run were still in progress.
- No physical-device acceptance exists for builds 345 to 366. v2.4 onward has no implementation to measure.

## Remaining implementation sequence (no dates)

1. Build 367 through CI, QA exact-head review and release.
2. Money corrective batch: FX-4 screen, Money Overview, transaction details (branch `money-overview-redesign`), loan acceptance fixes.
3. Web recurrence (branch `web-recurrence`) alongside the same batch.
4. Approved money scope: card rewards (estimated until matched to the statement), policy-linked insurance claims, financial-year tax records, transaction-specific rates with optional free reference rates.
5. v2.1 closure items (RQ-21-01..10) in parallel with v2.3 health.
6. v2.4 and v2.5 previews, then v2.6 to 2.9 and the device matrix; v3 onward in the owner's order.
