# SARAH AI agent and assistant capability matrix (master spec §D.14)

This file was generated on 5 Dec 2026 from the two catalogs the apps use: `app/src/main/java/com/familyhub/app/core/agent/AgentHub.kt` (Android) and `web/agent-hub.mjs` (web).
The tests `AgentHubTest` and `tools/web-test/agent-hub.mjs` check two things:
- every route listed here exists in the app;
- a Planned agent cannot be opened.

Status meanings:
- **Available:** opens a working screen.
- **Limited:** runs through the assistant with the free AI provider you chose. No live data and no actions.
- **Setup required:** works once you connect an account in Connected apps.
- **Planned:** not built yet. The hub shows it, but it cannot be opened.

Cost: everything here runs at ₹0. It uses the device, Firebase Spark, and the free tiers of Gemini, Groq or OpenRouter with your own key. Paid OpenAI and Anthropic routes are turned off in code (`AiRouter`, free-only mode).

## Agents

| Group | Agent | Android | How (Android) | Web | How (web) |
|---|---|---|---|---|---|
| Personal | Daily planner | Available | screen `planner` | Available | screen `plan` |
| Personal | Calendar | Available | screen `calendar` | Available | screen `plan` |
| Personal | Reminders | Available | screen `reminders` | Available | screen `records/reminder` |
| Personal | Weekly briefing | Available | screen `weekly_brief` | Available | screen `today` |
| Personal | Habits | Available | screen `habits` | Available | screen `records/habit` |
| Personal | Routines and automations | Limited | screen `automations` | Planned | Not built: In the SARAH AI Android app; not on the web yet. |
| Finance | Expenses | Available | screen `transactions` | Available | screen `money` |
| Finance | Categories | Available | screen `categories` | Available | screen `records/category` |
| Finance | Accuracy check | Available | screen `accuracy` | Available | screen `insights` |
| Finance | Budgets | Available | screen `budget_planner` | Available | screen `money` |
| Finance | Loans and EMIs | Available | screen `loans_home` | Available | screen `records/loan` |
| Finance | Subscriptions | Available | screen `subscriptions` | Available | screen `records/subscription` |
| Finance | Insurance | Available | screen `policies` | Available | screen `records/policy` |
| Finance | Money insights | Available | screen `money_intel` | Available | screen `insights` |
| Finance | Reports | Available | screen `reports` | — | — |
| Finance | Statement import | Available | screen `statement_import` | Available | screen `money` |
| Finance | Tax information | Limited | assistant prompt | Limited | assistant prompt |
| Finance | Portfolio research | Planned | Not built: Needs a free, reliable price source first. SARAH never invents prices. | Planned | Not built: Needs a free, reliable price source first. SARAH never invents prices. |
| Career | Jobs agent | Available | screen `agent_jobs` | Limited | assistant prompt |
| Career | Career profile | Available | screen `career_profile` | Planned | Not built: In the SARAH AI Android app; not on the web yet. |
| Career | Cover letter | Limited | assistant prompt | Limited | assistant prompt |
| Career | Resume review | Limited | assistant prompt | Limited | assistant prompt |
| Career | Interview practice | Limited | assistant prompt | Limited | assistant prompt |
| Travel | Trip planner | Available | screen `agent_trip` | Available | screen `trips` |
| Travel | Cab booking | Available | screen `agent_cab` | Planned | Not built: In the SARAH AI Android app; not on the web yet. |
| Travel | Trips and tickets | Available | screen `travel` | Available | screen `trips` |
| Travel | Packing list | Limited | assistant prompt | Limited | assistant prompt |
| Travel | Hotel search | Planned | Not built: Needs a free travel connector. | Planned | Not built: Needs a free travel connector. |
| Health | Gym coach | Available | screen `gym` | Available | screen `health` |
| Health | Workout log | Available | screen `workouts` | Available | screen `records/workout` |
| Health | Medicine reminders | Available | screen `medicines` | Available | screen `records/medicine` |
| Health | Vitals | Available | screen `vitals` | Available | screen `records/vital` |
| Health | Meals and nutrition | Available | screen `meals` | Available | screen `records/meal` |
| Health | Health Connect | Planned | Not built: Planned; health data stays on your device unless you choose to share it. | Planned | Not built: Planned; health data stays on your device unless you choose to share it. |
| Family & home | Family inbox | Available | screen `family_inbox` | Available | screen `inbox` |
| Family & home | Shopping list | Available | screen `shopping` | Available | screen `tasks` |
| Family & home | Chores | Available | screen `chores` | Available | screen `records/chore` |
| Family & home | Home maintenance | Available | screen `maintenance` | Available | screen `records/maintenance` |
| Family & home | Children | Available | screen `children` | Available | screen `family` |
| Family & home | Approvals | Available | screen `approvals` | — | — |
| Family & home | Smart home | Planned | Not built: Needs a supported smart-home connector. | Planned | Not built: Needs a supported smart-home connector. |
| Office | Documents | Available | screen `documents` | Available | screen `docs` |
| Office | Notes and meetings | Available | screen `notes` | Available | screen `records/meeting_note` |
| Office | Tools | Available | screen `tools` | Available | screen `tools` |
| Office | Email | Setup required | screen `connectors` (connect first) | Planned | Not built: Connect it in the Android app's Connected apps; not on the web. |
| Research | Research | Available | screen `research` | Limited | assistant prompt |
| Research | Browser agent | Available | screen `browser` | Planned | Not built: In the SARAH AI Android app; not on the web yet. |
| Research | Search everything | Available | screen `search` | Available | screen `search` |
| Research | Capture inbox | Available | screen `capture_inbox` | — | — |
| Academy | Study planner | Available | screen `study` | Available | screen `learning` |
| Academy | Quiz and flashcards | Limited | assistant prompt | Limited | assistant prompt |
| Academy | Tutor | Limited | assistant prompt | Limited | assistant prompt |
| Shopping | Product comparison | Limited | assistant prompt | Limited | assistant prompt |
| Shopping | Price tracking | Planned | Not built: Needs a free, reliable price source. | Planned | Not built: Needs a free, reliable price source. |
| Shopping | Saved products | — | — | Available | screen `products` |
| Developer | Code helper | Limited | assistant prompt | Limited | assistant prompt |
| Developer | Plugins | Available | screen `plugins` | — | — |
| Developer | App design | Available | screen `app_design` | Available | screen `settings` |
| Developer | GitHub | Setup required | screen `connectors` (connect first) | Planned | Not built: Connect it in the Android app's Connected apps; not on the web. |
| Creative | Writing | Limited | assistant prompt | Limited | assistant prompt |
| Creative | Memories | Available | screen `memories` | Available | screen `memories` |
| Creative | Image generation | Planned | Not built: Needs a verified free image provider. | Planned | Not built: Needs a verified free image provider. |
| Creative | Photo studio | — | — | Available | screen `studio` |

## Assistant audit (spec §D.16–17)

Reviewed in code on 5 Dec 2026. A "gap" is a difference from the spec, not a bug report.

| Area | Android | Web | Evidence | Gap / next step |
|---|---|---|---|---|
| Free-only routing | Gemini, Groq, OpenRouter. OpenAI and Anthropic are refused in free-only mode. OpenRouter requests set `allow_fallbacks: false`, and a saved custom model can't switch to a paid one. | Gemini, Groq, OpenRouter (pick one in Settings; one pinned free model each, OpenRouter with paid fallbacks and prices off; Groq/OpenRouter take pictures only) | `Providers.kt` `AiRouter`, `freeOnlyOptions`; `web/ai-providers.mjs` | Done |
| Fallback | Only to providers you allowed. Each fallback is written to the audit log. | None | `AiRouter` + `AuditLog` | — |
| Free-tier confirmation | You confirm per provider. The app says plainly that it cannot verify billing. | — | `FreeTierConfirmation.kt` | — |
| Streaming | Yes. Gemini uses SSE `streamGenerateContent`; the OpenAI-compatible providers use `stream=true`. | Yes. Gemini SSE through `web/ai-stream.mjs`, falling back to reading the whole reply. | `GeminiClient.stream`, `OpenAiCompat`, web `aiForm` | — |
| Web search and citations | Off by policy: search grounding can be billed, so `webSearchAllowed` is false. Source parsing exists; sources would come only from grounding metadata. | Off by policy (same). Sources render as safe https links if ever returned. | `GeminiClient.webSearchAllowed`, `web/ai-stream.mjs`, docs/AI-SETUP.md | Turn on only with a verified ₹0 search route and an owner decision |
| Attachments | Images, PDFs and text up to 7 MB. A photo from the AI home is held in memory only. | Text only | `UniversalChat` picker, `AiDraft` | Web: attachments |
| Prompt injection | Text in files, emails and pages is treated as data, not instructions | Context built from your own records | `UniversalChat` system line | — |
| History | Per account, and synced to web | Same conversations as Android | `aiSave`/`aiList` | Search/folders: partly done |
| Agents | AI home + Agent Hub; task centre with the 10 spec statuses | Agent Hub on the Assistant page; no task centre (tasks stay on the phone, encrypted) | #142, #145 | Web task centre, read-only, opt-in encrypted sync from the phone (docs/WEB_TASK_CENTRE_DESIGN.md) |

## Connectors (spec §D.24)
Android's Connected apps screen (`core/connectors`) has these connectors:
- **Google** (your own Google sign-in): Gmail and Google Drive, read-only; Google Calendar, read plus events you choose.
- **Microsoft 365:** Outlook mail, calendar and OneDrive, read-only. It uses OAuth with PKCE and needs your own free Azure app ID; no secret is kept in the app.
- **Token connectors:** GitHub, Todoist, Notion and Trello. Tokens are kept encrypted on the phone.
- **Built in, no key:** weather (Open-Meteo), news, currency (Frankfurter) and Wikipedia.

Results go to the chat as data. Travel, shopping, smart-home and Health Connect connectors are **Planned**. The web app has the built-in ones that work from a browser: weather, currency and Wikipedia, with no key (`web/free-data.mjs`). News needs the phone (browsers cannot read Google News). The web has no Google, Microsoft or token connectors: those need secure token storage and CORS-friendly APIs, so they stay on the phone.
