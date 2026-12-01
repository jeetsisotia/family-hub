# Web account-isolation checks

## Node regressions

From the repository root:

```bash
for suite in tools/web-test/*.mjs; do
  case "$suite" in */browser.mjs|*/browser-fixture-*.mjs) continue ;; esac
  node "$suite" || exit 1
done
```

The security suite executes the actual application handlers with inert DOM,
Firebase and media adapters. It covers stale callbacks, owner-scoped keys and
history, shared-cache boundaries, account/family round trips, call cleanup and
free-model routing. The provider suites reject paid/custom-model/tool overrides, require exact-key confirmation, cancel stale replies/retries and check the authoritative Gemini vault path. The vault suite uses native WebCrypto with simulated IndexedDB transaction delivery, including peer changes during decryption. These tests do not establish browser or Android behavior.
The other Node suites cover record editors, finance, health, family authority,
backup/restore, and offline shell assets. `browser.mjs` runs the separate hosted
layout check; `browser-fixture-*.mjs` are browser modules served by the fixture
below and must not be executed as Node test suites.

## Hosted browser gates

The **Web preview checks** workflow runs two independent jobs for the exact PR
commit. `web-ui` keeps the layout, record-route, dialog and demo-isolation checks.
`web-account-isolation` runs `browser-fixture-ci.mjs`, which starts the fixture
below on a dedicated ephemeral localhost port and clicks **Run account tests**
in a fresh Chromium context with native IndexedDB, WebCrypto and service workers.

The account gate requires exactly nine distinct `PASS` results, the final
nine-scenario success status, and no application/runtime errors or forbidden
network requests. The fixture CSP, browser request interception and a rejecting
proxy keep traffic local, including service-worker traffic. All accounts and keys
are synthetic; no live Firebase access, provider calls or billing checks run.

The `web-account-isolation-results` artifact contains
`account-isolation-results.json`, `account-isolation-server.log`, and a screenshot
named `account-isolation.png` on success or failure after a page opens. These
files use the existing `.artifacts/web-ui` directory. The driver closes its
browser and fixture server after either outcome. The browser driver remains
excluded from Node-suite discovery by the `browser-fixture-*.mjs` pattern.

## Local browser fixture

Use a dedicated, unused localhost port for this fixture. It runs the actual
PWA service worker and origin storage; keep its origin separate from any local
app session containing user data.

```bash
python3 tools/web-test/browser-fixture.py --port 8765
```

Open **http://127.0.0.1:8765/** in a browser on the same computer and click
**Run account tests**. The page displays each result and ends with either
`ALL PASSED (9 browser scenarios)` or a failure message. **View Alice**,
**View Bob** and **Sign out** allow inspection of the fixture accounts.

The fixture serves the real `web/index.html`, `app.js`, credential vault and
service worker. Only the three explicit Firebase SDK import URLs in the
fixture application's response are rewritten to the local adapter. The
checked-in production files are not rewritten. A content-security policy
blocks external connections, and the adapter answers the allowed Gemini
requests in memory. The server never proxies Firebase or AI services.

The nine browser scenarios cover:

- Legacy/replacement keys require explicit account-configuration confirmation; revocation cancels an active cloud request.
- Native IndexedDB and WebCrypto storage with distinct, non-exportable AES keys.
- A → B → A history and credential restoration through the actual UI.
- Late provider replies, including a return to the same account.
- A delayed native decryption result arriving after switching accounts.
- Pinned-model fallback requests after explicit confirmation, without search tools or redirects.
- Two real PWA contexts sharing native encrypted storage: key-free revocation notices, blocked fresh requests, and rejected same-key replies with deliberately delayed native notices.
- Key removal, another account's preserved key, and sign-out state.
- The actual service worker's shell cache and a simulated network failure.

Each run creates random fixture-only UIDs and fake credentials. Final cleanup
removes only those two credential records. It does not delete the database,
clear unrelated records, or clear browser caches. The existing service
worker's normal shell-cache version handling remains unchanged. A failed run
may leave fake records if the browser is closed before cleanup; they cannot
be adopted by a later run because the next UIDs are new.

**Verification status:** local reconciliation uses syntax/HTTP checks and Node regressions only; no local browser execution is claimed. The existing nine-scenario hosted gate must pass for the exact integrated commit before claiming native-browser verification. A pass from a predecessor commit does not certify a newly merged application. The layout job exercises the expanded UI with inert demo data; its provider scenario uses a synthetic memory-only Groq key, while the separate account fixture tests explicit Gemini vault persistence.

This is an adapter-based regression fixture, not a live Firebase authorization
test, Google OAuth test, provider-billing check, or real WebRTC/device test.
Firestore authorization is tested separately with the repository emulator
suite. Physical Android account switching, WebView cleanup and live credential
flows still require their own verification.
