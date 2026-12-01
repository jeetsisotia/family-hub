# SARAH AI Studio: user-created features, agents and mini-apps

**Roadmap status: proposed, not implemented.** Added 2026-12-02 to the protected planning branch. SARAH AI Studio allows nontechnical users to describe a feature in plain language and receive a reviewable, schema-defined mini-app. This must not execute arbitrary model-generated code or change Android/Firebase release code at runtime.

## Core workflow

1. **Describe:** user provides purpose, inputs, private/shared scope, and preferred visual layout using text or speech (speech only after permission and with local option).
2. **Design:** AI returns structured, versioned `FeatureManifest` containing UI components, allowed local field types, validation rules, derived expressions from an allowlisted calculator, state transitions, requested permissions, intended storage, and accessibility labels. Reject unknown capabilities and invalid schemas.
3. **Preview:** render in an isolated preview with synthetic records and an explicit list of potential external requests; inspect accessibility, small-screen layout and privacy.
4. **Test:** deterministic sandbox fixtures validate field types, transitions, offline behavior, currency/time-zone handling, input limits, user scope and auth changes. Failure blocks installation.
5. **Approve:** user confirms requested scopes and each external action. Sensitive capabilities require explicit, step-specific approval and credential lease.
6. **Install:** keep personal features in per-account storage, disabled by default until gates pass. Shared family features need independent sharing approval and Firestore-rule checks.
7. **Edit and version:** user can ask AI to revise, see a diff, roll back safely, export manifest/data, or uninstall and delete records separately.

## Creation levels

- **L1 Declarative mini-apps — must-have first:** forms, tables, filters, calculated columns, charts, calendars, checklists, dashboards and basic local workflows. All use reviewed native/PWA renderers, no remote executable JavaScript.
- **L2 No-code automations — after L1:** typed trigger/condition/action graph with dry-run, idempotent execution receipts, pause/resume/cancel, quotas, rate limits and mandatory confirmation for sending/deleting/sharing.
- **L3 Audited connectors and integrations — later:** user-authenticated approved services, narrow OAuth scopes, per-action consent, server trust boundaries as necessary, no untrusted plugins or direct secret injection into web pages.
- **L4 Developer extensions — explicitly deferred:** source-built native capabilities require review, recompilation, release and platform permissions. No runtime-installed arbitrary native or JS code.

## 20 additional user-buildable feature templates

| ID | Template | Example request | MVP output | Phase |
| --- | --- | --- | --- | --- |
| S01 | Personal Tracker Builder | Track any collection with custom fields | Form, sortable list, filters, export | L1 |
| S02 | Custom Finance Dashboard | Group my tagged expenses | Read-only scoped aggregates and charts | L1 |
| S03 | Household Checklist Creator | Create a vacation departure checklist | Tasks, owner, due date and completion history | L1 |
| S04 | Smart Calculator Creator | Build a property renovation calculator | Validated inputs, pure equations, result breakdown | L1 |
| S05 | Custom Daily Planner | Show my most urgent personal tasks | User-defined ordering, calendar, reminders where supported | L1 |
| S06 | Form and Survey Designer | Collect family meal preferences | Consent-bound form with scoped response table | L1 |
| S07 | Inventory Template Generator | Track hobby equipment and stock | Item list, threshold, optional barcode reference | L1 |
| S08 | Health Journal Builder | Log daily energy and sleep notes | Private journal and optional local charts; no medical claims | L1 |
| S09 | Book and Media Tracker | Track books I am reading | Status, ratings, optional goal progress | L1 |
| S10 | Custom Event Planner | Organize a family celebration | Schedule, tasks, guest checklist, budget draft | L1 |
| S11 | Data Import Mapper | Turn a CSV into my custom tracker | Preview, column mapping, duplicate review, rollback | L1 |
| S12 | Personal Report Designer | Build a weekly progress report | Configurable sections, charts, export from approved records | L1 |
| S13 | AI Assistant Persona Builder | Make a tutor for this subject | Restricted instructions and source selection without unsafe tool expansion | L2 |
| S14 | Workflow Recipe Builder | When a bill is due, prepare a checklist | Visual trigger/condition/action recipe, dry-run and approval | L2 |
| S15 | Notification Rule Creator | Remind me when pantry stock is low | Scoped condition, quiet hours and opt-in delivery | L2 |
| S16 | Approval Form Builder | Request family approval for shared spending | Immutable request scope, authority checks and decision receipt | L2 |
| S17 | Data View Composer | Compare my own exercise and expense trends | Explicit field joins, redaction, charts and no automatic inference | L2 |
| S18 | Mini-App Theme Designer | Make a compact dark dashboard | Theme tokens, contrast checks, responsive previews | L1 |
| S19 | Family Template Sharing | Share my packing checklist with family | Share a blank template separately from private underlying data | L2 |
| S20 | Personal Template Library | Save, duplicate and version favorite designs | Local/exportable versioned manifests and safe rollback | L1 |

## Trust, security and platform constraints

- Treat model output as **untrusted data**. Parse schema with strict size/depth/field limits; no `eval`, dynamic imports, arbitrary HTML, JS bridge, raw SQL, untrusted network fetches, file-system access or full Firebase rules bypass.
- Separate **template definition**, **user data**, **credential access** and **execution receipts**. Every feature has stable owner UID, optional family ID, manifest version, and a lease that invalidates on sign-out/family switching, permission revocation, key change and feature deletion.
- Approved, audited components only: text, number, date, enum, checklist, file reference, chart, conditional display and allowlisted pure calculations; unsupported capabilities render an actionable explanation, never a fake success.
- Verify Firestore security rules for any new persisted or shared content. Prefer on-device data first, encryption where appropriate, bounded quotas and no new server dependency without approved free-tier and operational review.
- External operations (email, order, payment, publishing, location sharing, emergency messaging, browser actions, deletion) are not permitted through generic manifests. Each requires separately reviewed connectors, per-step user confirmation and recorded outcomes. No silent background execution.
- A built-in template does not promise OS-level persistent alarms when the browser is closed, native iOS support, guaranteed zero cost, third-party API access, or access to credentials the user has not connected.
- Manifest versions need migration previews, backup, import/export safeguards, undo and deterministic rollback. Do not delete original data when changing template schema.

## Acceptance tests

1. Valid manifests render the same data semantics on Android/PWA at 320px and desktop widths.
2. Invalid/oversized manifests and unsupported action/field types fail closed without app crashes.
3. A feature created by account A never reads, appears in, or modifies account B's records, including during asynchronous switch or web cache restore.
4. Family template sharing never implies data sharing; unauthorized UID/family/member reads and writes fail in Firestore emulator.
5. Clipboard, file import, remote AI prompts and external actions expose source and consent boundaries.
6. Offline create/edit/export works for eligible L1 templates, with explicit sync status and conflict review.
7. Dry-run and transaction receipt tests prevent duplicate writes and blocked external actions.
8. Export/import, feature upgrade, uninstall, rollback and encrypted backup have integrity coverage.
9. Test free-provider routing and quota exhaustion, graceful local fallback, and no paid service usage.
10. Full exact-head tests: Node/Kotlin units, Android compile/lint and debug APK, Playwright responsive/account isolation, Firestore emulator and CodeQL, followed by device lifecycle checks.

## Extended roadmap — advanced builder and creative AI

Two complementary planning documents extend this Studio module:
- [Advanced Builder + Prebuilt Catalog](SARAH_AI_STUDIO_ADVANCED_CATALOG.md): 25 advanced no-code builder capabilities and 20 curated templates, including sketch-to-app, spreadsheet-to-app, feature debugger, automatic tests, safe schema designer, import inspector and rollbacks.
- [Creative Studio + Multimodal Assistant](SARAH_AI_CREATIVE_STUDIO_ROADMAP.md): 32 proposed visual/audio tools, 12 multimodal assistant capabilities and 20 prebuilt creative presets. Major features include safe AI Theme Builder, image creation where a genuinely free licensed generator is available, photo editing, virtual outfit try-on, background removal, hairstyle previews, image Q&A and accessible image captions.

These are **planned**, not implemented or verified. Purely local, deterministic image editing is practical before remote generative editing; text-only AI provider access must not be mistaken for image-generation access. Keep all new capabilities disabled pending PR #48 conflict reconciliation, PR #61 photo-studio review, exact-head testing and explicit release approval.

## Release sequencing

- **S0 (blocked):** complete PR #48 reconciliation, all exact-head gates and human review. Nothing in this plan is authorized to merge or deploy.
- **S1:** build strict manifest validator, renderer, synthetic preview and test fixtures behind feature flags; no Firebase schema changes by default.
- **S2:** add user-owned local storage, import/export, template versioning and audited permission UI.
- **S3:** enable limited approved L1 templates for test users, run Android/PWA privacy tests and physical account switching.
- **S4:** add safe local automation graph and reviewed connector boundaries.
- **S5:** provide shared templates and optional community catalog after moderation, impersonation/security review, licensing and abuse handling.

## Definition of done

Users can describe, generate, inspect, test, install, revise and remove a working, isolated **declarative** feature in existing SARAH AI surfaces with no arbitrary code execution, no paid service requirement and passing exact-head security/reliability tests. Native modules, live money movement, unrestricted web browsing and public template distribution are separately gated capabilities.
