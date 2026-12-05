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
