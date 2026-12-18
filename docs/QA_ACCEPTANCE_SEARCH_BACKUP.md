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


## Status after #267 / Build 350 (logic level, source reviewed)
`tools/restore-test/QaRestorePlanTest.kt` (35 checks, PASS) now activates the logic-level part of S1, S2, S4, S5, S6, R6, R7, R8, R9: no network destination without an explicit tap (any query length), connected apps not contacted when none connected, blank words never sent, results dropped when words change, per-account recent-search slot (none signed out, legacy device-wide slot never reused), search seeds dropped for another account, same id in Personal/Family and across collections kept as separate scoped entries, cross-family backup refused even when confirmed, other-scope id never duplicated, a deleted-here entry never revived, newer local edit kept as CONFLICT, retry plans no new writes, verification by scoped key. `SearchScreen.kt` and `DataToolsScreen.kt` call these functions (reviewed).
Still gated on the emulator (needs an agreed CI window): S1/S2 request-log proof, S3 web search regression, S4/S5 account switch UI, R6-R9 persisted-record proof from a synthetic backup file, R10 safe cancel, R11 missing-attachment reporting, R12 encrypted backup (not yet implemented, planned 2.1/6.1).

## F1-F6 regression plan and F6 emulator fixture (prepared; runs in an agreed CI window)
**Regression assertions (logic level, local, no CI):** `QaMoney22Test.kt` and `QaForeignSmsTest.kt` print FINDING lines today; with `QA_STRICT=1` every FINDING becomes a failure, so the owner (or QA) switches strict mode on when F1-F5 are fixed and a fixed defect cannot return. `QaForeignFxTest.kt` (needs PR #269's `ParsedTxn` fields; not in CI until Build 352 is on main) asserts the new foreign-currency contract plus F4/F5 directly.
**Validation of PR #269 head (offline):** foreign spend keeps currency and amount, the limit is never the rupee amount (0 and LOW confidence), a stated rupee charge after the foreign amount is used, symbols map to USD/EUR/GBP, ordinary rupee SMS unchanged, stable and distinct duplicate keys: all PASS. **F4 (`USD25.00`) and F5 (limit stated before the foreign spend) still reproduce on the PR head.** F6: `AiRecordId` gives one id per card and every `saveScoped` create in `AiActions.kt` passes `newId`; unit tests in the PR cover the id.
**F6 emulator fixture (isolated, synthetic, Firestore/Auth emulator only; the `assistant` demo route already creates action cards from fixed local prompts with no network model):**
1. Open the `assistant` route, confirm the expense card ("Rs. 40 travel"); read the persisted docs from the Firestore emulator REST API: expect exactly 1 expense doc, id starting `ai`, amount 40.00.
2. Undo the card, confirm it again (same card, same attempt id): expect exactly 1 doc with that id (not two), not deleted, amount 40.00; total of live EXPENSE records unchanged by the second confirm.
3. Block the write once (emulator rules refuse the first write: the card shows failed), then Retry: expect exactly 1 doc, and the persisted count equals the number of confirmed cards.
4. Repeat for task, reminder, note, vital and workout cards: persisted count per card is 1 and the id is stable.
Before the fix (Build 351 behaviour) steps 2 and 3 create a second document; the fixture must be run once on the pre-fix build to prove it detects F6, then on 352.
Request to Primary Claude (#118): confirm a free window for ONE e2e-only dispatch (`mode=targeted`, `e2e_modules=false`) after #269 merges, so the fixture, the search-egress proof and the persisted restore proof run together.
