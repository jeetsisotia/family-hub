# SARAH AI — Existing feature categories and verification matrix

Reviewed 2026-12-02 against `README.md`, `docs/FEATURES.md`, `docs/WEB_APP_PARITY.md`, `web/app.js`, `web/record-catalog.mjs`, `app/src/main/java/com/familyhub/app/ui/hub/Hubs.kt`, and the existing browser smoke fixture. **Documented availability is not proof that every physical-device workflow has been tested.**

## What the reorganized navigation does

The Android App Hub and the Web/PWA App Hub now group **existing, navigable destinations** by purpose rather than mixing tools from unrelated domains. Nothing was deleted, no navigation route ID changed, and the shared permission filter `routeVisible(item.route, access)` remains in place. The PWA still uses its actual existing tabs and 37 record editors rather than advertising future features as live.

| Main category | Android: existing destinations | Web/PWA: existing destinations |
| --- | --- | --- |
| SARAH AI & agents | assistant, AI tasks, task history, command center, AI memory, model lab, providers, automations | Assistant, search |
| Chats & family | chats, calls, family, family inbox, decisions, safety | Family chat, Family, Family Inbox, decisions;  portable family records |
| Plans, work & documents | planner, calendar, reminder hub, notes, documents, meeting notes, projects, capture inbox | Today, planner, private notes, documents, tasks/shopping; portable reminder/document/project editors |
| Learn, code & research | study, flashcards, research, knowledge, job applications, career | Learning and portable education/job-related records where implemented |
| Money & business | finance, accounts, loans, bills, reports, budgets, financial insights | Money, Insights, portable bank/card/loan/insurance records |
| Health & wellbeing | health dashboard, gym, medicines, vitals | Health, portable health record editors |
| Travel & places | travel, trip agent, cab agent, saved places | Trips, portable travel/places records |
| Home, shopping & memories | home hub, shopping, wishlist, orders, family-life hub, memories | Saved products, Memories, portable home and family records |
| Apps, utilities & privacy | browser, services, tools, connectors, plugins, themes, design, privacy, approvals | Everyday Tools and Settings (browser is not equivalent to the native Android browser) |

Category titles in the Web record directory have been aligned with the new App Hub. Underlying record `group` identifiers and data types are unchanged.

## Source-backed feature status, with acceptance gaps

| Feature family | Source evidence | Remaining verification |
| --- | --- | --- |
| Existing finance engine | `docs/FEATURES.md` documents accounts, card status, loan/EMI schedules, budgets, transfers, reconciliation and due actions; `web/finance-tools.mjs` contains actual calculation/write-planning functions | Run exact-head Node regression and real authenticated Android/Web payment and cross-account cases; do not equate due alerts with payment |
| New offline loan comparison | `web/loan-planner.mjs` and `tools/web-test/loan-planner.test.mjs` exist on this draft branch; no user-facing Money integration yet | Exact-head Node test must pass; integrate after code/UI parity audit and test on mobile |
| Chat/calls and family | `README.md` and `docs/FEATURES.md` document family chat/calls, roles and shared/private data | Mobile/browser call negotiation, restrictive network cases, multi-device session/privacy and E2EE separately; E2EE is not presumed |
| Health & fitness | `docs/FEATURES.md` documents tracking, records, consented Health Connect; draft #64 contains offline HIIT | Device permission tests, background/screen-off behavior and PR integration |
| Photos/memories | `README.md` documents memories; draft #61 introduces local photo editing and foreground GPS | Actual device import/export, opt-in GPS and privacy acceptance; advanced generative editing planned, not present |
| AI & memory | Existing assistant and free-provider code, plus account-scoped memory/security implementation in repository | Live provider billing cannot be verified by an in-app confirmation alone; test fallback privacy and account switches |
| Web portable editors | `web/record-catalog.mjs` defines record editors; browser fixture expects **37** visible record links | These are record editing views, not proof of specialist parity for each related Android workflow |
| Professional Office/Academy/Builder expansion | Master roadmap v9 specifies the modules; some native study/research/agent/project routes are already present | Full PPTX/XLSX/Coding/Theme/Skill/App Builder features must be marked planned until actual functional export/execution is tested |
| Device agent / keyboard | Existing agent routes and tool infrastructure can be reused | System-wide Android IME and device voice assistant role are new native implementations; ordinary PWA cannot offer system-level keyboard control |

## Tested / pending distinctions

- **Static category regression added:** `tools/web-test/app-categories.test.mjs` checks the Web directory's unique tab destinations, Android destination retention, permission-filter references and the record-editor category mapping.
- **Existing automated coverage retained:** `tools/web-test/browser.mjs` checks the 37 portable record links, loan search flow and 320px App Hub overflow, among many other screens and account-isolation fixtures.
- **Current exact-commit CI:** Fetch latest GitHub Actions status; do not claim a pass until the exact PR head has completed.
- **Not tested here:** Live Firebase user accounts, bank/provider credentials, physical Android hardware, Play Protect behavior, hardware sensor permissions, real SMS/Gmail access or production E2EE.
- **UI release rule:** Confirm desktop and 320px/390px screenshots, readability/contrast, screen reader labeling, tap targets and no overflow before any publish.

## Next targeted UI refinements

1. Add account-scoped favorites/recent tools with proper persistence and permission checks, rather than hard-coded featured apps.
2. Introduce per-feature **Available / Limited / Planned** capability metadata that does not leak restricted app names.
3. Align Android/Web home shortcuts while preserving user-customized order, preferred theme and current routes.
4. Reconcile draft #66's compact app-first home UI instead of conflicting or replacing it without screenshot review.
5. Only add a calculator or creative-tool entry after the underlying processing and end-to-end tests are actually working.
