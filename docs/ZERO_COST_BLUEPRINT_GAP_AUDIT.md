# Zero-cost super-app blueprint: implementation and gap audit

Reviewed against the existing Kotlin/Compose + Firebase Spark + browser PWA repository on 1 December 2026, with the uploaded nine-module **ZERO-COST OPEN-SOURCE SUPER-APP BLUEPRINT** as the requested reference. This is an implementation inventory, not a claim that each module has been built or fully tested.

## Architectural decision

**Keep the existing Kotlin/Compose Android app, Firebase project, existing Firestore paths, PWA UI, signing identity and `com.familyhub.app`.** The attachment suggests a new Expo/Turborepo/Supabase monorepo as one possible implementation stack; replacing the current platform would jeopardize existing users and force a migration not justified by missing features. Reuse free, on-device and portable browser code wherever possible. Do not interpret third-party free tiers as permanently unlimited or zero cost under all usage.

## Module status and next work

| Blueprint area | Existing implementation | Pending work / safe acceptance gate |
| --- | --- | --- |
| 1. Communications and calls | Family chat, attachments, voice notes, native and browser calls; existing account/family isolation regressions | End-to-end encryption of message bodies requires reviewed key/device recovery, backward-compatible migration and cross-device tests. Free STUN alone cannot guarantee calls through restrictive NAT: surface honest failures; no paid TURN by default. |
| 2. AI and productivity | Free-tier-gated Gemini/Groq/OpenRouter routing, private notes, tasks, reminders, assistant, browser tools and records | Offline OCR + searchable private documents, local speech recognition where supported; verify model/API availability and absence of billable account settings before remote inference. No public document upload by default. |
| 3. Browser and commerce | Android in-app browser and manual personal wishlist; browser-friendly service links | Cookie/session isolation on device, consent and legitimate website terms; avoid untrusted page scripts reading secrets or circumventing commerce site's protections. Closed-browser alarms and protected background playback are not implied. |
| 4. Finance | Transaction/card/budget tracking and local CSV/XLSX import/reconciliation; browser INR CSV preview | Add more statement formats with explicit per-bank mappings and duplicate review; never collect bank passwords, OTPs or CVVs. No unauthorized bank/UPI API scraping. |
| 5. Navigation and GPS | Trips, saved places, map handoffs | Dedicated opt-in, foreground-only GPS tracker + private GeoJSON, covered in **draft PR #61**; later evaluate OSM routing with offline/deployment terms and provider rate limits. No shared family live location without explicit per-person consent and expiry. |
| 6. Media studio | Android Memories and native capture, shared/private album browsing | Non-destructive, entirely local photo editor is underway in **draft PR #61**. Native export/device handling and video editing remain separate. Avoid deprecated or unmaintained FFmpeg packages without evaluating maintenance/security. |
| 7. Fitness and health | Fitness coach, workout logs, gym/health tools, native Health Connect | This branch adds a **foreground-only offline HIIT/Tabata timer**, no cloud writes. Further: exercise database licensing/attribution, workout progression, actual rest alerts, and real-device health permission/consent tests. Browser-local coaching is not medical advice. |
| 8. Family, safety, utilities | Existing family roles/sharing, tasks, SOS tools and themes; scoped planner/approval authority checks | Evaluate opt-in MQTT/Matter against authenticated local brokers, not unsafe public open brokers. Hardware power-button detection and automatic emergency SMS/audio are not portable or silently permissible; require platform review, explicit consent, anti-false-alarm design and real-device emergency safety tests. |
| 9. Plugins and connectors | Permission-scoped Android connector/plugin framework and account credential isolation | Expand *declarative* audited connectors with per-action approval, OAuth ownership and a trusted token host. No downloaded executable JS plugin, unsafe WebView bridge, shared secret or silent cross-account access. |

## This branch: HIIT/Tabata acceptance

- Pure deterministic interval state machine with fixed presets, validated positive work/rest durations and round counts.
- Work/rest transitions use monotonic wall-time deltas, so background throttling does not queue many delayed beats.
- Explicit pause/resume/reset, automatic pause on browser hide and navigating out of Health.
- Account/family session changes reset the timer, with no persistence, privileged browser API, remote request or background job.
- Node regression script at `tools/web-test/interval-timer.mjs`, plus browser-fixture assertions in `tools/web-test/browser.mjs`.
- App shell assets cached in a versioned PWA service worker; no production database migration.

## Verification and restrictions

Run CI on the **exact feature commit**: Node/unit, Playwright desktop/320px width, nine synthetic browser account-switch scenarios, Firestore rules, CodeQL, Android compile and APK lint as applicable. Then physically verify browser hide, screen sleep, account switching and return-from-background. Automated tests are not evidence of a successful real-device upgrade or permission grant.

No automatic deployment, APK publication or merge to `main`. Draft PR #61 and draft PR #48 contain independent work; reconcile new designs and routes only after their own verified source heads are reviewed. Keep existing Firebase configuration, Firestore rules, user records, app ID and PWA shell intact.

### External service boundaries

Free-tier quotas and provider availability may change. Public Nominatim/OSRM and third-party OSM tile services have usage policies; a production navigation feature must use a permitted, sustainable source or offline/self-hosted data within resource limits. Public MQTT brokers are unsuitable for confidential home control. Never assert that untested STUN-only calls, OAuth registration, background SOS, real-time price feeds or cloud storage are fully functional just because a source library is free.
