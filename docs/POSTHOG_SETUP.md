# SARAH AI — PostHog integration (draft, privacy-first)

Status: **draft implementation only; not enabled or deployed**.

## What is in this branch

- Android PostHog SDK dependency and opt-out initialization.
- Configuration through `POSTHOG_PROJECT_TOKEN` and `POSTHOG_HOST` Gradle property or environment variables, without checking the token into the repository.
- Automatic lifecycle, screen, deep-link, push, replay, survey, default person profile and flag-loading capture disabled.
- Strict allowlisted metadata event `sarah_ai_request_completed` containing only provider, success and coarse latency bucket.
- **No actual Gemini request instrumentation or user-facing consent switch is wired yet.** Accordingly, this branch sends no custom AI events by default.
- No website SDK configured yet, and no automatic content capture.

## Required user decisions before enabling

1. In PostHog, confirm the **ingestion API host** shown with the project token: `https://eu.i.posthog.com` or `https://us.i.posthog.com`. Do not assume a region.
2. Confirm whether the scope is **anonymous technical diagnostics only** (recommended) or broader analytics; do not capture family, health, finance, personal identifiers, or private chat content.
3. Confirm whether your users should opt in via an in-app Diagnostics setting. Recommended: **off by default**.
4. Gemini is already implemented with each user's own key stored on-device. Do not provide that key to PostHog or embed it in Gradle, web JS, logs or GitHub.
5. Confirm which environment should be tested first. Recommended: test accounts and simulated requests, then a canary release.

## Next implementation steps

- Pin a tested SDK version instead of `4.+`.
- Add privacy-reviewed and persisted in-app consent controls. Apply consent before SDK initialization and keep consent isolated by account.
- Call the metadata-only event method from the Gemini request result path (success/failure and latency; no request/response content, model prompt or tokens).
- Add Android unit/integration tests verifying no events without opt-in or token, no sensitive properties, and consent revocation. Run Gradle build and emulator tests.
- Add web integration separately only after web privacy and consent design review.
- If full AI Observability is desired rather than metadata-only events, plan server-side OpenTelemetry/PostHog LLM tracing with data minimization. The current client-side BYOK architecture has no trusted server. **Do not instrument raw prompts or replies from client devices.**
- Verify PostHog test events in dashboard with a test account; then review PR and deploy.

## Configuration

Set non-secret build configuration in local environment or protected CI variables:

```text
POSTHOG_PROJECT_TOKEN=<project token from PostHog>
POSTHOG_HOST=https://eu.i.posthog.com   # OR https://us.i.posthog.com, as displayed by PostHog
```

The `phc_` project token is a collection identifier, not a personal/admin API key; never use a `phx_` private API key in a client app.

## Existing SARAH architecture

Android: Kotlin / Compose, Firebase authentication, Firestore and Crashlytics. Web: plain JS modules and Firebase SDK. Gemini user-owned keys are encrypted on device. Keep PostHog's scopes and telemetry distinct from these user-owned credentials.

## Verification status

Not compiled, tested, merged, deployed or verified against the PostHog dashboard. SDK APIs and host values require CI verification and a user-connected project.