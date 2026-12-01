# SARAH AI completion and release checklist

Updated 1 December 2026 after [PR #53](https://github.com/jeetsisotia/family-hub/pull/53) and PWA v193 were published. The stylesheet/cache follow-up from [PR #55](https://github.com/jeetsisotia/family-hub/pull/55) is also published at main commit `00736ef`. The latest verified published Android release is [build 203](https://github.com/jeetsisotia/family-hub/releases/tag/build-203). [Build APK #213](https://github.com/jeetsisotia/family-hub/actions/runs/46658660640), from the earlier `0b70dcdf` source, was cancelled before completing the full smoke/publication gates and superseded by the native account and approval hardening below. Its checks do not validate this follow-up candidate. Each new release must pass its own source-specific checks.

This document separates work that is implemented in the repository from steps that require a real device, owner-controlled credentials, or a paid external service. A screen or connector is not described as fully live until its external setup and end-to-end test have passed.

## Implemented in the current codebase

- Android app identity, Android AI prompts, widgets, notifications, share target, web/PWA title, assistant copy and current guides use **SARAH AI**. The app ID, signing identity, Firebase project, database paths and backup format remain unchanged. New downloadable APK asset filenames use the SARAH-AI prefix; Android package identity and signing remain compatible with existing installs.
- Android and web/Windows PWA share the same Firebase account and family records. Transaction records, personal/family scope, active-family selection, AI conversation history, reminders, events, tasks, shopping, chat and workout records have live listeners where documented in SYNC.md.
- Web account/family switching clears the previous account's and family's listeners and in-memory data; direct-call and group-call media are closed locally when leaving or signing out.
- A personal fitness coach is available in Android Gym & Fitness and the web Health page. It builds offline weekly routines from age, optional measurements, goals, experience, location, schedule, equipment and movement limitations. It provides alternatives, recovery and general nutrition guidance. Coach profiles stay in device/browser-local storage; completed workouts and user-selected weekly workout reminders are stored as owner-only records and sync to the other signed-in devices.
- Fitness profile and injury details are not sent to Gemini, OpenAI, Anthropic or another AI provider. Health Connect readings remain on the Android device and are not supplied to the coach.
- Web shell assets and service-worker cache have been versioned so the new fitness screen and brand changes are not hidden behind an old PWA cache.
- The native hardening candidate scopes planner focus by account and day across direct edits, automation and approval writers. Family approval decisions/execution recheck the current account, family and authority; supported cloud outputs use atomic, retry-safe completion. Shared-copy and family-approval views wait for server-confirmed data. These source changes still require their own APK release; the active rules readback is recorded below. See [Native account and approval boundaries](NATIVE_ACCOUNT_AND_APPROVALS.md).

## Published integration evidence

- [x] Android/plain-Kotlin and web unit suites, including offline fitness, family/session isolation and money rules ([Unit tests #487](https://github.com/jeetsisotia/family-hub/actions/runs/46666397466) passed on 1 Dec 2026 for `00736ef`). These results precede the native hardening changes.
- [x] Reconciled desktop/mobile browser checks and nine account-isolation scenarios ([Web preview checks #16](https://github.com/jeetsisotia/family-hub/actions/runs/46655576226) passed on reviewed commit `165519fa`). These fixtures do not verify live provider billing or physical-device behavior.
- [x] PWA v193 publication ([Deploy web app #71](https://github.com/jeetsisotia/family-hub/actions/runs/46657477326), `0b70dcdf`) and the subsequent stylesheet/cache publication ([Deploy web app #72](https://github.com/jeetsisotia/family-hub/actions/runs/46666398092), `00736ef`). Installed-PWA and real-device checks remain below.

## Native hardening verification and release gates

- [x] Twelve focused planner storage/session cases, including previous known-owner focus retention, explicit clearing and fallback-read account changes, passed locally on 1 Dec 2026 for the reconciled PR #48 source. A temporary fallback-removal negative control failed as intended.
- [x] Seventy-five production approval/session/listener helper checks passed locally on 1 Dec 2026.
- [x] Sixty-seven production approval-lifetime checks passed for the reconciled PR #48 source, preserving all earlier cases and exercising the actual local-completion helper with concurrent family invalidation and durable owner receipts.
- [x] All 143 Firestore emulator test cases passed locally on 1 Dec 2026 for the follow-up rules. The [technical note](NATIVE_ACCOUNT_AND_APPROVALS.md) records commands, coverage and limits.
- [ ] Hosted unit, rules, security and Android checks for the exact final hardening commit. Earlier integration and Build APK #213 results do not satisfy this gate.
- [ ] Compile and sign the candidate's standard and SMS-enabled APKs with the existing app identity and signing key.
- [ ] Run the candidate APK permission/signature audit, full Android emulator smoke test and Android 9 compatibility check.
- [ ] Inspect final emulator screenshots and check for any failed or skipped test, not only a green compile.
- [x] Read back the active Firestore rules on 1 Dec 2026. The console version shown as 8:20 PM Asia/Calcutta matches the tested 543-line file, SHA-256 `dec6dd436706893ceb0fcb08558d4d55ef0ab540362532693b72ff401c75b470`. No production changes were made by this verification and this exact revision needs no additional rules deployment. An APK install does not deploy rules.
- [ ] Publish the Android release only after its gates pass. The [Build APK workflow](../.github/workflows/build-apk.yml) publishes from main only after the full smoke-test and Android 9 jobs succeed. A reserved tag or uploaded workflow artifact is not a published release.

## Owner-controlled setup and real-device gates

These steps cannot be completed by changing source code alone:

1. **Google OAuth:** add/verify the Google Calendar write scopes and Drive file scope in the existing Google Cloud consent screen; add the account as a test user while the app remains in Testing. Gmail read-only access has separate restricted-scope verification and security-assessment requirements.
2. **Microsoft 365:** supply the Azure/Entra application client ID and configure the redirect URI documented in ALZERA_API_INTEGRATIONS.md. No client secret is embedded in the app.
3. **AI providers:** save a personal Gemini, Groq or OpenRouter key, then explicitly confirm the saved key's free, unbilled account configuration before remote use. Existing keys remain saved but inactive until confirmed; replacement requires a new confirmation. OpenAI and Anthropic routes are disabled in free-only mode. The app records the person's configuration statement, not automated billing verification or a zero-bill guarantee. See [Android free-tier setup](ANDROID_FREE_TIER_AI.md). No shared server key is placed in the APK; local assistance remains available without a provider key.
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
