# Integration candidate: #113 (fixed page themes) + #112 (chat media)

Branch: `integrate/113-112`, built on `main` 549c0588 (#106).
Status: **implemented on a branch — not merged, not deployed, not released.** Owner approval is needed for any merge,
PWA deploy or APK.

## What it contains
- PR #113 head `381e7fdd`: no theme selector; 23 fixed page palettes on web and Android (`PageStyles.kt`,
  `PageBrandBar.kt`); the original circuit-S logo; a persistent brand bar.
- PR #112 head `c252814c` (newer than the 3 Dec handover's `d47b99aa`): chat camera video, bounded MP4/WebM inline
  playback, SVG/oversize rejection, emoji search, and account/family-scoped teardown.

## Conflicts and how they were resolved
Seven files changed in both PRs. Four (`MainActivity.kt`, `web/app.js`, `web/sarah-experience-v2.css`,
`web/sarah-experience-v2.mjs`) merged automatically. The #113 change to `MainActivity` (the page route plus the
`PageBrandBar` top bar) and the #112 chat changes touch different regions. Three files conflicted:

| File | Resolution |
|---|---|
| `web/sw.js` | The union of both offline-shell lists. Each asset is listed once, at the version `index.html` loads. Cache name bumped to `sara-web-v82`, past both branches (v78, v81) |
| `web/index.html` | Module cache-busting versions bumped past both branches: `app.js?v=205`, `luxury-ui.mjs?v=6`, `signature-suite.mjs?v=4` |
| `tools/web-test/browser.mjs` | Identical assertion in both; kept #113's comment |

## Evidence so far (sandbox, offline)
- `tools/web-test/*.mjs` (23 suites, not counting the browser driver): **all pass**, including `shell.mjs`
  (97 cached assets, local imports, matching versions, unique HTML IDs).
- Unit-test workflow script run locally with kotlinc: **Suites failed: 0**. The cost-audit unit tests pass.
  The inventory check reports one known `BLOCKED: gif-external-preview: unverified`; that is the existing
  zero-cost gate, not a regression.
- **Not run here:**
  - Android compile and debug build: no Android SDK in the sandbox.
  - Firestore rules emulator (#112 changes the rules).
  - The browser preview workflow.
  - CodeQL.
  These must pass in CI **at this branch's exact head** before review.
- **Needs a phone:** all 23 pages on 320/390 px and Android, chat camera/video on real hardware, and an in-place upgrade over 2.1.214.

## Review checklist (for ChatGPT, the reviewer, and the owner)
1. The three-way resolution above (especially the `sw.js` shell list).
2. Fixed themes still hold on the chat screens #112 changed: no theme picker reintroduced.
3. Rules diff from #112: negative tests (third account, family admin reading DMs) are green in CI.
4. Six required workflows are green at the exact head.
