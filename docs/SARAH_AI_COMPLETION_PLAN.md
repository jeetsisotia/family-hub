# SARAH AI completion and release checklist

Updated 1 December 2026 after [build 214](https://github.com/jeetsisotia/family-hub/releases/tag/build-214) was published at 21:29:06 IST (15:59:06 UTC). [Build APK #214](https://github.com/jeetsisotia/family-hub/actions/runs/46672930592) completed successfully on exact merged source `a23a183abb2861ae15bd291e16123f2d68929659`, including the [PR #56](https://github.com/jeetsisotia/family-hub/pull/56) native account and approval hardening. The earlier [PR #53](https://github.com/jeetsisotia/family-hub/pull/53)/PWA v193 integration and [PR #55](https://github.com/jeetsisotia/family-hub/pull/55) stylesheet update are published; the subsequent web-only design publication is recorded separately below. [Build APK #213](https://github.com/jeetsisotia/family-hub/actions/runs/46658660640) was cancelled and superseded; none of its results are credited to build 214.

This document separates work that is implemented in the repository from steps that require a real device, owner-controlled credentials, or a paid external service. A screen or connector is not described as fully live until its external setup and end-to-end test have passed.

The original `SUPER_APP_FREE_BLUEPRINT.md` attachment and its complete all-nine-area acceptance scope were not recovered. That unresolved scope prevents a claim that all nine original blueprint areas are complete. This release verifies the documented Android/web integration and release gates; it does not establish completion of the unavailable blueprint. The repository-known capabilities and remaining gaps are tracked in [Super-app roadmap](SUPER_APP_ROADMAP.md) and [Web app parity](WEB_APP_PARITY.md), with owner-controlled and physical-device gates below.

## Implemented in the current codebase

- Android app identity, Android AI prompts, widgets, notifications, share target, web/PWA title, assistant copy and current guides use **SARAH AI**. The app ID, signing identity, Firebase project, database paths and backup format remain unchanged. New downloadable APK asset filenames use the SARAH-AI prefix; Android package identity and signing remain compatible with existing installs.
- Android and web/Windows PWA share the same Firebase account and family records. Transaction records, personal/family scope, active-family selection, AI conversation history, reminders, events, tasks, shopping, chat and workout records have live listeners where documented in SYNC.md.
- Web account/family switching clears the previous account's and family's listeners and in-memory data; direct-call and group-call media are closed locally when leaving or signing out.
- A personal fitness coach is available in Android Gym & Fitness and the web Health page. It builds offline weekly routines from age, optional measurements, goals, experience, location, schedule, equipment and movement limitations. It provides alternatives, recovery and general nutrition guidance. Coach profiles stay in device/browser-local storage; completed workouts and user-selected weekly workout reminders are stored as owner-only records and sync to the other signed-in devices.
- Fitness profile and injury details are not sent to Gemini, OpenAI, Anthropic or another AI provider. Health Connect readings remain on the Android device and are not supplied to the coach.
- Web shell assets and service-worker cache have been versioned so the new fitness screen and brand changes are not hidden behind an old PWA cache.
- Published Android build 214 scopes planner focus by account and day across direct edits, automation and approval writers. Family approval decisions/execution recheck the current account, family and authority; supported private reminder/task outputs and request completion use one atomic, retry-safe transaction. Shared-copy and family-approval views wait for server-confirmed data. The corresponding Firestore rules were deployed separately on 1 Dec 2026; see [Native account and approval boundaries](NATIVE_ACCOUNT_AND_APPROVALS.md) for legacy data, local effects and retry limits.

## Published integration evidence

- [x] Android/plain-Kotlin and web unit suites, including offline fitness, family/session isolation and money rules ([Unit tests #487](https://github.com/jeetsisotia/family-hub/actions/runs/46666397466) passed on 1 Dec 2026 for `00736ef`). These results precede the native hardening changes.
- [x] Reconciled desktop/mobile browser checks and nine account-isolation scenarios ([Web preview checks #16](https://github.com/jeetsisotia/family-hub/actions/runs/46655576226) passed on reviewed commit `165519fa`). These fixtures do not verify live provider billing or physical-device behavior.
- [x] PWA v193 publication ([Deploy web app #71](https://github.com/jeetsisotia/family-hub/actions/runs/46657477326), `0b70dcdf`) and the subsequent stylesheet/cache publication ([Deploy web app #72](https://github.com/jeetsisotia/family-hub/actions/runs/46666398092), `00736ef`). Installed-PWA and real-device checks remain below.
- [x] Later web-only design changes at `6892449bdcececc14143359bf359310ed86d16e1` were published by [Deploy web app #75](https://github.com/jeetsisotia/family-hub/actions/runs/46680033139). This web source is separate from Android 214's `a23a183` source. The Automatic OS-theme follow-up is a separate web-only change and is not included in this Pages #75 publication.

## Native hardening verification and release gates

- [x] Nine focused planner storage/session cases, using the production helper with lightweight auth and preferences adapters, passed locally on 1 Dec 2026.
- [x] Seventy-five production approval/session/listener helper checks passed locally on 1 Dec 2026.
- [x] All 202 free-tier AI regression checks passed without live provider keys or requests.
- [x] All 143 Firestore emulator test cases passed locally on 1 Dec 2026 for the follow-up rules. The [technical note](NATIVE_ACCOUNT_AND_APPROVALS.md) records commands, coverage and limits.
- [x] All eight hosted checks passed on exact PR #56 head `ef3863ee9f1694668e731abfb578285dff710a46` before merge, including unit, rules, security and Android checks. [PR #56](https://github.com/jeetsisotia/family-hub/pull/56) merged as `a23a183abb2861ae15bd291e16123f2d68929659`.
- [x] [Build APK #214](https://github.com/jeetsisotia/family-hub/actions/runs/46672930592) compiled and signed both standard and SMS-enabled APKs from exact merged source `a23a183`; their permission/signature audits passed with the existing app identity and signing certificate.
- [x] The build 214 full Android emulator smoke run completed with **200 PASS, 0 FAIL and 0 SKIP**, including both App Hub checks. Android 9 compatibility passed **8/8** checks in the same release workflow.
- [x] Representative visual review inspected **19 full-smoke screenshots and 12 Android 9 screenshots**. No release-blocking visual defect was established in that reviewed set. Large-font chat headers can use compact labels, and the Settle Up floating add button overlaps part of a row at the lower scroll edge; screenshots alone do not establish that row's scroll reachability. This is not a claim that every artifact image was inspected or that physical-device interaction was tested.
- [x] The reviewed follow-up `firebase/firestore.rules` was published separately at **20:20 IST on 1 Dec 2026** and verified against source SHA-256 `dec6dd436706893ceb0fcb08558d4d55ef0ab540362532693b72ff401c75b470`. An APK install does not deploy rules.
- [x] [Android build 214](https://github.com/jeetsisotia/family-hub/releases/tag/build-214) was published as a normal, non-draft release at **21:29:06 IST on 1 Dec 2026**, after the workflow's full smoke-test and Android 9 publication gates passed. The release tag resolves to the exact tested `a23a183` source, and both published asset digests match the verified candidates.

### Published Android 214 artifacts

Use the **standard APK by default**. The optional SMS edition requests `READ_SMS` for bank-message import. Both keep the existing Android package and signing identity and are intended to install over the existing app without uninstalling; real-phone upgrade checks remain below.

| Published asset | Size | SHA-256 |
| --- | ---: | --- |
| Standard APK | 53,355,593 bytes | `d41c0e6caba78ce1796f7822830a050ae9d70dfaf2f71a99aa9a8639a8611b21` |
| Optional SMS APK | 53,355,110 bytes | `1d81d1352751aaf0c489168edadad0478443956795cf0dcb02a4912969f71b4f` |

Download either edition from the [build 214 release](https://github.com/jeetsisotia/family-hub/releases/tag/build-214). The verified signing certificate SHA-256 is `cb209779bc63fc76c9e064b02045f11e6372a5183d889f0b5974bdbe686d576a`.

The [full-smoke evidence artifact](https://github.com/jeetsisotia/family-hub/actions/runs/46672930592/artifacts/15507647682) was verified as a 69,981,386-byte ZIP containing 763 files, with SHA-256 `46d382388355dc0e0618b50c3ee31cba8710c5613b7d28604e74739fbd58ff11`. This workflow evidence is distinct from the published APK assets.

### Captured publication evidence

- [Published Android release](release-evidence/214/published-android-release.png): captured build 214 marked Latest with its updated release notes.
- [Published web App Hub](release-evidence/214/published-web-app-hub.png): captured the Pages #75 interface from `6892449`, before the Automatic OS-theme fix. This image documents the published interface before the theme follow-up; see that follow-up's browser regressions and PR/deployment results for its behavior.

## Owner-controlled setup and real-device gates

These steps cannot be completed by changing source code alone:

1. **Google OAuth:** add/verify the Google Calendar write scopes and Drive file scope in the existing Google Cloud consent screen; add the account as a test user while the app remains in Testing. Gmail read-only access has separate restricted-scope verification and security-assessment requirements.
2. **Microsoft 365:** supply the Azure/Entra application client ID and configure the redirect URI documented in ALZERA_API_INTEGRATIONS.md. No client secret is embedded in the app.
3. **AI providers:** save a personal Gemini, Groq or OpenRouter key, then explicitly confirm the saved key's free, unbilled account configuration before remote use. Existing keys and supported migrated keys with verified full-account ownership remain saved but inactive until confirmed; replacement requires a new confirmation. Unsupported older credentials without trustworthy owner metadata, including legacy short-hash Gemini slots, are not loaded or assigned to an account: their legacy bytes remain on the device, and one-time key re-entry plus confirmation is required. Supported full-owner encrypted records remain readable. OpenAI and Anthropic routes are disabled in free-only mode. The app records the person's configuration statement, not automated billing verification or a zero-bill guarantee. See [Android free-tier setup](ANDROID_FREE_TIER_AI.md). No shared server key is placed in the APK; local assistance remains available without a provider key.
4. **Play Store:** the owner must provide a Play developer account, release signing configuration, privacy policy and Data Safety declarations. Health Connect and SMS permissions require their respective Play Console declarations and review.
5. **Phone validation:** install over the existing app without uninstalling; verify Google sign-in, backup/restore, real bank-message import in the SMS edition, Gmail consent, Health Connect permissions and readings, reminders, camera/microphone calls and family invitations on physical devices.
6. **Windows:** install the GitHub Pages PWA in Chrome or Edge and verify sign-in, transactions, AI chat continuation, family switching, notifications while open and offline shell behaviour.

## Free-tier and platform boundaries

- The Windows desktop experience is an installable PWA, not a native Windows executable.
- Firebase Spark has no trusted server for Cloud Functions/FCM dispatch. Do not add service-account credentials to the app or claim instant push while the app is closed.
- Calls use free STUN only. Some networks require TURN relay; a reliable hosted TURN service may cost money, so the app must report connection failure honestly rather than promise universal calling.
- Firebase Storage/cloud document uploads, Notion/Slack OAuth requiring a confidential server, automatic Indian bank Account Aggregator sync, and paid live-price feeds are not represented as free working integrations.
- Axio remains CSV/XLSX import only; no private API or reverse engineering.
- No live bank password, CVV or OTP collection. No AI diagnosis. No automatic payment, booking or application submission without the user's final confirmation.

## Deferred product improvements (not represented as completed)

These are additional product tracks, not release blockers for the current Android/web build:

- On-device document OCR and searchable text extraction for PDFs/images, with a clear local-only storage policy.
- Full-text search across every chat thread and attached document, with retention and privacy filters.
- Disappearing-message controls and live location sharing inside chat, with separate consent and expiry.
- A local semantic knowledge graph, broader wearable ingestion beyond Health Connect, and optional on-device AI models where the device supports them.
- Expanded declarative plugin catalogue. Plugins must remain permission-scoped and cannot download executable code.

Do not replace a missing external integration with a non-functional button or a fake success state. Update this checklist as each CI result or owner-controlled setup is verified.
