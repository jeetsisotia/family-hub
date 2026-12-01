# Web security hardening — 1 December 2026

This change protects specific client-side boundaries in the Family Hub / SARAH AI web app. It does not establish that a deployed app is free of vulnerabilities, change production Firebase rules, or alter the Android application ID or Firebase project.

## Changes

- A Gemini API key is held only in the current tab's memory. Signing out, changing accounts or reloading clears it. The legacy ownerless `fh_gemini` local-storage entry is removed rather than assigned to the next person to sign in. Users must re-enter their own key in Settings after this update.
- Account lifetimes have generation tokens. Late sign-in reads, stopped Firestore listeners and pending AI replies cannot repopulate or save conversation data under a later account. An AI request is aborted when the account changes, and its result is rejected even if the network still resolves.
- Sign-out clears the fitness form/plan, pending assistant input, undo state and attachment previews. Family changes also revoke attachment Blob URLs, stop playback and cancel voice recording. Async attachment preparation, uploads and microphone requests keep their original account/family scope.
- Multi-step transaction and record privacy moves capture both source and destination references before a network wait. An account/family change stops continuation and bulk moves, including switching away and back to the same family. The original is preserved until its copy succeeds; partial moves display a clear review message. Editing references, menus and transaction selections are cleared when leaving a family/account.
- Chat attachment previews allow a fixed set of passive image and audio MIME types. HTML/SVG cannot become an application-origin preview. Other files use `application/octet-stream` and download without opening an application-origin document. Received part counts, IDs, part sizes and total bytes are bounded.
- Attachment cache keys include both account and family. Firestore document IDs take precedence over untrusted fields with the same name.
- The service worker caches only known static shell assets. It leaves arbitrary same-origin URLs alone, does not cache redirected responses, and does not return HTML for a failed JavaScript/module request. Its cache version and module list are updated together.

## Validation

Run from the repository root:

```sh
node --check web/app.js
node --check web/sw.js
node --test tools/web-test/security.mjs
node tools/web-test/sync-state.mjs
node tools/web-test/fitness-coach.mjs
node tools/web-test/money-rules.mjs
```

The security tests execute the real app event handlers with inert browser/Firebase adapters. They cover a delayed profile fetch, a stale Firestore callback, an AI response arriving after an account switch despite cancellation, attachment preview rejection, logout cleanup, service-worker cache boundaries, account/family switching during a record copy, bulk continuation, preservation on copy failure and explicit handling of an incomplete move. No production account or data is used.

Before deployment, browser smoke checks should cover Google sign-in/sign-out, reload and re-entered Gemini key, family switching, sending/downloading a regular file, JPEG preview, audio recording/playback, and service-worker update from the prior deployed version. These checks require a test account and are not represented by the Node tests.

## Remaining boundaries

- Firestore's existing persistent offline cache is retained to avoid silently losing queued offline writes. It can contain sensitive data across browser sessions. A separate trusted-device opt-in and safe cache-migration/clear flow is still required for shared devices; this change does not claim to erase that cache. Firebase explicitly warns that persistent web caches are not automatically cleared between sessions: https://firebase.google.com/docs/firestore/manage-data/enable-offline.
- Fitness profiles remain account-keyed in browser local storage. Account separation in the UI is not encryption against another person controlling the same browser profile.
- A key used directly in a browser remains accessible to code running in that tab. Memory-only storage reduces persistence and cross-account exposure; it does not replace a properly authenticated server-side AI proxy.
- Downloaded files are not scanned for malware. MIME restrictions protect previews inside the app, not files opened later by another application.
- Server-side authorization, API restrictions, App Check, rate limits, dependency vulnerability checks, account security and deployment controls need independent verification. Existing offline Firebase CDN startup behavior is unchanged.

Blob URLs inherit their creator origin; previews therefore need this restriction even when attachment names are escaped: https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/blob.
