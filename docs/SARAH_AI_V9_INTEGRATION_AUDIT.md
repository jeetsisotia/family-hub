# SARAH AI v9 — integration inventory and first security test matrix

**Review date:** 2026-12-02. **Scope:** Repository metadata, README and the existing nine-module gap audit; this document is not a source-code line audit or test execution report.

## Confirmed baseline

- `main` is the default branch; repo `jeetsisotia/family-hub`.
- `README.md` confirms production Kotlin/Compose + PWA, Firebase, signing/application ID compatibility, Money, Health Connect, reminders, family chat/calls, travel/memories and AI assistant foundations.
- `docs/ZERO_COST_BLUEPRINT_GAP_AUDIT.md` on PR #64 lists the nine original blueprint domains and their unresolved mobile/permission/production acceptance requirements.
- Existing source includes `docs/SUPER_APP_ROADMAP.md`, `docs/SARAH_AI_COMPLETION_PLAN.md`, `docs/SYNC.md`, `docs/AI-SETUP.md` and `docs/ACCOUNT_ISOLATION_CONTINUATION_2026-12-01.md`. Review these before changing shared behavior.

## Open draft PR metadata checked 2026-12-02

| PR | Head SHA | Mergeable at review | Carry-forward / blocker |
| --- | --- | --- | --- |
| #48 | `9863cdf42786d1feb8a5dcfc3c225548924ed855` | No | Web parity + security overlap; reconcile against main and avoid discarding isolation fixes |
| #61 | `3db333e2cb06103ee5bdd98ea5ee9065c5108d6b` | No | Local-only photo editor, foreground GPS; actual file/permission/device acceptance pending |
| #64 | `10fa6807d1ca6a9943d6f5e2c5b2bf280878e29f` | No | Offline HIIT; real-device/browser-tab lifecycle acceptance pending |
| #66 | `84b79ff3687693b3056372a9e09f61b1a9e48442` | Yes | Compact application-first Web UI; screenshot review and matching regression evidence required |

All four are drafts. Mergeability is transient; recheck right before any future integration. Older workflow claims must be checked on the exact head, not inferred from prior commits.

## TASK-002 — proposed account-switch/permission regression matrix

| Surface | Setup and action | Required invariant |
| --- | --- | --- |
| Assistant chat | Sign in A, create private chat + optional family context, sign out, sign in B | Neither A's text nor prompt context appears for B |
| AI provider routing | A enables family-context provider, B does not; fail primary model | No family summary/memory leaks on fallback; no disallowed billable provider |
| Local personal memory | A creates memory in keystore-backed slot, sign into B | Memory and pause-state isolated by account, no shared pref fallback |
| Browser agent | A authorizes a site and stores cookie/session, switch account | Session and URL/history/credentials do not become accessible to B |
| Credentials | Add user-scoped token in A, sign in B and return to A | Token remains bound to A and is never logged or copied across identities |
| Messenger | Private/family chat with attachments under A, switch to B or different family | Listener unsubscribe, cache/media cleanup and Firestore rule denial |
| Image Studio | A opens local photo and edits without saving; switch to B | Canvas, object URL, undo stack and pending export are cleared |
| GPS | A starts foreground tracking, app/tab hides, switch to B | Tracking pauses/stops, no route or location data inherited by B |
| Keyboard/clipboard | Type personal data into non-sensitive field; open password/OTP; account switch | No sensitive-field learning/cloud capture; suggestions/dictionary not shared |
| Builder project | A saves skill/theme/app and enables tool, B signs in | B cannot load source, private API connections or action permissions |
| Phone agent | Approve contact/location/media access for one session, revoke | Action is blocked after revoke, history is scoped, external effects require confirmation |
| Notifications/background | A schedules task, changes account while task pending | No A task payload or notification body rendered to B |

Run existing CI suites first; add assertions incrementally to the currently used security/browser/Android harness without weakening existing tests. Distinguish synthetic browser account switching from authenticated real-Firebase testing. No production identities or data in test fixtures.

## First functional work gate

Before implementing an offline EMI calculator, inspect existing `Money` / loans/EMI components so a second conflicting calculator is not introduced. Then create a pure, deterministic, decimal-safe calculation module with fixtures for zero rate, short/long term, rounding, invalid input and amortization totals. Integrate only into existing approved Android and Web routes. No paid API, new Firebase collection or personal financial upload.

## Work not claimed by this document

No Android APK built, browser test run, device validation, Firebase write, production release, cryptographic E2EE implementation or AI provider request occurred as part of this documentation branch.
