# SARAH AI roadmap tracker — owner-approved baseline 2026-12-12

Product scope and 48 milestone definitions: [SARAH_AI_VERSION_ROADMAP.md](SARAH_AI_VERSION_ROADMAP.md). Sole active execution authority: [#172](https://github.com/jeetsisotia/family-hub/issues/172); #118 coordination; #68 release evidence. Android first, zero additional cost, existing security/release gates, approved design previews. Do not restart current implementation/QA. This tracker indexes existing requirements; do not create duplicate tasks or mark historical features complete without evidence.

## Consolidated execution index
The IDs below identify existing work packages, not new competing work items. Cross-reference unique historical requirements in the master specification and #172 as each milestone becomes active. Baseline statuses reflect documented evidence, not exhaustive latest-source verification.

| ID | Target | Reuse/improve scope | Priority | Status at baseline | Evidence / next acceptance |
|---|---|---|---|---|---|
| A01 | 2.1 | Baseline inventory | P0 | Checked in #172 | Integration ledger; preserve unique work |
| A02 | 2.1/continuous | Records, scope, sync, correctness, performance, recovery | P0 | In progress | Exact-head tests, listener/cache audit, SMS/notification correctness |
| A03 | All | Cost/security/release infrastructure | P0 | Infrastructure checked; gates ongoing | Cost manifest, rules, CI, signed upgrade, rollback; do not certify completed |
| A04 | 2.1/2.5/3.x | Shared design and premium transformation | P1 | Partial / planned | Actual previews, accessibility, all-route visual acceptance |
| A05 | 2.5 | Navigation, Home, Smart Inbox, Quick Add | P1 | Partial / planned | Canonical routes, Back, Chat/SOS, no dead ends |
| A06 | 2.4/4.x | One assistant, agents, memory, capture, verified actions | P1 | Partial | Capability matrix, scope/cost/approval/action evidence |
| A07 | 2.1/2.2 | Finance ledger, SMS, reconciliation | P0/P1 | In progress | Build 343 published; dedupe, notification navigation and OnePlus acceptance not certified |
| A08 | 2.3 | Health, fitness, connected sources | P1 | Partial (18 Dec 2026: vitals trends, gym records, neutral BMI, medicine supply/stock fixes, account-scoped safety data on main as of Build 366 (Build 358 was a candidate that was never published); medicine redesign specified) | [Medicine redesign](MEDICINE_MANAGEMENT_REDESIGN.md), [Health addendum](HEALTH_INTELLIGENCE_ROADMAP_ADDENDUM.md); QA H4/H8-H15 open until redesign phases pass; no physical-device acceptance yet |
| A09 | 2.6–2.7 | Communication, family, life, privacy | P1 | Partial | Calls, permissions, shared records, scheduling |
| A10 | 2.7–2.8/5.x | Travel, career, utilities, creative | P1/P2 | Partial | Supported flows, real integration evidence |
| A11 | Continuous/2.9/3.4 | Integration and QA | P0 gate | In progress | Existing QA matrix; emulator and physical evidence separate |
| A12 | 2.4/2.8/4.x | Companion, agents, automation, connectors | P1/P2 | Partial | Reuse existing task/approval engine; verify actual execution |
| A13 | 2.5/2.8/5.x/9.x | Office/builders/widgets | P2 | Partial/planned | Reuse existing tools and contracts |
| A14 | Feasible Android/7.x | Advanced media/device/external integration | Conditional | Planned/limited | Hardware/provider/cost/permission feasibility |
| LIVE-01 | 2.1/2.5.7/3.3/7.x | Shared activity lifecycle, native/in-app Island | P1 | Planned; reuse existing session/notification code | Android 16 and OnePlus physical, fallback, privacy, cleanup |
| UI-01..09 | 2.5 | Premium design workstreams within A04/A05/A11 | P1 | Planned/partial | See blueprint 2.5.0–2.5.9; not independent release tasks |

Future milestone scopes remain planned/conditional in the blueprint; no separate active backlog before prerequisites. 2.9 owner acceptance gates 3.x. No feature implementation or acceptance status changed by roadmap approval.

## Owner-approved acceptance refinement (2026-12-12)
The [master blueprint](SARAH_AI_VERSION_ROADMAP.md#owner-approved-premium-feature-and-functional-acceptance-specification--2026-12-12) now consolidates category-specific premium and functional acceptance criteria, guided onboarding/automatic What's New tours (2.5/2.8/2.9), cross-category journeys (A11) and roadmap-first gap review. Browser refinement remains in 2.4/2.5/2.8. These are acceptance details within existing A02/A04–A14 and 48 milestones, not new execution packages, immediate tasks or completion claims. Reconcile source/test evidence when each milestone is active; preserve current development and QA, conditional feasibility and all existing gates. Other observed noncritical gaps already planned are reported with their target milestone, not assigned immediately.

## Historical tracker (verbatim snapshot retained)
# SARAH AI roadmap tracker (master specification §K, §M.63)

Reconciled 5 Dec 2026 against `main`, roadmap v9 (#89, #67), coordination issue #118 and open PRs.
The original SUPER_APP_FREE_BLUEPRINT.md is still missing and is **not** claimed recovered. Status values as in
`docs/DEFECT_TRACKER.md`. "Released" means a published APK or the live web app contains it.

| Track | Scope (spec) | Current state on main | Status | Next |
|---|---|---|---|---|
| R0 audit | Repo, PRs, CI, #118, inventory, trackers | 18 stale PRs closed with evidence (4 Dec); defect + roadmap trackers created; capability matrix pending | In Progress | Agent/connector capability matrix |
| R1 critical fixes | D01–D08 | D01–D06, D08 released in 2.1.242; D07 released in 2.1.244. UAT 244: D03, D07 resolved; D01, D05, D06, D08 partial and D02 reopened → fixed in #152 (finance), #155 (agents) | In Progress | Merge #152–#155, Build APK on main, owner phone checks |
| UAT 244 UX | Requirements §7–§26 (navigation, Home SOS, You, Settings, App Hub, browser, chat, media, AI page) | #153 chat media + attachment grid; #154 active tab, header, SOS, You, Settings, browser; #155 trip order, jobs, AI without key | In Progress | App Hub categories/favourites/recents, web You/Settings, media swipe, common agent architecture audit |
| R2 AI interface | AI landing, searchable Agent Hub, tasks/approvals | AI home + searchable Agent Hub on Android and web (#142, 12 groups, honest status) | In Progress | Done: task-centre statuses (#145), photo/document input on AI home (#146). Next: capability matrix, streaming/citations audit |
| R3 assistant | Multimodal chat, free routing, citations | Android: free routing, streaming, attachments. Web: streaming (#158/#159), Gemini only. Search grounding off on both (cost policy). See docs/CAPABILITY_MATRIX.md | Partial | Web attachments; Groq/OpenRouter on web (opt-in) |
| R4 orchestration | Cross-module agents, approvals, recovery | Orchestrator + task centre for trip/cab/job | Partial | Input-preserving multi-agent flows (trip fixed in #137) |
| R5 Office/research/Academy | Real DOCX/XLSX/PPTX/PDF, OCR, research | Meeting notes → DOCX (web, #132); flashcards, study | Partial | XLSX/PDF export, research agent |
| R6 memory | Controls, isolation, local index | AI memory screen, encrypted per-account | Partial | Permission-aware retrieval |
| R7 automations/connectors | Visual workflows, verified connectors | Automations (device-local), Google/Microsoft connectors | Partial | Unified Trigger→Action UI |
| R8 advanced | Communication, browser, travel, health, family, shopping, creative, developer | Chat/calls/GIFs (picker animates, #148), browser, trips, health, family, shopping (web parity #133/#134) | Partial | Per-area audit |
| R9 optimisation/release | Parity, performance, a11y, security, signed upgrade | Upgrade over 214 automated (API 34/28); contrast/keyboard suites; CodeQL | In Progress | Performance baseline (startup, Web Vitals) |
| Security & cost | §I | ₹0 cost gate, CodeQL, rules tests (audit fixed #139), #117 PostHog on hold (owner) | Ongoing | Keep gates green |

| 2.5 premium UI/UX (19 Dec) | Owner-approved direction: 2.5.0–2.5.9, five-vs-four navigation evaluation, Settings restructure (12 sections), AI agent + embedded browser requirements | Direction recorded in SARAH_AI_VERSION_ROADMAP.md; nothing implemented | Planned | 2.5.0 audit and app previews before any navigation change; Build 367 not delayed |
| Requirement closure (19 Dec) | One canonical matrix v2.1 to v10, lifecycle states, existing-vs-new | `docs/REQUIREMENT_CLOSURE_MATRIX.md` (57 rows; 0 accepted or closed) | Planned/in progress | Audit each family's remaining requirements into it |


### App-wide hierarchy and duplicate-removal acceptance (19 Dec 2026)

Owner approval: extend **A04/A05/A11 / RQ-25-01/04** under 2.5.0–2.5.9, not a new milestone. Money first during v2.2 closure/2.5.3; every main category has direct functional subcategories and each feature has one canonical discovery parent. Finance/other child pages retain real summaries, transactions, records and contextual actions, not copies of parent menus. Preserve compatibility, scope, search, deep links, underlying functionality and release gates. Full screen and transaction UX audit, visual previews and route coverage/duplicate regression required; see [the master blueprint's owner-approved navigation simplification](SARAH_AI_VERSION_ROADMAP.md#owner-approved-app-wide-navigation-simplification--19-december-2026). Initial source overlap inventory completed; implementation and acceptance pending. No new independent backlog or competing CI.
