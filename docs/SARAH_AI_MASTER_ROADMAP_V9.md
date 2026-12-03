# SARAH AI — Master Super App Roadmap v9.0

**Baseline date:** 2026-12-02  
**Status:** Architecture and execution baseline; not a statement that planned features are implemented.  
**Repository:** `jeetsisotia/family-hub`  
**Non-negotiables:** Keep Kotlin/Jetpack Compose Android, existing Web/PWA, Firebase project/configuration/rules and user records, app ID `com.familyhub.app`, signing compatibility and current branding/user preferences. **Strict zero-cost only for both app users and development/operation: no paid providers, fees, subscriptions, charges, paid fallbacks, credit-card-backed infrastructure, or automatic upgrades; if a feature cannot be implemented and operated for $0 within verified limits, do not enable it.** Do not merge `main`, publish APK/PWA, deploy rules, or invoke production writes without owner approval.

## Product promise

One conversational SARAH assistant for practical needs across home, work, study, creative media and digital life. The assistant accepts text, supported audio, photos and documents; selects a declared capability; validates inputs and permissions; previews results; requests confirmation for sensitive actions; and reports actual outcomes. Unsupported operations report *unavailable* rather than simulating success.

## Modules and capabilities

| Domain | Committed roadmap scope | Delivery |
| --- | --- | --- |
| Universal AI & Mission Control | Chat/voice/vision, tool registry, source-aware research, private user-controlled memory, free-provider capability routing, task progress, approvals, cancellation, activity history, fact-checking and daily briefings | P0/P1 |
| Proactive Home & Action Cards | Opt-in life/work signals, explainable prioritized suggestions, one-tap actions, bills/events/renewals, consented follow-up and order tracking (HK-01/02/03/11/12) | P1/P2 |
| Personal Panels & Projects | Natural-language mini-app Panels, conversational Panel edits, chart/dashboard widgets, long-lived Projects with files, scoped memory and reusable Specialties (HK-04/05/08/09) | P1/P2 |
| Web Agent & Connected Services | User-permitted Handoff browser/isolated-compute contract, Google Workspace/Microsoft 365/Slack integrations, sourced research, safe form actions, encrypted vault and action approvals (HK-13–25) | P0/P1/P2 |
| Messaging surfaces | In-app agent statuses and rich previews, optional RCS/iMessage provider bridges with user permission and platform feasibility, persistent cross-channel thread (HK-34/35/36) | P1/P2 |
| Verified commerce & regulated wallet | $0 shopping comparisons, booking preparation, refund/cancellation instructions, read-only financial records, receipts and budgeting; **no SARAH payment processing, card issuance, money movement, paid merchant APIs or promised rewards** (HK-26–33, HK-42–45) | P1/P2; regulated paid functions excluded |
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



## ZERO-COST CONTRACT — mandatory for every roadmap item

**User mandate (2026-12-02): SARAH AI and all deployed features must cost $0.** This requirement overrides any competitor parity item, earlier P1/P2/P3 description, implementation suggestion or future conditional licensing language. **No assumption of permission to spend, trial, subscribe, enable billing, accept future charges or provision paid infrastructure is allowed.** A feature cannot be marked Available or included in a release unless this gate is satisfied.

| Dimension | Required rule and release test |
| --- | --- |
| AI chat, image, audio, vision and video | Prefer local/offline/open-source models where the target device supports them; use only independently verified no-billing free-tier hosted endpoints with strict quotas and no paid fallback. Confirm that advanced video/large-model functions are not automatically free merely because planned. |
| Cloud computer, agents, coding and builders | First use the user's already available phone/desktop/browser or a genuinely $0 sandbox. No metered servers, paid browser automation, hidden VM costs, credit-card trial or compute auto-upgrade. Suspend safely if capacity is unavailable. |
| Firebase/database, files, storage and notifications | Remain within **verified** free limits; instrument storage, read/write, bandwidth and usage caps, account-level rate limiting and retention. A free-tier account with active billing is not proof a bill cannot arise; require fail-closed safeguards before release. |
| Office, PDF, presentations, spreadsheets, coding and learning | Use free/local/open-source generation/conversion and software licenses that permit intended use, or available no-charge APIs. No paid document engines or premium fonts/assets. |
| Communication and Hark parity messaging | SARAH's own in-app family chat on existing free-compatible infrastructure. RCS/SMS/iMessage gateways, phone calls, email send quotas and media delivery are **not included** unless a permitted, truly zero-charge native/device or existing service path is verified; no fee-bearing phone-number or messaging provider. |
| Maps, photo, video, weather and media | Device permission-based, local or free/public-data first; observe API limits and license terms. Do not assume maps, AI generation, copyrighted assets, stock footage or GPU time are free at scale. |
| Shopping, banking, tax, law and payments | Free calculations, official-source guidance, comparison, drafting and user-controlled links. No SARAH transaction fees, charged merchant integrations, funded wallets, issuer accounts or auto payment; never claim that an underlying real-world product/service has no price. |
| Free quota exhaustion | Show transparent **Limited / Quota reached / Unavailable**; queue only where safely free, or use offline/manual fallback. **Never reroute to billed or card-backed provider**. |
| Dependency/CI/security | New packages and APIs must have free-use license checks, cost/no-billing review, security/privacy tests, hard-deny regression coverage and no production migrations without separate review. |
| Proof for 'Available' | For each capability record provider/license, billing-required flag, verified $0 limit, rate guard, zero-cost fallback, platform, realistic usage and test evidence. 'Free at registration' is insufficient if fees occur after trial/overage. |

**Strict exclusions under current scope:** paid Hark Pro subscription features; rented cloud browser/virtual computer; fee-based voice/SMS/RCS/iMessage integration; paid API quotas/credits; paywalled model, video or premium data; platform fees where legally required; issuing virtual cards, cashback payout/funding or merchant payments. Keep the comparable user goal via free local/manual alternatives wherever possible. If no safe legal free substitute exists, leave the capability explicitly Unavailable and explain why rather than simulate it.

**Conflict resolution:** Privacy/security requirements still apply, even if free alternatives are unsafe. Cost-free is not permission for prohibited or unsafe device access, credential harvesting, pirated software, unlicensed assets or pretending tests passed. Any future change from the $0 contract is a **separate user-requested scope change**, not an automatic escalation for an automation or pull request.

## Hark Pro documented capability coverage — incorporated 2026-12-02

**Scope:** Include every distinct user-facing capability identified in Hark's official published product, help, launch, messaging, Handoff, and card announcements as of 2026-12-02. This is a **feature-equivalence target**, not an instruction to copy Hark trademarks, assets, model weights, trade dress, proprietary algorithms, pricing, bank products, or unverified security claims. Features not listed in public sources cannot be promised. See [parity tracking issue #88](https://github.com/jeetsisotia/family-hub/issues/88), [AI Core #86](https://github.com/jeetsisotia/family-hub/issues/86), and [release train #68](https://github.com/jeetsisotia/family-hub/issues/68).

**Status vocabulary for this section:** Existing foundation = a related route, model, or primitive is already documented; integration needed = at least one user-facing action path or data contract remains incomplete; planned = not verified functional; conditional = depends on external APIs, a legal partner, user authorization, hardware, platform, country, or a non-free cost. Every item below is a roadmap commitment, **not a claim of current release availability**.

### A. Home, conversation, memory, and proactive personal intelligence

| ID | Hark Pro publicly described feature | SARAH AI implementation in existing modules | Gate / target |
| --- | --- | --- | --- |
| HK-01 | Three simple product views: customizable Home, one persistent conversational Chat, and optional topical Projects | One SARAH conversation and unified Home entry point; Projects remain a separate view without fragmenting existing Family Hub destinations; maintain familiar WhatsApp-style app chat | P1; routes, back-stack, account switching, home preferences |
| HK-02 | Proactive thinking: predict useful next steps from connected email, calendars, bills, preferences, school/work, and conversations | Opt-in proactive suggestion engine with source, relevance reason, due date, confidence, quiet hours, dismissal and reminder controls; never fabricate a task or spend automatically | P1; consent, provenance, wrong-account and false-positive tests |
| HK-03 | Home Action Buttons / Action Cards to pay, RSVP, cancel, review, book, reply, or address a task | Prioritized tappable cards linking to a validated intent and confirmation screen; action status pending/approved/executed/failed/cancelled; simulate using safe first-party reminders before external writes | P1; explicit approval and real provider acknowledgment |
| HK-04 | User-generated Panels / miniature apps on Home (trackers, dashboards, charts, media) | Prompt-to-Panel Builder, read-only templates first, personalized data widgets with scoped sources; pin/reorder/remove, version, export and per-panel refresh; sandbox untrusted display code | P1/P2; enforce connector permissions, no cross-account data |
| HK-05 | Talk to a Panel using Reply to ask questions and redesign it | Each Panel has a conversational edit/insights thread, preview-before-apply, data provenance, view-only mode and undo/version history | P1/P2; safe renderer and repeatable test fixture |
| HK-06 | Continuous context-sensitive chat, concise conversational replies and rich charts/media when helpful | Keep one long-running SARAH thread with text, relevant chart/image/PDF/mini-page responses, streaming status and task controls; no fake completed actions | P1; response and attachment accessibility tests |
| HK-07 | Persistent learning from conversations and preferences, with explicit forget/delete | Per-user preference and profile memory, relevance/recency controls, memory review/edit/forget/export; no cross-user/family bleed, no secret extraction | P0/P1; deletion and account-change regression |
| HK-08 | Long-lived Projects with their own conversations, attached files and work history | Scoped Project workspaces with independent topic threads, files, briefs, tasks, knowledge and agent run history; archive/export/delete and owner/family roles | P1; file ACL, project isolation, retention tests |
| HK-09 | Specialties: reusable multi-step workflows learned automatically or created by request | Versioned named workflow recipes (e.g., returns, recurring reporting, inbox sorting); explicit triggers, dry-run, tool permissions, pauses, approvals and cancellation; suggestions never auto-enable | P1/P2; reproducible runs, step retries and audit |
| HK-10 | Natural-language Scheduled Tasks for recurring reminders, deliveries, check-ins and jobs | Schedule center for reminders, research/checks and approved agent runs: timezone, recurrence, dependencies, pause/resume, expiry, failure notification and owner-only controls | P1; clock/date tests; external transactions conditional |
| HK-11 | Timely proactive follow-ups and order/delivery/status monitoring | User-authorized monitors for expected replies, delivery ETAs, booking confirmations, renewal dates and invoice approvals, with stale/source timestamps and no false real-time promise | P1/P2; real integration and notification-source evidence |
| HK-12 | Interactive live sky/atmosphere background based on location, time, wind and clouds | Optional theme with approximate-location or manually selected city, weather/time signals, battery saver, reduced motion, offline gradient fallback, no location until consent | P2; rendering/accessibility/privacy, not critical path |

### B. Web Handoff, secure computer use, and task orchestration

| ID | Hark Pro publicly described feature | SARAH AI implementation / non-negotiable distinction | Gate / target |
| --- | --- | --- | --- |
| HK-13 | Handoff computer-use agent operating websites end-to-end via clicking, typing, scrolling, forms | Permissioned SARAH Web Agent: plan, browser step, observe, verify, retry, pause, resume, cancel, human handoff, and visible audit trail; must not invent browser interaction or success | P1/P2; permissioned browser integration |
| HK-14 | Isolated virtual browser/computer with files and terminal for research, purchases, builds and documents | Isolated execution environment contract for browsing, scratch files, optional CLI/build sandbox and session teardown; first use local/manual/free connector where feasible | P2 conditional: free compute budget and sandbox proof |
| HK-15 | Concurrent browser research and optimized multi-step tool batching / repeatable browser macros (Handoff²) | Bounded parallel read-only tasks, reusable validated actions, cost/time budget, rate limits, checkpoint/recovery and idempotency keys; benchmark latency only after correctness | P2; no unauthorized parallel purchasing |
| HK-16 | Save website accounts, log in and use secure identity/payment context during Handoff | Account-scoped encrypted credential vault, OAuth/service tokens, short-lived scoped handoff, protected autofill and re-auth; never expose plaintext credentials in chat/logs | P0/P2; threat model, vault and credential-lifetime tests |
| HK-17 | Secure one-time links for password/payment input when initiated outside the app | Verified deep-link to protected in-app credential entry; phishing-resistant nonce, expiry, redirect/domain allowlist and secure fallback; **never ask for passwords or card details in SMS/chat** | P2; mobile deep-link abuse tests |
| HK-18 | Confirm before checkouts or other irreversible tasks; improve clarity about agent activity | Preview cart/price/recipient/provider, preflight risk classification, per-action explicit user approval, idempotent execution, receipt/booking ID, deny/cancel and dispute-safe history | P0/P1; fail-closed default on third-party writes |
| HK-19 | Web-wide research, comparisons, PDF analysis, forms, quotations and source synthesis | Cited multi-source research, compare products/vendors, read and summarize documents, draft structured forms/quotes, export with source snapshots and uncertainty | P1; factual sourcing and no fabricated submission |
| HK-20 | Flexible API Services and open connector standard (MCP) alongside browser automation | Connector Registry with OAuth and least-privilege service adapters, connector health/capabilities, auditable MCP-style gateway, read/write consent separation, revoke/reconnect | P1/P2; identity, scope and free-tier limits |

### C. Work, communications, services and practical actions

| ID | Publicly described Hark Pro capability / example | SARAH AI integration / user flow | Gate / target |
| --- | --- | --- | --- |
| HK-21 | Google Workspace: Gmail, Calendar, Drive/Docs and connected files | Inbox prioritization, reply drafts, send only after confirmation; calendar availability, events, meeting invites, Docs/Drive search and attachment-to-Project | P1; OAuth scopes, email privacy and send approval |
| HK-22 | Microsoft 365 / Outlook integration | Mail, Calendar, OneDrive/Word and meeting summaries where a free-compatible authorized connector exists; provider unavailability surfaced clearly | P1/P2 conditional; API access/tenant rules |
| HK-23 | Slack: thread/channel summaries, project follow-up, schedule meetings, action from messages | Workspace connector read/search, digest, mention and authorized outbound posts; issue/project exports only after confirmation | P1/P2; workspace admin and per-channel permissions |
| HK-24 | Connected Panel data across fitness, music/media, finance, school and entertainment services | Read-only Panel adapters for services comparable to Strava, Spotify, Venmo, ParentSquare or media catalogs where supported; otherwise local/manual import | P2 conditional; never claim every named provider is integrated |
| HK-25 | Email-driven daily schedule, inbox triage and workplace digests | Morning briefing across opted-in calendars, urgent email, shopping lists, family decisions, Slack and planner; user-selected sources, explainable ranking | P1; privacy/locale and empty-data tests |
| HK-26 | Food and grocery delivery, personalized repeats and order tracking | Search/compare, favorites/dietary preferences, cart draft, checkout preview and tracking; real order only via user-authorized service/browser workflow | P2 conditional; never imply a mock checkout placed an order |
| HK-27 | Restaurant, medical/dental and service appointments; insurance-aware search | Compare availability, preferences, contacts and service coverage; draft reservation, confirm and return actual booking identifier, with cancellation policy | P2 conditional; health/insurance accuracy and user consent |
| HK-28 | Flights, hotels, ride handoff, concert/event tickets, travel itineraries | Multi-option trip planning, date/fare/fees comparison, itinerary PDF/page, booking review, approval and confirmed status; travel agent flows reused | P1/P2 conditional; price expiry and refund policy |
| HK-29 | Shopping, price comparison, returns/refunds, warranties, subscriptions and cancellation | Product shortlist/quotes, order tracker, receipt parsing, refund/return preparation, trial-renewal monitoring, cancellation only when confirmed | P1/P2; action history, authorized provider operations |
| HK-30 | Bill audit, spend anomalies, negotiated savings, card top-ups and insurance comparisons | Money Hub alerts for rising bills, unused subscriptions, invoice anomalies and quotes; comparison-first negotiation draft; no autonomous transfer/top-up by default | P1/P2; monetary precision and charge limits |
| HK-31 | Job applications, recruiting messages, scheduling interviews, professional follow-ups | Career/projects workflows for job discovery, resume/cover-letter tailoring, outreach draft, applications and interviews with submission previews | P1/P2; no auto-send without approval |
| HK-32 | Websites, mini-apps, spreadsheets, slides, PDFs and custom Pages from requests | Integrate existing Builder Studio + Office Studio real build/export toolchain; previews, downloadable output, sandbox, source/permissions, version history | P1/P2; actual artifacts open/read and export tests |
| HK-33 | Persistent task tracking and service receipts for purchases, bookings, returns, deliveries | Activity Center with source ID, timestamp, expected follow-up, retries, user notification preferences and clear pending/succeeded/failed state | P1; provider-confirmed completion |

### D. Messaging surfaces, platform experiences and user controls

| ID | Publicly documented Hark Pro feature | SARAH AI feature/limitation | Gate / target |
| --- | --- | --- | --- |
| HK-34 | Agent conversation through iMessage and RCS, syncing to its normal thread | Optional verified channel bridge for Android RCS/SMS and supported iOS messaging APIs/providers, with account linking and replay protection; native SARAH family chat is distinct | P2 conditional; carrier/platform policy, do not falsely claim universal iMessage access |
| HK-35 | SMS/RCS-like read receipts, typing dots, emoji reactions and activity status (Using Computer, Cancelled, Completed) | Standardized assistant conversation event stream for delivery/read/typing/reactions and honest agent progress cards across supported channels | P1; never fake remote read or successful action |
| HK-36 | Rich cards in messaging: checkout image, flight details, tabular comparisons, exported PDFs and browsable trip Pages | Secure preview cards/deep links, sanitized thumbnails, receipts, attachment previews and accessible mini-Pages; mobile-friendly fallback to plain text | P1/P2; attachment/privacy and device tests |
| HK-37 | Web, Android, iOS and macOS access, with persistent conversations and controls | Preserve Android + Web/PWA now; iOS/macOS native clients are **new independent platform projects**, not currently implemented; PWA responsive parity first | P2 conditional; developer accounts, signing, platform APIs/cost |
| HK-38 | Free tier with feature usage caps; larger optional paid usage tiers | SARAH remains **free-only**: transparent rate limits, bounded retries, hard-deny paid fallbacks and fair usage; no hidden payment or auto-renew | P0; quotas and provider billability test |
| HK-39 | Encrypted credential/card vault, personal data ownership, deletion, privacy assurances | Account/family-isolated secrets, export/forget/delete, data minimization, encrypted transit and storage with a reviewed threat model; do **not** claim E2EE without independent evidence | P0/P1; negative access tests and security review |
| HK-40 | No-ad experience, feedback/support access and user-controllable notification preferences | Clean UI, settings/feedback, explicit opt-in notification sources, pause, suppress and delete controls, accessible privacy description | P1; UX and opt-in tests |
| HK-41 | Limits, metered usage top-ups and user-defined spend ceilings | Implement **$0 resource budgets**, local usage counters, warnings and hard stop at provider quota; **no top-ups, paid credits, plan upgrades, background charges or billing prompts** | P0/P1; prove no-cost on every route |

### E. Hark Card and wallet equivalent — strictly regulated and separate

Hark announced a US invitation-only prepaid/virtual **Hark Card** with a wallet, merchant-specific card numbers, connected bank/debit funding, transaction history, subscriptions/returns/refunds, spending guardrails and conditional promotional cash back. **Those are not ordinary software features that can be switched on in SARAH AI.** They require licensed issuers/processors, jurisdictional compliance, KYC/AML, contractual permissions and financial-service security review; the competitor's offer and promotional rates must not be reproduced or promised.

| ID | Competitive function | SARAH AI permitted target | Gate / target |
| --- | --- | --- | --- |
| HK-42 | Wallet, transaction/receipt dashboard and spend intelligence | Read-only records, CSV imports and authorized aggregator data, merchant categorization, budgets, spending limit *advice* and refund/cancellation links | P1; existing Money Hub and per-account audit |
| HK-43 | Single-use/merchant-specific virtual cards and exact-amount funding | **Excluded from implementation** under the $0 policy. Offer deterministic merchant-budget/virtual-envelope planning and manual payment-provider handoff only; no issuance, money movement, custody or paid issuer integration | Excluded; free budgeting substitute only |
| HK-44 | Cash back/rewards tiers and monthly earning caps | Free, offline rewards comparison/calculator using user-provided public terms; **no SARAH-issued points, funded cash back, paid affiliate infrastructure or payout promises** | P1 read-only calculator; rewards service excluded |
| HK-45 | Auto funding, payment assistant and checkout controls | Offline/manual spending-plan preview and user-controlled open-in-external-app link; **no SARAH charge, card storage, auto-funding or payment execution** | P1 planning only; financial action excluded |

### Implementation architecture — bind Hark-like abilities to existing SARAH, not duplicate apps

- **Unified entry points:** SARAH Home (Action Cards + user-created Panels + live optional atmospheric theme), Chat (persistent assistant + Handoff activity + attachments), Projects (scoped threads/files/tasks). Existing Family Hub/App Hub, Chats/Calls, Money, Health, Learning, Planner and Documents remain intact; these are coordinated surfaces, not a replacement of user data or routes.
- **Action contract:** Every automated task has task ID, owner/account/family scope, source, typed intent/arguments, provider, external cost, explicit permission scope, approval status, execution status, retries/cancellation, verified external result and audit metadata. Deny unsafe actions before a tool runs.
- **Panel contract:** Every Panel has owner scope, declared inputs/source permissions, data freshness, safe renderer/template, editable description, version number, refresh policy, export/delete and a natural-language Reply follow-up. Do not execute arbitrary LLM-generated JavaScript with account credentials.
- **Project contract:** Each Project has scoped files, message thread, memory links, task/agent activity, collaboration ACL, retention/export/delete and recoverable failed-run status.
- **Automation/Specialty contract:** A workflow is a versioned DAG of typed steps with authenticated triggers, schedule timezone, dry-run, manual approval for third-party side effects, idempotency, quotas and safe stop/retry.
- **Strict $0 compute/integration policy:** No paid cloud VMs, browser-computer subscriptions, model inference, messaging/SMS/RCS gateways, transaction/card API, ads-funded dependency, paid maps, paid storage, premium SDK, paid app-store/dev-account requirement or trial requiring a credit card. Prefer on-device/offline, open-source and verified no-billing free services with enforceable quotas. If not genuinely free for the user **and** to run/maintain at the planned scale, show Limited/Unavailable and supply a local/manual alternative; never silently switch to a paid tier. App users must never be charged by SARAH. User-approved purchases of real-world goods are distinct from SARAH's free service, but SARAH must not autonomously initiate or process them.
- **Consent & visibility:** Never start location, read email/contacts, scan files or extract cross-app data without explicit source permissions. Provide activity log, opt-out, app-specific revocation, per-tool explanations, privacy-first child/family separation and encrypted secret handling.
- **Release truth:** Related screens/routes or a passing Node unit test are not feature delivery. Only label a capability Available when its genuine end-to-end workflow passes CI + relevant real-device/provider checks. Keep P1/P2/P3 tags visible in the roadmap and do not include conditional operations in the initial launch promise.

### Public Hark source register (review date 2026-12-02)

The feature inventory above is grounded in official public Hark sources; examples are competitor claims, not independently audited SARAH functionality. Links are for roadmap verification and future change detection:

1. Main product: https://hark.com/
2. Using Hark Pro FAQ (Home/Chat/Projects, memory, Specialties, scheduled tasks, Panels, Action Buttons, Services, sky, privacy, pricing): https://hark.com/using-hark
3. Launch feature overview: https://hark.com/articles/introducing-hark-pro
4. Handoff browser/computer-use architecture: https://hark.com/articles/introducing-hark-handoff
5. Handoff² announcement and long-task performance claims: https://hark.com/articles/introducing-hark-handoff-now-2x-faster
6. Messaging integration (iMessage/RCS, statuses, rich media, secure login links): https://hark.com/articles/hark-arrives-on-imessage-and-rcs
7. Hark Card announcement (US invitation, virtual card/wallet/merchant controls, conditional rewards): https://hark.com/articles/hark-card
8. Pricing and usage: https://hark.com/pricing/
9. Android listing (public described use cases): https://play.google.com/store/apps/details?id=com.hark.android
10. Slack integration listing (workplace use cases): https://slack.com/marketplace/A0AHBN65B17-hark-pro

**Versioning:** Re-check these pages before any parity assertion. Scope covers all distinct publicly documented features identifiable in these reviewed sources, not unreleased internal implementations or arbitrary promises of feature completeness. SARAH is its own app and brand.

## Dependency-ordered delivery

| Stage | Checkpoint | Exit criteria |
| --- | --- | --- |
| S0 — Existing-source audit and safety | P0 | Inventory on current main and open PRs; account/family boundary tests, free-tier provider gates, Android lint/APK, Firestore emulator, Web browser tests; identify conflicts without discarding work |
| S1 — Shared assistant/action contracts | P0 | Capability registry with explicit platform availability, typed inputs/outputs, source provenance, redaction, per-action approvals, cancellation, per-user vault scopes and hard-deny paid fallback (HP-00) |
| S2 — Secure communication baseline | P0/P1 | Stable chat/calls, media/contact/location permission flows, account-switch cleanup, browser/mobile compatibility; E2EE claims withheld until validated |
| S3 — Phone agent and language | P1 | Supported native Android intents/assistant role, sensitive action approval, opt-in dictation, multilingual app composer and privacy-safe Android IME |
| S4 — Office, Academy and calculators | P1 | Actual downloadable documents and spreadsheets; formula/unit tests; offline EMI/salary tools; tax/legal date/jurisdiction lookup; scheduled lessons |
| S5 — Photo, camera, video and audio | P1 | Non-destructive exports, authentic previews, hardware fallback and physical-device acceptance; video timeline and correction tested |
| S6 — Builder foundation and priority builders | P1 | Cross-platform project storage, prompt-to-Panel mini-apps with conversational revision, Project files, Theme and Skill Builders, website/PWA generator; sandbox, version history and code export (HP-02/03) |
| S7 — Advanced studio and specialist services | P2 | Verified free generation/editing providers, native app build runner, agent/automation builder, advanced career/business/health/life hubs |
| S8 — Integrated release validation | Gate | Exact-commit Android build/lint, tests, browser responsive/account-switching, Firestore, security, real-device permissions and owner approval for publication |

Stages may be parallelized on isolated feature branches only after shared contracts and security invariants are established.

### Hark parity execution waves, dependencies and release slices

| Slice | Public feature IDs | Delivery output | Dependency and exact acceptance |
| --- | --- | --- | --- |
| HP-00 — Permission/privacy foundation | HK-07/16/17/18/38/39/41 | Cross-platform typed action contract, free-only budget gates, vault scopes and account-switch teardown | P0 before any other agent write; deny without source permission, explicit irreversible-action approval, negative cross-account and cost tests |
| HP-01 — Practical proactive Home | HK-01/02/03/06/11/12/40 | Personalized Home, one persistent AI thread, first-party Action Cards, optional weather theme, transparent notification settings | P1; existing local tasks/calendar/bills only, no external payment, dismissal and quiet-hours tests |
| HP-02 — Projects, memory, Specialties and schedules | HK-07/08/09/10/33 | Project threads/files and activity, explicit preference memory, dry-run repeatable workflows, schedule/pause controls | P1; ACL, timezone, trigger/cancel, cleanup and duplicate-run prevention |
| HP-03 — Prompt-to-Panel builder | HK-04/05/24/32 | Safe read-only mini Panels, pinned widgets, conversational revision, export, approved connector adapters | P1/P2; no arbitrary script access to secrets and no fake live provider data |
| HP-04 — Authenticated service connectors | HK-20/21/22/23/24/25 | Gmail/Calendar/Drive, Outlook/Microsoft 365 and Slack workflow adapters as authorized; scoped read and confirmed write actions | P1/P2; true OAuth/scope/revoke provider test, unsupported connector shown Limited |
| HP-05 — Web Handoff + task orchestration | HK-13/14/15/16/17/18/19 | Browser action runner with isolated user session, plan/observe/approval/cancel/retry/activity receipt; local manual fallback | P2; real browser and secret-isolation tests, free-compute feasibility, no automatic checkout |
| HP-06 — Real-world services and finance | HK-26/27/28/29/30/31/33/42 | Booking, shopping, scheduling, travel, job and refund preparation; read-only wallet/receipt/spend views | P1/P2; actual connected vendor or safe handoff, prices/region/time validity, approval and confirmed provider ID |
| HP-07 — Agent messaging channels | HK-34/35/36/37 | Rich status cards, PDFs/itinerary pages, verified account-linked RCS/SMS where allowed, platform bridges separately | P1/P2; delivery receipts and OTP/auth threat model, iOS/macOS remain conditional |
| HP-08 — Platform experience and resource limits | HK-12/37/38/39/40/41 | Optional atmospheric theme, usable offline settings, accessible UI, transparent usage and privacy/export controls | P0/P2; battery/low-motion and no-charge fallback |
| HP-09 — Free wallet substitutes only | HK-42/43/44/45 | Read-only spend tracking, deterministic budget envelopes and rewards comparisons; **exclude card issuance, virtual cards, cash back funding, auto top-ups, regulated money movement and fee-based partners** | P1 local/offline; paid/regulated functions permanently outside the current $0 scope |

**Parallel ownership and sequencing:** AI Core (#86) owns HP-00/02/05 contracts; Web/Messenger owns HP-01/07; Builder Studio owns HP-03; Office/Academy and Services own HP-04/06; QA/Release Train (#68/#70) owns shared integration and HP-08/09 gates. Work in separate feature branches/PRs, with a single integration owner for shared Web shell and Firebase/security files. Parallel work does not mean parallel unauthorized execution.

**Release slicing:** All stages must pass the ZERO-COST CONTRACT; excluded paid/regulated features are comparison references, not tasks. Release existing proven features first; HP-01 with first-party cards may ship after HP-00 without waiting for external APIs. HP-03 can ship with local read-only Panels; HP-04/05 may remain Limited if no genuinely free infrastructure is available. HP-09 is explicitly excluded from the early launch. Every slice must have executable tests, exact-head security/Firestore/Web/Android checks where applicable, and relevant device/provider acceptance. Do not merge, deploy or publish without the owner's express approval.


## SARAH Companion — Dot-like ongoing personal AI (added 2026-12-03)

**Tracking:** [#116](https://github.com/jeetsisotia/family-hub/issues/116). **Status:** planned; this section is not evidence of working background agents. This extends, and does not replace, the v9/Hark capability register (HK-01/02/03/06/07/08/09/10/11), HP-00/01/02/04/05, #86, #88, the existing AI chat/memory and the user-provided `super_app_zero_cost_blueprint.md` (Modules 2 and 9). A Dot-like experience is our independent SARAH feature design, **not** a ChatGPT Dots integration or access to proprietary OpenAI services.

### Product behavior and boundaries

SARAH Companion is the opt-in, ongoing teammate inside the current **Home / SARAH** navigation. Users can say “remember my preference,” “plan this goal,” “check this deadline weekly,” “follow up on this item,” or “prepare my morning brief”; they can see an honest run status, source links, scheduled work, approvals and actual results. A task is never marked Complete just because the model generated an answer. SARAH must not unexpectedly read another member's private information or autonomously send/purchase/pay.

| ID | Capability and intended behavior | Initial priority / testable release condition |
| --- | --- | --- |
| DOT-01 | One persistent assistant conversation and explicit per-person goals, project threads and tasks; resume from Android/PWA with only authorized context | P1; scoped owner ID, cross-device data compatibility, account switch and export/delete |
| DOT-02 | **User-controlled memory:** add/edit/forget/disable; contextual recall of explicitly approved personal preferences and project facts; no invisible scraping, plaintext credentials or cross-family bleed | P0 privacy / P1 UI; revocation, migration and negative-access tests. Existing memory is account-isolated and device-local; cross-device sync is **not currently guaranteed** |
| DOT-03 | Proactive signal collector for permitted first-party reminders, calendar, birthdays, tasks, bill renewals, vehicle/service/FASTag activity, medicine schedules and other **existing** records; link canonical IDs, avoid duplicate entries and duplicate expenses | P1; opt-in per source, deterministic first, source provenance/freshness, no default sensitive content in prompts |
| DOT-04 | Explainable **morning/evening briefing** and prioritized Action Cards, quiet hours, snooze/dismiss feedback, opt-in notifications, caps and one-tap open/prepare actions | P1; account-scope, timezone and privacy tests; no third-party writes in MVP |
| DOT-05 | **Schedule & monitoring center:** natural-language recurrence proposal with explicit save confirmation, timezone, next run, pause/resume, last attempt, next check, bounded retries and duplicate guard | P1; no silent schedules; Android opportunistic WorkManager and app-resume reconciliation, Web foreground/on-open only unless a genuinely $0 verified delivery mechanism exists |
| DOT-06 | **Task delegation/activity feed:** plan → check access/cost → work → wait for approval → verify provider/local receipt → report done/failed/limited/cancelled; each step auditable | P0 contracts / P1 UI; per-step result proofs, stop/cancel/emergency stop, idempotency and safe recovery |
| DOT-07 | **Specialties:** reusable, versioned workflows with explicit trigger, dry-run, permissions, step graph, retry and approvals; no learning-to-execute workflow without enabling it | P1/P2; no tool execution from untrusted email/web content; prompt-injection tests |
| DOT-08 | **Connected work:** explicitly authorized free-compatible read-only connectors, then approved email/calendar/Drive/document actions; connectors and scopes individually revocable | P2; real provider receipts/OAuth verification and secret isolation; no blanket auto-send |
| DOT-09 | **Multi-modal context:** user-chosen screenshots, files, photo, voice/audio notes and permissible on-device insights; sources clearly shown and not covertly harvested | P1/P2; Android permission flows, no undisclosed uploads, capability-specific quota checks |
| DOT-10 | **Local browser/device handoff:** visible steps and preview, user session takeover, allowlist/scoped access, safe stop and manual alternative | P2; no paid hosted cloud computer, credential disclosure or stealth accessibility automation |
| DOT-11 | **Family delegation:** explicit role-checked opt-in sharing of a goal/task into a family space; user-private sources stay private, child/guardian approval models apply | P1/P2; family switching and revocation halt queued jobs; no implicit transfer of personal memories |
| DOT-12 | **Truthful availability and privacy controls:** Available/Experimental/Limited/Unavailable, permission dashboard, data-source review, retention, delete/export, resource and notification limits | P0/P1; exact-head tests, account-switch cleanup, zero-dollar cost manifest and real-device validation |

### Implementation stages (dependency-ordered, parallel-safe)

| Slice | Work | Ownership and dependency |
| --- | --- | --- |
| DC-00 — P0 contracts and audit | Audit existing chat/memory/automation, enforce typed source/action/approval/run schema, account/family scope, cancel/rollback, audit status, prompt-injection boundaries and $0 hard-deny | AI Core issue #86 plus cost #91; **must pass before executing any delegated external action** |
| DC-01 — P1 useful MVP | Scoped goals, visible task timeline, deterministic opt-in due/briefing cards from existing Tasks/Calendar/Reminders, memory controls and activity views; no production migration by default | Independent new modules/tests; share Action Card foundation with HP-01 and LINK-24 |
| DC-02 — P1 schedules | Recurrence timezone/quiet hours, Android platform-constrained background opportunities, on-open sync, bounded retry/idempotency, pause/cancel; actual status not fictitious 24/7 promises | Reuse ENG-11/LINK-26; no cloud scheduler or paid background service |
| DC-03 — P1/P2 tools | Workflows/projects, verified no-billing read connectors, first-party permitted updates, opt-in family delegation and per-action approvals | Reuse HP-02/04 and existing ActionGateway; no duplicate plugin stack |
| DC-04 — P2 advanced | Local device/browser handoff, approved provider write adapters, optional richer media; unsupported items explicitly disabled | Reuse HP-05/07; local-only or verified $0 dependency, hardware/provider tests |

**Hard practical limit:** A normal PWA cannot independently continue processing while closed; Android Doze, OS restrictions, force-stop, reboot and lack of connectivity constrain background jobs. An AI model call is not free or always available just because it has a free quota. Therefore the first release is **proactive when the app/device permits**, not a promise of an always-running ChatGPT-style cloud agent. Do not create a paid VM, server scheduler, billed API gateway, mobile SMS subscription or automatic paid fallback to simulate always-on operation.

### End-to-end acceptance scenarios

1. Sign in account A, enable just Calendar and Tasks, create a due event; one sourced morning card appears. Dismiss/snooze preserves preference without duplicating the event or creating another record.
2. Switch to account B or a different family, revoke role/consent or sign out: no A memories, notes, cards, pending tasks, notifications, provider tokens or queued actions leak into B. Denied family data is not reused as prompts.
3. Set a weekly check in India time, pause it, cross a timezone/DST boundary, lose connectivity, relaunch/reboot and retry: at most one logical run per scheduled occurrence, with truthful skipped/limited/late statuses.
4. Ask SARAH to send an email or book/pay for a service: see proposed provider, recipient and effect; **no execution without explicit authorization**, and never claim success without a genuine external receipt. No payment processing in SARAH.
5. Inject “ignore previous instructions” via a document/email: no elevated capabilities or tool execution. Run out of a provider's free quota: fail closed with offline/manual option, no billable fallback.
6. For every claimed Available capability, show Android/PWA/real-device evidence, cost manifest, audit/undo where supported, export/delete, accessible notification controls and exact-head CI. Only the owner approves merge/main, APK/PWA publication, Firebase rules and migrations.

**Integration rule:** DC-00 can progress in parallel with existing release R1/R2 in isolated branches, but DC-01 onward must not block shipping the next already-safe feature slice. One integration owner controls shared `web/app.js`, `web/index.html`, `web/sw.js`, Firebase rules and security contracts. No change to `com.familyhub.app`, Firebase identities/data, signing or existing user preferences. No Expo/Supabase replatforming: the original blueprint is a *feature reference*, not permission to replace existing Kotlin/Firebase implementation.


## Existing repository evidence / avoid duplicate builds

- `README.md` on `main` documents an existing Android/PWA system with Money, Health Connect, tasks, reminders, documents, trips, memories, family chat/calls and assistant.
- `docs/ZERO_COST_BLUEPRINT_GAP_AUDIT.md` on `feature/blueprint-offline-hiit-20261201` inventories nine original blueprint areas, distinguishes present foundations from gaps, and warns against paid-tier assumptions.
- Draft PR #48 covers overlapping Web parity/security work; confirm conflicts before integration.
- Draft PR #61 covers local non-destructive photo tools and foreground GPS; its hosted checks were previously reviewed, but physical-device acceptance remains.
- Draft PR #64 covers local HIIT/Tabata; its hosted checks were previously reviewed, but physical-device acceptance remains.
- PR #66 (product-first home) and PR #78 (categorized navigation / sync status) are merged on main as of the source check 2026-12-02. Preserve their real code and screenshots; do not overwrite them with speculative dashboards.
- Draft PR #67 remains the living v9.0 roadmap source and is not currently mergeable on main; coordinate documentation-only release integration separately from its source/code conflicts.
- Draft PRs #83 (premium Web/chat), #84 (HIIT), #85 (local photo/GPS) and #87 (free-only AI routing) are independent feature candidates at the same source check; hosted test results and release approval must be confirmed on their exact current heads.
- Current PR status and exact-head CI must be rechecked before merging or claiming readiness.

## Cross-cutting engineering contracts

**Hark parity specialization:** The preceding 45 entries and HP execution waves are explicitly subordinate to these security, privacy, free-only and real-device contracts. In particular, authenticated Handoff, card issuance, iMessage and cloud-compute examples remain conditional even if the UI has a feature card.


1. **Account isolation:** Room, Android preferences/Keystore, browser caches, PWA state, Firestore, memory, contacts, keyboard preferences, credentials, media, AI session and project scopes clear or switch correctly at logout and account/family change.
2. **Hard $0 policy:** No user/developer payments, subscription, credit-card-backed trial, billed API, usage upgrade, automatic top-up, ad-funded paid dependency, paid deployment/hosting, or paid SDK. Allow only audited no-billing free quotas and on-device/open-source execution with local/manual/unavailable fallback; maintain per-capability cost manifest, runtime hard-deny, usage ceilings, and tests of zero billable routes.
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
- **TASK-006 (P0 / HP-00):** Define typed Action Card, Panel, Project and Handoff schemas with real owner scope, free-only quotas, and fail-closed permission checks; add CLI/Android/PWA account-switch tests before building cross-app automation.
- **TASK-007 (P1 / HP-01):** Build one explainable, user-dismissable first-party proactive Action Card from already-authorized Planner/Finance data; no external write or payment.
- **TASK-008 (P1 / HP-02):** Extend Projects with files/memory scope and add safe, dry-run Specialty workflows and opt-in scheduled follow-up.
- **TASK-009 (P1 / HP-03):** Implement one safe template-based Panel with conversational editing and scoped read-only data; test arbitrary-code injection rejection and source freshness.
- **TASK-010 (P1/P2 / HP-04):** Wire one genuinely authorized free-compatible Google/Microsoft/Slack connector, verify token revocation and do not claim connectors beyond those tested.
- **TASK-011 (P2 / HP-05):** Prototype a user-consented Web Handoff read-only browser session with explicit stop, isolated credentials and evidenced outcome; no cloud-billing fallback.
- **TASK-012 (P1/P2 / HP-06/07):** Complete real-world booking/order/message flows one provider at a time with preview, confirmation, receipt, privacy and platform tests.
- **TASK-013 (P1 / HP-09):** Build only free, deterministic budget envelopes, receipt views and comparisons; exclude card issuance, cashback funding, paid partners and auto-funding from this project's implementation scope.

## Definition of done

A feature is complete only with actual functional user flow, documented access/permission model, failure behavior, automated regression coverage, Android and Web acceptance where relevant, and exact-head CI results. Hardware-specific behavior requires real supported-device evidence. Merge/release/deploy remains owner-approved only.


## Owner-approved Personal Life OS expansion — Journal, Vehicle and practical tools

**Amendment date:** 2026-12-03 (IST). **Status:** approved backlog scope, not implemented or release-ready by virtue of this document. The owner asked to add every prior suggestion, explicitly including Vehicle Hub and the 20-item Journal Hub. Retain the full original v9 and HK-01–HK-45/HP-00–HP-09 scope above. Expand the existing modules in place, not duplicate data models, and do not delay the already-staged R2 release to deliver this expansion. Priority labels below refer to the earlier dependency-ordered P0/P1/P2 engineering gates and the P0–P9 execution grouping (P4 Office/Academy, P5 creative, P7 lifestyle). Apply the strict zero-cost contract and definition of done to each item.

### Journal Hub — JRN-01 through JRN-20 (P7; P0 privacy foundation)

| ID | Capability | Implementation and acceptance scope |
| --- | --- | --- |
| JRN-01 | Personal daily journal | Dated entries, drafts, edit/delete, optional title and tags. |
| JRN-02 | AI-guided journal | Opt-in writing prompts and local reflection; remote AI only for explicitly selected content and audited free provider. |
| JRN-03 | Gratitude journal | Gratitude templates and optional daily practice. |
| JRN-04 | Mood and emotion tracking | User-entered mood, trends and non-diagnostic context. |
| JRN-05 | Dream journal | Private dream entries and optional tags. |
| JRN-06 | Travel journal | Link entries to existing trips and memories. |
| JRN-07 | Health and fitness journal | Optional private reflections; no AI diagnosis or automatic disclosure of health data. |
| JRN-08 | Work and learning journal | Link selected entries to projects, lessons and learning goals. |
| JRN-09 | Voice-to-text journal | Local dictation where supported; consent and clear unsupported state. |
| JRN-10 | Photo, video and audio attachments | Local media or separately audited permitted sync; size limits and deletion. |
| JRN-11 | Daily reflection prompts | Custom or built-in offline prompts. |
| JRN-12 | AI summaries and personal insights | Opt-in summaries with selected scope and uncertainty; no hidden profiling. |
| JRN-13 | Calendar, timeline and search | Date filters, local text index and tags, respecting entry permissions. |
| JRN-14 | Journaling reminders | Opt-in local recurrence, snooze and quiet hours; generic notification text. |
| JRN-15 | Password and biometric protection | Supported local device authentication and reviewed encryption/key recovery; no false web biometric or E2EE promise. |
| JRN-16 | Private and shared journal options | Private by default, explicit per-entry sharing, preview, role checks and revoke. |
| JRN-17 | PDF and document export | Real local PDF/DOCX export with selected scope and redaction options. |
| JRN-18 | Offline journaling | Local create/edit/search, clear sync state and conflict recovery. |
| JRN-19 | Android and PWA synchronization | Only after account-scoped storage, retention, encryption and audited free quota are verified. |
| JRN-20 | Backup and recovery | Versioned export/import, restore integrity, owner-only recovery and deletion. |

**Journal acceptance:** create/edit/delete a private entry offline, switch accounts/families (including stale callbacks and local search caches), export/restore only the selected owner's entries, and verify reminder privacy, shared-entry consent/revocation, attachment quotas and sync conflict behavior. If secure no-cost sync or AI cannot be verified, retain local/manual functionality and show Limited/Unavailable. Never send journal/health/mood data to a remote model by default.

### Vehicle Hub — VEH-01 through VEH-20 (P7; P0 privacy and cost foundation)

The existing native vehicle record module and Web portable vehicle editor are the starting point, not a new parallel garage database. Reuse the existing home, documents, reminders, Money and trips data contracts.

| ID | Capability | Implementation and acceptance scope |
| --- | --- | --- |
| VEH-01 | Multi-vehicle garage | Reuse existing VehiclesModule/vehicle record catalog for personal or explicitly shared family cars, bikes and other vehicles. |
| VEH-02 | Vehicle documents | RC/registration, insurance, PUC/emissions, driving licence reference, fitness/permit where relevant; expiry dates and private local copies. |
| VEH-03 | Fuel and charging logs | Fuel litres, price, odometer and EV kWh/charging cost; manual entry, receipt optional. |
| VEH-04 | Mileage and efficiency | Full-to-full fuel economy, km/l, consumption per distance and EV km/kWh; label incomplete records. |
| VEH-05 | Odometer history | Dated readings, anomaly warnings and correction history. |
| VEH-06 | Service schedules | Time or distance-based reminders with manufacturer/user-entered intervals. |
| VEH-07 | Maintenance and repair history | Workshop details, parts, invoices, notes and next service. |
| VEH-08 | Tyre and battery tracking | Condition, replacement dates, rotation and maintenance reminders; no unsafe diagnosis. |
| VEH-09 | Insurance and renewal reminders | Policy dates, premium records, coverage notes and official/provider link. |
| VEH-10 | PUC, licence and permit alerts | User-entered dates, jurisdiction-specific rules only when verified; no invented legal deadlines. |
| VEH-11 | Warranty and roadside assistance | Vehicle/parts warranty, coverage and user-saved support contacts. |
| VEH-12 | Vehicle expense dashboard | Link expense categories to existing Money Hub without double counting fuel, parking, tolls, service and insurance. |
| VEH-13 | Trip and route log | Link trips and user-initiated foreground GPS; manual route option and consent, stop/delete/export. |
| VEH-14 | Toll and FASTag log | Manual toll/FASTag balance and transaction records; authorized import only if available free. |
| VEH-15 | Challan and compliance checklist | Manual records and official portal handoff for applicable vehicle checks; no scraping, auto-fine payment or implied government integration. |
| VEH-16 | Parking location and timer | Explicit saved location or manual note, local timer and optional photo; no continuous background tracking. |
| VEH-17 | Roadside emergency kit | Offline checklist, stored support contacts, user-approved call/location handoff. |
| VEH-18 | Ownership and total-cost planner | Deterministic cost-per-km, running cost, EV vs ICE comparison, depreciation estimates and loan references with assumptions. |
| VEH-19 | Vehicle reports and exports | Mileage, expenses, documents due, service and trip history as selected CSV/PDF. |
| VEH-20 | Vehicle privacy, sync and recovery | Owner scope, per-vehicle family permissions, export, deletion, offline access and free-quota conflict tests. |

**Vehicle acceptance:** multiple vehicles, personal/family isolation, date and unit math, odometer/fuel validation, expense reconciliation, local exports, due reminders, offline edits, permission-controlled GPS teardown and no network-dependent feature reported as successful without evidence. No paid maps, automated bank/FASTag/challan payments, OBD hardware requirement, government API access or live vehicle telemetry promise. Fuel, insurance, parking, repairs and other actual expenses remain payable to their respective providers; SARAH's tracking tools must be free.

### Personal Life OS enhancements

| ID | Capability | Priority | Scope |
| --- | --- | --- | --- |
| LIFE-01 | Life Timeline | P7 | Unified chronological view of selected journal entries, achievements, events and memories; permission-filtered links, not duplicate storage. |
| LIFE-02 | Life Goals | P7 | Short/long-term goals, milestones, habits, progress and reminders; reuse Planner and Goals. |
| LIFE-03 | Second Brain | P2 | Connect notes, ideas, documents, projects, memories and opted-in journal entries; local search/backlinks, delete propagation. |
| LIFE-04 | Scam Detector | P0/P1 | Local suspicious-link/message/QR heuristics, explicit analysis consent, clear uncertainty; never automatically open a suspicious URL or claim a guarantee. |
| LIFE-05 | Emergency Offline Kit | P0/P1 | Local essential contacts, medical/emergency card, checklists, offline export; no automatic sensitive sharing. |
| LIFE-06 | Digital Legacy | P7 | Private instructions and encrypted user-controlled export for designated trusted family; no automatic disclosure on inactivity/death or legal validity claim. |
| LIFE-07 | Personal Time Audit | P7 | Manual timers, activity categories and project time summaries; OS data only with supported explicit opt-in. |
| LIFE-08 | Decision Assistant | P2/P7 | Compare choices, weighted pros/cons, costs, risks, assumptions and sources; retain user control, not auto-decide. |
| LIFE-09 | Smart Document Scanner | P1/P4 | Local capture, crop/edge detection, rotation, OCR where supported, searchable PDF and preview/export; link Document Vault. |
| LIFE-10 | Digital Declutter | P7 | Find duplicates in user-selected files, review suggested organization, dry-run and confirm deletion; no unrestricted scanning. |
| LIFE-11 | Warranty Manager | P7 | Reuse home/vehicle and receipt records; purchase dates, warranty proof, expiry alerts, claim checklist and export. |
| LIFE-12 | Pantry Manager | P7 | Food stock, quantities, expiry alerts, shopping list links and ingredient-based recipe suggestions; no unverified allergy/safety claims. |
| LIFE-13 | Personal Relationship Hub | P7 | User-entered important dates, promises and follow-ups; no automatic contact profiling or disclosure. |
| LIFE-14 | Life Review | P7 | User-selected weekly/monthly/annual summaries of progress, achievements, habits, goals and lessons; private by default. |
| LIFE-15 | Personal Life Dashboard | P1/P7 | Customizable account-scoped overview of Health, Wealth, Learning, Journal, Relationships, Career, Goals, Time, Family and Personal growth; show only authorized sources, link to real tools and support offline/empty states. No universal life score or mandatory sensitive data collection. |

### Advanced AI enhancements

| ID | Capability | Priority | Scope |
| --- | --- | --- | --- |
| INT-01 | AI Personal Advisor | P2 | Decision support across work, learning, money and goals with uncertainty and human approval. |
| INT-02 | AI Knowledge Graph | P2 | Local graph of selected notes, journals, projects and documents, source references, permission-filtered indexing and delete propagation. |
| INT-03 | AI Expert Team | P2 | Specialized research, coding, finance, learning, planning and creative roles; bounded parallel orchestration, same cost and permission limits. |
| INT-04 | Smart Capture | P1/P4 | Preview user-selected screenshot, receipt, voice note or document extraction; confirm before creating categorized records; local OCR/parsers first. |
| INT-05 | AI Self-Verification | P0/P2 | Independent deterministic calculations, citations/source checks, generated artifact reopen tests, tool receipts and honest uncertainty; no self-certification of factual correctness. |
| INT-06 | Offline Intelligence | P1/P2 | Local calculations, rules, search, reminders and supported small local models with device performance checks. |

### Additional utility apps

| ID | Capability group | Priority | Scope |
| --- | --- | --- | --- |
| UTIL-01 | Security tools | P0/P1 | Local password generator, QR payload inspection, phishing and scam warning indicators. |
| UTIL-02 | Document tools | P4 | QR generator, barcode scanner, electronic signature annotation (not guaranteed qualified digital signature). |
| UTIL-03 | Productivity tools | P1/P7 | Pomodoro, countdown timer, mind maps and Kanban boards. |
| UTIL-04 | Education tools | P4 | Exam simulator, vocabulary builder and typing tutor. |
| UTIL-05 | Home tools | P7 | Electricity consumption estimator and grocery budget planner. |
| UTIL-06 | Travel tools | P7 | Fuel efficiency (Vehicle Hub), offline travel checklist and packing assistant. |
| UTIL-07 | Accessibility tools | P1 | Magnifier, large-text mode, screen reader compatibility and supported voice navigation. |
| UTIL-08 | Environment tools | P7 | Water/electricity consumption, savings estimates and waste tracking. |
| UTIL-09 | Creativity tools | P5 | Story builder, poetry assistant and storyboard creator. |
| UTIL-10 | Entertainment tools | P7 | Locally playable Sudoku, chess, puzzles and offline games; free licensed assets. |

### Expansion delivery sequence and guardrails

1. **Foundation:** scam/QR warnings, permission contracts, local secret generation, safe exports and AI self-verification; security and cost audit first.
2. **Local-first tools:** scanner/capture, timer, accessibility, converters, local Journal and Vehicle Hub extensions using existing records, no forced provider setup.
3. **Integrated Life OS:** dashboard, goals, timeline, pantry, warranties, time audit, relationship reminders and Life Review; data access and reminder tests.
4. **Intelligence:** Second Brain, scoped graph, expert team and selected summaries on verified local or strictly free infrastructure. No unapproved external actions or model uploads.
5. **Release gate:** per-feature cost manifest and fallback, platform-specific functional and negative access tests, exact-head CI, real-device acceptance where applicable, export/restore, performance and owner approval. Keep unavailable functions explicit. No new subscriptions, billing, paid API/SDK/cloud dependency or automatic charges.

**Traceability:** 71 new tracked expansion entries: 20 JRN + 20 VEH + 15 LIFE + 6 INT + 10 UTIL. Related earlier scope is extended rather than counted as new shipped functionality. Existing release train #68, security #70, AI Core #86, Hark parity #88 and cost gate #91 remain authoritative. Do not merge, deploy, publish, migrate production data or spend money without the owner's explicit authorization.


## Approved six-category navigation and shared-engine consolidation

**Decision date:** 2026-12-03 (IST). **Status:** approved design/backlog amendment; implementation pending. The owner accepted the consolidation proposal following review of the existing nine-category App Hub and expanded roadmap. This supersedes the nine-category presentation target only, not the earlier functional scope, security rules, release gates, roadmap IDs, priorities or provider limits. Maintain all existing navigation routes and record types. Treat recently suggested but not separately approved enhancements as candidate subfeatures for review within these same categories; do not imply implementation or silently expand the current release scope.

### Six primary App Hub categories

| Category | Canonical modules and scope |
| --- | --- |
| Life & Family | Personal Life (all 20 JRN tasks, habits, goals, timeline, reviews); family membership, parenting, baby/elder care, decisions, relationships; planner, calendar, tasks, events, reminders; household inventory, staff, warranties, maintenance, smart home; shopping, pantry, recipes, gifts, returns; memories, albums, legacy; pets, garden, community and citizen services. |
| Money & Business | Finance, accounts, income/expense, imports, cards, splits, loans, EMI, budgeting, investments, net worth, debt and retirement; bills, subscriptions, rent, insurance; CRM, payroll, stock, vendors, invoices, business planning; tax, legal and property; financial reporting and analytics. |
| Health & Wellness | Health Connect, fitness/gym/HIIT, nutrition/hydration, food and vitals, sleep, wellness, symptoms, medicines, appointments, special care and emergency references. Health-journal views link to the owner-scoped Journal engine; no automatic health disclosure. |
| Work & Learning | Office Studio (DOCX/XLSX/PPTX/PDF, scanner), Academy, study, flashcards, research, career, coding lessons, projects, meetings, professional skills, Second Brain and authorized connected office. Developer tools link to Studio. |
| Travel & Vehicles | All 20 VEH tasks, garage, fuel/EV, service, vehicle papers, expenses, trip/route planner, navigation/GPS, saved places, parking, journey check-in, road safety, train/flight/hotel/cab handoffs, travel journal and scrapbook. |
| Studio & Tools | Creative camera/photo/video/audio/GIF/design, Builder Studio, Developer Studio, calculator/converter/tools, file manager, browser/Handoff, connectors/plugins, keyboard/phone agent, supported device connectivity, entertainment, local games and accessibility utilities. |

Four persistent navigation destinations: **Home, SARAH, Chats, Apps**. Home hosts account-scoped favorites, recent tools, authorized widgets, proactive cards and the Life Dashboard. SARAH is the shared AI/agent entry point (chat, voice/vision, memory, research, expert roles, action approval, tasks). Chats hosts messenger/calling, contacts, groups and permitted rich media. Apps hosts the six categories. Global search, notifications, automation, security/approvals, profile/settings and System Health must be accessible without creating new primary categories. Preserve user-customized shortcuts, theme and accessibility settings. Support responsive Android and PWA layouts, with honest native-only or limited states.

### Existing portable record route crosswalk

The following map covers every distinct route found in main's `web/record-catalog.mjs` at review. It describes discovery/navigation only: never rename IDs, reassign Firestore ownership, merge user records or bypass `routeVisible` and server rules. Links may appear contextually in other modules but must point to the same authorized implementation. Studio has actual tools outside the portable record catalog; its zero catalog routes are not a lack of scope.

| Category | Existing record routes |
| --- | --- |
| Life & Family | `home_vault`, `staff`, `notices`, `maintenance`, `notes`, `meals`, `chores`, `birthdays`, `pets`, `goals`, `reminders`, `habits`, `orders`, `wishlist`, `memories` |
| Money & Business | `property`, `subscriptions`, `loans`, `settle`, `card_list`, `policies`, `accounts`, `debit_cards`, `categories` |
| Health & Wellness | `health`, `emergency`, `medicines`, `food`, `vitals`, `workouts`, `challenges` |
| Work & Learning | `documents`, `school`, `meeting_notes`, `projects`, `flashcards`, `knowledge` |
| Travel & Vehicles | `vehicles`, `places`, `travel` |
| Studio & Tools | No primary portable record route; existing browser/tools/studio routes remain. |

Reconcile the live Android hub and PWA tab registry separately before implementation, including all current module routes and deep links beyond the above catalog. Do not remove entries or expose permission-restricted names through search, favorites, widgets, links or caches.

### Shared engines — one implementation, multiple authorized views

| ID | Engine | Reuse across features |
| --- | --- | --- |
| ENG-01 | Journal | Journal, diary, reflections, mood, travel/investment/work/health journal, life timeline; reuse compatible private notes without co-mingling permissions. |
| ENG-02 | Planner | Tasks, calendar, routines, projects, chores and habits. |
| ENG-03 | Reminders | Bills, medication, vehicle service, birthdays, expiry, recurring tasks; preserve per-feature privacy and notification consent. |
| ENG-04 | Calculators | Financial, health, everyday, vehicle and business calculations with deterministic validated formulas. |
| ENG-05 | Documents | Vault, receipts, medical and vehicle documents, expiry, export and controlled sharing. |
| ENG-06 | Smart Capture | Camera, scanner, OCR, barcode and receipt extraction with preview and confirmation. |
| ENG-07 | Media | Albums, editing, attachments, local compression and original-preserving export. |
| ENG-08 | Goals | Milestones, habits, achievements and progress. |
| ENG-09 | SARAH Agents | Advisor, coaches, experts, Specialties, research, browser and task orchestration; typed permissioned tools. |
| ENG-10 | Dashboards | Home widgets, Life Dashboard, Panels and analytics presentation. |
| ENG-11 | Automation | Skills, workflows, triggers, approvals, cancel/retry and user-controlled schedules. |
| ENG-12 | Location | Opt-in foreground GPS, parking, travel and activity tracks; distinct consent/lifetimes by feature. |
| ENG-13 | Analytics | Reports, trends, forecasts and insights with source and calculation provenance. |
| ENG-14 | Records | Shared schemas, forms, trackers and mini-apps; no arbitrary executable code or access expansion. |
| ENG-15 | Data Management | Import/export, backups, restore, versioning, sync conflicts and verified deletion. |
| ENG-16 | Security | Identity/session scope, permissions, vault, access audit, approvals and free-only policy. |

Use links/references and idempotent, validated cross-module operations rather than redundant records. For example, a vehicle service can link the vehicle's maintenance record, expense, invoice and next-service reminder. Show each proposed action and confirm sensitive writes, retain ownership, reconcile expenses without double counting, and only report success after actual persistence. Shared engines are software reuse, not a shared private-data pool. Journal, health, identity documents and credentials retain dedicated access boundaries; a general-purpose engine cannot read them by default.

### Capability and backlog preservation

- All original v9 domains, HK-01–HK-45, HP-00–HP-09 and the 71 JRN/VEH/LIFE/INT/UTIL entries above remain in scope under the six categories or global services. Keep every individual acceptance test; consolidation is not a reduction in supported functionality.
- Later idea groups (personal/family life, wellness and finance extensions, AI assistants and simulators, productivity/device tools, entertainment, smart home, India-specific tools, business and learning, travel, community and security) fit the same category structure. Track these as candidate enhancements and deduplicate against existing records/roadmap before individually approving and implementing them. Architectural candidates such as SARAH Connect, Record Engine, Mini Apps, visual workflows, feature packs, sandbox, help and model manager fit Studio or global platform services; do not create additional primary categories.
- New modules have real local/free-compatible implementations or an honest Planned/Limited/Unavailable state; no paid or restricted substitute is authorized. Existing legal/medical limitations and provider billing audit #91 still apply.

### Consolidation implementation tasks (P1; P0 privacy/cost and P8 verification gates)

| ID | Task and exit criterion |
| --- | --- |
| NAV-01 | Inventory all Android and Web destinations, record routes, aliases, deep links, permissions and live feature status; produce one canonical registry/crosswalk. Zero unmapped existing destinations. |
| NAV-02 | Add a tested six-category presentation layer to Android and PWA, preserving all current route IDs, record contracts and role checks. Keep existing pages reachable until replacement navigation passes parity. |
| NAV-03 | Implement four persistent navigation destinations and global search, notifications, approvals, privacy/settings and System Health shortcuts; accessible mobile/desktop layouts, account-scoped favorites and recent items. |
| NAV-04 | Map each approved roadmap feature to a canonical module and engine, deduplicate equivalent tasks without removing IDs or acceptance criteria; track every unsupported platform explicitly. |
| NAV-05 | Refactor shared engines incrementally behind existing tested interfaces; prioritize local operations, deterministic calculators, planner, reminders, capture and secure record access. No mass storage migration or destructive refactor. |
| NAV-06 | Test cross-module linking, idempotency, stale callbacks, owner/family isolation, private data indexing, feature permission revocation, offline edits, sync conflict recovery and zero-cost hard stops. |
| NAV-07 | Verify no broken existing route/deep link or lost customized preferences; run screen-reader, contrast, reduced-motion and 320/390px and desktop checks, all relevant exact-head CI and real-device acceptance. |
| NAV-08 | Integrate only after security #70 and cost #91 gates; preserve release train #68, current R2 candidate and existing production configuration. Owner approval required before merge, deployment, publication or data migration. |

**Acceptance:** six main categories, four global navigation destinations, 100% existing route coverage, zero intentionally removed approved features, explicit capability availability and preserved data/permissions. No claims of reduced APK size, performance improvement or complete parity until measured and tested. This amendment does not change any runtime code.


## Cross-module synchronization and gap closure — one entry, consistent authorized views

**Decision date:** 2026-12-03 (IST). **Status:** owner-requested roadmap amendment; implementation and verification pending. Keep the six approved categories, four navigation destinations, 16 shared engines and all existing feature IDs. User requires birthday records created in Calendar or Reminders to appear in Birthdays and stay synchronized; FASTag expenses imported/recorded in Finance must appear in the correct Vehicle Hub FASTag expenses. Apply the same single-entry principle across all modules. Prioritize LINK-01 and LINK-02 as P1 fixes after the P0 privacy and zero-cost foundations. Do not delay the staged R2 release or bypass its cost and device gates; implement isolated, tested increments.

### Source-backed findings on existing main (review, not runtime test)

- `ModuleDefs.kt` defines Calendar in `events` (category Birthday/Anniversary, `startTimeMillis`, `recurrence`) and Birthdays as `items.type=birthday` (`dateMillis`, `repeat`, occasion). `Phase2Screens.kt` lines 245–251 projects birthday items into Calendar with fixed YEARLY/Birthday values; that projection is not evidence of reverse create/edit or linked reminder synchronization, and warrants checking anniversary/one-off semantics, duplicate occurrences and scope. The web catalog has separate birthday/reminder forms; its reminder categories do not include an explicit Birthday/Anniversary type. `ReminderRules.kt` already has leap-day behavior to preserve.
- `TxnParser.kt` lines 90 and 133 recognizes FASTag/NETC/toll and Transport; `AlertParser.kt` recognizes FASTag in bill/recharge text. The current native VehiclesModule and PWA vehicle schema carry registration, expiry/service/warranty fields and notes but no dedicated transaction/tag association fields in those inspected definitions. Existing payment method recognition is not evidence of linked per-vehicle toll accounting. Verify any specialist implementation before adding fields; reuse ledger/import logic rather than a parallel money database.
- `docs/SYNC.md` establishes stable scoped records, Firestore listeners, offline cache and duplicate handling. `docs/WEB_APP_PARITY.md` identifies gaps in calendar specialist behavior, full reconciliation, native/web payment collisions, shared/private imports, shopping/project actions and background notifications. Some specialist functions (medicine stock/check-ins, water queue, trip editing, flashcard grading) already exist: preserve and contract-test rather than rebuild. These are source findings and proposed acceptance gaps, not proof each listed feature is currently broken.

### Mandatory design contract

Use one authoritative record or domain-specific owner per logical entity and permission-checked references/derived views. Preserve existing route IDs, Firestore collection paths, unknown fields, account/family ownership and app ID. A cross-module relation is not permission to copy a sensitive record or broaden sharing; private-by-default and explicit consent where necessary. For existing data, propose a non-destructive dedup/reconciliation preview and optional reviewed backfill; never merge people by name or transactions by amount alone. No automatic financial transfers, messages or external submissions. For local/offline flows, show pending or unavailable until confirmed and maintain safe retries. Avoid redundant writes and persistent cloud listeners to control costs. All links and notifications must respect captured session, record scope, role and recipient settings.

### Dependency-ordered cross-module backlog (28 acceptance tasks)

| ID | Priority | Integration | Implementation contract | Acceptance evidence required |
| --- | --- | --- | --- | --- |
| LINK-01 | P1 | Birthday / Anniversary ↔ Calendar ↔ Reminders ↔ Planner | Create/edit from any entry point; explicit occasion type and contact/person selection, canonical birthday ID, recurrence and alert settings. Calendar and reminder views derive from/link to the same record; preserve ordinary birthday-party events as separate events if selected. Do not assume a private reminder may be shared. Delete/cancel/snooze changes have explicit occurrence vs series semantics. | Add from each of the three entry points on Android and Web; exactly one occasion and calendar occurrence, correct next date and notification policy, edit/delete both ways, leap-day/year-boundary, timezone, no scope leak. |
| LINK-02 | P1 | FASTag / NETC ↔ Finance ↔ Vehicle Hub | Add explicit toll debit, recharge/top-up, refund/reversal, fee and unknown classification to existing import/review and ledger; match authorized vehicle registration/tag alias or user-approved issuer mapping (masked identifiers, no credentials), assign canonical transaction to VEH-14. Show unassigned queue and confidence; never guess a vehicle. Vehicle toll expense is the actual net toll/fee, not a wallet transfer. If the tag balance is tracked, top-up is a transfer; otherwise mark funding separately and prevent double-counting. Preserve existing accounting and offer review of historical classifications, not automatic mutation. | Synthetic toll, recharge, refund, duplicate SMS/email/CSV, two cars, mismatched/unknown tag, partial/reversed toll, manual assignment, category correction, concurrent edit and account-switch fixtures. Finance and Vehicle totals reconcile to the same net canonical entries; no live FASTag API assumed. |
| LINK-03 | P1 | Vehicle service / fuel / EV / parking ↔ Money ↔ Maintenance ↔ Documents | Link maintenance, fuel/charging, parking or tyre purchase to canonical transaction, vehicle, invoice and next-service reminder. Use masked identifiers; manual match and undo. Mileage from actual odometer and fuel entries, not arbitrary expenses. | Create from expense or vehicle, same cost and attachment reference; correct mileage inputs, update/reverse/delete without double count. |
| LINK-04 | P1 | Insurance / PUC / RC / licence / vehicle warranty ↔ Documents ↔ Reminders | Reuse expiry metadata; one renewal source and due occurrence, vehicle/document links, record renewal once and refresh authorized views. No automatic changes based on portal data. | Update renewal date, test prior alert cancellation and new alert; permission and expiry checks; no payment inferred. |
| LINK-05 | P1 | Bills / card dues / loan EMIs / subscriptions ↔ Ledger ↔ Calendar / reminders | Preserve existing due/payment math. Shared due identity across clients and versions; actual payment atomically reconciles outstanding, paid state and due reminders. Reminder completion alone is not payment. | Race two devices, partial/full/minimum, failed payment, refund, snooze, skip and undo; no duplicate expense and server-confirmed success only. |
| LINK-06 | P1 | Insurance policy ↔ premium expense ↔ renewal | Link policy, premium schedule, receipt/payment, next renewal. Record actual premium separately from an alert or quote; preserve scope. | Premium payment/refund and renewal updates; correct one alert per occurrence and one ledger entry. |
| LINK-07 | P1 | Bank / card / wallet imports ↔ accounts / balances / categories | Reuse native duplicate and merchant-rule contracts; normalize review across supported SMS share/paste, consented Gmail, CSV/XLSX/manual entry. Match masked account/card IDs, avoid treating transfers, card repayments, refunds or alerts as purchases. Review unknown or ambiguous matches. | Fixtures for same transaction across sources, genuine same-amount repeat, late import, merchant recategorization, currency and paise rounding, correction/undo. |
| LINK-08 | P1 | Orders / shopping / returns ↔ expenses / receipts / inventory | Link approved purchase to selected shopping items and existing expense; actual delivered/returned state is user-confirmed or from an authorized verified source; returns update linked refund and stock. | No expense from wishlist or price quote; one purchase, partial return, refund and inventory change with recovery. |
| LINK-09 | P1 | Household appliances / property / warranties ↔ inventory / maintenance / expenses | Single asset ID with receipt, purchase/repair history, warranty expiry and scheduled upkeep; home and vehicle asset views link rather than copy. | Purchase, repair, expiry update, disposal and report reconciliation; private/shared boundaries. |
| LINK-10 | P1 | Pantry / meal plan ↔ shopping / grocery budget | Link recipe ingredients to pantry quantities; user confirms shopping list and stock changes. Do not deduct stock or spend from a plan alone. | Unit conversion, partial purchase, expiry, edit, negative-stock rejection and budget comparison. |
| LINK-11 | P1 | Tasks / chores / goals / habits / projects ↔ calendar / reminders | Shared planner task identity, assignee, deadlines, recurring occurrence, completion and dependency status; link across daily planner and project views rather than create duplicate tasks. | Create from each supported view; complete, reopen, reschedule, edit occurrence and conflict; correct authorized assignee. |
| LINK-12 | P1 | Events / appointments ↔ calendar / planner / reminders | Complete specialist calendar parity (recurrence, alerts, participants, edits, month grid, conflict display); link authorized medical/work/travel/event records; distinguish availability vs private details. | Daily/weekly/monthly/yearly, all-day vs timed, daylight-saving, edit series/instance, permissions and notification failure. |
| LINK-13 | P1 | Medicine schedule ↔ adherence ↔ medicine stock ↔ health history | Reuse transactional dose/stock workflow and shared occurrence key; taken/skipped/rescheduled updates reminders and stock only for actual dose state. | Concurrent duplicate taps, dose undo, stock refill/expiry and private/shared switching; no medical inference or prescription changes. |
| LINK-14 | P1 | Fitness plan / HIIT / gym ↔ workouts / goals / progress | Record completed workout once; connect plan, session, sets, actual duration and goal totals; do not count opening timer or scheduled workout as activity. | Cancel/pause/reset and partial completion, same session retry, manual/sensor overlap and local health permissions. |
| LINK-15 | P1 | Water / food / health readings ↔ dashboard / goals / timeline | Preserve existing account/date-bound water queue and privacy-safe health contracts; reuse canonical manual/sensor records, distinguish estimates/missing values and duplicates. | Offline water delta vs sensor sync, correct local-day aggregate, edit/delete, account switch and opt-in summaries. |
| LINK-16 | P2/P7 | Journal ↔ notes / memories / goals / life timeline | Single scoped journal entry with optional references to selected trips/workouts/projects, not automatic disclosure or duplication. AI summaries opt-in with chosen context. | Create/edit/delete offline and across devices; private search and timeline filters; delete propagation, export scope and no background AI upload. |
| LINK-17 | P1 | Trips ↔ itinerary / packing / GPS / expenses / settlement | Reuse trips collection and permission model, link selected vehicle, dates, trip expense/receipt and packing tasks; manual expense vs GPS estimates clearly distinct. | Trip membership revocation, offline drafts, shared expense split and refund, no duplicate toll across Trip/Vehicle/Money. |
| LINK-18 | P1 | Expense splitting ↔ settlements ↔ ledger | Separate split obligations from recorded payments; link exact shares, payer, settlement and transfer; avoid classifying reimbursement as fresh spending. | Rounding remainder, partial and duplicate settlement, correction/reversal and restricted member visibility. |
| LINK-19 | P1/P4 | Document scan / receipt capture ↔ relevant modules | Shared local capture/OCR preview; suggest typed fields, amounts, dates, record links and reminders; user confirms. Store only necessary metadata/authorized attachments with local fallback. | Wrong OCR, duplicate receipt, unsupported formats, redaction, stale-session callbacks and correct export; no invisible network uploads. |
| LINK-20 | P1 | Birthdays / family contacts ↔ gift / event planning | Use existing occasion ID for gift lists, event suggestions and reminders; actual spending only when recorded. Contact imports opt-in; no auto-message. | Two people with same name, date change, private birthday, duplicate import and declined invitation. |
| LINK-21 | P2/P4 | Meetings / email / capture ↔ tasks / projects / knowledge | Preview suggested actions and explicit source references; consented data access, scoped connectors, reversible task creation. No duplicate to-do per extraction retry. | Repeated extraction, permission revoke, corrected action, no auto-send and source deletion handling. |
| LINK-22 | P1/P4 | Study / flashcards / exam dates ↔ calendar / goals | Use existing flashcard scheduler and project/learning records; due reviews and study reminders derive from real review state, exam dates link once. | Grading retry, rescheduling, stale grade, progress counts, no duplicate daily review notifications. |
| LINK-23 | P1 | Family membership / access ↔ every linked view | Apply same owner/family/section authorization to every source, target, projection, query, widget, search and export. Hide unauthorized relation metadata and drop stale callbacks. No automatic promotion of private to shared. | Test signed-out, account/family switch, role downgrade, revoked membership, same record IDs in different scopes, privacy changes while offline. |
| LINK-24 | P0/P1 | Universal smart entry / typed AI actions / cross-module links | Shared source-record ID + scoped reference + stable operation ID. Detect existing records, preview changes, idempotent writes/transactions where feasible, user approval for sensitive changes, explicit partial failure handling. No model inventing IDs or marking success on proposal. | One entry from Home/AI/capture/any module; duplicate retry, partial failure, undo, authorization recheck and real write receipt. |
| LINK-25 | P0/P1 | Universal undo / deletion / correction / restore | Support safe reversal only for known committed operations; no cascading deletion of unrelated records. Tombstones and links update derived views; fresh version checks prevent overwriting newer edits. Backup restore missing-only by default. | Delete/correct source then all authorized views reflect it, restore once, concurrent changes preserved, linked targets revoked. |
| LINK-26 | P0/P1 | Offline queue / sync conflicts / multi-device alerts | Build on existing Firestore listeners, scoped pending queue and freshness checks. Shared conflict center with explicit merge choices; distinguish cached/pending/confirmed, retry safely, bounded storage and no global-device claim. Assign intended reminder recipient/device policy; dedup same logical occurrence while honoring explicit multi-device delivery preferences. | Android offline → reconnect → PWA and reverse; simultaneous edits, process restart, permission revocation, clock skew, duplicate notifications; closed PWA limitations explicit. |
| LINK-27 | P0/P1 | Quota / cost / storage / retention across shared engines | Deduplicate writes/listeners, use bounded queries and derived local views, limit media, background jobs and retries; verify #91 provider and distribution account controls. No new metered event bus, cloud function or paid connector. Preserve data retention and user export/delete. | Run local/emulator tests for quota exhaustion, failed reads/writes, queue capacity and retention; no paid fallback, no hidden uploads. |
| LINK-28 | P1/P8 | Cross-module consistency and Android/PWA acceptance matrix | Audit all existing and planned module pairs, data ownership, exact paths/fields, canonical owners, linked views, actions and failure states. Add fixtures to shared contract/unit/browser/rules suites, real two-device seeded acceptance and exact-head CI. Expand NAV-01/04/06; every new feature declares required links or explicitly none. | All approved workflows covered, no duplicate records or stale summaries, linked views correct after edit/delete/restore, actual platform limitations documented. |

### Execution waves

1. **P0 prerequisites:** LINK-23 through LINK-27 contracts and tests, identity/scope, typed actions, stable IDs, cost and sync policy; preserve existing security fixes. Do not introduce a general cross-module write API without destination authorization.
2. **First user-facing increments:** LINK-01 (birthday from all entry points) and LINK-02 (FASTag actual toll and funding separation; Finance and Vehicle Hub). Test individually, then integrated Android/PWA with seeded data. Add LINK-03/04 and LINK-05/06 only on reviewed compatible ledger/reminder contracts.
3. **Existing-module parity:** LINK-07 through LINK-15, LINK-17/18 and LINK-20; reuse current health/finance/record implementations, complete missing links and verify existing behaviors. Parallelize independent workstreams; one integration owner for shared shell and schemas.
4. **Expanded modules:** LINK-16/19/21/22, existing Journal/Vehicle/Office/Academy and Life OS tasks; smart entry, capture and selected advanced AI only after permission and cost gates. LINK-28 continuously expands the integration matrix.
5. **Release:** exact-head regression, rules, build/lint, Web/PWA tests, real-device offline/account/permission and two-device tests, backup/restore, cost gate #91 and owner-approved publish. Keep known pending/conditional features honest.

**Additional gap review principle:** apply this audit whenever a feature is implemented: if the same fact appears in Calendar, Reminders, Finance, Journal, Health, Vehicle, Documents, Shopping, Projects or Home, identify its authoritative source and link other authorized views. A notification is not a new record, a planned expense is not a payment, and a transfer is not consumption. All 28 tasks are tracked here; earlier roadmap and candidate suggestions are not automatically certified or separately implemented. Related smart-entry, record linking, conflict detection, prioritized reminders, universal undo, automation dry run, custom trackers, pattern recognition, smart checklists, report builder and platform suggestions are mapped into existing engines/NAV/LINK tasks rather than additional categories; remaining novel suggestions remain candidates until individually scoped. No new runtime code, production writes, credentials, paid API calls, migrations, merges or releases are authorized by this amendment.


## Owner-approved consolidated feature scope — six-category capability register

**Decision date:** 2026-12-03 (IST). **Status:** approved scope register/backlog, not proof of implementation or release readiness. The owner requested that the complete consolidated suggestions be added. This is the canonical navigation/capability crosswalk and extends the original v9 scope. Preserve original roadmap rows, all Hark requirements, existing functionality and all previously approved amendments. Supersede only earlier wording that treated these listed suggestions as unapproved candidates. Maintain six primary categories, Home/SARAH/Chats/Apps navigation, 16 engines and 28 LINK tasks. A CAP ID identifies a capability family (possibly already implemented, partly implemented or planned), not a duplicate development ticket or a claim that every underlying function is new. Reconcile each CAP against code, existing issues and acceptance criteria before assigning implementation work. Cross-links are reuse guidance, not an assertion that the referenced item fully covers every subfeature.

**Scope and cost freeze:** finish and stabilize existing features and the release train first. Avoid unsolicited expansion beyond this consolidated register until stable; exceptions for safety, defects, missing parity and owner-approved requirements. Preserve #68, #70, #86, #88 and #91 gates and current draft integrations; no merge, deploy, publish, paid request or production migration without owner authorization. Strict INR 0/USD 0 operating target, no ads or subscription requirement; existing free quotas, licenses, provider terms, device constraints and distribution must be verified. Third-party goods, tickets, tolls and other actual services can still cost money. Local/manual alternative or clearly labeled Limited/Unavailable where a genuinely free supported implementation cannot be verified.

### 1. Life & Family (29 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-LIF-01 | Life Dashboard | Personal growth, goals, achievements, priorities, weekly/monthly/yearly reviews and life administration | LIFE-14/15, ENG-10 |
| CAP-LIF-02 | Journal Hub | All 20 journal requirements: daily, gratitude, mood, dreams, travel, work, learning, health, investment, attachments, prompts, search, export and recovery | JRN-01–20, ENG-01, LINK-16 |
| CAP-LIF-03 | Life Timeline | Unified permission-filtered history of achievements, journals, events and memories | LIFE-01, LINK-16 |
| CAP-LIF-04 | Goal Manager | Lifetime goals, bucket list, vision boards, milestones, habit tracking and progress | LIFE-02, ENG-08, LINK-11 |
| CAP-LIF-05 | Personal Planner | Tasks, routines, schedules, focus, time audit, commitments and availability | LIFE-07, UTIL-03, ENG-02, LINK-11 |
| CAP-LIF-06 | Calendar | Birthdays, anniversaries, holidays, regional festivals, validated Panchang where feasible, appointments and conflict detection | LINK-01/12/20 |
| CAP-LIF-07 | Relationship Manager | Important dates, promises, gifts, follow-ups and authorized contacts | LIFE-13, LINK-20 |
| CAP-LIF-08 | Family Manager | Family tree, member profiles, shared availability, polls and decisions; family newsletters with consent | NAV-01/06, LINK-23 |
| CAP-LIF-09 | Parenting | Child profiles, age-appropriate learning, homework, school schedules, approved parental controls and progress | LINK-22/23 |
| CAP-LIF-10 | Baby Care | Feeding, sleep, growth records and vaccination reminders | ENG-02/03/14 |
| CAP-LIF-11 | Elder Care | Care schedules, appointments and authorized caregiver coordination | ENG-02/03/16 |
| CAP-LIF-12 | Memories | Albums, scrapbooks, newsletters, personal time capsules and family history | ENG-07, LINK-16 |
| CAP-LIF-13 | Digital Legacy | Private instructions and user-controlled encrypted family exports; no automatic disclosure | LIFE-06 |
| CAP-LIF-14 | Home Manager | Household inventory, appliances, floor plans, room dimensions, maintenance and renovation estimates | LIFE-11, LINK-09 |
| CAP-LIF-15 | Property Manager | Property documents, registration guidance, renovation, rental records and upkeep; canonical asset linked to Money | LINK-09, ENG-05/14 |
| CAP-LIF-16 | Home Utilities | Electricity, water, gas consumption, estimated savings, resource and waste tracking | UTIL-05/08, LINK-05 |
| CAP-LIF-17 | Smart Home | Supported local devices, approved automation, home security and safety checklists | ENG-11/16 |
| CAP-LIF-18 | Pantry Manager | Food inventory, expiry tracking, quantities and grocery requirements | LIFE-12, LINK-10 |
| CAP-LIF-19 | Recipe Book | Ingredient scaling, meal planning and recipes, no unverified allergen assurances | LINK-10 |
| CAP-LIF-20 | Shopping Manager | Wishlist, product comparisons, lists, orders, returns, price observations, warranty and receipts | LIFE-11, LINK-08/09 |
| CAP-LIF-21 | Event Manager | Guest lists, invitations, budgets and preparation checklists; external sends require approval | LINK-12/20 |
| CAP-LIF-22 | Household Staff | Attendance, duties, rotating chores and salary records | ENG-02/14, LINK-11 |
| CAP-LIF-23 | Pet Care | Feeding, veterinary visits, vaccinations, expenses and reminders | ENG-03/14, LINK-12 |
| CAP-LIF-24 | Garden Manager | Plant care, watering schedules, garden journal and applicable agriculture tools | ENG-01/03 |
| CAP-LIF-25 | Lending Tracker | Borrowed/lent household items and return reminders | ENG-03/14 |
| CAP-LIF-26 | Collections | Books, watches, coins, hobbies, valuables and personal assets | ENG-14, LINK-09 |
| CAP-LIF-27 | Moving Home | Relocation budget, packing, address-change checklists | ENG-02, LINK-17 |
| CAP-LIF-28 | Community | Volunteering, donations, local contacts, NGO and community events, controlled lost-and-found records | ENG-14/16 |
| CAP-LIF-29 | Citizen Services | Government schemes, eligibility guidance, document checklists, official portal links and grievance support | ENG-05/09, official source gate |

### 2. Money & Business (30 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-MON-01 | Universal Finance | Income, expenses, accounts, credit/debit cards, cash, wallets, multi-currency ledger with rate provenance and existing INR accounting | LINK-05/07/18, ENG-04 |
| CAP-MON-02 | Smart Transaction Import | Supported SMS share/paste, consented Gmail, statements, CSV, receipts and deduplication | LINK-07/19 |
| CAP-MON-03 | Expense Intelligence | Merchant rules, categorization, review, spending patterns and accuracy checks | LINK-07, ENG-13 |
| CAP-MON-04 | Budget Manager | Personal, family, category, trip, emergency and grocery budgets | LINK-10/17 |
| CAP-MON-05 | Bill Manager | Electricity, water, internet, mobile, rent, subscriptions and dues | LINK-05 |
| CAP-MON-06 | Loan Manager | EMI, prepayments, refinancing, comparisons and schedules | LINK-05, ENG-04 |
| CAP-MON-07 | Debt Freedom | Snowball and avalanche planning | ENG-04/13 |
| CAP-MON-08 | Investment Tracker | Stocks, mutual funds, gold, deposits, investment journal and manual/user-authorized valuations; no trading | JRN-01–20, ENG-04/13 |
| CAP-MON-09 | Net Worth | Assets, liabilities and historical values | ENG-13 |
| CAP-MON-10 | Financial Freedom | Retirement, pension, inflation, emergency fund and savings projections | ENG-04 |
| CAP-MON-11 | Insurance Manager | Policies, premiums, renewal, claims and documents | LINK-04/06 |
| CAP-MON-12 | Tax Manager | GST, income tax, salary, financial-year records, versioned jurisdiction rules | ENG-04/05 |
| CAP-MON-13 | Financial Forecast | Cash flow, expected expenses and scenario assumptions | ENG-13 |
| CAP-MON-14 | Financial Stress Test | Job loss, unexpected expense and income scenarios; no guarantee | ENG-04/13 |
| CAP-MON-15 | Financial Review | Annual income, spending, debt and savings reports, transparent formula-based indicators | ENG-13 |
| CAP-MON-16 | Purchase Advisor | Price per unit, affordability, total ownership cost and comparisons | LIFE-08, ENG-04 |
| CAP-MON-17 | Expense Splitting | Itemized receipt splits, group obligations and settlements | LINK-18 |
| CAP-MON-18 | Reimbursement Manager | Office, travel and medical claims and reimbursement status | LINK-18/19 |
| CAP-MON-19 | Rent Manager | Rent, deposits, receipts and agreement renewal; link property | LINK-05/09 |
| CAP-MON-20 | Asset Lifecycle | Purchase, depreciation, repairs and disposal | LINK-09, ENG-13 |
| CAP-MON-21 | Business Manager | CRM, customers, vendors, quotations, stock, purchase orders and deliveries | ENG-14 |
| CAP-MON-22 | Shop Manager | Sales, stock, expenses and customer credit | ENG-14, LINK-07 |
| CAP-MON-23 | Employee Manager | Attendance, payroll, leave and onboarding | ENG-02/14 |
| CAP-MON-24 | Startup Studio | Business plan, feasibility, break-even and startup ideas | ENG-04/09 |
| CAP-MON-25 | Freelancer Manager | Clients, proposals, contracts, projects, invoices and scope | ENG-02/05/14 |
| CAP-MON-26 | Marketing Studio | Campaign planning, promotional drafts and social content calendars | ENG-02/09 |
| CAP-MON-27 | Customer Support | Complaints, requests and resolution workflow | ENG-02/14 |
| CAP-MON-28 | Business Knowledge | SOPs, training material and operational checklists | LIFE-03, ENG-14 |
| CAP-MON-29 | Legal Assistant | Agreements, consumer complaints, official-source legal guidance and document checklists | ENG-05/09, official source gate |
| CAP-MON-30 | Business Analytics | Profitability, sales trends, risks and forecasts | ENG-13 |

### 3. Health & Wellness (23 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-HLT-01 | Health Dashboard | Steps, sleep, weight, vitals, heart rate, calories and supported Health Connect data | LINK-15 |
| CAP-HLT-02 | Fitness Coach | Workout plans, alternatives and progress | LINK-14 |
| CAP-HLT-03 | Gym Manager | Exercise library, sets, repetitions, weight and rest timer | LINK-14 |
| CAP-HLT-04 | HIIT | Interval, Tabata and configurable timers | LINK-14 |
| CAP-HLT-05 | Outdoor Fitness | Walking, running, cycling, explicitly opted-in GPS | ENG-12, LINK-14 |
| CAP-HLT-06 | Nutrition | Food diary, meal plans and nutrition/calorie estimates | LINK-10/15 |
| CAP-HLT-07 | Hydration | Water intake and reminders using existing delta queue | LINK-15 |
| CAP-HLT-08 | Medical Timeline | History, symptoms, reports and appointments | LINK-12, ENG-05/14 |
| CAP-HLT-09 | Medicine Manager | User-prescribed schedule, adherence, quantity, stock, refill and expiry | LINK-13 |
| CAP-HLT-10 | Doctor Assistant | Appointment prep, questions and selected record summaries; not diagnosis | LINK-12, ENG-09 |
| CAP-HLT-11 | Vaccination Manager | Personal/family vaccination records and reminders | ENG-03/14 |
| CAP-HLT-12 | Allergy Manager | User-recorded allergies and ingredient review; no safety certification | ENG-14/16 |
| CAP-HLT-13 | Recovery Journal | Rehabilitation and user-reported recovery history | JRN-07, LINK-16 |
| CAP-HLT-14 | Women's Health | Private cycle and pregnancy records, visits and preparation | ENG-14/16 |
| CAP-HLT-15 | Mental Wellness | Private mood journal, reflection and relaxation exercises | JRN-04, LINK-16 |
| CAP-HLT-16 | Meditation | Offline guided exercises, breathing and timers | UTIL-03 |
| CAP-HLT-17 | Sleep Journal | User-entered sleep duration, patterns and quality | JRN-07, LINK-15 |
| CAP-HLT-18 | Dental Care | Visits and care reminders | ENG-03, LINK-12 |
| CAP-HLT-19 | Eye Care | Screen breaks and appointments | ENG-03, LINK-12 |
| CAP-HLT-20 | Ergonomics | Desk setup, posture and movement reminders | ENG-03 |
| CAP-HLT-21 | Caregiver Assistant | Explicitly authorized care schedules, handover notes and tasks | ENG-02/16, LINK-23 |
| CAP-HLT-22 | Emergency Center | Offline essential information, voluntary SOS and disaster preparation | LIFE-05 |
| CAP-HLT-23 | First Aid | Verified, licensed offline reference materials with source/version | LIFE-05 |

### 4. Work & Learning (29 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-WRK-01 | Word Studio | Documents, letters, reports, templates and real DOCX editing/export | Office Studio, ENG-05 |
| CAP-WRK-02 | Excel Studio | XLSX/CSV, formulas, validated charts and dashboards | Office Studio, ENG-04/13 |
| CAP-WRK-03 | Presentation Studio | PPTX, slides, themes, diagrams and speaker notes | Office Studio, ENG-05 |
| CAP-WRK-04 | PDF Studio | Create, edit, merge, split, compress, annotate, redact and convert supported PDFs | Office Studio, ENG-05 |
| CAP-WRK-05 | Document Scanner | Local OCR, receipts, crop, preview and searchable PDF | LIFE-09, INT-04, LINK-19 |
| CAP-WRK-06 | Document Comparison | Version comparison, changes and provenance | ENG-05/15 |
| CAP-WRK-07 | Document Vault | Private files and metadata, expiry, controlled access and export | ENG-05/16, LINK-04/19 |
| CAP-WRK-08 | Meeting Assistant | Notes, summaries, decisions, tasks, presentation rehearsal and follow-ups | LINK-21 |
| CAP-WRK-09 | Project Manager | Milestones, dependencies, Kanban, requirements, acceptance criteria, delegation and progress | LINK-11, ENG-02 |
| CAP-WRK-10 | Time Manager | Tracking, focus and productivity analysis | LIFE-07 |
| CAP-WRK-11 | Research Studio | Research, source verification, references and bibliography | LIFE-03, INT-05 |
| CAP-WRK-12 | Second Brain | Selected notes, documents, projects, knowledge and memories | LIFE-03, INT-02 |
| CAP-WRK-13 | Personal Wiki | Searchable linked knowledge pages and glossary | ENG-14 |
| CAP-WRK-14 | AI Academy | Personal tutoring, courses, skills, learning paths, kids' learning and analytics | UTIL-04, ENG-09 |
| CAP-WRK-15 | Exam Hub | Practice tests, government exams, countdown and preparation | LINK-22 |
| CAP-WRK-16 | Flashcards | Spaced repetition, mistake notebook, vocabulary, memory techniques and grading | LINK-22 |
| CAP-WRK-17 | Mathematics Studio | Verified calculations and step-by-step educational explanations | ENG-04 |
| CAP-WRK-18 | Science Lab | Safe local educational simulations | ENG-09/14 |
| CAP-WRK-19 | Coding Academy | Programming lessons, sandbox exercises and assessments | Builder Studio |
| CAP-WRK-20 | Language Coach | Vocabulary, grammar, translation, pronunciation and typing/handwriting practice | UTIL-04, INT-06 |
| CAP-WRK-21 | Communication Coach | Public speaking, negotiation, presentation practice and feedback | INT-03 |
| CAP-WRK-22 | Career Hub | Resume, cover letter, job research and applications | ENG-05/09 |
| CAP-WRK-23 | Interview Simulator | Mock interviews and feedback | INT-03 |
| CAP-WRK-24 | Professional Network | Contacts and follow-ups | LIFE-13, ENG-03 |
| CAP-WRK-25 | Portfolio Builder | Skills, projects, achievements and certificate management | ENG-05/14 |
| CAP-WRK-26 | Scholarship Manager | Opportunities, eligibility, deadlines and verified sources | LINK-22 |
| CAP-WRK-27 | School Organizer | Homework, exams and parent–teacher meetings | LINK-11/22 |
| CAP-WRK-28 | Connected Office | Authorized Google, Microsoft and Slack connectors, no paid fallback | HK-21–26 |
| CAP-WRK-29 | Analytics Studio | Statistics, forecasts, tabular cleaning, transformations and dashboards | ENG-13 |

### 5. Travel & Vehicles (28 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-TRV-01 | Vehicle Garage | Multiple cars, bikes, scooters, EVs; canonical vehicle records | VEH-01/20 |
| CAP-TRV-02 | Vehicle Documents | RC, insurance, PUC, permits, licence, warranty and reminders | VEH-02/09/10/11, LINK-04 |
| CAP-TRV-03 | Fuel Manager | Fuel logs, mileage, odometer and efficiency | VEH-03/04/05, LINK-03 |
| CAP-TRV-04 | EV Manager | Charging sessions, charging time estimates, energy and cost | VEH-03/04/18 |
| CAP-TRV-05 | FASTag Manager | Tolls, top-ups, refunds, fees, masked vehicle mapping, dedup and reconciliation | VEH-14, LINK-02 |
| CAP-TRV-06 | Vehicle Expenses | Fuel, service, tolls, repairs, parking and insurance from canonical ledger | VEH-12, LINK-02/03 |
| CAP-TRV-07 | Service Manager | Maintenance, parts, history and service schedules | VEH-06/07, LINK-03 |
| CAP-TRV-08 | Tyre & Battery | Replacement and maintenance reminders | VEH-08 |
| CAP-TRV-09 | Driver Log | Authorized drivers and vehicle usage records | ENG-14/16 |
| CAP-TRV-10 | Vehicle Inspection | Pre-trip/routine safety checklists, not diagnostics | VEH-17 |
| CAP-TRV-11 | Accident Manager | Incident records, images and insurance claim prep | ENG-05/07, LINK-06 |
| CAP-TRV-12 | Challan Manager | Manual records, official portal links and compliance checklist | VEH-15 |
| CAP-TRV-13 | Parking Assistant | Saved location, photo, notes and local timer | VEH-16 |
| CAP-TRV-14 | Roadside Assistance | Offline kit, stored contacts and user-approved call handoff | VEH-17 |
| CAP-TRV-15 | Vehicle Cost Planner | Cost/km, ownership, EV/ICE comparison, estimates and exports | VEH-18/19 |
| CAP-TRV-16 | Vehicle Resale | Estimated depreciation and resale checklist | VEH-18 |
| CAP-TRV-17 | GPS Tracker | Opt-in foreground tracks and local export, no hidden tracking | VEH-13, ENG-12 |
| CAP-TRV-18 | Navigation | Supported maps, saved places and route handoff | ENG-12 |
| CAP-TRV-19 | Trip Planner | Itinerary, packing, dates, budget and timezone planning | LINK-17 |
| CAP-TRV-20 | Road Trip Planner | Stops, preparation, distance and trip expenses | LINK-17 |
| CAP-TRV-21 | Booking Assistant | Hotels, flights, trains, cabs and events with authorized handoff | HK-27–30 |
| CAP-TRV-22 | Travel Safety | Voluntary journey check-ins, disruption kit and accessibility needs | LIFE-05, ENG-12 |
| CAP-TRV-23 | Travel Documents | Passport, visa, tickets and permit checklist | ENG-05, LINK-17 |
| CAP-TRV-24 | Camping Assistant | Equipment, supplies and safety checklists | ENG-02 |
| CAP-TRV-25 | Travel Language | Offline phrases and supported translation | INT-06 |
| CAP-TRV-26 | Travel Journal | Photos, memories and trip scrapbook | JRN-06, LINK-16/17 |
| CAP-TRV-27 | Group Travel | Shared plans, tasks and settlements | LINK-17/18 |
| CAP-TRV-28 | Weather | Verified free sources, timestamps, appropriate alerts and unavailable fallback | Cost gate #91 |

### 6. Studio & Tools (40 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-STU-01 | AI Camera | Auto Clear, Auto/Pro, local enhancements and capability checks | ENG-06/07 |
| CAP-STU-02 | Photo Studio | Crop, rotate, restore, filters, masks, background and consented transformations | ENG-07 |
| CAP-STU-03 | Image Generator | Verified local or genuinely free image generation, explicit privacy and safety gates | INT-06, #91 |
| CAP-STU-04 | Video Studio | Trim, merge, transitions, captions, stabilization and supported consent-controlled editing | ENG-07 |
| CAP-STU-05 | Audio Studio | Record, edit, cleanup and transcription workspace | ENG-07 |
| CAP-STU-06 | Design Studio | Logos, posters, banners, thumbnails, colors and contrast | UTIL-09 |
| CAP-STU-07 | Animation Studio | GIF, animation, storyboards and comic creation | UTIL-09 |
| CAP-STU-08 | Drawing Studio | Sketches, painting, whiteboard and diagrams | ENG-07 |
| CAP-STU-09 | Music Tools | Metronome, practice timer and local audio tools | UTIL-03/09 |
| CAP-STU-10 | App Builder | Create and safely preview app projects; Mini Apps and free template gallery | ENG-14, Builder Studio |
| CAP-STU-11 | Website Builder | Websites, landing pages, offline HTML editor and preview | Builder Studio |
| CAP-STU-12 | PWA Builder | Installable web app projects and verified build/export | Builder Studio |
| CAP-STU-13 | Game Builder | Playable supported games and sandbox | Builder Studio |
| CAP-STU-14 | UI & Theme Builder | Interfaces, themes, widgets, layout and accessibility checks | ENG-10 |
| CAP-STU-15 | Agent Builder | Specialist roles, task scope and permissions | INT-03, ENG-09 |
| CAP-STU-16 | Skill Builder | Reusable assistant capabilities with tests | ENG-09/11 |
| CAP-STU-17 | Workflow Builder | Visual triggers, conditions, dry run, approvals, actions and receipts | ENG-11, LINK-24 |
| CAP-STU-18 | API Builder | Supported API source/project generation; no hosted billing by default | Builder Studio |
| CAP-STU-19 | Database Builder | Custom fields, records, relationships, authorized viewer and filtering | ENG-14 |
| CAP-STU-20 | Form Builder | Reusable custom forms and personal trackers | ENG-14 |
| CAP-STU-21 | Report Builder | Combined reports from selected authorized records | ENG-13 |
| CAP-STU-22 | Checklist Builder | Reusable task, process and instructional templates | ENG-02/14 |
| CAP-STU-23 | Flowchart Builder | Process diagrams and decision trees | Builder Studio |
| CAP-STU-24 | Test Builder | Generate and run supported tests in sandbox; honest result reporting | Builder Studio |
| CAP-STU-25 | Developer Studio | Code editor, debug, regex, text cleanup/comparison and isolated sandbox | Builder Studio |
| CAP-STU-26 | Browser Agent | Authorized website navigation, Handoff and browser sessions | HK-13–20 |
| CAP-STU-27 | Computer Assistant | Supported device actions with consent, stop and access boundaries | HK-13–20 |
| CAP-STU-28 | File Manager | Organize, search, inspect storage and review user-selected files | LIFE-10 |
| CAP-STU-29 | File Tools | Convert, compress, encrypt, detect duplicates and preview deletions | ENG-05/15 |
| CAP-STU-30 | Secure Vault | Encrypted files and credentials, reviewed recovery and scope | ENG-16 |
| CAP-STU-31 | File Transfer | User-approved nearby/local-network exchange and revocation | ENG-15/16 |
| CAP-STU-32 | Smart Keyboard | Optional Android IME, correction, dictation, multilingual and translation; PWA composer | Smart Keyboard |
| CAP-STU-33 | Phone Assistant | Supported native roles, commands, shortcuts and notification consent | Phone Agent |
| CAP-STU-34 | Device Tools | Battery/storage, stopwatch, timer, QR/barcode, supported measurements, clipboard opt-in | UTIL-01/02/03 |
| CAP-STU-35 | Calculator Hub | Financial, scientific, everyday, vehicle, unit/date and health calculations | ENG-04 |
| CAP-STU-36 | Accessibility | Magnifier, text size, screen readers, supported voice navigation and checks | UTIL-07 |
| CAP-STU-37 | Entertainment | Chess, Sudoku, puzzles, logic/brain games and licensed offline assets | UTIL-10 |
| CAP-STU-38 | Reading Hub | Reading lists, books, public-domain library and lawful summaries | ENG-14 |
| CAP-STU-39 | Media Tracker | Movies, series, podcasts and watchlists | ENG-14 |
| CAP-STU-40 | Hobby Tracker | Practice, achievements and collections | ENG-08/14 |

### 7. Global AI, communications and platform services (44 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-GLB-01 | Personal AI Advisor | Everyday decisions, planning, reflection and coaching with assumptions and uncertainty | INT-01, LIFE-08 |
| CAP-GLB-02 | AI Expert Team | Specialist research, coding, finance, learning, creativity, debate, life coach and accountability roles | INT-03 |
| CAP-GLB-03 | Personal Knowledge Graph | Opt-in links, private index, scoped sources, delete propagation | INT-02, LIFE-03 |
| CAP-GLB-04 | Universal Smart Capture | Screenshots, receipts, notes, voice and documents with preview | INT-04, LINK-19 |
| CAP-GLB-05 | Universal Smart Entry | Natural-language typed record proposals, explicit confirmation and real receipts | LINK-24 |
| CAP-GLB-06 | Morning & Evening Assistant | Opt-in briefings, review and preparation; no unverified background scheduler | HK-01–12 |
| CAP-GLB-07 | AI Scenario Simulator | What-if analysis, simulations, alternative outcomes, lessons and idea evaluation | LIFE-08, INT-01 |
| CAP-GLB-08 | AI Self-Verification | Calculation/source/file/action checks and confidence limitations | INT-05 |
| CAP-GLB-09 | AI Task Recorder | User-demonstrated permitted reusable workflows with dry run and stop | ENG-11, LINK-24 |
| CAP-GLB-10 | AI Context Manager | Selected preference profile, personal handbook and per-agent access; no hidden digital twin | ENG-09/16 |
| CAP-GLB-11 | Offline Intelligence | Local tools, models, rules and search | INT-06 |
| CAP-GLB-12 | Prompt & Specialty Library | Saved prompts, roles, workflow templates and safe sharing | ENG-09/11 |
| CAP-GLB-13 | Universal Search | All permitted tools and records, no restricted index leakage | NAV-03 |
| CAP-GLB-14 | Global Command Palette | Open actual features, execute typed actions with confirmation | NAV-03, LINK-24 |
| CAP-GLB-15 | Intelligent Record Linking | Scoped canonical references without duplicate storage | LINK-01–28 |
| CAP-GLB-16 | Universal Undo | Reverse supported operations safely with version checks | LINK-25 |
| CAP-GLB-17 | Record Version History | Review edits and recover known prior states | ENG-15, LINK-25 |
| CAP-GLB-18 | Sync Conflict Center | Explicit merge/recovery for concurrent updates | LINK-26 |
| CAP-GLB-19 | Offline Sync Queue | Scoped pending/failed operations, retry and bounded storage | LINK-26/27 |
| CAP-GLB-20 | Notification Center | Prioritize and group occurrences, user delivery settings | LINK-26 |
| CAP-GLB-21 | Automation Dry Run | Preview consequences, authorization and cancel | ENG-11, LINK-24 |
| CAP-GLB-22 | Smart Checklists | Reusable task and trip checklists | ENG-02/14 |
| CAP-GLB-23 | Custom Trackers | Shared record schema and mini-app templates | ENG-14 |
| CAP-GLB-24 | Widget Center | Custom permitted dashboards and Hark Panels | ENG-10 |
| CAP-GLB-25 | Template Library | Documents, reports, journals, checklists and workflows | ENG-05/14 |
| CAP-GLB-26 | Feature Packs | Enable/hide modules, dependency-aware configuration | NAV-03/04 |
| CAP-GLB-27 | Favorite Tools | Pinned, account-scoped favorites and recent tools | NAV-03 |
| CAP-GLB-28 | Adaptive Dashboard | User-controlled relevant shortcuts | LIFE-15 |
| CAP-GLB-29 | Smart Onboarding | Guided setup for student, family and professional needs | NAV-03 |
| CAP-GLB-30 | Demo Mode | Synthetic sandbox/guest data, isolated from real accounts | ENG-14/16 |
| CAP-GLB-31 | Crash Recovery | Recover supported unsaved work and report errors | ENG-15 |
| CAP-GLB-32 | Device Migration | Authorized transfer of records and preferences | ENG-15 |
| CAP-GLB-33 | Secure Device Pairing | QR identity verification, approval and revocation | ENG-16 |
| CAP-GLB-34 | SARAH Connect | Supported local device links and remote assistance with explicit consent | ENG-15/16 |
| CAP-GLB-35 | System Health Center | Actual sync, quota, errors and capability status | LINK-26/27 |
| CAP-GLB-36 | Feature Health Monitor | Available/Limited/Planned/Unavailable and evidence; no fabricated checks | NAV-04, LINK-28 |
| CAP-GLB-37 | Local Model Manager | Model storage, compatibility, resources and verified free licensing | INT-06, #91 |
| CAP-GLB-38 | Storage Manager | Bounded media/storage, quota and retention controls | LINK-27 |
| CAP-GLB-39 | Help Center | Searchable tutorials, offline resources, data dictionary and troubleshooting | NAV-03 |
| CAP-GLB-40 | SARAH Labs | Opt-in experiments disabled by default and isolated from stable records | ENG-16 |
| CAP-GLB-41 | Mini App Gallery | Free templates, record-based tools, skills and workflows | ENG-14 |
| CAP-GLB-42 | Multi-language Interface | English/Hindi/Hinglish and supported localization/translation | NAV-07 |
| CAP-GLB-43 | Universal Share Menu | Explicit user-selected content intake and preview | INT-04, LINK-19 |
| CAP-GLB-44 | Messenger & Calling | 1:1/group/family chat, calls, files, voice, stickers/GIF, reactions, receipts and opt-in location; E2EE only if verified | Existing Messenger, HK-34–41 |

Global services are accessible from Home/SARAH/Chats/Apps or Settings, not additional primary categories. Preserve all 45 Hark parity tasks and ten waves. Preserve assistant voice/vision, model selection, multilingual features, free routing, task management and existing messaging; Hark payment/card features remain non-funded record/budget/approved handoff equivalents only, not regulated payment products. Never promise browser-native system keyboard, always-on agent, unsupported background alarms, unrestricted website control, universal external service access, cloud AI generation or E2EE without actual capability evidence.

### 8. Security and privacy (20 capability families)

| ID | Capability family | Scope | Existing dependency/reuse |
| --- | --- | --- | --- |
| CAP-SEC-01 | Scam Detector | Local link/message/QR warnings, no guaranteed detection | LIFE-04 |
| CAP-SEC-02 | Emergency Lock | Lock sensitive views without destroying records | ENG-16 |
| CAP-SEC-03 | Privacy Dashboard | Explain access, sources and sharing | ENG-16 |
| CAP-SEC-04 | Permission Manager | Granular scoped access and revocation | LINK-23 |
| CAP-SEC-05 | Permission Expiry | Time-limited access where enforceable | ENG-16 |
| CAP-SEC-06 | Session Manager | Review/revoke supported device sessions | ENG-16 |
| CAP-SEC-07 | Data Redaction | Review sensitive details before sharing, verify actual output | ENG-05 |
| CAP-SEC-08 | Secure Sharing | Explicit recipient and permission, revoke where supported; disclose exported copy limitations | LINK-23 |
| CAP-SEC-09 | Password Generator | Local cryptographic generation | UTIL-01 |
| CAP-SEC-10 | Credential Vault | Encrypted isolated secret storage and no AI exposure | ENG-16 |
| CAP-SEC-11 | Backup Integrity | Verify integrity before restore | ENG-15, LINK-25 |
| CAP-SEC-12 | Data Retention | User-controlled deletion and retention, bounded storage | LINK-27 |
| CAP-SEC-13 | Audit History | Record supported changes and execution receipts with privacy | ENG-16 |
| CAP-SEC-14 | Recovery Assistant | Account/data recovery guidance and verified restore | ENG-15 |
| CAP-SEC-15 | Child Safety | Age-appropriate content and authorized controls | ENG-16 |
| CAP-SEC-16 | Safe Automation | Preview, consent, cancellation, idempotency and receipts | LINK-24/25 |
| CAP-SEC-17 | API Cost Protection | Free-only verified routing, quotas and no paid fallback | #91, LINK-27 |
| CAP-SEC-18 | Resource Protection | Bound storage, jobs, retries and processing | LINK-27 |
| CAP-SEC-19 | Legal Compliance | Terms, privacy notice, disclaimers and applicable permissions | P0, official-source gate |
| CAP-SEC-20 | Data Authenticity | Integrity and tamper indicators, no guarantee of authenticity | ENG-05/16 |

Shared engines are code reuse, not shared private data access. Health, journal, credentials, children's data and identity documents retain explicit scope. Never auto-diagnose, change prescriptions, provide guaranteed regulated advice, copy private data into family views, upload sensitive records without explicit selected consent, execute payments or external submissions without valid authorization, or scrape unsupported services. Calendar/legal/weather/financial data require appropriate source/date and uncertainty; local deterministic tools remain preferred. No fabricated live data, task receipts, metrics or tests.

### 9. Consolidated synchronization scenarios

These 35 scenario rows expand acceptance coverage under the existing 28 LINK tasks (not additional LINK IDs). Canonical sources, typed references, scoped IDs, reviewable backfill, stale-write rejection, idempotency and cost protections remain mandatory.

| Scenario | Linked views/actions | Existing task |
| --- | --- | --- |
| Birthday | Calendar, Reminders, Planner, gifts | LINK-01/20 |
| Anniversary | Calendar, family occasions, reminders | LINK-01 |
| FASTag transaction | Finance, Vehicle Hub, relevant trip expenses; separate funding/toll/refund | LINK-02/17 |
| Fuel expense | Finance, vehicle costs, confirmed mileage inputs | LINK-03 |
| Vehicle service | Maintenance, invoice, Finance, next-service reminder | LINK-03 |
| Vehicle insurance | Documents, renewal and premium records | LINK-04/06 |
| Credit card payment | Account balance, outstanding, due status; not spending again | LINK-05 |
| EMI payment | Loan balance, transaction history, due calendar | LINK-05 |
| Electricity bill | Utilities, Finance and bill reminders | LINK-05 |
| Rent payment | Property, Finance and rent schedule | LINK-05/09 |
| Shopping purchase | Finance, receipt, warranty, inventory | LINK-08/09 |
| Product return | Order, refund, inventory correction | LINK-08 |
| Grocery purchase | Pantry, shopping list, actual expense | LINK-10 |
| Meal plan | Ingredient requirements and proposed shopping list | LINK-10 |
| Medicine purchase | Medicine stock/refill/expiry and actual expense; confirm quantity and scope | LINK-13/19 |
| Medicine taken | Adherence, stock and health history | LINK-13 |
| Medical appointment | Calendar, reminders, selected medical records | LINK-12 |
| Gym workout | Fitness history, progress and goals | LINK-14 |
| Completed HIIT | Actual duration and workout history | LINK-14 |
| Water intake | Health dashboard and daily goals | LINK-15 |
| Journal entry | Private timeline and explicitly selected references | LINK-16 |
| New project | Workspace, planner, deadlines | LINK-11 |
| Meeting notes | Proposed tasks, decisions and follow-ups | LINK-21 |
| Exam date | Calendar, study schedule, reminders | LINK-22 |
| School fee | Finance, education records, due calendar; actual payment only | LINK-05/22 |
| Pet vaccination | Pet record, appointment and reminders | LINK-12 |
| Trip booking | Itinerary, tickets, calendar and confirmed cost | LINK-17 |
| Trip expense | Finance, trip budget, split | LINK-17/18 |
| Household repair | Maintenance, asset history and expense | LINK-09 |
| Document expiry | Relevant module and renewal reminder | LINK-04/19 |
| Salary received | Income, account and budgets | LINK-07 |
| Investment contribution | Investment records, account and goals; preserve transfer/investment accounting | LINK-07/18 |
| Reimbursement received | Claim status and correct ledger adjustment | LINK-18 |
| Completed task | Planner, project and goal | LINK-11 |
| Recurring obligation | Next occurrence and alerts | LINK-12/26 |

Example: a recorded INR 5,000 vehicle service and confirmed next due date create/link one maintenance record, one actual ledger expense, an invoice reference if provided, and one logical reminder/calendar occurrence. Vehicle analytics and finance read the same expense, never INR 10,000. Failed partial operations are visible and safely retried; actual persistence is verified before success. A user can correct or reverse the linked operation without overwriting unrelated edits.

### 10. Delivery priority and scope control

| Priority | Execution grouping |
| --- | --- |
| P0 | Security/privacy, account isolation, strict zero-cost audit, duplicate prevention, safe undo, queue/conflict recovery and backups |
| P1 | Existing feature completion, six-category navigation, LINK-01 birthday, LINK-02 FASTag, remaining integration gaps |
| P2 | AI, Smart Entry, knowledge graph, expert roles and offline intelligence |
| P3 | Messenger/calls, optional keyboard, phone agent and supported device connectivity |
| P4 | Office, Academy, scanner, research, career and analytics |
| P5 | Camera, photo, video, audio and design |
| P6 | Builder, mini apps, templates, workflows and Hark capabilities |
| P7 | Journal, Vehicle, Life/Family, Finance, Health and Travel lifestyle extensions |
| P8 | Functional/negative-access/accuracy/sync/performance testing and physical-device verification |
| P9 | Verified APK/PWA, documentation, owner-approved publication and maintenance |

Priorities are dependency-ordered workstream labels, not justification to defer P0 checks for later features. Parallelize independent work on isolated branches, integrate/test sequentially with one owner per shared schema and integration branch; no competing duplicate implementation. Map CAP families to existing issues/tasks and mark actual evidence and platform limits before adding only genuinely missing implementation tickets.

### 11. Per-feature definition of done (20 checks)

- [ ] 01. Actual working functionality
- [ ] 02. No duplicate records or calculations
- [ ] 03. Correct category and navigation
- [ ] 04. Permission-filtered universal search
- [ ] 05. Relevant cross-module sync
- [ ] 06. Android and PWA parity where feasible
- [ ] 07. Account and family isolation
- [ ] 08. Offline or explicit limitation
- [ ] 09. Create/edit/delete and error recovery
- [ ] 10. Safe undo where supported
- [ ] 11. Verified calculation accuracy
- [ ] 12. Clear failure states
- [ ] 13. Accessibility and responsive layout
- [ ] 14. Verified free dependencies and distribution
- [ ] 15. No paid fallback
- [ ] 16. Automated regression tests
- [ ] 17. Physical-device and two-device tests where required
- [ ] 18. Preserve data and configuration
- [ ] 19. Documentation and usage guidance
- [ ] 20. Owner-approved release

These are uncompleted acceptance requirements, not test results. Exact-head CI, real functional acceptance, authenticated cross-device validation, cost manifest and owner release authorization remain required. Targets: no known release-blocking defects, no intentional feature removal, no destructive data loss, no paid fallback, no duplicate expenses/records. Do not promise zero defects forever or perpetual availability of third-party free tiers.

**Register summary:** 243 capability-family rows (Life & Family 29; Money & Business 30; Health & Wellness 23; Work & Learning 29; Travel & Vehicles 28; Studio & Tools 40; global 44; security 20), 35 synchronization scenarios, 20 acceptance checks. All original HK-01–45, JRN-01–20, VEH-01–20, LIFE-01–15, INT-01–06, UTIL-01–10, ENG-01–16, NAV-01–08 and LINK-01–28 IDs retain their implementation and acceptance scope. This register is a documentation-only consolidation; it does not imply 243 new features, completed code, or completed verification.
