# Historical ALZÉRA feature inventory (Phase A audit)

Audited 28 Nov 2026 at commit `68eba7d` (release build-126). This is an archived historical snapshot, not a current assessment of SARA AI. The code at that audit point was 158 Kotlin files, about 40,000 lines. Statuses came from reading the code and CI evidence; a screen existing was not counted as working.

> **Archive notice (30 Nov 2026):** The statuses and missing-feature lists below describe the p126 codebase only. They are not current. Subsequent work has added, among other things, chat media and group calls, per-member access and child approvals, synced AI conversations, cross-device active-family selection, an action gateway with preview/confirm/Undo, monthly forecasting, financial-health and debt-planning tools, web Insights, Family and Health views, and web chat media/calls. Use [PROGRESS.md](../PROGRESS.md) for the dated implementation history and [WEB-AND-DESKTOP.md](WEB-AND-DESKTOP.md) for current web capability and platform boundaries.


**Statuses**
- **WORKING:** implemented and verified by automated tests or emulator checks. Where a phone is still needed, the row says so.
- **PARTIAL:** exists but is incomplete against the ALZÉRA specification.
- **MISSING:** not implemented.
- **BLOCKED:** needs something outside the code: your approval, a paid service, an OAuth app registration or hardware.
- **DEFERRED:** a later phase by design.

## Part 1–2. Brand and preservation

| Capability | Status | Existing code | Notes |
|---|---|---|---|
| App identity: `com.familyhub.app`, signing SHA-256 `cb2097…576a`, Firebase `family-hub-1465f`, Google sign-in | WORKING | `app/build.gradle.kts`, `AuthRepository.kt`, CI certificate check | Must not change. The CI already fails a build signed with another key |
| ALZÉRA brand and the "FamilyHub by ALZÉRA" sub-brand | MISSING | App label "Family Hub" (`AndroidManifest.xml`) | **Needs your decision:** the trademark, domain and Play name are not verified. Plan: a configurable `Brand` object; the launcher label stays "Family Hub" until you approve |

## Part 3–5. Governance, design and navigation

| Capability | Status | Existing code | Notes |
|---|---|---|---|
| Design system (glass cards, tile brushes, typography, light and dark) | PARTIAL | `core/theme/Glass.kt`, `Theme.kt` (1,535 lines) | Used by most screens. There is no shared catalogue of empty, error and loading states, and no approval or agent-activity components |
| Navigation | WORKING (different layout) | Tabs Home, Finance, Health, Chats, Family, More; `MainNavHost.kt`; string routes in `MainActivity` | The spec proposes Home, Spaces, AI, App Hub, Automations, Profile. **Needs your decision** (big UX change) |
| Universal search | WORKING | `core/search/SearchIndex.kt`, `ui/search` (emulator checks: Netflix, by amount) | Covers records only, not connected services |
| Command bar and voice | PARTIAL | AI chat with voice (`assistant_voice`), `AppCommands.kt`, `FamilyActionsAi.kt` | There is no single global command bar |
| Activity Centre | PARTIAL | `activity` route (family activity) | There is no Approval Centre separate from AI tasks |
| Home dashboard customisation | PARTIAL | `arrange_home` (order and visibility) | No widget library |

## Part 6–7. Spaces and family governance

| Capability | Status | Existing code | Notes |
|---|---|---|---|
| Personal records ("Only me") | WORKING | `PRIVATE_FLAG`; `users/{uid}/...` (rules allow the owner only) | Record-level privacy exists. There is no "Personal Space" as a container in its own right |
| Multiple families and switching | WORKING | `FamiliesScreen`, `familyIds`, `switchActiveFamily` | There is no "Choose your family" screen with photos and search |
| Module-based sharing from Personal to selected families | MISSING | — | Needs new Firestore rules: **BLOCKED on your rules approval** |
| Roles and per-member section access (None, View, Edit) | PARTIAL | `family/Permissions.kt`, `AccessState.kt`, rules `typesFor` | The rules for this (p80+) are written and tested but **not published**: BLOCKED on your approval |
| Child profiles and parental approvals | PARTIAL | `FamilyRole.CHILD` exists | No restrictions are enforced for children beyond section access; no approval workflow |
| Admin transfer with acceptance | PARTIAL | The owner can hand over (rules: "only the Super Admin may hand over") | No acceptance step |
| Family audit trail | PARTIAL | `activity`, AI audit (`AiAudit.kt`) | |
| Family inbox, decision board, availability, care coordination | MISSING | — | Notices exist (`notices`) |
| Settlement centre | WORKING | `settle`, splitting (split-test) | |
| Emergency centre | WORKING | `safety/*`, SOS (safety-test 64) | SMS sending needs a phone |

## Part 8. Personal Life OS

| Module | Status | Notes |
|---|---|---|
| Finance (expenses, splits, budgets, goals, challenges, recurring, subscriptions, insights, reports PDF/CSV, SMS share/paste, statement import) | WORKING | ledger-test 175, import-test; no READ_SMS (CI audit) |
| Financial scenario simulation, forecasting, investment tracking | MISSING | Budget planner exists |
| Health (Health Connect, vitals, medicines, periods, food, workouts, habits, emergency info) | WORKING (Health Connect on a phone) | health-test |
| Gym (library, plans, set logger, rest timer, 1RM) | WORKING (emulator) | p94 |
| Health goals and wearables | PARTIAL or MISSING | Steps goal only |
| Tasks, chores, reminders, recurring | WORKING | reminder-test 40 |
| Projects, dependencies, delegation, focus sessions | MISSING | |
| Daily planner, meeting notes, voice notes, habits | WORKING (emulator) | p94 |
| Documents and expiry alerts | WORKING | `documents`; files stay on the phone (no paid storage) |
| Vault version history, time-limited sharing, AI extraction and Q&A | MISSING | |
| Recycle bin and restore | WORKING | Recently deleted (soft delete) |
| Calendar, birthdays, conflicts | WORKING | Planner checks "the clash is pointed out" |
| RSVP and availability | MISSING | |
| Google Calendar | PARTIAL | Read-only through the AI (needs your Cloud consent screen) |
| Shopping, orders and returns, saved products, inventory (home vault), maintenance, vehicles, meals | WORKING | Live prices: BLOCKED (no reliable free source) |
| Travel (trips, documents, budgets) | PARTIAL | `trips`, travel module; no itinerary builder |
| Memories (albums, photos, comments, reactions) | WORKING | memory-test; photos are compressed into Firestore parts (Spark) |
| Learning and career (courses, flashcards, tutoring) | MISSING | Career profile and job tracker exist (p94) |

## Part 9–12. AI, commands, agents and automation

| Capability | Status | Notes |
|---|---|---|
| Gemini, bring your own key (Keystore AES-GCM) | WORKING | `KeyVault`, `GeminiClient`, GeminiErrors tests |
| Provider interface | PARTIAL | `AiProvider` exists with only a Gemini adapter |
| OpenAI and Claude adapters | MISSING | Possible with your own keys; no backend needed |
| Router, fallback, usage and limits | PARTIAL | `AiSession` model fallback, `AiLimiter` per uid |
| Cost estimates per provider | MISSING | |
| Personal AI memory | MISSING | |
| AI debate, model lab, output workspace | MISSING | Reports to PDF/CSV exist |
| Action registry with confirm and Undo | PARTIAL | `AiActions.kt`, `FamilyActionsAi.kt`, undo of the last create |
| Agents (cab, jobs, browser) with modes and approvals | WORKING (emulator) | agent-test 53 |
| Multi-agent orchestrator and agent registry | MISSING | |
| Automation builder and event bus | MISSING | WorkManager is in use (reminders, low battery, chat) |
| Daily and weekly brief | WORKING | `weekly_brief`, planner checks |

## Part 13–15. App Hub, plugins and knowledge

| Capability | Status | Notes |
|---|---|---|
| Gmail, Drive, Calendar read-only | PARTIAL | `GoogleLinks.kt`: read-only scopes, tokens in memory. **Needs your Google Cloud consent screen** |
| Write scopes (create a calendar event, save to Drive) | MISSING | Needs separately authorised scopes and your consent-screen update |
| Microsoft 365, Notion, Trello, Slack | BLOCKED | Each needs an OAuth app registration by you (Azure, Notion and so on) and its client IDs |
| Service launcher (55 services) | WORKING | p94 |
| Plugin registry and SDK | MISSING | Only declarative plugins are possible (Android/Play rules forbid downloading code) |
| Knowledge vault, graph and semantic search | MISSING | Search is keyword-based |
| Research studio with citations | PARTIAL | The AI chat with web search (Gemini grounding) cites sources |
| Universal capture (Share intent) | PARTIAL | Text share is used for bank SMS only; links, images and PDFs are not handled |

## Part 16–20. Communication, browser, voice, smart living and identity

| Capability | Status | Notes |
|---|---|---|
| Chat: replies, reactions, edit, delete, pin, star, archive, mute, drafts, typing, read receipts, polls, attachments, mentions | WORKING (rules for typing and attachments not published) | chat-test; publishing the rules is BLOCKED on you |
| Disappearing messages, stickers, GIFs, live location in chat | MISSING or PARTIAL | Live location exists in Safety |
| One-to-one and group calls (WebRTC, free STUN) | WORKING (build) / phone needed | No TURN server: calls can fail behind strict NATs (BLOCKED: paid) |
| Browser and browser agent | WORKING (emulator) | p94 |
| Voice: speech-to-text and read-aloud | PARTIAL | Voice input to the AI exists |
| Meeting transcription | MISSING | On-device speech recognition only; consent needed |
| Smart living | PARTIAL | Launcher plus honest status; no device APIs |
| Identity vault, renewals, government links | PARTIAL | Documents, ID numbers (private), service links |
| Digital continuity and trusted contacts | MISSING | Emergency contacts exist |

## Part 23–28. Security, backup, multi-device and cost

| Capability | Status | Notes |
|---|---|---|
| Central permission engine | PARTIAL | `Permissions.kt`, Firestore rules and the agent rules are separate pieces; no single gateway |
| App lock (fingerprint) | WORKING | `core/security/AppLock.kt` |
| Privacy centre, device trust, global emergency stop | MISSING | |
| Backup and restore, server-checked | WORKING (phone checks pending) | `DataToolsScreen.kt` |
| Offline cache and sync status | WORKING | Firestore persistent cache, `SyncStatus.kt` (sync-test) |
| Update checker | WORKING | update-test |
| Android 9 | WORKING | CI android9-check |
| Hindi UI | MISSING | Only the AI understands Hinglish |
| Multi-device and web | DEFERRED | |


## Update after bundle p98 (ALZÉRA phases B–G, 28–29 Nov 2026)

| Capability | Now | Where |
|---|---|---|
| Brand | **Done (code):** launcher name ALZÉRA; "FamilyHub by ALZÉRA" on Login and in Spaces; tagline. Application id, signing key and Firebase project unchanged | `core/brand/Brand.kt`, manifest, Login, intro |
| Navigation | **Done (code):** Home · Spaces · AI · App Hub · Automations · Profile. Finance, Health, Chats, Family and All modules open from Spaces (Back returns to Spaces) | `MainNavHost.kt` (PrimaryTab), `MainActivity.kt` |
| Personal and Family Spaces | **PARTIAL:** Spaces screen with both spaces; "Choose your family" still uses the Families screen | `ui/platform/PlatformScreens.kt` |
| Personal-to-Family sharing | **Built, BLOCKED on publishing the rules:** sections switched on per family, copies in `families/{f}/shared`, "Keep only me" per record, copies removed when sharing is turned off | `ui/platform/SpaceScreens.kt` (ShareSync), rules |
| Children and guardians | **Built, BLOCKED on publishing the rules:** child flag and guardians set by admins; children's purchases, payments, outside actions and changes outside Tasks, Chat and Health go to `families/{f}/approvals`; nobody approves their own request; a child never approves | `ChildrenScreen`, `FamilyApprovals`, rules |
| Permission engine | **Done, tested (platform-test):** one decision for UI, AI, agents, automations and plugins; mirrors `Permissions.kt` and the rules | `core/platform/PlatformLogic.kt` |
| Action gateway | **Done, tested:** an approval is tied to the exact action and expires after 10 minutes | `Gateway` |
| Event bus and audit log | **Done:** every successful save is published; the audit log of AI, agents, automations and connectors is shown in the Privacy centre | `core/platform/Platform.kt` |
| Emergency stop | **Done, tested:** pauses agents, automations and outside actions | Privacy centre |
| Privacy centre | **Done:** connections, where data lives, activity | `PrivacyCentreScreen` |
| Approvals centre | **Done:** agent steps, automation runs and family requests | `ApprovalsScreen` |
| Automations | **Done, tested:** builder (triggers due soon, overdue, record saved, daily; actions notify, reminder, task, day focus), 7 templates, ask-first, duplicate prevention, 20 runs an hour, no loops. Runs while the app is open | `AutomationsScreen`, `AutomationEngine` |
| OpenAI and Anthropic, bring your own key | **Done (code), needs your keys:** Keystore slots per provider; router Manual, Preferred with fallback, Auto by price; reply labelled with provider and model; editable prices and monthly estimate; consent before family data goes to OpenAI or Claude | `core/ai/Providers.kt`, `AiProvidersScreen` |
| Google write | **Done (code):** add an event to Google Calendar (`calendar.events`) and save a Family Hub file to Drive (`drive.file`), each confirmed. Needs the scopes added to your Google Cloud consent screen | `core/connectors/Connectors.kt`, `ConnectorsScreen` |
| Microsoft 365 | **Done (code), needs your Azure client id:** OAuth with PKCE, no secret; read Outlook mail, the calendar for the next 7 days and recent OneDrive files | `MicrosoftLink`, `OAuthRedirectActivity` |
| Notion, Slack | **BLOCKED:** their sign-in needs a client secret on a server (paid backend) | — |
| Backup privacy | **Fixed:** browser history, agent tasks, audit log and Family Hub files are kept out of Android cloud backup | `backup_rules.xml`, `data_extraction_rules.xml` |


## Update after bundle p99 (ALZÉRA phases E–J)

| Capability | Now | Where |
|---|---|---|
| AI memory | **Done (code):** only what you add; Personal or per family; edit, pause, delete, export; on this phone, out of backups | `AiMemoryScreen`, `AiMemory` |
| Model lab and second opinion | **Done (code), needs 2+ provider keys:** same question to the connected providers after you confirm; shows answer, time, tokens and estimated cost; no family data | `ModelLabScreen` |
| Plugin registry | **Done:** 10 declarative built-in plugins (connectors, AI providers, agents, automations) with permissions, network hosts, sections and cost; turning one off stops it everywhere | `core/platform/Plugins.kt`, `PluginsScreen` |
| Multi-agent trip planner | **Done (code), tested:** travel, calendar, finance and document agents on one task; the saves wait for approval in Approval mode; you book on the site; booked only after you confirm | `AgentLogic.tripSteps`, `TripAgentScreen` |
| Family command centre | **Done:** members, today, open tasks, due this week, requests, decisions, inbox | `CommandCentreScreen` |
| Family inbox | **Done:** due bills and renewals, notices, requests, invitations and shared items | `FamilyInboxScreen` |
| Decision board | **Done, tested:** proposals with options, one vote per member, a tie is not a decision, the creator or an admin records the result | `DecisionsScreen`, `Decisions` |
| Projects | **Done:** status, priority, owner, deadline with reminder, dependencies, steps | `ProjectsModule` |
| Flashcards and learning | **Done, tested:** decks and study with Leitner boxes (1, 3, 7, 14, 30 days) | `FlashcardsModule`, `StudyScreen`, `Learning` |
| Knowledge vault | **Done:** notes, links, research, files (files stay on the phone); searchable | `KnowledgeModule` |
| Research studio | **Done (code):** asks for sources and disagreements, never invents citations; web search with Gemini when you allow it; save to the vault | `ResearchScreen` |
| Universal capture | **Done (code):** "Save to ALZÉRA" share target for text, links, pictures and PDFs (up to 20 MB); filed from Captured | `CaptureActivity`, `CaptureInboxScreen` |
| Family availability, care coordination, digital twin, knowledge graph, wearables | **DEFERRED** | — |
