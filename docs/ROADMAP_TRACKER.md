# SARAH AI roadmap tracker (master specification §K, §M.63)

Reconciled 5 Dec 2026 against `main`, roadmap v9 (#89, #67), coordination issue #118 and open PRs.
The original SUPER_APP_FREE_BLUEPRINT.md is still missing and is **not** claimed recovered. Status values as in
`docs/DEFECT_TRACKER.md`. "Released" means a published APK or the live web app contains it.

| Track | Scope (spec) | Current state on main | Status | Next |
|---|---|---|---|---|
| R0 audit | Repo, PRs, CI, #118, inventory, trackers | 18 stale PRs closed with evidence (4 Dec); defect + roadmap trackers created; capability matrix pending | In Progress | Agent/connector capability matrix |
| R1 critical fixes | D01–D08 | D08 #136; D02/D03/D04 #138; D05/D06 #137; D01 #141; D07 #142 | Testing | Merge after CI, release over 214, device checks |
| R2 AI interface | AI landing, searchable Agent Hub, tasks/approvals | Android: AI home + searchable Agent Hub (12 groups, honest status) in #142; web not yet | In Progress | Web parity; task-centre states (§D.21); multimodal inputs on the landing |
| R3 assistant | Multimodal chat, free routing, citations | Gemini/Groq/OpenRouter free routing, local fallback exist (Android); web limited | Partial | Audit vs spec §D.16–17 |
| R4 orchestration | Cross-module agents, approvals, recovery | Orchestrator + task centre for trip/cab/job | Partial | Input-preserving multi-agent flows (trip fixed in #137) |
| R5 Office/research/Academy | Real DOCX/XLSX/PPTX/PDF, OCR, research | Meeting notes → DOCX (web, #132); flashcards, study | Partial | XLSX/PDF export, research agent |
| R6 memory | Controls, isolation, local index | AI memory screen, encrypted per-account | Partial | Permission-aware retrieval |
| R7 automations/connectors | Visual workflows, verified connectors | Automations (device-local), Google/Microsoft connectors | Partial | Unified Trigger→Action UI |
| R8 advanced | Communication, browser, travel, health, family, shopping, creative, developer | Chat/calls/GIFs, browser, trips, health, family, shopping (web parity #133/#134) | Partial | Per-area audit |
| R9 optimisation/release | Parity, performance, a11y, security, signed upgrade | Upgrade over 214 automated (API 34/28); contrast/keyboard suites; CodeQL | In Progress | Performance baseline (startup, Web Vitals) |
| Security & cost | §I | ₹0 cost gate, CodeQL, rules tests (audit fixed #139), #117 PostHog on hold (owner) | Ongoing | Keep gates green |
