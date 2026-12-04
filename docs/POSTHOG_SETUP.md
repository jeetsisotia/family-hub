# SARAH AI — optional PostHog diagnostics (PR #117)

**Status: ON HOLD. Unmerged draft. Not enabled. Not in any release.**

## Owner rules (4 Dec 2026)

- Keep PR #117 an unmerged draft. Do not merge it without **independent QA approval** and the owner's explicit approval.
- Do not enable PostHog or include it in the next production release.
- Only anonymous, opt-in technical diagnostics. Never transmit family data, private messages, AI prompts or replies, personal information or credentials.
- Strict zero cost. No paid plan, card or billing without the owner's explicit approval.
- Revisit only after the release priorities are done: the Android APK upgrade, security fixes, stability, and Web–Android parity.

## What the branch does now

- `posthog-android` is pinned to **3.38.2** (13 Mar 2026), never a dynamic `+` range. The earlier `4.+` line also had a literal `\n` that commented out both the PostHog dependency and the Compose BOM declaration; that is fixed and guarded by a test.
- **Why not 4.x:** 3.39.0 and every later release, including 4.2.4, depend on kotlin-stdlib 2.1. With them, this app (Kotlin 1.9.24) fails to compile: "binary version of its metadata is 2.1.0, expected version is 1.9.0" (CI, 4 Dec 2026). 3.38.2 is the newest release built for Kotlin 1.x. Move to 4.x only after the app itself moves to Kotlin 2, then add the 4.x privacy switches listed in `PosthogTelemetry.privacyConfig()`. A test fails if the pin goes past 3.38 while the app is on Kotlin 1.x.
- **No setup without consent.** `PostHogAndroid.setup()` makes a network request to PostHog's remote-config endpoint, carrying the token and an anonymous ID, even while opted out. So the SDK is never set up unless (1) the build has a project token and (2) the account signed in now has opted in on this phone. A fresh install, a refusal, a sign-out or another account means no setup and nothing sent.
- **Consent belongs to one account on one phone.** It is stored locally as a SHA-256 account hash (never the account ID), in a preferences file that Android backups do not include. Opting in requires sign-in. If another account is signed in, nothing is sent; the SDK is shut down and its data deleted.
- **Withdrawing consent** opts out, closes the SDK and deletes its anonymous ID, device ID and every queued event (the SDK's preferences file and its four queue folders).
- **Everything automatic is off:** lifecycle, screen and deep-link capture; session replay; surveys; feature flags; exception capture; default person properties; and person profiles (`PersonProfiles.NEVER`, plus `$process_person_profile: false` on every event). GeoIP lookup is off on every event (`$geoip_disable`). 3.38.2 has no push-token registration, log capture, interaction capture or language detection at all.
- **One allowlisted event:** `sarah_ai_request_completed` with `provider` (gemini, groq or openrouter), `succeeded` (true/false) and `latency_bucket_ms` (four coarse buckets). A `beforeSend` filter drops every other event. It also drops any event with an extra property, an identified (non-UUID) distinct ID, or person or group data. From the SDK's own properties it keeps only library, app and OS version names. It removes device model and name, carrier, locale, time zone, screen, user agent, session and device IDs.
- Not wired to any screen yet: there is no Settings switch and no call from the AI request path. Even a build with a token sends nothing.

## Tests (run in CI by `unit-tests.yml`)

`tools/telemetry-test/run.sh`:

- `DiagnosticsPolicyTest.kt`: token and host rules, consent per account, the event allowlist, the beforeSend filter (including private text, identified IDs and person data), the sensitive-text detector, and the storage paths.
- `PosthogTelemetryTest.kt`: the real `PosthogTelemetry` against test doubles of the posthog-android 3.38.2 API with the SDK's real defaults. Covers a no-token build, the default (off), signed-out opt-in, the privacy configuration, the beforeSend filter, an account switch, consent withdrawal and the data wipe.
- `test_static_guards.py`: the exact pin, and an SDK that matches the app's Kotlin version; no dynamic versions or literal `\n` in Gradle files; only the wrapper uses the SDK; no identify/alias/screen/captureAi/captureException calls; no workflow passes a PostHog token, so every CI and release build is inert; no PostHog key committed; consent is excluded from backups; no web telemetry; the cost inventory lists PostHog as disabled with no billing.

The Android compile and debug-build workflows compile the app against the real SDK.

## Before this could ever be enabled (owner decisions, after the release priorities)

1. Independent QA review of this branch, the privacy filter and the tests.
2. A consent switch in Settings (off by default, plain-language text, withdraw at any time), then call `aiRequestCompleted` from the AI result path with metadata only.
3. A PostHog project on the **free plan, no card, no billing**. Check the free event allowance against expected volume, then move `posthog-diagnostics` in `docs/sarah-cost-manifest.json` to `verified_zero` with evidence.
4. In PostHog's project settings, turn on discarding client IP data. Choose the EU or US host shown with the project token.
5. Supply `POSTHOG_PROJECT_TOKEN` and `POSTHOG_HOST` only to a test build first. The `phc_` token is a public ingestion ID; never use a `phx_` personal API key. Changing the workflow guard in `test_static_guards.py` is itself an owner decision.
6. Web stays without telemetry until a separate privacy review.

If the pin moves, re-check the SDK's storage paths and defaults in its source and update `DiagnosticsPolicy`, the test doubles and the pin together.
