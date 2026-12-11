# Release safety (A03)

How an Android build reaches a public release, what can stop it, and how to roll back. The workflow is
`.github/workflows/build-apk.yml`; it runs only by `workflow_dispatch`. A release is published only when
`publish_release` is true, the run is on `main`, and every gate below passes.

## Gates, in order

| Stage | Job | Stops the release when |
|---|---|---|
| Cost | `prepare-release-tag`, `build` | `tools/cost-audit/check.py` finds an unreviewed paid component |
| Exact head | `prepare-release-tag` | the tag cannot be reserved on the current `main` commit |
| Build and signing | `build` | the APK is not signed by the release identity (cert SHA-256 `cb209779…576a`), the Web client ID differs, or a forbidden permission (receive SMS/MMS, notification listener, accessibility) appears |
| One artifact | `build` | the single SMS-capable APK is sealed with a per-run key and its SHA-256 recorded; every later job unseals it and fails if the digest differs (`tools/family-apk/seal.sh`) |
| Device behaviour | `smoke-test` (5 parallel shards) | any shard fails, is cancelled or skipped, a check fails, or the app is not running at the end |
| Combined result | `smoke-gate` | fewer or more than 5 shard reports, a check repeated across shards, any FAIL, or under 90 passes |
| Upgrade and data | `upgrade-check` | package, version or signer differ from the published baseline, or the in-place install over the baseline loses data or fails to start |
| Publish | `publish-release` | any of `smoke-test`, `smoke-gate`, `upgrade-check` is not `success` |

Separate required pull-request checks (before code reaches `main`): Unit tests (including the workflow guard
tests below), Firestore rules, Code security analysis (CodeQL), Web preview checks and account isolation,
Android compile and PR build.

## Tests that guard the gates

- `tools/workflow-test/smoke_shards.py`: the shards run every line of the smoke script exactly once, in order.
- `tools/workflow-test/smoke_gate_negative.py`: missing, empty, duplicate, failed, extra or too-few reports fail
  the gate; of all 64 success/failure/cancelled/skipped combinations of the three upstream jobs only all-success
  publishes; a push, another branch or `publish_release` false never publishes.
- `tools/workflow-test/pr_build_scope.py`: the Android PR build skips only for web/docs-only changes; every
  other change, including mixed ones, builds.
- `tools/security-check.py` and `tools/cost-audit/check.py` run in Unit tests and in the release jobs.

## Rollback

Android cannot install an older version code over a newer one, and the owner policy is in-place upgrades only
(no uninstall). A bad release is therefore rolled back forward:

1. Revert the faulty change on `main` with a normal pull request (all checks above apply).
2. Dispatch Build APK with `publish_release` true. It gets a higher build number, keeps the same package and
   signer, and the upgrade check proves it installs over the bad build without data loss.
3. Leave the bad release and its evidence in GitHub Releases for audit; do not delete tags.

The web app (GitHub Pages) deploys from `main`; reverting the change on `main` redeploys the previous behaviour.
The service worker cache name (`sara-web-vNN`) must be bumped in the revert so browsers drop the bad files.

## Measured effect of the CI work (10 Dec 2026)

| | Before | After |
|---|---|---|
| Build APK, dispatch to finish | about 64 min | 22.4 min |
| Emulator smoke critical path | 55.6 min | 16.8 min |
| Runner minutes per Build APK run (free on this public repository) | about 64 | 73.7 |
| Smoke check identities | 231 | the same 231 |

Android PR build is skipped for web/docs-only changes (12 of 70 `main` commits from 3 to 10 Dec), about 8
runner minutes each.
