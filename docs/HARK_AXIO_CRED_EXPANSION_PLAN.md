# SARAH AI: Hark Pro + Axio + CRED capability expansion

Status: **planning-only, not implemented**. Created 2026-12-02 from `main` at `0094f11fd60d8bbc911dc1919071e9e8bab28742` on a separate planning branch. The pending PR #48 reconciliation gate is **closed**. No feature implementation, runtime configuration, production migration, release, or merge is authorized by this document.

## Principles and non-negotiable constraints

- Preserve Kotlin/Compose Android + current Firebase project, collection paths, user data, existing PWA design and application ID `com.familyhub.app`. Do not silently migrate to Expo/Supabase.
- Use free-only APIs and open-source, on-device libraries with licenses and quotas checked; a free tier does not guarantee zero cost.
- Every local and remote user-data operation is bound to immutable account and family/session ownership. Invalidate all in-flight tasks and credential leases on sign-out, family switch and revocation.
- Payments, UPI transfers, card autopay, loans, FD investments, credit bureau reports and rewards fulfillment are **not simulated as live**. They require separate, explicit user approval and licensed/authorized partner integrations. Never ingest/store CVVs, PINs, OTPs, bank passwords or full PAN unnecessarily.
- No third-party trademarks, assets, source code or misleading claims of affiliation. The names below are *capability references*, not UI product names.
- Features default **disabled behind capability flags** until verified on actual exact-head builds; no production writes or unexpected background actions.
- Every action that sends data, books, orders, cancels, pays, posts or messages needs a visible review/confirmation boundary and auditable execution receipt.
- Do not auto-merge, deploy, publish APKs or edit production Firebase data.

## Baseline reference

Existing nine-module gap audit: `docs/ZERO_COST_BLUEPRINT_GAP_AUDIT.md` on draft PR #64. Existing account-isolation/feature-parity work: draft PR #48. Photo tools and GPS: draft PR #61. This is a planned extension, not a claim that the three reference apps have been cloned or their feature sets verified against every historical version.

Official reference snapshots:
- Hark Pro usage/features: https://hark.com/using-hark
- Hark Android listing: https://play.google.com/store/apps/details?id=com.hark.android
- Axio Android listing: https://play.google.com/store/apps/details?id=com.daamitt.walnut.app
- CRED official cards: https://cred.club/cards
- CRED multi-bill/autopay (2026-06-12): https://newsroom.cred.club/cred-adds-multibill-payment-and-autopay-to-simplify-credit-card-bill-payments/

## Track H: Proactive AI and computer-use features (Hark Pro-inspired)

| Work package | Scope / acceptance | Delivery boundary |
| --- | --- | --- |
| H1 Persistent private memory | Account-scoped opt-in facts/preferences, provenance, review/edit/delete, migration safety, encryption and session invalidation | Local/approved account vault; no cross-user retrieval |
| H2 One conversation + Projects | Long-running chat; project-specific threads, files, search and scoped memory with explicit context switching | No global content bleed |
| H3 Home action cards | Explainable due/priority action cards from authorized local sources; draft, dismiss, snooze and one-tap *review* | No hidden payment, booking or external write |
| H4 Reusable panels | Constrained declarative mini-widgets for health, schedules, budget, deliveries, etc.; trusted schemas and sandboxed renderers | No generated executable plug-in JS, arbitrary script or network by default |
| H5 Specialties / workflows | Versioned reusable multistep templates, typed steps, checkpoint/retry/cancel/receipt and per-step approval | Credentials account-scoped; no autonomous high-impact actions |
| H6 Scheduled tasks | User-specified recurring/conditional local reminders and supported approved workflows, with visibility and stop controls | Respect OS background limits and free quotas |
| H7 Browser handoff | Continue existing local browser agent with explicit task delegation, allowed domains, credentials vault boundaries, interruption recovery and manual CAPTCHA/OTP/last-submit | Do not claim paid cloud multi-browser parity |
| H8 Services and MCP | Audited email/calendar/docs/drive/Slack-compatible connectors only where user's own free OAuth access exists; action-level consent and revocation | No unauthorized scraping or secret injection into pages |
| H9 Daily intelligence | Opt-in morning briefing from authorized calendar, reminders, project, finance and family records; source attribution and freshness | Do not infer sensitive records across family members |
| H10 Multi-modal work | PDF analysis, local speech notes, OCR, searchable documents, exports of user-created tables, presentations and plans | Separate opt-in for remote inference, no copyrighted imitation |

## Track A: Income and expense intelligence (Axio-inspired)

| Work package | Scope / acceptance | Delivery boundary |
| --- | --- | --- |
| A1 Local SMS import | Opt-in Android SMS parser for transaction alerts with sender/bank validation, redaction and provenance | No SMS upload, OS/Play permission eligibility review |
| A2 Statement imports | CSV/PDF/XLSX local mapping profiles, preview, transaction normalization, duplicate matching and reversible imports | No live bank credentials or silently forged balances |
| A3 Money ledger | Debit/credit, transfer/refund handling, accounts/cards/wallets, payment sources and monthly reconciliation | Store per-account protected records |
| A4 Enrichment | Merchant aliases, custom categories, tags, notes, receipt pictures, split expenses and search | Local by default |
| A5 Budgets | Category/month envelopes, notifications, over-budget and cash-flow forecasts | Forecasts explicitly estimated |
| A6 Bills and reminders | Electricity, DTH, internet, mobile, rent, credit card and subscriptions; due-date calendar and paid/unpaid receipts | Reminder != payment |
| A7 Savings and financial insights | Spending trends, recurring charges, savings goals, balance snapshots, export and backup | No claim to live balance without authorized verified source |
| A8 Credit/FD/EMI records | Manually track outstanding installments, loan amortization, FDs and maturity dates | No loan issuance, FD booking, or investment solicitation |

## Track C: Cards, bills and rewards intelligence (CRED-inspired)

| Work package | Scope / acceptance | Delivery boundary |
| --- | --- | --- |
| C1 Multi-card center | Card nicknames, masked identifiers, issuer, limit, billing cycle, due date, paid and outstanding status | Never require full card number/CVV |
| C2 Statement intelligence | Imported statement review, hidden/duplicate fees, refunds, charges, EMI detection and discrepancy flagging | Every finding reversible; no guarantee of fraud detection |
| C3 Card benefits | User-entered rewards, points, expiry, annual fee, lounge/offer rules and comparison of card perks | Do not invent issuer benefits or represent live CRED rewards |
| C4 Credit score journal | Historical user-entered scores and explanations of influencing factors; private trend graph | Real bureau score requires authorized partner and consent |
| C5 Consolidated bill view | Group due bills into a single review experience with calculated totals and per-card reconciliation | Single-view UI only, not a regulated multi-bank payment rail |
| C6 Payment preparation | Generate bill checklist and open user-selected official bank/UPI app for manual completion; record receipt only after confirmation | No auto-pay initiation, UPI transfer or card charge |
| C7 Autopay organizer | Track external autopay mandates, reminder and pause instructions, log user-provided confirmation | No autonomous mandate creation or cancellation |
| C8 Rewards/cashback journal | User-recorded cashback, offers, reward points and expiration alerts | No CRED-branded points/membership or reward settlement |
| C9 Risk and anomalies | Duplicate spends, unexpected fees, high utilization, near-due bills and unusual patterns from local imported data | Advisory only; avoid invented live bank state |

## Additional original SARAH AI features

1. **Universal account-safe search:** search approved projects, documents, records, notes, transactions and bills with per-source privacy and provenance.
2. **Family finance collaboration:** opt-in shared budgets and groceries with individual/private spending isolated; separate approval for shared entries.
3. **Document and warranty vault:** OCR receipts, expiry/reminder dates, warranty claims and local exports.
4. **Subscription and bill negotiation assistant:** renewal alerts, cancellation instructions and *user-reviewed* outreach; never cancel automatically.
5. **Personal knowledge graph:** link approved entities like projects, tasks, travel, finances and people with explainable edges and delete controls.
6. **Goal and habit planner:** connect savings goals, fitness sessions and reminders without medical or financial guarantees.
7. **Unified permissions center:** sources, connected services, revocation, retention policy and last-access audit.
8. **Offline continuity and secure exports:** on-device search/index, encrypted user-controlled backup and conflict-aware reconnection.
9. **Fraud safety dashboard:** suspicious duplicates, phishing warnings and statement anomaly triage without declaring confirmed fraud.
10. **Explainable assistant action log:** what source triggered an action, which credential/consent was used, and how to stop/revert.

## SARAH AI Studio — user-generated features and mini-apps

Track **S: AI Feature Builder**, fully specified in [SARAH_AI_STUDIO_ROADMAP.md](SARAH_AI_STUDIO_ROADMAP.md). Proposed (not implemented): user describes a mini-app, AI returns a validated declarative manifest; isolated synthetic-data preview, local deterministic checks, explicit permissions, install, versioning, export and rollback. Twenty buildable templates (S01–S20) cover custom trackers, finance views, forms, planners, inventory, calculators, reports, personal agents, approval workflows and opt-in sharing.

**Required order:** strict schema validator and sandboxed renderer first; then private per-account local storage and feature versioning; then reviewed automation/connectors; native extensions only through audited releases. Generated code is never executed dynamically. Do not introduce paid APIs or cross-account data access. This is planning work on the protected branch while G0/PR #48 remains blocked.

## Unified user experience and curated feature priorities

The [SARAH AI Unified User Experience Roadmap](SARAH_AI_UNIFIED_USER_EXPERIENCE_ROADMAP.md) is the prioritization and usability entry point for Studio, Creative Studio, Hark-style AI, Axio/CRED finance and the existing Family Hub modules. It selects compact Home / Ask SARAH / My Life / Studio destinations (with Trust & Settings accessible), suggested one-tap prebuilts, privacy/cost status, synthetic previews, review/undo and accessible mobile layouts. It also documents **Must/Should/Could** scope, non-duplication rules and exact-head acceptance gates. This addition is **planning only**, not a UI change, merge, or release.

## Delivery sequence and acceptance gates

**G0 — Current gate, BLOCKED:** PR #48 must be reconciled with the newer `main` source; all conflicts resolved and exact-head Android compile/lint, unit, Firestore rules, CodeQL and Playwright account/family switching/browser tests green. Physical-device approval/session transitions remain required for release.

**G1 — Integration design:** after G0, create a *new* protected feature/integration branch at the confirmed verified base. Map live code to H/A/C packages, prefer existing APIs and record schemas, and define feature-flag defaults plus no-cost quotas. Do not land all packages as one unreviewable commit.

**G2 — Implement offline-first H/A/C cores:** staged small commits for deterministic parsers, statement/cycle models, memory and action state machines; pure unit tests and replay/idempotency checks.

**G3 — Add UI behind flags:** adapt existing SARAH AI design and Android/PWA screen hierarchies; privacy and responsive checks, no mandatory provider keys.

**G4 — Connectors and browser actions:** only authorized APIs under consent, guarded browser handoffs and no credentials in prompts/DOM. Payments and lender/credit products remain manual/external unless separately reviewed.

**G5 — Exact-head combined tests:** run Android standard/SMS compile + lint/APK, full unit/security tests, Firestore emulator, web responsive and account isolation, CodeQL, simulated force-close/switch/revoke cases. Re-run for every new head. Test installed PWA and device behavior before any release.

**G6 — Review:** deliver one combined test candidate with explicit package coverage and known gaps. Keep PR draft and unmerged until owner approves. Explicitly exclude production publication, Firebase data changes and live payment initiation.

## Definition of done

A row is *complete* only when it has working implementation, ownership/security tests, acceptance UI evidence, exact-head CI proof and any relevant real-device verification. A parity claim must state exclusions such as banking, payments, Hark cloud computer, credit bureau and partner reward infrastructure. Until then, describe features as planned/partial, never finished.
