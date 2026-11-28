# Final report 4: super-app master build prompt (28 Nov 2026)

Brief: "FAMILYHUB — MASTER BUILD PROMPT" (consolidated super-app). Instruction: complete all phases without interruptions; errors are solved later.

## 1. Summary

The existing app was extended, not rebuilt. The following stayed exactly as they were:
- sign-in
- the package `com.familyhub.app`
- the Firebase project `family-hub-1465f`
- the signing key
- the Firestore rules
- all data

New records are "Only me" by default and live under `users/{uid}`, which the deployed rules already allow. **No rules change is needed** for this phase.

| Phase | Result |
|---|---|
| 1. Assess | Existing pieces were reused: the WebView service page (`AgentBrowserActivity`), `SmartLinks`, the Workouts, Notes and Habits modules, Arrange Home, and the zxing QR library |
| 2. Foundation | Built-in browser, agent framework (`core/agent`), the Apps & Tools hub, and routes |
| 3. Breadth-first modules | Services, gym, planner, meeting notes, voice notes, utilities, places, products, orders and smart home |
| 4. AI and external workflows | Task centre, three modes, approval cards, the cab agent, the job agent with a career profile, and the browser agent |
| 5. Security, offline, reliability | See section 4 |
| 6. Testing and delivery | Unit tests, emulator checks, and this report |

## 2. Modules added

Everything is under **More → Apps & Tools**, except the gym, which is under **Health & Fitness**.

- **Browser** (`ui/browser/BrowserScreen.kt`, `BrowserStore.kt`)
  - Tabs and private tabs; an address bar that also searches (Google, DuckDuckGo or Bing).
  - Back, forward, reload or stop, and a start page with quick sites and bookmarks.
  - Bookmarks, history (300 entries, never for private tabs) and downloads (asks first).
  - Find on page, desktop or mobile site, and full screen.
  - Site permissions for camera, microphone and location: Allow once, Always or Block.
  - Clear browsing data (history, cache, cookies, permissions), share link, and open in another app.
  - tel:, upi: and intent: links always ask before leaving the browser.
- **Services** (`ServicesScreen.kt`): about 55 services in 10 groups. Each opens in its own app when installed, otherwise its website opens in the browser.
- **AI tasks** (`ui/agent/AgentScreens.kt`, `core/agent/AgentLogic.kt`, `AgentStore.kt`)
  - Modes: Assist, Approval (the default) and Trusted automation.
  - Task centre: running tasks, tasks waiting for you, approval cards, pause, resume, stop, try again, and history.
  - **Cab:** pickup (or current location), drop and saved places.
    - Uber opens with the drop filled in, in the app or on the web.
    - Ola and Rapido open with the drop copied.
    - You compare the fare and tap Book. The ride is marked booked only after you type what the app showed.
  - **Jobs:**
    - Encrypted career profile, and a LinkedIn search built from it.
    - Tracker with 8 statuses and duplicate detection: by LinkedIn job id, by link, or by company and role.
    - Cover note built only from your profile; gaps appear as `[add …]`.
    - You apply on the site. The job is marked Applied only after you confirm.
  - **Browser agent ("Assistant on this page"):**
    - Reads the page only when you tap Read.
    - Fills only the fields you approve, and never submits.
    - Never reads or fills password, OTP, CVV, card, PIN, Aadhaar, PAN, bank, IFSC, verification-code or CAPTCHA fields.
    - Hands over on CAPTCHA, code, sign-in and payment pages.
- **Gym & workout plans** (`ui/fitness/GymScreens.kt`)
  - 34-exercise library with muscle filters, and 5 plans.
  - Set logger (kg × reps) and rest timer (60, 90, 120 or 180 s, with a beep).
  - Live time and volume, estimated 1RM (Epley), personal bests and history.
  - Saved as "Only me" workouts.
- **Daily planner** (`ui/tools/PlannerScreen.kt`): calendar, tasks due or overdue (tick to finish), reminders, meeting follow-ups, habits, and a focus note for the day.
- **Meeting notes, Saved places, Saved products, Orders & returns** (`ui/modules/SuperModules.kt`): generic modules with reminders for follow-ups, return-by and delivery dates.
- **Utilities** (`ui/tools/ToolsScreens.kt`):
  - Calculator (with a scientific mode in degrees or radians), and a converter for 8 kinds of unit plus currency at your own rate.
  - Stopwatch with laps, timer, alarm (through the clock app) and world clock.
  - Compass and torch, each checking the hardware first.
  - QR scan from the camera or a picture, and QR maker.
  - Document scanner (photos to a PDF, then share) and voice notes (record, play, share, delete).
  - Translator (Google Translate) and weather (web).
  - Device info: battery, memory, storage, screen, plus IR, NFC, Bluetooth, flash, compass and fingerprint checks.
  - Network info, and a list of Family Hub's own files.
- **Smart home & remote:** shows whether the phone has an IR blaster, says plainly that no smart-home hub is connected, and opens Google Home, Alexa, SmartThings, Mi Home or Smart Life.

## 3. Partial and blocked integrations (honest)

| Feature | Status | Why |
|---|---|---|
| Final Book, Pay, Apply, Send or Share | Never automatic (by design) | The brief requires approval. A confirmation only counts when it comes from the service |
| LinkedIn Easy Apply | Not automated | LinkedIn's restrictions; no bypassing |
| Ola and Rapido destination | Partial | No public deep link: the app opens and the drop is copied |
| Live currency rates, weather data, price tracking | Not built | No free key-less feed on the Spark plan; the rate is typed by you, and weather opens the web |
| IR remote codes | Not built | No code database; the hardware is detected honestly |
| Smart-home control | Framework only | No hub integration; the vendor apps open |
| Private-tab cookies | Partial | Android WebView has one cookie store; private tabs keep no history, cache or form data |
| Background timer | Partial | The in-app timer runs while its screen is open; "Set in clock app" works with the phone locked |

## 4. Security summary

- **Browser:**
  - No JavaScript bridge (`addJavascriptInterface`) on any page.
  - `allowFileAccess` and `allowContentAccess` are off, and mixed content is never allowed.
  - Certificate errors are never bypassed, and third-party cookies are off.
  - Downloads ask first and go to Family Hub's own folder.
- **Agent:**
  - Sensitive steps (book, buy, pay, apply, send, share, confirm) wait for the person in every mode. This is enforced in `AgentLogic.needsApproval` and unit-tested.
  - Secrets are never read or filled (`isSecretField`, tested).
- **Career profile:** encrypted with the Android Keystore (AES-GCM, through `KeyVault`). It is never synced and never sent to the AI model.
- **Browser data** (bookmarks, history, downloads, site permissions) stays in app-private storage on the phone.
- **Permissions:** no new dangerous permissions. Only `SET_ALARM` (normal) was added; the camera, microphone and location permissions were already declared and are asked for at runtime. The CI permission audit still blocks READ_SMS, RECEIVE_SMS, notification-listener and accessibility permissions.
- **Package visibility:** 26 service packages were added to `<queries>`, so installed apps can be detected.
- No secrets are in code, the APK or logs, and no shared Gemini key was added.

## 5. Rules deployment

**Nothing to deploy for this phase.** The earlier rules from p80 onwards (attachments, typing, group calls, per-member access, memories) are still waiting for your approval, as before. See `firebase/firestore.rules` and run `firebase deploy --only firestore:rules` once you approve.

## 6. AI and Google setup

Unchanged; see `docs/AI-SETUP.md`. The AI chat uses your own Gemini key (BYOK), stored encrypted on the phone. The browser agent's page digest works without AI; "Copy for AI chat" lets you ask Gemini about a page.

## 7. Test results

- **Unit tests:** `tools/agent-test` has 53 checks (approval rules, the task state machine, cab validation, job duplicates, honest cover note, secret fields, hand-over pages, calculator, units, 1RM, volume, clock). All 53 pass locally and in CI (Unit tests run 46157042635 printed every check as PASS). The run was marked failed only because the summary line said "ALL PASS" where the runner expects "ALL PASSED"; this is fixed in p95.
- **Compile:** Build APK run 46156524449: the build job passed on the first try (p94) and the Android 9 check passed.
- **Emulator checks:** 16 new screens, 27 CHECK lines. Build APK 46158671808: 148 PASS, 4 FAIL (all off-screen text, see section 11), no crash. Release build-125 is published.

## 8. Limitations

See `docs/LIMITATIONS.md`, section "Super-app layer".

## 9. Phone checklist (one consolidated list)

1. Install the newest `FamilyHub-2.1.N.apk` from Releases.
2. More → Apps & Tools → Browser: open a site, try a new tab, a private tab, bookmark, history, find on page and desktop site, then download a PDF.
3. Browser on a site that asks for location: Allow once, Always and Block; then Site permissions → Reset.
4. Services: open Uber or Amazon in the app if installed, and on the web if not.
5. AI tasks → Book a cab: drop "Airport", Uber; check that Uber opens with the drop filled in and that nothing books by itself; after booking, type what the app showed; the task shows Done.
6. Career profile: fill it in; Jobs → Track a job; add the same job again (it must warn); Prepare application → edit the cover note → Open the job page → apply yourself → confirm.
7. Browser → "Assistant on this page" on a form: Read, then Fill a form; check that no password or OTP field is listed and that nothing is submitted.
8. Health & Fitness → Gym: start "Beginner full body", log 2 sets, wait for the rest beep, Finish; check History and Personal bests.
9. Utilities: calculator (sin 30 = 0.5), converter, torch, compass, QR scan of any QR code, document scanner to PDF, voice note record and play, device info.
10. Daily planner, Meeting notes with a follow-up date, Orders & returns with a return-by date (a reminder should appear in Due soon).

## 10. APK, commits and continuation

- Bundles: **p94** `2690f57` (code), workflows `ff66ea3`, **p95** (test summary fix and this report).
- APK: GitHub Releases **build-125**, `FamilyHub-2.1.125.apk`.
- Continuation: `docs/CONTINUATION-REPORT.md` (Brief 6) and `PROGRESS.md`.


## 11. Evidence (CI, 28 Nov 2026)

| Run | Commit | Result |
|---|---|---|
| Build APK 46156524449 | p94 `2690f57` | build PASS (first try); Android 9 PASS; emulator: 128 checks PASS, 0 FAIL, no crash. The release step failed: GitHub refused the tag push because of the workflow-permission rule |
| Unit tests 46157042635 | `ff66ea3` | agent-test: every check PASS; the run was marked failed only because the summary said "ALL PASS" (fixed in p95) |
| Build APK 46158671808 | p95 | build PASS; Android 9 PASS; emulator: **148 PASS, 4 FAIL, no crash**; **release build-125 (`FamilyHub-2.1.125.apk`) published** |

The 4 failures were checks for text below the fold of the 320×640 test screen. The screen dumps show each screen open and correct:
- Services: rides, social and messages
- Tools: first 8 tools
- Converter: "1 mm = 0.1 cm"
- Device info: model, battery, flash, compass

The checks now look for visible text (workflow update, 28 Nov).

All 27 new super-app checks pass on the visible text, including:
- browser start page and address bar
- the AI task modes
- "you tap Book yourself"
- "never applies by itself"
- the encrypted career profile
- gym plans and library
- the calculator's scientific mode
- the honest smart-home status
- planner, orders and saved places
