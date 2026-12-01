# SARAH AI Studio — Advanced Builder and Prebuilt Catalog

Status: **planning-only**. Prepared 2026-12-02 on `planning/hark-axio-cred-parity-20261202`. Companion to `SARAH_AI_STUDIO_ROADMAP.md` and `SARAH_AI_CREATIVE_STUDIO_ROADMAP.md`. Not implemented; user requests do not bypass the blocked PR #48 integration gate. The catalog deliberately prefers **safe declarative features** over installing untrusted generated code.

## Prebuilt templates to put on the Studio home screen

Show "Start from a template" beside "Describe your feature." These are curated first-party designs, not separate duplicate apps. User can clone a template, preview it with synthetic data, customize fields, test it, install locally, or delete it. Template sharing does **not** share underlying private data.

| ID | Prebuilt suggestion | Prompt shown in app | Initial priority |
| --- | --- | --- | --- |
| PB01 | Personal expense tracker | Track expenses, categories and monthly totals | Must |
| PB02 | Credit-card due planner | Show cards, due dates and reminders, without payments | Must |
| PB03 | Household budget dashboard | Summarize approved shared costs while isolating personal records | Must |
| PB04 | Family shopping + pantry | Track shared groceries, stock and shopping requests | Must |
| PB05 | Project/task manager | Make tasks, dependencies and review checkpoints | Must |
| PB06 | Study flashcard kit | Build spaced-practice quizzes from my notes | Must |
| PB07 | Vehicle service tracker | Track mileage, repairs and insurance dates | Should |
| PB08 | Personal fitness journal | Track workouts and rest days without medical diagnosis | Should |
| PB09 | Medicine reminder journal | Record doses and stock with nonmedical reminder limitations | Should |
| PB10 | Travel organizer | Track bookings, checklists, documents and spending | Should |
| PB11 | Subscription organizer | Track renewals and user-recorded payments | Should |
| PB12 | Small-business invoice journal | Create invoices, customer notes and payment status; no live banking | Should |
| PB13 | Wedding/event planner | Guests, budget, vendors and schedule | Should |
| PB14 | Habit + focus planner | Custom streaks, timers and review notes | Should |
| PB15 | Personal reading/library tracker | Track books, categories and reading goals | Could |
| PB16 | Warranty and receipt vault | Capture warranty dates and expiry notices | Should |
| PB17 | Family chore rotator | Assign and review shared duties with scoped permissions | Should |
| PB18 | Custom analytics dashboard | Choose permitted record sources and chart types | Should |
| PB19 | Personal CV/portfolio tracker | Manage accomplishments and resume versions | Could |
| PB20 | No-code approval workflow | Create approval requests using reviewed existing permission actions | Should |

**Existing app overlap:** budgets, workouts, documents, vehicles, household, projects and more already have screens/records. Prebuilts should **reuse existing schema and actions**, not create shadow money ledgers, new health records or alternate family authorization systems.

## Twenty-five advanced user-creation features

All are requested future capabilities. "Must" refers to safety or Studio viability, not release-blocking the currently deployed Family Hub.

| ID | Feature | Priority | Acceptance boundary |
| --- | --- | --- | --- |
| AB01 | Visual Screen Builder | Should | Drag/drop approved UI blocks; responsive preview and accessibility validation |
| AB02 | Sketch-to-App | Could | Parse a user-provided sketch into a proposed schema; user reviews every component |
| AB03 | Spreadsheet-to-App | Should | CSV/XLSX preview with typed import, dedupe, rollback and ownership |
| AB04 | Document-to-Workflow | Should | User-owned document to typed reviewable workflow; never auto-execute |
| AB05 | Conversation-to-App | Should | Convert selected authorized messages into a candidate feature manifest |
| AB06 | AI Database Schema Designer | Must | Typed relationships/constraints with approved schema and migration previews |
| AB07 | AI Feature Debugger | Must | Explain schema validation failures, suggest changes and preserve prior version |
| AB08 | Automated Mini-App Test Generator | Must | Positive/negative cases, account/family switching, offline and failure tests |
| AB09 | Feature Version Comparison | Must | Deterministic manifest diffs, permissions delta, data migration preview |
| AB10 | AI Formula Assistant | Should | Restricted pure calculations; no eval, no unbounded loops |
| AB11 | Feature Dependency Map | Should | Explain affected data/templates before delete or upgrade |
| AB12 | Custom Role Designer | Should | Choose from preapproved permissions, never arbitrary Firestore roles |
| AB13 | AI Data Cleanup Assistant | Should | Preview entity merges and duplicate removals; reversible operations |
| AB14 | Custom Workflow Scheduler | Should | Approved triggers/actions, background limitations, opt-in and execution receipts |
| AB15 | AI Mini-App Documentation | Could | Auto-generated guides linked to actual UI component schema |
| AB16 | Reusable Component Builder | Should | Approved blocks and styles shared without sharing private values |
| AB17 | AI Data Relationship Viewer | Could | Visualize permitted references only; prevent cross-account joins |
| AB18 | Mini-App Accessibility Repair | Must | Contrast, screen-reader, keyboard, RTL, dynamic font sizing checks |
| AB19 | AI Feature Performance Analyzer | Should | Local storage/render/CPU quotas, no invasive telemetry |
| AB20 | Feature Permission Change Detector | Must | Fail closed on added scopes until fresh user approval |
| AB21 | Template Fork and Remix | Could | Copy template definition without data or credential inheritance |
| AB22 | Offline Feature Pack | Should | Local manifests/assets and clear offline functionality declaration |
| AB23 | Mini-App Import Inspector | Must | Trusted manifest signature/provenance where available, safe schema validation |
| AB24 | AI Onboarding Guide Creator | Could | Guided tutorials grounded in an installed template's real controls |
| AB25 | Feature Retirement Assistant | Should | Safe archival, backup/export, uninstall, retention and recovery receipts |

## Guided, no-code creation journey

- Entry choice: **Describe an idea / Start prebuilt / Import data / Remix my template**.
- AI provides a typed, bounded plan: proposed name, purpose, input fields, data scope, allowed calculations, safe renderer blocks, needed permissions and complexity.
- Live preview uses synthetic data only; never send existing household records to an external provider without explicit per-request disclosure.
- Every generated feature shows **free/available offline**, **requires an authorized AI key**, or **integration unavailable** rather than a fake button.
- A test panel shows schema validation, accessibility, offline, session switch, permission delta and rollback results before installation.
- Publish only into the personal sandbox by default. Shared family install requires separate membership/authority enforcement and user-approved sharing. No public marketplace without moderation and review.

## Implementation tiers

**Tier 0: safety framework first** — manifest validator, schema migrations, scoped data API, test harness, permission diff, review/rollback. **Tier 1:** 20 curated prebuilts, layout designer, formula assistant and simple import/conversation converters. **Tier 2:** controlled workflows and family collaboration. **Tier 3:** optional creative AI and approved connectors. This is one consolidated **test candidate** only after the PR #48 gate and exact-head CI are clear; it must consist of separately reviewable changes.

## Restrictions

- No arbitrary AI-generated native Kotlin, SQL, JavaScript, CSS injection or direct executable plugins in installed personal features.
- Never allow generated themes to override protected contrast/focus/security indicators, auth screens, system permission dialogs or emergency UI.
- Never auto-send messages, transfer money, disclose private data or install requested permissions without explicit user confirmation.
- No paid provider is required; unsupported image/video generation must display honest capability unavailability.
- Preserve existing Kotlin/Firebase stack, app ID `com.familyhub.app`, current user data and UI shell. No production changes until owner authorizes a release.
