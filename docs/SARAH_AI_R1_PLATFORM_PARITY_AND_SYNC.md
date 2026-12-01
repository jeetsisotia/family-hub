# SARAH AI — R1 Android / Web parity and synchronization

**Scope:** First verified delivery under the product-first SARAH AI roadmap (2026-12-02). This branch is a combination of reviewed App Hub parity candidate #77 and an account-safe synchronization status panel. It is not the full v9 roadmap or a claim of identical browser/Android capabilities.

## Shipped in this R1 candidate

| Surface | Android | Web / PWA |
| --- | --- | --- |
| App Hub | Nine user-purpose groups, existing route IDs and permission filter retained | Same nine category titles, 20 existing functional page destinations and 37 existing portable record-editor links |
| Personal / Family context | Firebase shared/private records and active family | Same Firestore project, record paths, activeFamilyId live following and server-verified family permissions |
| Data editing | Native editors and specialist screens | Existing portable editors, calculations and specialty screens; the web transaction path checks record freshness and rejects concurrent overwrites |
| Synchronization | Native sync and offline queue behavior retained, no new Android writes | New visible Sync Center uses actual listener metadata: server-confirmed, cached, pending writes, offline, permission/error and most recent confirmed snapshot |
| Appearance | Native app styling unchanged by this release | Existing product-first Black & Gold, selectable finishes and mobile chat preserved |
| Offline | Native Android offline behavior retained | Web PWA caches its static shell, Firestore caches supported data. Server-only/privileged views continue to require online verified access |

The Sync Center does **not** replicate phone-local pending queues, replace Firebase replication, force device synchronization or move appearance preferences across platforms. It reports what **this browser** can verify. A phone's offline edit can appear in the web app only once the phone reconnects and uploads it.

## Security / correctness invariants

1. Account and family changes stop old listeners, clear in-memory shared records and verify the active family before enabling restricted shared views.
2. The new UI reads only existing `onSnapshot(..., {includeMetadataChanges:true})` metadata and stream labels; it never reads hidden family records or starts its own privileged listeners.
3. Error and cached/connecting states do not say "everything synced." Client timestamps are explicitly labeled **browser session** confirmations.
4. No schema migration, Firestore rule change, phone signing/app identity change, paid provider call, or production user-data write is part of this release.
5. Shared record writes continue through transaction-based freshness checks and verified family edit access; conflict handling remains the existing implementation, not a simulated UI confirmation.
6. Demo fixtures show **Preview only** and never claim a real account or family synchronization.
7. Product appearance choices remain local to each device; hardware-only Android services (IME, Health Connect, background alarms, OS voice assistant, device GPS, native browser) cannot be made browser-identical.

## Verification gates

- `tools/web-test/app-categories.test.mjs`: matching categories, preserved Android routes, permission checks, unique accessible Web destinations.
- `tools/web-test/sync-health.mjs`: exact sync status derivation across live, pending, offline, cached, errored, demo and account-switch states.
- `tools/web-test/browser.mjs`: App Hub, all 37 editor links, desktop/320px/390px overflow, sync details on desktop/phone, record forms, Black & Gold and existing scroll-linked UI.
- `tools/web-test/browser-fixture-ci.mjs`: nine account-isolation scenarios.
- Android compile, Android PR build, unit suites, Firestore emulator rules and CodeQL on exact head before claiming release readiness.
- Authenticated two-device tests remain required to certify actual cross-device replication delays, Android offline queue delivery and multi-device notification behavior. CI demo/inert Firebase fixtures cannot prove those.

## Next scoped roadmap releases

- **R2:** specialized calendar/event editing, recurrence, reminders and coherent weekly/monthly views, reusing native data contracts.
- **R3:** expand verified finance payment/reconciliation flows and document/insurance renewal workflows, with cross-device write-collision tests.
- **R4:** privacy-scoped Photo Studio and foreground GPS (draft #76), and offline HIIT tools (draft #74), after independent device and permissions acceptance. Avoid merging older integration trees wholesale.
- **R5:** capability registry for Android versus Web; typed assistant actions, explicit approval and actual operation results; deeper Office/Academy/Builder features only when functional.
- **R6:** physical Android and installed-PWA acceptance, accessibility, performance and cross-platform synchronization tests with deliberately consented test accounts.

Source: `docs/SUPER_APP_ROADMAP.md`, `docs/WEB_APP_PARITY.md`, native `app/src/main/java/com/familyhub/app/ui/hub/Hubs.kt`, `web/record-catalog.mjs`, `web/app.js` and the `SARAH_AI_MASTER_ROADMAP_V9.md` draft in PR #67.
