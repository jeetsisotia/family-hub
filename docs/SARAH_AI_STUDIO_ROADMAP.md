# SARAH AI Studio: user-created features, agents and mini-apps

**Roadmap status: proposed, not implemented.** Added 2026-12-02 to the protected planning branch. SARAH AI Studio allows nontechnical users to describe a feature in plain language and receive a reviewable, schema-defined mini-app. This must not execute arbitrary model-generated code or change Android/Firebase release code at runtime.

## My Apps — mandatory in-app runtime and app library

**Non-negotiable product requirement:** any mini-app, tracker, dashboard, form, calculator, game, course, workflow or custom tool the user builds in Studio **must launch and run inside SARAH AI** from a visible **My Apps** area. A separate website, browser tab, installed APK or third-party app is **not** the default result and does not satisfy this requirement. All supported user-created apps render through the shared, vetted Android/PWA runtime.

### User journey

1. User opens **Studio → Create App** or **Templates**, describes an idea or selects a prebuilt starter.
2. AI creates a restricted, versioned feature manifest; app validates it and shows a working synthetic-data preview inside SARAH AI.
3. User tests and reviews exact data access, permissions and provider/free status, then taps **Add to My Apps**.
4. New app appears in **My Apps**, initially in the **Personal** section. Tapping its card launches the installed mini-app **within the current SARAH AI shell** with inherited navigation, back behavior, account/family selector, keyboard/screen-reader support and consistent theme.
5. User can **Open, Edit with AI, Rename, Pin to Home, Duplicate, Export Data, Change Permissions, Share Template, Archive, or Delete**. "Delete app" and "delete app data" must be separate explicit choices.
6. Shared apps appear in a distinct **Family Shared** section only after explicit membership/permission checks. Sharing an app template never silently shares data.
7. Offline-supported apps remain accessible from My Apps with an offline badge; unsupported services show clear explanations and retry options. Account switches cancel work, close data leases and clear private previews before displaying another account.

### My Apps surface and card rules

- **Discoverable entry:** prominent **My Apps** shortcut in Studio and optional Home shortcut; searchable within SARAH AI. Do not add an extra always-visible tab solely for My Apps if it crowds the existing navigation.
- **Sections:** Pinned, My Apps, Family Shared (if authorized), Drafts, Archived. Search and category filters. Empty state: **Create your first app** with the top 6 prebuilts.
- **Card:** app icon, name, one-line purpose, last-used status, **Open** action and overflow menu. Show **Offline** / **AI requires key** / **Permission needed** only when meaningful, not decorative badges.
- **Feature types:** simple apps, dashboards, trackers, family tools, educational mini-games and safe agent workflows all use the **same My Apps runtime**. Media creation and theme editing are first-party Studio tools, with saved **creative projects** in Studio and optional shortcuts in My Apps; edited image outputs go to approved user galleries/files, not installed as arbitrary executable apps.
- **In-app routing:** canonical scoped route `studio/my-apps/{manifestId}`; Android and PWA must deep-link through the SARAH AI shell, not external arbitrary URLs. Disallow untrusted external navigation by default. Add view-history/return controls.
- **Preserve data:** user-defined app record formats are versioned and scoped; updating a manifest must not erase data or expand permissions silently. Support export and restore previews.

### Runtime data/security contracts

- Bind apps to immutable owner UID and optionally approved family UID; membership and authority recheck before every privileged read/write. Use a constrained data API and audited renderer, never execute model-generated JavaScript/Kotlin, raw SQL or unconstrained HTML.
- Isolate app data from other personal apps unless an explicit approved reference is granted. Cross-app references are read-only by default; require user review to enable modifications.
- Set per-feature storage/network/CPU/notification quotas; warn before exporting data or sending content to remote AI. Protect credentials and sensitive files from generated templates.
- Only allowed component schemas can request local files/camera/mic; OS permissions use existing secure host interfaces and user initiation. No arbitrary Android permissions introduced at runtime.
- User uninstall and rollback must be idempotent; archive first by default. Retention, data deletion, export and backup controls remain auditable.

### My Apps acceptance criteria

- **MA01:** Build one offline tracker from a prebuilt, preview it, install via **Add to My Apps**, close/reopen SARAH AI, and successfully reopen it from My Apps with saved local data.
- **MA02:** Generate a custom calculator using the restricted formula engine; verify Android and PWA render the same inputs/outputs after installation.
- **MA03:** Edit a mini-app by AI prompt, compare changes, test migration and roll back while preserving original user data.
- **MA04:** On account A → B switch, neither installed apps nor private app data, cached previews or pending AI callbacks from A appear for B.
- **MA05:** Family-share only a blank template; family member receives no original owner's data unless separately authorized and protected by server rules.
- **MA06:** Reject attempts to embed arbitrary code, external auto-redirects, hidden network fetches, permission escalation and payment actions.
- **MA07:** My Apps listing, search, pin, archive, export and delete work on Android, installed PWA and offline-supported flows; tested for 320px, large fonts and screen readers.
- **MA08:** External image/AI providers unavailable or rate-limited do not block opening installed local apps, and no paid network service is silently invoked.
- **MA09:** Versioned manifests survive app upgrades and safe backup/restore without confusing owner identity.

**Implementation gate:** these are planned additions, not shipped code. Start after PR #48 reconciliation and exact-head security testing, behind off-by-default feature flags. Do not merge or deploy without explicit owner approval.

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
