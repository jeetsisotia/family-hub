# SARAH AI — independent product and execution review
Date: 2026-12-07. Main baseline: 31e3458b11d71bf86ffcbbc2ded0fd4961f7c66a. Review proposal only; #172 remains planning index until approved. #118 coordination claim posted. No runtime changes.

## 1. Executive decision
Build a private-first, app-only connected personal and family operating centre, not a replacement Android launcher or a collection of clones. Preserve Kotlin/Compose, Web/PWA, existing Firebase, package ID com.familyhub.app, signing and data. Define success by reliable daily jobs, fewer repeated entries, correctness, time saved and successful upgrades, not number of features. Keep Android native shortcuts/widgets; defer HOME role indefinitely unless owner revisits. Use existing system theme preference (no manual theme picker per #118); preserve circuit-S logo, section accents and direct messenger/SOS access. Validate navigation before changing current tabs: proposed Home / Explore / SARAH / You, with persistent Chats shortcut and measured task completion; no forced navigation migration. 

## 2. Evidence and limitations
Reviewed pinned docs/FEATURES.md, SARAH_AI_COMPLETION_PLAN.md, SARAH_AI_MASTER_SPECIFICATION.md, SUPER_APP_ROADMAP.md, DEFECT_TRACKER.md, SYNC.md, LIMITATIONS.md, CAPABILITY_MATRIX.md, WEB_APP_PARITY.md; source web/record-catalog.mjs, web/calendar-events.mjs, AndroidManifest.xml, family/OccasionProjection.kt, calling/CallService.kt, core/ai/Providers.kt, firebase/firestore.rules. Search excerpts CallManager, GroupCallManager, AgentHub and browser adapters. Live issues #172,170,174,118,116,68,91,89; 30 open PR search results, 14 open issue results, first 50 branches (pagination remains). Exact main push runs returned Deploy web app, Unit tests, Firestore rules tests, Code security analysis all success. No exact-head Android build result returned in that query; no claim of current installed build, signed upgrade, authenticated PWA or physical verification. No fresh tests executed. Documentation is dated and may conflict; code and exact-head/device evidence take precedence. No exhaustive file/PR diff audit or 1000 verified missing features claimed. Competitive matrix below is product-design inference based on existing documented research, not a new exhaustive public product research or pricing audit. Review current official terms before adding dependencies.

## 3. Existing feature inventory and gaps
37 portable web item editors confirmed in record-catalog.mjs: Money (account,card,debit_card,loan,subscription,goal,challenge,policy,category,settle); home (vault,vehicle,property,staff,maintenance,meal,chore,pet); family (notice,note,birthday,school); health (health,medicine,food,vital,habit,workout,emergency); reminders/documents (reminder,document); productivity (meeting_note,place,order,project,knowledge); learning (flashcard). These are editors, not proof of full specialist workflow parity. FEATURES.md also documents Google sign-in, family roles, chat/calls, finance ledger, imports, repayment, rewards, reconciliation, due calendar, health rings, manual tracking, Health Connect, local step sensor. Do not recreate. Old SMS documentation must be reconciled with current manifest and README supported shared/pasted SMS; no broad SMS reading assumption. CAPABILITY_MATRIX reports routine automation Android Limited/web Planned; Jobs Android Available/web Limited, career profile and cab web Planned, hotel search and portfolio research Planned, finance reports and approvals absent web route; Health Connect marked Planned in agent catalog while FEATURES documents device integration, reconcile status semantics not rebuild connector. Available means route opens, not verified completion. Health data stays local per completion plan; don't relax this for AI.
Confirmed owner-reported #174 daily steps 150346; draft #175 exists, root cause and fix not independently certified. Prior D01/02/04 #152, D05/06 #155, D08 EMI link documented implemented, pending device; D03/D07 owner passed build244 historically, verify regression. #170 birthday gap: pinned OccasionProjection is read-only birthday-item to calendar, no reverse in that function; trace all write paths before final root cause, do not silently merge. CallService onStartCommand may stop before foreground if no current call name or microphone, startForegroundService invoked separately; race hypothesis only, reproduce Android16 reported timeout, ensure prompt privacy-safe foreground promotion and safe stop; actual crash reproduction required. Provider code requires account/key-bound free confirmation and free model allowlist; confirmation does not prove provider billing/quota. Rules paths exist, not security proof; negative tests on exact integration head. 

## 4. Competitive strategy
Benchmark not direct integration: ChatGPT/Claude/Gemini/Poe: single chat, artifacts, source/context controls; NotebookLM/Perplexity: cited research; Dot/Hark: durable goals, approvals, local routines, handoff; Axio/CRED/Splitwise/YNAB/Wallet: reconcile ledger, statement review, envelopes, manual rewards; WhatsApp/Telegram/iMessage: family messaging ergonomics, not interoperability; Notion/Obsidian/Todoist/TickTick: linked records, projects and tasks; Google Workspace/Microsoft365: actual local interoperable files; Canva/CapCut/Photos/Adobe Scan: non-destructive local creative operations; Uber/Maps/iOS/One UI/Material: discoverability, familiar navigation, system theme; Siri/Shortcuts/Tasker/Modes/n8n/Zapier: typed recipes, scoped OS intents, no paid automation. Preserve HK01–45 and DOT01–12 in #89/#116 as acceptance inventory, not parity claims. Do not require matching every proprietary capability.

## 5. Product architecture and navigation
Home: daily commitments, actionable inbox, pinned shortcuts, private-by-default balances, recent work. Explore: eight workspaces People, Money, Life, Health, Travel, Create, Grow, Tools; cross-link records rather than clone screens. SARAH: one thread surface with Chat/Tasks/Projects/Tools, sources and actual receipts. You: profile, family, privacy, permissions, storage, provider setup, update/support. Chats always one tap; SOS and active call accessible. Native shortcuts optional, PWA responsive split-view. No default launcher. Shared contracts: stable scoped record IDs and intent/operation IDs; Firestore existing paths; offline queue only when semantics safe; shared pure calculation/recurrence fixtures Kotlin/JS; canonical record link projections; account lease on every async callback; server authorization at commit; read-only cache not proof of authority. Typed AI action registry, deterministic tools first, scoped context, approval bound to exact arguments/identity/expiry; provider receipt vs uncertain outcome, no blind retry. Separate local health data. No new database or framework rewrite.

## 6. Visual wireframes (concept, not implemented)
```text
LIGHT / DARK (same hierarchy, system follows OS)
SARAH AI [original S]    [Chats] [Bell] [Profile]
[ Search anything / Ask SARAH             Mic ]
Today: 3 tasks | 2 upcoming dues | Next event
[Review inbox] [Continue project] [Quick add]
People   Money   Life    Health
Travel   Create  Grow    Tools
Home          Explore         SARAH          You

SARAH: [Chat] [Tasks] [Projects] [Tools]
User request -> source cards -> proposed action
[Preview exact changes] [Approve] [Cancel]
Receipt: pending / verified / failed / unknown
Composer: text / file / camera / voice

Money: scope selector | period | balances
[Accuracy issues] [Import review] [Due calendar]
Ledger -> source entry -> linked records -> history
Desktop: navigation rail | work list | detail panel
```
Use light off-white and dark charcoal surfaces, existing accent tokens, contrast AA, 48dp touch targets, reduced motion, compact responsive cards, no gratuitous animation. Restore exact scroll, filters, drafts on back; purge on account switch. People chat/calls use direct thread list and message composer; Life uses agenda + task list + Smart Inbox; Health uses date/source labeled metrics; Travel uses itinerary + vehicle expenses; Create uses file preview/export; Grow uses projects and lessons; Tools uses searchable catalog and vault; You uses privacy/settings/diagnostics. Native widgets hide values by default. Prototype/test on 320/390px and desktop; actual visual mockups and device recordings pending.

## 7. Master roadmap (retain 32 IDs and original #172 detailed criteria)
Each row specifies remaining work and exit evidence. Current status: baseline capability exists in most modules; exact per-item implementation audit remains open. P0 gates precede exposure of dependent features. P2/P4 never block verified P0/P1 slices.
|ID|Scope / dependency|Exit gate|
|---|---|---|
|P0-01|Call reliability; #174 separate health P0 under P0-04/P1-09|Device incoming/outgoing/background/teardown; no timeout|
|P0-02|Privacy and security, scoped permissions|Two-account/family denied access, revocation and stale callback tests|
|P0-03|Ledger correctness, #152/#154-related existing EMI evidence and #110 classify|Exact totals, import dedup, partial payments, transfer/refund/toll fixtures and UAT|
|P0-04|Data integrity, sync recovery and #174 daily metrics|Date bounds/reboot, conflict/restore/operation replay tests|
|P0-05|Cost gate #91, #108/#111|Verified manifest and fail-closed tests per provider/account|
|P0-06|Release #68, #107|Exact SHA tests, signed upgrade, owner approval|
|P1-01|Design/navigation; P0-02/04|System theme, scroll restoration, accessibility, route coverage|
|P1-02|Connected records #170; P0-03/04|S01–110 and approved extensions verified source IDs/totals|
|P1-03|Universal search; P0-02|Scoped index, revocation and exact deep links|
|P1-04|Unified AI; P0-02/05|Local tools without key, verified approvals/receipts, no fabricated completion|
|P1-05|Home/activity/Smart Inbox; P1-02|Review-before-save, source labels, alert dedup|
|P1-06|People; P0-01/02|Private/group permissions, media, calls and invites tested|
|P1-07|Money; P0-03|UAT244, matching report/card/account/EMI totals|
|P1-08|Life; P1-02|Calendar/occasion/task/reminder/household links|
|P1-09|Health; P0-04|Daily step fix first, source/time/unit labels, private data and reminders|
|P1-10|Travel; P0-03/05|FASTag links, correct inputs, honest booking handoff|
|P1-11|Create/Grow/Tools core; P0-02/05|Real local outputs, supported route/format matrix|
|P1-12|Parity/QA/legal; all core|Signed-in PWA and Android device tests, limitations disclosed|
|P2-01|Companion/automation #116; P1-04|Local schedules, bounded jobs, pause, receipts, no 24/7 promise|
|P2-02|Personalization; P1-01/05|User-controlled dashboards, local suggestions|
|P2-03|Office/knowledge; P1-04/11|Real valid files, scoped source references|
|P2-04|Creative/builders; P1-11|Local editing, sandboxed schemas, original retained|
|P2-05|Advanced specialist workflows; owning P1|Useful free local alternatives, tested assumptions|
|P2-06|Native shortcuts/widgets/IME; P0-02|Consent, sensitive input exclusions, no HOME role|
|P2-07|Performance/quota; P0-05|Measured startup/scroll/memory/reads, bounded workloads|
|P2-08|Recovery; P0-04|Encrypted export/restore rehearsal, safe preview|
|P2-09|Advanced accessibility/localization; P1-01|TalkBack/keyboard/large text/local formats|
|P2-10|Gap discovery; #89/#115/#172|Deduplicated evidence-based candidate inventory, no feature-count target|
|P4-01|Advanced local models/media|Licence/hardware/free proof or defer|
|P4-02|Supported device/smart home|OS permission/compatibility proof; launcher not active scope|
|P4-03|External/regulated integrations|Official lawful free access or manual handoff|
|P4-04|Infrastructure/agent relay|Free capacity proof or unavailable|

## 8. Ranked next 20 improvements (not 20 new modules)
All use existing/local engines first, low/medium/high relative complexity, Android and web unless marked native; verify against code before assigning a new ticket.
|Rank|Candidate/owner|Status/evidence|Acceptance / effort|
|---|---|---|---|
|1|Daily activity date partition P0-04/P1-09|#174/#175 existing fix|Midnight/reboot/source overlap correct; M|
|2|Call startup race P0-01|Owner report, source hypothesis|Native foreground deadline/repeated start-stop test; H|
|3|End-to-end isolation P0-02|Rules and scoped providers present|Denied cross-scope reads/writes/cache/callbacks; H|
|4|Cost manifest enforcement P0-05|#111/#108 draft|Unverified/billable routes fail closed; M|
|5|EMI reconciliation P0-03|D08 implemented, verify|Imported debit not double-counted; M|
|6|Occasion canonical link P1-02|#170 gap|Create/edit/delete both views, recurrence; M|
|7|Exact back state P1-01|Owner report|Return to anchor, filters and draft; M|
|8|Ledger filter consistency P1-07|D01/02/04 verify|Totals/list/count same dataset; M|
|9|Account lease on tool response P0-02|Existing scoped plumbing; audit|Delayed old response cannot publish; M|
|10|AI action receipts P1-04|Existing roadmap|Actual record IDs, no mock success; M|
|11|Safe offline queue P0-04|SYNC existing partial|Stable operations, conflict and reconnect; H|
|12|Unified availability registry P1-04/12|CAPABILITY_MATRIX inconsistency|Route vs setup vs workflow verified separately; L|
|13|Smart Inbox P1-05|Family inbox exists; extend not clone|Preview dedup and link before save; M|
|14|Global search P1-03|Roadmap; verify implementation|Scoped exact result and revocation; M|
|15|Native/web workflow parity P1-12|37 editors not full parity|Loan/health/approval/career gaps mapped; H|
|16|Reminder recovery P1-08|Existing scheduler|Reboot/permission/timezone and no duplicate alerts; M|
|17|Companion MVP P2-01|#116 existing|Local daily brief with sources, opt-in pause; M|
|18|Validated local documents P2-03|Existing office scope|Actual file opens, privacy/export checks; M|
|19|Recovery rehearsal P2-08|Existing backup scope|Restore synthetic records without duplicates; H|
|20|UX simplification P1-01|Existing roadmap|Measured task success, no duplicate screens; M|
Not an exhaustive ranked 1000-gap list: meaningful acceptance improvements outrank speculative additions. Remaining candidate inventory must compare source routes/types, PR changes and #172 requirements, label proposed/implemented/verified and only create missing child tasks. No fake absence.

## 9. Synchronization matrix
Retain S01–110 from #170/#172; do not renumber existing IDs. Supplemental candidates from conversation S111–170 require deduplication and review before registration. High-priority cross-product acceptance cases: birthday calendar both directions; anniversary/leap day; task completion updates reminder/home; imported card purchase vs card repayment; refund and partial EMI; toll vs top-up; trip budget; prescription reviewed reminder; daily step source/date; document revision/link; revoked role and cached search; automation receipt and uncertain retry; account switch mid-request; offline delete/reconnect; mixed APK/PWA schema versions; restore/import dedup. For each run create/edit/delete, authorized share/revoke, Android→web and reverse, offline/retry/concurrency, timezone/reboot as applicable. Assert source IDs, monetary amounts, permission denial and no duplicate records. Not all 110 have been executed. 

## 10. Free alternatives and security
Native/local deterministic engine, then license-reviewed dependency, then verified free quota, then manual official handoff, else defer. Existing Firebase Spark/Pages only within verified capacity; no billing upgrade. AI allowlist + account confirmation + hard caps; verify actual current provider terms before activation, no external health data. Local file creation, OCR/media and export rather than paid storage/API; maps handoff or permitted offline data; Android WorkManager opportunistic/on-open PWA instead of guaranteed always-on; no paid TURN, card issuing, SMS gateway, live market feeds, mandatory new hardware or certified signature claims. No unapproved telemetry (#117 hold). Security: server rules, account lease, credential vault, attachment validation, no OTP/password capture, exact-action approval and audit, revoke cached data, safe recovery, no false E2EE. External payments/bookings remain user-controlled.

## 11. Parallel release plan and PR triage
Open PRs observed: #175 health fix preserve/review first; #110 FASTag reuse; #108/#111 cost gate review first; #107 QA harness review; #89/#67/#115/#20 documentation overlap consolidate via references after diff review; #59/#57/#48 and #14 security/UX compare with main, cherry-pick only missing verified changes; #22/#19/#18 browser agents review against current gateway; #17/#13 CI compare with current workflow; #117 hold telemetry; #27–37 dependency updates isolate and test compatibility, no bulk merge. Titles/metadata only, no closure/merge recommendation without exact diff. 
Lane A health/call isolated files; B finance ledger; C security/cost; D cross-record links; E UX shell (single integrator); F independent QA and release evidence. #118 file locks for web/app.js,index.html,sw.js, Android navigation/theme, rules and workflows; no parallel edits. Release A P0 device safety and finance, B connected core, C design/search/AI slices, D companion/studio/native conveniences, E conditional expansion. Every slice exact SHA CI + signed in-place upgrade + physical OnePlus Android16 + signed-in PWA + cost/privacy gates + owner approval. Existing main deployment workflow result not permission to publish. Verify actual installed build, signing and rollback. 
Owner approvals: only production merge/deploy/APK/rules/spending, any destructive migration, revised nav/theme if conflicts with prior approved settings, privacy-sensitive external integrations. Do not remove existing records or working functionality. Freeze speculative expansion while critical bugs remain. Final recommendation: one app, one intelligence, connected data, local-first and incremental verified delivery.

## 12. Review completeness
This is a first evidence-grounded independent proposal, not full certification of all code or third-party parity. Pending: complete branch pagination and per-PR exact-head diff/CI, all source routes, device recordings, real device and authenticated PWA, cost/account verification, comprehensive official competitor research, high-fidelity designs, exhaustive acceptance results and deduplicated candidate catalog. No artificial 1000-item quota. No runtime changes.
