# Family APK: upgrade over build 214 (AR-03, FR-01)

The owner's phone runs the published build 214 (`com.familyhub.app`, versionCode 214, signer SHA-256
`cb209779…576a`, SHA-1 `a07fc102…140d`). A new build may only replace it in place: same package, same
signing certificate, higher versionCode, and no uninstall or data clear.

The **Build APK** workflow (`.github/workflows/build-apk.yml`) checks this on every run:

| Step | Script | What it proves |
|---|---|---|
| build | `seal.sh seal` | The signed APKs leave the build job only encrypted with a per-run key derived from the signing secret, kept one day. No readable APK is uploaded to this public repository. |
| upgrade-check (API 34, API 28) | `check-identity.sh` | The candidate has the package, signer and a higher versionCode than the published `SARAH-AI-2.1.214.apk` (pinned by its release digest). |
| upgrade-check (API 34, API 28) | `ci-upgrade.sh` | On a fresh emulator: build 214 installs and opens; an app-private marker is written; the candidate installs with `adb install -r`; the install time, marker, databases and preferences are kept; the candidate opens without a crash. |
| smoke-test, android9-check | `seal.sh unseal` | The existing screen suites run on the same candidate. |
| publish-release | `seal.sh unseal` | Only when dispatched from `main` with `publish_release`, after all three checks pass. |

## What this does not prove

Emulators are signed out. Real Google sign-in, family membership, representative records and private chat
access after the update need the owner's phone: see `docs/PHONE_TEST_CHECKLIST.md`.

## Delivery

A validation run (`publish_release` off) produces no downloadable APK. Delivering a candidate to the
owner's phone needs a private, owner-approved destination; the existing `publish-release` job creates a
**public** GitHub release and stays reserved for an explicit owner decision.
