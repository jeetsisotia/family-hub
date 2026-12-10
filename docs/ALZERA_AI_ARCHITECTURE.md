# SARAH AI architecture

Updated 1 December 2026 against the current `main` implementation and the account-isolated AI-memory hardening branch.

## Provider layer

- `AiProvider` is the common chat/model-list/key-test contract.
- Gemini has its native adapter, a fixed free-tier model allowlist, fallback within that list and streaming. Google Search grounding is disabled in the current free-only route.
- OpenAI-compatible adapters support OpenAI, Groq and OpenRouter. Anthropic has its own adapter.
- `AiRouter` supports Manual, Preferred with allowed-provider fallback, and Auto routing. This build enforces free-only mode: only Gemini, Groq and OpenRouter are eligible; OpenRouter is pinned to `openrouter/free`; paid OpenAI and Anthropic routes are excluded, including from Model Lab. Gemini requests and key tests use the app's known free-tier Flash/Flash-Lite models only and do not dynamically fall back to other discovered models. A provider's advertised free quota can still change, and Gemini billing depends on the user's Google project configuration.
- API keys are user-owned (BYOK), encrypted with Android Keystore through `KeyVault`, scoped to the signed-in account and never embedded in the APK or synced to Firestore. Owner-ambiguous legacy keys are not adopted; keys available only in those slots require re-entry.
- Remote tests and requests require a free-tier confirmation bound to the current account, provider and saved key. It records the user's statement about the account configuration; it does not verify provider billing settings or guarantee zero charges. Saving a key is local, and replacing or removing it clears its confirmation.
- Usage limits, token tracking and per-provider estimated costs are kept on-device. Estimates depend on editable model pricing and are not billing statements.

## Assistant and tools

- `UniversalChat` provides multi-turn chat, streaming and attachments.
- Existing app actions remain explicit, typed operations. Changes are previewed and require the user's confirmation; successful actions are audited and supported actions can be undone.
- Money and health calculations that can be safely derived on-device stay local. Health Connect readings, diagnoses and injury details are not sent to AI providers.
- Family context is optional and provider-consent gated. Only permitted, selected family summaries are included; private records and credentials are excluded.
- Agents, connectors and automations use the shared permission engine, action gateway, approval flow, audit log and emergency stop. Sensitive external actions (send, book, buy, pay, submit or share) must not be silently completed.

## Memory

- AI memory is explicit: the user adds, edits, pauses, exports or deletes each item. No automatic extraction or background remembering.
- Memory is separated into Personal and a selected family space, and is only included when relevant to the active chat.
- **Account isolation:** memory payloads are encrypted with the existing Android Keystore-backed `KeyVault` in an account-specific slot using a SHA-256-derived namespaced identifier. New pause settings are also saved per account. Personal memory belonging to another signed-in account is not included.
- Legacy device-wide memory items remain on-device without being imported into the next signed-in account or deleted. Until an account-specific pause setting exists, pause reads fall back to the legacy pause boolean; this does not import the legacy memory items.
- Memory remains local to the device and is not synced to Firestore or included in device backups. Export is an explicit user action.

## Multi-provider second opinion

- Model Lab sends the same user-entered question to the selected connected providers only after confirmation.
- Family context is not added. Results show provider/model, elapsed time, token count and estimated cost.
- Users are reminded to verify disagreements against reliable sources; model agreement is not proof of correctness.

## Declarative plugins and agents

- Built-in plugins declare their type, permissions, network hosts, data sections and cost. They ship as part of the signed application; plugins cannot download or execute arbitrary code.
- Disabling a plugin must disable its use across the router, connector, agent and automation entry points.
- Agents run with scoped permissions and user-selected Assist, Approval or Trusted modes. The new AgentRegistry describes travel, calendar, finance, documents, browser, cab and jobs agents. The dependency-aware Orchestrator validates agent ownership, missing dependencies and cycles, unlocks only steps whose prerequisites are complete, and builds the trip planner workflow. Actions that need approval remain pending until the user approves the exact action.
- Automations are constrained by triggers, duplicate guards and rate limits; current execution is opportunistic while the app is open, not guaranteed background scheduling.

## Current limitations and next improvements

- Free-only operation depends on the chosen provider's current free quota and rate limits. OpenAI and Anthropic API keys may incur charges; the UI must make that clear and must never silently route to them under a free-only selection.
- Gemini web grounding is disabled in this free-only configuration; the existing grounding-source parser and citation UI do not enable it.
- No shared AI key or trusted backend is used. Firebase Spark does not provide the server needed for safe shared secrets or server-side dispatch.
- Offline/on-device language models, a semantic knowledge graph, cross-document semantic retrieval and a third-party plugin SDK/marketplace remain deferred.
- Continue testing on a real phone for account switching, legacy memory retention, provider consent, key rotation, offline behaviour and backup/restore. Automated emulator success is not a substitute for these owner-controlled checks.
