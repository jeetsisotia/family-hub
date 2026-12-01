# Web account-isolation checks

## Node regressions

From the repository root:

```bash
node --test tools/web-test/security.mjs
node tools/web-test/sync-state.mjs
node tools/web-test/money-rules.mjs
node tools/web-test/fitness-coach.mjs
```

The security suite executes the actual application handlers with inert DOM,
Firebase and media adapters. It covers stale callbacks, owner-scoped keys and
history, shared-cache boundaries, account/family round trips, call cleanup and
free-model routing. These tests do not establish browser or Android behavior.

## Local browser fixture

Use a dedicated, unused localhost port for this fixture. It runs the actual
PWA service worker and origin storage; keep its origin separate from any local
app session containing user data.

```bash
python3 tools/web-test/browser-fixture.py --port 8765
```

Open **http://127.0.0.1:8765/** in a browser on the same computer and click
**Run account tests**. The page displays each result and ends with either
`ALL PASSED (7 browser scenarios)` or a failure message. **View Alice**,
**View Bob** and **Sign out** allow inspection of the fixture accounts.

The fixture serves the real `web/index.html`, `app.js`, credential vault and
service worker. Only the three explicit Firebase SDK import URLs in the
fixture application's response are rewritten to the local adapter. The
checked-in production files are not rewritten. A content-security policy
blocks external connections, and the adapter answers the allowed Gemini
requests in memory. The server never proxies Firebase or AI services.

The seven browser scenarios cover:

- Native IndexedDB and WebCrypto storage with distinct, non-exportable AES keys.
- A → B → A history and credential restoration through the actual UI.
- Late provider replies, including a return to the same account.
- A delayed native decryption result arriving after switching accounts.
- Exact free-model fallback requests, without search tools or redirects.
- Key removal, another account's preserved key, and sign-out state.
- The actual service worker's shell cache and a simulated network failure.

Each run creates random fixture-only UIDs and fake credentials. Final cleanup
removes only those two credential records. It does not delete the database,
clear unrelated records, or clear browser caches. The existing service
worker's normal shell-cache version handling remains unchanged. A failed run
may leave fake records if the browser is closed before cleanup; they cannot
be adopted by a later run because the next UIDs are new.

**Verification status:** the fixture's JavaScript/Python syntax has been
checked. Full execution was blocked because the available cloud browser could
not reach this workspace's localhost server. The seven browser scenarios have
**not been recorded as passed**. Run the fixture in a reachable local browser
before claiming native-browser verification.

This is an adapter-based regression fixture, not a live Firebase authorization
test, Google OAuth test, provider-billing check, or real WebRTC/device test.
Firestore authorization is tested separately with the repository emulator
suite. Physical Android account switching, WebView cleanup and live credential
flows still require their own verification.
