# SARAH AI defect tracker

Source of truth for defects under the master specification (`docs/SARAH_AI_MASTER_SPECIFICATION.md`, §B and §M.62)
and the owner's consolidated UAT of build 244 (`docs/SARAH_AI_UAT_BUILD_244_REQUIREMENTS_2026-12-05.md`).
Status values: Not Started, Investigating, In Progress, Implemented, Testing, Verified, Blocked, Released.
"Verified" means automated tests and CI on the exact PR head; physical-device verification is listed separately
and is never claimed without the owner's evidence. "Resolved in UAT" is the owner's own result on build 244.

## Build 244 UAT (5 Dec 2026)

Owner evidence: screenshots 1000469139, 1000469138, 1000469108, 1000469107, 1000469098, 1000469096, 1000469066,
1000469065, 1000469064, 1000469063; recordings 1000469132 (finance accuracy), 1000469133 (jobs), 1000469142 (trip).
Upgrade baseline for the next APK: installed 2.1.244 (build 244). Builds 245–249 were published after it and are
superseded by the next release.

| ID | Owner status (UAT 244) | Remaining requirement | Root cause (confirmed in code) | Fix | Tests | PR | Status | Device check |
|---|---|---|---|---|---|---|---|---|
| D01 | Partially resolved | Custom categories missing from transaction selectors | The transaction sheet, bulk change, imports, budgets, AI finance actions and the web form used the hard-coded built-in list (`financeCategories`), so "Saloon" never appeared and "Salary" was offered for an EMI | One source (`categoriesFor`: built-in that fits the kind + the family's own), new searchable picker (Recent, Your categories, Built in); web form and bulk use the same rule | ledger-test, accuracy-test | #152 | Implemented, CI green | Pending |
| D02 | Reopened | Incorrect uncategorised results | Imports file unknown merchants under Other, and Other counted as a chosen category: 1,191 imported bank debits were never offered as needing a category. The Transactions breakdown was computed from the unfiltered list, so it showed categories the filter excluded | `Recategorize.uncategorised` also covers Other filled in by an import and never confirmed (`categoryConfirmed`); choosing any category marks it chosen and it leaves the list at once; total, count, breakdown and list come from one filtered set | accuracy-test (UAT244 ×7, by transaction id) | #152 | Implemented, CI green | Pending |
| D03 | Resolved in UAT | Preserve wallet last-four fix | — | Kept; regression for cash, wallet, FASTag, accounts, cards | accuracy-test | #152 | Preserved | Owner: passed |
| D04 | Reverification required | Validate actual unmapped transactions | A spend paid by Wallet or FASTag (method chosen, no saved account) was counted as untagged forever | Cash, Wallet and FASTag methods count as tagged; one rule for card, chip and list | accuracy-test | #152 | Implemented, CI green | Pending |
| D05 | Partially resolved | Internal browser and Jobs agent | Every job site was sent outside the app (fix for LinkedIn's blank embedded page applied to all sites) | Naukri, Indeed, Glassdoor, foundit, Google Jobs open in SARAH AI's browser; LinkedIn goes to its app or the browser with the reason shown; search kept after Back; listings vs search links stated | agent-test | #155 | Implemented | Pending |
| D06 | Partially resolved | Trip agent interaction and sequencing | Plan put "add to calendar" and "budget reminder" (each with an approval) before comparing and booking | Order: details → compare → you book → confirm → one approved after-booking step (calendar, payment reminder, packing list); international suggested from places; flight parameters unchanged | agent-test (UAT244 ×8) | #155 | Implemented | Pending (Google Flights parsing) |
| D07 | Resolved in UAT | Preserve AI home and Agent Hub | — | Kept; AI page without a key now lists what works locally and what needs a provider | agent-test (AgentHubTest) | #155 | Preserved + improved | Owner: passed |
| D08 | Partially resolved | Link bank transactions to EMIs, no double counting | No way to say a bank debit *is* an EMI: "Mark paid" saved EMI 25 (₹20,660) and the ACH debit for the same payment was imported, so both counted | `EmiLink`: link from the transaction or the EMI calendar (suggestions by amount, date, account, description; search; review). No entry created; the app's own entry is merged (kept, not counted); part payments add up (PARTIAL); unlink restores both; Accuracy finds EMIs counted twice; web status/dues follow | ledger-test (+25), accuracy-test, web finance-tools | #152 | Implemented, CI green | Pending |
| WEB01 | Pending | Deployed web verification | — | Pages deploy of `main` checked through the GitHub API (078cf3c, success). Signed-in checks of the live site were **not** done: this session has no signed-in browser access to the site | — | — | Blocked (needs a signed-in browser check) | Pending |

### New defects found while working on UAT 244

| ID | Sev | Area | Issue | Root cause | Fix | PR | Status |
|---|---|---|---|---|---|---|---|
| N01 | P1 | Chat media | Camera photos blurred before sending | `TakePicturePreview` returns the camera app's small preview bitmap | Full photo via `TakePicture` to a private cache file | #153 | Implemented |
| N02 | P1 | Chat media | Gallery photos soft on phones | 1280 px at JPEG 78 (Android), 1280 px (web): below a 1080 × 1920 screen | Standard 1920/82, HD 3072/90, Original bytes ≤ 4.5 MB; one decode, EXIF upright, one compression; viewer 2560 px | #153 | Implemented |
| N03 | P2 | UI | Bottom sheets see-through (transaction details, attachment menu) | Sheets used the translucent glass panel colour | Solid sheet colour app-wide | #152 | Implemented |
| N04 | P2 | Navigation | You highlighted on Money, Travel, AI tasks | Bar followed the tab a page was opened from | `ActiveTab` maps the page to its tab (none for modules) | #154 | Implemented |
| N05 | P2 | Finance | Custom categories could not have budgets | Budget dialog listed built-in categories only | Uses `categoriesFor`; unknown budgets kept | #152 | Implemented |
| N06 | P2 | AI | AI-added expenses mapped custom names to built-ins | `normalizeCategory` knew built-ins only | Family's own categories matched first | #152 | Implemented |
| N07 | P3 | Chat | A GIF chosen from the phone did not play | Sent as a file, not a picture | Sent as a picture | #153 | Implemented |
| N08 | P3 | Travel | "Trip to dubai" | Title used the typed text | Place names capitalised | #155 | Implemented |
| N09 | P2 | Web | Web form offered Salary for spends and no custom categories | Fixed `CATEGORIES` list | `categoryOptions(kind)` with the family's own categories | #152 | Implemented |

## Earlier cycle (released in 2.1.242 / 2.1.244)

Evidence: owner screenshot 1000468830.jpg and recordings 1000468831–1000468836.mp4 (5 Dec 2026), build 2.1.235.

| ID | Sev | Module | Issue | Evidence | Root cause (confirmed in code) | Fix | Tests | PR | Status | Device check |
|---|---|---|---|---|---|---|---|---|---|---|
| D08 | P1 | Loans & EMIs | KIA Seltos: all 84 EMIs (to Nov 2031) shown Paid, EMIs left 0, principal left ₹0; today's EMI 25/84 shown Paid in the due calendar | 1000468836 | "EMIs already paid before adding here" (`paidInstallments`) is a count; ₹4,95,840 was typed. `Ledger.loanStatus` (Android) and web `loanStatus` added it to the paid count with no cap or due-date check. Display-only: stored loan intact, no record loss. | Declared history covers only EMIs already due; future EMIs paid only by a recorded payment; impossible values not applied and shown for confirmation with a suggested count (24); principal vs scheduled repayments shown apart; clearer labels | LedgerTest +13 (exact loan), finance-tools.mjs D08 | #136 | Released in 2.1.242 (build-242) | Pending |
| D02 | P1 | Categories / Accuracy | "1217 spends without a category" but "Only uncategorised" shows 0 | 1000468831 | `uncategorised` included the real category Other; the card opened Categories and "Apply Other" excludes entries already in Other | One rule (blank, placeholder/legacy, deleted category); Other kept distinct and reported separately; card opens all-time Transactions filtered to exactly those | AccuracyTest +4, LedgerTest updated | #138 | Released in 2.1.242 (build-242) | Pending |
| D04 | P1 | Transactions / Accuracy | "79 spends with no account or card" vs "Not tagged (7)" | 1000468833 | Two different rules (saved-record match vs empty text) and the card opened only this month | One rule (`Recategorize.untagged`) for both; card opens all-time list with Not tagged selected | AccuracyTest +4 | #138 | Released in 2.1.242 (build-242) | Pending |
| D03 | P2 | Accounts / Accuracy | Last 4 digits demanded for ICICI FASTag and Amazon Pay wallet | 1000468832 | Check applied to every account type | Asked only for bank account types and cards | AccuracyTest +3 | #138 | Released in 2.1.242 (build-242) | Pending |
| D06 | P1 | Trip planner | Delhi → Dubai, 2–8 Feb 2027, 3 travellers opened Google Flights with 1 adult and a 6 Feb return | 1000468835 | Flight query sent only from/to and "2 Feb"; return date and travellers dropped | `AgentLogic.flightQuery` keeps every field with years; summary before and after opening; no silent default of 2 travellers | AgentTest +5 | #137 | Released in 2.1.242 (build-242) | Pending (Google's parsing needs a device check) |
| D05 | P1 | Career / browser | "Search jobs on LinkedIn" showed a blank page | 1000468834 | LinkedIn loaded in SARAH AI's embedded WebView (blocked by LinkedIn), with empty keywords when the profile had no roles | Editable keywords/location; LinkedIn, Naukri, Indeed, Glassdoor, foundit, Google Jobs open in the site's app or the phone's browser | AgentTest +6, emulator check | #137 | Released in 2.1.242 (build-242) | Pending |
| D01 | P2 | Categories | Emoji picker: 46 fixed icons; "Or type any emoji" accepts plain text ("am", "smile") | 1000468830, 1000468831 | Fixed icon list; free-text field without emoji validation | Icon search by word (money/life keywords + chat emoji words); quick picks; full AndroidX library (categories, recents, skin tones); typed/pasted text must be an emoji, saved value is one emoji grapheme; preview + Clear. Category merge (with undo) and reorder added in #147; web parity in #151 and #158 | CategoryEmojiTest 28 | #141 | Released in 2.1.242 (build-242) | Pending |
| D07 | P1 | AI interface | Agents hard to discover; static interface | 1000468834 | Agents spread across App Hub, AI tasks and screens; no single hub | AI tab opens AI home (ask box → chat, quick starts, tasks needing you, recent agents, 12 groups, AI tools); Agent Hub with search, group filter, favourites/recents and honest status (Available/Limited/Planned, planned not openable). Web Assistant page has the same hub. Multimodal landing inputs and the task-state model remain | AgentHubTest 211, web agent-hub.mjs 7, 3 emulator checks (214/0) | #142 | Released in 2.1.244 (build-244) | Pending |
| CI-01 | P2 | CI | Firestore rules job fails `npm audit --audit-level=high` on every PR | CI | websocket-driver 0.8.2 via firebase → faye-websocket (GHSA-mxfr-rg9v-vp3c, GHSA-pgmr-8h6h-x8vv) | Override to patched 0.8.3; gate unchanged | rules job green on #139 | #139 | Verified (merged 97c6f15) | n/a |
| NAV-05 | P3 | Navigation | Transactions and Categories titled "App Hub" | 1000468831, 1000468833 | Routes had no page style, defaulting to App Hub | Money pages map to Money | — | #138 | Released in 2.1.242 (build-242) | Pending |

Earlier fixed and released items are listed in `docs/QA_FINDINGS_2026-12-04.md`.
