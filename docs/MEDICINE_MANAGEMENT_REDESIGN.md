# Medicine management redesign — Health 2.3 specification and acceptance

Owner-approved 18 Dec 2026 as part of the existing **Health 2.3 / A08** milestone (no new milestone, no new version family). QA references: `tools/health-test/QaMedicineQuantitySpec.kt` (reference arithmetic), `QaMedicineMatrixTest.kt` (current behaviour and open gaps H4, H8–H15), `QaSafetyAccountIsolationTest.kt`. Evidence levels are always reported separately: source, unit, CI, emulator, physical device.

## Safety rules (binding)
- The app never infers, recommends, prescribes or changes a dose. Quantities, units, times and instructions are entered by the person (or a confirmed clinician document) and are stored exactly as entered.
- Units are never converted into each other. A quantity is a decimal number plus one unit from a fixed list or a custom label.
- No medical labels, no "safe"/"unsafe" statements, no interaction claims in this milestone. Supply forecasts are arithmetic on the person's own numbers and say so.
- Missing data is shown as unknown, never as zero.

## Current behaviour (reuse, do not reimplement)
`DoseRules` (idempotent Taken/Undo, per-dose `stockUsed` marker, `stockShort` marker for a dose with less than one whole unit left), `MedicineSupply` (local calendar days), `AlarmScheduler` (one reminder per time), `MedicineDoses` (guarded increment write). Fixed in Builds 353–358: negative stock (H7), silent shortfall (H12), local-calendar day counts (H5), lock-screen privacy (H1), failed "Taken" write keeps the notification (H2).

## Target model
**Medicine** (existing `items` record, `type` unchanged): title, member, notes, `status` (`active` | `paused` | `discontinued` | `archived`), `statusSince`, and `schedules[]`.

**Schedule** (stable `id`, never reused): `quantity` (decimal), `unit` (tablet, capsule, ml syrup/liquid, drop, injection, puff, application, patch, custom label), `timeOfDay` (HH:mm, picked with a time picker), `food` (before | after | with | none), `recurrence` (daily, alternate days, weekdays set, weekly, every N days, course of N days, as-needed), `startMillis`, `endMillis`, `status`, `version`. Editing a schedule creates a new version effective from the edit moment; earlier occurrences keep the version they were created under (**future-only edits**).

**Occurrence** (one per schedule per due moment, id `medId_scheduleId_yyyyMMdd_HHmm`): immutable snapshot of scheduled quantity, unit, food and time; `state` (`pending` | `taken` | `late` | `partial` | `skipped` | `missed` | `corrected`); `actualQuantity`, `takenAt`, `loggedByUid`, `note`. State changes append events; the snapshot never changes. Because the id is deterministic, two phones recording the same dose produce the same record (resolves **H4**), and a replayed notification is a no-op.

**Stock ledger** (append-only events keyed by idempotency id): `refill`, `adjust`, `dose` (negative, actual quantity), `undo`, `expiry write-off`. Current stock is the sum, so concurrent offline events add up exactly once. Optional **batches** carry expiry; deduction takes the earliest expiry first only when the person enabled batches. A dose larger than stock is recorded with state `taken` and a visible shortfall; stock never goes below zero and Undo reverses exactly the recorded deduction.

**Supply forecast**: upcoming scheduled quantities over the next days from the active schedules, in the stock's unit; unit mismatch shows "unit differs", never converts.

## Migration and compatibility
- A legacy medicine (`dose`, `times`, `food`, `taken.<slot>`, `stockUsed.<slot>`) is read as one schedule per time with `quantity` unknown and the old text kept as `legacyDoseText`; deduction stays "1 unit per dose" until the person sets a quantity, flagged "assumed 1 unit". No legacy field is deleted or rewritten in place; old clients keep working.
- `taken.<slot>` history is read as immutable occurrences with the schedule as it was (**H11**: history is no longer re-judged by new times).
- Backup/restore carries both shapes; restore keeps the current scope and ownership rules (OTHER_SCOPE stays duplicate-skipping, never a cross-space copy).
- Firestore rules: only the medicine's owner (private) or members with Health edit permission (shared, explicitly shared) may append events; field type checks on quantity, unit, state and stock; caregiver logging requires an explicit grant recorded on the medicine.

## Reminders
One notification per due occurrence, content hidden on the lock screen (existing H1 rule), stable request codes derived from the occurrence id, stale actions (already taken, paused, discontinued, archived) are ignored and clear the notification, rescheduling after reboot and process death from stored schedules, alarm cap handling (80) with next-days rolling window.

## Phases (each independently releasable, behind the existing gates)
1. **Engine (pure Kotlin)**: schedule recurrence, occurrence ids, quantity arithmetic, ledger sum, forecast. Acceptance: `QaMedicineQuantitySpec` model must be matched by the real engine (strict), plus recurrence matrix and timezone/DST cases.
2. **Data layer, migration, rules**: dual-read, event append, rules tests (owner, shared member, caregiver, stranger), backup/restore round trip of old and new shapes.
3. **UI**: one medicine with separate editable dose rows, time pickers, unit-aware quantity, recurrence picker, pause/resume/discontinue/archive, history that never rewrites, progressive disclosure.
4. **Reminders and notifications**: occurrence-based scheduling, privacy, stale handling, reboot/process recovery (emulator proof; physical OnePlus checks by the owner).
5. **Family sharing, caregiver logging, Web contract**: Web reads the same occurrences and ledger (fixes H14/H15), no Web-only rules.

## Acceptance gates
Quantity arithmetic and ledger exactness (paise-style exact decimals, no float drift), idempotent replay, two-phone offline convergence, undo exactness, future-only edits with immutable history, migration of every legacy shape, rules tests, notification privacy and stale handling, no external egress, accessibility (labels, 48dp targets, readable at large font). A phase is not "done" without its test suite running in `unit-tests.yml`; device acceptance is recorded separately by the owner.
