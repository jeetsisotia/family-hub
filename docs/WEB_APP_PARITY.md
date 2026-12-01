# SARAH AI: Android and web parity

Reviewed on 1 December 2026 against executable Android screens, schemas and repositories, including the super-app hub introduced at `1c06b51`, and the browser implementation in this change. “Delivered” here describes implemented source; it does not claim that the change is already deployed or installed on every device.

This feature integration retains the expanded PWA workflows and layout while reconciling main through `a23a183`, including the encrypted credential revisions, cross-tab invalidation, native free-only policy, updated shell styles and native planner/approval account protections. Verification of the exact integrated commit remains a release gate. The earlier mainline release from [PR #53](https://github.com/jeetsisotia/family-hub/pull/53) was published as PWA v193 by [Deploy web app #71](https://github.com/jeetsisotia/family-hub/actions/runs/46657477326); that historical deployment does not establish deployment of this expanded feature branch. Its earlier browser checks are recorded in [Web preview checks #16](https://github.com/jeetsisotia/family-hub/actions/runs/46655576226).

Android and web use the same Firebase project and compatible record paths. A new mobile feature still needs a browser screen, its specialist actions, access checks and validation. The pairing gates now expose omissions: [record schema coverage](../tools/web-test/record-catalog.mjs) and [feature route coverage](../tools/web-test/feature-coverage.mjs). The latter accounts for **77 distinct native HubItem routes and 17 native utilities** in [WEB_FEATURE_COVERAGE.json](WEB_FEATURE_COVERAGE.json). [AGENTS.md](../AGENTS.md) requires future user-facing Android and web changes to be paired when browser capabilities allow it.

## Reading the coverage

- **Available:** the described browser workflow exists. A saved-product editor does not imply live price monitoring.
- **Partial:** useful functionality exists, with a named portable workflow or delivery behavior remaining.
- **Setup required:** a third-party integration needs browser registration, authorization or compatible API configuration.
- **Integration required:** an external action needs a separately authorized extension/backend or an explicit website handoff.
- **Device boundary:** actual operating-system or hardware access. Browser-portable AI, forms and calculations must not receive this label merely because Android stores their state locally.

The inventory is a review gate, not an implementation generator. Its status and explanation must change with behavior. “Available” does not certify a paid provider account, remote CORS policy, an offline cache on an untested device or network reachability for a call.

## Shared record and synchronization contract

[`record-catalog.mjs`](../web/record-catalog.mjs) contains **37 portable item schemas with 247 Android fields**, plus the retained web fields `reminder.category` and `debit_card.bank`. Sources are [`ModuleDefs.kt`](../app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt) and [`SuperModules.kt`](../app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt). The [records panel](../web/records-panel.mjs) makes them reachable through functional lists/editors; it does not replace specialist workflows.

| Group | Exact `items.type` values |
|---|---|
| Money | `account`, `card`, `debit_card`, `loan`, `subscription`, `goal`, `challenge`, `policy`, `category`, `settle` |
| Home | `vault`, `vehicle`, `property`, `staff`, `maintenance`, `meal`, `chore`, `pet` |
| Family | `notice`, `note`, `birthday`, `school` |
| Health | `health`, `medicine`, `food`, `vital`, `habit`, `workout`, `emergency` |
| Reminders/documents | `reminder`, `document` |
| Productivity | `meeting_note`, `place`, `order`, `project`, `knowledge` |
| Learning | `flashcard` |

Exact keys, labels/units, choices, optional-number semantics, local-noon dates, first/singular date keys and dynamic account/member choices are preserved. Last-four values remain strings, including leading zeroes. Native derived food/workout labels, opening dates, loan defaults and timestamps are retained. Updates are field patches: a form cannot replace ownership or scope, and unknown/unowned properties survive.

Private defaults and forced privacy are different. Health-related records, accounts/cards, reminders and the included super-app modules default private where Android does; intentionally shared existing records stay in their actual scope. Emergency information has the native shared default. Period logs and dedicated Private Notes remain private. Private and family documents with the same ID remain separate throughout plans/editors.

[`sync-state.mjs`](../web/sync-state.mjs), [`session-security.mjs`](../web/session-security.mjs) and scoped adapters in [`app.js`](../web/app.js) bind listeners and asynchronous work to their account/family lifetime. Active-family/member permissions, private activity, forms, media, import previews and AI work clear or invalidate on teardown. Generic edits verify the current record and destination; specialist plans re-read declared sources in transactions. Firestore rules remain the access authority. The Personal/Family/Everything filter is presentation, not authorization. See [SYNC.md](SYNC.md) and [`Permissions.kt`](../app/src/main/java/com/familyhub/app/family/Permissions.kt).

**Web rollout requirement:** compare the project's active Firestore rules with the matching [`firestore.rules`](../firebase/firestore.rules) before enabling the reviewed shared-record and approval workflows. The current changes cover three boundaries:

- **Family items:** active members may check an absent exact document ID before a transaction creates a permitted item. Existing-item reads, filtered lists and item-type write permissions remain enforced.
- **Personal copies shared with a family:** reads distinguish items, expenses, events and tasks by their source collection and section. Owners retain access to review and revoke their own copies; other readers still need the applicable family/section access. Active members may check an absent deterministic copy ID before creating it.
- **Family approvals:** decisions require current active actor/requester membership, exclude children by both flag and role, and recheck guardian authority against the requester's current member card. Requesters may cancel only pending requests and complete only approved requests whose deciding actor still has authority.

If a rules update is needed, retain a copy of the active rules for rollback and publish the tested file through the project's authorized Firebase rules process. Repository contents, emulator results and historical publishing notes do not establish which rules are currently active; confirm the deployed rules/version directly. Without compatible rules, restricted shared creation, shared-copy reads or approval transitions may fail or retain older authorization behavior. The GitHub Pages workflow deploys only web files. Its source commit identifies the published build, but an installed PWA may still have an older service worker; confirm the loaded app/module versions and active worker before live account-switch verification.

The active rules were read back on 1 December 2026 from the console version shown as **8:20 PM Asia/Calcutta**. They match the tested 543-line file exactly after line-ending normalization, SHA-256 `dec6dd436706893ceb0fcb08558d4d55ef0ab540362532693b72ff401c75b470`; this exact revision needs no further deployment. The readback made no production changes. See [the recorded native/rules verification](NATIVE_ACCOUNT_AND_APPROVALS.md).

### Specialist mappings retained

| Feature | Native storage | Browser implementation |
|---|---|---|
| Travel | `TravelModule`; **`trips` collection** | Retains PR [#43](https://github.com/jeetsisotia/family-hub/pull/43), with destination, dates, travellers, transport/hotel, budget, itinerary, documents and packing fields. Do not introduce `items.type=trip`. |
| Saved products | `WishlistModule`; **`items.type=product`** | Retains PR [#44](https://github.com/jeetsisotia/family-hub/pull/44), with private/shared editing, observed/target price, price text, link, store and member. No automatic price monitoring. |
| Memories | `MemoriesModule`; [`MemoryRepository.kt`](../app/src/main/java/com/familyhub/app/data/remote/MemoryRepository.kt) photo/chunk contract | Retains PR [#45](https://github.com/jeetsisotia/family-hub/pull/45)'s viewer. [Tools](../web/memory-tools.mjs)/[panel](../web/memory-panel.mjs) add stories, bounded uploads/removal, albums, comments and reactions. Private memory actions never touch a family comment path. |
| Decisions/study | `items.type=decision` and flashcard review fields in [`LifeScreens.kt`](../app/src/main/java/com/familyhub/app/ui/platform/LifeScreens.kt) | [Life tools](../web/life-tools.mjs)/[panel](../web/life-panel.mjs) provide proposals, one-member votes, tally/finalization and reveal/grade/review scheduling. |
| Periods/gym/water | Private period/workout records; `users/{uid}/activity/YYYYMMDD` | [Health tools](../web/health-tools.mjs) use the existing contracts. Manual water never invents or overwrites sensor measurements. |

## Delivered specialist workflows and limits

### Money and coordination

[`finance-tools.mjs`](../web/finance-tools.mjs) implements native [Ledger](../app/src/main/java/com/familyhub/app/money/Ledger.kt) balances, debit-account matching, card cycles/outstanding/minimum due, loan EMI/schedules and dated bills. The [panel](../web/finance-panel.mjs) provides recorded transfers, full/partial/minimum payments, snooze, reschedule and skip with native due identities. Card repayments/transfers do not become new spending. These bookkeeping actions do not execute bank payments.

[`balance-tools.mjs`](../web/balance-tools.mjs)/[panel](../web/balance-panel.mjs) implement “Match statement balance” from [`AccountDetailScreen`](../app/src/main/java/com/familyhub/app/ui/money/FinanceScreens.kt) and [`DueActions.reconcile`](../app/src/main/java/com/familyhub/app/ui/money/DueActions.kt). The person enters a statement balance, reviews the captured recorded balance and signed difference, then confirms a native `ADJUSTMENT`. Opening balance is retained. Up to 150 recent account-linked records include debit spending and incoming transfers. Integer-paise arithmetic preserves signed balances; zero difference creates nothing.

The immutable preview checks fresh source fingerprints, scope and account revision. Stable operation IDs prevent retry duplicates; account revisions serialize browser adjustments. More than **400 same-scope source records** refuses reconciliation with a clear Android handoff, never a partial saved calculation. Native balances include saved future-dated entries, as the UI states. A brand-new native transaction inserted after the fresh collection read is outside that client snapshot: there is no claimed global lock on older clients. Avoid concurrent imports and check the resulting balance.

[`finance-insights.mjs`](../web/finance-insights.mjs)/[panel](../web/finance-insights-panel.mjs) implement recorded financial-health components, subscription-history review, category budgets and reviewable recurring-payment candidates from [`FinHealth.kt`](../app/src/main/java/com/familyhub/app/money/FinHealth.kt), [`Phase3Logic.kt`](../app/src/main/java/com/familyhub/app/money/Phase3Logic.kt) and [`RecurringFinder.kt`](../app/src/main/java/com/familyhub/app/money/RecurringFinder.kt). Missing history remains unknown. Budget labels explain native current-visible-ledger semantics; recurrence is a recorded-data suggestion. Existing month comparison, forecast, charts, CSV/JSON and browser print/PDF remain in the main app.

[`coordination-tools.mjs`](../web/coordination-tools.mjs)/[panel](../web/coordination-panel.mjs) implement native [Split](../app/src/main/java/com/familyhub/app/money/Split.kt) equal/exact/percentage/share math and recorded repayments, keeping Personal/Family ledgers separate. Goals support contributions, withdrawals, completion and archive state. [ChallengeScreens](../app/src/main/java/com/familyhub/app/ui/family/ChallengeScreens.kt) supplies daily/weekly/52-week/no-spend contracts. Family activity and a configurable weekly brief reuse actual items/events/tasks/dues. They are not the full native combined command-centre/inbox collections.

### Health and installed-phone water synchronization

[`health-tools.mjs`](../web/health-tools.mjs)/[panel](../web/health-panel.mjs) provide daily water, scheduled medicine checks with atomic stock changes, adherence, habit ticks/streaks, private period history/calendar and private gym sets, rest timer, exercise library, five preset plans, history and estimated personal bests. Food totals use entered calories; seven-day averages count only logged-calorie days. [`vital-trends.mjs`](../web/vital-trends.mjs) groups real dated readings by person/type/unit/scope, including separate blood-pressure series. Ambiguous units/missing dates stay text instead of invented points. The offline [fitness coach](../web/fitness-coach.mjs) remains; its profile preferences are local to each device.

Evidence: [`HealthScreen.kt`](../app/src/main/java/com/familyhub/app/ui/health/HealthScreen.kt), [`PeriodMath.kt`](../app/src/main/java/com/familyhub/app/ui/health/PeriodMath.kt), [`PeriodScreen.kt`](../app/src/main/java/com/familyhub/app/ui/health/PeriodScreen.kt), [`GymScreens.kt`](../app/src/main/java/com/familyhub/app/ui/fitness/GymScreens.kt). These tools log data and apply native calculations; they do not upload sensor values or generate health advice.

The native water fix addresses an actual cross-device conflict. Previously the screen read a local preference while the step service uploaded an absolute count repeatedly. [`StepTracker.kt`](../app/src/main/java/com/familyhub/app/health/StepTracker.kt) now observes the owner's private daily activity document and applies an account/day-bound offline delta queue using [`WaterSync.kt`](../app/src/main/java/com/familyhub/app/health/WaterSync.kt). Retry operations are deduplicated. Notifications/assistant water actions use that queue; [`StepService.kt`](../app/src/main/java/com/familyhub/app/health/StepService.kt) no longer overwrites water during sensor uploads. Successful old-day uploads update their cache even without an active old-day listener.

**Rollout requirement: Use the matching updated Android build for two-way water logs; older phone builds can overwrite the count.** This note also appears under web water controls. A source patch does not update an already installed phone app. Android must pass compilation and be separately released/installed; this work does not publish or authorize an Android APK. Health Connect, continuous step sensing and background health collection remain Android capabilities under existing opt-in boundaries. The web shows only intentionally synced data/manual entries.

### Family, planner and media

[`family-tools.mjs`](../web/family-tools.mjs)/[panel](../web/family-panel.mjs) implement create/join, pending approval/rejection, switch/leave, member removal, owner-controlled admins, section access, profile name/existing-photo sharing and monthly/yearly budgets. Shared writes recheck server membership/ownership. An owner cannot leave without valid handover; the audited native UI also lacks a complete visible handover action, so this is not misreported as an existing-mobile-only feature. New local profile-photo authoring remains a portable media task; existing synced thumbnails can be used.

[`planner-tools.mjs`](../web/planner-tools.mjs)/[panel](../web/planner-panel.mjs) implement native task/shopping fields, multiple lists, quantity/price/category/assignee, unavailable/bought state, event editing, month/week/agenda, repeat anchors, participants, birthdays and conflicts. Reminders retain interval, early alert and member fields. Saved alert preferences are distinct from background delivery after closing a browser.

The native phone-local focus store now binds each edit and approval append to an exact account session. Existing known-owner focus is retained; ownerless historical drafts are not assigned to a new account. Browser planner records retain their own account/family scope and do not import phone preferences or approval receipts. See [native account and approval protections](NATIVE_ACCOUNT_AND_APPROVALS.md). Broader signed-in browser and physical-device verification remains required beyond the earlier published integration checks.

Memory authoring preserves native photo/chunk contracts and bounds, operation identity and comment/reaction/photo lifetime scope. Albums, editing and on-this-day views supplement the existing gallery. Phone-local receipt/payment images have a different contract: preserving a path does not make its file browser-readable.

### Providers, research, capture and automation

[`provider-tools.mjs`](../web/provider-tools.mjs)/[panel](../web/provider-panel.mjs) mirror the free-only policy in [`Providers.kt`](../app/src/main/java/com/familyhub/app/core/ai/Providers.kt), [`FreeTierConfirmation.kt`](../app/src/main/java/com/familyhub/app/core/ai/FreeTierConfirmation.kt) and `AiRouting` in [`PlatformLogic.kt`](../app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt). Requests allow only Gemini `gemini-3.5-flash-lite` / `gemini-3.6-flash`, OpenRouter `openrouter/free`, and Groq `qwen/qwen3.8-27b`. Paid providers, custom models, search tools, plugins and routing overrides are rejected before fetch. OpenRouter requests also enforce zero price caps, disable provider fallback and explicitly disable its web/file-parser plugins. Manual/Preferred/Auto routing, explicit free fallbacks, context consent and actual reported token totals remain. User-entered price estimates affect ordering only; they cannot enable a paid model.

Each exact key needs the same free, unbilled account-configuration confirmation as Android. This is a user's statement, not verification of provider billing or a guarantee of a zero bill. Gemini is authoritative in the existing account-encrypted browser vault: an explicit Save from either Gemini settings or AI providers saves the key and confirmation, and Disconnect removes it. There is no automatic migration of a session key. Legacy keys load unconfirmed. Groq/OpenRouter keys and confirmations remain only in the signed-in account/family session and clear on refresh, sign-out, family changes or Disconnect. Phone keys are not copied; browser keys never sync to Firebase or enter exports/backups.

Credential changes invalidate pending requests, including same-key revoke/reconfirm and A → B → A/family round trips. All Gemini request paths recheck the encrypted stored revision before every attempt and after headers/body arrive; the vault rechecks its record after asynchronous decryption. Key-free cross-tab notices pause peer tabs, and authoritative reads cover delayed/missed notices. Failed saved-key mutations stay blocked for their initiating account until a later explicit successful save. Permissions, price estimates and usage are scoped to the account/family lifetime. Ordinary saved-Gemini text chat remains available after confirmation; sending family/finance/health context still needs the provider's separate section consent and the chat context control. Conversation history retains the union of prior record-context sections.

Fixed official endpoints use header-only keys, `redirect: "error"`, no cookies/cache, bounded input/output and cancellation. Errors never echo keys or response bodies. CORS failures are explained without a third-party key proxy. The exact-provider `requestTo` API has the same gate and has synthetic Node regression coverage; a dedicated browser Model Lab comparison flow is not implemented or certified by those tests. Native streaming/images/tool execution remain separate work. Protocol references: [Groq compatibility](https://console.groq.com/docs/openai), [OpenRouter Chat](https://openrouter.ai/docs/api/api-reference/chat/create-a-chat-completion), [Gemini generation](https://ai.google.dev/api/generate-content).

[`knowledge-tools.mjs`](../web/knowledge-tools.mjs)/[panel](../web/knowledge-panel.mjs) implement session-only text/file capture drafts, explicit private Knowledge filing, text research and saving chosen answers with provider metadata sources. Provider web search is visibly disabled in free-only mode, and request-level enforcement rejects attempts to enable it. Unsaved drafts clear on account/family/space changes. Research checks its initiating account/family and credential lease before showing a returned answer. Android share-sheet intake remains a different entry point. The existing [`provider-suggestions.mjs`](../web/provider-suggestions.mjs) inert-template allowlist and scriptless opaque-iframe renderer are retained for supplied/historical metadata; retaining this renderer does not enable a paid search request. Required suggestions must render safely before an answer appears; raw snippets are not persisted as knowledge.

[`automation-tools.mjs`](../web/automation-tools.mjs)/[panel](../web/automation-panel.mjs) provide browser-session rule templates/editing, explicit checks, pending review and approved private reminder/task creation using native rule fields/math. Pending plans pin source records and expire with changed context/source data. Rules do not silently execute, run a cloud scheduler or reuse Android approvals. Full native family/guardian approvals and undo remain separate. Evidence: [`PlatformScreens.kt`](../app/src/main/java/com/familyhub/app/ui/platform/PlatformScreens.kt) and `Automations` in `PlatformLogic.kt`.

### Imports, backup, utilities and service handoffs

[`import-tools.mjs`](../web/import-tools.mjs)/[panel](../web/import-panel.mjs) parse CSV statements and pasted transaction alerts locally; provide account/card/scope mapping, date/direction/confidence review, duplicate checks, row edits and selected-only import; and optionally save newer reported balance/available-credit snapshots. Accuracy shows missing links, conflicting last-four values, balance differences and duplicates, opening record editors for correction. The existing quick Personal CSV flow in [`statement-csv.mjs`](../web/statement-csv.mjs) retains statement references and **distinct repeated-occurrence identities**. Do not collapse repeated equal transactions or remove those regression cases when merging imports. PDF/XLSX, due/renewal text, merchant-rule editing and Gmail authorization remain partial workflows.

[`data-portability.mjs`](../web/data-portability.mjs)/[panel](../web/data-panel.mjs) replace the old duplicated-`family`/web-only export shape with native-compatible version-3 backup, explicit coverage, fresh authorized reads and missing-only restore. [`recycle-tools.mjs`](../web/recycle-tools.mjs)/[panel](../web/recycle-panel.mjs) restore existing tombstones with fresh scope/permission checks, excluding moved/skipped records. They do not add unreviewed purge/reset. Phone-only receipt/payment files remain compatible backup data for Android restoration, not invented browser file access.

[`utility-tools.mjs`](../web/utility-tools.mjs)/[panel](../web/utility-panel.mjs) implement native calculator precedence without `eval`, 43 unit definitions, typed currency rates, stopwatch/laps, foreground countdown, ten world-clock zones, actual QR generation/decoding and explicit translation/weather links. QR uses the MIT Nayuki encoder and Apache-2.0 jsQR, vendored with [licenses/upstream identities](../web/vendor/NOTICE.md). Tests independently decode generated ASCII/non-ASCII symbols. Camera permission is requested only by direct action; streams stop on hide/reset/page exit/completed scan or a late result from an old session. Scan text is never auto-opened.

[`services-tools.mjs`](../web/services-tools.mjs)/[panel](../web/services-panel.mjs) expose the native service website catalog and explicit Maps/Flights/LinkedIn handoffs. They open the chosen site; they do not sign into connectors, inspect authenticated foreign pages, book rides/flights or submit applications.

## Exact native hub route coverage

These are exact IDs from [`Hubs.kt`](../app/src/main/java/com/familyhub/app/ui/hub/Hubs.kt). Duplicates across hubs appear once. Destinations are browser workspaces; implementations are linked above. Machine-checked routes/status explanations are in [WEB_FEATURE_COVERAGE.json](WEB_FEATURE_COVERAGE.json).

### Cross-cutting routes

| Native route | Browser destination | Status / delivered scope |
|---|---|---|
| `finance` | Money | Available: transactions, balances, cards, loans and bookkeeping actions. |
| `assistant` | Assistant / AI providers | Partial: local answers/provider text chat; native streaming/attachments/broader execution remain. |
| `chats` | Chat | Available: messages/replies/edits/reactions/media/calls; permissions and peer-network reachability apply. |
| `family` | Family | Available: setup/membership/admin/profile/budgets within the boundaries above. |
| `safety` | Emergency information | Device boundary: shared records exist; native SOS/background location/emergency delivery need device access. |

### Health routes

| Native route | Browser destination | Status / delivered scope |
|---|---|---|
| `periods` | Health → Periods | Available: private flow/symptoms/dates/history/calendar. |
| `medicines` | Health / medicine records | Available: schedules/check-ins/stock/adherence. |
| `food` | Food records / Health | Available: diary, totals and logged-day average. |
| `vitals` | Vital records / Health trends | Available: real readings/history with separate people/units/scopes. |
| `gym` | Health → Gym | Available: plans/exercises/sets/rest/history; foreground timer boundary. |
| `workouts` | Workout records / Health | Available: manual native fields and logged workout summaries. |
| `habits` | Health / habit records | Available: daily ticks/streaks and native records. |
| `health` | Health records | Available: doctors/appointments/metadata; sensor collection is separate. |
| `emergency` | Emergency records | Available: native contacts/blood group/allergies/medical info, shared default. |

### Money routes

| Native route | Browser destination | Status / delivered scope |
|---|---|---|
| `accounts_home` | Money | Available: records/balance/history/statement adjustment, with 400-source reconciliation bound. |
| `cards` | Money | Available: credit/debit fields, cycles, outstanding/minimum/partial payments. |
| `loans_home` | Money | Available: native terms, EMI/schedule and instalment payment records. |
| `due_calendar` | Money | Available: dated dues, paid/snooze/reschedule/skip. |
| `transfer` | Money | Available: recorded transfers within one actual scope. |
| `settle` | Together | Available: native split methods and recorded repayments. |
| `insights` | Insights | Available: recorded totals/charts and specialist calculations. |
| `money_intel` | Insights | Available: recorded month comparison/change summaries. |
| `forecast` | Insights | Available: historical daily-spend forecast, not a bank forecast. |
| `fin_health` | Insights | Available: native components, unknown-data handling and reserve/net-worth estimates. |
| `budget_planner` | Insights | Available: category limits/period conversion/visible-ledger comparison. |
| `reports` | Money / Insights | Available: CSV/JSON and browser print/PDF. |
| `subscriptions` | Subscription records / Money / Insights | Available: fields, dues/payment bookkeeping and recorded-history review. |
| `recurring` | Insights | Available: review/save eligible recorded patterns as subscription/reminder records. |
| `goals` | Together / goal records | Available: contributions/withdrawals/history/progress/archive. |
| `challenges` | Together | Available: daily/weekly/52-week/no-spend math and real history. |
| `policies` | Policy records / Money | Available: metadata/renewals/premiums/due bookkeeping. |
| `categories` | Category records / transactions | Available: category/subcategory/kind/budget fields and selectors. |
| `import` | Imports | Partial: reviewed CSV/transaction text and quick Personal CSV; other formats/due text/rules/Gmail remain. |
| `accuracy` | Imports → Accuracy | Partial: checks/duplicates/record review; full merchant-rule/import-format workflows remain. |

### Home routes

| Native route | Browser destination | Status / delivered scope |
|---|---|---|
| `shopping` | Tasks and shopping | Available: lists/quantity/estimate/category/assignee/unavailable/bought state. |
| `household` | App Hub / home records | Available: household records and task/shopping workspaces. |
| `meals` | Meal records | Available: native menu/date/member/notes fields. |
| `chores` | Chore records | Available: ownership/cadence/due/completion fields. |
| `maintenance` | Maintenance records | Available: native service/renewal fields and dates. |
| `staff` | Staff records | Available: native staff/contact/payment-detail fields. |
| `home_vault` | Home-vault records | Available: asset/warranty metadata; local receipt media stays separate. |
| `vehicles` | Vehicle records | Available: vehicle/service/insurance dates; local evidence media stays separate. |
| `property` | Property records | Available: native ownership/rent/maintenance fields. |
| `pets` | Pet records | Available: native care/health/contact fields and dates. |

### Life routes

| Native route | Browser destination | Status / delivered scope |
|---|---|---|
| `birthdays` | Birthday records / Calendar | Available: native person/date/repeat fields and calendar occurrences. |
| `school` | School records | Available: native learner/class/school/contact/notes fields. |
| `travel` | Travel | Partial: shared native trip editor/itinerary/packing; wider provider-generated trip/booking workflow is separate. |
| `memories` | Memories | Available: stories/albums/bounded photos/comments/reactions/gallery. |
| `notices` | Notice records | Available: shared native notice editing. |
| `notes` | Family/private note records | Available: native notes; dedicated Private Notes stays owner-only. |
| `command_centre` | Together / Family / Decisions | Partial: brief/activity/dues/member/decision tools; native combined approval/shared-item view remains. |
| `family_inbox` | Together / Family | Partial: activity/notices/dues/member tools; native `approvals`/`shared` collections are not a complete combined inbox. |
| `decisions` | Decisions | Available: proposals/options/votes/tally and proposer/admin finalization. |

### Apps routes

| Native route | Browser destination | Status / delivered scope |
|---|---|---|
| `connectors` | Settings | Setup required: service-specific browser OAuth/redirect/token/API consent. Phone tokens are not transferred. |
| `browser` | Services / external browser | Integration required: site handoff exists; authenticated cross-origin DOM control needs separate authorization/integration. |
| `services` | Services | Available: native service directory and explicit website links. |
| `agent` | Assistant / automation / Services | Partial plus integration boundary: text help/explicit session approvals; full plans/history/tool execution remain portable work or authorized integrations. |
| `agent_cab` | Services → route handoff | Partial plus integration boundary: explicit map/route handoff; no booking or autonomous authenticated-site control. |
| `agent_jobs` | Services → job handoff | Partial plus integration boundary: explicit LinkedIn/search handoff; no career-profile agent or automatic applications. |
| `planner` | Reminders / Calendar | Available: native dated views, month/week/agenda, recurrence/conflicts. |
| `meeting_notes` | Meeting-note records | Available: native notes/participants/actions fields. |
| `tools` | Tools | Partial: exact per-tool coverage below. |
| `places` | Saved-place records | Available: native location/place/note fields. |
| `wishlist` | Saved products | Available: private/shared products, entered observed/target prices. |
| `orders` | Order records | Available: native status/return/date fields; no shopping-account sync. |
| `agent_trip` | Travel / Services | Partial: trip records and Flights handoff; generated itineraries/agent execution remain separate. |
| `projects` | Project records | Available: native steps/dependency text; no execution engine implied. |
| `knowledge` | Knowledge vault | Available: native source/content/type and explicit private capture/research filing. |
| `research` | Research and capture | Available: confirmed free-provider text research, metadata sources and chosen-answer filing. Provider web search is disabled. |
| `flashcards` | Learning / records | Available: native deck/question/answer/learner editing. |
| `study` | Learning | Available: due/reveal/grade and native 0/1/3/7/14/30-day intervals. |
| `capture_inbox` | Research and capture | Available: session-only pasted/text-file drafts and filing; Android share-sheet delivery remains native. |
| `model_lab` | AI providers / Assistant | Partial: free-model/routing/consent/price-estimate/actual-token controls and a gated exact-provider service API; a dedicated comparison/diagnostic UI, native state and streaming remain. |
| `plugins` | Settings | Partial: provider consent exists; signed-plugin catalog/capability declarations/global enable gates remain portable work. |

### Additional reminder routes

The native Reminders hub also repeats `import`, `vehicles`, `maintenance`, `policies`, `subscriptions`, `cards` and `birthdays`, already listed above.

| Native route | Browser destination | Status / delivered scope |
|---|---|---|
| `reminders` | Reminders | Partial: complete native record fields and foreground actions; reliable closed-browser delivery needs push/backend setup. |
| `alerts` | Reminders / Money dues | Partial: due/renewal views and foreground notices; no native background-alarm guarantee. |
| `documents` | Documents | Available: native metadata/expiry/renewal notes. Native itself is details-only, not a cloud file drive. |

## Exact native utility coverage

Sources: [`ToolsScreens.kt`](../app/src/main/java/com/familyhub/app/ui/tools/ToolsScreens.kt), [`ToolMath.kt`](../app/src/main/java/com/familyhub/app/ui/tools/ToolMath.kt).

| Utility ID | Browser behavior | Status / boundary |
|---|---|---|
| `calculator` | Scientific/arithmetic, angle mode, native precedence, history | Available; no JavaScript evaluation. |
| `converter` | 43 units and entered currency rate | Partial relative to all native service options; no built-in live exchange-rate feed. |
| `stopwatch` | Monotonic elapsed time, pause/resume, laps | Available in the open session. |
| `timer` | Deadline countdown and optional foreground sound | Partial: not an OS/closed-browser alarm. |
| `world_clock` | Ten zones with actual timezone/DST formatting | Available. |
| `qr` | Offline generation/SVG download/image-camera decoding | Available with explicit permission/capability checks; no automatic URL opening. |
| `translate` | Eleven languages and Google Translate handoff | Available as the native external-service handoff. |
| `weather` | Explicit entered-city weather search | Available as a handoff, not fabricated live weather. |
| `scanner` | Related flows accept images/files | Partial: standalone crop/scan-to-PDF library remains portable work. |
| `recorder` | Existing chat voice recording | Partial: standalone voice-note library remains portable work. |
| `files` | Selected files and local downloads | Partial: no Android app-private enumeration; broader browser library not implemented. |
| `device` | Browser-exposed capability/device information | Partial: no privileged Android identifiers/hardware state. |
| `network` | Browser-exposed connection information | Partial: no privileged Wi-Fi identifiers/network management. |
| `alarm` | Use the system clock | Device boundary: persistent native alarms differ from foreground timing. |
| `compass` | Honest capability label | Device boundary in this release; hardware/API/permissions vary. |
| `torch` | Honest capability label | Device boundary in this release; camera torch is not universally available. |
| `smart_home` | Honest capability label | Device boundary for IR/device controls; service APIs need authorized integration. |

## Remaining work that is genuinely portable

1. Complete command-centre/family-inbox views around native shared-item/approval collections, scoped listeners and authorization. The brief/activity tools are not identical workflows.
2. Extend assistant/agent plans/history/career-profile editing and concrete action execution with previews, per-action consent, source checks and applicable undo. Cross-site execution and connector OAuth require separately configured integrations; portable planning is not inherently native-only.
3. Add native plugin capability catalog/gates, broader Model Lab diagnostics, streaming/image requests and full family/guardian approval coverage. Browser-session rule checks already exist; a cloud scheduler is separate work.
4. Port PDF/XLSX, due/renewal text, merchant-rule editing and consented Gmail imports. Preserve repeated-occurrence identities and explicit source/scope review.
5. Add standalone scan-to-PDF/voice libraries, new profile-photo authoring and an intentional receipt/payment-media transfer contract. A phone-local path is not a web upload.
6. Compare remaining arrangement/theme/preferences and privacy/audit-history views with their actual native storage. Browser token totals are not Android's device-local history.
7. Design separately reviewed destructive purge/reset and any ownership-handover workflow. Backup/tombstone restore must not be described as those actions. A complete visible native handover was not found in this audit.

Actual platform boundaries are Health Connect/continuous sensors, native background alarms/location/SOS, phone-private files/encrypted credentials, hardware controls, cross-origin page control and third-party registration/consent. Future approved extensions, push services or backends can address some boundaries; this page does not claim those capabilities.

## Delivery checks for every future mobile feature

1. Identify the native route, collection, exact type/fields/privacy defaults and specialist actions. Implement its reachable browser counterpart in the same change where possible; update this document and [WEB_FEATURE_COVERAGE.json](WEB_FEATURE_COVERAGE.json).
2. Update `record-catalog.mjs` or an explicit specialist mapping. Preserve fields, units, dates, choices, media references, unknown properties and IDs. Do not add a destructive migration just for browser support.
3. Match defaults without moving existing records. Pin operations to actual account/family/space and current server permissions. Test colliding Personal/Family IDs.
4. Deliver list/search/empty/error/loading states, add/edit/remove and the promised specialist transitions. A tile/form/search link/demo is not a completed workflow.
5. Contract-test native money, recurrence/date, split, health-log, import identity and study rules. Preserve unknown readings/sources; never invent sensor data, citations or bank payments.
6. Handle concurrency, destination collisions, retries and stale async results. Do not clear the next account's draft when an older save finishes. Test switch/sign-out/permission-epoch/same-ID reentry during work.
7. Verify both record directions with test/emulator data: optional blanks, historical enums, signed amounts, scope collisions and media metadata. Never insert development fixtures into real user records.
8. Run `node tools/web-test/record-catalog.mjs`, `node tools/web-test/feature-coverage.mjs` and specialist tests. Partial/integration/device labels must name the actual boundary, not disguise portable work.
9. Add runtime modules/vendor assets to [service-worker precache](../web/sw.js) and deployment checks. Verify an installed offline shell, not only a warm page. Retain free-dependency licenses and upstream identities.
10. Keep logo/name outside scrolling categories and greeting/page/scope/family controls visible. Verify wheel/trackpad/touch/keyboard, narrow/short screens, focus/dialog containment, contrast and reduced motion.
11. Run [Android compile-only CI](../.github/workflows/android-compile.yml) and native unit gates for Android source changes. A source build is not an installed-phone rollout. Publish/install a release only through a separately authorized release action.

## Verification and source interpretation

Tests cover native schema drift, financial/date rules, plan read references, retry identities, signed reconciliation/source freshness, scope collisions, authority, media lifetime, import review/repeated transactions, session resets and safe provider rendering. [`WaterSyncTest.kt`](../tools/health-test/WaterSyncTest.kt) exercises the native merge/queue; Android compilation is a separate gate. Provider tests use synthetic replies, no real keys or paid calls. Vault Node tests use native WebCrypto with simulated IndexedDB delivery; the separate nine-scenario hosted browser fixture uses native IndexedDB/WebCrypto/service workers with fake Firebase/provider adapters. Its result must pass for the exact merged commit before claiming native-browser validation. No local browser was launched during this reconciliation; live signed-in two-account Firebase/device verification remains separate. Actual remote access, permissions, hardware and a newly installed Android build need integration checks.

Representative commands:

```sh
node tools/web-test/record-catalog.mjs
node tools/web-test/feature-coverage.mjs
node --test tools/web-test/provider-tools.mjs tools/web-test/provider-panel.mjs tools/web-test/provider-suggestions.mjs
node --test tools/web-test/balance-tools.mjs tools/web-test/balance-panel.mjs
node --test tools/web-test/health-tools.mjs tools/web-test/health-panel.mjs
node --test tools/web-test/coordination-tools.mjs tools/web-test/coordination-panel.mjs
node --test tools/web-test/utility-tools.mjs tools/web-test/utility-panel.mjs
```

[FEATURES.md](FEATURES.md), [WEB-AND-DESKTOP.md](WEB-AND-DESKTOP.md) and [SARAH_AI_COMPLETION_PLAN.md](SARAH_AI_COMPLETION_PLAN.md) contain intended or previously reported coverage. This audit uses executable screens/schemas/repositories and implemented browser actions. A roadmap label or shared Firebase project does not prove an unimplemented browser workflow exists.
