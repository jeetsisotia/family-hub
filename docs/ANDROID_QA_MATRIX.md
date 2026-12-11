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
| Group | Routes | Light (API 34) | Dark (API 34) | API 16 |
|---|---|---|---|---|
| Money | 46 | targeted runs: PASS on routes run | NOT TESTED (full run pending) | NOT TESTED |
| Life | 37 | targeted: PASS on routes run | NOT TESTED | NOT TESTED |
| Family | 23 | targeted: PASS (calendar after fix) | NOT TESTED | NOT TESTED |
| SARAH & Search | 19 | targeted: PASS on routes run | NOT TESTED | NOT TESTED |
| Settings & You | 17 | targeted: PASS on routes run | NOT TESTED | NOT TESTED |
| Health | 14 | targeted: PASS on routes run | NOT TESTED | NOT TESTED |
| Home & Living | 13 | NOT TESTED | NOT TESTED | NOT TESTED |
| Studio & Tools | 10 | NOT TESTED | NOT TESTED | NOT TESTED |
| Work & Learning | 10 | NOT TESTED | NOT TESTED | NOT TESTED |
| Travel & Vehicles | 6 | NOT TESTED | NOT TESTED | NOT TESTED |
| **Total** | **195** | targeted subset only | full run pending | full run pending |

Route inventory is generated (`tools/android-qa/matrix.json`, checked against the source on every run: no route can be
added without appearing here). The per-route table of the latest run is the `qa-matrix.md` in the run summary/`qa-report`.

## Functional acceptance
| Capability | Emulator e2e (this workflow) | JVM suites (`unit-tests.yml`) | Release smoke (`build-apk.yml`) | Physical device |
|---|---|---|---|---|
| Create / save / retrieve records | **PASS** (run 48776530494): notes → `families/demo-family/items`, wishlist → `users/demo-user/items` (Personal), finance → `expenses`, read back from the test database; finance also in the list after a cold restart | sync-test | ai_recat saves + reads back from the test database | owner |
| Edit / delete records | **PASS** Finance (run 48776530494): ₹200 → edit ₹250 (one document, shown after restart) → delete (soft-deleted, gone after restart). **WARNING W1**: first tap on the confirm dialog's Delete was ignored, second worked. Other modules: NOT TESTED | sync-test, perms-test | — | owner |
| Financial calculations, reconciliation | NOT TESTED on emulator | ledger-test (268 checks), split-test: PASS | Finance rows | — |
| Automatic SMS processing, notifications | NOT TESTED on emulator (release owner covers) | import-test, autosms-test: PASS | SMS receiver: refusal, no message text in log, real SMS wakes app: PASS (Build 339) | **owner: OnePlus Android 16, real bank SMS, reboot catch-up** |
| Personal / Family permissions, account isolation | NOT TESTED on emulator | perms-test, security-test: PASS; Firestore rules tests: PASS | — | owner (second account) |
| Health sync | NOT TESTED on emulator | health-test, fitness-test: PASS | — | owner (Health Connect) |
| SARAH AI responses / actions | NOT TESTED on emulator | ai-test, agent-test (175 checks), memory-test: PASS | ai_recat confirm → change → server confirmed | owner (real key) |
| Chat, calls, attachments | NOT TESTED on emulator | chat-test, call-test: PASS | Android 16 call check | **owner: real call, camera, mic** |
| Navigation, forms, search, filters, settings | crawl taps (≤4/route) | nav-test, search-test: PASS | — | — |
| Offline behaviour and recovery | NOT TESTED (`store=offline` route exists) | sync-test | — | owner (airplane mode) |
| Calendar day selection (regression for D1) | **PASS** (31 cells ≥ 44 dp as drawn, tap works) | — | — | — |

JVM "PASS" = the suite is green on `main` in `Unit tests`; it proves logic, not the screen.

## Visual inspection
| Check | Status | Notes |
|---|---|---|
| Tap targets ≥ 44 dp as drawn | PASS after D1 fix | detector is viewport-aware; compact phones render at 0.92× by design (Theme.kt, owner-approved 4 Dec) |
| Unlabelled icon buttons | WARNING where flagged; confirm on screenshot before any change | |
| Clipped / nearly empty screens | PASS on targeted runs after system-dialog handling | 10 earlier "empty" fails were an emulator "Launcher isn't responding" dialog, now dismissed and reported as BLOCKED if it persists |
| Dark mode | NOT TESTED (full run pending) | |

## CI optimisation and benchmark
| Shards | Wall time | Runner minutes | Status |
|---|---|---|---|
| 12 | — | — | NOT TESTED (full run pending) |
| 8 | — | — | NOT TESTED |
| 6 | — | — | NOT TESTED |
Targeted PR runs use 4 shards (≈ 20 routes). Emulator boot ≈ 2–3 min per job; per-route ≈ 20–65 s.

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
| D1 | run 48745816417 | Calendar month grid | **Confirmed**: day was a 36 dp circle (~33 dp as drawn), below the 44 dp minimum | UI hierarchy bounds + screenshot | whole 48 dp cell is the tap target (`Phase2Screens.kt` MonthGrid, PR #240) | e2e `calendar_tap_targets` PASS |
| — | run 48745816417 | Home "Edit", Agent hub star, 4 others | Not defects: nodes partly off-screen measured as small; real IconButtons are 48 dp | screenshots + bounds | detector made viewport-aware | no longer flagged |
| H1 | e2e runs 11 Dec | test harness | e2e read the wrong project (sparse checkout lacked `google-services.json`) and only the Family path; notes/wishlist live in `items` | job logs | harness fixed (PR #240) | e2e PASS, run 48776530494 |
| H2 | run 48770715374 | `call_keyboard` | "nearly empty" FAIL: route is a test hook (deliberate black placeholder) | screenshot | hooks marked `kind: hook` in `matrix.json` | crawl PASS |
| W1 | run 48776530494 | Finance → entry → Delete → confirm | First tap on the dialog's **Delete** (after 1.2 s) did nothing; second tap deleted. Not yet confirmed as a defect (could be emulator input timing) | e2e step log | watch; confirm on more runs / owner device | WARNING |
| W2 | code review 11 Dec | Finance entry delete (`FinanceHome.kt` TransactionDetails) | A failed delete is swallowed silently (`catch (_: Exception) { }`): the user is not told. Reported to the release owner (app code outside WP-QA) | source | — | WARNING |
| W3 | code review 11 Dec | Module rows (`ModuleScreen.kt`) | Row Delete/Call icons are `IconButton` sized 36 dp (~33 dp as drawn). Candidate tap-target defect; confirm on screenshot before any change | source | — | WARNING |

## Physical-device acceptance (only these need the owner)
Google sign-in and real family data; real SMS ingestion, background notifications and reboot catch-up on OnePlus (Android 16);
voice/video calls, camera, microphone, biometrics; Health Connect permission flow; Play Protect install prompt.
Checklist: `docs/PHONE_TEST_CHECKLIST.md`.
