# SARAH AI — Master Super App Roadmap v9.0

**Baseline date:** 2026-12-02  
**Status:** Architecture and execution baseline; not a statement that planned features are implemented.  
**Repository:** `jeetsisotia/family-hub`  
**Non-negotiables:** Keep Kotlin/Jetpack Compose Android, existing Web/PWA, Firebase project/configuration/rules and user records, app ID `com.familyhub.app`, signing compatibility and current branding/user preferences. Free-only providers, no unauthorized paid usage. Do not merge `main`, publish APK/PWA, deploy rules, or invoke production writes without owner approval.

## Product promise

One conversational SARAH assistant for practical needs across home, work, study, creative media and digital life. The assistant accepts text, supported audio, photos and documents; selects a declared capability; validates inputs and permissions; previews results; requests confirmation for sensitive actions; and reports actual outcomes. Unsupported operations report *unavailable* rather than simulating success.

## Modules and capabilities

| Domain | Committed roadmap scope | Delivery |
| --- | --- | --- |
| Universal AI & Mission Control | Chat/voice/vision, tool registry, source-aware research, private user-controlled memory, free-provider capability routing, task progress, approvals, cancellation, activity history, fact-checking and daily briefings | P0/P1 |
| Messenger & Calling | 1:1/group/family chat, voice notes, files, camera, gallery, contact cards, expiring location sharing, message states, reactions, search, optional translation, voice/video calls; reviewed E2EE and recovery design before claiming E2EE | P0/P1 |
| Phone Agent | Supported Android assistant role, app launch, call/dialer handoff, reminders, navigation, camera, notifications with separate permission, user-invoked screen context; no arbitrary stealth Accessibility automation | P1 |
| Smart Keyboard | Optional Android IME; English/Hindi/Hinglish transliteration, multilingual prediction, dictation, local dictionary, correction, rewrite, privacy mode; Web in-app composer only | P1 |
| Photo & Camera | Existing non-destructive photo editing, Auto Clear after capture and in editor, CameraX/Camera2 AI Auto/Pro, masks, crop/rotate, restoration, conversational transformations, verified free model gates, original-safe versioning | P1/P2 |
| Video & Audio | Timeline, cuts, transitions, auto correction with temporal consistency, captions, stabilization, audio recording/cleanup, export; consent-controlled video face swap only when real pipeline and safeguards exist | P1/P2 |
| Builder Studio | App, PWA, website, theme, skill, agent, workflow, database, API, UI, dashboard, game and test builders; safe preview, code export, reproducible builds, version history, sandbox, permission-aware connector contracts | P1/P2 |
| Office Studio | Real DOCX/PDF/PPTX/XLSX/CSV artifacts, reports, slides, formula generation and verification, charts, file conversion, templates and citations | P1 |
| Academy & Developer Studio | AI tutor, coding lessons, code editor, runnable sandbox exercises, quizzes, flashcards, exam prep, personalized learning calendar, reminders, project assessment | P1 |
| Data & Analytics | Validated tabular imports, cleaning, transformations, charts, pivot-style summaries, statistics, KPI dashboards, forecasts with assumptions | P1/P2 |
| Life & Calculator Hub | Deterministic offline EMI/loan, income tax, GST, salary, SIP, FD/RD, retirement, inflation, rent vs buy, fuel, age/date, grades, unit conversion; versioned jurisdiction/effective date rules for regulated calculations | P1 |
| Legal & Citizen | Official-source-first laws/rights explanations, current jurisdiction/effective dates, case/portal handoffs, government schemes, document guidance, no guaranteed legal outcome | P1/P2 |
| Work & Business | CRM, invoices, stock, payroll, budgets, statements, financial reports, insurance tracking, freelancer projects, job/career tools | P1/P2 |
| Family, Safety & Productivity | Existing roles/family data, approvals, notes/tasks/calendar, personal vault, SOS with consent, parental controls, child profiles, accessibility, household inventories, elder care | P0/P1 |
| Travel, Health & Connected Life | Existing fitness/Health Connect, HIIT, trips, privacy-safe GPS, navigation, shopping, agriculture/weather when licensed, smart home via authenticated brokers, selected-device integrations | P1/P2 |
| Platform & Privacy | Account/family isolation across Web/Android, device sessions, export/import/recovery, permission dashboard, proactive notification opt-in, background-job cancellation, local model management, accessibility/localization | P0 |

### User groups

Student, teacher, salaried professional, job seeker, freelancer, shopkeeper, entrepreneur, accountant, developer, lawyer/client, parent, caregiver, senior, farmer, driver, creator, researcher, NGO and general household users. Workspaces are optional personalized views, not separate insecure data silos.

## Dependency-ordered delivery

| Stage | Checkpoint | Exit criteria |
| --- | --- | --- |
| S0 — Existing-source audit and safety | P0 | Inventory on current main and open PRs; account/family boundary tests, free-tier provider gates, Android lint/APK, Firestore emulator, Web browser tests; identify conflicts without discarding work |
| S1 — Shared assistant/action contracts | P0 | Capability registry with explicit platform availability, typed inputs/outputs, source provenance, redaction, per-action approvals, cancellation and test fixtures |
| S2 — Secure communication baseline | P0/P1 | Stable chat/calls, media/contact/location permission flows, account-switch cleanup, browser/mobile compatibility; E2EE claims withheld until validated |
| S3 — Phone agent and language | P1 | Supported native Android intents/assistant role, sensitive action approval, opt-in dictation, multilingual app composer and privacy-safe Android IME |
| S4 — Office, Academy and calculators | P1 | Actual downloadable documents and spreadsheets; formula/unit tests; offline EMI/salary tools; tax/legal date/jurisdiction lookup; scheduled lessons |
| S5 — Photo, camera, video and audio | P1 | Non-destructive exports, authentic previews, hardware fallback and physical-device acceptance; video timeline and correction tested |
| S6 — Builder foundation and priority builders | P1 | Cross-platform project storage, Theme and Skill Builders, website/PWA generator; sandbox, version history and code export |
| S7 — Advanced studio and specialist services | P2 | Verified free generation/editing providers, native app build runner, agent/automation builder, advanced career/business/health/life hubs |
| S8 — Integrated release validation | Gate | Exact-commit Android build/lint, tests, browser responsive/account-switching, Firestore, security, real-device permissions and owner approval for publication |

Stages may be parallelized on isolated feature branches only after shared contracts and security invariants are established.

## Existing repository evidence / avoid duplicate builds

- `README.md` on `main` documents an existing Android/PWA system with Money, Health Connect, tasks, reminders, documents, trips, memories, family chat/calls and assistant.
- `docs/ZERO_COST_BLUEPRINT_GAP_AUDIT.md` on `feature/blueprint-offline-hiit-20261201` inventories nine original blueprint areas, distinguishes present foundations from gaps, and warns against paid-tier assumptions.
- Draft PR #48 covers overlapping Web parity/security work; confirm conflicts before integration.
- Draft PR #61 covers local non-destructive photo tools and foreground GPS; its hosted checks were previously reviewed, but physical-device acceptance remains.
- Draft PR #64 covers local HIIT/Tabata; its hosted checks were previously reviewed, but physical-device acceptance remains.
- Draft PR #66 concerns UI density and real screenshot acceptance. Do not overwrite with a dashboard redesign based solely on mockups.
- Current PR status and exact-head CI must be rechecked before merging or claiming readiness.

## Cross-cutting engineering contracts

1. **Account isolation:** Room, Android preferences/Keystore, browser caches, PWA state, Firestore, memory, contacts, keyboard preferences, credentials, media, AI session and project scopes clear or switch correctly at logout and account/family change.
2. **Free-only policy:** No hidden paid model calls, billing-enabled endpoints or unbounded free-tier claims. Per-capability provider registry, limits, quotas, and offline/unsupported fallbacks.
3. **Sensitive actions:** Sending, publishing, deleting, purchasing, location/contacts sharing, financial/government submissions, device control and third-party changes use least privilege, explicit consent and auditable approvals.
4. **Calculator and legal accuracy:** Deterministic decimal-safe arithmetic; recorded source, region, tax year/effective date, assumptions and update policy. Never have LLMs invent brackets or legal citations.
5. **Media integrity:** Keep originals, show previews, enforce consent/provenance for identity editing, validate format/size/device capacity.
6. **Web parity:** Standard PWA cannot install a system keyboard or directly control Android OS; web actions require browser APIs or a separately authenticated device companion.
7. **AI honesty:** Planned, experimental, unavailable, passed automated CI and verified real-device states are distinct.
8. **User control:** Export/backup/delete, transparent data transmission, model/permission settings, stop/cancel/retry controls, accessibility and locale support.

## First implementation tasks

- **TASK-001 (P0):** Produce exact-head repository inventory covering open draft PRs (#48, #61, #64, #66), conflicts, CI and duplicate features. Document remaining blockers and scope the first code PR; no production data access.
- **TASK-002 (P0):** Add/extend a test matrix for Android/Web account switching and per-tool permissions including memory, photo workspace, GPS, keyboard, browser and credential storage.
- **TASK-003 (P0):** Confirm runtime free-provider registry and hard-deny any paid fallback, including reporting in a user-visible capability status.
- **TASK-004 (P1):** Ship one small, verifiably functional cross-platform feature (e.g. offline EMI calculator if not already present), with matching unit tests and no storage migration.
- **TASK-005 (P1):** Define shared AI action contract and mock test harness before allowing phone agent or automation actions.

## Definition of done

A feature is complete only with actual functional user flow, documented access/permission model, failure behavior, automated regression coverage, Android and Web acceptance where relevant, and exact-head CI results. Hardware-specific behavior requires real supported-device evidence. Merge/release/deploy remains owner-approved only.
