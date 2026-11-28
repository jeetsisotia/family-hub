# ALZÉRA: delivery report (29 Nov 2026)

Brief: "ALZÉRA — Ultimate master product development prompt" (shared 28 Nov 23:15). The existing FamilyHub app was evolved, not rebuilt. Sign-in, the application id `com.familyhub.app`, the signing key, the Firebase project `family-hub-1465f` and all data are unchanged.

## 1. What was done, by phase

| Phase | Result | Bundle |
|---|---|---|
| A. Audit | Feature inventory, architecture, roadmap, security, data, migration, API, plugin, AI and automation architecture, test plan, limitations, cost model | p97 |
| B. Brand and navigation | Renamed to **ALZÉRA**, with "FamilyHub by ALZÉRA" as the sub-brand; tabs **Home · Spaces · AI · App Hub · Automations · Profile** | p98 |
| C. Spaces | Spaces screen (Family and Personal), Personal-to-Family sharing, children and guardians, family approvals (rules prepared) | p98 |
| D. Platform services | Permission engine, action gateway, event bus, audit log, emergency stop, Privacy centre, Approvals centre | p98 |
| E. Universal AI | OpenAI and Anthropic with your own keys; router (Manual, Preferred with fallback, Auto); cost estimates; consent for family data; AI memory; model lab | p98, p99 |
| F. App Hub | Connector registry; Google Calendar and Drive write (confirmed one by one); Microsoft 365 read (PKCE); declarative plugin registry, enforced | p98, p99 |
| G. Agents and automation | Automation builder and engine with 7 templates; multi-agent trip planner (travel, calendar, finance and document agents) | p98, p99 |
| H. Family | Command centre, family inbox, decision board | p99 |
| I. Personal Life OS | Projects, flashcards with study (Leitner boxes) | p99 |
| J. Intelligence | Knowledge vault, research studio, universal capture ("Save to ALZÉRA" share target) | p99 |
| K. Ecosystem | Deferred: plugin SDK for outside developers, wearables beyond Health Connect, offline AI | — |
| L. Integration | CI on every bundle (build, emulator, Android 9, unit and rules tests); this report | p100 |

## 2. Feature status

The full per-capability table is in `docs/ALZERA_FEATURE_INVENTORY.md` (audit plus the p98 and p99 update tables).

| Status | Features |
|---|---|
| **Implemented and verified** | Permission engine, gateway, automations and AI routing logic (platform-test, 63 checks); trip planner and agent rules (agent-test, 58); sharing, children and approval rules (115 rules tests); every new screen opens on the emulator with no crash |
| **Implemented, not verified on a phone** | Every new screen's actions: sharing, approvals, automations creating reminders, Google writes, Microsoft sign-in, OpenAI and Claude chats, capture from other apps, research with web search |
| **Blocked on you** | Publishing the Firestore rules (needed for sharing, child approvals and the earlier p80+ features); the Google write scopes on the consent screen; an Azure client id; OpenAI or Anthropic keys |
| **Blocked by infrastructure** | Notion and Slack (they need a server that holds a client secret); TURN for calls on strict networks; Cloud Storage for files; Account Aggregator bank sync |
| **Deferred** | Family availability (free/busy), care coordination, digital twin, knowledge graph, plugin SDK and marketplace, wearables, offline AI, web client |

## 3. Security summary

- **One permission engine** (`core/platform/PlatformLogic.kt`) decides for the UI, AI, agents, automations, plugins and connectors. Firestore rules stay the real boundary.
- **Approvals:**
  - Sensitive actions (pay, book, buy, submit, send, share) always wait for you.
  - A changed action needs a new approval, and approvals expire after 10 minutes.
  - Children's requests go to their guardians or an admin. Nobody approves their own request, and a child never approves.
- **Emergency stop** (Privacy centre) pauses agents, automations and every outside action.
- **Keys and tokens:**
  - AI keys are in Android Keystore slots per provider.
  - Google and Microsoft tokens are kept in memory only, and Microsoft uses PKCE with no secret.
  - Nothing is in Firestore, logs or backups.
- **Kept out of Android cloud backup:** browser history, agent tasks, the audit log, AI memory, captured items and Family Hub files (p98 and p99 fix).
- **Plugins** are declarative and part of the signed app (no downloaded code). Each declares its sections and network hosts, and turning one off stops it everywhere.
- **No new dangerous permissions.** The CI audit still blocks READ_SMS, notification listeners and accessibility services.

## 4. Rules: how to publish (needs your approval)

`firebase/firestore.rules` now holds the waiting p80+ rules plus:
- `families/{f}/shared` (sharing copies)
- `families/{f}/approvals`
- the child flag and guardians on member cards
- new item types mapped to sections

All 115 emulator tests pass (run 46178914912).

1. Review the change: `git diff restore-before-alzera -- firebase/firestore.rules`.
2. Publish:
   - **Console:** in the Firebase console → Firestore → Rules, paste the file and click Publish.
   - **CLI:** `firebase deploy --only firestore:rules --project family-hub-1465f`.
3. To undo, publish `firebase/firestore.rules.backup-2026-11-28-before-spaces`.

## 5. AI and connector setup

See `docs/ALZERA_API_INTEGRATIONS.md` → Setup:
- Google write scopes
- the Azure app registration (redirect `com.familyhub.app://oauth/microsoft`)
- OpenAI and Anthropic keys

Gemini setup is unchanged (`docs/AI-SETUP.md`).

## 6. Cost

Everything runs on the Spark plan and your own AI keys; nothing paid was turned on. The optional paid items (TURN, Cloud Storage, Functions for secret-holding connectors) are listed in `docs/ALZERA_COST_MODEL.md`.

## 7. Test results

| Run | What | Result |
|---|---|---|
| Build APK (p98, run 46174541526) | Build, Android 9, emulator | 164 checks PASS, 0 FAIL, no crash, release **build-128** |
| Unit tests (p99, run 46178897585) | All suites including platform-test and agent-test | PASS |
| Firestore rules tests (p99, run 46178914912) | 115 tests | 115 PASS |
| Build APK (p99, run 46178911842) | Build, Android 9, emulator | **175 PASS, 1 FAIL, no crash**, release **build-129**. The failure was text below the fold of the 320×640 screen (trip planner "Start planning"); the screen dump shows the screen correct, and the check now looks for visible text |

## 8. Limitations

See `docs/ALZERA_LIMITATIONS.md` and `docs/LIMITATIONS.md`. The main ones:
- Automations run while the app is open.
- OpenAI and Claude answer all at once (no streaming); web search works only with Gemini.
- Sharing copies are read by restricted members only within their section access.
- Microsoft tokens last until the app closes.
- Research citations come only from Gemini's web search.

## 9. One consolidated phone checklist

1. Install the newest `FamilyHub-2.1.N.apk` (Releases). The launcher shows **ALZÉRA**, and you stay signed in.
2. Tabs: Home, Spaces, AI, App Hub, Automations, Profile.
   - Spaces → Finance opens Finance; Back returns to Spaces.
   - Spaces → Chats opens Chats.
3. Profile → Privacy centre: turn on the Emergency stop, then try Book a cab. It must be refused. Turn the stop off.
4. Automations: turn on "Document expiring → reminder". If a document expires within 30 days, approve the run and check that a reminder appears.
5. Profile → AI providers: add an OpenAI or Anthropic key → Test and connect → choose Manual and that provider. Ask in AI; the label shows the provider.
6. Profile → Model lab with two providers: compare one question.
7. Profile → AI memory: add "I prefer short answers", then check the next AI reply follows it.
8. App Hub → Connected apps:
   - Add a FamilyHub event to Google Calendar, confirm, and check it in Google Calendar.
   - Save a scan to Drive.
9. Microsoft 365: paste your Azure client id → Connect → sign in → Mail, Calendar and OneDrive lists.
10. *After you publish the rules:*
    - Profile → Personal sharing: turn on Health → on another member's phone, Spaces → Inbox shows the shared items.
    - Turn sharing off: they disappear.
11. *After publishing:* Profile → Children & guardians: mark a test member as a child with you as guardian.
    - On their phone, approve an automation run; it goes to you as a request.
    - Approve it on your phone; on theirs, tap Do it now.
12. App Hub → Plan a trip → follow the steps; the trip, budget reminder and packing list appear; flights open; you book and then confirm.
13. Family life → Decision board: propose, vote from two phones, record the decision.
14. Flashcards: add 3 cards → Learning → study.
15. Share a web link from Chrome to **Save to ALZÉRA** → Captured → Knowledge vault.
16. Research studio (Gemini, web search on) → answer with sources → save to the vault.
17. Plugins: turn off the Cab agent → AI tasks → a cab task says it is turned off.

## 10. Commits and continuation

- **Bundles:**
  - p97 `e68f9c0` (audit)
  - p98 (phases B–G)
  - p99 (phases E–J)
  - p100 (this report)
- **Restore tags:** `restore-before-alzera`.
- **Continuation:** `docs/CONTINUATION-REPORT.md` (Brief 7) and `PROGRESS.md`.


## 11. APK

- **Release:** GitHub Releases **build-129**, `FamilyHub-2.1.129.apk` (76,082,634 bytes).
- **SHA-256:** `ef753f6044c4c2c4efda68986e65d83a841ad0b557fe73eaa01f36dcdcf2b253`
- **Signing:** the same certificate as before (CI check "same signing certificate"), so it installs over the existing app.

## 12. Not mine: the "Build signed Android App Bundle" run

The run at 18:17 (46175053123) failed in setup. It was started outside these bundles. It needs the signing secrets set for the AAB workflow and is not related to ALZÉRA.
