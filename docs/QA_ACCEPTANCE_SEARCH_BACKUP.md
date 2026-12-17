# Acceptance tests prepared: search privacy and backup restoration scope (#172 addendum, 17 Dec 2026)

QA-owned. Synthetic accounts and data only. Ready now = runs today against production rules; Gated = activate as a mandatory
gate only when Primary Claude's fix batch (after Build 349) lands. Emulator evidence is never reported as physical-device evidence.

## A. Universal search privacy (2.1/A02, 2.4/A06)
| # | Check | Type | State |
|---|---|---|---|
| S1 | Typing 1-40 characters sends no network request to Wikipedia or connected apps (connected-app stub signed in; request log on the emulator's proxy stays empty) | e2e + request log | Gated |
| S2 | External search only after an explicit tap ("Search Google", "Search connected apps", web search); the tap sends exactly the typed text once | e2e | Gated |
| S3 | Intentional web search chip still works (regression guard) | e2e | Ready (existing behaviour) |
| S4 | Recent searches are per account: sign in as A, search "ICICI", sign out, sign in as B: B sees none; back to A: still there | e2e | Gated |
| S5 | Account switch clears result caches and navigation seeds (no A record visible to B after switching mid-query) | e2e | Gated |
| S6 | Revoking a connector removes its results immediately and sends nothing further | e2e | Gated |
| S7 | A private ("Only me") record never appears in another member's results, and a record in a section set to None is not searchable | e2e + rules (Ready: `qa-personal-family`, `qa-sections-documents-location`) | Partly ready |
| S8 | Pure logic: search index excludes deleted records and respects scope key (private:id vs family:id) | Kotlin unit | Gated (needs the fix's API) |

## B. Backup restoration scope (2.1/A02/A11)
| # | Check | Type | State |
|---|---|---|---|
| R1 | Same id in Personal and Family scopes are independent documents; edits and restores never cross | rules (`qa-restore-scope.test.mjs`) | Ready, 10/10 pass locally |
| R2 | Cannot restore into another person's Personal scope (member, admin, owner) | rules | Ready |
| R3 | Person outside the family, pending member, signed-out: restore rejected | rules | Ready |
| R4 | View-only section member cannot restore that section's records; permission revoked mid-restore stops writes | rules | Ready |
| R5 | Non-admin cannot delete during restore/undo | rules | Ready |
| R6 | A backup from family B is refused (or needs explicit confirmation) when restoring into family A; nothing is written | e2e with a synthetic backup file | Gated (rules cannot detect it; carol limitation test documents this) |
| R7 | Conflict preview lists new / identical / differing / other-scope records by scoped key; restore skips existing scoped keys, never overwrites newer data (limitation test documents that rules allow overwrite) | e2e | Gated |
| R8 | Persisted accuracy: after restore, every selected scoped key exists once, with identical field values and no extra documents; counts per collection and per scope match the preview | e2e persisted-record assertion (Firestore emulator REST, same method as the SMS dedupe check) | Gated |
| R9 | Repeating the restore (double tap, retry after interruption, offline then online) creates no duplicates and changes nothing | e2e | Gated |
| R10 | Safe cancellation: cancelling part-way leaves already-written records valid and reports exactly what was and was not restored | e2e | Gated |
| R11 | Backup inventory: missing or unreadable local picture/attachment is reported by name, not silently omitted; completeness verified before any reset | e2e with a deleted synthetic photo | Gated |
| R12 | Wrong password / corrupted / truncated file for an encrypted backup restores nothing and says why; compatible with older plain backups | Kotlin unit + e2e | Gated (2.1/6.1 milestone) |

## C. Reminder reliability (2.1/A02, 2.7/A09, 2.8)
Capacity boundary (80 planned alarms), replenishment, missed occurrence after reboot, DST/time-zone shift, exact-alarm permission off:
specified in `docs/ANDROID_QA_MATRIX.md`; activate with the milestone. Recurring edit scopes (this / this and following / series) activate with 2.7/A09.

## Wiring
- `qa-restore-scope.test.mjs` is run by the existing QA `prod-rules` job (QA-owned workflow, one extra file, no extra job or runner minute worth noting).
- The 44 local Kotlin checks (`tools/ledger-test/QaIntegrityTest.kt`, `tools/health-test/QaHealthIntegrityTest.kt`) need two lines in `unit-tests.yml` (a shared file owned by Primary Claude); proposed on #118.
