# Medicine batches and expiry — staged Android engine

Requirement: RQ-23-01, Health v2.3. This isolated change does not claim integration, release or medical guidance.

## Implemented in this stage

- Exact-decimal batch stock and fixed-ratio unit conversion through the existing inventory unit rules.
- Deterministic first-expiry-first allocation. Stock expiring today remains eligible; already-expired stock is reported and never automatically selected; unknown expiry is used last.
- Exact shortage, expiring-soon and incompatible-unit results.
- A stored take ID, allocation date and per-batch allocation. Replay uses the original date and canonical processed payloads: an exact retry is a no-op, while the same ID with a changed date, unit, amount or allocation is surfaced as a conflict. Missing, expired-on-that-date, incompatible or overdrawn batches fail closed.
- Source tests for ordering, expiry boundaries, shortage, conversion, deterministic replay, duplicate take replay and malformed stored allocations.

The engine only allocates a quantity that the person already entered. It never recommends a medicine, dose or whether expired stock should be used.

## Required before integration

- Wire the allocation payload into `MedicineLedger` replay; do not use it as a direct database read-modify-write helper.
- Add deterministic two-phone merge, retry, undo, refill and manual-adjust tests with the real ledger event identity.
- Define tolerant parsing and migration for old records. Never invent batch or expiry history.
- Add batch/refill/expiry editing and warnings in the Android medicine UI, with accessible confirmation and no clinical recommendation.
- Decide and test opened-container use-by handling separately from the manufacturer's expiry date.
- Run the existing mandatory unit job, Android compile, cloud emulator journeys and an independent exact-head review. Physical-device acceptance remains separate.

Evidence at staging: source/static checks only. No Kotlin compiler, Android build, emulator, device, PR, CI dispatch or production write.
