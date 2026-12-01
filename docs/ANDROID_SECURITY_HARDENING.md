# Android security hardening — 1 December 2026

This patch preserves `com.familyhub.app`, the Firebase project and existing records. It is a focused set of defensive fixes; it is not a penetration-test certificate or a claim that the installed app is already protected.

## Changes

- **App lock fails closed.** If Android cannot authenticate the person, the app reports the problem and stays locked. An unlocked state is no longer restored after activity/process recreation. The one-minute background timeout uses monotonic elapsed time.
- **Backups use an allowlist.** Android cloud backup and device transfer include only the display and language preference files. Authentication tokens, API keys, WebView sessions, databases, captured files and future app files are excluded by default. Existing on-device and cloud data is not deleted. Before replacing a phone, export any local-only information you need: it will no longer be copied by Android backup/transfer. Cloud-synced records can be fetched after sign-in.
- **Browser URLs are parsed before use.** File, content, JavaScript, top-level data/blob and malformed URLs are not loaded as browser pages. Embedded username/password credentials, backslashes, control characters, missing hosts and invalid ports are rejected. The service browser accepts HTTPS pages; general browser HTTP navigation retains the platform's existing network security restrictions.
- **Agent navigation is checked at execution.** The agent can navigate only to valid HTTPS addresses. If the page URL changes while a model reply or an approval is pending, the agent observes the current page again before acting.
- **Websites cannot supply Android actions.** External-app links require a top-level user gesture and confirmation. Parsed `intent:` links are rebuilt as `ACTION_VIEW` with `CATEGORY_BROWSABLE`; page-supplied actions, explicit components, selectors, extras, ClipData and permission grants are discarded. Links targeting the app's own package or callback scheme are rejected.
- **Website permissions identify the requester.** Camera, microphone and location requests are limited to the current HTTPS top-level origin, including its effective port. The confirmation names that origin, and a navigation to another origin invalidates a pending approval. Private tabs do not reuse or persist remembered permission grants.
- **Service browser defaults are explicit.** Mixed content and third-party cookies are blocked, Safe Browsing is enabled, and the UI asks the user to check the address instead of claiming every navigated site is official.
- **App network traffic defaults to HTTPS.** The manifest explicitly disables cleartext traffic, including on older supported Android versions. The existing debug-only Firestore-emulator exception remains for local tests.
- **Vault slots are bound to their owner.** New secrets use SHA-256 identifiers instead of colliding 32-bit `String.hashCode` slots. AES-GCM authenticates the complete slot as additional data, so copying encrypted values between slots fails. Personal connector tokens are also scoped to the current Firebase UID; a token check that finishes after an account change cannot save into the new account. AI preferences use the same SHA-256 account naming policy.
- **An account change closes the in-app browser session.** Both browser entry points wait for cleanup before creating a page. Old WebViews are stopped and destroyed, website permissions/history and HTTP/client-certificate authentication preferences are cleared, and AndroidX WebKit's completion-aware deletion clears cookies, site storage, network cache and service workers. A generation gate rejects late cleanup callbacks after another account change. A known same-account browser profile survives a normal process restart; an unowned profile from an older installation is cleared on first use. Bookmarks and downloaded files remain intact.
- **Unavailable cleanup fails closed.** The app includes pinned AndroidX WebKit 1.13.0 and checks `DELETE_BROWSING_DATA` support at runtime. An outdated Android System WebView, a timeout or a failed teardown cannot open the previous person's profile for the next person. The browser offers retry and an explicit device-browser fallback; the rest of the app remains usable.

## One-time upgrade behavior

Old `k_…` vault entries do not contain trustworthy ownership metadata. The app removes those entries rather than guessing an account from a 32-bit hash or assigning a device-wide token to whoever signs in next. **Existing AI provider keys and personal connector tokens must be entered again.** The career profile used the same legacy encrypted store, so its locally saved fields also need re-entry. This does not delete Firebase records, files, bookmarks or other app databases. AI settings/usage kept under the old hash-based names start with safe defaults rather than being attributed to an unverified owner.

Websites inside the app will require sign-in again after the first upgrade cleanup and each Firebase account change. Device-browser and other apps' sessions are unaffected. Bookmarks and download metadata remain device-wide, so this patch does not claim that all local content is separated by account.

The concurrent `feature/sarah-free-routing-account-isolation` PR (#24) was reviewed. Its `blob_…` encrypted records are left untouched. It introduces a separate SHA-256 blob format for AI keys and memory, but retains the legacy vault methods for other callers and does not reset WebView sessions. Reconcile its AI key call sites with the owner-bound format before merging that feature branch; do not re-enable legacy-slot adoption. This patch does not merge that branch or migrate the general database.

## Regression verification

The standalone suite uses production URL/permission policy code:

```bash
kotlinc app/src/main/java/com/familyhub/app/core/security/WebUrlPolicy.kt \
  tools/security-test/WebUrlPolicyTest.kt -include-runtime -d /tmp/web-url-policy-tests.jar
java -jar /tmp/web-url-policy-tests.jar

kotlinc app/src/main/java/com/familyhub/app/core/security/AccountSecrets.kt \
  app/src/main/java/com/familyhub/app/core/security/AccountSessionGate.kt \
  tools/security-test/AccountSecretsTest.kt -include-runtime -d /tmp/account-security-tests.jar
java -jar /tmp/account-security-tests.jar
```

The URL suite checks normal navigation and 62 malformed-URL, app-link and origin-permission scenarios. The account suite checks 37 ownership, authenticated-encryption and lifecycle cases, including a real legacy hash collision, ciphertext copied between users, tampering, sign-out and an A → B → A transition with late callbacks. Android compilation should also be checked with `gradle :app:compileDebugKotlin` (JDK 17 and Android SDK 36).

Device verification remains necessary: app relocking after process recreation, an unavailable screen lock, HTTPS browsing, normal UPI/tel links, a blocked scripted/iframe app launch, permission denial after navigation, first-use legacy cleanup, switching accounts with both browser entry points open, a switch while an agent is waiting for approval, same-account restart, and an outdated WebView showing the fallback instead of loading a page. Cookie/IndexedDB/service-worker deletion and Android Keystore behavior require a device or emulator; the standalone tests do not simulate those platform implementations.

## Remaining release and privacy work

- The current published APK pipeline uses a debuggable build and debug signing. A production build/signing migration must preserve update compatibility and be verified on a device. This patch does not rotate signing keys or change the release identity.
- A "private" tab still shares the current account's WebView cookie profile; it is not a separate incognito profile. Bookmarks and download metadata remain device-wide. The browser session reset protects account transitions, not simultaneous cookie separation between tabs.
- Google/Microsoft OAuth token caches are cleared on account changes, but their pending consent/result callbacks and all in-flight connector operations still need a complete account-switch isolation review. The new personal-token vault ownership is not a claim that every connector callback is account-bound.
- Existing AI memory and agent history isolation pull requests remain separate work. This patch does not silently merge those feature stacks.
- Tests here do not verify live Firebase deployment, device compromise resistance, recovery from old backups, or every website's compatibility. A genuine user click may be needed where websites previously launched an app through automatic redirects.

## Primary references

- [Android: backup includes and excludes](https://developer.android.com/identity/data/autobackup)
- [Android: unsafe URI loading](https://developer.android.com/privacy-and-security/risks/unsafe-uri-loading)
- [Android: intent redirection](https://developer.android.com/privacy-and-security/risks/intent-redirection)
- [Android: managing WebView objects and Safe Browsing](https://developer.android.com/develop/ui/views/layout/webapps/managing-webview)
- [AndroidX: completion-aware browsing-data deletion](https://developer.android.com/reference/androidx/webkit/WebStorageCompat)
- [AndroidX WebKit 1.13.0: deletion includes service workers and all site storage](https://developer.android.com/jetpack/androidx/releases/webkit#1.13.0)
