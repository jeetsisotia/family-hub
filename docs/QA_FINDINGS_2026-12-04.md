# SARAH AI QA findings — 4 December 2026

Source: owner Android screen recording (build 228/229, light theme) reviewed by ChatGPT, plus Claude's automated
audit of the latest `main`. Severity: P0 critical, P1 high, P2 medium, P3 enhancement.
"Emulator" means verified in CI on Android emulators (API 34 and 28); "device" means verified on the owner's phone.

## Fixed

| ID | Sev | Platform | Finding | Root cause | Fix | Evidence | Ref |
|---|---|---|---|---|---|---|---|
| CHAT-GIF-01 | P1 | Android, Web | Chat list showed raw `<div class="tenor-gif-embed" data-po…` | Tenor "Embed" share code pasted as text; neither app recognised it | `SharedGifs.kt` / `chat-gifs.mjs` (same rules): list, replies, notifications show "🎞️ GIF: title"; bubble shows GIF card (web: opt-in preview); new pastes saved as the plain tenor.com link; never rendered as HTML | SharedGifsTest (18), chat-gif-embed.mjs, browser.mjs demo message, security.mjs "pasted GIF embed code is sent as its plain link" | #131 |
| NAV-01 | P2 | Android | You tab titled "Family"; Browse titled "App Hub" | Top-bar title derived from the borrowed page colour style | `PageStyles.titleFor` names the selected tab | Emulator checks "top bar: YOU/BROWSE/CHATS/AI titled …" | #131 |
| NAV-02 | P2 | Android | Header App Hub (grid) button opened the web browser | `onApps` navigated to `apps_tab`, mapped to the Browse tab | Opens App Hub (`apps_hub`), shown as current there | Code path; emulator title checks | #131 |
| NAV-03 | P3 | Android | Home showed a Home button that did nothing (three Home controls) | Bar always showed Home | Hidden on Home; logo and bottom tab still go Home | Emulator check "no redundant Home button on Home" | #131 |
| NAV-04 | P2 | Android | Back on Chats/AI/You closed the app; Back on Browse (no page history) did nothing | No Back handler for top-level tabs; browser called a no-op goBack | Back returns to Home; Home exits | Code review (needs device check) | #131 |
| HOME-01 | P2 | Android | Quick actions cut off ("Scan" half hidden), smallest label size | Sideways scroll row with no cue, labelSmall | 4-column grid, labelMedium two-line labels, button semantics | Emulator screenshots (Home) | #131 |
| CAL-01 | P1 | Web | Repeating events (birthdays, weekly) vanished after their first date | Lists used the original start date | Next occurrence (Android rules) in Calendar, Home, Today | calendar-events.mjs, browser-calendar.mjs | #130 |
| CAL-02 | P2 | Android | Deleted birthdays still shown in Calendar | Projection ignored `isDeleted` | `OccasionProjection` | OccasionProjectionTest (15) | #109 |
| CALL-01 | P1 | Web | Refusing the microphone while starting a group call still rang the family | Call document written before media | Media first | security.mjs (3 tests) | #129 |
| CALL-02 | P1 | Web | Refusing media while joining left you "joined" | `joined` written before media | Media first | security.mjs | #129 |
| CALL-03 | P1 | Android 14+ | Voice call without camera permission lost its foreground service | Claimed camera FGS type without permission | Claim only granted types | Emulator suite | #124 |
| A11Y-01 | P2 | Web | 28 + 4 text styles below WCAG AA (incl. Home illustration overflow on phones) | Accents on tints, faded text, overflow | Darkened accents, overflow clip | browser-contrast.mjs (25 routes × 2 themes × 2 widths): 0 issues | #125, #126 |
| UI-01 | P1 | Android | Top bar covered time, signal, battery | No status-bar inset | Inset padding | Emulator check; owner confirmed on device | #123 |
| WEB-PAR-01a | P2 | Web | Shopping had only names; "bought" overwrote Unavailable; list forced to "Groceries" | Web form predated Android shopping fields | Android fields, per-list totals, item editor, completion fields, list name on add | shopping-tools.mjs, browser-shopping.mjs, security tests | #133 |
| WEB-PAR-01b | P2 | Web | No family activity timeline | Not built on web | Port of Android Timeline.kt with the same privacy rules | family-timeline.mjs (Android fixtures), security test | #134 |
| UX-01 | P3 | Android | You and App Hub both listed tools | Two libraries | App Hub = complete library; You = profile, family, account | Emulator checks for both screens | #135 |

## Open

| ID | Sev | Platform | Finding | Next step |
|---|---|---|---|---|
| GIF-02 | P3 | Android | Tenor/GIPHY GIFs show as a card, not animated, on Android | Animated preview would load from Tenor; needs a privacy opt-in like the web |
| DEV-01 | P2 | Android | Device-only behaviour (Back, call audio, camera, notifications, keyboard) verified on emulator only | Owner phone checklist: docs/PHONE_TEST_CHECKLIST.md |
| PR-01 | — | Repo | #114/#75 legal pages and sign-in acknowledgement | Closed on owner decision; meeting export ported in #132 |

## Automated coverage at this point

- Web: browser.mjs (25 routes, editors, chat, demo isolation), contrast (25 routes, light/dark, 390/1280), keyboard, calendar,
  appearance, phone composer; security.mjs 88 isolation/permission tests; sync-state 31; module suites.
- Android: unit CI (ledger, parsers, chat, stickers, GIFs, occasions, …), emulator smoke 201+ checks, upgrade over
  build 214 on API 34 and 28 with data retained, Android 9 install, signer identity.
- Firebase: rules tests in CI.
- Not automated: real-device calls between two phones, camera/microphone hardware, notification delivery when closed.
