# QA findings register, mapped to the approved milestones (#172)

QA-owned. One row per finding; every row maps to an existing milestone, so no new roadmap scope is created. Evidence level: **L** = logic-level test reproduced (synthetic data, local), **S** = source reading only, **E** = emulator-proven, **D** = physical device (owner). Classes: *confirmed defect*, *suspected risk*, *scheduled* (already on the roadmap), *known limit* (documented).
Priority order from the owner: incorrect financial imports, concurrent-edit data loss, account privacy, retry idempotency.

| ID | Finding | Class | Evidence | Milestone | State |
|---|---|---|---|---|---|
| F4 | `USD25.00` (no space) not seen as foreign: the rupee limit is imported as the spend | confirmed defect (financial import) | L | 2.2 foreign currency / A07 | still reproduces on PR #269 head |
| F5 | A rupee limit stated before the foreign spend is imported as the amount | confirmed defect (financial import) | L | 2.2 / A07 | still reproduces on PR #269 head |
| S1 | `SyncMath.merge` treats `100` (Long) vs `100.0` (Double) as an edit, so an unchanged amount can overwrite another person's newer value | confirmed logic defect, reach to be proven | L (E fixture prepared) | 2.1/A02 conflict rules | open |
| S2 | Same cause: false conflict warning for `100` vs `100.0` | confirmed, low | L | 2.1/A02 | open |
| S3 | A field removed in my copy is kept from the other person's copy | suspected risk, low | L | 2.1/A02 | open |
| F6 | AI create actions got a random id each run, so a Retry could duplicate | confirmed risk (source) | S, E fixture prepared | 2.4/A06 | fixed in source in PR #269 (id per card); one stalled card save on the emulator (18 Dec, runs 50185577752/50187815341) left exactly 1 `ai…` record; the 4000-paise expense total is NOT verified (demo assistant has no AI key) |
| F1 | A mid-month bonus tagged Salary shifts the usual salary day and hides a late salary | confirmed defect, low | L | 2.2 salary tracking | open |
| F2 | "Salary advance repaid to friend" counts as salary (word match) | suspected heuristic limit | L | 2.2 | open |
| F3 | `BudgetPace` uses a fixed 24 h day: in a DST zone the last day shows 1 day left | confirmed defect, none in India | L | 2.7 time zone / DST | open |
| G1 | Goal history keeps 200 contributions; per-member totals then stop adding up to the total | confirmed defect, low frequency | L | 2.2 goals / A02 | open |
| G2 | Agent task list keeps 60 tasks on the phone; the 61st drops the oldest | suspected risk | S | 2.4/A06 | open |
| H1 | Medicine and reminder notifications set no explicit lock-screen visibility | suspected privacy risk | S, D needed | 2.1/A02, 2.7 | open (device check) |
| H2 | Notification "Taken" cancels the notification before the dose write; a failed write is only logged | suspected data-integrity risk | S, E fixture prepared | 2.7/A09 failed-action retry | open |
| S4 | Legacy captures with no owner are visible to every account on the phone | known limit (documented) | L | 2.1/A11 | owner decision |
| H3 | Repeating reminder "Done" keeps only `lastDoneSlot` (no occurrence history) | scheduled | S | 2.7/A09 | being addressed by the recurrence package |
| H4 | Two phones offline can each deduct one stock for the same dose | known limit (documented in `MedicineDoses.kt`) | S | 2.3 | accepted |

Closed in source since the first review: merchant bulk categorisation (manual exceptions protected, selectable preview, batches, Retry; #264), search privacy and scoped restore (#267), core foreign-currency handling and Retry idempotency (#269, open PR).
Emulator fixtures prepared, to run in ONE coordinated e2e-only window approved by Primary Claude: F6 (assistant card confirm → Undo → confirm, forced first-write failure and Retry; persisted ids, count, live EXPENSE total in paise), S1 (same expense edited by two sessions; persisted amount), H2 (revoked write permission then Taken), search no-egress request log, restore persisted proof from a synthetic backup file. Plans: `docs/QA_ACCEPTANCE_SEARCH_BACKUP.md`, `docs/QA_ACCEPTANCE_HEALTH_2_3.md`.

## Update 18 Dec (after the CI window)
- F4/F5: fixed in the Build 354 candidate (#272, head cc711411): shape battery `QaParserShapesTest.kt` 13/14 pass there, 6/14 on main. Logic level only.
- F7 (low, new): the F4 fix makes a compact currency code + digits in a reference (`Ref SAR1234 Rs 500`) a foreign spend tagged SAR 1,234 with HIGH confidence; the rupee amount is still right. Suggested: require two decimals for the compact form.
- S1 emulator fixture: cannot display seeded records because the debug demo's generic module screen uses static `preview` data (`DemoActivity.kt`); needs an opt-in debug flag in Primary's file (proposed on #118). F6 total needs a scripted assistant card for the same reason.

## Health 2.3 audit — 18 Dec 2026 (QA, main `614891c6`, Build 356)
Evidence levels: **S** source proof, **L** logic/unit run (kotlinc), **E** emulator, **D** physical device. No E or D evidence exists for any row below. Test files are QA-owned; fixes are Primary-owned unless assigned.

| ID | Sev | Affected | Finding | Expected | Evidence | Test | Status |
|---|---|---|---|---|---|---|---|
| S-ISO-1..4,6 | P1 (privacy) | Build 356 `SafetyStore` | One non-account-keyed preferences file; sign-out does not clear it; `restoreFromCloud` skips on any `editedAt`; `saveToCloud(uid)` uploads whatever the phone holds | Per-account data; account B never sees or uploads account A's contacts, emergency card or settings | S (conclusive: no reference to SafetyStore in sign-out/auth code, `myUid` never read) | `tools/safety-test/QaSafetyAccountIsolationTest.kt` (`QA_STRICT_SAFETY=1`) | OPEN, reported on #118; emulator two-account proof BLOCKED |
| S-ISO-5 | P3 | `restoreFromCloud` | Contacts saved first, card second; `editedAt` is set by the first write, so an interrupted restore never restores the card | Restore all-or-nothing | S | same | OPEN |
| H7 | P3 | `DoseRules.change` | Stock 0.5, take one dose → stock −0.5 (documented "never below zero") | stock ≥ 0 | L | `QaMedicineMatrixTest` | OPEN |
| H8/H8b/H8c | P2 (requirement gap) | schema + `MedicineSupply` | Stock moves by 1 per reminder slot; one free-text dose/times/food for all times; forecast = stock ÷ number of times (10/5/10 ml, 100 ml → 33 "days", expected 25 ml/day = 4 days) | quantity-aware per-schedule inventory | L + S | `QaMedicineMatrixTest`, `QaMedicineQuantitySpec` (reference model) | OPEN (needs owner/roadmap decision) |
| H9 | P2 (gap) | scheduler/schema | Only "every day"; `times` required so as-needed medicines cannot exist without reminders | alternate-day, weekday, weekly, interval, as-needed | S | matrix | OPEN |
| H10/H13 | P3 (gap) | doses/status | No skipped/partial state; no pause/discontinue/archive (only start/end dates, delete) | explicit states, history kept | S | matrix | OPEN |
| H11 | P2 | `HealthMath.adherence` | Editing times re-judges past days with the new times (3 taken doses become missed) | history of what was due then is kept | L | matrix | OPEN |
| H12 | P3 | `DoseRules` | A dose taken with no stock is a normal "taken" (no "not deducted" mark) | visible | L | matrix | OPEN |
| H4 | P2 | `MedicineDoses` offline | Two phones offline marking the same dose: stock −2 | one deduction | L (model of documented limit) | matrix | OPEN (documented limit) |
| H14/H15 | P3 | Web | Web medicines are read-only (no Taken, no stock change); stock 0 shows no text | parity with Android | S | matrix | OPEN |
| B-1..5 | owner decision applied | BMI | Three screens, three different cut-offs and clinical words, family table colours, four inline formulas | neutral number only, one `HealthMath.bmi` | S | `QaBmiConsistencyTest` | OPEN (awaiting `HealthMath.bmi`) |
| N-1 | P3 | `HealthMath.foodSummary` | An explicit 0 kcal entry is counted as "without calories" (3 of 4 test entries; expected 2: unknown + invalid) | known zero ≠ unknown | L | `QaHealthEnginesAuditTest` | OPEN |
| V-1 | P3 | `VitalsTrend` | Mixed units in a window still return min/max across kg and lb (70–154) while `mixedUnits=true` | no numeric range for incomparable units | L | same | OPEN |
| V-2 | P3 | `VitalsTrend`/Vitals form | 99999 kg, SpO2 150 %, BP 20/200, heart rate 0.001 are accepted as readings | impossible values rejected or flagged unusable (no medical labels) | L | same | OPEN |
| G-NET-2..5 | P2 (Money 2.2 improvement, owner decision 18 Dec) | goals (`Goals`, `Phase3Screens`) | Owner: withdrawals are NOT limited to the member's own contribution (total-savings clamp stays); record gross, withdrawals and net per member separately; a negative net is valid but never shown as a negative share/balance. Today: only a net map is stored (G-NET-2); the goal card prints `Added by: Alice -₹40` (G-NET-3); two phones writing at once lose one entry because the save is `update(fields)` with absolute values from the phone's copy (G-NET-4/5): the "concurrent withdrawal protection" the decision says to preserve does not exist at sync level | gross/withdrawn/net recorded separately; wording without minus sign; transactional or increment-based save | L + S | `tools/phase3-test/QaGoalNetContributionTest.kt` (`QA_STRICT_GOALNET=1`) + reference model | OPEN, assigned to Primary (coordinated on #118) |

### Parallel development + CI / notification review — 18 Dec 2026 (source/CI-history evidence only; no device evidence)
| ID | Area | Finding | Status |
|---|---|---|---|
| DEV-1 | Medicine | Isolated, pure-Kotlin package `health/inventory/InventoryEngine.kt` (exact decimal quantities, units, take/undo/skip/refill/adjust, insufficient stock recorded, idempotent + order-independent event replay, forecast) with `QaInventoryEngineTest` (all pass). Not wired; closes H8/H8b/H8c and the H4 class once integrated | proposed to Primary |
| DEV-2 | Medicine | Isolated package `health/schedule/MedicineSchedule.kt` (independent rows, versions with effectiveFrom, recurrence, course end, PRN, DST-safe alarm instants, past days never rewritten) with `QaMedicineScheduleTest` (all pass). Closes H11 once integrated | proposed to Primary |
| N-CH-3 | Notifications | No channel declares an explicit sound/vibration policy and there is no category policy or in-app channel diagnostic (roadmap 2.1/2.5.8). The reported "no tone" is NOT reproduced and its cause is UNCONFIRMED: channels default to the platform sound for DEFAULT/HIGH; candidate causes to check on the device are the channel's current importance/sound as changed by the user, DND/volume, OEM per-app sound settings and Android 15+ notification cooldown on bursts | open, needs affected device data |
| CI-1 | CI | `call-android16` is `continue-on-error: true` and is not in `publish-release` `needs:`; the last runs passed (205 s, 188 s) but a failure would not block publication | for Primary/owner decision |
| CI-2 | CI | smoke shards are unbalanced: 627 / 771 / 792 / 866 / 985 s (run 50225841837); wall time is set by the slowest shard, ideal balance ~812 s (~170 s saved, same runner minutes) | proposal |
| CI-3 | CI | 83 fixed `sleep` calls (478 s static, more inside loops) in the smoke script; savings from condition-based waits are NOT measured | proposal, needs benchmark |

### Independent review of the medicine engines + further isolated packages — 18 Dec 2026
| ID | Area | Finding | Status |
|---|---|---|---|
| MEDENG-1 | Inventory engine | An Undo stamped earlier than its Take (device clock behind) is ignored and the dose stays deducted; the replay order depends on `at`. Needs a trusted/server or hybrid logical clock for `at`, or Undo carrying the id of the Take it reverses | open, integration contract for Primary (`QA_STRICT_MEDENG=1`) |
| MEDENG-2 | Inventory engine | Refill/adjust ids were not remembered across a stored snapshot (double count if replayed) | FIXED in package (`balanceIds`), tested |
| MEDENG-3 | Schedule engine | Two edits starting the same day depended on storage order | FIXED (`createdAt` + total order), tested |
| MEDENG-4 | Schedule engine | A backdated row at the same minute would change an old row's slot suffix and detach recorded takes | GUARDED by `validateAppend` (integration must call it), tested |
| DEV-3 | Medicine migration | `LegacyMigration` (pure read of today's documents: times parsed as the app does, 1 unit/dose, taken/stockUsed slots kept, invalid stock = unknown) + `QaMedicineMigrationTest` | proposed |
| DEV-4 | Health calc | `health/calc/HealthChecks.kt`: impossible-value limits, exact unit conversion, mixed-unit ranges, known-zero vs unknown kcal (V-1, V-2, N-1) + `QaHealthChecksTest` | proposed, not wired |
| DEV-5 | Notifications | `notify/policy/NotificationPolicy.kt`: category policy where system/user/DND only make alerts quieter, safety never bypasses DND, privacy default, burst control, plain reasons + `QaNotificationPolicyTest` | proposed, not wired |
| CI-4 | CI | `tools/ci-analysis/shard_calibrate.py` (+ tests) and `test_release_gates.py` (GATE-1 call-android16 not required for publish, GATE-2 continue-on-error; `QA_STRICT_GATES=1`) | proposal / regression, not wired |

### ChatGPT source review of 74ddc009 — revised packages (18 Dec 2026). NOTE: MEDENG-1..7 below are the REVIEWER's ids and supersede the MEDENG-1..4 ids I used earlier in this file.
| ID | Finding | Revision |
|---|---|---|
| MEDENG-1/2 | Undo must reference the original take id; clock/stale/replay/retake safety; snapshot idempotent for all event kinds | Undo(takeId), pending undo applied when its take arrives, `processed` id+payload map; `QaMedicineEngineReviewTest` |
| MEDENG-3 | Stable occurrence identity; same-day edit must not detach doses; concurrent identical-timestamp edits | id `yyyyMMdd/rowId`; total order incl. `canonicalKey()`; explicit legacy mapping `20261217_0800 -> 20261217/t0800` |
| MEDENG-4 | Forecast actual dated occurrences | `MedicineSchedule.forecast` (alternate days, weekdays, course end, later versions, PRN reported, units never converted) |
| MEDENG-5 | Validate construction and replay | all events validate on construction; replay rejects unit mismatch, conflicting ids (quarantined and reported) |
| MEDENG-6 | Undo corrects adherence without stock effects | restore only if stock was deducted and no later Adjust; untracked medicines supported |
| MEDENG-7 | Legacy course dates | end<start: no doses (as today) + review; unusable date: rows HELD, review; nothing extended |
| DST | documented contract vs behaviour | gap time now fires at the END of the gap (was +gap length); half-hour zone tested |
| H-VIT | vitals units/plausibility | Valid / Unusual (confirm, kept as typed) / Invalid; all-same-unsupported-unit window gives no range |
| NOTIF | vibration + safety privacy | SOUND_ONLY/VIBRATE_ONLY from channel, system, user vibration inputs; safety alerts private by default and always private when the text has health/location data |

### QA window — run 50247467534 (18 Dec 2026, emulator only)
| ID | Result |
|---|---|
| WIN-S1 | NOT VERIFIED (harness: row tap did not open the editor) |
| WIN-F6-TOTAL | PASS (1 record, 4000 paise) |
| WIN-F6-RETRY | WARN as designed |
| WIN-H2 | PASS |
| WIN-SEARCH | NOT VERIFIED (harness: field locator) |
| WIN-RESTORE-SAME | NOT VERIFIED (harness: tapped dialog title instead of the Restore button) |
| WIN-RESTORE-OTHER | PASS (rejected, nothing restored) |
| WIN-RELEASE-INERT | BLOCKED by my own guard |
| REL-1 | Published Build 357 APK is debuggable (`android:debuggable=true`, built by `assembleSmsDebug`), so `BuildConfig.DEBUG` is true in the published app; the release-inert premise needs redefining. Decision: Primary/owner |

## QA probe: WorkoutRecords and WaterSync (source on Build 357 / PR #280 head; local JVM; `tools/health-test/QaWorkoutWaterProbeTest.kt`)

Report-only by default (`QA_STRICT_WORKOUT=1` makes findings fail). 7 probes pass; 4 findings, all low severity, none are data-loss defects:

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| WK-1 | Low | Exercise names are matched case-insensitively but not whitespace-normalised: "Bench Press" and "Bench  Press" (two spaces) become two exercises, splitting personal records. | `exercises=[Bench  Press, Bench Press]` |
| WK-2 | Low | Workouts without an `id` that share the same millisecond are merged into one session for `bestSessionVolume` (500 + 500 shown as 1000). Real records normally have ids. | `bestSessionVolume=1000.0` |
| WK-3 | Low/Medium | `include` is applied to every copy before the newest copy is chosen. A workout moved to another person (newest copy) still counts for the previous person if their older copy is passed. Needs callers to pass only the newest copy before filtering. | Asha still sees 1 exercise |
| WT-1 | Low | Two water taps with the same timestamp (+30, -5) give 25 or 30 depending on arrival order, because clamping makes the order matter and ties keep input order. Add a tie-break by operation id. | order a,b -> 25; b,a -> 30 |

Not findings: retried glass applied once (WS-1), other-account/day changes ignored (WS-2), 0..30 bound (WS-4), deleted-newest-copy wins (WR-5), invalid sets counted (WR-6), day split in local time (WR-7).

## QA review of PR #281 (REL-1 fix, head 42144125) and plan for Build 361 (18 Dec, source review only; nothing built or run by QA)

Release-inert is now planned against the published non-debuggable **Build 361** (not 359). Build 357 stays recorded as "debuggable: fixtures reachable only by `store == "emulator"` + the DUMP permission".

| ID | Severity | Finding | Evidence / status |
|---|---|---|---|
| GATE-3 | Medium | `tools/release-gates/prod_gate.py` recognises a debuggable APK only in the old aapt output style (`=(type 0x12)0xffffffff`). If `aapt2 dump xmltree` prints `=true`, a debuggable APK PASSES the APK check (fail-open). Unverified here (no aapt2 in this container); `tools/ci-analysis/test_prod_gate.py` shows the regex misses the typed style. Dry run 1's "absent/false" line cannot prove the positive case. | Fix: also match `=true`; add a negative control: run the gate on the published Build 357 APK (debuggable) and require it to FAIL. |
| GATE-4 | Medium | The gate reads the `xmltree` output with no return-code or empty-output check, so a failed aapt2 run gives an empty manifest and the APK check passes. | Fix: fail when aapt2 exits non-zero or the output has no `package`/`manifest` element. |
| GATE-5 | Info | Source checks are good: smsDebug `isDebuggable=false`, smsE2e explicit `true`, manifests free of debuggable/cleartext/network-security-config, `Log.d/v` guard (3-line window is heuristic), existing fixture gate. Same application ID; same key checked by the build job. | Reviewed in source only. |
| G-NET-4/5 | Test updated | `RecordRepository.contributeToGoal` is not on any branch visible to QA (main d98cf4cb, PR #281). The test now accepts an atomic write in the screen **or** in `contributeToGoal` (its body must contain `runTransaction` or `increment`), and models transaction semantics (second write sees the first; both entries kept; clamp preserved) only when it finds such a write. On the current tree it still reports G-NET-4/5 as findings. | Local run: 4 findings on current tree; forced-atomic model PASS. |
| WK-1, WK-2, WK-3, WT-1 | Low, retained | Kept open for Health v2.3 (see the probe entry above). | `QaWorkoutWaterProbeTest.kt` report-only. |

Crawl: `android-qa.yml` now installs `smsE2e` for the crawl (the production `smsDebug` makes DemoActivity inert). New inputs `release_build` and `release_sha256` select the published release for `fixture_release_inert`; the APK is verified against the stated SHA-256 and GitHub's digest. The release-inert fixture also asserts `run-as` is refused (REL-1 closure). Two-account emergency-card isolation: prepared as `docs/QA_TWO_ACCOUNT_SAFETY_FIXTURE.md`, not executed.

## QA independent verification of the REL-1 gate hardening (PR #281 head 401ad43d; local run on the published Build 357 APK, sha256 fda48ddd...)

| ID | Status | Result |
|---|---|---|
| GATE-3 | **Closed** | Both aapt2 output styles (`=(type 0x12)0xffffffff`, `=true`) are recognised; a debuggable attribute on a child element does not count; unrecognised values are rejected. A direct binary-manifest reader no longer depends on aapt2's output style. Unit run (tools/release-gates/test_prod_gate.py) all pass; negative control: the real Build 357 APK is REJECTED (`PROD_GATE_DEBUGGABLE_APK`). |
| GATE-4 | **Closed** (with GATE-6 below) | Empty, truncated, garbage, not-a-zip and missing-manifest inputs, a failing aapt2 command and aapt2 output without an application element all fail closed. All 7071 truncations of the real 357 manifest either error or still read as debuggable. |
| GATE-6 | Open, Low | `parse_axml` catches only its own checks: about 0.8% of random single-bit corruptions of the real manifest raise a raw `struct.error` (out-of-range chunk). `prod_gate.py` does not catch it, so the run ends with a traceback and exit 1: still a failure, but without the "fail closed" message. Suggest `except (ManifestError, struct.error, IndexError, ValueError)` in `apk_manifest_flags`. |
| GATE-7 | Open, Low/Medium | The reader keys on the attribute NAME string, while Android resolves attributes by resource id 0x0101000f. A manifest whose name string is damaged but whose id is still 0x0101000f reads as "absent = not debuggable" and the gate exits **0** (reproduced on a copy of the real 357 manifest with one flipped bit, no aapt2 on PATH). Real toolchains write the names, so this needs a malformed manifest; but the gate claims fail-closed. Suggest: treat any attribute whose resource id is 0x0101000f as debuggable regardless of name, and error when name and id disagree. Also confirm aapt2 is on PATH in the build job, otherwise the cross-check never runs. |
| test copy | Housekeeping | `tools/ci-analysis/test_prod_gate.py` (my earlier review script) is superseded by `tools/release-gates/test_prod_gate.py`; removed from my branch. `tools/ci-analysis/test_manifest_fuzz.py <release-gates dir> <debuggable apk>` (report-only unless `QA_STRICT_MANIFEST=1`) reproduces GATE-6/7 and the checks above. |

## QA probe: `ui/common/parseTimes` (medicine and appointment times; local JVM, source level; `tools/health-test/QaParseTimesProbeTest.kt`, report-only, `QA_STRICT_TIMES=1` strict)

`times` is a required free-text field (hint "Times, 24-hour (for example 08:00, 20:00)") with no validation; `AlarmScheduler`, the Health screen and the assistant read it with `parseTimes`, which returns only what it understood. 14 probes: 5 pass (the documented formats), **9 findings**:

| ID | Severity | Typed | Read as | Why it matters |
|---|---|---|---|---|
| TIME-1 | **Medium** | `08:00 20:00` (space, no comma) | one reminder at **08:20** | silently wrong time; the second dose has no reminder |
| TIME-2 | **Medium** | `8pm.` (trailing full stop) | **08:00** | a morning reminder instead of 20:00 |
| TIME-3 | Medium | `08:00 - 20:00` | one reminder at 08:20 | a range read as a time |
| TIME-4 | Medium | `13pm` | 13:00 | impossible input accepted as a time |
| TIME-5 | Low | `8.5` | 08:05 | ambiguous input read as 5 minutes |
| TIME-6 | Medium | `8am 8pm`, `8am and 8pm`, `0800, 2000` | **no reminders at all** | everything dropped silently; the medicine is saved without reminders |
| TIME-7 | Low | Devanagari digits (Hindi keyboard) | nothing | silently dropped |

Requirement proposed: a typed time is read as meant or refused with a message, never silently changed or dropped. The new medicine schema (`docs/MEDICINE_MANAGEMENT_REDESIGN.md`) should use a time picker. Until then a cheap fix is validation on save: reject any `times` text where a fragment is not understood (my `LegacyMigration.parseTimes` already reports `unread` fragments). The legacy migration copy keeps parseTimes semantics on purpose (M1), so these inputs land in the review list. Not a data-loss defect; source-level only, not reproduced on a device.

## QA probe: emergency-contact number readers `SafetyLogic.cleanPhone / waNumber / samePhone` (local JVM, synthetic numbers, source level; `tools/safety-test/QaPhoneNumberProbeTest.kt`, report-only, `QA_STRICT_PHONE=1` strict)

`cleanPhone` is the single gate used when a contact is saved (`SafetyScreen`), when the SOS SMS is sent (`SafetySms`, `SosScreen`) and when the card is rebuilt from the cloud (`SafetyStore`). 12 probes: 6 pass (documented formats, extension text refused, 15-digit limit), **6 findings**:

| ID | Severity | Finding |
|---|---|---|
| PH-1 | **Medium** | `Char.isDigit()` accepts non-ASCII digits. A contact typed with a Hindi (Devanagari) or Arabic-Indic keyboard is accepted as valid and returned as non-ASCII digits, which an SMS cannot be sent to. The contact looks saved; the SOS to that person fails. Fix: convert any Unicode digit to 0-9 (`Character.digit`) or refuse the number with a message at save time. |
| PH-2 | Low | `0091 98765 43210` (00 international prefix): SMS is fine, but the WhatsApp link becomes `wa.me/00919876543210`, which does not open the chat. Fix: strip a leading `00` before building the wa.me number. |
| PH-3 | Low | A `+` anywhere in the text is dropped silently (`98765+43210` is accepted as `9876543210`). Refuse a plus that is not first. |
| PH-4 | Low | A 10-digit number starting 0 (`0987654321`) is prefixed with 91 for WhatsApp (`910987654321`). Such numbers are invalid in India; refuse them. |
| PH-5 | Low | `samePhone` compares only the last 10 digits, so `+1 987 654 3210` and `+91 98765 43210` are "the same phone". Used to de-duplicate; two different people could collapse into one contact. Compare the country code when both numbers have one. |

Evidence level: source and local JVM only; not run on a device. An SOS to a contact entered in non-ASCII digits is the one with safety impact (PH-1).

## QA re-verification of the REL-1 gate (PR #281 head 75192b68, commit "GATE-6/7"; local run, real Build 357 APK sha256 fda48ddd...)

| ID | Status | Result |
|---|---|---|
| GATE-6 | **Closed** | `apk_manifest_flags` wraps struct/index/value/overflow/unicode/key/type errors as `ManifestError`. 20000 further random mutations (1-3 simultaneous bit flips, seed 2026) of the real 357 manifest: no exception escapes through `apk_manifest_flags`. |
| GATE-7 | **Closed** | The debuggable flag is found by resource id 0x0101000f (name and id must agree), the application attribute table layout is validated, `REQUIRE_AAPT2=1` makes the aapt2 cross-check mandatory in the build job. My earlier name-corruption case is now rejected. `tools/release-gates/test_prod_gate.py`, Primary's fuzz tests and my `test_manifest_fuzz.py` (strict) all pass, including the Build 357 negative control. |
| GATE-8 | Open, Low | Residual: of 20000 mutations, 2 turned the real debuggable manifest into "absent = not debuggable" (e.g. a single bit at byte 31987, the high byte of the name index of the application's 5th attribute, making the index point outside the string pool). Android cannot parse such a manifest (the APK would not install), so this is not exploitable, but the gate still prints PASS for it when aapt2 is absent. Suggested fix: raise `ManifestError` when an attribute's name index is outside the string pool or its resource map. With `REQUIRE_AAPT2=1` in CI the aapt2 cross-check also applies. |

## QA property test: safety timing rules (`SafetyLogic`; local JVM, synthetic sequences; `tools/safety-test/QaSafetyRulesPropertyTest.kt`, report-only, `QA_STRICT_SAFETY_RULES=1` strict)

15 checks, **all pass, no findings**: no low-battery alert twice in one episode or inside the 6 h cooldown (2000 random 10 h battery walks), a phone at 10% unplugged is told to SEND, out-of-range levels never send, a dip inside the cooldown WAITs (not lost), threshold clamped to 5..50, arrival stages RUNNING/ASK/ALERT exact at deadline and deadline + grace, share freshness (STALE after 12 min, EXPIRED at its end), "until I stop" expires 30 min after the last update, location upload rules (25 m, 1 min, 5 min heartbeat, backwards clock uploads), 10-per-hour automatic SMS limit. Source check (not a test): the SOS SMS is sent with `automatic = false` (`SosScreen.kt:108`), so the hourly limit cannot block it; only low-battery and missed-arrival alerts are limited. Unverified: real delivery, GPS accuracy and Doze behaviour (device only).

## QA probe: non-ASCII digits in amount fields (NUM-1; local Kotlin script `tools/ci-analysis/qa_unicode_digits_probe.kts`, source level, not run on a device)

| ID | Severity | Finding |
|---|---|---|
| NUM-1 | Low (UX; Medium for users of a Hindi/Arabic digit keyboard) | 27 input filters in 18 files keep a character when `it.isDigit() \|\| it == '.'` (amounts, rates, quantities). `Char.isDigit()` is true for Devanagari and Arabic-Indic digits, so such digits stay in the field, but `String.toDoubleOrNull()` returns null for them (`"५००".toDoubleOrNull()` = null) while `toIntOrNull()`/`toLongOrNull()` accept them (= 500). Result: on a money form (e.g. "Amount paid", `FinanceScreens.kt:296/318-320`) the button stays disabled with no message, and integer fields behave differently from decimal ones. No wrong amount is saved (the button is disabled), so not a data-integrity defect. Same root cause as PH-1 (emergency contact numbers, where it matters more). Fix: one shared normaliser that maps any Unicode digit to 0-9 (`Character.digit`) in the filter, used by amount fields and `cleanPhone`. |

## QA source review: generic module form validation (`ui/modules/ModuleScreen.kt` validate, lines 76-115; source level)

- Confirms TIME-1..7: the Medicine `times` field is a plain required text field (`FieldType` default branch: only "not empty" is checked). The form already has a validated time type (`FieldType.TIME`, `ReminderRules.normalizeTime`, message "pick a time or leave it empty") that the medicine `times` list does not use. **TIME-8 (Medium):** apply the same refuse-with-a-message rule to every fragment of `times`.
- **DATE-1 (Medium):** no cross-field date check exists. A medicine with "Last day" before "Start date" is saved; the scheduler plans a day only when start <= day <= end, so that medicine silently has no reminders (the new schedule engine's migration already reports it for review). Same pattern for any module with a start and an end key. Suggest: refuse with "Last day is before the start date".
- **NUM-1 refinement:** the generic NUMBER fields DO show "is not a valid number" for non-ASCII digits (`toDoubleOrNull` null). The silent case is the dedicated money screens that disable the button with no message (e.g. `FinanceScreens.kt:296/318-320`).

## #283 verification (18 Dec, main 510e17e0 merged into the QA branch; SOURCE/UNIT level, JVM, no emulator, no device)
Strict local runs (QA_STRICT_*=1) against the merged sources:
- PH-1..5 `QaPhoneNumberProbeTest`: 12/12 pass. TIME-1..7 `QaParseTimesProbeTest`: 14/14 pass (parser `TimeText`).
- G-NET-2..5 `QaGoalNetContributionTest`: all pass. The G-NET-4/5 scan first reported a false FAIL because the save handler changed shape (`contributeToGoal` in `RecordRepository`, a `runTransaction` that recomputes from the server copy); the test now reads either shape. Source/unit only: two real phones writing at once is NOT verified.
- DATE-1 and NUM-1 `tools/ci-analysis/QaDateNumeralsProbeTest.kt`: 15/15 pass (`DateRules.orderProblem`, `asciiDigits`, `Numerals.amount/amountProblem`, "५००").
- GATE-8 `test_manifest_fuzz.py` strict on the real Build 357 APK with the merged `manifest_check.py`: all pass (truncations, bit flips, reference/int fails closed).
Residual (Low, NUM-1): stored-value readers still use a bare `isDigit()` filter (`HealthSummary:56`, `HealthScreen:247`, `AppCommands:250` phone); a record saved with non-ASCII digits before #283 reads as missing/unparsed there, never as a wrong number.
TIME-8 / medicine save path: `times` is `FieldType.TIMES`; `buildRecord` refuses unread fragments and saves `TimeText.canonical` ("HH:mm, HH:mm"); `DateRules` refuses end-before-start. Existing saved text such as "08:00 20:00" is now read as two times (before: 08:20); `TimeText.needsReview` raises a ComputedAlert. Not covered: web app/import writers (out of scope, Android only).

## Forecast / Split / Dose / Xirr / DailySteps property checks (18 Dec, SOURCE/UNIT level, local JVM)
`QaForecastPropertyTest` 12/12, `QaSplitPropertyTest` 14/14, `QaDoseAndPeriodPropertyTest` 19/19, `QaXirrLoanPropertyTest` 21/21, `QaDailyStepsPropertyTest` 17/17: no defect. Two of my own expectations were wrong and were corrected (SIP return range; XIRR residual vs documented half-paisa tolerance).
**FC-1 (Low, product behaviour, owner decision):** with NO history (first month), `Forecast` projects spend from this month's pace, so one big payment on day 1 is multiplied out: a Rs 10,000 payment on 1 Dec gives about Rs 3,00,000 projected. The class comment promises that a big first payment is "not multiplied out", but that holds only once complete months of history exist. Suggest: with no history and under about 7 days of data, show "not enough history yet" instead of a projection, or cap at the budget. Not changed by QA.

## Web compatibility audit of medicine records (19 Dec, SOURCE level only: web/health-tools.mjs, web/record-catalog.mjs; nothing executed; no Primary-owned file edited)
Audited against today's Android `DoseRules` and the announced `med-redesign` (ledger + per-time amounts, not yet pushed, so the new shape is NOT yet reviewed).
- **WEB-1 (Medium, data integrity):** `web/health-tools.mjs:223` sets `stock = current.stock + (taken ? -1 : +1)` with no floor: a web take at stock 0 gives -1. Android `DoseRules` records the dose as "short" and leaves stock at >= 0. Negative stock then shows on Android.
- **WEB-2 (Medium):** web undo always adds 1 back. It ignores `stockUsed.<slot>` / `stockShort.<slot>`. A dose that Android took while short (nothing deducted) is undone on web and INFLATES stock by 1.
- **WEB-3 (Medium):** web writes only `taken.<slot>` and `stock`; it never writes the Android per-dose markers, and (once `med-redesign` lands) never an event-ledger entry. Stock on web and the ledger-derived stock on Android can diverge for the same dose. The read-modify-write is not transactional, so a take on web and on Android at the same moment loses one deduction.
- **WEB-4 (Medium):** three different readings of one saved text. "08:00 20:00": web `medicineTimes` splits only on `, ; / newline`, so it sees one unreadable token (no dose); Android strict sees 08:00 and 20:00; Android `activeTimes` for an unreviewed legacy record keeps 08:20. The web form (`record-catalog.mjs:529`) is free text with no canonical enforcement, so web can still SAVE text that Android flags "needs review".
- **WEB-5 (to verify, not yet confirmed):** per-time amount, unit and meal instruction, frequency and status (paused/discontinued/archived) are invisible to web (it shows one `dose` text and the old `food`). Whether a web edit preserves unknown fields depends on `write()` using a merge update; confirm before the redesign ships. A web edit that sets rather than merges would DROP the new fields.
- **WEB-6 (Low):** web shows a paused/discontinued medicine as an active dose and offers "taken" for it, because it has no status field.
Recommended (owner decision, Android-only rule): until the web client is updated, either keep web medicine records read-only, or make the Android reader tolerate web's absolute `stock`/`taken.<slot>` writes (reconcile on read, flag a mismatch instead of trusting it). H14/H15 stay deferred.

## LedgerTest "pace" failures (4): independent reproduction, 18 Dec (source + local unit only)
- Reproduced on baseline `LedgerTest` (436 checks): **ALL PASSED in UTC; the same 4 checks fail in Asia/Kolkata, America/Los_Angeles, Pacific/Auckland, Pacific/Kiritimati, Pacific/Pago_Pago and Europe/London.** The failures follow the time zone of the machine, not the date (all pass on 18 Dec in UTC).
- Cause: the test fixture (`LedgerTest.kt` ~line 1403) builds a "30-day month" as epoch 0 to `30*day-1` in UTC milliseconds. In any non-UTC zone that range spans 31 local calendar days, while `BudgetPace` correctly counts local calendar days. This is a **test fixture defect, not an app defect**.
- Independent evidence on the app: `tools/ledger-test/QaBudgetPaceZoneTest.kt` runs real local-midnight months for 2026-2028, 3 times of day each (3,288 cases) in 9 zones including DST zones, Lord_Howe and +14/-11 offsets: 0 wrong.
- Owner of the fix: Primary (`LedgerTest.kt`); build the fixture from local calendar dates. Not weakened, not skipped. Re-check on the candidate head once pushed.

## Candidate `med-redesign` @ ed6a41d1: independent loan-event verification, 18 Dec (SOURCE + LOCAL UNIT only; no CI, no emulator)
- Primary's suites on the candidate head, rebuilt by QA: `LedgerTest` ALL PASSED in UTC, Asia/Kolkata, America/Los_Angeles, Pacific/Kiritimati, Pacific/Pago_Pago (pace fixture fix confirmed); `LoanLedgerTest` 18/18; `ForeignMoneyTest` 21/21.
- **QA-owned `tools/ledger-test/QaLoanEventsPropertyTest.kt`: 6,799 checks over 400 random synthetic loans, all pass** (also in 4 zones). Covers: principal conservation (instalment principal + prepaid = principal), final balance zero, never negative, prepaid equals the event amount, outstanding falls by exactly the prepayment, keep-months keeps the instalment count, keep-EMI never lengthens, bigger prepayment never leaves more interest, reversed / deleted / other-loan events equal no event, record order irrelevant, foreclosure closes with nothing outstanding and caps `prepaid` at the balance, over-payment closes counting only the balance, event before the first instalment applies.
- My older `QaLoanPrepaymentGapTest` still reports the 2 FINDINGs on the candidate, **because it records a prepayment as an ordinary instalment** (old data shape); that is not a candidate defect. LOAN-1/2/3 are fixed for the new `loanEvent` records. A prepayment entered as a plain EMI entry without `loanEvent` still lowers outstanding by only about one instalment: the UI path that creates the event is the only protection, so the Add-EMI form must not offer it as an ordinary instalment (to check on device).
- **LOAN-4 (Low, pre-existing, precision only):** `outstandingPrincipal` is the sum of per-instalment values rounded to the paisa, so on long loans it differs from the true running balance by up to about ₹1 (measured: 338 of 400 loans differ by more than half a paisa, maximum ₹1.08, 240-month loan). Same formula on baseline `main`. Not a calculation error; displayed totals and the closing balance can disagree by a rupee.
- Simplification, not a defect: a prepayment applies at the next instalment date; interest between the last due date and the prepayment date is not charged separately. State this on screen if the lender works daily.

## Candidate `med-redesign` @ ed6a41d1: medicine ledger and web compatibility, 18 Dec (SOURCE + LOCAL EXECUTION of the real Kotlin and JavaScript code; no CI, emulator or device)
- **`tools/health-test/QaMedicineLedgerPropertyTest.kt`: ALL PASSED, 189,883 checks.** 300 random single-phone sequences of take / undo / skip / refill with fractional quantities (0.5, 1, 1.5) against an independent oracle (stock, taken markers, old `stock` mirror, null-return agreement; stock never negative), plus 300 two-phone offline merges (different and same doses, both merge orders): every dose deducted once, order irrelevant. Mutation check: a deliberately wrong oracle fails 12,434 checks, so the test does detect errors.
- **`tools/web-test/qa-medicine-compat.mjs`** (23,339 checks of the web take/undo path): **candidate ALL PASSED; the same test on baseline `main` FAILS 4,916** (negative stock, undo restoring a full unit). WEB-1 (negative stock) and the unit-ignoring part of WEB-2 are therefore confirmed on baseline and **fixed on the candidate**, and unrelated Android fields are preserved on web writes (part of WEB-5, record level).
- **WEB-2b (Low-Medium, CONFIRMED by running the real Android and web code; open on the candidate):** Android takes a dose while only 0.5 of 1 tablet remains and writes `stockUsed=true`, `stockShort=true` and the ledger event, but **no `stockDeducted.<slot>`**. A web undo of that dose then restores a full dose (`stock` written as 1). Android's own count after reading the document is correct (0.5), but the web screen shows 1 until the next Android write. No data loss; the web display overstates stock by up to one dose. Suggested fix (Primary): when `stockShort` is true and `stockDeducted` is absent, either do not guess a restore amount or have Android write `stockDeducted`. Retained as a check that stays a FINDING until fixed (`QA_STRICT_WEB=1` makes it fail).
- Android and web both pair per-time quantities with the **sorted** times (checked in `MedicineModel.rows` and `medicineDoseMicros`).
- Not yet covered: WEB-3/4/6 on the candidate with synthetic data (times reading, paused / as-needed listing) and the unit-conversion regression list (L/mL, mass, repeated conversion drift).

## Candidate `med-redesign` / PR #285 @ ed6a41d1: exact-head verification, 18 Dec (source + local execution of the real code; no CI of mine, no emulator, no device)
- **Unit conversion** (`tools/health-test/QaMedicineUnitConversionTest.kt`, 26,086 checks, ALL PASSED): 1 L = 1000 mL exactly, decimals, mass (mcg/mg/g), no inference between tablet / mL / drops / mg, 2,000 random decimals x all pairs x 7 round trips with zero drift, 60 successive mL<->L unit switches keep the real quantity (95 mL), a take after the switches deducts the exact amount, undo restores exactly the take's own amount (also a short mg dose restored as 0.2 g), tablet to mL starts an explicit new count (epoch set, nothing converted).
- **Time reading, Android vs web (WEB-4)** (`tools/health-test/qa-time-diff/`, 33 strings): active readings are **identical** on both platforms; the same unclear strings are flagged for review. Legacy `"08:00 20:00"` and `"08:00 and 20:00"` are still read as **08:20** and stay active until reviewed (accepted TIME-8 behaviour: a reminder can fire at 08:20 until the person confirms).
- **WEB-6 (paused / discontinued / archived / as-needed / ended / future / deleted)**: web lists no scheduled dose for any of them; as-needed ones appear in the separate as-needed list. Confirmed on the candidate.
- **FX-3b (Medium, SOURCE-CONFIRMED, emulator check pending; the FX-3 fix may not persist):** `FinanceHome.save()` builds `data` as a copy of the existing record, `ForeignMoney.settle` then does `data.remove("rupeeAmountMissing")` (and `data.remove("sourceReviewRequired")`), but the ordinary edit path `RecordRepository.saveScoped` writes `ref.set(clean(data), SetOptions.merge())` (line ~636). A merge-set writes only the keys present; **a key removed from the map stays on the stored document**, so the stored flags remain `true`. Same for **FX-1b**: clearing the foreign section removes the five foreign keys from the map, which leaves them stored. `rupeeAmountConfirmed=true` is written, but nothing reads it (grep: only `ForeignMoney.kt`). The unit tests pass because they inspect the map, not the stored document. Fix (Primary): write `FieldValue.delete()` (or an explicit `false`) for removed keys, and make readers honour `rupeeAmountConfirmed`. Acceptance test for the emulator: save a rupee amount on an imported foreign entry, reopen it and the Accuracy check; the review must be gone. Same pre-existing pattern for `proofPhoto` removal.
- **FX-4a (Low):** per-currency totals are `Double` sums (ten entries of 0.10 give 0.9999999999999999; 1,000 entries of 19.99 give 19990.000000000135). Use minor units or `BigDecimal`. **FX-4b (design gap, helper not yet user-facing):** `perCurrency` is not called by any screen, and a refund linked to a foreign purchase carries no foreign amount, so a fully refunded USD 100 purchase still totals USD 100. **FX-1c (observation):** amount text `12,50` is read as 1250 (commas are always thousands separators); show the parsed amount before saving.
- Retained checks: `tools/ledger-test/QaForeignMoneyTest.kt` (37 checks: 31 pass, 6 FINDINGs; `QA_STRICT_FX=1` fails on them).

## Medicine matrix part 2 on candidate @ ed6a41d1 (`tools/health-test/QaMedicineMatrixV2Test.kt`; source + local unit; passes in Asia/Kolkata, UTC, America/Los_Angeles, Pacific/Kiritimati, Pacific/Pago_Pago)
- **Closed on the candidate (independently asserted against the new `MedicineModel` / `MedicineLedger` / `HealthMath`):** H4 (two phones, same dose: deducted once, both merge orders), H8 (10+5+10 mL from 100 leaves 75), H8b (60 mL at 25 mL/day reads "about 2 days"), H8c (per-time quantity and unit), H9 (every other day, weekdays, weekends, once a week, as-needed saves without times; every-day without a time is refused), H10 (skip changes no stock; partial dose deducts only what was taken), H13 (paused, discontinued, archived: no schedule rows, no forecast, history kept), and the **no-false-miss** half of H11.
- **H11b (Low-Medium, OPEN as specified):** the candidate closes H11 with `scheduleFrom` (`ModuleScreen.kt:261`): any change of times, quantities, frequency or **status** sets it to today, and adherence then counts only days from there. Earlier days are **excluded, not preserved**: after moving 08:00 to 09:00 the 7-day figure goes from 4 of 4 taken to 0 of 1 scheduled. The design note (`docs/MEDICINE_MANAGEMENT_REDESIGN.md`: "history is no longer re-judged by new times") and the owner requirement ("keeps past adherence") ask for the old figure to stay judged under the schedule in force then. `MedicineModel.versions` builds every row with `effectiveFrom = 1970-01-01` from the current record, so the versioned engine (`MedicineSchedule`, S1) is not given the history. **H11c:** pausing and later resuming erases the earlier days the same way. Suggested fix: keep schedule versions on the record (append a version with `effectiveFrom`), feed them to `versions()`, and leave `scheduleFrom` only as a fallback. Retained as FINDINGs; `QA_STRICT_MED=1` fails them.
- The original `QaMedicineMatrixTest` (old `DoseRules` path) is left unchanged as baseline evidence and still reports its 10 findings against baseline code.

## PR #285 exact-head review @ a065c5ea (19 Dec). SOURCE + LOCAL EXECUTION of the real Kotlin and JavaScript; CI results read from GitHub; no emulator or device run by QA; nothing dispatched
**Fixed and independently verified:**
- **FX-3b / FX-1b (was Medium):** removals are explicit (`Removed` marker -> `FieldValue.delete()` in `RecordRepository.saveScoped`, both the merge path and the private/shared move path). Read the code and ran `StoredMerge.after` on my own cases: stored `rupeeAmountMissing` / `sourceReviewRequired` are gone after the rupee amount and a funding source are saved, the foreign fields and `rupeeAmountConfirmed` are kept, and clearing the foreign section deletes all five foreign keys. `firebase/firestore.rules` does not restrict `expenses` fields, so the delete is allowed. The `Removed` objects do not escape to another write (the merchant review excludes the saved original). My `QaForeignMoneyTest` now asserts these on the stored record (48 checks, only the FX-4b design finding remains).
- **FX-1c:** `12,50`, `1,2`, `1,2345`, `,50`, `1,,000`, `1.234,56` are refused; `1,234.50`, `1,23,456.78`, `1,234,567` are accepted; rates too.
- **FX-4a:** per-currency totals are exact (ten x 0.10 = 1.00; 1,000 x 19.99 = 19,990.00).
- **WEB-2b:** Android now writes `stockDeducted.<slot>`; the web undo restores that amount, and gives back nothing (never a full dose) when no amount is recorded for a short dose. Real round trips (Android code and web code on the same record): Android short take (stock 0.5, 0.25) -> web undo -> Android reads exactly 0.5 / 0.25; web take -> Android undo exact when the record has a ledger. `tools/health-test/qa-roundtrip/`.
- **Pinned Save/Cancel:** read the layout (scrolling `Column` with `weight(1f, fill=false)`, error text and Save/Cancel row outside the scroll area, foreign-currency link on the receipt line). CI e2e `finance_edit_delete` 18/18 per Primary. Not seen by QA on a device; keyboard (IME) overlap with the pinned row is not verified.
- **Loan event creation:** `PrepayCard` creates `type=EMI, loanId, loanEvent=PREPAY|FORECLOSE, prepayMode, isPaid, dateMillis=now` after a confirmation dialog; `Ledger.loanStatus` reads it (`QaLoanEventsPropertyTest` 6,799 checks pass on this head; `LoanLedgerTest` 18/18).
**Regressions (all pass on a065c5ea):** `LedgerTest` in UTC, Kolkata, Los Angeles, Kiritimati, Pago Pago; `MedicineLedgerTest` 86; `ForeignMoneyTest` 32; web `health-tools` 20/20; my ledger oracle 189,883; unit conversion 26,086; matrix V2 (2 open findings H11b/c); web compat 23,339.
**Non-blocking follow-ups:** (1) legacy record with no ledger: web short take then Android undo restores 1.0 instead of 0.5 (old `DoseRules` path); (2) loan Record: no stable id (two quick taps could record twice), date is always now, no source account (the bank balance is not reduced), "close the loan" records principal only; (3) a recorded prepayment appears in the due calendar as a paid EMI row and counts in full as the month's spending (budget spike on a large closing payment): owner decision; (4) H11b/c schedule edits exclude earlier days from adherence; (5) LOAN-4 sub-rupee rounding; (6) FX-4b per-currency report and refund netting are on a later branch, as stated.

## PR #286 (Build 368 candidate) head 2f8dfe76: independent source and local-unit evidence (19 Dec 2026)
Evidence kind: source review + local unit (kotlinc 1.9.24, container only). CI at review time: tests, android-compile, assemble-debug, CodeQL, web-ui, rules, plan, build, prod-rules, 4 emulator shards green; e2e still running. No device, no emulator evidence from QA for this head.

New QA tests (QA-owned, independent of Primary's):
- `tools/ledger-test/QaLoanPaymentsPropertyTest.kt`: 400 random loans, PREPAY and FORECLOSE with random fee/split/date/account; 9,595 checks pass: split adds up and never exceeds what is owed; account outflow equals the amount once; spending equals interest + fee only; legacy (no split) records keep the old meaning; stable id; bank-debit link counts the money once and undo restores; a used debit is refused; future and pre-loan dates refused.
- `tools/health-test/QaMedicineScheduleHistoryTest.kt`: random edit/pause/resume sequences vs an oracle (schedule in force = last edit on or before the day); 31,962 checks pass in UTC, Asia/Kolkata, America/Los_Angeles; snapshots are complete; legacy `scheduleFrom` and plain records unchanged; a clock moved backwards does not rewrite a later recorded day. This closes my H11b/H11c findings in the new code path (my older `QaMedicineMatrixV2Test` still reports them because it models the old `scheduleFrom` write and is kept as baseline evidence).
- Existing suites re-run on this head: QaLoanEventsPropertyTest 6,799 pass (LOAN-4 sub-rupee gap now 0.000), QaMedicineLedgerPropertyTest 189,883 pass.

Findings (none blocks Build 368):
- **LOAN-5 (follow-up).** The payment id is loan + kind + amount + day + account, so two genuine prepayments of the same amount on the same day from the same account overwrite each other. This is the intended idempotency; the trade-off should be a conscious owner choice (a second same-day, same-amount payment is lost without a message).
- **LOAN-6 (follow-up, edge).** A closing payment dated after the loan's last scheduled due date, on a loan whose instalments are unpaid, leaves the loan open with the full outstanding principal (the event is applied only while walking the schedule). 6 of ~100 closing payments in my random set. Probably pre-existing (not introduced by this PR); needs a decision on the intended display.
- **WEB-7 (follow-up, v3.1).** Web `isSpend`/spending in `web/app.js` has no `principalPaise` rule, so the web counts the full amount of a split loan payment as spending where Android counts only interest and fees. Android and web will disagree for those records until web parity.
- Not verified: Compose screens (prepay dialog date picker, account chips, fee field) by running them; IME overlap in the dialog; FX report screen layout; Money overview shortcuts on device.

## PR #286 exact head 75db0f2a (Build 368 candidate): owner checklist result (19 Dec 2026)
75db0f2a differs from 2f8dfe76 by one line (the transaction-detail action label "Edit details"). Evidence: source + local unit; CI per the check runs on that head (e2e pending at time of writing). No device evidence.

| Owner check | Result | Evidence |
|---|---|---|
| Two identical genuine payments preserved | **FAIL (LOAN-5)** | `LoanPayments.eventId` = loan + kind + amount + day + account, so two real prepayments of the same amount, same day, same account are one record; the second overwrites the first. `QaLoanPaymentsPropertyTest` prints the FINDING; `QA_STRICT_LOAN=1` fails. |
| Retry of one payment idempotent | PASS | same id on a second save |
| Late foreclosure | PASS when dated on or before the last due date: nothing stays overdue, loan closes, paying less than the balance still closes. **LOAN-6** when dated after the last due date with unpaid instalments: loan stays open (6 of ~100 random cases; the schedule walk that applies events is the same code as in Build 367) | same test |
| Overdue balances | PASS: a prepayment on an overdue loan lowers the balance and does not turn overdue instalments into paid | same test |
| Reversal | PASS (flag or delete): loan, summary and spending behave as without the payment. No screen sets `reversed`; deletion is the user path | same test |
| Linked bank debits | PASS: the debit takes the event, the entry is merged away, money and spending count once, undo restores, a used debit is refused | same test |
| Android/web spending consistent | **FAIL (WEB-7)** | `tools/ledger-test/qa-spend-diff`: web `purchaseNetAmount` ignores `principalPaise`; e.g. a ₹1,00,000 prepayment with ₹95,000 principal counts ₹5,000 on Android and ₹1,00,000 on web (6 of 9 corpus rows differ). |
| FX report (source) | PASS with a disclosed limit: totals per currency are before refunds and the refunded rupees are shown beside them (FX-4b closed as a disclosure; QaForeignMoneyTest still lists the unnetted per-currency foreign total as a FINDING) | source + QaForeignMoneyTest (48 checks, 0 failures) |
| Navigation titles | PASS: RouteTitlesTest 4/4 (one title per route; 61 routes offered from more than one place, same name) | local unit; CI tests green |
| Transaction form / detail | PASS by source: quick actions then "More actions", Delete apart; same Edit details label (the one-line change). Tap targets: chips use Material's minimum touch size. Not run on a device. | source |
| Keyboard usability | **NOT VERIFIED; source risk UX-LOAN-1**: the prepayment confirmation dialog stacks a date button, account chips, a fee field and a note in a non-scrolling Column; with the keyboard open on a small screen the fee field and Record button may not be reachable. Needs an emulator or device check (e2e does not cover this dialog). | source |

## PR #286 exact head 563ab369: re-verification of the three proposed blockers (19 Dec 2026)
Evidence: source + local unit (kotlinc, node, container only) + CI as reported by GitHub (all check runs green). No device or QA emulator evidence. Diff from 75db0f2a: Ledger (late events), LoanPayments (operation id), FinanceScreens (operation id, scrolling dialog), web/finance-tools.mjs, tests, whats-new.

| Item | Result | Evidence |
|---|---|---|
| LOAN-5 retries vs genuine payments | **CLOSED.** One operation id per Record start (created when the confirm dialog opens, kept by the dialog); double tap, retry and offline replay rewrite one record; a second identical payment gets its own id and both survive; account falls by both, loan summary counts both. Blank id refused. | `QaLoanPaymentsPropertyTest` (9,219 checks, 0 findings, `QA_STRICT_LOAN=1` passes) |
| Deprecated 5-arg `eventId` in production | **Not used.** The only production call is `eventId(recordId, event, operationId)` (FinanceScreens.kt:1011); the deprecated overload has no caller under `app/src/main`. | grep |
| LOAN-6 before / on / after maturity, partial, reversal, reopening, net worth | **CLOSED.** My exact repro: closing payment of the full balance 60 days after the last due date now gives outstanding 0.0 and 0 overdue (was 100000.0 and 12). Primary's `LoanMaturityTest` 32/32 incl. 1/30/60/365 days, part, overpayment, reversed and deleted reopen, net worth. My 300-scenario Android-vs-web corpus includes 50+ events dated after maturity and 40 reversed events. | `qa-loan6/Loan6Repro.kt`, LoanMaturityTest, `qa-loan-diff` |
| WEB-7 Android/web spending | **CLOSED.** `qa-spend-diff` diff is empty (9 rows). | corpus diff |
| Web principal rounding / cash flow | **PASS.** `qa-loan-diff`: 300 random loans (6 to 240 months, 0 to 14 percent, 0 to 12 paid instalments, PREPAY or FORECLOSE at 5 to 130 percent of the balance, before and after maturity, 27 reversed): outstanding principal in paise, paid count, overdue count and schedule length identical on Android and web in all 300. LOAN-4 gap 0.000. | `tools/ledger-test/qa-loan-diff` |
| Scrollable prepayment dialog | **PASS by source** (`verticalScroll` on the dialog column, FinanceScreens.kt:1159). Keyboard behaviour on a small screen **not verified** (no emulator or device run of this dialog). | source |
| Regressions | QaLoanEventsPropertyTest 6,799 pass; QaForeignMoneyTest 48 checks, 0 failures (1 report-only finding: per-currency foreign total unnetted, disclosed on screen); RouteTitlesTest earlier green | local unit |

### New observation SPLIT-1 (follow-up, not a blocker): amounts above principal
`LoanPayments.split` treats everything above the principal (after the one lender-charge field) as interest on a closing payment, and as interest on a part prepayment larger than the balance. There is no way to say "penalty", "foreclosure charge as a percentage" or "excess I expect refunded", and the confirmation dialog does not show the computed principal / interest / charges before Record (it appears only afterwards in the loan's payment list). All of it counts as spending. Effects: interest and charges can be mislabelled, a refundable overpayment is a permanent expense, and any tax-record use of "interest paid" would be overstated. Suggested: show the three parts in the confirmation, label the unexplained excess "Other amount above principal (counted as interest)", and let the person edit it before saving. Not a Build 368 blocker because the cash and the liability are exact and the label is only a classification.

## PR #287 exact head d05e2a1b (Build 369 candidate): independent review (19 Dec 2026)
Evidence: source + local unit (kotlinc, node, container only) + CI as reported by GitHub (all check runs green at review time). No device or QA emulator evidence; no CI dispatch.

| Area | Result | Evidence |
|---|---|---|
| Build 368 regressions (LOAN-5/6, WEB-7) | PASS unchanged | QaLoanPaymentsPropertyTest 9,219 (strict), spend corpus diff empty, 300-scenario Android/web loan differential identical |
| Parts of a payment (principal, interest, fee, penalty, foreclosure charge, refundable excess, unallocated) | PASS: conserve the cash, remainder above the balance is unallocated (never guessed as interest, closes SPLIT-1 at engine level), spending = all but principal and excess, account falls by the whole amount once, liability falls by principal only, reversed/deleted owe nothing back | QaLoanPartsPropertyTest 9,209 |
| Scheduled EMI split | PASS: conserves the cash; a full or within-tolerance EMI carries the scheduled principal; a part payment is wholly unallocated; payment above the EMI stays unallocated; the schedule marks the instalment as before | QaInstalmentSplitPropertyTest 3,364 |
| Bank-debit match, ambiguity, link, unlink | PASS: only the same amount (to the paisa), within 7 days, same space, unused debits are offered; two fitting debits are ambiguous (no automatic link); while linked, money and spending count once; unlink restores both records, nothing stays merged; a used debit is refused. Note: after unlinking, both the debit and the recorded payment count again until the person re-links or deletes one (by design, explicit) | QaLoanLinkPropertyTest 5,600 |
| Web excess alignment (WEB-7 extension) | PASS: Android and web spend identical on the 14-row corpus including declared-excess rows | qa-spend-diff |
| Account/card search and separate payment method | Source only: search shown above 5 accounts and cards; account/card and payment method are separate groups. Keyboard use not verified. A placeholder is the only label of the search field. | source |
| **EXCESS-1** refund of a declared excess | **FINDING (proposed blocker).** `spendAmount` subtracts both `refundAmount` and `excessPaise`, and `loanExcessDuePaise` also subtracts `refundAmount`: a lender refund recorded on the payment is deducted twice (spending understated by the refund). `refundTargets` offers a payment only when the credit is at most `spendAmount(payment)`, so a payment whose expense part is below its excess cannot be the target of the lender's refund: the excess due (counted as an asset in net worth) has no UI path to clear. | QaLoanPartsPropertyTest (188 of 209 cases); TransactionUi.kt `refundTargets`; source, refund screen not run |
| **EDIT-1** editing the amount of a recorded loan payment | **FINDING (proposed follow-up; blocker if the edit form can change the amount).** The PR text says edits keep parts exact, but I find no code that does this: after an amount edit the saved parts stay, so the loan screen's "counted as spending" (interest + fees from the saved parts) disagrees with the ledger's spending (amount minus clamped principal and excess), and the parts no longer add up to the cash. E.g. ₹1,00,000 payment with ₹70,000 principal and ₹30,000 interest edited to ₹80,000: ledger spending ₹10,000, loan screen ₹30,000. Engine clamps keep cash and liability exact. | `qa-loan6/EditRepro.kt` |
