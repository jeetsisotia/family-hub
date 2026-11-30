# Sarah AI on the web, Windows and Linux

**Address:** https://jeetsisotia.github.io/family-hub/

The web app uses the same Google sign-in and the same family data as the Android app (Firestore, live and offline).
It is free: GitHub Pages hosts it and the Firebase Spark plan holds the data.

## What it does
- Home: this month's spending and income, budget use, top categories, reminders due, coming up, last family message.
- Money: every transaction (family and "Only me"), filters by month, card/account and text; add an expense or income
  with category and "Paid from" (credit card, debit card, account, UPI, cash); your cards and accounts with this month's use.
- Family chat: the family group chat, live; send messages (photos, voice and files show as "open in the app").
- Space selector (top bar): Everything · Personal space (only your "Only me" records) · Family space (shared records).
  Changing the family here changes it on the phone too, and the other way round.
- Reminders: add (Only me or family), tick done, grouped Overdue · Due today · Upcoming · Snoozed · Done; add calendar
  events (family or Only me). The phone app rings at the time.
- Tasks & shopping: the same task and shopping records as the phone (add, assign, due date, tick done).
- Travel: trips planned on the phone (destination, dates, budget, travellers), live.
- Documents: documents, policies, vehicles and vault items with renewals (files stay on the phone that added them).
- Search: across money, chat, reminders, events, cards, accounts and documents.
- Assistant: the **same conversations as the phone** (start on one, continue on the other; new, rename, pin, archive,
  delete, export, search). Answers money and reminder questions without AI; "remove reminders older than a week"
  previews the reminders, asks to confirm and can be undone. With your own free Gemini key (kept only in that
  browser) it answers anything, keeping the conversation's context.
- Light, dark or automatic appearance; works offline and syncs when back online.

## Install on Windows, Linux or Chromebook
1. Open https://jeetsisotia.github.io/family-hub/ in Chrome or Edge and sign in with Google.
2. Click the install icon at the right of the address bar (or menu → "Install Sarah AI", or Settings → Install in the app).
3. Sarah AI now opens in its own window from the Start menu / app launcher / taskbar, like any desktop app.

Uninstall: open the app → menu (⋮) → Uninstall.

## Not in the web app (use the phone app)
SMS and email import, statement PDFs, calls, SOS and location, step counting, home-screen widgets, attachments.

## Android ↔ web parity (30 Nov 2026)
| Area | Android | Web |
|---|---|---|
| Money: transactions, filters, add/edit/delete, categories, cards/accounts, exports | ✓ | ✓ |
| Imports (SMS, Gmail, statements) | ✓ | — (phone only: device/OAuth access) |
| Forecast, financial health, debt plan | ✓ | Home shows month-end forecast; full screens phone only (planned) |
| Reminders, calendar events | ✓ | ✓ (add, done, grouped) |
| Tasks & shopping | ✓ | ✓ |
| Travel | ✓ (plan, packing, budget) | view only |
| Documents | ✓ (files + details) | details only (files stay on the phone) |
| Family chat | ✓ (media, calls, stickers) | text + stickers; media shows "open in the app"; no calls |
| AI assistant + history | ✓ | ✓ (synced conversations) |
| Health, SOS, location, steps, widgets | ✓ | — (device sensors) |

See `docs/SYNC.md` for how the data is shared.
