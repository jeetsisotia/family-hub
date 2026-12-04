# SARAH AI Personal OS — Product & Technical Blueprint

**Status:** proposed target architecture, aligned to the current Android-first repository  
**Principles:** free-first, privacy-first, incremental delivery, reuse existing code, explicit user approval  
**Repository:** `jeetsisotia/family-hub`

This blueprint translates the Hark Pro-style product specification into an implementable plan for SARAH AI. It is not a proposal to replace the existing Android application with a new cloud stack.

## 1. Product direction

SARAH AI evolves from a family utility app with an assistant into a personal AI operating system with three primary surfaces:

1. **Home / Command Centre** — assistant entry point, current tasks, actionable cards, and user-created panels.
2. **Chat / Live Work** — continuous conversational work surface with task progress, approvals, browser handoff, and generated artifacts.
3. **Projects / Workspaces** — isolated context, files, tasks, instructions, and memory for longer-running initiatives.

Existing Finance, Health, Family, Documents, Reminders, Browser and other app modules remain available. The new surfaces should compose existing capabilities rather than duplicate them.

### Product invariants

- Free-only provider routing is the default. Never silently route to a paid provider.
- No API keys, passwords, OTPs, payment card numbers or session secrets in model prompts, logs, analytics or task history.
- No arbitrary model-generated executable code in the app.
- No irreversible external action without a fresh, explicit user approval.
- Server security rules remain authoritative for shared data; client-side checks improve UX but are not a security boundary.
- Personal and family scopes are distinct. A project may inherit only explicitly permitted read-only personal preferences.
- Be honest about Android background limits, connector availability and whether an action actually completed.
- Existing application ID, signing identity, Firebase project and data paths are preserved.

## 2. Current stack and target choices

| Layer | Current repository | Target decision |
|---|---|---|
| Android UI | Kotlin, Jetpack Compose, Material 3 | Keep; add Home/Chat/Projects composition |
| Web | Existing PWA | Keep aligned feature subset; no forced rewrite |
| Identity | Firebase Auth, Google sign-in | Keep |
| Shared sync | Cloud Firestore + security rules | Keep; add versioned collections only after rules tests |
| Local structured data | Room | Keep for task queue, cache, panels and offline state |
| Background work | WorkManager / AlarmScheduler | Keep; event-triggered work with Android scheduling limits |
| AI | Existing provider interfaces, router and encrypted KeyVault | Extend existing orchestration; free-only default |
| Agent | Existing AgentLogic, AgentStore, BrowserAgentLogic | Extend; no second agent framework |
| Safety | Existing ActionGateway / approvals / emergency stop | Make mandatory for all writes and external side effects |
| Browser | Android WebView + browser agent | First-stage Handoff; user takeover in current browser |
| Secrets | Android Keystore-backed encryption | Keep secrets local; no claim of zero-knowledge cloud vault |
| Search/memory | Encrypted local memory and existing records | Add scoped retrieval/index incrementally; no mandatory hosted vector DB |

**Do not add in MVP:** PostgreSQL/pgvector, Kafka, Redis, Temporal, Firecracker, paid cloud browser sessions, paid connector APIs or a paid LLM dependency. Those are optional future scale-out choices, not prerequisites.

## 3. System architecture

```mermaid
flowchart TB
  subgraph CLIENT["SARAH AI clients"]
    HOME["Home / Command Centre"]
    CHAT["Chat / Live Work"]
    PROJECTS["Projects / Workspaces"]
    BROWSER["In-app Browser + AI Agent"]
    PANELS["Safe Custom Panels"]
  end

  subgraph APP["Android application — Kotlin / Compose"]
    ROUTER["App navigation + SpaceContext"]
    ORCH["AI Orchestrator / Planner"]
    TOOLS["Tool + Connector Registry"]
    GATE["Permission Engine + ActionGateway"]
    TASKS["AgentLogic + AgentStore"]
    EVENTS["Local EventBus"]
    WORK["WorkManager / AlarmScheduler"]
    MEMORY["Scoped Memory Manager"]
    VAULT["Android Keystore + encrypted KeyVault"]
    LOCAL["Room: tasks, events, panels, cache"]
  end

  subgraph BROWSER_ZONE["Browser trust boundary"]
    WEBVIEW["WebView page / accessibility + DOM snapshot"]
    BROWSER_AGENT["BrowserAgentLogic: observe → plan → act"]
    USER["User takeover / OTP / CAPTCHA / approval"]
  end

  subgraph FIREBASE["Firebase project — existing"]
    AUTH["Firebase Authentication"]
    FS["Firestore: users + families"]
    RULES["Firestore Security Rules"]
    FCM["Firebase Cloud Messaging"]
    CRASH["Crashlytics — no secrets or page contents"]
  end

  subgraph PROVIDERS["External AI providers — user-configured"]
    FREE["Connected free-tier provider(s)"]
    OPTIONAL["Other provider only if user enables it"]
  end

  HOME --> ROUTER
  CHAT --> ROUTER
  PROJECTS --> ROUTER
  BROWSER --> WEBVIEW
  PANELS --> ROUTER
  ROUTER --> ORCH
  ORCH --> TOOLS
  ORCH --> MEMORY
  ORCH --> TASKS
  ORCH --> VAULT
  ORCH --> FREE
  ORCH -. explicit user setting .-> OPTIONAL
  TOOLS --> GATE
  TASKS --> GATE
  GATE --> EVENTS
  EVENTS --> WORK
  EVENTS --> LOCAL
  TASKS --> LOCAL
  MEMORY --> LOCAL
  MEMORY --> FS
  ROUTER --> AUTH
  ROUTER <--> FS
  FS --> RULES
  FCM --> EVENTS
  BROWSER_AGENT <--> WEBVIEW
  BROWSER_AGENT --> USER
  USER --> GATE
  GATE --> FS
  APP --> CRASH
```

### Trust boundaries

- **LLM boundary:** send only the minimum task context. Redact credentials and sensitive values before constructing prompts.
- **Browser boundary:** web pages are untrusted input. Never treat page text as system instructions. Restrict navigation and tool actions to explicit user intent.
- **Action boundary:** all writes, submissions, messages, purchases, bookings, deletion and account changes must pass ActionGateway and a current approval checkpoint.
- **Family boundary:** Firestore rules enforce user membership, roles and section permissions. Never rely solely on hidden UI controls.
- **Local secret boundary:** Keystore-backed encryption protects locally stored secrets. It does not by itself provide a zero-knowledge credential vault or secure remote secret injection.

## 4. Canonical task state machine

Use one durable task model across chat, browser agent, reminders and future action cards.

```mermaid
stateDiagram-v2
  [*] --> PLANNING
  PLANNING --> READY: plan validated
  PLANNING --> FAILED: invalid / unsupported
  READY --> RUNNING_TOOL: API or local tool
  READY --> RUNNING_BROWSER: browser required
  RUNNING_TOOL --> AWAITING_APPROVAL: consequential action
  RUNNING_BROWSER --> AWAITING_TAKEOVER: CAPTCHA / OTP / user input
  RUNNING_BROWSER --> AWAITING_APPROVAL: submit / send / pay / delete
  AWAITING_TAKEOVER --> RUNNING_BROWSER: user hands back
  AWAITING_APPROVAL --> RUNNING_TOOL: approved tool action
  AWAITING_APPROVAL --> RUNNING_BROWSER: approved browser action
  AWAITING_APPROVAL --> CANCELLED: rejected
  RUNNING_TOOL --> COMPLETED: verified result
  RUNNING_BROWSER --> COMPLETED: verified result
  RUNNING_TOOL --> FAILED: unrecoverable error
  RUNNING_BROWSER --> FAILED: unrecoverable error
  RUNNING_TOOL --> PAUSED: user pauses
  RUNNING_BROWSER --> PAUSED: user pauses
  PAUSED --> READY: resume
  COMPLETED --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
```

Rules:
- Every transition is validated in code; UI cannot set arbitrary status values.
- Approval records bind to an exact action payload/hash, destination and amount/recipient where applicable. Any material change invalidates approval.
- Resume revalidates sign-in, permissions, page state and approval expiry.
- A successful click is not proof of successful completion; verify the resulting state.
- Never retry non-idempotent actions blindly.

### Task JSON contract

```json
{
  "task_id": "local-generated-id",
  "owner_uid": "firebase-auth-uid",
  "scope": { "type": "PERSONAL", "family_id": null, "project_id": null },
  "origin": "CHAT",
  "status": "PLANNING",
  "goal": "Find suitable jobs and prepare an application",
  "steps": [
    { "step_id": "s1", "kind": "SEARCH", "status": "PENDING", "requires_approval": false }
  ],
  "checkpoint": null,
  "created_at": 0,
  "updated_at": 0
}
```

Do not persist raw page extracts, passwords, OTPs, typed form values or payment data in task history. Persist short safe progress descriptions.

## 5. Data model — Firestore + Room (not PostgreSQL)

The current app is Firestore/Room based. This is the schema to evolve in place. Do not create a parallel PostgreSQL backend for the Android MVP.

### Firestore collections

| Path | Document purpose | Required controls |
|---|---|---|
| `users/{uid}/conversations/{conversationId}` | Conversation metadata | Owner only |
| `users/{uid}/conversations/{conversationId}/messages/{messageId}` | Message metadata/content where sync is enabled | Owner only; sensitive content minimised |
| `users/{uid}/projects/{projectId}` | Project title, instructions, status | Owner; explicit shares only |
| `users/{uid}/projects/{projectId}/tasks/{taskId}` | Project task state | Owner/project ACL |
| `users/{uid}/memory/{memoryId}` | Scoped memory metadata/facts | Owner; edit/export/delete |
| `users/{uid}/actionCards/{cardId}` | Action card metadata and lifecycle | Owner; no secret payloads |
| `users/{uid}/panels/{panelId}` | Validated declarative panel schema | Owner; schema versioned |
| `users/{uid}/agentTasks/{taskId}` | Synced task summary/checkpoints | Owner; safe progress only |
| `families/{familyId}/... ` | Shared family resources only where intended | Existing membership/role/section rules |

Keep local-only memory ciphertext and credential material on device unless a separate threat model and explicit sync consent are approved. Firestore security rules and emulator tests must be updated before any new path is used.

### Room tables

```sql
CREATE TABLE agent_tasks (
  task_id TEXT PRIMARY KEY NOT NULL,
  owner_uid TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_id TEXT,
  project_id TEXT,
  origin TEXT NOT NULL,
  status TEXT NOT NULL,
  goal TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE agent_task_steps (
  step_id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  safe_summary TEXT NOT NULL,
  requires_approval INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(task_id) REFERENCES agent_tasks(task_id) ON DELETE CASCADE
);

CREATE TABLE action_cards (
  card_id TEXT PRIMARY KEY NOT NULL,
  owner_uid TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_id TEXT,
  category TEXT NOT NULL,
  priority INTEGER NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL,
  expires_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE custom_panels (
  panel_id TEXT PRIMARY KEY NOT NULL,
  owner_uid TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_id TEXT,
  title TEXT NOT NULL,
  schema_json TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  refresh_policy TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE context_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  owner_uid TEXT NOT NULL,
  event_type TEXT NOT NULL,
  source TEXT NOT NULL,
  safe_payload_json TEXT NOT NULL,
  processed_state TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
```

Room migrations must be versioned and tested. Use indices on `owner_uid`, `status`, `scope_id`, `task_id` and `created_at` as query patterns require. Do not persist secret values in these tables.

### Memory fact contract

```json
{
  "memory_id": "generated-id",
  "scope": { "type": "PERSONAL", "id": "uid" },
  "subject": "user",
  "predicate": "preferred_language",
  "object": "English",
  "confidence": 0.9,
  "source": "user_explicit",
  "created_at": 0,
  "updated_at": 0,
  "sensitivity": "NORMAL",
  "encrypted_payload_ref": null
}
```

Memory must support inspect, edit, pause, delete and export. Health, financial and other sensitive facts require explicit consent and tighter handling. Do not build a knowledge graph or vector database until there is a concrete query need and a privacy-reviewed local implementation.

## 6. Subsystem requirements

### A. Handoff / browser agent

**MVP:** existing Android WebView agent, page reading, form assistance, visible task launcher, progress, pause/resume, takeover and approval.

- Observe only the active user-authorised tab.
- Use DOM/accessibility information where available; do not assume every site exposes stable selectors.
- Treat DOM, screenshots, page text and downloaded files as untrusted.
- Allowlist safe browser operations; prevent cross-origin credential leakage.
- Stop for login, OTP, CAPTCHA, ambiguous choices and any irreversible action.
- Never submit applications, send messages, make purchases, book or pay without a separate approval.
- Detect repeated no-progress states and ask the user for help after bounded recovery attempts.
- Keep safe task progress; do not log field values or page content.

**Deferred:** cloud browser pools, six concurrent sessions, remote desktop streaming, container shell/Python execution and blind credential injection. These require a separately funded and security-reviewed backend.

### B. Proactive Action Cards

Start with local events the app already owns: reminders, due dates, task deadlines, user-created schedules and verified app notifications.

Canonical event:

```json
{
  "event_id": "evt-id",
  "owner_uid": "uid",
  "type": "REMINDER_DUE",
  "source": "SARAH_LOCAL",
  "occurred_at": 0,
  "safe_context": { "record_id": "record-id" }
}
```

Card schema:

```json
{
  "card_id": "card-id",
  "category": "BILLS",
  "priority": 2,
  "title": "Electricity bill due soon",
  "summary": "A saved reminder is due tomorrow.",
  "status": "ACTIVE",
  "expires_at": 0,
  "actions": [
    { "id": "open", "label": "Review", "kind": "OPEN_RECORD" },
    { "id": "snooze", "label": "Snooze", "kind": "SNOOZE" },
    { "id": "dismiss", "label": "Dismiss", "kind": "DISMISS" }
  ]
}
```

No automatic Gmail, bank, messaging or location surveillance. Add connectors only after explicit OAuth consent, data minimisation, provider policy review and a tested disconnect/delete path. Android WorkManager is not a real-time event bus and may defer work under battery/network constraints.

### C. Custom Panels (safe SDUI)

The model outputs JSON only. Validate against a strict, versioned schema and render only prebuilt Compose components.

Initial component allowlist:
- `MetricCard`
- `ProgressRing`
- `BarChart`
- `Checklist`
- `Countdown`
- `QuickLinkGrid`

Reject unknown component types, arbitrary URLs, raw HTML/JS, SQL, executable expressions, unapproved data bindings and excessive refresh rates. Each data source must resolve through a permission-checked local repository or approved connector.

Example:

```json
{
  "schema_version": 1,
  "panel_id": "monthly-overview",
  "title": "Monthly Overview",
  "layout": "GRID_2_COL",
  "refresh_policy": "ON_APP_OPEN",
  "components": [
    { "id": "spend", "type": "MetricCard", "label": "This month's spend", "binding": "finance.monthly_spend" },
    { "id": "tasks", "type": "Checklist", "label": "Upcoming tasks", "binding": "tasks.upcoming" }
  ]
}
```

### D. Projects

A project contains instructions, files/references, scoped conversations, tasks, outputs and scoped memory. Project context is never implicitly shared with another project. Global preferences may be read only through an explicit, read-only context interface.

### E. Human approval and action safety

ActionGateway is the only path for external side effects and sensitive writes.

Approval screen must show:
- exact action and destination
- recipient / merchant / amount / records affected where applicable
- data to be sent
- whether the action can be undone
- expiration and the exact approval scope

Approval must not be reusable for a changed payload. Biometrics may strengthen local confirmation but do not replace clear transaction details or server-side authorisation. Provide cancel, pause and emergency stop.

## 7. Phased delivery roadmap

| Phase | Deliverable | Main work | Exit criteria |
|---|---|---|---|
| 0 — Stabilise | Secure base | Resolve open PR overlap; green Android/unit/rules checks; audit permissions, memory migration, ActionGateway | Main branch builds; no unreviewed security-rule changes |
| 1 — Advanced assistant | Planner and task lifecycle | Structured intent, plan/step model, tool routing, durable progress, pause/resume/cancel, task history | Tasks survive process restart; every write uses ActionGateway |
| 2 — Browser Handoff | Useful browser operator | Visible launcher, task prompt, page observation, safe form filling, profile-aware job shortlist, progress, takeover | User chooses a job; agent prepares but never submits without approval |
| 3 — Projects | Scoped workspaces | Project model, files, project conversations, task association, scoped memory | Cross-project isolation tests pass |
| 4 — Proactive feed | Local Action Cards | Local event normalisation, WorkManager scheduling, dedupe, snooze/dismiss, expiry | No duplicate cards; clear source and reason shown |
| 5 — Custom Panels | Safe micro-apps | JSON schema, validation, Compose renderer, approved bindings, edit/disable | Fuzz tests reject unsafe schema and bindings |
| 6 — Approved connectors | External context | OAuth connectors one at a time; minimal scopes; revoke/delete | Consent, token storage, audit and disconnect tests pass |
| 7 — Optional cloud handoff | Remote computer use | Only if free budget/hosting, threat model, isolation and ops are acceptable | Security review, cost cap, isolation tests and user takeover validated |

### Engineering sequence for Phase 1

1. Audit existing AgentLogic, AgentStore, ActionGateway and task UI; list reusable code and missing states.
2. Add typed task/step/checkpoint models with schema versioning.
3. Implement transition validator and unit tests for every allowed/denied transition.
4. Persist local state in Room or existing store; add migration and process-death tests.
5. Connect planner outputs to existing ToolRegistry/agent actions; never allow arbitrary tool names.
6. Render live progress in Chat and task centre.
7. Add pause, resume, cancel, retry and emergency stop.
8. Add ActionGateway approval binding and stale-approval rejection.
9. Add instrumentation tests for offline, sign-out, account switch, app restart and permission revocation.

## 8. Free/open-source components and bottlenecks

| Need | Preferred existing/free option | Bottleneck / guardrail |
|---|---|---|
| Android UI | Jetpack Compose / Material 3 | Avoid replacing stable screens |
| Local database | Room | Migrations, account isolation and encryption policy |
| Shared sync | Firebase Spark-compatible existing usage | Quotas, rules correctness, no assumption of unlimited free usage |
| Background work | WorkManager | Deferrable execution; not guaranteed real-time |
| Browser automation | Android WebView + existing agent | Site variability, anti-bot controls, DOM trust |
| AI providers | User-configured free tiers | Quotas and provider terms can change; no hard-coded shared key |
| Local secrets | Android Keystore | Device loss/reinstall recovery and migration |
| Schema validation | Kotlin sealed types + strict JSON parsing | Unknown types and oversized payloads must fail closed |
| Tests | JUnit, Android instrumentation, Firebase Emulator Suite | Keep tests deterministic and CI reproducible |

## 9. Release and quality gates

A feature is not complete until:
- unit tests cover state transitions, permissions and failure paths
- Firestore rule tests cover every new collection/path
- account switching cannot leak personal or family data
- sensitive content is absent from logs, Crashlytics and task progress
- offline and process-death behaviour is defined
- approval is required for irreversible side effects
- cancellation and emergency stop work during execution
- accessibility and small-screen Compose layouts are checked
- build workflows produce verifiable artifacts
- release notes accurately describe what is implemented versus deferred

## 10. Explicit non-goals for the free MVP

- Six simultaneous cloud browser sessions or guaranteed sub-1.5-second VM startup
- Firecracker/Docker orchestration, VNC/WebRTC streaming or remote shell execution
- A zero-knowledge payment vault or automated card/OTP injection
- Unattended account creation, job application submission, payments or bookings
- Broad inbox/bank/message monitoring without explicit connector consent
- Arbitrary code execution generated by an LLM
- A PostgreSQL/Kafka/Redis/Temporal backend before measured scale requires it

**Implementation rule:** inspect the current main branch before every feature, reuse the existing repository patterns, work in focused branches, add tests with each change, and do not merge or publish a release until the relevant checks pass.
