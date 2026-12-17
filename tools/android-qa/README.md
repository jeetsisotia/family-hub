# Android cloud QA (no laptop software)

Everything runs on GitHub-hosted runners. Nothing is installed on, or run from, a company laptop: you only
click **Actions → Android QA (cloud emulator) → Run workflow** in a browser, or let a pull request trigger it,
then download artifacts from the run page.

| Piece | What it does |
|---|---|
| `build_matrix.py` | Derives `matrix.json` (every screen route, with workspace group) from the app source; `--check` fails CI when a new route is missing, so the matrix cannot go stale. |
| `scope.py` | `targeted` picks the routes a change can affect plus a 10-screen smoke set; shared code (theme, data, navigation, build files) widens it; anything unmapped widens, never narrows. `full` = every route. |
| `crawl.py` | On the emulator: opens each route through `DemoActivity` (built-in synthetic family, signed out, no real data), captures screenshot + UI hierarchy, scrolls, taps up to N controls (skipping sign-out/delete), detects crash/ANR/blank/unwired screens, 48dp targets, unlabeled icons, clipped content. |
| `report.py` | Merges shards into `qa-matrix.md/json` and `defects.md`; `--gate` fails on crash/ANR/functional failures. |
| `usage.py` | Cost guard: estimates this month's Actions minutes, writes them to the run summary, skips emulator jobs past the budget if the repository ever becomes private. |

## Modes
* **targeted** (pull requests, branch pushes): changed areas only, Android 14, light theme, 4 taps per screen.
* **full** (weekly Monday schedule, manual before a candidate/milestone): all routes, light + dark, Android 14 (gate) and Android 16 (informational), 3 taps per screen, 12 shards.

## Artifacts per run
`qa-plan` (routes tested), `qa-results-api<N>-shard<K>` (per screen: `base.jpg`, `scroll-N.jpg`, `tap-N.jpg`, matching `*.xml` UI hierarchies, `result.json`, `results.jsonl`, `logcat-*.txt` for crashes, `logcat-full.txt`), `qa-report` (`qa-matrix.md`, `qa-matrix.json`, `defects.md`). The run summary shows the matrix, defects and usage.

## Defect loop
1. Run → read `defects.md` and open the cited `base.jpg`/`tap-N.jpg` to confirm each finding (detectors are heuristics: warn = candidate, fail = broken).
2. Fix the confirmed defect in the app source; record it in `docs/ANDROID_QA_MATRIX.md`.
3. Push: the targeted run re-tests only the affected workspace group. Repeat until clean; run `full` before a candidate.

## Limits (honest)
* Screens are exercised with synthetic data through the demo harness; real Google sign-in, real SMS, OnePlus battery policy and
  hardware features (camera, biometrics, NFC) need the owner's physical device — see `docs/PHONE_TEST_CHECKLIST.md`.
* Upgrade/signing checks stay in `Build APK` (they need the family signing identity); this workflow signs with a throwaway debug key.
* Firebase Test Lab is **not** used (see `docs/ANDROID_QA_MATRIX.md`).
