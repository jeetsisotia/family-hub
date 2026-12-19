# App-wide navigation redesign — first implementation slice

Owner direction (19–20 Dec 2026): all pages and all categories, one logical place for each feature, no repeated entire menu inside a child, improve useful information and actions rather than removing functionality. Existing v2.5.0–2.5.9 / RQ-25-01/04. Money first during v2.2 closure, then Health and all remaining flows. This branch is dependent on the accounting candidate and category selector; it must be rebased after those decisions, not merged ahead of them.

Evidence: source audit and local static regression only; not Android compilation, CI, rendered review, independent QA, or owner physical acceptance. Source inventory includes 203 static QA routes plus two production primary-tab route names (family and chats). The matrix includes forms, alternate entry routes and debug scenarios, not 203 unique customer-facing pages. Parameterized details additionally require runtime checks. No records, schema, signing, production data or release gates changed.

Local validation: source route audit and matrix check pass; debug-fixture gate passes; duplicate-injection negative control rejects duplicate ownership. The local QA planner selftest reports the same two failures as the untouched local accounting snapshot (screen file selects only its routes; FinanceHome e2e scope expected Money but widened to all). Do not narrow coverage or treat these as redesign regressions; re-run on the rebased, authoritative candidate.

## Design principles and page purpose

Keep Home / Explore / SARAH / You; evaluate any larger tab change only with the already required visual preview. The Home dashboard shows relevant next actions (due soon, recent spending, today's events, medicine due, SOS), never an entire directory. Explore is the canonical primary feature catalogue with direct entries; inline expand/collapse and search are appropriate. Detail routes lead to specific records. The primary category label, page name, icon, scope, date range, valid actions and Back behavior need to agree. Avoid repeated headings and cards, hidden required actions, misleading figures and redundant generic links. All settings belong in their one relevant Settings/You section, not a second feature catalogue.

| Area | Useful primary information / actions | Acceptance journey |
|---|---|---|
| Money | Finance overview: monthly income, spend, net, budget and relevant activity. Transactions: actual entries, search/date/category filters, details and reconciled edits. Accounts/cards/loans: actual balances, status, due amounts, instrument/transaction detail; not another Money directory. All ledger entries is distinct: bills, transfers, EMI and broader record tools. Budgets: family budget and category limits. Reports/insights: defined period, drilldown, no assumed duplicate implementation. | Add/import → verify account/currency/scope → categorize → review → refund/transfer/loan → export; no double-count/reversal drift. Verify owner budget edit preserved. |
| Health | Health overview shows steps, sleep, readings, trends, today and genuinely due care; Gym and Workouts their actual sessions; Medicines schedule/take/undo/inventory; records with filters and private/shared consent. No medical judgement or repeated feature list. | Same medicine multiple varying doses/units, missed/undo/stock, period privacy, trend and history, role/scope, Health Connect and notifications. |
| Life | Calendar timeline, daily plan, tasks, reminders, due soon and habits with clear date and recurrence. A renewal is a linked source record, not a navigation catalogue. | Create/edit occurrence, skip/reschedule, overdue/reboot/timezone, notification opens exact event. |
| Family | Membership, inbox, decisions, birthdays, school, notices, staff, emergency and communication. Family actions travel with permissions and active space. You is account membership/settings; a direct member/invite shortcut is contextual. | Invite / accept / permission downgrade / account switch; chat/call; shared records; emergency/privacy. |
| Home & Living | Shopping, household, meals, chores, maintenance, vault, property, pets, orders and saved products are separate useful records. | Add task/list; assign/complete; record purchase linked to Money; inventory/returns and reminder. |
| Travel & Vehicles | Trips/itinerary, vehicles, saved places; cab/trip agent shows real status, cost and consent. | Trip plan, edit and cancel, vehicle expiry, supported booking with review; no invented confirmations. |
| Work & Learning | Documents, notes, projects, job applications, career profile, research, flashcards, meetings. | Capture → search → edit/export; resumable job workflow and user-controlled submission; attachment and privacy. |
| Studio & Tools | Task runners, browser, services, utilities, memories, AI action approvals and automation where useful. Keep browser/assistant separate roles, not multiple competing task managers. Settings owns AI providers, memory, connectors, plugin toggles and app design. | Ask, browse, private tabs, user takeover, uncertain action receipt, revoke consent and clear private data. |
| You / Settings | Account and family membership, privacy, accessibility/theme/language, dedicated sound/notifications, background/battery, data/backup and help. No duplicate general feature menu. | Search settings, edit once and see the same value everywhere, account switch and revoke, backup/restore and onboarding. |

## Implementation in this branch

- Explore catalogue covers former Money/Health/Home/Life/reminder/app hub children directly or in their canonical Settings entries; remove top-level nested catalogue-only tiles. Added direct ledger, transactions, statement import, missing Money tools, Workouts and Doctors & records, Chores, Home vault, Due soon, and Weekly brief. Settings controls removed from Studio & Tools duplicate listing. Preserve legacy routes and genuine contextual paths rather than deleting functions.
- Finance and generic ledger screen no longer render MoneyShortcuts; Finance retains month, category/transaction drilldowns and Add. All ledger entries is titled distinctly and omits the redundant financial overview/summary. Owner-only family budget operation is moved to Budgets with valid positive amount, save feedback and a failure state.
- Health overview no longer repeats the Health catalogue. Life holds reminders/habits, Family holds emergency info.
- Registered two previously unregistered ExtraRoute destinations (forecast and fin_health) and added finance_all to the Demo route inventory. Existing permissions are still enforced; menu section visibility now classifies finance sibling routes and the finance/health overview directly. Family discovery keeps only reviewed existing/space-aware new entries (accounts, cards, loans, transactions, chores, vault and alerts); mixed-scope screens remain reachable in Personal/search as previously supported, pending an explicit scope audit. Do not claim all legacy screens are scope-correct.
- Keep older menu routes for bookmarks, saved shortcuts and legacy Home/More links pending next compatibility slice. Do not drop saved configuration. The whole app is not yet visually redesigned.

## Remaining acceptance / priority

1. Accounting release blockers first. Integrate and rebase selector/navigation separately; exact head Android compile, all mandatory CI, independent reviewer and well-scoped release. Add the standalone navigation audit as a mandatory QA-plan assertion in the next reviewed branch, preserving fail-closed existing gates.
2. Visual previews and full rendered navigation across both spaces (all 205 route names plus parameterized destinations); compare actual control visibility and route titles, back stack, notifications, search, aliases, keyboard, empty/error, font scale/contrast/touch targets. Do not claim no regressions without that evidence.
3. Audit/redirect remaining Home/legacy More/hub directory links without losing contextual drilldowns or custom settings; review family/AI approval and account settings labels. One visual system across all pages: category colors, icon styles, cards, title spacing, no duplicate content. Remove redundant controls only after comparing the role and effect.
4. Check Family vs Personal on all financial reports, forecast, budget planner, loan/card details and mixed-scope sources; validate same-scope rounding, dates, amounts and metric labels. The video flags ambiguity, not verified incorrect calculations. Make scope explicit and fix independently tested value defects separately. Preserve all owner/safety/security semantics.
5. Walk every detailed real-life workflow above and the actual forms, including transaction action relevance and placement, refund and loan semantics, medicine quantities/migration, device notification behavior, settings, permissions, AI/browser consent and cross-client parity. New work follows approved milestone order and managed CI; no new cost. Owner physical checks separate.

## Parameterized route families

The source dispatcher also handles transactions_category:, txn:, agent_hub:, acct:, ccard:, loan:, inv:, chat:, memory:, browser:, tool:, webagent:, cab:, trip:, and edit:<module>:<scope>:<id>. These are specific contextual destinations, not new top-level categories. Each requires appropriate back/deep-link/role/scope and restore-state testing. Static route coverage cannot prove correct parameter combinations.

## Source-derived route placement register

NAVIGATION SOURCE AUDIT: PASS — 93 direct discovery routes; {'context/QA': 34, 'canonical': 93, 'settings': 23, 'compatibility': 6, 'QA hook': 5, 'form': 44}

| Route | Placement | Canonical owner / contextual purpose |
|---|---|---|
| `access_sheet` | context/QA | Family / member access |
| `accounts` | context/QA | Money / Accounts / Manage all |
| `accounts_home` | canonical | Explore / Money / Accounts |
| `accuracy` | canonical | Explore / Money / Accuracy check |
| `activity` | canonical | Explore / Family / Activity |
| `agent` | canonical | Explore / Studio & Tools / AI tasks |
| `agent_cab` | canonical | Explore / Travel & Vehicles / Book a cab |
| `agent_hub` | context/QA | SARAH / agent discovery |
| `agent_jobs` | canonical | Explore / Work & Learning / Job applications |
| `agent_tasks` | canonical | Explore / Studio & Tools / Tasks for me |
| `agent_trip` | canonical | Explore / Travel & Vehicles / Plan a trip |
| `ai_home` | context/QA | SARAH / agent landing |
| `ai_memory` | settings | Settings / AI |
| `ai_providers` | settings | Settings / AI |
| `ai_recat` | context/QA | SARAH / money action test |
| `ai_settings` | settings | Settings / AI |
| `alerts` | canonical | Explore / Life / Due soon |
| `app_design` | settings | Settings / Appearance |
| `appearance` | settings | Settings / Appearance |
| `approvals` | canonical | Explore / Studio & Tools / Approvals |
| `apps_hub` | compatibility | Explore (alternate route) |
| `arrange` | settings | You / Personalization |
| `arrange_home` | settings | You / Personalization |
| `ask` | context/QA | SARAH |
| `assistant` | canonical | Explore / Studio & Tools / SARAH |
| `assistant_family` | context/QA | SARAH / contextual family actions |
| `assistant_new` | context/QA | SARAH / new chat |
| `assistant_tidy` | context/QA | SARAH / test actions |
| `assistant_voice` | context/QA | SARAH / voice |
| `automations` | canonical | Explore / Work & Learning / Automations |
| `birthdays` | canonical | Explore / Family / Birthdays |
| `browser` | canonical | Explore / Studio & Tools / Browser |
| `budget_planner` | canonical | Explore / Money / Budgets |
| `calendar` | canonical | Explore / Life / Calendar |
| `call_keyboard` | QA hook | Synthetic diagnostic only |
| `calls` | canonical | Explore / Family / Calls |
| `capture_inbox` | canonical | Explore / Life / Captured |
| `card_list` | context/QA | Money / Credit cards / Manage all |
| `cards` | canonical | Explore / Money / Credit cards |
| `career_profile` | canonical | Explore / Work & Learning / Career profile |
| `categories` | canonical | Explore / Money / Categories |
| `challenges` | canonical | Explore / Money / Savings challenges |
| `chat_list` | context/QA | Family / Chat (primary tab alias) |
| `chats` | canonical | Explore / Family / Chat |
| `children` | settings | You / membership |
| `chores` | canonical | Explore / Home & Living / Chores |
| `command_centre` | canonical | Explore / Family / Command centre |
| `connectors` | settings | Settings / Connected apps |
| `data_tools` | settings | Settings / Data & backup |
| `debit_cards` | context/QA | Money / Accounts / debit cards |
| `decisions` | canonical | Explore / Family / Decisions |
| `documents` | canonical | Explore / Work & Learning / Documents |
| `due_calendar` | canonical | Explore / Money / Bills due |
| `duplicates` | context/QA | Money / Accuracy check |
| `emergency` | canonical | Explore / Family / Emergency info |
| `families` | settings | You / membership |
| `family` | canonical | Explore / Family / Members |
| `family_inbox` | canonical | Explore / Family / Family inbox |
| `family_tab` | context/QA | Family / Members (primary tab alias) |
| `fin_health` | canonical | Explore / Money / Financial health |
| `finance` | canonical | Explore / Money / Finance |
| `finance_all` | canonical | Explore / Money / All ledger entries |
| `flashcards` | canonical | Explore / Work & Learning / Flashcards |
| `food` | canonical | Explore / Health / Food diary |
| `forecast` | canonical | Explore / Money / Month-end forecast |
| `form:accounts` | form | Money / Accounts / Manage all / form |
| `form:birthdays` | form | Explore / Family / Birthdays / form |
| `form:calendar` | form | Explore / Life / Calendar / form |
| `form:card_list` | form | Money / Credit cards / Manage all / form |
| `form:categories` | form | Explore / Money / Categories / form |
| `form:challenges` | form | Explore / Money / Savings challenges / form |
| `form:chores` | form | Explore / Home & Living / Chores / form |
| `form:debit_cards` | form | Money / Accounts / debit cards / form |
| `form:documents` | form | Explore / Work & Learning / Documents / form |
| `form:emergency` | form | Explore / Family / Emergency info / form |
| `form:finance` | form | Explore / Money / Finance / form |
| `form:flashcards` | form | Explore / Work & Learning / Flashcards / form |
| `form:food` | form | Explore / Health / Food diary / form |
| `form:goals` | form | Explore / Money / Savings goals / form |
| `form:habits` | form | Explore / Life / Habits / form |
| `form:health` | form | Explore / Health / Doctors & records / form |
| `form:home_vault` | form | Explore / Home & Living / Home vault / form |
| `form:household` | form | Explore / Home & Living / Household / form |
| `form:knowledge` | form | Explore / Work & Learning / Knowledge vault / form |
| `form:loans` | form | Money / Loans / Manage all / form |
| `form:maintenance` | form | Explore / Home & Living / Maintenance / form |
| `form:meals` | form | Explore / Home & Living / Meal planner / form |
| `form:medicines` | form | Explore / Health / Medicines / form |
| `form:meeting_notes` | form | Explore / Work & Learning / Meeting notes / form |
| `form:memories` | form | Explore / Studio & Tools / Memories / form |
| `form:notes` | form | Explore / Life / Family notes / form |
| `form:notices` | form | Explore / Family / Notice board / form |
| `form:orders` | form | Explore / Home & Living / Orders & returns / form |
| `form:pets` | form | Explore / Home & Living / Pets / form |
| `form:places` | form | Explore / Travel & Vehicles / Saved places / form |
| `form:policies` | form | Explore / Money / Insurance policies / form |
| `form:projects` | form | Explore / Work & Learning / Projects / form |
| `form:property` | form | Explore / Home & Living / Property / form |
| `form:reminders` | form | Explore / Life / Reminders / form |
| `form:school` | form | Explore / Family / School / form |
| `form:settle` | form | Explore / Money / Settle up / form |
| `form:shopping` | form | Explore / Home & Living / Shopping list / form |
| `form:staff` | form | Explore / Family / Staff / form |
| `form:subscriptions` | form | Explore / Money / Subscriptions / form |
| `form:travel` | form | Explore / Travel & Vehicles / Travel / form |
| `form:vehicles` | form | Explore / Travel & Vehicles / Vehicles / form |
| `form:vitals` | form | Explore / Health / Vitals / form |
| `form:wishlist` | form | Explore / Home & Living / Saved products / form |
| `form:workouts` | form | Explore / Health / Workouts / form |
| `form_edit_expense` | context/QA | Money / expense edit form |
| `form_expense` | context/QA | Money / expense form |
| `fx_report` | canonical | Explore / Money / Foreign currency |
| `goals` | canonical | Explore / Money / Savings goals |
| `group_call` | QA hook | Synthetic diagnostic only |
| `group_ringing` | QA hook | Synthetic diagnostic only |
| `gym` | canonical | Explore / Health / Gym |
| `habits` | canonical | Explore / Life / Habits |
| `health` | canonical | Explore / Health / Doctors & records |
| `health_hub` | canonical | Explore / Health / Health overview |
| `home` | context/QA | Home |
| `home_hub` | compatibility | Explore / Home & Living (legacy catalogue) |
| `home_scrolled` | context/QA | Home / QA scroll state |
| `home_vault` | canonical | Explore / Home & Living / Home vault |
| `household` | canonical | Explore / Home & Living / Household |
| `import` | canonical | Explore / Money / Import bank alerts |
| `import_shared` | context/QA | Capture / system share |
| `insights` | canonical | Explore / Money / Insights |
| `investments_home` | canonical | Explore / Money / Investments |
| `knowledge` | canonical | Explore / Work & Learning / Knowledge vault |
| `life_hub` | compatibility | Explore / Family (legacy life catalogue) |
| `loans` | context/QA | Money / Loans / Manage all |
| `loans_home` | canonical | Explore / Money / Loans & EMIs |
| `maintenance` | canonical | Explore / Home & Living / Maintenance |
| `meals` | canonical | Explore / Home & Living / Meal planner |
| `medicines` | canonical | Explore / Health / Medicines |
| `meeting_notes` | canonical | Explore / Work & Learning / Meeting notes |
| `memories` | canonical | Explore / Studio & Tools / Memories |
| `merchant_rules` | canonical | Explore / Money / Category rules |
| `model_lab` | canonical | Explore / Studio & Tools / Model lab |
| `money_features` | compatibility | Explore / Money (legacy catalogue; redirect in later slice) |
| `money_intel` | canonical | Explore / Money / Money insights |
| `money_plans` | canonical | Explore / Money / Plans & reviews |
| `more` | compatibility | Explore (legacy More layout) |
| `notes` | canonical | Explore / Life / Family notes |
| `notices` | canonical | Explore / Family / Notice board |
| `notifications` | context/QA | Home / attention inbox |
| `omni` | canonical | Explore / Studio & Tools / AI command center |
| `orders` | canonical | Explore / Home & Living / Orders & returns |
| `periods` | canonical | Explore / Health / Periods |
| `pets` | canonical | Explore / Home & Living / Pets |
| `places` | canonical | Explore / Travel & Vehicles / Saved places |
| `planner` | canonical | Explore / Life / Daily planner |
| `plugins` | settings | Settings / Advanced |
| `policies` | canonical | Explore / Money / Insurance policies |
| `privacy` | settings | You / privacy |
| `profile` | settings | You / profile |
| `profile_hub` | settings | You (legacy profile hub) |
| `projects` | canonical | Explore / Work & Learning / Projects |
| `property` | canonical | Explore / Home & Living / Property |
| `recurring` | canonical | Explore / Money / Recurring payments |
| `reminders` | canonical | Explore / Life / Reminders |
| `reminders_hub` | compatibility | Explore / Life (legacy renewal catalogue) |
| `reports` | canonical | Explore / Money / Reports |
| `research` | canonical | Explore / Work & Learning / Research studio |
| `safety` | canonical | Explore / Family / Safety & SOS |
| `school` | canonical | Explore / Family / School |
| `search` | context/QA | Home / global search |
| `search_q` | context/QA | Search / synthetic query |
| `services` | canonical | Explore / Studio & Tools / Services |
| `settings` | settings | You / Settings |
| `settle` | canonical | Explore / Money / Settle up |
| `shared_with_me` | canonical | Explore / Family / Shared with you |
| `sheet_transaction` | context/QA | Money / transaction detail |
| `shopping` | canonical | Explore / Home & Living / Shopping list |
| `sos` | context/QA | Family / Safety + Home SOS |
| `space_sharing` | settings | You / privacy |
| `spaces` | settings | You / active space |
| `staff` | canonical | Explore / Family / Staff |
| `statement_import` | canonical | Explore / Money / Import statement |
| `study` | canonical | Explore / Work & Learning / Learning |
| `subscriptions` | canonical | Explore / Money / Subscriptions |
| `sync_offline` | QA hook | Synthetic diagnostic only |
| `sync_saved` | QA hook | Synthetic diagnostic only |
| `tools` | canonical | Explore / Studio & Tools / Utilities |
| `tour` | settings | You / Help |
| `transactions` | canonical | Explore / Money / Transactions |
| `transactions_emi_doubles` | context/QA | Money / Accuracy check |
| `transactions_other` | context/QA | Money / Accuracy check |
| `transactions_uncategorised` | context/QA | Money / Accuracy check |
| `transactions_untagged` | context/QA | Money / Accuracy check |
| `transfer` | canonical | Explore / Money / Transfer |
| `travel` | canonical | Explore / Travel & Vehicles / Travel |
| `txn_select` | context/QA | Money / ledger selection |
| `txn_sheet` | context/QA | Money / all ledger entries detail |
| `universal` | context/QA | SARAH / chat |
| `universal_connected` | context/QA | SARAH / connected chat |
| `update_available` | settings | You / Help |
| `update_current` | settings | You / Help |
| `vehicles` | canonical | Explore / Travel & Vehicles / Vehicles |
| `version_notes` | settings | You / Help |
| `vitals` | canonical | Explore / Health / Vitals |
| `weekly_brief` | canonical | Explore / Life / Weekly brief |
| `wishlist` | canonical | Explore / Home & Living / Saved products |
| `workouts` | canonical | Explore / Health / Workouts |
| `you` | settings | You |

## Android Settings and alerts follow-up

RQ-25-01/02/03/04, staged on top of da566cf0. The owner navigation notes through 223bcd07 are reconciled in the blueprint, tracker and matrix. Android remains the target through 2.9. No optional desktop or Web work.

Settings uses a persistent search field and one set of matching sections for content and empty-state announcements. Try “silent”, “incoming calls”, “AI memory”, “back up” and an unmatched term. Verify 48 dp controls, a single TalkBack switch target, large type and the keyboard in portrait and landscape. Screens without a navigation callback must not advertise hidden destinations.

Alert diagnostics refresh when returning from Android settings. The diagnostic links open sound, alarms, app info or channel settings as applicable. A blocked test notification must explain the failure. A successful submission does not prove audible delivery. Check a blocked category, denial, silent mode, Do Not Disturb and an unavailable settings activity on a device. Keep N-CH-3 open for default sound policy. No existing channel is forcibly changed.

Local source evidence: 93 direct routes, 203 matrix routes, 12 planner self-tests and six debug guards. Standalone SettingsSearchTest and notification policy checks pass. Channel audit reports N-CH-3. No rendered, build, CI or device evidence on this branch. All twelve requested Settings sections, quiet hours, lock-screen privacy, category controls and remaining Profile flows still require acceptance.

## My Profile save and sharing

The editor waits for the current account, keeps drafts in memory and acknowledges a save only after the private fields and all active family cards commit together. Saving needs connectivity. Missing sharing preferences default off. Saving can remove previously shared details from both active and pending cards. Only active cards receive new values. Missing cards are never created by Profile. Explicit preferences remain in effect. No changes are sent on open. Stopping the screen hides unlocked IDs.

Local ProfileSaveTest covers 21 field, recipient and stale data checks. QaEmergencyCardTest passed. Before acceptance, verify account switch, two active families and a pending membership, revocation, denial, offline retry, edit during save, large text, TalkBack and back navigation on Android. A changed profile or family list requires reopening. Drafts do not survive process death.

## Assistant emergency contacts

A recognized emergency contact command shows a preview with the sharing outcome. Only the first contact with explicit sharing enabled updates active cards. A changed contact, family list or sharing choice stops the transaction. Confirmation requires connectivity. A restored chat needs a new preview. Recognized incomplete contact commands also stay out of the model fallback. This does not disable normal conversation storage or sync.

Local evidence includes 12 ContactOfferTest checks, 21 ProfileSaveTest checks, QaEmergencyCardTest and the assistant ID audit. Verify both assistant screens with synthetic contacts, denial and retry, attachment handling, reloaded history, concurrent consent revocation and the card visible to a second member before acceptance.

## Visible Settings labels

Search recognizes punctuation, conjunctions and word prefixes in the visible headings and actions, including “AI & Intelligence”, “Data & backup”, “Devices & Web” and “Send a test alert”. The mandatory unit test job now includes SettingsSearchTest, ProfileSaveTest and ContactOfferTest. All three commands passed locally. This branch still needs CI and independent Android review.

## Twelve-section Settings pass

The Android screen and search index now share all twelve headings from the 2.5.8 roadmap. Account and Family reuse Profile and Families. Notifications includes the inbox, morning brief, diagnostics, tests and expandable channel list. Search expands channels. Appearance links to the current display and accessibility screens. Home includes widget ordering, privacy and plugins. Privacy links to the existing centre and connectors. AI and Data retain their current actions. Language and Region opens phone-wide Android settings. Background and Battery opens App info. Help supplies offline troubleshooting. About shows the installed version and existing device links.

Verify search by heading, every visible label, unavailable navigation callbacks and denied settings intents. Use large text and TalkBack with the keyboard open. Check that returning from Android Settings preserves the search and refreshes diagnostics. The source checks do not prove layout or delivery. N-CH-3, full category quiet hours, lock-screen privacy and device verification remain open. Do not count these links as in-app localization.

## Notification channel defaults

The eleven existing IDs are retained. Only missing channels receive explicit audio attributes, vibration and private visibility for sensitive categories. Incoming calls use the Android ringtone. Other actionable categories use the notification sound. Step tracking, ongoing calls and location sharing stay quiet. Existing channels, including muted ones, are left as found. No delete/recreate, bypass or new permission. Bank SMS quiet hours still apply.

The unchanged channel audit now runs in strict mode in the mandatory suite. It found zero source findings locally. A local fake notification manager checked 14 policy cases including repeat registration after muting. These checks cannot establish audible delivery or actual lock-screen visibility. Before closure use an upgraded phone with a muted channel and a clean install. Compare channel IDs and effective settings, test DND, volume zero, denied notifications, vibration off and a channel-specific sound. Keep N-CH-3 device acceptance open.

## Integrated source review, 20 December IST

The review branch joins the Android stack through 3689f76 with the staged financial safeguards through 26edf2a. It does not include the separate Health history branch. Compare against draft PR head 2af1bc9. Keep the old release and the deployment configuration intact.

Local checks passed for ledger (442), loan (155) and foreign money (58) in UTC, Asia/Kolkata and America/New_York, the Profile guards (21), emergency privacy, assistant offers (12), Settings labels, strict channel audit, policy, 12 planner self-tests, 93 direct routes and the money, assistant and debug guard audits. The browser fixture passed 12 scenarios and the Node subset passed 182 tests. Kotlin parsing covered 45 changed files since 9b0c4e81. This is source and standalone evidence. Android build, render, rules emulator, mixed-version acceptance, upgrade, independent QA and actual device evidence remain separate.

Before integration check the server read budget for statement transactions, particularly multi-row Web batches. Android StatementImportScreen invokes importExpense per row. Verify membership changes and private-only writes. The reciprocal loan and instalment tests and Profile transaction tests are new on this stack. Results on 2af1bc9 cannot clear them.
