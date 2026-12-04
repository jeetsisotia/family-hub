# Installing and setting up SARAH AI

## Intended distribution: private family and relatives

SARAH AI is built for the owner's family and approved relatives, **not for Google Play Store publication**. The Android installation route is a directly shared, verified APK. The optional PWA can be used in a browser; the website may be publicly reachable but all family content must remain protected by Google sign-in, active approved membership and Firestore security rules. Do not describe a public URL as a private network.

**Before sharing a release APK:** complete code/CI checks, zero-cost audit, signature and in-place-upgrade verification against the already installed version, and the owner's explicit release approval. A development PR APK is *not* automatically a tested family release. Keep app ID `com.familyhub.app` and the same signing certificate across every update. Always check the exact artifact checksum and provenance; never ask relatives to disable Play Protect or accept a certificate/signature warning.

**For invited relatives:** send a link to the approved APK plus its checksum through a trusted private channel. Relatives install only the verified APK, sign in with Google, join using the family invitation and wait for an admin to approve them. Approval controls access; possessing the APK alone does not grant family data access. Remove/revoke inactive or lost-device accounts promptly. Provide a simple “what changed” message with each version.

**Do not use the Play Store AAB workflow for this distribution model.** `build-aab.yml` can remain in the repository as unused tooling; it is not part of the private release gate. Use APK validation and the approved direct APK release path, without enabling SMS-reading or unnecessary broad storage permissions. A new version must be an update *over* the existing app; do not recommend uninstalling or clearing app data. Backup and restore remain a separate verified feature.

## 1. Get the APK

APK builds are started manually in GitHub Actions. A push or merge does not publish an Android update. For the published app, use [GitHub Releases](https://github.com/jeetsisotia/family-hub/releases/latest); development builds are available as workflow artifacts:

1. Open **Actions → Build APK**: https://github.com/jeetsisotia/family-hub/actions/workflows/build-apk.yml
2. Open the newest run that has a green tick.
3. Under **Artifacts**, download **sarah-ai-apk**. It is a zip file; inside it is `app-debug.apk`.

You need to be signed in to GitHub to download artifacts. GitHub keeps them for 90 days. Every build is signed with the same key, so a newer APK installs over an older one and keeps everything on the phone.

## 2. Install on a phone

1. Copy `app-debug.apk` to the phone and open it.
2. If Android asks, allow installs from that app (for example Files or Chrome), then tap **Install**.
3. If Play Protect warns about an unknown app, choose **Install anyway**. It warns because the app is not from the Play Store.

You need Android 8.0 or newer.

## 3. First start

1. Tap **Continue with Google** and pick your Google account. There is no separate password or PIN.
2. You can turn on the fingerprint lock later, in **Family → Settings → My Profile**.
3. **To start a family:** type a family name and tap **Create Family Group**. You become its **Super Admin**.
4. **To join a family:** type the invite code (for example `FH-1A2B3C`), or tap **Scan the family's QR code** and scan the QR shown on the admin's phone. Then wait for an admin to approve you.
5. To show your family's code or QR, go to **Family**, then the invite card, then **Copy**, **Share** or **QR**.

## 4. Permissions (all optional)

The app asks for each permission only when you use the feature that needs it.

| Permission | What it is for | If you say no |
|---|---|---|
| Notifications | Reminders for bills, EMIs, card dues, medicines and events | You get no reminders. Everything still shows in the app. |
| SMS (sending only) | Sends SOS, safe-arrival and low-battery texts to your emergency contacts, only after you turn these on | The safety texts are not sent; SOS can still call |
| Gmail (read-only) | Finds bank alert emails and statements. Only the subject and short preview are read. | Same as above |
| Health Connect | Steps, distance, calories, exercise, sleep, heart rate and weight from Google Fit, Samsung Health or a watch | Health shows only what you log yourself |
| Physical activity | Counts steps with the phone's own sensor | No step count from this phone |
| Calendar | Finds bills and renewals in your calendar during a scan | Calendar is skipped |
| Location | Only when you share your location from the SOS screen | The SOS message is sent without a location |
| Phone | Only when the SOS button calls your emergency contact after its countdown | SOS opens the dialer instead |

SARAH AI cannot read your SMS inbox. To add bank SMS, open your Messages app, select the bank messages, tap **Share → SARAH AI**, or copy them and use **Finance → Import bank alerts → Paste SMS**. (From 2.1.117 the SMS-reading permission was removed: Google Play Protect blocks downloaded apps that ask for it. See `docs/PLAY_PROTECT_INVESTIGATION.md`.)

If Android greys out the SMS switch for the safety texts, open **Settings → Apps → SARAH AI → ⋮ → Allow restricted settings** and try again.

## 5. For the developer: building and changing the app

The app is Kotlin with Jetpack Compose, Hilt and Firebase (Auth and Firestore, on the free Spark plan).

- **Firebase project:** `family-hub-1465f`.
- **Builds:** `.github/workflows/build-apk.yml` builds the standard and SMS debug APKs when manually dispatched. Its default mode validates without publishing.
- **Emulator checks:** the same workflow installs the APK on Android API 34 and API 28 emulators. It opens screens with sample data, exercises the local test database, and uploads `smoke-test-results` and `android9-results` artifacts.
- **Unit tests:** `.github/workflows/unit-tests.yml` runs every plain-Kotlin test suite in `tools/` on each push to `main`.
- **Changing code:** use a branch and pull request. The old code-bundle upload mechanism is retired.

### Validation and release modes

Open **Actions → Build APK → Run workflow**, then select the intended branch:

| Mode | `publish_release` | Branch | Result |
|---|---|---|---|
| Validate (default) | Leave unchecked / `false` | A trusted review branch or `main` | Builds both signed APKs, runs both emulator jobs, and uploads APKs, screenshots and logs. No tag, release or branch write. |
| Publish | Check / `true` | `main` only | Reserves `build-<run number>`, builds and checks the APKs, then publishes a latest release only after the checks pass. |

Publishing requested from another branch is skipped; select `main` to publish or leave the input unchecked to validate that branch. In publishing mode, a failure after tag reservation can leave the reserved tag without a release, as before.

Validation still consumes Actions minutes, downloads dependencies and emulator images, uses the existing signing and Google client-ID secrets, and uploads signed APKs and test artifacts. Run it only for trusted code. The tests use sample data and a local `demo-familyhub` Firestore emulator; normal Firebase SDK startup may still contact the configured Firebase project. It does not deploy rules, publish Pages, or install anything on a user's phone.

Both modes retain `com.familyhub.app`, the existing signing identity and the workflow run number as the Android build number. Validation runs consume run numbers, so published release numbers may have gaps. Installing a validation artifact on a phone is a separate manual action.

Both APK variants use at most two Gradle workers, with a 5 GB JVM heap limit and a 1 GB metaspace limit for the build.

The build fails if the APK signer or Google Web client ID differs from the existing expected value, or if the client ID is missing. The smoke job also requires at least 90 passing screen checks and zero failed checks in either mode. All explicit full-smoke assertions write to the gated report, including the offline, Home, Google chip, CSV share, group call and money-answer checks that previously appeared only in the console. Negative assertions require a nonempty XML capture; missing screen data cannot pass an absence check. The Android 9 job requires a complete named installation, screen and crash-check report with zero failures; its results, UI captures and crash log are saved in `android9-results`. Artifacts can be uploaded before a later check fails; review the whole run before using an APK.

Android 9 XML captures allow at most three attempts, with a one-second pause between attempts and bounded command timeouts (20 seconds for the device dump, 10 seconds for download, and 5 seconds for other stages; a stuck host process is forcibly stopped after two additional seconds). Each invocation and attempt uses separate device and temporary files, clears old output, and requires a nonempty, well-formed UI hierarchy before publishing the XML used by assertions. Per-screen `*-capture.log` files retain the invocation, stage and command diagnostics across repeated captures. A persistent capture failure adds a failed check that a later successful capture cannot erase; inability to clear old local XML stops the script. A visible screenshot never substitutes for a missing XML assertion.

The sample browser route verifies that the unmatched demo user stays at the preparation screen with no WebView or browser menu. It does not test signed-in browsing or account-transition cleanup; those require separate device checks with an authenticated test account.

The App Hub sample check keeps the grouped list open and searches for the exact `Browser` row followed by `AI tasks`, with at most eight scrolls per target. Capture, launch, scrolling and cleanup commands have deadlines. Each inspected screen uses a unique device path and a fresh, complete App Hub UI hierarchy with a retained screenshot; missing rows, a different screen or failed captures still fail validation. This checks that the rows are listed, while the subsequent route checks cover their separate screens.

The Transactions sample check requires the visible `Not tagged` filter with a positive count. If the current month has no such filter, it keeps the activity open, taps **Last month** once through the bounded tap helper, and checks a fresh screen dump. The existing sample generator supplies both tagged and untagged entries in that period throughout the month, including the first day of a new month. Both captures require successful removal of old XML, a new device dump and a nonempty downloaded file; a failed capture, missing period control or missing final filter still fails validation. This check does not use a real account or change app data.

### GitHub secrets the build needs

| Secret | Used for |
|---|---|
| `DEBUG_KEYSTORE_BASE64` | Signing every build with the same key. That key's SHA-1 is registered in Firebase, so Google sign-in works. |
| `GOOGLE_WEB_CLIENT_ID` | Google sign-in (the Web client ID from Firebase Authentication) |

Never commit a keystore, `google-services.json` from another project, or any key. The repository is public.

### Firestore security rules

- The live rules are kept in `firebase/firestore.rules`.
- The rules that were live before v2 are saved in `firebase/firestore.rules.backup-2026-11-26`.
- To change them: Firebase console → Firestore → Rules. Paste, publish, then test in the Rules Playground.
- `firebase/README.md` lists what the rules allow.

### Plain-Kotlin tests

`tools/` has tests for the parts of the app that do not need Android:

- the money engine
- the SMS and email reader
- the statement import
- the assistant's question matching

Each folder's README shows how to run them with `kotlinc`.

### Rolling back

`backup/before-v2-2026-11-26` is the code exactly as it was before v2. Any earlier APK can also be downloaded again from its Actions run while it is kept (90 days).
