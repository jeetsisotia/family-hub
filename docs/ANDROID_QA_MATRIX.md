# Android QA matrix (single Android testing inventory)

Owner requirement 2026-12-11 (roadmap #172, A02 / A03 / A11): functional testing of the Android app entirely on cloud
infrastructure, ₹0, no software or configuration on the company laptop, no bypass of laptop security restrictions.
Android only; no website work. This file is the one place that says what is tested, how, and with what result.
Owner of this file: the QA work package (WP-QA, see the coordination note on #172). The release owner publishes APKs;
QA never publishes.

## Status vocabulary
| Status | Meaning |
|---|---|
| **PASS** | Ran on the stated evidence and met every check. |
| **FAIL** | Ran and a check failed (a confirmed defect, or a harness defect still being fixed: the row says which). |
| **WARNING** | Ran; a heuristic flagged something not yet confirmed as a defect. Never used as a reason to change UI on its own. |
| **BLOCKED** | Could not be judged: the environment prevented it (system dialog over the app, missing service, needs credentials). |
| **NOT TESTED** | No automated or manual check exists yet. |

## Four separate dimensions (never merged)
| Dimension | Question | Evidence source |
|---|---|---|
| Screen availability | Does every route open, render real content, survive scroll and taps, with no crash/ANR? | `android-qa.yml` crawl (`crawl.py`), 195 routes |
| Functional acceptance | Does the feature produce the right result (saved, read back, calculated, refused)? | `android-qa.yml` e2e (`e2e.py`) on the emulator + JVM suites in `tools/*-test` (`unit-tests.yml`) + release smoke checks (`build-apk.yml`, release owner) |
| Visual inspection | Does it look right (layout, clipping, tap-target size, dark mode)? | crawl heuristics + screenshots, inspected from log thumbnails (`fetch_evidence.py`) |
| Physical-device acceptance | Does it work on the owner's real phone with real accounts? | Owner only, `docs/PHONE_TEST_CHECKLIST.md` |

## How it runs
`.github/workflows/android-qa.yml` + `tools/android-qa/` (see its README). It reuses the release workflow's emulator stack
(KVM, `reactivecircus/android-emulator-runner`, google_apis x86_64, pinned action SHAs) and the debug-only `DemoActivity`
synthetic routes. It is **not** part of the APK release path and never re-runs the release smoke checks.

| When | Mode | Scope | Android |
|---|---|---|---|
| PR / branch push touching `app/**` or QA tooling | targeted | affected workspace group(s) + 10-route smoke set (shared code widens to full) + e2e | 14 |
| Weekly (Mon 02:41 UTC) and manual at milestones (A02/A03/A11 completion, release candidates) | full | all 195 routes, light + dark, e2e | 14 (gate) + 16 (informational) |
| Release (`build-apk.yml`, release owner) | candidate | smoke shards ×5, smoke-gate, signed upgrade, Android 16 call check | 14 (+16 call) |

## Evidence without downloads
Artifact downloads are blocked from the agent environment and the owner must not download screenshots. Every run therefore
prints structured evidence into the job log: per-route `EVIDENCE` blocks (status, findings, taps, visible labels),
`::error`/`::warning` annotations, the e2e step log, and small JPEG thumbnails of every non-pass screen
(`SHOT_<id>:<base64>`). `python3 tools/android-qa/fetch_evidence.py RUN_ID OUT_DIR` turns a run's logs into
`evidence.txt` + `shots/*.jpg`. Only synthetic data is ever on screen; no credentials, tokens or personal data are logged.
Full-resolution screenshots, UI hierarchies and logcat stay in the artifacts (1–7 day retention).

## Test data and isolation
Synthetic only: `DemoData` family `demo-family`, user `demo-user`, `DemoChats`. Saves go to a Firestore **emulator on the
runner** (`--es store emulator`, debug builds only, project id taken from `app/google-services.json` but served locally by the
emulator); nothing reaches production. No real account, Google sign-in, SMS or family record is touched. Personal-space saves
land in `users/demo-user/<collection>`, Family saves in `families/demo-family/<collection>`; e2e reads both and records which.

## Screen availability (crawl)
Full run **[48779851743](https://github.com/jeetsisotia/family-hub/actions/runs/48779851743)**, commit `46fc2756`
(`[qa-full] [qa-shards=12]`): every one of the 195 routes ran on Android 14 and Android 16, in light and dark.
Counts are read from the job logs with `count_run.py` (one EVIDENCE line per route-run).

| Android | Appearance | Covered | PASS | FAIL | WARNING | BLOCKED | NOT TESTED |
|---|---|---|---|---|---|---|---|
| 14 | light | 195/195 | 164 | 2 | 29 | 0 | 0 |
| 14 | dark | 195/195 | 162 | 2 | 31 | 0 | 0 |
| 16 | light | 195/195 | 163 | 2 | 30 | 0 | 0 |
| 16 | dark | 195/195 | 161 | 2 | 32 | 0 | 0 |

- The 2 FAILs per combination are both harness or environment issues, not app defects (H3, H4 below). Each is fixed in the
  harness: `version_notes` will PASS and `assistant_voice` will be reported as BLOCKED (needs a microphone, so it
  moves to the physical-device list).
- Every WARNING is a "tappable control smaller than 48 dp" heuristic candidate (mostly top-bar chips and text fields).
  None is confirmed yet; each needs its screenshot before any UI change (rule from the owner, 11 Dec).
- From now on a full run is only labelled FULL PASS by the completeness gate in `report.py`. Missing mandatory routes,
  duplicate results, unknown statuses or missing shard reports make it INCOMPLETE. Blocked routes are listed separately.
  A run with any FAIL or BLOCKED is never a full PASS.

Route inventory is generated (`tools/android-qa/matrix.json`, checked against the source on every run: no route can be
added without appearing here). The per-route table of the latest run is the `qa-matrix.md` in the run summary/`qa-report`.

## Functional acceptance (emulator e2e, Android 14)
Gate: every expected scenario must report exactly once. A missing, duplicate or unknown status, or any FAIL, fails the job.
Only the scenarios marked *warnable* may end as WARNING, and every warning is printed in the summary.

| Scenario | What is verified (database = Firestore emulator on the runner) | `09c7dc8` [48786198940](https://github.com/jeetsisotia/family-hub/actions/runs/48786198940) | `3f7fe0f7` [48793117234](https://github.com/jeetsisotia/family-hub/actions/runs/48793117234) |
|---|---|---|---|
| calendar_tap_targets | D1 regression: every day cell ≥ 44 dp as drawn, tap selects | PASS | PASS |
| crud_notes / crud_wishlist / crud_finance | create → stored in the right scope → read back → listed after restart | PASS | PASS |
| finance_edit_delete | ₹200 → edit ₹250 (one document) → delete (soft-deleted) → gone after restart | WARN (W1) | PASS |
| finance_delete_refused | server refuses → "Delete failed" + reason + Retry, nothing removed | FAIL (W1) | PASS |
| sms_import_dedupe | sample bank SMS → N entries with exact amounts → re-import adds nothing | FAIL (harness: section tabs) | FAIL (under investigation) |
| finance_private_isolation | "Only me" stored only in `users/<uid>`, not in the Family view, listed once in Personal | FAIL (harness: below the fold) | FAIL (harness: Latest list is short) |
| finance_view_only | view-only member cannot add to Family Finance | FAIL (harness: saved view) | FAIL: **confirmed defect D3** |
| w3_row_icon_touch | effective touch area of 36 dp row icons | PASS (measured) | PASS |
| chat_send | in-memory demo chat: send shows once | WARN (harness: status lines) | WARN (same) |
| chat_live | real chat code + database: isolation, send stored once with my uid, restart, live delivery | — | PASS |
| offline_recovery | offline add → restart offline → reconnect → **one** document: ₹99, my uid, Family scope, not deleted; exactly one visible row with the amount after reconnection and after restart | PASS (old checks) | PASS (strict checks) |
| delete_ack_delayed | server answer withheld → "Deleting…"/"Waiting to sync", no Cancel/Retry, resolves once | FAIL (W1) | FAIL (harness timing) |
| delete_offline_recovery | offline delete → pending → restart offline → reconnect → deleted exactly once | FAIL (W1) | PASS |
| delete_rejected_after_timeout | refusal after the 8 s timeout: dialog open → reason + Retry; sheet closed → notice, entry back | FAIL (W1) | WARN (toast not in UI tree; entry back verified) |
| delete_rejected_after_restart | refusal arrives after the **process was killed**: persistent "Delete not completed" dialog on next start, names the entry, shown once, server untouched | — | PASS |
| w1_delete_tap_probe | 5 single taps on settled dialogs, never retried | FAIL 0/5 accepted | PASS 5/5 |

Latest fixes (`ae9d6c19`) are being retested; results go here.

### Other functional evidence
| Capability | Emulator | JVM suites (`unit-tests.yml`) | Production rules | Release smoke (`build-apk.yml`) | Physical device |
|---|---|---|---|---|---|
| Financial calculations, reconciliation | amounts asserted in e2e | ledger-test (268 checks), split-test: PASS | — | Finance rows | — |
| SMS processing, duplicate prevention | sms_import_dedupe (above) | import-test, autosms-test: PASS | — | SMS receiver checks (Build 339) | **owner: real bank SMS, reboot catch-up** |
| Personal/Family isolation, permissions | private_isolation, view_only | perms-test, security-test: PASS | **`prod-rules` job: 11 tests, isolated synthetic accounts, real `firebase/firestore.rules`** (Personal owner-only; view-only, pending, other family, signed-out rejected; mutation check proved the tests can fail) | — | owner (second account) |
| Health sync | crawl only | health-test, fitness-test: PASS | — | — | owner (Health Connect) |
| SARAH AI | crawl only | ai-test, agent-test (175), memory-test: PASS | — | ai_recat confirm → server confirmed | owner (real key) |
| Chat | see note below | chat-test, call-test: PASS | send in the app's write shape, delivery read, spoofed sender, other family, pending, admins kept out of direct chats | Android 16 call check | **owner: two real accounts, calls, camera, mic, attachments** |

**Chat: what is and is not proven.** `chat_send` runs the in-memory demo. `chat_live` runs the real chat code
against the test database, but with the QA rules (open, no sign-in). Neither proves authenticated multi-user delivery
or security. The authorization half is covered separately by `prod-rules`: authenticated synthetic accounts against
the production rules, replaying the app's own send batch. What remains NOT TESTED on the emulator is UI-level delivery
between two signed-in devices, voice/video calls and attachments. That needs two real accounts and stays on the
physical-device list.

## Visual inspection
| Check | Status | Notes |
|---|---|---|
| Tap targets ≥ 44 dp as drawn | PASS after D1 fix; ~30 WARNING candidates per combination | candidates unconfirmed; W3 measured by `w3_row_icon_touch` |
| Clipped / nearly empty screens | PASS except H3/H4 (harness) | |
| Dark mode | covered 195/195 on Android 14 and 16 (run 48779851743) | same candidate list as light |

## CI optimisation and benchmark
| Shards | Run | Wall time | Runner minutes | Longest job | Status |
|---|---|---|---|---|---|
| 12 | [48779851743](https://github.com/jeetsisotia/family-hub/actions/runs/48779851743) | 71.2 min | 780 | 37.9 min | **contaminated**: PR runs competed for runners; 24 emulator jobs exceed the 20-job concurrency limit |
| 12 | [48823940255](https://github.com/jeetsisotia/family-hub/actions/runs/48823940255) | 67.0 min | 780 | 36.1 min | complete, 0 FAIL / 1 BLOCKED per combination; up to ~32 min queueing (24 jobs > 20 limit) |
| 8 | [48838460284](https://github.com/jeetsisotia/family-hub/actions/runs/48838460284) (50-min job ceiling) | 50.7 min | 768 | 50.7 min | **unreliable**: 6 of 16 emulator jobs hit the ceiling, routes NOT TESTED, report correctly INCOMPLETE |
| 8 | [48854546404](https://github.com/jeetsisotia/family-hub/actions/runs/48854546404) (90-min ceiling) | **57.1 min** | 796 | 49.9 min | complete: 195/195 in all 4 combinations, 0 FAIL, 1 BLOCKED (`assistant_voice`, no microphone), e2e + report success |
| 6 | [48864861918](https://github.com/jeetsisotia/family-hub/actions/runs/48864861918) (90-min ceiling) | 76.1 min | 781 | 65.3 min | complete: 195/195, 0 FAIL, 1 BLOCKED; slowest |

Equivalent workload each time: 195 routes x light+dark x Android 14+16, plus the e2e scenarios. Runner minutes are
within 2% of each other (736-796 emulator + overhead), so the choice is by wall time and reliability.
**Selected: 8 shards** (default for full runs): fastest complete run (57 min), fits the 20-job limit (16 emulator jobs, no
queueing), 0 timeouts under the 90-min ceiling. 12 shards queue; 6 shards add ~19 min for no saving. The 90-min emulator
job ceiling stays (8 shards peaked at 49.9 min, right at the old 50-min limit).

### Final full regression on the PR head (emulator verification, not physical device)
Run [49903140386](https://github.com/jeetsisotia/family-hub/actions/runs/49903140386), commit d7521a9a (merged with `main`, incl. A02 live records #258), 8 shards, dispatched once with nothing else running.

| Android | Appearance | Covered | PASS | FAIL | WARNING | BLOCKED | NOT TESTED |
|---|---|---|---|---|---|---|---|
| 14 | light | 195/195 | 163 | 0 | 31 | 1 | 0 |
| 14 | dark | 195/195 | 165 | 0 | 29 | 1 | 0 |
| 16 | light | 195/195 | 163 | 0 | 31 | 1 | 0 |
| 16 | dark | 195/195 | 162 | 0 | 32 | 1 | 0 |

e2e: 18 scenarios, 16 pass, 2 recorded warnings (`sms_import_dedupe` wording, `delete_rejected_after_timeout` toast not in UI tree), 0 fail.
Blocked: `assistant_voice` (Google speech recogniser needs a microphone: physical device). Warnings are the tap-target (<48 dp)
heuristic candidates, unconfirmed (see Open items). Runner minutes 758 (first attempt 711 + one re-run of one shard),
longest job 57.4 min.

**Runner infrastructure flake (not a product result):** twice (PR run 49885781506 shard 4; this run, shard 7 / Android 16 dark)
a job died at "Install Android emulator: Premature EOF" before any test ran. The strict gate reported Android 16 as INCOMPLETE
(24 routes NOT TESTED) while the run stayed green, and a targeted run with a missing shard also passed. Fixed: targeted runs now
fail on a missing shard or planned route without a result (d7521a9a); Android 16 is a strict gate in full runs (d5712b0f); the
emulator package is pre-installed with 3 bounded attempts (4a6bf2e8). The lost shard was re-run once (one job), giving the complete result above.

### SMS duplicate-prevention evidence (emulator, synthetic data)
`sms_import_dedupe` reads the persisted documents (not the screen): importing the 6 sample bank messages must create exactly
6 new documents with distinct source keys and distinct ids (`android_import_<hash of source key>`), amounts summing to
33,413 (450 + 2,199 + 25,000 credit + 3,804 card payment + 120 + 1,840; the importer's "₹4,609 spent" headline counts only the
spending), and a second import must leave the set of stored documents and that total unchanged. Real dedupe is the
key-derived document id: identical messages collide on one id, different messages cannot. The demo fixture now uses a
stable timestamp, so identical messages produce identical keys (before, every launch minted a new minute and re-import
looked like a duplicate-creation bug). Run history: 23cc33d2 failed my own first version of the check (counted other
scenarios' keyed documents), 881b648f failed the expected total (headline vs sum of 6); both were harness assertions,
fixed without weakening the checks (stricter now: documents scoped by id, id format, per-type totals).

### Change-based selection (permanent)
`scope.py targeted` uses `impact.py`, which derives from the app source which routes a changed file can reach: a screen
file selects its own routes, a helper selects the screens that use it, new or rewired routes (compared with `main`) are
always selected, foundation code (theme, data layer, resources, build, QA tooling) selects the smoke set plus one route per
group, unreachable code selects the smoke set, docs/unit-test-only changes select nothing. e2e scenarios follow the affected
areas (all for shared code, skipped when none). The plan regenerates `matrix.json` from the source each run, so new roadmap
routes are tested automatically. `selftest.py` (plan job) guards the rules: an identical route table selects nothing, a rewired or new route is always selected, no base widens, screen files stay narrow, foundation files widen, e2e areas follow. First real targeted run (23cc33d2, QA-tooling change = shared): 40 of 195 routes, 4 shards, Android 14 light, e2e all. Full runs (weekly, `[qa-full]`, release gates) are unchanged and keep the strict gate.

Targeted PR runs use 4 shards. Ordinary pushes skip QA. The PR run on a `[qa-full]` commit is skipped, so the full push
run is not duplicated. Ordinary pushes cannot cancel a running full run.

## Cost and usage
Public repository: standard Linux runners and artifacts are free. `usage.py` records estimated monthly minutes in every run
summary and halts emulator jobs at 1,800 min/month if the repository is ever private (GitHub Free allowance 2,000).
No paid runner, device cloud or API is used.

**Firebase Test Lab: not enabled.** It needs a Google Cloud service-account credential and a Firebase project whose plan could
be switched to billing; the free (Spark) quota is small and unverifiable from CI. It adds no coverage the emulator job lacks.
Revisit only with explicit owner approval and a hard-capped no-billing project.

## Defect log
| # | Found | Screen | Defect | Evidence | Fix | Re-test |
|---|---|---|---|---|---|---|
| D1 | run 48745816417 | Calendar month grid | **Confirmed**: day was a 36 dp circle (~33 dp as drawn) | bounds + screenshot | whole 48 dp cell is the tap target (`Phase2Screens.kt`) | `calendar_tap_targets` PASS |
| W1 → D2 | runs 48776530494, 48786198940 | Finance → entry → Delete | **Confirmed app defect**: two near-identical "Delete this entry?" dialogs in a row (`TransactionSheet`'s, then `TransactionDetails`'), so the first confirmation looked ignored (5/5) | e2e UI dumps + screenshot | one confirmation: the sheet's dialog starts the delete; the second dialog only reports the outcome (`FinanceHome.kt`, `3f7fe0f7`) | probe 5/5 accepted, `finance_edit_delete` PASS (run 48793117234) |
| W2 | code review 11 Dec | Finance delete | **Confirmed**: failed delete swallowed silently | source | distinct accepted / pending / refused states; refusal after a process kill reported on the next start (`PendingDeletes.kt`) | `finance_delete_refused`, `delete_rejected_after_restart` PASS |
| D3 | run 48793117234 | Finance add (view-only member) | **Confirmed**: the form offered a Family save to a view-only member (the production rules refuse it) | e2e database check | new entries are saved for the member only, with a note (`TransactionForm`, `ae9d6c19`) | pending |
| W3 | code review 11 Dec | Module rows | 36 dp row icons; measured by `w3_row_icon_touch`; unchanged until confirmed on screenshot | e2e measurement | — | WARNING |
| H1 | 11 Dec | harness | wrong project / scope / collection | job logs | fixed | PASS |
| H2 | run 48770715374 | `call_keyboard` | test hook flagged as empty | screenshot | hooks exempt | PASS |
| H3 | run 48779851743 | `version_notes` | QA APK built with number 1 → "What's new" empty | labels | QA build uses the newest number in `whats-new.json` | next full run |
| H4 | run 48779851743 | `assistant_voice` | opens Google's speech dialog; emulator has no microphone | screenshot | reported BLOCKED → physical device | next full run |
| H5 | run 48786198940 | e2e | list checks did not scroll; saved Personal/Family view leaked between scenarios; SMS import now opens on Bills | UI dumps | scroll-aware checks, explicit view, Transactions section | run 48793117234 |

## Physical-device acceptance (only these need the owner)
Google sign-in and real family data; real SMS ingestion, background notifications and reboot catch-up on OnePlus (Android 16);
voice/video calls, camera, microphone (including SARAH voice input, `assistant_voice`), biometrics; chat delivery between
two signed-in accounts on two devices, with attachments; Health Connect permission flow; Play Protect install prompt.
Checklist: `docs/PHONE_TEST_CHECKLIST.md`.

## Coverage audit and milestone acceptance preparation (17 Dec 2026, after PR #240)
`python3 tools/android-qa/audit.py --out docs/QA_COVERAGE_AUDIT.md` (local, no CI) derives from the source: logic files no test or
workflow references (79 of 160; largest: `AiActions`, `ChatRepository`, `AlarmScheduler`, `AppCommands`, `StepTracker`,
`FamilyRepository`, `SafetyStore`, `SmsAuto`), rule collections and how often a rules test mentions them, 138 of 195 routes covered only
by the screenshot crawl (no e2e scenario opens them), `contentDescription = null` icons (94 in 34 files; decorative ones are legitimate,
confirm with screenshots first) and screens without error or empty text. Gaps are candidates, not defects. Added: production-rules
tests for shared events, tasks and trips (None/View/Edit, admin-only hard delete), private documents and live-location sharing
(17 tests, passing on the local emulator, wired into the `prod-rules` job; every collection in `firestore.rules` is now exercised).

Acceptance coverage prepared for the near-term milestones (no feature work; checks exist or are queued, and new routes join the
crawl automatically):
| Milestone | Already automated | Queued, once the feature lands or CI is coordinated |
|---|---|---|
| 2.1 Foundation | delete lifecycle, offline recovery, SMS dedupe by persisted ids, view-only Family Finance, private isolation, rules (production), listener audit | exact-record notification deep links across alerts/insights/import/shopping/health_hub; live-EXPENSE-only paise gate in `sms_import_dedupe`; double listener start on cold start |
| 2.2 Money | ledger, import, accuracy unit suites; finance e2e | reconciliation queue, split/bulk edit, receipt provenance scenarios |
| 2.3 Health | health/fitness unit suites; crawl | Health Connect and sensors are physical-device; goals/records CRUD e2e for health modules |
| 2.4/2.5 AI and design | crawl light/dark, a11y candidate list | composer Ask/Search/Do It journeys, tap-target and TalkBack checks on the confirmed candidates |
| 2.6 Family | chat database-backed e2e, rules for chats/calls/locations | two-account delivery and calls: physical device |
| 2.7/2.8 Life, tools | calendar tap targets, notes/wishlist CRUD | generic module CRUD scenarios for the other 30+ module forms (one e2e validation run, coordinated with the release owner) |
| 2.9 Final acceptance | full 8-shard regression, strict gates, signed upgrade (release owner) | physical-device list below |

### Continuation checkpoint (17 Dec 2026)
- State: PR #240 merged (f0ff1bc8); QA gates hardened (targeted and Android 16 strict, emulator pre-install retry); 8 shards, 90-min ceiling.
- Next QA work, in order: (1) the generic module create scenarios are written (`e2e.py --modules`, 25 of 44 module forms; the other 19 need a picker for a required field and are listed as unsupported in `matrix.json`) but OFF by default: validate with ONE `workflow_dispatch` (`mode=targeted`, `e2e_modules=true`) once the release owner confirms a free CI window on #172, then make them default; paise gate still to add; (2) review `docs/QA_COVERAGE_AUDIT.md` unit-test gaps with the release owner (shared app files, not mine to edit); (3) confirm a11y candidates with screenshots before any UI change; (4) per-milestone acceptance scenarios as features land.
- Rules: no APK publishing, no signing changes, no full regression outside milestone/release gates, no duplicate CI.
- Still physical-device only: SARAH voice input, two-account chat delivery, real SMS/reboot catch-up, Health Connect, Google sign-in.

### Merchant categorisation audit (logic level, Build 347 source)

`tools/ledger-test/MerchantBulkTest.kt` (synthetic data, compiled locally with kotlinc 1.9.24; not yet wired into `unit-tests.yml`, a shared file to be agreed with the release owner). 9 behaviours PASS: same-merchant spends offered (owner's Rs 217.36 / Rs 105 example), refunds/deleted/other merchants excluded, already-correct skipped, 650 matches handled in 300-capped passes, idempotent retry, totals unchanged, remembered rule lookup.

Logic-level findings (classification: **suspected source-level risk, logic behaviour reproduced, UI impact awaiting emulator reproduction**; milestone 2.2 Money):
1. `MerchantRules.matches` does not exclude `categoryConfirmed == true`, so a manually confirmed same-merchant exception is included in "Apply to all N" with no per-record deselect.
2. The dialog shows a count only (no per-transaction preview, selection, Select All/Clear All, search or date filters) versus the owner's complete-preview requirement.
3. `matches` compares category strings exactly, while `Recategorize.forIds` normalises names; case/whitespace variants are treated differently.
No application code was changed; reported to the release owner for a decision.

### Independent review of #264 / #265 and the 17 Dec acceptance addendum (source level, offline)

**Local deterministic tests added (QA-owned, synthetic data, compiled with kotlinc 1.9.24, all PASS on main bce10b3):**
- `tools/ledger-test/QaIntegrityTest.kt` (25 checks): `MerchantRecategorize` (manual exceptions protected by default and writable when hand-selected, already-correct never written, Personal/Family same-id kept apart, income/other merchants/transfers/card repayments excluded, only category fields written with Undo values, exact-paise selected total, 1,203 matches batched within the 450-write limit, Retry writes only what is left and skips entries deleted meanwhile) and `Reconciliation` (exact paise, pending/failed excluded, duplicate and unlinked detection, adjustment preview, same document id on repeat submission so no duplicate adjustment, no adjustment before the opening date).
- `tools/health-test/QaHealthIntegrityTest.kt` (19 checks): `DoseRules` (5 replays of one dose deduct once, one deduction per slot, never below zero, Undo restores exactly one, malformed slots rejected, similar-name/ambiguous medicine returns "ask" rather than guessing) and `PeriodRules` (overlap, same-day, edit-self, future start, ongoing-period rules).
Not wired into `unit-tests.yml` (shared file): proposed to the release owner on #118.

**Status of earlier merchant findings:** #264's `MerchantRecategorize` resolves them (manual exceptions protected, selectable rows, batching, Retry). Closed as *resolved in source*; on-screen behaviour still needs emulator acceptance in a free CI window.

**New findings against the approved #172 addendum (all SOURCE-LEVEL, read from Build 349 candidate code; none reproduced on a device or emulator; classification = requirement not yet met, scheduled under the existing milestone, except privacy items flagged for prompt review):**
1. *Search privacy (2.1/A02, 2.4/A06):* `ui/search/SearchScreen.kt` sends the typed text automatically, after a short pause, to connected apps (GitHub/Todoist/Trello, 3+ characters) and to Wikipedia (4+ characters) with no user action. Recent searches are stored in one device-wide preference (`universal_search`), not scoped per account. Needs: local-only default, explicit action for external search, per-account recent searches, switch/revocation tests. Intentional "Search Google" chip stays.
2. *Backup scope (2.1/A02/A11):* `ui/settings/DataToolsScreen.kt` restore decides "already exists" and verifies by bare record id per collection (no Personal/Family scope), so a record with the same id in the other scope can be skipped or falsely verified. The backup file stores `familyId` but restore never compares it with the current family, so a backup from another family can be restored into the current one by an admin. No preview of conflicts/duplicates.
3. *Backup completeness:* local photos are exported via `LocalPhotos.export`; a missing or unreadable picture is not reported, and the success message counts entries only. Memory photo parts are fetched with no check that every part arrived.
4. *Encrypted backups (2.1/A02, 6.1):* backup is plain JSON with a safe-keeping reminder; no password-protected option or explicit unencrypted-export disclosure of scope. Planned.
5. *Alarm capacity (2.1/A02, 2.7/A09, 2.8):* `work/AlarmScheduler.kt` plans at most 80 upcoming alarms (`take(80)`), replenished by `ReminderWorker`/app start. No in-app display of the next occurrence or scheduling status was found in this review. Acceptance tests to prepare: capacity boundary (81st alarm), replenishment after the 80th fires, missed occurrences after reboot, DST/time-zone shifts.
6. *Recurring edit scope (2.7/A09):* "this / this and following / series" is a roadmap requirement; not implemented yet. Tests stay inactive until it lands.

### #265 (Money 2.2 category-rule management) — QA addendum, main dcb3953f
`QaIntegrityTest.kt` now has 38 checks (13 added, all PASS): turned-off rules are listed but categorise nothing, deleted rules neither listed nor used, most-specific rule wins, Reapply scope (an "Swiggy Instamart" rule covers Instamart entries only, not plain Swiggy; deleted excluded), rename/merge/delete follow-through (`Recategorize.dependents`: rules and subcategories follow a rename, delete turns rules off and promotes subcategories, merge into own subcategory never nests it, same-name rename writes nothing), and new imports use the renamed category. Source-derived matrix regenerated: 198 routes; new: `investments_home`, `merchant_rules`, `money_plans` (tested automatically by the next targeted/full run). Total local QA checks: 38 + 19 = 57, plus 10 restoration-scope rules tests. No defect found in #265 at logic level; on-screen behaviour still needs emulator acceptance.

### Health acceptance addendum (offline)
`QaHealthIntegrityTest.kt` now has 27 checks (8 added, PASS; now in QaHealthAdherenceTest.kt): `DoseRules.slot` and `HealthMath.slot` give the same dose identity (so doses marked through any entry point count in adherence), 60-minute grace boundary, duplicate times not double counted, start/end day bounds, no percentage when nothing was due, rounding, and Undo markers. Reviewed #264's workout save (`gym_<start>` id, in-progress sets saved across recreation, save button disabled while saving): no defect found at source level; persisted-record assertions are prepared in `docs/QA_ACCEPTANCE_HEALTH_2_3.md` (Ready/Gated/Device) for the next agreed CI window. Local totals: 38 money + 27 health = 65 checks, plus 10 restoration-scope rules tests.

### Build 350 candidate (#267): search privacy and scoped restoration
Independent logic checks added and passing: `QaRestorePlanTest.kt` (35), `QaHealthAdherenceTest.kt` (8, moved out of `QaHealthIntegrityTest.kt` so that suite keeps compiling with only DoseRules and PeriodRules as `unit-tests.yml` expects). Local totals: money 38 + health 27 (19 + 8 adherence) + restore/search 35 = 100 checks, plus 10 restoration-scope rules tests. No defect found in #267 at logic level. Emulator proof and the encrypted-backup requirement remain open.

### Independent validation of Builds 350 and 351 (main 2c54a6cb), logic level, offline

New local suites (all PASS; FINDING lines are reproduced behaviours, not failures): `tools/ledger-test/QaMoney22Test.kt` (45 checks + 4 findings: budget rollover/pace, net-worth history, salary, insurance claims), `tools/import-test/QaForeignSmsTest.kt` (14 checks + 2 findings: foreign-currency SMS), `tools/restore-test/QaRestorePlanTest.kt` (35), `tools/health-test/QaHealthAdherenceTest.kt` (8). Not yet in `unit-tests.yml`: QaMoney22Test, QaForeignSmsTest, QaRestorePlanTest, QaHealthAdherenceTest (the 43 additional tests = 35 + 8; the two newest suites are extra).

**Build 350 (#267, search privacy + scoped restore): no defect found.** Typing sends nothing; external destinations only after a tap; per-account recents and seeds; cross-family restore refused; scoped keys everywhere; retry plans no writes; verification by scoped key.
**Build 351 (#268, Money 2.2): no defect in rollover, pace (India), net-worth snapshots, insurance claims or the common foreign-currency SMS shapes.** Classified findings:
| # | Behaviour (reproduced at logic level) | Classification | Milestone |
|---|---|---|---|
| F1 | A mid-month bonus tagged Salary moves the "usual salary day" (median of each month's last credit day) to the bonus day, so a genuinely late salary is not flagged | confirmed logic-level defect, low impact | 2.2 salary tracking |
| F2 | "Salary advance repaid to friend" (income with a salary word) counts as salary | suspected heuristic limit (word-based) | 2.2 |
| F3 | `BudgetPace` divides by a fixed 24 h: in a DST time zone (clocks back in the month) the last day reports 1 day left | confirmed logic-level defect, no impact in India (no DST), matters for travel/other zones | 2.7 time-zone/DST |
| F4 | `USD25.00` (no space) is not recognised as foreign, so the following rupee limit is imported as the spend (₹90,000 in the test) | confirmed parser defect for that SMS shape; how common that shape is is unknown | 2.2 foreign currency |
| F5 | A rupee limit stated before the foreign spend ("Avl Lmt INR 1,23,456. USD 25.00 spent…") is imported as the amount | confirmed parser defect, unusual message order | 2.2 foreign currency |
| F6 | AI create actions (`applyAction` → `saveScoped(..., existing = null)`) get a random new document id each run, so a retry of a failed card whose first write did reach the server would create a duplicate; double tap while saving is already blocked, and categories are guarded by an exists check | suspected source-level risk awaiting reproduction (needs a failed-after-commit emulator fixture) | 2.4/A06 AI actions |
Planned improvement already on the roadmap and not a defect: recording foreign-currency spends with their currency (named by the release owner as still open in 2.2).
Acceptance for F6 (gated on a fix or an agreed CI window): run the same card twice after a simulated failure and assert exactly one persisted record per intended action, by stable id, with the card showing done only once.

### Edit-conflict merge and shared-capture rules (logic level, main 2c54a6cb, offline)
`tools/sync-test/QaSyncCaptureTest.kt` (16 checks PASS + 4 findings; strict mode `QA_STRICT=1` turns findings into failures): conflict detection lists exactly the fields another person changed, own saves and older copies are not conflicts, scope and id come from the path (forged `_private` or `id` cannot cross scopes), 20 MB boundary, mismatched copy sizes refused, inbox full refuses instead of dropping.
| # | Behaviour reproduced | Classification | Milestone |
|---|---|---|---|
| S1 | `SyncMath.merge` compares values with `!=`: an amount that is `100` (Long) when the form opened and `100.0` (Double) when saved counts as "edited by me", so my unchanged amount silently overwrites the other person's newer `150` | confirmed logic-level defect; practical reach depends on whether a stored value comes back as Long while the form returns Double (needs an emulator fixture: edit the same expense on two phones) | 2.1/A02 offline and conflict rules |
| S2 | Same cause in `changedFields`/`conflict`: `100` vs `100.0` is listed as a changed field (spurious conflict warning) | confirmed logic-level, low | 2.1/A02 |
| S3 | A field removed in my copy is kept from the other person's copy (merge cannot express a removal) | suspected, low (forms usually blank a value rather than remove it) | 2.1/A02 |
| S4 | Captures saved before owners were recorded stay visible to every account on the phone | documented limit in `CaptureRules` ("nothing disappears"); owner decision on legacy captures belongs to A11 | 2.1/A11 |

### Goal contribution history (logic level, main 2c54a6cb, offline)
`tools/phase3-test/QaGoalHistoryTest.kt` (4 checks PASS + 2 findings; `QA_STRICT=1` makes findings fail): running total exact in paise, newest first, withdrawals clamp at zero, completion recorded once.
| # | Behaviour reproduced | Classification | Milestone |
|---|---|---|---|
| G1 | `Goals.contributionFields` keeps only the newest 200 contributions in the goal record (`take(200)`) while `savedInr` keeps counting. With 250 synthetic contributions of ₹100.01–₹102.50 the saved total is ₹25,313.75 but the history holds 200 entries and the per-member breakdown adds up to only ₹20,301.00, so the screen's per-person totals no longer add up to the total | confirmed logic-level defect (data completeness; needs 200+ contributions to a single goal, so low frequency); fits the roadmap's "accessible complete history" | 2.2 goals / 2.1 A02 |
| G2 | `AgentRouting.save` keeps only 60 agent tasks (`list.take(60)`) in phone storage, so the 61st task silently drops the oldest | suspected source-level risk (Android SharedPreferences; not run locally) | 2.4/A06 |
