# SARAH AI: Android and web parity

Reviewed against Android source on `origin/main` at `1c06b51` (including the super-app hub), the existing web app, and the web parity work on 1 December 2026. This is an implementation audit, not a promise that every Android feature is already available in a browser.

The mobile app and web use the same Firebase project and record paths. Sharing a database does not automatically create a web screen for a new mobile feature. Browser support needs the matching editor, actions, calculations, access checks and tests as well as the same field names.

## What this change adds to the common record contract

[`web/record-catalog.mjs`](../web/record-catalog.mjs) defines **37 portable item editors, covering 247 Android fields**, plus two existing web fields retained for compatibility. The schema sources are [`ModuleDefs.kt`](../app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt) and [`SuperModules.kt`](../app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt). Existing records, type names, field names and collection paths are preserved.

| Group | Exact item types in the catalog |
|---|---|
| Money | `account`, `card`, `debit_card`, `loan`, `subscription`, `goal`, `challenge`, `policy`, `category`, `settle` |
| Home & living | `vault`, `vehicle`, `property`, `staff`, `maintenance`, `meal`, `chore`, `pet` |
| Family life | `notice`, `note`, `birthday`, `school` |
| Health & fitness | `health`, `medicine`, `food`, `vital`, `habit`, `workout`, `emergency` |
| Reminders & documents | `reminder`, `document` |
| Apps & productivity | `meeting_note`, `place`, `order`, `project`, `knowledge` |
| Learning | `flashcard` |

The catalog includes fields previously omitted from the web: document renewal notes, subscription payment method, credit-card reward points, a debit card's linked account, goal archive state, and reminder interval, early alert and member. Optional numbers remain `null`; dates use the same local-noon convention as Android; last-four values stay strings. Native food/workout display fields, loan EMI defaults, opening-balance dates and creation timestamps are maintained.

Privacy defaults match Android. Health records, medicines, food, vitals, habits, workouts, reminders, accounts, cards and the six included super-app modules start private. A default does not override the scope of an existing record or remove an intentional family-sharing choice. Emergency information follows Android's family-oriented default. The dedicated Private Notes page remains private.

The pure serializer accepts editor fields only. It cannot replace ownership or family metadata from form input. An update is a field patch, leaving unknown fields and phone-local photo references intact; the complete-record helper also preserves existing unknown JSON when an integration needs to move a record between scopes.

**Record editing is only one level of parity.** A loan form does not implement the loan payment engine. A medicine form does not implement dose adherence. A flashcard form does not implement a study scheduler. The matrix below keeps these separate.

### Existing specialist implementations

| Feature | Source contract | Existing work to reuse |
|---|---|---|
| Trips | `TravelModule`; `trips` collection, destination/dates/budget/travellers/itinerary/documents/packing fields | PR [#43](https://github.com/jeetsisotia/family-hub/pull/43), dedicated planner/editor. Do not create `items.type=trip`. |
| Saved products | `WishlistModule`; `items.type=product`, `price`, `targetPrice`, `priceText`, `link`, `store` | PR [#44](https://github.com/jeetsisotia/family-hub/pull/44), dedicated saved-products editor. It records a price the user saw; it does not monitor live prices. |
| Memories | `MemoriesModule`, [`MemoryScreens.kt`](../app/src/main/java/com/familyhub/app/ui/modules/MemoryScreens.kt), [`MemoryRepository.kt`](../app/src/main/java/com/familyhub/app/data/remote/MemoryRepository.kt) | PR [#45](https://github.com/jeetsisotia/family-hub/pull/45), memory/photo viewing. Authoring photos, reactions and comments is a separate workflow; a viewer is not full parity. |

## Functional coverage and remaining work

“Existing” below means a concrete web implementation was present during the audit. “Catalog” means the new common record contract covers that record editor; it does not certify its specialist actions. Upgrade a partial row only after the corresponding browser flow and cross-platform record have been verified.

| Area | Android implementation evidence | Web implementation and remaining gap |
|---|---|---|
| Brand and navigation | [`HomeScreen.kt`](../app/src/main/java/com/familyhub/app/ui/home/HomeScreen.kt), header outside its scrolling content; [`Hubs.kt`](../app/src/main/java/com/familyhub/app/ui/hub/Hubs.kt) | Existing categories and scope selector. This layout change keeps brand, greeting, category and scope controls visible and lets the category list scroll independently. Verify mouse wheel, keyboard, touch, short desktop windows and narrow layouts. |
| App Hub | `Hubs.kt`, `AppHubSections`, `HubScreen` | Existing web `renderAppDirectory` lists available web pages. The catalog supplies the additional portable record modules. A directory tile alone is not feature parity. |
| Sign-in and realtime data | [`RecordRepository.kt`](../app/src/main/java/com/familyhub/app/data/remote/RecordRepository.kt); [`SYNC.md`](SYNC.md) | Existing Google sign-in, shared/private listeners, active-family following, cached data and account/family isolation. Native concurrent-edit detection is stronger; a web stale-record overwrite prompt remains a distinct requirement. |
| Scope and permissions | [`Permissions.kt`](../app/src/main/java/com/familyhub/app/family/Permissions.kt); Firestore rules | Existing Personal/Family/Everything filters and scoped paths. New editors must honor section access and actual record scope. A filter is not authorization; Firestore rules remain the authority. |
| Transactions and transfers | `FinanceModule`; [`Ledger.kt`](../app/src/main/java/com/familyhub/app/money/Ledger.kt) | Existing add/edit/delete, filters, search, bulk changes, privacy moves and exports. Verify native transfer/card-payment accounting, custom category/subcategory selection, debit-account matching and payment fields in each specialized flow. |
| Accounts and reconciliation | `AccountsModule`; [`FinanceScreens.kt`](../app/src/main/java/com/familyhub/app/ui/money/FinanceScreens.kt) | Catalog covers account CRUD and opening balance/date. Full native parity also needs computed balance, account history and “match bank balance” adjustments; a monthly-spend total is not an account balance. |
| Credit and debit cards | `CardsModule`, `DebitCardsModule`, `Ledger.kt` | Catalog covers card fields, rewards and linked debit accounts. Statement cycles, outstanding/available credit, minimum due and payment actions require the finance engine. Card payments must not count as new spending. |
| Loans and EMI payments | `LoansModule`, `Ledger.emi`, loan schedules in `FinanceScreens.kt` | Catalog computes a missing EMI and retains the native terms. Amortization schedules, outstanding principal, paid instalments and pay-instalment actions are separate finance workflows. |
| Bills, premiums and dues | `PoliciesModule`, `SubscriptionsModule`; native due-calendar functions in `FinanceScreens.kt` | Catalog covers source records. Native “paid”, partial/minimum payment, snooze, reschedule, skip, linked payment and proof handling must use the same due/payment identity. Merely ticking a reminder does not pay a bill. |
| Categories and budgets | `CategoriesModule`; [`Phase3Screens.kt`](../app/src/main/java/com/familyhub/app/ui/family/Phase3Screens.kt) | Catalog covers custom categories, parent categories, kind and category budget. Transaction selectors must consume these records. Existing family budget display does not provide the native budget-edit workflow. |
| Savings and splitting | `GoalsModule`, `ChallengesModule`, `SettleModule`; [`Split.kt`](../app/src/main/java/com/familyhub/app/money/Split.kt), [`ChallengeScreens.kt`](../app/src/main/java/com/familyhub/app/ui/family/ChallengeScreens.kt) | Catalog covers data, archive/completion metadata and exact/percent/share inputs. Challenge schedules, no-spend computation, fewest-payment settlement and recording a settlement payment remain specialist logic. |
| Insights and reports | [`InsightsScreen.kt`](../app/src/main/java/com/familyhub/app/ui/money/InsightsScreen.kt), [`ForecastScreen.kt`](../app/src/main/java/com/familyhub/app/ui/money/ForecastScreen.kt), `Phase3Screens.kt` | Existing web totals, charts, month comparison, forecast, savings/debt scenarios, CSV/JSON and print. Compare formulas with the native engine; do not count hypothetical simulations as saved financial actions. |
| Imports and accuracy | [`ImportScreen.kt`](../app/src/main/java/com/familyhub/app/ui/money/ImportScreen.kt), [`StatementImportScreen.kt`](../app/src/main/java/com/familyhub/app/ui/money/StatementImportScreen.kt), [`AccuracyScreen.kt`](../app/src/main/java/com/familyhub/app/ui/money/AccuracyScreen.kt) | Web still needs reviewable pasted alerts/CSV statement import, confidence and duplicate handling, merchant rules and accuracy actions. These are browser-portable. Native Android share intake and Gmail consent are separate integrations. The older “reads the inbox” feature description is superseded by Share/Paste SMS. |
| Calendar and reminders | `CalendarModule`, `RemindersModule`; [`ReminderRules.kt`](../app/src/main/java/com/familyhub/app/work/ReminderRules.kt), [`Phase2Screens.kt`](../app/src/main/java/com/familyhub/app/ui/family/Phase2Screens.kt) | Existing reminders, completion/snooze and basic event creation/list. Catalog adds full reminder fields. Event editing, recurrence, participants, alerts, month grid and conflict display need complete browser behavior. Background delivery after closing the browser is a separate platform limitation. |
| Tasks, shopping and chores | `HouseholdModule`, `ShoppingModule`, `ChoresModule`; `Phase2Screens.kt` | Existing task/shopping creation and completion; catalog covers chores. Native shopping quantity, estimated price, list name, category, assignee and unavailable status should all remain editable. Multi-list and planner summaries need equivalent actions. |
| Home, property and upkeep | `VaultModule`, `VehiclesModule`, `PropertyModule`, `StaffModule`, `MaintenanceModule`, `PetsModule`, `MealsModule` | Catalog covers their editable fields and dates. Existing web document rows sometimes used a generic document editor for other types; the editor must route by the exact item type. Phone-local receipt images remain preserved references, not browser uploads. |
| Documents and insurance | `DocumentsModule`, `PoliciesModule` | Catalog covers metadata and renewal tracking. Android's document module itself says details only/no file uploads. Do not promise a document cloud-drive feature that neither implementation has. |
| Family notes, notices and school | `NotesModule`, `NoticesModule`, `BirthdaysModule`, `SchoolModule` | Existing dedicated private notes; catalog adds the shared/native record forms and completion/repeat metadata. These records must be discoverable through their own module and global search. |
| Family setup and administration | [`FamilyScreens.kt`](../app/src/main/java/com/familyhub/app/ui/modules/FamilyScreens.kt), [`FamilyRepository.kt`](../app/src/main/java/com/familyhub/app/data/remote/FamilyRepository.kt) | Existing member list, role/status display, invite copying and family switch. Create/join, pending approval/rejection, remove member, owner-controlled admin roles, section access, profile settings and family-budget editing remain concrete browser gaps unless separately implemented. |
| Family activity and coordination | [`Phase1Screens.kt`](../app/src/main/java/com/familyhub/app/ui/family/Phase1Screens.kt), [`Phase4Screens.kt`](../app/src/main/java/com/familyhub/app/ui/family/Phase4Screens.kt), [`LifeScreens.kt`](../app/src/main/java/com/familyhub/app/ui/platform/LifeScreens.kt) | Native activity timeline, weekly brief, command centre and combined family inbox have no equivalent complete web view. Their source data is portable. Keep `updatedByUid`/`updatedByName` on browser writes so native activity attribution remains accurate. |
| Decisions | `LifeScreens.kt`, `DecisionsScreen`, `DecisionCard` | Native `items.type=decision` is outside ModuleDefs: options, votes, open/decided status and result. A dedicated create/vote/finalize flow is required; the generic item count does not cover it. |
| Manual health records | `HealthModule`, `MedicinesModule`, `FoodModule`, `VitalsModule`, `HabitsModule`, `WorkoutsModule`; [`HealthScreen.kt`](../app/src/main/java/com/familyhub/app/ui/health/HealthScreen.kt) | Existing medicine/vital/workout summaries; catalog adds their editors. Medicine doses/taken logs, water, daily habit ticks/streaks and trend views are separate portable workflows. Keep sensitive data out of assistant context. |
| Period tracking | [`PeriodScreen.kt`](../app/src/main/java/com/familyhub/app/ui/health/PeriodScreen.kt), [`PeriodMath.kt`](../app/src/main/java/com/familyhub/app/ui/health/PeriodMath.kt) | Native `type=period` is private-only and uses its own editor/calendar/math; it is not in ModuleDefs. This needs a dedicated browser implementation, not a family-share checkbox or a generic health form. |
| Fitness coach and gym | [`FitnessCoachScreen.kt`](../app/src/main/java/com/familyhub/app/ui/fitness/FitnessCoachScreen.kt), [`GymScreens.kt`](../app/src/main/java/com/familyhub/app/ui/fitness/GymScreens.kt), [`fitness-coach.mjs`](../web/fitness-coach.mjs) | Existing web offline coach, private workout logging and weekly-reminder creation. Coach profiles are local to each device, not synced preferences. Native exercise library, gym sets, rest timer, personal bests and session history are more than a workout-duration record. |
| Health sensors | [`HealthConnectSync.kt`](../app/src/main/java/com/familyhub/app/health/HealthConnectSync.kt), [`StepTracker.kt`](../app/src/main/java/com/familyhub/app/health/StepTracker.kt) | Health Connect, Android step sensor and continuous native collection stay on the phone. Web may show only intentionally synced summaries/manual entries. Missing sensor readings must not become invented values. |
| Meeting notes, places, orders, projects and knowledge | `SuperModules.kt` | Catalog covers all native fields and scope defaults. Orders are entered by hand; there is no shopping-account sync. Project steps/dependencies are stored text, not a dependency execution engine. Saved knowledge preserves content and URL. |
| Flashcards and learning | `FlashcardsModule`; `LifeScreens.kt`, `StudyScreen` | Catalog covers deck/question/answer/learner. Reveal, grade and next-review scheduling require the native study logic, not just editing the card. |
| Research and capture | `LifeScreens.kt`, `ResearchScreen`, `CaptureInboxScreen` | Knowledge entries are portable. Research generation needs the configured provider and truthful source handling; incoming Android shares use local capture storage. Neither a knowledge form nor a search link implements the full workflow. |
| Chat and calls | Existing Android chat/call screens and [`web/app.js`](../web/app.js) media/call functions | Existing web chat, replies/edits, reactions, photos/files/voice, read/typing state, one-to-one and group calls. Media/session isolation tests exist. STUN-only calls cannot promise reachability on every network; do not label this gap as a missing button. |
| Assistant and connected services | [`PlatformScreens.kt`](../app/src/main/java/com/familyhub/app/ui/platform/PlatformScreens.kt), [`ConnectorsScreen.kt`](../app/src/main/java/com/familyhub/app/ui/platform/ConnectorsScreen.kt), native assistant code | Existing local web money answers, Gemini questions and limited reminder actions. Native provider routing, supported connectors, confirmation/undo workflows and local encrypted secrets are broader. New web integrations need their own consent/token handling; never copy phone keys or imply approvals transfer. |
| Automations and approval centre | `PlatformScreens.kt`, `AutomationsScreen`, `ApprovalsScreen` | Native rules/pending approvals are device-local and execute on open/data changes, not a guaranteed cloud scheduler. Browser authoring/execution is portable work with explicit action confirmation; it is currently separate from web reminder scheduling. |
| Browser and agents | [`BrowserScreen.kt`](../app/src/main/java/com/familyhub/app/ui/browser/BrowserScreen.kt), [`AgentScreens.kt`](../app/src/main/java/com/familyhub/app/ui/agent/AgentScreens.kt) | An ordinary web page can open service links, but cannot reproduce an Android WebView's unrestricted inspection/control of another site's authenticated DOM. Cab/job/browser agent flows require an approved extension/backend integration or an honest external handoff. |
| Utilities | [`ToolsScreens.kt`](../app/src/main/java/com/familyhub/app/ui/tools/ToolsScreens.kt) | Calculator, unit conversion, stopwatch, foreground timer, world clock and QR generation are browser-portable. Camera/recording/QR scan depend on supported APIs and permission. Torch, compass, IR, Android device/network details and local file access need capability checks; some remain native. |
| Backup, restore and deleted data | [`DataToolsScreen.kt`](../app/src/main/java/com/familyhub/app/ui/settings/DataToolsScreen.kt) | Baseline web export had a duplicated `family` property and a format Android could not import. A durable fix needs native-compatible type/timestamp encoding, explicit coverage, fresh reads and missing-only restore. Native recycle bin, purge and backup-before-reset are separate actions; exporting currently loaded rows is not a complete backup. |
| Offline and notifications | [`web/sw.js`](../web/sw.js), Firestore cache, Android worker code | Existing shell/cache and foreground notifications. Each new `.mjs` must be precached and included in deployment checks. Web cannot claim Android restart alarms or reliable closed-tab notifications without the necessary push/backend setup. Test the installed PWA offline, not only a warm page. |

## Delivery checks for every future mobile feature

1. **Update both inventories.** Identify the Android route, collection, exact item type, fields and specialist actions. Add the web destination and update this matrix. A new item in `ModuleDefs.kt` or `SuperModules.kt` must have a schema or an explicit specialist mapping.
2. **Keep the storage contract.** Use the existing personal/family paths and native field keys, enum values, local-noon dates and numeric units. Preserve unknown properties, media references and record IDs. Do not introduce a destructive migration to create browser support.
3. **Separate defaults from authorization.** Match native privacy defaults for new records. Respect the existing record's actual scope, section permission and creator rules. Pin every async read/write to its captured account/family session; discard results after a switch.
4. **Deliver the full user action.** An entry must have a reachable list, useful empty state, add/edit/delete, error state and the specialist actions its screen promises. Update global search routing and relevant Home/summary cards. Do not link every unknown type to Documents.
5. **Preserve calculations and derived fields.** Reuse or contract-test native money, date/repeat, split, health-log and study rules. Updating a loan amount must not manufacture a payment; updating a reminder must not clear a bill.
6. **Handle concurrent/offline work.** Preserve new fields on old records; report rejected writes; avoid wiping a newer draft after an async save. Verify active-family changes and account sign-out while forms/media loads are in flight.
7. **Verify the record on both platforms.** Create and edit with the same fields in web and Android, including private/shared copies with identical document IDs, optional blanks, historical enum values and media metadata. Use test data and an emulator/test project where writes are needed.
8. **Run the pairing gate.** `node tools/web-test/record-catalog.mjs` compares every native generic item schema, privacy default, required field, input type, label/unit and choice list. Keep it in Pages and unit-test CI. It is a cross-platform contract test, not a replacement for specialist tests or browser interaction checks.
9. **Include the offline artifact.** Add new local modules/assets to service-worker precache and Pages file validation. Verify the fixed header/sidebar layout, keyboard access, focus, dialogs, contrast, reduced motion and narrow screens.
10. **Document actual boundaries.** Mark sensor/background/third-party integration limitations where they affect the action. Do not market a saved-product form as live price tracking, an order log as account integration or a record catalog as complete Android parity.

## Catalog integration reference

```js
import {
  RECORD_SPECS, RECORD_GROUPS, getRecordDefaults, resolveFieldOptions,
  isRecordFieldVisible, serializeRecordValues, recordDateInput,
} from "./record-catalog.mjs";

const spec = RECORD_SPECS[type];
const draft = existing || getRecordDefaults(type, { userName, now: Date.now() });
// Render spec.fields as [key, label, kind, required]. Arrays are selects.
// Boolean fields use checked, not the checkbox's string value.
// Use fieldMeta for dynamic choices, visibility and input constraints.
const patch = serializeRecordValues(type, formValues, { existing, userName });
// updateDoc(existingReference, {...patch, updatedAt, updatedByUid, updatedByName})
// The UI/session layer decides the destination; formValues never decides it.
```

`dateKey` is a convenience alias for the first native `dateKeys` entry; retain `dateKeys` when a record has several deadlines. `externalMediaFields` records fields intentionally omitted from the text editor. The catalog has no dependencies, Firebase access, DOM access or side effects on user data.

### Source interpretation

[`FEATURES.md`](FEATURES.md), [`WEB-AND-DESKTOP.md`](WEB-AND-DESKTOP.md) and [`SARAH_AI_COMPLETION_PLAN.md`](SARAH_AI_COMPLETION_PLAN.md) describe intended or reported coverage. This matrix uses executable screens, schemas and repositories to distinguish existing behavior from a roadmap. In particular, a phone-only storage choice is different from a browser impossibility, and an Android feature marked complete does not imply that its web counterpart exists.
