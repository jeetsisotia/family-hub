# SARAH AI — Unified Product Roadmap & Simple User Experience

**Planning-only, 2026-12-02.** This document is the coordination and navigation plan across the existing Kotlin/Compose Android and Firebase/PWA project, not an implementation claim. PR #48 is presently draft and unmergeable; no integration until exact-head release gates pass. Existing Android ID `com.familyhub.app`, Firebase project, auth, user records, app shell and design remain unchanged.

## Product direction

Help users **do useful things in one or two taps**, with an optional natural-language request. SARAH AI should feel like one coherent personal/family operating system, not dozens of duplicate apps or an overwhelming dashboard. Curate capabilities from Hark-inspired AI, Axio/CRED-inspired finances, existing Family Hub modules, creator tools and local-first media. Third-party app names are inspiration, not product branding or functionality guarantees.

## Navigation — four primary destinations, all other destinations nested

1. **Home**: personal briefing, pinned actions, recent activity, reminders and personalized prebuilt suggestion cards. Keep existing brand/greeting/space/family controls accessible and do not replace navigation wholesale.
2. **Ask SARAH**: text/voice assistant; optional attachment picker and explicit context/provider disclosure. Action previews, grounded citations and handoff to existing tools.
3. **My Life**: Finance, Health, Family, Study, Travel, Documents, Home/Vehicle/Pets, and related existing records as searchable category tiles.
4. **Studio**: Create, Edit, Templates and My Creations; AI Mini-App Builder, Theme Builder, Creative Image/Photo tools and approved automation recipes.
5. **Trust & Settings** stays directly reachable from the shell for account/privacy, permissions, device status, data export, key vault, provider cost restrictions, and recovery. This is a utility destination rather than a fifth mandatory navigation tab.

Keep the existing UI and routes; this is a prospective information architecture for incremental review, not permission to erase current layout.

## My Apps — all user-built apps stay inside SARAH AI

**Required:** when users create an app with Studio, they tap **Add to My Apps** and then launch it within SARAH AI, not through a separate website, browser tab or installed APK. **My Apps** lives inside Studio and is accessible from Home. The list contains Pinned, My Apps, Family Shared (authorized only), Drafts and Archived, with search and simple per-app menus: Open, Edit with AI, Rename, Pin, Duplicate, Change Permissions, Export, Archive and Delete. Preview, install, ongoing use and upgrades remain in the existing Android/PWA app shell.

The full implementation contract and MA01–MA09 acceptance checks are in [SARAH AI Studio roadmap — My Apps](SARAH_AI_STUDIO_ROADMAP.md#my-apps--mandatory-in-app-runtime-and-app-library). User-created apps use schema-defined safe renderers, account/family isolation, explicit ownership, versioned local data, tested backups, opt-in sharing, no arbitrary executable generated code, and no unapproved provider calls. Photo/theme outputs are **Studio creative projects**, optionally pinnable as My Apps shortcuts, not installed external programs.

This is planned UX and architecture, not implemented yet. Current PR #48 gate remains mandatory.

## Visual Intelligence Suite and prebuilt capture/edit flows

The uploaded [Visual Intelligence Blueprint Integration](SARAH_AI_VISUAL_INTELLIGENCE_BLUEPRINT_INTEGRATION.md) is included in Studio as **AI Image Studio**, **AI Video Studio** and flagship **AI Camera Pro**. Confirmed product choices are **free-only**, **AI Auto + Professional Manual**, **inside the current SARAH AI app**, reuse existing photo picker/assistant, and preserve original media. Visible starter cards include **Take a Great Photo**, **Make My Photo Better**, **Change My Outfit** (only if supported free model), **Make a Short Reel**, **Remove Background**, **Scan Document**, **Blur Private Details**, **Best Shot Picker**, and **Design My App Theme**. All workflows stay within SARAH AI under Studio/Creative Projects; users may pin shortcuts into My Apps. No independent APK or external editor is required for supported local tools. Provider-dependent effects must show unavailable honestly. Physical-camera/hardware and integration gates remain required.

## First-screen Studio experience

- Top: **What would you like to create?** prompt with voice (when supported), import and start-from-template options.
- Suggested chips: **Make an app**, **Create an image**, **Edit my photo**, **Change my outfit**, **Design my theme**, **Build a dashboard**, **Make an automation**, **Create a poster**, **Analyze a document**.
- **Top prebuilts** card grid (not an endless list), 4–6 on screen and "See all": Expense Dashboard, Credit Card Due Planner, Vehicle Manager, Family Checklist, Photo Background Remover, Outfit Change, Custom Theme, Study Quiz, Event Invitation, Workflow Checklist, Personal Tracker, Travel Planner.
- Each card shows an example result, whether it works **Offline**, **Free AI key required** or **Unavailable on device**, and data/permission scope; no false "free" badge without verification.
- Each creative action uses **Upload/Describe → Before/After or Mock Preview → Review data/provider/permissions → Generate/Apply → Undo/Save Copy/Export**.
- Each mini-app uses **Describe/Prebuilt → Draft structured schema → Synthetic Preview → Run Tests → Approve permissions → Install privately**; data sharing, publication and real-world actions require separate review.
- Existing features should be linked as reusable templates, not duplicated as new shadow data collections.

## Priority and initial default set

### MUST — trust, usable baseline, easy access
- Finish PR #48 reconciliation, security ownership and release checks before any integration.
- Protected, account-scoped feature manifest validator; schema size caps; local sandbox renderer; versioned migrations; deterministic test harness; import inspector; fail-closed capability permissions.
- Easy creation prompt, accessible preview, prebuilt suggestion cards, user-visible cost/provider eligibility and undo/rollback.
- Local photo controls (crop, rotate, exposure, color, blur, undo), privacy blur, before/after, and deterministic image editing where supported; preserve original. Reuse PR #61 work after review.
- AI Theme Builder with **approved token-only styling**: Light/Dark/AMOLED, accents, fonts, radius, spacing, reduced motion, accessible contrast, preview and restore defaults; protected security/permission UI may not be restyled.
- Existing free-only AI provider routing, account isolation, Firebase auth, signing, user records and no unauthorized actions.
- Clear unavailable states for image generation, try-on, voice and live integration if verified free APIs/device models do not exist.

### SHOULD — differentiated daily value
- User-created trackers, calculators, forms, dashboards, custom layout and safe formulas; workbook/CSV-to-mini-app import with review.
- Conversational photo editor, object/background removal, photo enhancement, overlays, outfit color/style try-on with opt-in and output marked visualization, not fit guarantee.
- Poster, invitation, collage, logo/icon and sticker creators from approved assets and layouts.
- Multi-file assistant with authorized notes/PDF/image understanding, voice-to-task, meeting-to-project drafts, research with sources and reusable agent recipes.
- Axio/CRED finance insights: statement reconciliation, credit-card due planner, refund monitoring and bill-dispute evidence builder; no live payments or credit-bureau claims.
- User-scoped automation dry run, workflow replay, permissions diff, local notification rules and reviewable approval steps.

### COULD — device/provider-dependent extensions
- Photo restoration, advanced masked inpainting, generative text-to-image and style variants, virtual outfit replacement, hairstyle preview, AI video generation and voice narration, after maintenance/licensing/free-quota/device audits.
- Template sharing marketplace/community catalog only after security, content review and abuse moderation.
- Optional in-app website/course/game builders as *declarative supported outputs*; no dynamic arbitrary code installs.
- Public integrations, regulated finance products and cloud computer services only with separately approved secure and sustainable infrastructure.

## Suggested prebuilt entry points (exact labels and starter outcomes)

| Starter card | Default output | Source/ownership |
| --- | --- | --- |
| Create an Image | Original artwork request with clear provider availability | User text; opt-in image API |
| Edit My Photo | Non-destructive photo adjustment and preview | User selected local image |
| Change My Outfit | User photo + garment/style reference, consent review | Private photo; optional authorized model |
| Change Background | Local background removal or approved replacement | User selected photo |
| Design My Theme | Theme token editor and preview across Home/Studio | Local preferences |
| Make a Poster | Editable typography and asset layers with export | User assets or licensed templates |
| Build a Tracker | Typed fields + local searchable data list | Private per-account storage |
| Create a Finance Dashboard | Reuse existing permitted finance records | Read-only default |
| Family Planner | Reuse family tasks and role gates | Family consent |
| Credit Card Bills | Reuse existing card ledger and reminders | Read-only personal |
| Study Quiz | Create flashcards from user-owned notes | Local/user-approved content |
| Travel Checklist | Tasks, schedule, document reference | Personal/family scope selection |
| Analyze Document | OCR/structured extraction with verification | Local or opt-in provider |
| Make an Automation | Scoped trigger/action preview + dry run | Explicit, revocable approval |
| Create a Mini-App | Strict manifest and sandbox preview | Local definition, owner-only |
| Theme Remix | Clone a reviewed palette; preserve safety cues | Local theme tokens |

## User-friendliness requirements

- Keep categories compact, easy to scan and searchable. Do not add 100 permanent bottom navigation tabs.
- One clear primary action per screen; progressive disclosure of advanced settings; large touch targets, keyboard/screen-reader and Hindi/English consideration.
- Preserve drafts locally when navigating away or connectivity drops; show explicit status, errors and retry. Do not claim background processing if not actually running.
- Short, understandable privacy explanations: **what data**, **where processed**, **which account**, **who can see it**, **whether it costs money**, **how to undo/delete**.
- Show synthetic samples on prebuilt previews; no real financial, health, family or photo data before explicit permission.
- No misleading loading/empty UI, no opaque broken links, no false completed action, no mock payment/AI generation outputs presented as real.
- Every AI output editable before being saved; sensible blank starting point if AI is unavailable.
- Retain current SARAH branding, premium existing design, fixed page controls, account/family selectors and accessible responsive constraints.

## Architecture and cost decisions

- Implement safe mini-apps as validated JSON manifests rendering audited Kotlin/PWA components. No arbitrary JS, raw SQL, CSS injection, remote code plugins or direct Firebase/admin scope.
- User-created features are disabled by default until current account/family/scope/lease checks and full regression tests pass. Every share is separate from template creation; private data never follows template cloning.
- Free-only policy: existing approved Gemini/Groq/OpenRouter text routes require key-level confirmation and quotas. Text-generation access **does not provide** image generation. Opt-in generative image or virtual try-on requires a separate verified free licensed API or on-device model; if unavailable leave disabled with honest explanation.
- Prefer local image operation stack and original files; cap file size, GPU/RAM/heat/network requests. Clear old account previews on switch, cancel pending jobs.
- Existing finance and family records are canonical: reuse, don't clone databases. Approval/transaction receipts must be idempotent and owner-scoped.
- Test against 320px Android/PWA and desktop, network offline, device low memory, account switches, Firestore denials, Android compile/lint/APK, code scan and actual installed device interactions. No production data writes, paid SDKs or silent background access.

## Planning source-of-truth and de-duplication

- [Nine-module blueprint gap audit](ZERO_COST_BLUEPRINT_GAP_AUDIT.md) lives currently in draft PR #64; review and reconcile before integration.
- [Hark/Axio/CRED expansion](HARK_AXIO_CRED_EXPANSION_PLAN.md) defines financial/assistant requirements and high-impact restrictions.
- [AI Studio core](SARAH_AI_STUDIO_ROADMAP.md) defines declarative mini-app creation and acceptance tests.
- [AI Studio advanced + 20 prebuilts](SARAH_AI_STUDIO_ADVANCED_CATALOG.md) defines advanced builder features and curated templates.
- [Creative Studio](SARAH_AI_CREATIVE_STUDIO_ROADMAP.md) defines themes, image generation, photo editing, outfits, video and multimodal boundaries.
- [Additional feature backlog](ADDITIONAL_FEATURE_BACKLOG.md) contains lifestyle extensions.
- **Feature inventory on PR #48** is `docs/WEB_FEATURE_COVERAGE.json`; reconcile status with actual current source before claiming missing or done.

## Delivery gates

1. **G0: blocked** until draft PR #48 source conflicts are reconciled and exact-head Android, unit, Firestore, browser/isolation and security gates pass. Draft PR #61 photo work and #64 HIIT work must not be overwritten.
2. **G1: build planning integration matrix**: map starter cards to existing features, flag gaps, confirm license/quota/device feasibility.
3. **G2: implement trust and UX substrate in small commits**: schema validator, preview, permission review, local renderer, template catalog, safe theme tokens and local photo operations behind off-by-default flags.
4. **G3: integrate optional generative experiences** only after provider license/free-tier feasibility and explicit privacy approval; don't invent a capable endpoint.
5. **G4: exact-head combined CI**, physical device/PWA checks, acceptance sign-off, one staged candidate.
6. **G5: owner approval before merge, deployment or APK publication**.

The user has authorized **planning and prioritization**. This document does not authorize bypassing the gates or live service/payments/production changes.
