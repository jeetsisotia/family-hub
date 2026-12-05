# SARAH AI — Master Development, QA, AI Transformation and Super App Specification

Repository: https://github.com/jeetsisotia/family-hub
Live PWA: https://jeetsisotia.github.io/family-hub/
Installed Android baseline: build 214 (upgrade path); owner's installed build for UAT: 2.1.244 (5 Dec 2026)
Addendum: `docs/SARAH_AI_UAT_BUILD_244_REQUIREMENTS_2026-12-05.md` (owner's consolidated UAT of build 244). It adds to
this specification and replaces nothing approved here. Its matrix is `docs/UAT_244_VERIFICATION_MATRIX.md`.
Implementation owner: Claude Code

## A. Ownership and source of truth
1. Transform SARAH AI into a premium, secure, zero-cost personal, professional and family super app, with a unified assistant, agents, finance, communication, travel, career, health, education, Office, research, shopping, creative and developer tools, browser, connectors, memory and automations.
2. Independently implement, test, manage scoped branches and PRs, resolve conflicts, update documentation and prepare releases. Ask the owner only for credentials, permissions, irreversible changes, external costs, major architecture decisions, legal requirements, signing or release authorization. Continue independent work when blocked.
3. Reconcile existing roadmap v9, issue #118, current branches, PRs and CI. Review README.md, PROGRESS.md and docs/FEATURES.md, SUPER_APP_ROADMAP.md, SARAH_AI_COMPLETION_PLAN.md, SARAH_AI_EXISTING_FEATURE_CATEGORY_AUDIT.md, SARAH_AI_R1_PLATFORM_PARITY_AND_SYNC.md, WEB_APP_PARITY.md, WEB-AND-DESKTOP.md, ALZERA_MASTER_ARCHITECTURE.md, ALZERA_IMPLEMENTATION_ROADMAP.md, ALZERA_AI_ARCHITECTURE.md, ALZERA_AUTOMATION_ARCHITECTURE.md, ALZERA_PLUGIN_ARCHITECTURE.md, ALZERA_SECURITY_MODEL.md, ALZERA_DATA_MODEL.md, ALZERA_DATA_MIGRATION.md, ALZERA_API_INTEGRATIONS.md, ALZERA_TEST_PLAN.md, ALZERA_LIMITATIONS.md, ALZERA_COST_MODEL.md, sarah-cost-manifest.json, TESTING.md and PHONE_TEST_CHECKLIST.md. Preserve every approved requirement and map original IDs to a single tracker. The original SUPER_APP_FREE_BLUEPRINT.md was reported missing; do not claim recovery without the source. Distinguish implemented, integrated, tested, verified, released, partial, planned, blocked, setup required and unsupported. Reuse working code.

## B. Immediate QA defects
Evidence: 1000468830.jpg and 1000468831.mp4 through 1000468836.mp4. Reproduce each defect and identify root cause; do not assume the reported symptoms establish the underlying code fault.

### 4. D01 — Emoji picker (P2)
Comprehensive supported Unicode emoji library, categories, keyword search, recent/frequent emojis, skin tones and variations, direct entry/paste, selected highlight and preview. Create/edit/reorder/merge/safely delete spending, income and combined categories. Prevent duplicates and orphaned references; preserve history; Android/Web consistency.

### 5. D02 — Uncategorized spending (P1)
Make card open all eligible transactions without valid categories; fix Only Uncategorised and bulk mapping. Handle null, empty, missing, invalid, deleted and legacy references. Keep Other distinct. Individual/bulk mapping, search, date/account/personal/family filters, merchant-based suggestions and user-approved rules. Refresh totals, charts and counts immediately; reconcile with underlying records; no uncertain automatic assignments.

### 6. D03 — Wallet last four digits (P2)
Dynamic forms for savings/current accounts, credit/debit cards, UPI, wallets, cash, FASTag, prepaid and other sources. Last four digits optional unless documented integration requires them; never require irrelevant fields. Never collect full card numbers, CVV, PIN, banking passwords or OTPs. Custom names/icons, edit/archive/safe deletion, duplicate prevention, preserve transaction links, accurate balances and personal/family classification.

### 7. D04 — Untagged account/card spending (P1)
Clickable drill-down, correct Not Tagged filter, null/empty/missing/invalid/deleted/legacy references, individual/bulk account mapping, suggestions and approved rules, immediate refresh. Reconcile filtered totals, counts and category breakdowns; exclude internal transfers from spending, prevent duplicates and enforce scope isolation.

### 8. D05 — LinkedIn and job search (P1)
Fix browser intents, deep links, authentication redirects, installed-app handoff, default browser fallback, embedded browser limitations, error/retry. Preserve supported title, keywords, location, experience, salary, job type and industry filters. Audit LinkedIn, Naukri, Indeed, Glassdoor, Foundit, Google Jobs and company sites. Respect authentication, terms and access restrictions. Career agent: discovery, saved jobs, resume matching, application tracking, interview prep and recommendations. No unauthorized submissions or personal-data sharing.

### 9. D06 — Trip Planner (P1)
Trace input → validation → saved trip → agent → external search → itinerary → budget. Preserve origin/destination, departure/return dates, adults/children, preferences, mode/type, hotels, budget/currency, activities and special requirements. Correct time zones, date formats, airports, counts, persistence and search parameters. No silent defaults. Confirm summary before search; edits preserve other fields. Shared validated trip data across flight/hotel/calendar/budget/itinerary agents. Multi-city where feasible, estimated vs verified prices, booking links and browser fallback. No unauthorized booking/payment.

### 10. D07 — AI interface (P1)
Agents difficult to discover; interface static and unintuitive. Implement Part D, not cosmetic fixes alone.

### 11. D08 — Incorrect EMI status (P1)
Reported KIA Seltos EMI ₹20,660, start date shown 5 Dec 2024, future instalments through Dec 2028 shown Paid. Verify recording 1000468836.mp4 and stored records. Upcoming, Due Today, Overdue, Partially Paid, Paid only with confirmed settlement, Closed only when settled/foreclosed. Never infer payment from schedule creation or elapsed due date. Record actual payment date/amount/account; map bank transactions; support partial/advance payments, prepayment, foreclosure, correction/reversal and history. Prevent duplicate payments/expenses. Preserve history on edit. Calculate original/outstanding principal, rate, EMI, tenure, total interest, principal/interest paid, paid/remaining instalments, overdue amount, outstanding scheduled repayments, next due date, closure date and progress. Distinguish principal from total scheduled repayments and principal repayment from interest expense and cash outflow. EMI calendar/reminders/alerts, amortization, progress charts, prepayment and interest-saving calculators, multiple loans, personal/family classification and sync. Audit display vs persisted status vs calculations vs sync. Safe reversible correction; preserve genuine payments; confirm ambiguous history. P0 if confirmed corruption, genuine record loss or unauthorized access.

## C. Financial platform
12. Audit income, expenses, categories, wallets, bank accounts, cards, cash, UPI, transfers, loans, EMIs, budgets, investments, savings, recurring payments, subscriptions, insurance, net worth, reports, search, merchant mapping, reconciliation, statement import, supported SMS import, CSV/XLSX. Verify no duplicates/missing records, accurate balances/date filters/classification/refunds/reversals/currency/liabilities/card calculations, Android/Web consistency and scope isolation. Every summary with underlying records should drill down. Deterministic calculations; never invent transactions, balances, payments, investment values, interest, merchant information or live prices.

## D. Unified AI intelligence
13. One assistant understands authorized context, selects models and specialist agents, coordinates tasks, researches, creates artifacts, prepares and executes authorized actions, reports progress and consolidated results, maintains history. Avoid disconnected tools.
14. Reuse UniversalChat, AiProvider, AiRouter, AgentRegistry, Orchestrator, KeyVault, permission engine, action gateway, approval centre, audit log, emergency stop, memory, Model Lab, connected apps, declarative plugins, automation engine and App Hub. Capability matrix: implementation, gaps, Android/Web, dependencies, cost and evidence.
15. AI landing: original logo, futuristic page theme, greeting, prominent assistant, text/voice/conversation/camera/image/document input, web/deep research, suggestions, quick actions, recent/favourite agents, searchable hub, active/scheduled/completed tasks, approvals, history, memory, Model Lab, connectors, automation and settings. Advanced configuration secondary; agents immediately discoverable.
16. Multimodal assistant: text, voice, images, screenshots, camera, PDFs, documents, spreadsheets, presentations, URLs, records and authorized context. Streaming, history/search/folders/projects, edit/regenerate/stop/copy/share, voice playback, follow-ups, citations, previews, tables/charts, actions and export. Preserve context across navigation; disclose limitations.
17. Free-only model routing: Gemini, Groq, OpenRouter and feasible local models. No paid OpenAI/Anthropic activation in free-only mode. Automatic/manual/task routing, streaming, context/token/quota monitoring, rate-limit handling, allowed fallback, local fallback, Model Lab, second opinions, availability/model/cost visibility. User confirmation is not independent billing verification. Encrypted account-scoped keys; never log or sync secrets.
18. Agent Hub — twelve groups:
- Personal: daily planner, calendar, reminders, tasks, recommendations, routines, organization, briefings, habits.
- Finance: expenses, categories, reconciliation, budgets, savings, loans/EMIs, debt, investments/portfolio research, insurance, tax information, financial documents, subscriptions, net worth.
- Career: jobs, LinkedIn/portals, resume creation/matching/ATS review, cover letters, interviews, salary research, planning, application tracking, alerts.
- Travel: trips, flights, hotels, trains, buses, cabs, routes, navigation, itineraries, budgets, packing, documents, family coordination.
- Health: fitness coach, workouts, gym progression, nutrition, habits, medication reminders, health documents, Health Connect, wellness. No diagnosis or unauthorized external health-data sharing.
- Family/home: calendar, tasks, household, shopping, budget, children/guardians, approvals, maintenance, safety, supported smart home.
- Office: email, meetings, documents, spreadsheets, presentations, PDF, projects, reports, analysis, dashboards, knowledge, communication. Validate real DOCX/XLSX/PPTX/PDF outputs.
- Research: web/deep research, source comparison, documents, local knowledge/graph, semantic search, OCR, PDF, verification, summaries, reports. Local sensitive extraction/indexing; distinguish sources and inference.
- Academy: tutor, learning roadmap, study planner, quizzes, flashcards, exams, languages, coding, skills, progress.
- Shopping: research/comparison, wishlists, supported price tracking, recommendations, purchase planning, inventory, subscriptions, local services. No invented prices/availability/purchases.
- Developer: coding, review, debugging, GitHub, website/app/theme/skill/agent/workflow builders, APIs, documentation, testing. Sandbox executable outputs; no arbitrary mobile plugins.
- Creative: writing/content, verified free image generation, local photo editing, image analysis, design, social content, supported audio/video; disclose quotas/cost/device limits.
19. Standard agent cards: icon/name/description/capabilities, quick start, prompts, inputs, permissions, sources, activity/history, favourite/pin, previews, errors/retry/cancel, approvals/privacy/provider/cost. Search/categories/recent/recommended. Available, Limited, Setup Required, Planned, Unavailable; no fake controls.
20. Orchestration: understand intent, clarify only missing essentials, select agents, plan dependencies, validate permissions/cost, safe concurrency, approvals, validate and consolidate outputs, save authorized results and audit. Example: seven-day Dubai family trip within ₹1.5 lakh coordinates travel, finance, research, calendar without altering inputs or booking without approval. Idempotent cross-module writes.
21. Task centre: Draft, Awaiting Information, Queued, Running, Awaiting Approval, Paused, Completed, Failed, Cancelled, Blocked. Show objective, agents, inputs, plan, actual steps/progress, approvals, sources/outputs/errors/retry/history. Editable inputs, durable IDs, duplicate guards, restart/network recovery. No fake progress/background execution.
22. Memory: explicit personal/authorized family memory, preferences, instructions, project context, search/edit/export/delete/pause, permissions and source visibility. Preserve encrypted local isolation. No silent extraction/cloud sync/provider sharing; future automatic memory opt-in and privacy reviewed. Local knowledge layer.
23. Automation: time/event/conditional/manual triggers; daily/weekly briefings, EMI/budget/subscription/family/calendar/job/travel/shopping/fitness reminders. Visual Trigger → Condition → Agent → Action → Approval → Result; create/edit/pause/resume/delete/history, rate limits and duplicate protection. Distinguish foreground/opportunistic/OS/trusted-server execution; Spark/PWA do not guarantee 24/7 execution.
24. Connectors: Google Calendar/Drive/Gmail, Microsoft 365/Outlook, GitHub, browser, maps, travel, jobs, shopping, Health Connect, smart home. Capabilities, permissions/data, auth/status/cost/last sync/limits/disconnect/revoke. Respect OAuth; no confidential secrets in clients. MCP only via reviewed trusted host with scoped approvals. Signed declarative plugins only.
25. Native device track: Android assistant role, voice shortcuts, share-to-SARAH, rewriting, smart replies, translation, summaries, optional keyboard. Explicit activation; never capture passwords/PINs/OTPs/sensitive inputs. No claim PWA supports system-wide IME.
26. Safety: Assist prepares; Approval authorizes exact action; Trusted Automation narrowly scoped, revocable. Appropriate authorization for payments, purchases, financial changes, bookings, applications, external messages, sensitive documents, sharing, deletion and permission changes. Preserve gateway, approvals, audit, emergency stop, isolation, duplicate guards and recovery.

## E. Super app roadmap
27. Communication: personal/family/group chat, voice notes, images/documents/video, voice/video/group calls, camera, emoji/GIF search, stickers, search/replies/forward/reactions/edit/delete/pin/read indicators/notifications/media galleries/history, privacy-safe contact discovery. Evaluate disappearing messages, opt-in expiring location, encrypted storage/key recovery and restrictive networks. No unverified E2EE claims; document STUN/TURN limits. Desktop split pane, persistent mobile Home/navigation.
28. Office: documents, spreadsheets, presentations, PDF, notes, meetings, projects, tasks, calendar, research, knowledge, files/templates/reports/dashboards. Real editing/export DOCX/XLSX/PPTX/PDF/CSV/Markdown/TXT where feasible. OCR, search, extraction, summaries, meeting prep/notes/actions, project workspaces, permission-aware collaboration. Validate actual files.
29. Browser: secure URLs, search/history/bookmarks/tabs/downloads, external fallback, installed app handoff, session isolation, media controls, approved interactions; no bypassing site security.
30. Travel: trips, itineraries, budgets, packing, saved places, flight/hotel/cab/train/bus search, calendar/reminders. Evaluate OSM/MapLibre, opt-in GPS, permitted local maps, routes, family location expiry/permissions and provider costs.
31. Health: Health Connect, steps, workouts, gym history, strength, coaching, nutrition, plans/recovery, medication reminders, documents/goals. Keep protected Health Connect data Android-local; manual Web alternatives.
32. Family/home: spaces, invitations, roles, guardians/children, approvals, shared calendars/tasks/shopping/budgets, inventory/maintenance/emergency/safety. Evaluate opt-in MQTT/Matter separately from vendor shortcuts. Enforce isolation.
33. Media: memories, private/family albums, camera/import, local crop/rotate/export, organization/search. Advanced image/audio/video only when feasible and free.
34. Shopping: private/shared wishlists, comparisons, manual/supported live prices, target prices, lists, planning, inventory, subscriptions; distinguish manual/estimated/verified prices.
35. Academy/Builder: study, flashcards, quizzes, tutoring, learning paths, coding, skills, progress, research/projects; website/app/theme/agent/skill/workflow builders with sandbox and permissions.

## F. Design and UX
36. Original logo style unchanged; page-specific logo/surrounding/accent colours, icons and low-opacity backgrounds. Futuristic AI, not hotel-style. Apple-like clarity, refined typography, compact cards, hierarchy, spacing, subtle animation, accessible targets, skeleton/empty/error states, haptics and reduced motion. Performance first.
37. Persistent Home/mobile navigation, sticky logo/name/greeting/category and personal/family selector, category mouse-wheel/touch scrolling, desktop/tablet/mobile layouts, keyboard handling, no clipping/dead ends. Remove manual theme switcher; automatic page themes. Preserve navigation unless reviewed change needed.
38. Interactive charts/drill-down, search/filter/sort, quick/contextual actions, actual progress, refresh/retry/confirmation/undo where safe; no decorative fake functionality.

## G. Platform parity
39. Audit all categories/pages/workflows on Android, Web/mobile Web/PWA/desktop. Shared account, scope, family selection, finance/categories/accounts/loans/EMIs/budgets/trips, AI conversations/tasks/approvals, reminders/events/tasks/shopping/chat/workouts/settings as appropriate. Shared schemas/validation; account/family switching, sign-out, revocation, network/offline, conflicts, duplicate writes, stale listeners/cache. Clear unauthorized context immediately. Document native-only limitations; never weaken privacy for parity.

## H. Competitive research
40. Research current Google Play, Apple App Store, official docs, modern Web/accessibility/performance standards. Benchmark ChatGPT, Claude, Gemini, Perplexity, Copilot, Apple Intelligence, Manus, Notion AI; Google Wallet, Paytm, PhonePe, CRED, Money Manager, BudgetBakers Wallet, YNAB, Axio; WhatsApp, Telegram, Signal, iMessage; Google Maps/Travel, MakeMyTrip, TripIt, Uber; LinkedIn, Naukri, Indeed, Glassdoor; Microsoft 365, Google Workspace, Notion, Todoist, Trello, Canva; Zapier, n8n, Tasker, Apple Shortcuts and device assistants. Identify gaps, better journeys/navigation, orchestration/automation, performance/accessibility/privacy and consolidation opportunities. Record date, sources, availability, restrictions, cost, applicability and priority. Preserve identity; do not blindly copy.

## I. Security and cost
41. Firebase auth/authorization/rules, personal/family/guardian/child isolation, server authorization where applicable, secure local/encrypted credentials, no hardcoded secrets/sensitive logs/unauthorized telemetry, consent analytics, safe URLs/WebView/content security, safe AI actions, duplicate guards, migrations, dependency scans/CodeQL, switching/revocation. Keep PR #117 on hold until existing gates independently satisfied and authorization obtained. No unapproved PostHog activation; withdrawal stops collection and clears applicable local state. Never weaken safeguards.
42. Zero-cost: verified free tiers, local/on-device processing, open source, Firebase Spark, GitHub Pages, user-owned credentials, caching/lazy loading/quota management. Update docs/sarah-cost-manifest.json. No mandatory paid APIs/subscriptions/hosting/routing/infrastructure/hidden charges without approval. Free tiers may change; document limitations.

## J. Performance and QA
43. Measure cold/warm startup, loading/navigation/scrolling, Compose recomposition, Web rendering/bundles/assets/images, memory/battery, Firebase reads/writes/listeners/queries/network, streaming/background/cache/service workers. Web Core Vitals and accessibility; avoid unnecessary animation/requests/activity.
44. Test every page/card/button/icon/filter/dropdown/search/sort/form/persistence/navigation/back/keyboard/scroll/sticky header/bottom nav/loading/empty/error/notification/camera/mic/attachment/link/offline/recovery/sync/switching/accessibility/performance/data preservation. Identify placeholders/dead controls.
45. Run unit/integration, Android compile/assemble/emulator/compatibility, Web build/UI, financial/filter/category/account/EMI/trip/browser/AI routing/orchestration/task/approval/duplicate tests, Firebase rules/auth/isolation/migration/sync, CodeQL/dependencies/cost manifest. Regression tests for each defect.
46. EMI scenarios: new unpaid loan, historical confirmed payments, future unpaid/advance paid, due today/overdue/partial, reversal/edit/prepay/foreclose, duplicates, reconciliation, migration and sync.
47. AI scenarios: discovery/quick start/multimodal/model selection/free routing/quota/provider failure/local fallback/orchestration/input preservation/approval/cancel/retry/recovery/duplicates/switching/revocation/memory isolation/sensitive data/progress/unsupported disclosure.
48. Chrome/browser and Android emulator/physical device where available. Reproduce recorded journeys. Distinguish code review, unit/integration/CI/browser/emulator/physical/owner acceptance. CI alone is not proof of UI resolution; never claim physical testing without evidence.

## K. Delivery tracks
49. R0 audit: repo/branches/PRs/CI/issue #118/v9, feature/agent/connector inventory, defects/root causes, overlap, security/performance baseline, capability matrix, defect tracker and single roadmap. Urgent fixes parallel.
50. R1 critical fixes: EMI, uncategorized/unlinked spending, reconciliation/data integrity, trip, LinkedIn, wallet, emoji. Regression and independently releasable stable update.
51. R2 AI interface: landing, searchable agents, categories/quick starts/favourites/recent, tasks/approvals, premium responsive Android/Web. Expose working agents first.
52. R3 assistant: chat/multimodal/conversation/model routing/structured outputs/citations/local fallback/consent/free safeguards.
53. R4 orchestration: specialist integration, dependencies, cross-module workflows, accurate inputs, recovery/duplicates/progress/approval, verified finance/career/travel.
54. R5 Office/research/Academy: actual document/spreadsheet/presentation/PDF, OCR, research/search, education/study/productivity.
55. R6 memory: controls, permission-aware retrieval, projects, personalization, local indexing, isolation.
56. R7 automations/connectors: unified interface, visual workflows, supported scheduling, verified connectors, permissions/approvals/audit/proactive assistance.
57. R8 advanced: communication/browser/travel/health/family/shopping/creative/developer/builders/local AI/device assistant/keyboard feasibility.
58. R9 optimization/release: parity, performance/accessibility/memory/battery, security/cost/regression, signed APK, upgrade and private distribution. Incremental releases; do not wait for all future features.

## L. GitHub and release
59. Inspect main/development/PRs/CI/overlap/blockers. Scoped branches, shared-file coordination, preserve working features, reviewable PRs/tests/docs, resolve conflicts, respect protection/gates; no unverified merges or protected force-pushes. GitHub source of truth; update #118.
60. Upgrade over installed build 214: same application ID/signing identity, higher version code, compatible database/migrations/Firebase, preserve authentication where possible, finance/loans/family/chats/settings/local records, backup/recovery. No uninstall/reset/incompatible APK.
61. Release gates: resolve P0 and release-blocking P1; verify finance/filter/EMI/trip/auth/isolation/rules/regression/exact-head CI/signing/upgrade/data preservation/rollback/cost/privacy/security. Verify certificate and checksums. Approved private distribution only after authorization and gates; provide actual working link when available.

## M. Tracking and reporting
62. Defect tracker: ID/module/issue/severity/evidence/repro/root cause/solution/status/files/issue/PR/exact SHA/CI/verification/blockers/release. D01 and D03 P2; D02/D04/D05/D06/D07/D08 P1. P0 for confirmed security breach, cross-family access, irreversible corruption or genuine financial data loss.
63. Roadmap tracker: ID/original reference/capability/module/priority/current implementation/Android/Web/dependencies/security/privacy/cost/issue/PR/SHA/tests/blockers/release. Not Started, Investigating, In Progress, Implemented, Testing, Verified, Blocked, Released. Evidence required; released only when actually published.
64. Each cycle: completed/remaining/new defects/root causes/files/issues/PRs/SHAs/CI/parity/security/privacy/performance/cost/evidence/APK readiness/blockers/owner decisions/next priorities. Separate verified results from assumptions and plans.

## Final execution instruction
Treat this as the consolidated master specification, superseding earlier separate QA and AI redesign prompts while preserving approved existing roadmap requirements. Review evidence and latest repo, reconcile roadmap and branches, reproduce eight defects, establish root causes, update tracker, fix financial/functional defects immediately, progress unified AI and Agent Hub, continue remaining tracks in dependency order, run regression and CI, prepare incremental verified releases and compatible signed APK over 214 when gates are met. Parallelize independent work safely; do not overwrite valid work or stop at planning. Record owner-controlled blockers and continue other tasks. Never claim completion without evidence.

## Scope note
This is a compact consolidation of the prior 64-section master prompt, not a verbatim transcript. Expanded agent groups and delivery tracks are proposed requirements, not verified existing functionality. The complete original blueprint remains unverified. No repository changes or release actions are implied by this document.
