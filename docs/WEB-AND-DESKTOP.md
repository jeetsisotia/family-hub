# SARAH AI on the web, Windows and Linux

**Address:** https://jeetsisotia.github.io/family-hub/

The web app uses the same Google sign-in and family data as Android through Firestore, with live updates and offline caching. GitHub Pages hosts the web app and the Firebase Spark plan stores the app data.

The PWA v193 integration was published on 1 December 2026 from main commit `0b70dcdf` after [PR #53](https://github.com/jeetsisotia/family-hub/pull/53) merged, by [Deploy web app #71](https://github.com/jeetsisotia/family-hub/actions/runs/46657477326). The subsequent stylesheet and cache update in [PR #55](https://github.com/jeetsisotia/family-hub/pull/55) was published from `00736ef` by [Deploy web app #72](https://github.com/jeetsisotia/family-hub/actions/runs/46666398092); the application module remains v193. The platform and device limitations below still apply.

This feature branch includes additional workflows and account-isolation fixes under [draft PR #48](https://github.com/jeetsisotia/family-hub/pull/48). Those additions remain unpublished until that PR is reviewed, approved and deployed. The historical v193 deployment above does not establish that the expanded implementation is live; [WEB_APP_PARITY.md](WEB_APP_PARITY.md) records the branch's actual coverage and remaining boundaries.

## What works on the web

- **Home:** this month's spending and income, budget use, top categories, due reminders, upcoming items and the latest family message.
- **App Hub:** search available tools, including 37 portable record editors, private notes, saved products and memories. Branding and page controls stay visible while the category menu and page content scroll.
- **Money:** family and personal transactions; add, edit, delete, filter and bulk-recategorise; computed account/card/loan summaries and dues; transfers, payments, snoozing, rescheduling and skipping supported dues; reviewed private INR statement CSV import; CSV/JSON export and print/save as PDF. Financial actions require current server data and retain the Android record contract.
- **Insights:** spending pace, month-end forecast, usual-month comparison, budget use, category comparisons, savings scenarios, savings-goal timing and debt payoff simulation. Some financial-health measures need account balances and are available in the Android app.
- **Family:** create or join a family, manage your profile, switch or leave a family, and view membership and invites. Authorized administrators can approve or remove members, manage section access and edit the budget; administrator changes remain owner-controlled.
- **Health:** manual water logs, medicine dose checks and stock, habit ticks/streaks, entered food totals, private period history/calendar, saved readings and workouts. The gym panel provides the native exercise library and preset plans, sets in kilograms, a foreground rest timer, history and estimated one-rep maximums. Workouts sync privately to Android Gym History. The Personal fitness coach builds an offline weekly plan; its profile stays in that browser, while completed workouts and weekly reminders sync privately. Health Connect collection and device sensors run on the phone.
- **Decisions and learning:** create family decisions, vote and record the leading result; edit flashcards, reveal answers, grade recall and schedule the next review using the native study intervals.
- **Backup and restore:** export a native-compatible backup from fresh, authorized server reads and restore missing records without overwriting existing ones. Shared restores require current active owner/admin authority in each transaction. Failed reads do not fall back to retained cached family records.
- **Family chat:** live messages, photos, voice messages and files; reactions, replies, copy, edit and delete for your own messages; typing and seen status; one-to-one and group voice/video calls (up to four participants).
- **Space selector:** Everything · Personal space (Only me) · Family space. Switching the active family here is reflected on the phone, and vice versa.
- **Reminders and calendar:** add personal or family reminders and events; reminders are grouped into Overdue, Due today, Upcoming, Snoozed and Done.
- **Tasks & shopping:** add and assign tasks, set due dates, mark complete and manage shopping records.
- **Travel:** view and edit trips, itinerary, packing, transport, hotel and document notes using Android's existing records. Travel view/edit access controls apply. Revoking access removes cached trip details and closes an open editor.
- **Private notes and wishlist:** create, edit and delete notes and saved products in your account's **Only me** records. Product prices are entered manually; opening a store link is a separate action.
- **Memories:** browse private and permitted family albums. Photo bytes are loaded only when you open a photo, using the same protected records as Android. Adding and editing albums remains available on Android.
- **Documents:** view document, policy, vehicle and vault metadata and renewal details. Document files remain on the phone that added them.
- **Search:** search money, chat, reminders, events, cards, accounts and documents.
- **Assistant:** conversations synchronise with Android; create, continue, rename, pin, archive, delete, export and search them. The assistant answers supported money and reminder questions without AI, and can use your own Gemini key in that browser for other questions. Ambiguous destructive requests about bills ask for clarification rather than changing data.
- **Appearance and offline use:** light, dark or automatic appearance, a cached app shell and available saved records. Family access is verified against the server before new shared subscriptions can populate a view. CSV imports, financial actions, health check-ins and backup/restore require online server reads or transactions; they are not promised as queued offline actions.

## Install on Windows, Linux or Chromebook

1. Open https://jeetsisotia.github.io/family-hub/ in Chrome or Edge and sign in with Google.
2. Use the install icon at the right of the address bar, or the browser menu → **Install SARAH AI**. You can also use Settings → Install in the app.
3. SARAH AI opens in its own window from the Start menu, app launcher or taskbar.

Uninstall: open the app menu (⋮) and choose Uninstall.

## Phone-only capabilities and boundaries

- Bank SMS reading/sharing, Gmail import and XLSX statement import are handled on Android. The web supports the INR CSV format described below. PDF statements are not parsed.
- SOS, live location sharing, step counting from device sensors and Android home-screen widgets require the phone.
- Health Connect data collection is on the phone; the web Health page displays available saved readings.
- Document and vault files remain on the phone that added them. The web app exposes metadata and renewal details, not the local file contents.
- The web app does not run while its browser tab or installed window is closed; background reminder notifications require an open web app. Android background reminders use the phone's notification/alarm services.

## Import an INR statement on the web

Open **Money → Import CSV** while signed in. The importer accepts a UTF-8 CSV up to 1 MB and 200 transactions, with **Date**, **Description**, **Debit** and **Credit** columns. **Reference** is optional. Dates must be `YYYY-MM-DD` or `DD/MM/YYYY`; put a positive amount in either Debit or Credit. Comma-grouped amounts must be CSV-quoted. This is a supported column format, not a promise to read every bank's export unchanged.

Parsing happens in your browser. The source file is not uploaded. Only rows you select are saved in your own `users/{uid}/expenses` records. An online sync is required to check existing transactions and commit the import. Possible duplicates start unselected and can be selected when they represent separate payments; rows already saved by this importer are not overwritten. If new matching records arrive before saving, review the selection again. Uncheck transfers, card payments and other moves so they are not counted as income or spending.

## Android ↔ web parity (1 Dec 2026)

| Area | Android | Web |
|---|---|---|
| Money: transactions, filters, add/edit/delete, categories, cards/accounts, exports | ✓ | ✓ |
| Imports (SMS, Gmail, statements) | ✓ | supported INR CSVs with duplicate review; SMS/Gmail/XLSX remain on Android |
| Forecast, insights and debt payoff | ✓ | ✓ (Insights; selected health measures need balances) |
| Family setup, overview, invites and administration | ✓ | create/join, profile, approvals, roles, section access and budget with server authorization |
| Health and fitness coach | ✓ (coach, logger, Health Connect) | manual check-ins, private periods, coach, preset gym sessions/rest timer/history; Health Connect collection on phone |
| Decisions and flashcard study | ✓ | decision/vote/finalize and graded next-review scheduling |
| Portable record editors | ✓ | 37 editors using the native schema; specialist actions are tracked separately |
| Backup and restore | ✓ | native-compatible authorized export and missing-only restore |
| Reminders and calendar events | ✓ | ✓ |
| Tasks and shopping | ✓ | ✓ |
| Travel | ✓ (plan and edit) | ✓ (plan and edit with Travel permission) |
| Private notes and saved products | ✓ | ✓ (Only me) |
| Memories | ✓ (create and browse) | browse private and permitted family albums |
| Documents | ✓ (metadata and local files) | metadata only |
| Family chat | ✓ (media, reactions, calls) | ✓ (media, reactions, one-to-one/group calls) |
| AI assistant and conversation history | ✓ | ✓ (same account conversations) |
| SOS, live location, device steps, widgets | ✓ | — (device capabilities) |

See [SYNC.md](SYNC.md) for the data paths and cross-device sync behaviour.
