# ALZÉRA master architecture

## 1. Current architecture (as audited)

```
MainActivity (string routes, back stack)
 ├─ tabs: Home · Finance · Health · Chats · Family · More
 ├─ ExtraRoute(route, AppEnv): about 50 screens, plus detail prefixes (acct:, chat:, browser:, tool: …)
 ├─ ModuleScreen(ModuleDef): about 40 generic record modules (ModuleDefs.kt, SuperModules.kt)
 └─ AppEnv: uid, profile, familyId, members, data (merged family and private records), repo, scope, navigate

Data:   RecordRepository (Firestore, merges families/{f}/… with users/{uid}/… for "Only me")
        ChatRepository, CallRepository, GroupCallRepository, MemoryRepository, FamilyRepository, AuthRepository
Access: family/Permissions.kt + AccessState (client); firestore.rules typesFor/itemOk (server)
AI:     core/ai: AiRouter, GeminiClient, GroqClient, OpenRouterClient, ProviderKeys,
        AiSession, AiLimiter, KeyVault, GoogleLinks (free-only, confirmed credentials)
        ui/ai: UniversalChat, AiActions, FamilyActionsAi, AppCommands, MoneyAnswers, PlannerAnswers
Agent:  core/agent: AgentLogic (pure) + AgentStore (local)
Work:   WorkManager (ReminderWorker, ChatWorker, LowBatteryWorker), AlarmScheduler
Calls:  WebRTC (CallEngine, GroupCallEngine), Firestore signalling, free STUN
```

Strengths:
- One `AppEnv` for every screen.
- Generic modules make new record types cheap.
- The server rules enforce family membership and section access.
- Secrets stay in the Keystore.
- The CI covers build, emulator, Android 9, rules and unit tests.

Gaps:
- There is no single permission gateway. Access checks are spread across the rules, `AccessState`, `AiActions` and `AgentLogic`.
- There is no event bus.
- The app cannot verify provider billing settings. Each exact Gemini, Groq or OpenRouter key requires explicit free-tier confirmation; paid providers, models and tools are blocked.
- Spaces are implicit: the active family plus "Only me" records.

## 2. Target architecture

The shared services are introduced once, as thin layers over what already exists; nothing is rewritten.

```
                 ┌────────────── UI (Compose, design system) ──────────────┐
                 │ Home · Spaces · AI · App Hub · Automations · Profile    │
                 └───────────────────────────┬─────────────────────────────┘
                                             │
   ┌──────────────────────── Platform services (core/platform) ────────────────────────┐
   │ SpaceContext      active space (Personal | Family f), members, role, child flag    │
   │ PermissionEngine  can(actor, action, resource, space): wraps Permissions.kt and    │
   │                   mirrors the server rules; used by UI, AI, agents and automations │
   │ ActionGateway     every write or external action: check → approval → run → audit   │
   │                   (generalises AiActions confirm/undo and AgentLogic.needsApproval)│
   │ EventBus          in-process SharedFlow of typed events; persisted outbox for      │
   │                   automations (WorkManager)                                        │
   │ AuditLog          local plus a per-family Firestore activity record                │
   │ Registries        ToolRegistry · AgentRegistry · ConnectorRegistry · PluginRegistry│
   │ AiOrchestrator    ProviderRegistry (Gemini, Groq, OpenRouter), router, fallback,    │
   │                   usage and budget, context manager, memory                        │
   └─────────────────────────────────────┬──────────────────────────────────────────────┘
                                         │
   Data: RecordRepository (unchanged paths), plus spaceShares (new, rules needed)
```

Principles:
1. **Never move existing data.** Personal Space is `users/{uid}/…` (already there). Family Space is `families/{f}/…`.
2. **Server rules stay the real boundary.** Client checks only mirror them, for a better UI.
3. **Every external or sensitive action goes through `ActionGateway`.** It needs approval per the agent mode, and permissions are checked again right before the action runs.
4. **Registries are declarative Kotlin data.** No downloaded code (Play policy and safety).
5. **Spark-first.** No Cloud Functions. Background work uses WorkManager and is honest about Android's limits.

## 3. Module placement

| Package | Holds |
|---|---|
| `core/platform` (new) | SpaceContext, PermissionEngine, ActionGateway, EventBus, AuditLog, registries |
| `core/ai` | providers and the orchestrator (existing, extended) |
| `core/agent` | agent logic (existing) |
| `ui/*` | screens (existing) |
| `docs/ALZERA_*` | these documents |
