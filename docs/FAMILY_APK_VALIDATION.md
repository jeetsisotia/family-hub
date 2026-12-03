# Validate the first family-only Android update

Use a private, non-synced Linux workspace. The public Build APK workflow uploads the standard and SMS APKs even with publishing off. Its smoke jobs download the standard APK again. A GitHub login with repository read access permits artifact download. Short retention does not restrict access to relatives. Keep Build 214 and the public in-app updater as they are for the first manual rollout.

## Build and validate locally

Use only a host already authorized to build with the existing signer. If that signer is available only inside the existing GitHub workflow, the local signed build is blocked. Do not export the secret, create a replacement key or dispatch Build APK. The validator can also accept an already authorized, privately built standard APK. Keep inputs, Gradle outputs and temporary directories outside shared or backed-up paths.

On an authorized host, use a clean checkout of the intended commit, preinstalled Gradle 8.11.1, JDK 17, Android SDK 36 and cached dependencies. Keep the existing Google client configuration. Select a version code above 214 and above all builds previously distributed to the recipients. Set FH_BUILD_NUMBER in the environment. Run in a network-isolated environment with Gradle publishing and remote caches disabled.

```bash
bash tools/family-apk/build-local.sh
```

Use a trusted copy of the standard Build 214 APK. Start two fresh, disposable Google APIs x86_64 emulators (API 34 and 28) with no accounts or private data. Isolate the host and emulator network from external services while allowing the local Firestore emulator on port 8080 for project demo-familyhub. Use GNU Linux tools, ImageMagick, Python 3.11+ with PyYAML, adb, aapt2 and apksigner on PATH. Select each serial from adb devices. From the candidate checkout run

```bash
python3 tools/family-apk/validate.py /private/build-214.apk \
  app/build/outputs/apk/debug/app-debug.apk --api34 emulator-5554 --api28 emulator-5556
```

The command verifies the package, existing signing identity and increasing version code, installs Build 214, writes a random app-private marker and checks it after replacement on each emulator. It reuses both Build APK smoke scripts and their result checks locally, discards temporary screenshots and prints the tested APK hash after success. Dispose of the test emulators afterward. The marker covers Android app-private file retention. Before rollout also seed representative synthetic app records and preferences in Build 214 on an authorized test device, upgrade in place, then reopen and verify records, preferences, sign-in, offline edits, reconnection and isolation across account/family switches.

## Test restricted manual delivery

First test a harmless file in an existing owner-controlled, verified ₹0 location supporting named recipients. Disable public, organization-wide and link access. In separate sessions, verify that an invited relative can download and an unrelated signed-in account and signed-out browser cannot download the same URL. Revoke the invited account and repeat the download check in a fresh session. Record outcomes without identities or private URLs. Revocation cannot recall downloaded copies.

Before requesting approval, record the candidate commit, package/version, signer match, APK checksum, both emulator results, physical-device data checks, delivery access results and #91 evidence. After explicit owner approval, apply the tested permissions to the exact APK and recheck access and downloaded checksum. Keep private in-app update delivery as a separate project. Do not attach a family APK to a public workflow, issue, PR or release.
