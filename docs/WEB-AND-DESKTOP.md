# SARAH AI on the web, Windows and Linux

**Address:** https://jeetsisotia.github.io/family-hub/

The web app uses the same Google sign-in and family data as Android through Firestore, with live updates and offline caching. GitHub Pages hosts the web app and the Firebase Spark plan stores the app data.

## What works on the web

- **Home:** this month's spending and income, budget use, top categories, due reminders, upcoming items and the latest family message.
- **App Hub:** search the available tools and open them from Home, including private notes, saved products and memories.
- **Money:** family and personal transactions; add, edit, delete, filter and bulk-recategorise; cards and accounts; reviewed private INR statement CSV import; CSV/JSON export and print/save as PDF.
- **Insights:** spending pace, month-end forecast, usual-month comparison, budget use, category comparisons, savings scenarios, savings-goal timing and debt payoff simulation. Some financial-health measures need account balances and are available in the Android app.
- **Family:** member list, relations and roles, pending status, invite code, budget use and savings-goal progress. Role and access changes are made in the Android app.
- **Health:** medicines, latest saved readings and recent workouts are viewable. Log gym sets in kilograms and repetitions, save a private workout, and see your best estimated one-rep maximum per exercise from the same records as Android Gym History. The Personal fitness coach builds an offline weekly plan in the browser and can save completed workouts to the same private records used by Android. The browser keeps its coach profile locally; completed workouts and weekly workout reminders sync as private records. Health Connect collection and device sensors run on the phone.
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
- **Appearance and offline use:** light, dark or automatic appearance. The app shell and Firestore data cache work offline and sync when connectivity returns.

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
| Family overview and invite | ✓ | ✓ (overview; role/access changes in app) |
| Health and fitness coach | ✓ (coach, logger, Health Connect) | ✓ (coach, gym sets, strength history, saved readings; Health Connect collection on phone) |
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
