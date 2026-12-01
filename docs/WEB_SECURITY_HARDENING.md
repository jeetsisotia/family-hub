# Web security hardening — 1 December 2026

This change protects specific client-side boundaries in the Family Hub / SARAH AI web app. It does not establish that a deployed app is free of vulnerabilities, change production Firebase rules, or alter the Android application ID or Firebase project.

## Changes

- The active Gemini key is held in memory, backed by a UID-specific IndexedDB record encrypted with a non-exportable key. An account switch drops the active key and loads only the new account's key. The ownerless `fh_gemini` local-storage entry is ignored, so users who saved a browser-wide key must re-enter it.
- Account lifetimes have generation tokens. Late sign-in reads, stopped Firestore listeners and pending AI replies cannot repopulate or save conversation data under a later account. An AI request is aborted when the account changes, and its result is rejected even if the network still resolves.
- Sign-out clears the fitness form/plan, pending assistant input, undo state and attachment previews. Family changes also revoke attachment Blob URLs, stop playback and cancel voice recording. Async attachment preparation, uploads and microphone requests keep their original account/family scope.
- Multi-step transaction and record privacy moves capture both source and destination references before a network wait. An account/family change stops continuation and bulk moves, including switching away and back to the same family. The original is preserved until its copy succeeds; partial moves display a clear review message. Editing references, menus and transaction selections are cleared when leaving a family/account.
- Chat attachment previews allow a fixed set of passive image and audio MIME types. HTML/SVG cannot become an application-origin preview. Other files use `application/octet-stream` and download without opening an application-origin document. Received part counts, IDs, part sizes and total bytes are bounded.
- Attachment cache keys include both account and family. Firestore document IDs take precedence over untrusted fields with the same name.
- The service worker caches only known static shell assets. It leaves arbitrary same-origin URLs alone, does not cache redirected responses, and does not return HTML for a failed JavaScript/module request. Its cache version and module list are updated together.
- The document uses `strict-origin` for referrers. HTTPS requests can send the site origin without page paths or query strings, while HTTPS-to-HTTP downgrades omit the referrer. This preserves compatibility with website restrictions on the Firebase browser API key.
- Shared family metadata, chat metadata, attachment parts and call offers require server reads; cached shared content cannot stand in for current authorization. Existing owner-scoped caches and pending writes remain intact.
- Chat sends freeze the account, family, sender, reply and edit target before awaiting reads. A stale error cannot restore the previous account's draft into a new account's composer.
- One-to-one and group calls retain the initiating account/family generation through media permission grants, signaling, listeners and cleanup. Late microphone/camera grants are stopped; stale callbacks cannot revive media, signal into another family's call or end a newer call.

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

The security tests execute the real app event handlers with inert browser/Firebase adapters. They cover a delayed profile fetch, a stale Firestore callback, an AI response arriving after an account switch despite cancellation, attachment preview rejection, logout cleanup, service-worker cache boundaries, the cached shell's referrer policy, account/family switching during a record copy, bulk continuation, preservation on copy failure and explicit handling of an incomplete move. Additional cases cover late key persistence, free-only fallback, shared cached metadata, delayed chat edits/errors, late media grants, current incoming/group-call behavior, and signaling across account/family round trips. No production account or data is used.

Before deployment, browser smoke checks should cover Google sign-in/sign-out, reload and owner-only restoration of the encrypted Gemini key, family switching, sending/downloading a regular file, JPEG preview, audio recording/playback, and service-worker update from the prior deployed version. These checks require a test account and are not represented by the Node tests.

## Firebase browser-key compatibility

For the known GitHub Pages app and its Firebase Authentication helper, the recommended website restrictions are:

```text
https://jeetsisotia.github.io
https://jeetsisotia.github.io/*
https://family-hub-1465f.firebaseapp.com
https://family-hub-1465f.firebaseapp.com/*
```

Use host-level restrictions because cross-origin requests send only the origin; a `/family-hub/*` restriction would reject them. Google documents the host and host-with-path-wildcard pair for allowing one domain. Do not add a broad `*.github.io` or `*.firebaseapp.com` entry. Add `family-hub-1465f.web.app` only if that site is confirmed to serve the app; an Authentication authorized-domain entry alone does not establish that it does.

A deployed `no-referrer` policy would omit the header needed for website restrictions. The existing `main` HTML has no referrer meta; modern browsers default to `strict-origin-when-cross-origin`. The pending hardening policy is explicitly `strict-origin` to avoid introducing this incompatibility. Check the actual deployed response and complete Google sign-in plus authenticated data access after changing the key restriction. These local tests do not verify live key settings, response headers or the Authentication helper.

References: [Google API key website restrictions](https://docs.cloud.google.com/docs/authentication/api-keys#http_referrers), [Referrer-Policy behavior](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy), and [Firebase API keys](https://firebase.google.com/docs/projects/api-keys).

## Remaining boundaries

- Firestore's persistent offline cache retains queued writes. The PWA uses server snapshots for shared-family records, so an offline launch does not display shared records cached under another account. It can still hold sensitive data on disk across browser sessions. A separate trusted-device opt-in and safe cache-migration/clear flow is still required for shared devices; this change does not claim to erase that cache. Firebase explicitly warns that persistent web caches are not automatically cleared between sessions: https://firebase.google.com/docs/firestore/manage-data/enable-offline.
- Fitness profiles remain account-keyed in browser local storage. Account separation in the UI is not encryption against another person controlling the same browser profile.
- A key used directly in a browser remains accessible to code running in that tab. UID-scoped encryption protects against unintended account carryover. Same-origin scripts can still access the vault.
- Downloaded files are not scanned for malware. MIME restrictions protect previews inside the app, not files opened later by another application.
- Server-side authorization, API restrictions, App Check, rate limits, dependency vulnerability checks, account security and deployment controls need independent verification. Existing offline Firebase CDN startup behavior is unchanged.

Blob URLs inherit their creator origin; previews therefore need this restriction even when attachment names are escaped: https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/blob.
