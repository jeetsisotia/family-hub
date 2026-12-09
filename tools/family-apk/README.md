# Family APK upgrade validation

The signed candidate must update Build 277 SMS in place. It must keep package
`com.familyhub.app`, the published signing certificate, and local data, and have a higher
versionCode. The historical path covers both published Build 269 editions.

| Job | Validation |
|---|---|
| build | Run the zero-cost and permission audits, build one SMS-capable APK, verify the configured signing identity, and seal the APK for downstream jobs. |
| smoke-test | Run the modern Android screen checks against the same signed APK. |
| upgrade-check | Pin the published Build 277 SMS APK by SHA-256. Test the upgrade on API 34 with `adb install -r`, checking package, signer, versionCode, local data and SMS permission state. Optional legacy checks cover API 28 and Build 269. |
| publish-release | With owner approval, dispatch from `main` with `publish_release` enabled. After successful smoke and upgrade checks, publish one `-sms.apk` asset for the in-app updater. |

A validation-only run stores the sealed candidate for one day. Emulator tests use synthetic local
records and a signed-out session. Follow the [phone checklist](../../docs/PHONE_TEST_CHECKLIST.md)
for real sign-in, family membership, records and private chat on the owner's device.
