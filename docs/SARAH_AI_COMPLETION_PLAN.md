# SARAH AI completion and release checklist

Updated 1 December 2026 for the integrated release candidate. Verification entries below retain their recorded dates; a new release must pass its own source-specific checks.

This document separates work that is implemented in the repository from steps that require a real device, owner-controlled credentials, or a paid external service. A screen or connector is not described as fully live until its external setup and end-to-end test have passed.

## Implemented in the current codebase

- Android app identity, Android AI prompts, widgets, notifications, share target, web/PWA title, assistant copy and current guides use **SARAH AI**. The app ID, signing identity, Firebase project, database paths and backup format remain unchanged. New downloadable APK asset filenames use the SARAH-AI prefix; Android package identity and signing remain compatible with existing installs.
- Android and web/Windows PWA share the same Firebase account and family records. Transaction records, personal/family scope, active-family selection, AI conversation history, reminders, events, tasks, shopping, chat and workout records have live listeners where documented in SYNC.md.
- Web account/family switching clears the previous account's and family's listeners and in-memory data; direct-call and group-call media are closed locally when leaving or signing out.
- A personal fitness coach is available in Android Gym & Fitness and the web Health page. It builds offline weekly routines from age, optional measurements, goals, experience, location, schedule, equipment and movement limitations. It provides alternatives, recovery and general nutrition guidance. Coach profiles stay in device/browser-local storage; completed workouts and user-selected weekly workout reminders are stored as owner-only records and sync to the other signed-in devices.
- Fitness profile and injury details are not sent to Gemini, OpenAI, Anthropic or another AI provider. Health Connect readings remain on the Android device and are not supplied to the coach.
- Web shell assets and service-worker cache have been versioned so the new fitness screen and brand changes are not hidden behind an old PWA cache.

## CI and release verification still required

- [x] Android/plain-Kotlin unit suites, including offline fitness coach tests (Unit Tests #362 passed on 30 Nov 2026).
- [x] Web unit suites, including fitness plan generation, family/session isolation and money rules (Unit Tests #362 passed on 30 Nov 2026).
- [x] Web Pages deployment (Deploy web app #64 passed on 30 Nov 2026). PWA install/offline behaviour still needs a real-browser/device check.
- [x] Android APK compilation with the existing CI signing key, standard and SMS-enabled editions (Build APK #201 build job passed on 30 Nov 2026).
- [x] APK permission/signature audit (Build APK #201 passed).
- [ ] Android emulator smoke test and final screenshot review. Build APK #201 found a stale assertion: the Gym screen correctly opens on the Coach tab, while the test looked for a preset plan that appears on the Plans tab. The smoke-test workflow has been corrected to check both tabs; rerun and screenshot review are still required.
- [x] Android 9 compatibility check (Build APK #201 passed).
- [ ] Inspect final emulator screenshots and check for any failed or skipped test, not only a green compile.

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
