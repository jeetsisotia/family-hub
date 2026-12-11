# Android QA matrix and cloud testing policy

Owner requirement 2026-12-11 (roadmap #172, A02 / A03 / A11): functional testing of the Android app entirely on cloud
infrastructure, ₹0, no software or configuration on the company laptop, no bypass of laptop security restrictions.
Android only; no website work.

## How it runs
Workflow `.github/workflows/android-qa.yml` + `tools/android-qa/` (see its README). It reuses the Build APK emulator
stack (KVM, `reactivecircus/android-emulator-runner`, google_apis x86_64) and the `DemoActivity` synthetic routes.

| When | Mode | Scope | Android |
|---|---|---|---|
| Pull request / branch push touching `app/**` or QA tooling | targeted | affected workspace group(s) + smoke set; shared code widens | 14 |
| Weekly (Mon 02:41 UTC) and manual before a candidate, milestone (A02/A03/A11 completion) or release | full | every route, light + dark | 14 (gate), 16 (informational) |
| `Build APK` (existing, manual) | candidate | smoke shards, signed upgrade over published baseline | 14 (+28 legacy) |

## Test data
Isolated and synthetic only: `DemoData` family, `DemoChats`, local emulator database (`store=emulator`). No real account,
Google sign-in, SMS, or family record is touched. Test accounts for authenticated paths: not created (would need credentials);
authenticated and OnePlus checks remain owner device acceptance.

## Evidence (GitHub Actions artifacts)
Screenshots (`*.jpg`), UI hierarchies (`*.xml`), per-route `result.json`/`results.jsonl`, crash/ANR `logcat-*.txt`, `qa-matrix.md/json`, `defects.md`.

## Cost and usage
Public repository: standard Linux runners and artifacts are free. `usage.py` records estimated monthly minutes in every run
summary and halts emulator jobs at 1,800 min/month if the repository is ever private (GitHub Free allowance 2,000).
No paid runner, device cloud or API is used.

**Firebase Test Lab: not enabled.** It needs a Google Cloud service-account credential and a Firebase project whose plan could
be switched to billing; the free (Spark) daily quota is small and unverifiable from CI. It adds no coverage the emulator job lacks.
Revisit only with explicit owner approval and a hard-capped no-billing project.

## Matrix (generated)
The authoritative per-screen matrix is the `qa-matrix.md` in the latest `qa-report` artifact (195 routes at creation, grouped by
the eight workspaces plus SARAH & Search and Settings & You). `matrix.json` is checked against the source on every run.

## Defect log
Confirmed defects are listed here with run link, screenshot, fix commit and re-test result.

| # | Run | Screen | Defect | Status |
|---|---|---|---|---|
| — | run 48745816417 (targeted, 20 screens, API 34) | — | 13 pass, 7 warn, 0 crash/ANR/unwired. Warn = unlabeled small tap targets (Home 'Edit', Calendar 27 controls, Finance, Assistant, Health, Activity, Agent hub); candidate design defects, not yet confirmed on screenshots. | Open |

## Physical-device acceptance (only these need the owner)
Google sign-in and real family data, real SMS ingestion/background notifications and reboot catch-up on OnePlus (Android 16),
calls/camera/biometrics, Play Protect install prompt. Checklist: `docs/PHONE_TEST_CHECKLIST.md`.
