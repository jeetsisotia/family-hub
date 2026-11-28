# Continuation report

For picking up the work after a usage limit or a new session. Read this file and `PROGRESS.md`, fetch `main`, and continue from the first unfinished task. Do not repeat finished work.

## Current brief (Brief 8, 29 Nov 2026 01:46): `ALZERA-FINAL-PROMPT.md` (autonomous mode, 100% free)

Claude owns the build. Ask the owner only about data, sign-in or identity, publishing rules, private accounts, privacy or legal risk, and irreversible outside actions. **Everything must be free:** Gemini free tier is the default AI; no paid TURN, Functions or Storage. Notion and Slack are not possible for free.

**Phases:**

| # | Phase | Status |
|---|---|---|
| 1 | Audit and design | Done (decisions in roadmap and brand docs) |
| 2–3 | Logo, opening animation, 5 tabs, Home, You library, Google default | Bundle p101 |
| 4 | Finance polish | Already built to spec (dashboard, transactions, categories, cards); ledger tests pass. Visual pass pending screenshots |
| 5 | Chats and calls: voice notes, disappearing messages | Voice notes existed; disappearing messages in p103 (no rules change) |
| 6 | Browser polish | Google default (p101); Open in Chrome; AI assistants in Services (p102) |
| 7 | AI streaming for Claude and OpenAI, projects | Streaming for all three in p102; projects existed |
| 8 | Connectors gallery and tool layer | Free GitHub, Todoist, Trello token connectors in p103 |
| 9 | Browser agent (plan, act, observe) | p102: web agent, agent intents in chat ("book cab to office"), Hark-style proactive Tasks |
| 10 | Universal search, notification centre, widgets, Hindi | p102 notification centre + Search or ask; p103 search across apps, Search-or-ask widget, Hinglish cab requests (AI already answers in Hindi) |
| 11 | Top 10 improvements and regression | |

## Previous brief (Brief 7, 28 Nov 2026 23:15): "ALZÉRA — Ultimate master product development prompt"

Source: the ChatGPT share link from 28 Nov 23:15 ("Write Claude App Prompt"). It is a long-term specification in 33 parts. Its own directive: **audit first, produce the plan, wait for approval, then build in dependency-based phases (A–L).**

**Status:**
- **Phase A (audit): done.** Documents: `docs/ALZERA_FEATURE_INVENTORY.md`, `ALZERA_MASTER_ARCHITECTURE.md`, `ALZERA_IMPLEMENTATION_ROADMAP.md`, `ALZERA_SECURITY_MODEL.md`, `ALZERA_DATA_MODEL.md`, `ALZERA_DATA_MIGRATION.md`, `ALZERA_API_INTEGRATIONS.md`, `ALZERA_PLUGIN_ARCHITECTURE.md`, `ALZERA_AI_ARCHITECTURE.md`, `ALZERA_AUTOMATION_ARCHITECTURE.md`, `ALZERA_TEST_PLAN.md`, `ALZERA_LIMITATIONS.md`, `ALZERA_COST_MODEL.md`, `ALZERA_CHANGELOG.md`.
- **Regression baseline:** build-126, 152 emulator checks PASS.
- **Owner's decisions (28 Nov):**
  - rename to ALZÉRA
  - switch to the new tabs
  - rules: prepare and test; the owner publishes
  - connectors: Google write, Microsoft 365 and all eligible apps
- **Bundle p98: phases B–G built.** See the ALZERA_FEATURE_INVENTORY update table.
- **The owner must:**
  - publish `firebase/firestore.rules` (sharing, children, approvals and the waiting p80+ rules)
  - add the Google write scopes
  - register an Azure app and paste its client id
  - add OpenAI or Anthropic keys
- **Bundle p99: phases E–J built**: AI memory, model lab, plugins, trip planner, command centre, inbox, decisions, projects, flashcards, knowledge vault, research and capture.
- **Evidence:**
  - p98 Build APK 46174541526: 164 PASS, no crash, build-128
  - p99 Build APK 46178911842: 175 PASS, 1 off-screen check fixed, no crash, build-129 (SHA-256 `ef753f60…b253`)
  - Rules tests 115/115
  - Unit tests PASS
  - Delivery report: `docs/ALZERA_FINAL_REPORT.md`
- **Next (K and L):** availability, care coordination, the knowledge graph, wearables, final regression and the phone checklist.

## Previous brief (Brief 6, 28 Nov 2026 19:50): "FamilyHub — Master build prompt" (super-app)

**Your instruction:** "Complete all phases and do not disturb me; tell me once all phases are completed. We will solve the errors later."

**Bundle p94** adds the super-app layer without rebuilding anything (sign-in, package, Firebase project, rules and signing unchanged; no new rules needed: new records are "Only me" by default under `users/{uid}`).

| Phase / module | What was built | Status |
|---|---|---|
| Built-in browser | `ui/browser/BrowserScreen.kt`: tabs, private tabs, address and search bar (Google, DuckDuckGo, Bing), back, forward, reload or stop, start page, bookmarks, history (300), downloads (DownloadManager, asks first), find on page, desktop or mobile site, full screen, per-site camera, microphone and location (Allow once, Always, Block), clear data, share, open in another app (tel:, upi:, intent: links always ask). No JS bridge, no file access, mixed content blocked, certificate errors never bypassed | PASS (emulator #125: start page, address bar) |
| Service launcher | `ServicesScreen.kt`: rides, social, Google, shopping, food, travel, bills, government, banking and insurance, jobs; opens the app when installed, else the site in the browser | BUILT |
| AI agent framework | `core/agent/AgentLogic.kt` (pure, tested) and `AgentStore.kt`; Assist, Approval (default) and Trusted modes; book, buy, pay, apply, send and share always wait for you in every mode; a task is only done when you report what the service showed; task centre with approval cards, pause, resume, stop, retry and history | BUILT, unit tests PASS (agent-test, 53 checks) |
| Cab agent | Uber deep link with the drop filled in (app or web), Ola and Rapido opened with the drop copied; you compare and tap Book | BUILT |
| LinkedIn job agent | Encrypted career profile (keystore), LinkedIn search from it, tracker with duplicate detection (job id, link or company and role), cover note from your own facts only (gaps shown as [add …]), you apply on the site; Applied only after you confirm | BUILT |
| Browser agent | "Assistant on this page": reads the page only when you tap, lists fields but never password, OTP, card, PIN, Aadhaar or bank fields, fills only after Approve, never submits; stops on CAPTCHA, code, sign-in and payment pages | BUILT |
| Gym & fitness | `ui/fitness/GymScreens.kt`: 34-exercise library, 5 plans, set logger (kg × reps), rest timer with beep, volume, estimated 1RM, personal bests, history; saved as "Only me" workouts | BUILT |
| Productivity | Daily planner (`PlannerScreen.kt`), Meeting notes module, voice notes (recorder) | BUILT |
| Utilities | Calculator and scientific calculator, unit converter (8 kinds), currency at your own rate, stopwatch with laps, timer, alarm via the clock app, world clock, compass (sensor check), torch (flash check), QR scan and make (zxing), document scanner to PDF, translator (Google Translate), weather (web), device info with hardware checks (IR, NFC, flash, compass), network info, Family Hub files | BUILT |
| Maps, travel, shopping | Saved places (used by the cab agent), saved products, orders and returns with return-by reminders | BUILT |
| Smart home and IR | Honest status: IR blaster detected or not, no hub connected, opens Google Home, Alexa, SmartThings, Mi Home or Smart Life | BUILT (framework only) |
| Home customisation | Already present (Arrange Home, `arrange_home`); new "Apps & Tools" hub on More | PASS (existing) |

**Evidence:** Build APK 46158671808 (p95): build, Android 9 and emulator checks pass (148 PASS; 4 off-screen text checks fixed afterwards), no crash, release build-125. Every BUILT row compiled and opened on the emulator; actions inside external apps need your phone (see FINAL-REPORT-4 §9).

**Not possible or not done (honest):** no automatic tapping of Book, Pay, Apply or Send (by design); no LinkedIn Easy Apply automation; no live exchange rates, weather API or price tracking (no paid feeds, Spark plan); IR remote codes not included; private tabs share cookies with normal tabs (Android WebView has one cookie store) but keep no history, cache or form data; the browser's downloads go to Family Hub's own folder.

## Previous brief (Brief 5, 27 Nov 2026 12:38)

**Brief:** "FamilyHub — Master development prompt" (four phases).

**Your instructions:**
- Before: finish **Priority Zero and Phase 1 only** (done).
- 27 Nov 15:41: "First complete the phases, then give me the 'needs your phone' tasks in one go at the end." So continue with Phase 2 → 3 → 4, then the premium features if time allows. Collect every phone test and list them only in the final report.

**Rules:**
- Keep the existing app: package, Firebase project, rules, signing, backup and data.
- Spark plan only. No secrets in code, APKs, commits or logs.
- Nothing counts as PASS without test evidence.
- Statuses: PASS, PARTIAL, BLOCKED, NOT STARTED.

### Checklist (update after every bundle)

Priority Zero and Phase 1: **done**. Latest full emulator run: Build APK #86 (`7ba2b33`).

| # | Item | Status | Evidence / commit |
|---|---|---|---|
| P0-A | AI matching: "Change the category of Mukul to Shopping" and 13 other phrasings (English and Hinglish), the AI's own wording cleaned, closest matches offered when nothing matches exactly | **PASS** (emulator #83, ledger 175) | p58 `31649aa`; p60 scroll fix |
| P0-B | AI screen: the chips above the message box (Web search, FamilyHub data, Google) no longer wrap; checked at 1.3× text and 360dp width | **PASS** (#86 screenshots at 360dp and 1.3× text) | p58, p60, p61 |
| P0-C | Due Summary: tap to fold and open checked on the emulator (the rest was checked before) | **PASS** (emulator #83) | p58 |
| P0-D | Health (vitals, medicines), Documents and Reminders add forms, light and dark | **PASS** (#83 screenshots; Reminders label fixed in p60) | p58, p60 |
| P0-E | Gemini errors: invalid key, key refused, API not enabled, rate limit, daily quota, web search quota and network problems each get their own message (`GeminiErrors`, 11 tests) | **PASS** (unit); live on your key: NEEDS MY PHONE | p58 |
| P0-F | Regression table | **Done**: VERIFICATION-REPORT §8 | p60 |
| 1.1 | Family activity timeline (More → Family activity): built from records already loaded; filters by type and member; "Only me", private, health and ID records never shown; documents show name and type only; saves now record who last updated and who completed | **PASS** (#85 screenshots, phase1-test) | p59 `9847982`, p60 |
| 1.2 | Document expiry tracker: Remind me window per document, renewal status and notes, more categories (Warranty, Vehicle PUC), summary card on Documents (expired, due soon, active, next to renew); notifications name documents only generically | **PASS** (#85, phase1-test); expiry notification on a phone: NEEDS MY PHONE | p59 |
| 1.3 | Recurring payment suggestions (Finance → Recurring payments): weekly, monthly, quarterly and yearly patterns; Track saves a Subscription (or a weekly reminder) after you confirm name, amount and frequency; Dismiss; never creates transactions; no duplicates of what is already tracked | **PASS** (#86 Track check, phase1-test) | p59 |

### Phase 2

| # | Item | Status | Evidence / commit |
|---|---|---|---|
| 2.1 | Shopping lists: several lists, quantity, category, estimated price, who buys it, Pending / Not available / Bought history, search, estimate of what is left, "Only me" items (route `shopping`) | **PASS** (#89, #92) | p62 `e71d047` |
| 2.2 | Home and vehicle maintenance: warranty, last service and provider fields; overview with what is due in 60 days; "Log service" keeps a service history (cost, who, what) and moves the next date for repeating jobs | **PASS** (#89, #92) | p62 |
| 2.3 | Calendar 2.0 (above the calendar list): Month, Week and Agenda views; filters by member and category; clash warnings; whose event and who else is going; end time; birthdays shown | **PASS** (#89, #92) | p62 |
| 2.4 | Subscription manager: provider, status (Active, Paused, Cancelled), payment method; monthly and yearly totals; renewals in the next 30 days; history; paused and cancelled ones have no dues | **PASS** (#89, #92) | p62 |

### Phase 3

| # | Item | Status | Evidence / commit |
|---|---|---|---|
| 3.1 | Savings goals: progress card above Savings goals, add or take out money with who added it, contribution history, by member, monthly amount needed, archive, notification when reached; shared or Only me as before | **PASS** (#92); notification on a phone | p63 `bdea772` |
| 3.2 | Budget planner (Finance → Budget planner): family budget against spending; category limits (monthly or yearly, family or Only me) planned against actual; remaining; alerts; 6-month trend; this month against last; CSV export | **PASS** (#92) | p63 |
| 3.3 | Money insights (Finance → Money insights): month summary, biggest increases, unusual spends, repeating payments, by member (shared entries only), suggestions marked "not financial advice" | **PASS** (#92) | p63 |
| 3.4 | Reports (Finance → Reports): monthly expenses, categories, members, recurring, goals and budget as CSV; PDF summary; shared through the share sheet | **PASS** (#92) | p63 |

### Phase 4

| # | Item | Status | Evidence / commit |
|---|---|---|---|
| 4.1 | Family AI planner (both AI screens, answered on the phone): "What's scheduled this weekend / tomorrow / this week" (with clashes), "Show upcoming bills", "Summarise this week's family activity", "Create a shopping list for tomorrow: milk, eggs" (named list, cards to confirm). "Remind me about…" still goes to the AI and comes back as cards | **PASS** (unit); emulator in the final run | p64 `9052934` |
| 4.2 | Expense questions: "Which category increased", "Show recurring expenses", "How much is pending in upcoming bills" (spend questions were already answered on the phone) | **PASS** (unit) | p64 |
| 4.3 | Smart reminder agent: "Suggest reminders" offers reminders for documents, services, warranties, insurance and PUC, active subscriptions, events and tasks that have none yet; each is confirmed | **PASS** (unit) | p64 |
| 4.4 | Email-to-task: in the Gemini chat, after reading Gmail (Google → Gmail), "Find tasks and dates" turns the emails into task, reminder and event cards; skips ones already in Family Hub; never sends or changes email | Code; **needs a phone** (Google sign-in) | p64 |
| 4.5 | Document assistant: attach a PDF or photo in the Gemini chat to summarise it or ask about it (already there); "Find tasks and dates" suggests reminders from it | Code; needs a phone and a Gemini key | p64 |
| 4.6 | Weekly family brief (More → Weekly brief, or "weekly brief" in the chat): events, tasks, bills, documents, maintenance, activity, money; each section can be switched off | **PASS** (unit) | p64 |
| 4.7 | AI action security: every AI change goes through the shared runner (permission re-check, a preview card, your confirmation, only the approved action, result checked, audit log in AI settings, Undo where possible). Firestore rules unchanged | Existing + Phase 4 actions use it | p55–p64 |

All four phases are built. Premium features: see VERIFICATION-REPORT §9 (most already existed; savings challenges and per-record permissions are not started).

### Audit against the master prompt (27 Nov 17:40, bundle p66)

| Gap found | Fix | Status |
|---|---|---|
| "How much did we spend on groceries this month?" gave only the overall total | `Planner.spendTopic` / `matchCategory`; MoneyAnswers answers for that category (or payee), with last month alongside | Unit PASS; emulator check `ask_groc` |
| Notification centre had no priority or category filters | Due soon: overdue first; chips All, Overdue, and each section | Emulator check `alc` |
| Subscription history did not show real payments | `Subscriptions.payments`: "Paid recently (from Finance)" | Unit PASS; emulator check `p2sub` |
| Maintenance had no warranty start or receipt | Warranty starts; receipt or bill photo (stays on the phone) for maintenance and vehicles | Build |
| Docs had no commit SHAs for Phases 2–4; Household inventory marked PARTIAL though Home Vault exists | VERIFICATION §9 corrected | Done |

### AI audit brief (27 Nov 19:02, bundle p67)

Phone report: "How much did we spend on grocery this month?" → "couldn't find". Causes in code: (1) "we" questions used the family view, which drops your own Only me entries (the Transport question said "I", which keeps them); (2) only the main category was searched, never subcategories; (3) no synonyms. Fix: `Planner.spendTopic` (English and Hinglish), `Planner.findCategories` (stored categories and subcategories only, synonyms such as food shopping / supermarket / kirana → Groceries, several real matches → ask), `MoneyAnswers.spendOn` (total, count, last month, Only me share named). phase4-test +31 checks; 9 emulator checks. Other AI areas were checked earlier (VERIFICATION §4, §7–§9) and not repeated. Backup: any local photo in any field (receipt photos included) goes into the backup file (`DataToolsScreen.backupJson`) and is restored (`LocalPhotos.import`); restore on a phone not tested.

### P0 (27 Nov 20:33, bundle p68): money question asked for a Gemini key

Phone, build #96, no key: "how much did we apend on grocery this month" → "add your own free Gemini API key". Cause: the typo "apend" missed every local money pattern, so the question fell through to the AI path, which needs a key. Fix: `Planner.fixTypos` (one-letter slips and swaps, real words and Hinglish pronouns kept) before money matching; `Planner.spendPeriod` / `periodRange` (this or last month, this or last week, Hinglish); `MoneyAnswers.isMoneyQuestion`, and the Gemini chat answers money questions on the phone before any Gemini call. General questions without a key still ask for one. phase4-test 87 checks; emulator: 10 no-key checks.

### Ultimate master prompt (27 Nov 22:38): scope agreed

The brief has 16 phases (A–P), more than one session. Jeet chose, in order: (1) Liquid Glass design system plus universal search, applied to every screen; (2) calling stays on free STUN (no TURN, no cost; some networks will not connect; group calls up to about 4); messaging, new modules and the rest follow in later sessions.

Audit: most of the glass system already existed (`core/theme/Glass.kt`, `DesignSystem.kt`: glass modifier, GlassCard ×131, floating GlassTabBar with spring animation, collapsing ScreenTopBar, SegmentedControl, grouped rows, reduce transparency, reduced motion, haptics). Chat, one-to-one WebRTC calls (beta), SOS, QR joining, Home Vault, Meals, Memories, Chores, Settle Up, Travel and Notice Board modules exist.

Bundle p70: `core/theme/GlassComponents.kt` (GlassDialog with real window blur on Android 12+, GlassBottomSheet, GlassActionSheet, GlassFilterChip, GlassInputField, GlassFloatingActionButton, GlassSearchBar, GlassNotificationCard, GlassDropdownMenu, GlassSkeleton). 130 Material calls in 25 files now use them; 3 Material segmented rows now use SegmentedControl; dark background is deep charcoal instead of black. Universal search (`core/search/SearchIndex.kt`, `ui/search/SearchScreen.kt`, route `search`, bar on Home): every module and members, live suggestions, recent searches with clear, voice search where the phone supports it, section filter chips with counts, bold matches, amounts; opening a result opens that section with its search filled in (`SearchSeed`). Tests: tools/search-test (22 checks), 10 emulator checks.

Mapping of the brief's names: GlassToolbar = `ScreenTopBar`, GlassNavigationBar = `GlassTabBar`, GlassTabBar = `SegmentedControl`, GlassCard = `GlassCard`.

### Session 28 Nov (Jeet away; "complete all phases"): chat attachments and typing (bundle p72)

Chat already had replies, reactions, edit, delete for everyone/me, forward, copy, star, pin, polls, drafts, in-chat search, Seen, unread counts, offline sending, pin/mute/archive chats, @mentions. Added: photos (shrunk to 1280 px JPEG), voice messages (AAC 24 kbps, up to 3 min, waveform, 1×/1.5×/2×), documents (up to ~4.5 MB), full-screen photo viewer (pinch zoom, share), shared media sheet, "typing…" (written at most every 4 s; switch "Show when I'm typing"), forwarding attachments, delete for everyone also removes the file.
Spark plan: no Cloud Storage, so files are cut into Base64 parts of 600 KB in `chats/{chat}/parts/{fileId}_{n}` (rules: only people in the chat read; sender writes once; only sender deletes; ≤ 850,000 characters each; ≤ 8 parts; message `attachment` map checked). Each part read costs one Firestore read; received files are cached on the phone. Video is not supported (too large for this approach). Rules backup: `firebase/firestore.rules.backup-2026-11-28-before-attachments`. Tests: rules-test +5, chat-test +19, emulator +12.

### Calling (bundle p73)

Free STUN only (Jeet's choice): no relay server, so some mobile networks cannot connect; calls ring only while Family Hub is running on the other phone (no server push on the free plan). Added: group calls of up to 4 (mesh; `groupcalls/{id}` + pair signals `{from}__{to}__offer|answer`, rules: invited only, join/leave only yourself, host or last person ends, pair-only signals); smaller video for groups (480×360, 15 fps); per-person connection state, network quality (round-trip time and loss from WebRTC stats), active speaker outline, two automatic retries when a connection fails; host can "End for everyone" or just leave; incoming-call heads-up / full-screen notification while ringing (1:1 and group); missed-call notifications once per call (1:1 and group); a phone in one kind of call answers "busy" to the other. Not verifiable on the emulator: actual audio/video between phones. Tests: call-test 22, rules-test +5, emulator +7.

### Savings challenges and widgets (bundle p74)

Savings challenges (module `challenges`, items type `challenge`, Finance hub): 52-week (week n saves n × base; total 1,378 × base), same amount every day or week, and no-spend days worked out from Finance. On track / behind plan, one tap "I saved ₹X for Week n" (goal-style contribution history). Home screen widgets (`widget/HomeWidgets.kt`): Family overview (overdue first, due this week) and Shopping list (still to buy); the app writes a summary on the phone after data changes; health items never shown; Settings → Private widgets shows counts only. Not done: configurable per-module permissions (would change rules for every collection; left for a session with Jeet), update checker (needs a GitHub Release to point at; publishing was ruled out). Rules test fix: one test built its batch from two Firestore instances.

### 28 Nov status and blocker

Rules: firebase/firestore.rules adds chat parts, typing and group calls; 92 rules tests pass (run #11). NOT DEPLOYED: both browsers need Jeet to sign in to Google again (Firebase console). Jeet: Firebase console → Firestore → Rules → paste firebase/firestore.rules → Publish (keep the current text as a backup first). Emulator: build #102 85 PASS / 2 known check faults / no crash (cut off at 35 min; limit raised to 55).

### Phone tests to give at the end (collect here)

1. Mukul-style category change on your own data, in both AI screens.
2. Document expiry notification wording.
3. Web search and the Gemini error messages with your key.
4. Gmail still works.
5. Family activity with entries made by other members.
6. Phase 2: a shopping item added on one phone appears on another member's phone; an "Only me" item does not.
7. Phase 3: share a PDF report to WhatsApp or Gmail and open it; the goal-reached notification.
8. Phase 4: Gmail → "Find tasks and dates" on a real email; attach a PDF (for example an insurance policy) and use "Find tasks and dates".

### How to resume

1. Fetch `main` and read this table.
2. Pick up the first row that is not PASS.

Bundles are uploaded through the upload page and applied by `apply-bundle.yml`. Workflow files are uploaded on their own; never include `.github` in a bundle.

## State (Brief 4)

| | |
|---|---|
| Starting commit | `4b53592` (build #71) |
| Bundles | p48 Due Summary (`f147faf`), p49–p50 AI live check, p51 web-search quota message (`04ce4c0`), p52 Due Summary header total (`0225e5d`), p53 docs, p54 header short total (`27bc0c7`), p55–p56 AI Finance action (`7805873`, `26d8046`), p57 docs |
| How code reaches GitHub | Bundles through the upload page and `apply-bundle.yml`. Never include `.github/` in a bundle (p50 deleted a workflow that way). Workflow files are changed on the upload page itself |
| Artifact | `family-hub-apk` on the Build APK run for the latest commit |

## Brief 4 tasks

| # | Task | Status |
|---|---|---|
| 1 | Home Due Summary (count, total, overdue; folds on scroll; manual toggle; no repeats) | **Done**, screenshots checked light and dark; header total fixed in p52 |
| 2 | Apple-style forms and sheets | Transaction form and detail sheet **done** (both themes). Other module forms: no demo routes yet, **not screenshotted** |
| 3 | Gemini live checks | Invalid key, general answer and follow-up **pass** on the repo key; web search **fails** on that key's free quota (429). Your key: needs your phone |
| 4 | Agent actions live | Needs your phone |
| 5 | Docs | VERIFICATION-REPORT, AI-SETUP, LIMITATIONS, PROGRESS, this file: **done** |
| 6 | AI Finance action (change a transaction's category from both AI screens) | **Done**, p55 `7805873` + p56 `26d8046`. Emulator check with a real local database passed (Build APK #80). Your phone: still to check |

## Next exact step

1. Check the screenshot of the Due Summary header from the p52/p53 build.
2. Add demo routes for the Health, Documents and Reminders add forms and screenshot them.
3. Re-run AI live check when the free quota resets, to retry web search.

## 28 Nov — Per-member section access (bundle p77)

- A Family Admin opens Family → a member's ⋮ menu → **Access…** and picks **None / View only / Full** for each section:
  Finance, Calendar, Tasks and shopping, Documents, Health, Home and vehicles, Family information, Memories, Travel, Chat.
- Stored on the member record as `perms` (only the limits; missing means full). `canEditFinance` is kept in step with Finance.
- **Enforced in `firebase/firestore.rules`**, not only hidden: section reads/writes on events, expenses, tasks, trips and
  family items (by `type`), chat reading/sending, and members cannot change their own access. Admins always have full access.
  Backup before this change: `firebase/firestore.rules.backup-2026-11-28-before-permissions`.
- A member with any "None" loads family items by kind (`type in [...]`, ≤30 per query) because the rules refuse a
  whole-list read for them; everyone else loads exactly as before.
- App: hidden sections disappear from More, hubs and Home; a None screen shows "No access"; View only hides Add,
  blocks editing and shows a banner; chat composer is replaced by a view-only note; AI actions are refused for sections
  the person cannot edit. "Only me" records are always the person's own.
- Item kinds not yet in a section stay open to members with no "None" section; a restricted member cannot read or add them.
- Tests: `tools/perms-test` (21 checks incl. app/rules kind lists agree), rules tests "perms: …", emulator checks "access: …".
- **Still needs the user:** publish `firebase/firestore.rules` in the Firebase console (Google sign-in).
- p78 fix: first rules run (Firestore rules tests, run 46113495523) showed a whole-list items read was wrongly allowed for a
  restricted member in the emulator (99/100). Rules now compare the item kind with one computed list of allowed kinds
  (`typesFor`, built from the access map read once), which the query checker can prove for `type in [...]` and refuse for unfiltered reads. Also fixed a
  compile error (nullable section) found by Build APK run 46113493586.
- Verified: Firestore rules tests run 46114298444 (commit cc637bd) — 100/100, all 8 "perms:" tests pass, including:
  a restricted member's unfiltered items read is refused and `type in [allowed kinds]` is allowed.
  Unit tests: perms-test passed its 21 checks (the suite printed a different end line than the workflow expects; fixed in p85 so the job reports it correctly).

## 28 Nov — Update checker with GitHub Releases (bundle p80)

- Build APK now sets `versionCode` = Build APK run number and `versionName` = `2.1.<run>` (env `FH_BUILD_NUMBER`).
- New job `publish-release` (after the emulator job passes with no crash) creates release `build-<run>` with
  `FamilyHub-2.1.<run>.apk`, short notes from recent commit subjects, and marks it latest. Uses the workflow's own
  token; no secrets in the APK or the release.
- App: Settings → **App updates** shows this version, checks `releases/latest` (at most every 12 h at start, or on
  "Check for updates"), shows version, date, size, notes and SHA-256, and a **Download update** button that opens the
  file in the browser. Nothing installs silently: Android asks, and accepts the APK only if it is signed with the same
  key (the fixed CI key) as the installed app.
- Tests: `tools/update-test` (11 checks), emulator checks "updates: …".
- Note: builds installed before this change report build 1, so the first release is offered to them as an update.

## 28 Nov — Travel planner and expense splitting (bundle p81)

- New `money/Split.kt` (pure, paise-exact): split **Equally** (all or chosen people), **Exact amounts**, **Percentages**
  (must total 100) or **Shares**; balances over open expenses; the fewest payments to settle (≤ people − 1);
  a recorded payment is just an expense paid by the debtor and owed fully by the creditor, so balances update.
  Expenses whose amounts/percentages don't add up are skipped and the count is shown, never guessed.
- Settle up: new fields Split with / How to split / per-person detail / Trip. Header shows shared spending, each
  person's net, trip filter chips, and a "Record payment" button per suggested payment (hidden for view-only access).
- Travel: Who is going, Documents to carry, packing list with [x] ticks; header with the next trip's countdown or
  "day N of M", budget and packing progress.
- Tests: `tools/split-test` (16 checks), emulator checks "split: …" and "travel: …".
- p81 compile error (Build APK run 46114751261: nested class through a value alias) fixed in p82.

## 28 Nov — Memories: photo albums, reactions, comments (bundle p82)

- Open a memory to see its story, a photo album (up to 12 photos), reactions (❤️ 😂 😮 🎉 🙏, one per person) and comments.
- Free plan: photo bytes are stored in Firestore parts (≤600 KB each) like chat attachments —
  family memories in `families/{f}/memoryParts`, "Only me" memories in `users/{uid}/memoryParts`.
  Comments and reactions in `families/{f}/memoryNotes`.
- Rules (new): parts readable with Memories access, added only with Memories "Full", owner fixed, size ≤ 850 000 chars,
  never changed, removed by the adder or an admin. Notes: own uid only, comment or reaction (reaction id
  `memoryId_uid_r`), ≤ 500 chars, only the author edits, author or admin deletes. View-only Memories may still comment.
- Memories list header: "On this day" (earlier years) and albums with counts; new Album field.
- Safety already had SOS, check-ins, safe-arrival and low-battery alerts (no change needed in this phase).
- Tests: `tools/memory-test` (6 checks), rules tests "memories: …", emulator checks "memories: …".
- Verified: Firestore rules tests run 46115083621 (commit b649049) — Success, including the new "memories: …" tests.

## 28 Nov — Backup, offline and sync (bundle p83)

- Sync status: every record listener now reports Firestore's "pending writes"; with the phone's connection state this
  shows "Offline · N changes will sync…", "Syncing N changes…" or "All changes saved" (Home shows it only when not
  saved; Data & backup always). Changes made offline were already kept by Firestore's on-phone cache.
- Conflict protection: if someone else saved an entry after you opened its form, saving asks first —
  **Keep both changes** (their fields plus the ones you edited), **Use mine**, or **Cancel**. Nothing is overwritten silently.
- Restore verification: after a restore, the restored entries are re-read from the server and the result says
  "Verified on the server" or how many are missing.
- Attachment backup: memory photos (Firestore parts) are included in the backup file and written back on restore only
  when the server does not have them. Chat attachments stay in chat (not part of backups).
- Tests: `tools/sync-test` (11 checks), emulator checks "sync: …".

## 28 Nov — Security and speed review (bundle p84)

Checked:
- **Secrets:** no private keys, tokens or AI keys in the repo or APK. `app/google-services.json` holds the Firebase
  web API key, which is a public project identifier by Firebase's design (access is decided by the security rules).
  Recommended (owner action, optional): in Google Cloud → APIs & Services → Credentials, restrict that key to the
  Android app `com.familyhub.app` with the CI signing SHA-1.
- **Rules:** no `if true` rules; every family path needs membership; new paths (memoryParts, memoryNotes) are
  size-limited, owner-fixed and section-gated; members cannot change their own access or admin flag.
- **Fixed — test screen exposure:** `DemoActivity` (sample-data screens for the emulator checks) was exported, so any
  app on the phone could open it and change in-process test state. It now requires `android.permission.DUMP`, which
  only the adb shell holds — other apps cannot open it.
- **Fixed — release gate:** a release is published only if the emulator run had no crash **and** at least 90 screen
  checks passed with at most 5 failures (checks are now also written to `checks.txt` in the results).
- **Backups:** AI keys, Google tokens and AI chats are already excluded from Android cloud backup/device transfer.
- **Updates:** the app only opens `https://github.com/...` download links; Android verifies the signature on install.
- **Speed:** listeners include metadata changes for the sync notice but skip redraws when only sync state changed;
  restricted members load items with ≤30-kind `in` queries (one listener per 30 kinds); memory photos load on demand
  and come from Firestore's on-phone cache after the first view.

## 28 Nov — CI fixes (bundle p85)

- New unit suites now end with "ALL PASSED", the line the Unit tests job looks for (they passed but the job counted them as failed).
- Build APK run 46114490678 (p80, build 109): no crash, 103 checks passed, 4 failed (3 known check-only + the
  Settings widgets check, which now scrolls in small steps until the section is on screen). Its release step was
  refused by GitHub ("Resource not accessible by integration", HTTP 403 on creating the release) although the job had
  Contents: write. The release step now pushes the `build-N` tag with git first (the same way the screenshots
  branch is pushed, which works) and then creates the release from that tag.
- Verified: Build APK run 46117925125 (build 114, commit c790247): no crash, 121 checks passed, 4 failed
  (3 known check-only + travel packing line), Settings widgets check passes again, and **release `build-114` was
  published** — pushing the tag with git first fixed the 403.
- Unit tests run 46118334148 (commit af5a884): Success — all suites, including perms, update, split, memory and sync.

## 28 Nov — Travel header fix (bundle p86)

- The trip summary had four numbers side by side; on a phone the last one (packing) was pushed off screen.
  Now two numbers (trip, budget) and the rest as lines: when, who is going, packed N of M.
- Verified final: Build APK run 46124368436 (build 116, commit 7dd7d53): no crash, 122 checks passed, 3 known
  check-only failures; release **FamilyHub 2.1.116** published. Travel packing check passes.

## Phone checklist (build 2.1.116)

Before testing: **publish `firebase/firestore.rules` in the Firebase console** (keep a copy of the current rules first).
Without it, section access, memory photos and comments are refused or not enforced on the real database.

1. Install `FamilyHub-2.1.116.apk` from GitHub Releases over the current app (same signature; data stays). Sign in.
2. Settings → App updates: shows 2.1.116 and "You're up to date".
3. Family → a member's ⋮ → Access…: set Health = None, Finance = View only, Save. On that member's phone:
   Health gone from menus, Finance shows "View only" with no Add button, Chat still works.
4. Finance → Settle up: add a shared expense "Exact amounts" (e.g. "Asha 500, Ravi 300"), a Trip name; check
   "who pays whom", tap Record payment, balances update.
5. Travel: a trip with travellers and a packing list ([x] for packed) shows the countdown and packed count.
6. Memories: open a memory → Add photos (2–3), react ❤️, write a comment; see it on another family phone.
7. Airplane mode: change a shopping item → Home shows "Offline · 1 change will sync"; back online → disappears.
8. Two phones edit the same entry; the second to save is asked "Keep both changes / Use mine / Cancel".
9. Settings → Data & backup → Back up (includes memory photos) → Restore says "Verified on the server".

## 28 Nov — Play Protect block, SMS permission, Note 8 (bundle p88)

Reported: Samsung Galaxy Note 8, Play Protect "App blocked to protect your device" when installing 2.1.116.
- **Likely cause:** `READ_SMS` in a downloaded APK (Google's guidance lists it for exactly this block).
  Details and before/after permission table: `docs/PLAY_PROTECT_INVESTIGATION.md`.
- **Your decisions (28 Nov):** remove READ_SMS and replace it with Share/Paste; keep SEND_SMS for safety texts;
  keep auto-publishing a release for each build that passes the checks.
- Changes: `SmsReader` removed; new `money/SmsText.kt` (shared/pasted text → transactions, bills, accounts; stable key
  per message); MainActivity accepts `ACTION_SEND text/plain` and opens the import screen; import screen has
  **Paste SMS**; the daily SMS checks in `ReminderWorker` removed (Gmail check kept); hub label "Import bank alerts".
- CI: "Permission and signature audit" fails the build if the merged APK has SMS-reading, notification-listener or
  accessibility permissions, prints the permission list, APK SHA-256 and certificate, and fails if the certificate
  differs from the published 2.1.116. New job `android9-check` installs and opens the main screens on Android 9 (API 28).
- **The three emulator failures:**
  1. *"several matches: a card to pick"* — the screenshot shows the cards, but the long question pushes the first
     card's Change button below the visible part. The check now scrolls the conversation a little before reading.
  2. *"Google chip on one line at 360dp"* — test fault: the helper closes the app after its screenshot, so the text was
     read from the home screen. The screenshot shows the Google chip on one line. The check now reads while the screen is open.
  3. *"chat: typing indicator"* — the screenshot shows "Asha is typing…" but the screen read did not contain it. The
     check now prints what it read and reads once more; the typing line is also a polite live region (TalkBack reads it).
- Tests: `tools/import-test` +6 checks for shared/pasted SMS (all pass locally).
- Docs: PLAY_PROTECT_INVESTIGATION, ANDROID_COMPATIBILITY, FIREBASE_SECURITY_REVIEW, PRODUCTION_READINESS,
  PHONE_TEST_CHECKLIST (new); INSTALL, LIMITATIONS, AI-SETUP updated.
- Verified (p88): Build APK run 46130855769 (commit b495f56, **2.1.118**):
  - Permission audit PASS: the merged APK has no READ_SMS/RECEIVE_SMS/notification listener/accessibility
    (SEND_SMS, READ_CALENDAR, camera, microphone, location, Health Connect reads remain).
  - APK SHA-256 `13a2acaafefd8004c2e72ea369da68f7f9401f3fe1adfe482cf5e7a679caa415`; versionCode 118.
  - Signing certificate SHA-256 `cb209779bc63fc76c9e064b02045f11e6372a5183d889f0b5974bdbe686d576a` — same as 2.1.116 (PASS).
  - Android 9 (API 28) emulator: installs, sign-in screen, home, settle up, import (Paste SMS), update checker,
    offline notice — 7/7 PASS, no crash.
  - Main emulator: 126 PASS, 2 FAIL, no crash; release `build-118` published. "Several matches" and "Google chip" now PASS.
  - Failures: (a) import of shared SMS — the result text was below the visible part of the screen (the list showed only
    the top); fixed in p89–p90 by showing the result at the top of the screen. (b) Typing indicator — the screenshot shows
    "Asha is typing…", but two screen reads (8 s and 5 s after opening) did not include that line, so this is **not
    resolved**; it stays on the phone checklist (open a chat while the other person types).
  - Unit tests run 46131189787 (b495f56): Success, all suites incl. the new shared-SMS checks.
- Verified final (p90): Build APK run 46138688916 (commit 17b6c9e, **2.1.120**, release `build-120`):
  - Permission audit PASS; same signing certificate as 2.1.116 PASS; APK SHA-256
    `b165df7adc9668e1d5d47c9206bd37b3910084189552c00180bea5ffeb5347ff`.
  - Android 9 emulator 7/7 PASS (including "Paste SMS" on the import screen), no crash.
  - Main emulator 126 PASS, 2 FAIL, no crash. "Shared SMS text finds transactions" now PASS.
    Remaining: (1) "paste bank SMS button" on the sample import screen — the result text now at the top pushes the
    button below the visible part of that test screen (the Android 9 run of the same build sees the button);
    (2) typing indicator — unresolved, see above; on the phone checklist.

## 28 Nov — Stabilisation (bundle p92)

Context: 2.1.120 installed on the real Galaxy Note 8 (user report, 28 Nov); Play Protect resolved — not changed further.
Review: all requested features were already built and tested, so nothing was rebuilt. Done in this bundle:
- **Free up photo storage** (Data & backup): removes memory photo parts no memory record points to (memory deleted for
  good, or upload stopped between saving parts and linking them), older than a day; photos of memories in Recently
  deleted are kept. Admins clean the family's, others only their own. Chat attachments need no cleanup: parts and
  message are saved in one batch, and "delete for everyone" removes the parts. Tests: memory-test +2.
- **AI action cards after a restart**: saved with the conversation (phone-only file). Done actions keep Undo (category
  changes undo through the change log; added records through their id). Offers not acted on come back as "Not done…
  ask again" — never run after a restart.
- **Small screen + large text**: emulator screenshots at 360 dp and 130% font, light and dark, for 19 screens
  (`bigfont_*` on the demo-screenshots branch) for review; crash check covers them.
- **Typing indicator check**: prints the chat screen's first nodes when the line is missing, to find the cause.
- Docs: README (releases, new features), FEATURES (food diary was already built; 28 Nov additions), LIMITATIONS.
- Verified (p92): Build APK run 46145464913 (commit 47c04b8, 2.1.122): permission audit PASS, same certificate PASS,
  APK SHA-256 `403e74b65111614f0f11f374c8c63334b8507296e21cab336c993373815d5092`; Android 9 7/7 PASS; main emulator
  126 PASS / 2 FAIL, no crash; release `build-122` published.
- Review of the 130%-text, 360 dp screenshots found two real problems, fixed in p93:
  1. **Chat typing line overlapped the messages** (it sat under the top bar, and messages scrolled over it) — this is
     also why the screen-reader check never found it. It now sits just above the message box, under the newest message.
  2. **Memories showed "overdue by 365d"** for past dates. A memory's date is now never "overdue".
  Other screens (access sheet, challenges, finance, home, import, memories, more, settings, settle up, travel, updates,
  dark theme) showed no clipping beyond normal "…" shortening of long titles.
- The import "Paste SMS" check now scrolls once if the sample results push the buttons down.
