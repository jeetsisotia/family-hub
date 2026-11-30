# SARAH AI Personal OS — Architecture and Delivery Blueprint

**Purpose:** Adapt the Hark Pro-style personal AI OS concept to the existing SARAH AI Android + web application. This is a target architecture and implementation plan, not a claim that every capability is already available.

**Constraints:** Android-first; preserve the existing application ID, signing identity, Firebase paths and existing user data; free-first/no mandatory paid infrastructure; user-owned AI provider keys only; no duplicate implementations; approval before external or irreversible side effects.

## 1. Product experience

The long-term experience has three primary work surfaces:

- **Home:** personal dashboard, proactive Action Cards, pinned panels, recent activity and approvals.
- **Chat:** continuous assistant conversations, task planning, tools, agent activity and final artifacts.
- **Projects:** isolated workspaces for goals such as job hunting, travel, home moves and research. Each project owns its task list, files/artifacts, notes, decisions and scoped conversations.

This is an evolution of the current navigation, not an instruction to replace working Finance, Health, Chats, Family and More screens in one risky migration. Add entry points incrementally and retain existing routes/data.

## 2. Current repository baseline (verified from code and existing docs)

| Capability | Current state | Integration decision |
|---|---|---|
| Android app + web/PWA | Existing Android app and GitHub Pages PWA share Firebase account/family records | Keep both; Android is the first execution surface |
| AI chat and provider adapters | Universal AI chat, provider routing and user-owned keys exist | Extend the current orchestrator; do not add a second chat stack |
| AI memory | Existing local memory; current PR #14 adds encrypted, account-scoped storage and legacy migration | Complete and verify PR #14 before broadening memory |
| Agents | Agent logic/store, task execution and approval modes exist | Extend existing AgentLogic/AgentStore |
| Browser agent | In-app browser, page reading and form assistance exist; sensitive fields and final actions are guarded | Make the agent discoverable and add robust task planning |
| Plugins/tools | Declarative plugin registry and permission controls exist | Add connector/MCP adapters through the registry; no downloaded executable plugins |
| Action safety | Action preview/confirm/Undo and emergency stop exist in the platform | Generalise through one ActionGateway |
| Background jobs | WorkManager-based jobs exist | Use for scheduled/periodic work within Android OS limits |
| Projects | No full isolated Projects workspace documented as implemented | New capability; keep separate from active family scope |
| Proactive Action Cards | Partial activity/reminder surfaces, not a general event-to-action recommendation engine | New event pipeline and feedback model |
| Generative panels | Home customisation exists, but no saved prompt-generated component panels | New declarative panel builder |
| Cloud computer / 6 parallel sessions | Not present | Deferred; not feasible as a free-only Android feature |

## 3. Target architecture

```
Android Compose / Web PWA
  Home | Chat | Projects | existing Finance / Health / Family / Chats
             |
             v
     Personal OS experience layer
  Dashboard + Action Cards + Panel Host + Project Workspace
             |
             v
       SARAH AI Orchestrator
  Intent Router -> Planner -> Tool/Agent selection -> Context manager
             |
     +-------+-----------+----------------+
     |                   |                |
     v                   v                v
 Tool/MCP Registry   Browser Agent   Background Event Engine
 API fast path       local WebView   WorkManager + listeners
     |                   |                |
     +-------------------+----------------+
                         |
                 ActionGateway
       permission -> preview -> approval -> execute
                  -> audit -> undo
                         |
       Existing repositories / Firebase / local stores
                         |
       Encrypted KeyVault + scoped AI memory + projects
```

### Core services

1. **SpaceContext:** explicitly resolves Personal, selected Family and Project scopes. A project is not automatically a family space. Every read/write includes an owner and scope.
2. **PermissionEngine:** a single client-side decision API that mirrors Firestore rules. Firestore rules remain the actual security boundary.
3. **ActionGateway:** all writes and external side effects pass through permission checks, preview, approval policy, execution, audit and Undo where possible. Re-check permission immediately before execution.
4. **AiOrchestrator:** routes supported requests to deterministic local logic first, then enabled free-tier/user-key providers, then approved tools or agents. Enforce per-user limits and disclose provider/data use.
5. **ToolRegistry / ConnectorRegistry:** declarative capability metadata, input schema, permission requirements, data scope, cost tier and approval class. No downloaded code.
6. **EventBus + EventStore:** typed app events with idempotency keys; a persisted outbox feeds WorkManager. Events are generated only from data sources the user has connected and authorised.
7. **AuditLog:** records action type, scope, time, approval decision and outcome. Never log credentials, OTPs, card data or raw tokens.

## 4. Handoff and browser agent

### Free-first implementation

- Keep the existing on-device Android WebView and BrowserAgentPanel as the first execution environment.
- Provide a persistent, visible **AI Agent** launcher while browsing. Tapping opens a task prompt and creates a plan for the current page or a web search.
- The agent can read visible page text, identify ordinary form fields, fill non-sensitive fields and pause for review.
- Search-and-compare may use multiple ordinary browser tabs sequentially. Do not claim six concurrent cloud browser sessions.
- The user can stop, edit the task or take over at any time.
- Stream local progress events (observing, planning, filling, waiting for approval, complete) into the chat/task panel.

### Hard boundaries

- Never read, infer, store or fill passwords, OTPs, CVVs, full payment-card details or recovery codes.
- Stop for CAPTCHA, authentication challenges and account recovery; hand control to the user.
- Require explicit, fresh confirmation before Apply/Submit/Send/Book/Buy/Pay/Cancel/Sign or any irreversible external action.
- A confirmation applies only to the exact previewed action. If the page, recipient, amount or payload changes, ask again.
- Do not bypass website access controls or service-specific safeguards.

### Deferred cloud handoff

A remote VM/container, arbitrary browser control, terminal and live remote-screen streaming require a trusted backend, isolation, abuse controls and ongoing infrastructure cost. This is outside the no-paid-infrastructure baseline. Consider only as an optional future service with explicit consent and a documented security review; never place cloud credentials in the APK.

## 5. Proactive event engine and Action Cards

### Event sources (opt-in only)

- Existing app records: reminders, calendar events, tasks, subscriptions, budgets, travel records and user-entered documents/expiry dates.
- Connected Google/Microsoft services only after OAuth consent and only for scopes that are actually configured.
- Local Android notifications and permitted device events where Android grants access.

Do not claim continuous Gmail/Outlook/Slack/financial-feed monitoring until a working, authorised connector exists. Firebase Spark has no trusted Cloud Functions backend; closed-app delivery is limited. Use WorkManager for best-effort periodic processing and explain its scheduling limits.

### Event pipeline

1. Source adapter emits a typed event with source, owner, scope, timestamp and permissions.
2. Deduplicate and persist event using an idempotency key.
3. Rule-based filters identify deterministic opportunities (due date, amount threshold, missing trip detail).
4. AI classification may rank/summarise eligible events; send the minimum necessary context to the selected provider.
5. Create an Action Card with evidence, suggested next step, risk level, expiry and available actions.
6. User accepts, edits, dismisses or snoozes. Dismissal updates a local preference signal; it must not silently suppress critical safety/financial alerts.
7. Accepted actions route through ActionGateway and its approval checkpoints.

### Action Card states

`NEW -> PRESENTED -> ACCEPTED | DISMISSED | SNOOZED | EXPIRED`

Accepted actions continue through `PREVIEW -> AWAITING_APPROVAL -> RUNNING -> SUCCEEDED | FAILED | CANCELLED`. Keep an immutable audit record of approval and outcome.

## 6. Generative micro-apps / dashboard panels

- User describes a panel in natural language.
- AI maps the request to a strict JSON-like declarative schema from an allow-listed component library: metric, chart, progress, list, calendar, status, text, action and link.
- Data sources are registered connectors with explicit read permissions and typed fields.
- Validate schema, source permissions, query cost and action safety before rendering.
- Render using native Compose components on Android and a compatible web component renderer; do not compile or execute generated Kotlin/JavaScript.
- Save panel definition, owner, scope, version and layout in the user's dashboard configuration.
- User can inspect, edit, duplicate, export or delete a panel. Panels never gain write permissions merely because they are displayed.

Initial free-tier panels should use existing app data (monthly spend, upcoming reminders, tasks, savings goal, workouts) and local calculations.

## 7. Memory and Projects

### Memory tiers

- **Global personal memory:** user-approved preferences and stable facts, encrypted at rest and isolated by authenticated UID. User can inspect, correct, pause and request deletion.
- **Conversation memory:** thread history with retention and archive/delete controls.
- **Project memory:** project-specific decisions, files and task context; excluded from unrelated chats unless the user explicitly shares it.
- **Family context:** only the selected family's permitted records; never merge another family's or another member's private data into personal memory.

Memory retrieval must filter by UID, space, project and permissions before prompt assembly. Avoid treating inferred or sensitive facts as permanent memory without consent. Deletion must remove derived indexes/caches as well as source records where applicable.

### Project workspace model

A project has `projectId`, owner UID, title, goal, status, created/updated timestamps, member ACL, task references, artifact references, scoped conversation IDs and memory references. Start with owner-only projects; add sharing only after Firestore rules are written and emulator-tested.

Suggested initial projects: Job Search, Trip Planning, Home Projects, Research and Learning. Existing tasks/documents remain where they are; projects reference them rather than duplicate them.

## 8. Vault and human-in-the-loop security

- Reuse Android Keystore-backed KeyVault for user-owned provider keys and encrypted local memory.
- Do not market the existing KeyVault as a zero-knowledge credential vault. End-to-end/zero-knowledge secret injection into a remote browser is not implemented.
- Never store website passwords, session cookies or payment-card credentials in project memory, chat history, Firebase documents or model context.
- If a future credential vault is designed, it needs a separate threat model, hardware-backed key strategy where available, export/recovery policy, biometric unlock, per-site origin binding, rotation and independent security review.
- All high-impact side effects require human approval; no approval may be inferred from a prior action or broad task prompt.

## 9. Data model proposal

Use existing Firebase paths where possible. Proposed new paths require rules and emulator tests before use:

| Entity | Proposed location | Access |
|---|---|---|
| Project metadata | `users/{uid}/projects/{projectId}` | Owner only initially |
| Project tasks | `users/{uid}/projects/{projectId}/tasks/{taskId}` | Project ACL |
| Project artifacts | `users/{uid}/projects/{projectId}/artifacts/{artifactId}` | Project ACL; file bytes local-first |
| Project conversations | `users/{uid}/projects/{projectId}/threads/{threadId}` | Project ACL |
| Event outbox | Local Room/SQLite first | App owner only |
| Action card state | Local first; sync only if cross-device UX requires it | Owner + explicit scope |
| Panel definitions | Existing user settings path or `users/{uid}/panels/{panelId}` after rules review | Owner only |
| Connector grants | Local encrypted store; server metadata contains no secrets | Owner only |
| Action audit | Local append-only record; family audit only where permitted | Scoped readers |

Do not introduce new Firestore collections until corresponding allow/deny rules and emulator tests exist. Do not put OAuth client secrets or provider API keys in Firestore.

## 10. Delivery phases

### Phase 0 — Stabilise the current foundation
- Complete PR #14 encrypted memory/account isolation and free-only provider routing.
- Verify CI and test legacy memory migration on a real device.
- Keep release workflow separate from pull-request validation.

### Phase 1 — Advanced assistant task planner
- Intent classification: answer, create/update record, research, browser task, project task.
- Explicit task plan with ordered steps, dependencies, expected tools and approval gates.
- Reuse AgentLogic, AgentStore, AiOrchestrator and ActionGateway.
- Add resumable task state, cancel/retry and clear progress messages.
- Unit tests for permission, scope, failure recovery and approval transitions.

### Phase 2 — Browser agent experience
- Visible launcher, task prompt, plan preview and live local progress.
- Page read and ordinary field fill with user takeover.
- Job-search workflow: search, shortlist, profile-fit explanation, user selects job, prepare application, ask for missing answers, review each field, stop before final submission until user confirms.
- Test with mock pages and WebView instrumentation; never submit real applications in tests.

### Phase 3 — Projects
- Owner-only project workspace, tasks, artifacts, scoped threads and project memory.
- Search and cross-link existing records without copying them.
- Add rules/emulator tests before project sharing.

### Phase 4 — Action Cards and event engine
- Start with deterministic local app events.
- Add opt-in OAuth event sources only after consent-screen and connector verification.
- WorkManager outbox, deduplication, snooze/dismiss feedback and audit.
- No claim of instant push while app is closed on Firebase Spark.

### Phase 5 — Generative panels
- Strict declarative component schema and allow-listed renderers.
- Start with local SARAH AI data and read-only sources.
- Validate persistence, schema migrations and scope isolation.

### Phase 6 — Optional hosted handoff
- Separate opt-in service only if budget and infrastructure change.
- Security review, per-task ephemeral environment, browser isolation, quotas, audit, data deletion and emergency stop required before launch.

## 11. Acceptance criteria

- Existing app data, package ID, signing and current screens remain compatible.
- No duplicate chat, agent, browser, memory or action-gateway subsystem.
- Every task is scoped to the correct UID, family and project.
- A user can see what the agent plans, what it is doing, what it changed and what requires approval.
- The agent can be paused/cancelled and safely resume after recoverable failures.
- No final external side effect occurs without a fresh explicit confirmation.
- Free-only mode never routes to a paid provider; usage limits and unavailable services are reported honestly.
- Every new Firestore path has allow/deny rules and emulator coverage before use.
- CI compiles standard and SMS variants and runs relevant unit suites; real-device checks are separately recorded.
- No fake integrations, fake success states or unverified claims.

**Immediate next step:** finish and verify Phase 0; then implement Phase 1 task planning and Phase 2 browser-agent UX on top of the existing SARAH AI code.
