# SARAH AI defect tracker

Source of truth for defects under the master specification (`docs/SARAH_AI_MASTER_SPECIFICATION.md`, §B and §M.62).
Status values: Not Started, Investigating, In Progress, Implemented, Testing, Verified, Blocked, Released.
"Verified" means automated tests and CI on the exact PR head; physical-device verification is listed separately
and is never claimed without the owner's evidence.

Evidence: owner screenshot 1000468830.jpg and recordings 1000468831–1000468836.mp4 (5 Dec 2026), build 2.1.235.

| ID | Sev | Module | Issue | Evidence | Root cause (confirmed in code) | Fix | Tests | PR | Status | Device check |
|---|---|---|---|---|---|---|---|---|---|---|
| D08 | P1 | Loans & EMIs | KIA Seltos: all 84 EMIs (to Nov 2031) shown Paid, EMIs left 0, principal left ₹0; today's EMI 25/84 shown Paid in the due calendar | 1000468836 | "EMIs already paid before adding here" (`paidInstallments`) is a count; ₹4,95,840 was typed. `Ledger.loanStatus` (Android) and web `loanStatus` added it to the paid count with no cap or due-date check. Display-only: stored loan intact, no record loss. | Declared history covers only EMIs already due; future EMIs paid only by a recorded payment; impossible values not applied and shown for confirmation with a suggested count (24); principal vs scheduled repayments shown apart; clearer labels | LedgerTest +13 (exact loan), finance-tools.mjs D08 | #136 | Testing | Pending |
| D02 | P1 | Categories / Accuracy | "1217 spends without a category" but "Only uncategorised" shows 0 | 1000468831 | `uncategorised` included the real category Other; the card opened Categories and "Apply Other" excludes entries already in Other | One rule (blank, placeholder/legacy, deleted category); Other kept distinct and reported separately; card opens all-time Transactions filtered to exactly those | AccuracyTest +4, LedgerTest updated | #138 | Testing | Pending |
| D04 | P1 | Transactions / Accuracy | "79 spends with no account or card" vs "Not tagged (7)" | 1000468833 | Two different rules (saved-record match vs empty text) and the card opened only this month | One rule (`Recategorize.untagged`) for both; card opens all-time list with Not tagged selected | AccuracyTest +4 | #138 | Testing | Pending |
| D03 | P2 | Accounts / Accuracy | Last 4 digits demanded for ICICI FASTag and Amazon Pay wallet | 1000468832 | Check applied to every account type | Asked only for bank account types and cards | AccuracyTest +3 | #138 | Testing | Pending |
| D06 | P1 | Trip planner | Delhi → Dubai, 2–8 Feb 2027, 3 travellers opened Google Flights with 1 adult and a 6 Feb return | 1000468835 | Flight query sent only from/to and "2 Feb"; return date and travellers dropped | `AgentLogic.flightQuery` keeps every field with years; summary before and after opening; no silent default of 2 travellers | AgentTest +5 | #137 | Testing | Pending (Google's parsing needs a device check) |
| D05 | P1 | Career / browser | "Search jobs on LinkedIn" showed a blank page | 1000468834 | LinkedIn loaded in SARAH AI's embedded WebView (blocked by LinkedIn), with empty keywords when the profile had no roles | Editable keywords/location; LinkedIn, Naukri, Indeed, Glassdoor, foundit, Google Jobs open in the site's app or the phone's browser | AgentTest +6, emulator check | #137 | Testing | Pending |
| D01 | P2 | Categories | Emoji picker: 46 fixed icons; "Or type any emoji" accepts plain text ("am", "smile") | 1000468830, 1000468831 | Fixed icon list; free-text field without emoji validation | Planned: searchable emoji library with categories, recents, skin tones, emoji-only validation; category merge/reorder | — | — | In Progress | — |
| D07 | P1 | AI interface | Agents hard to discover; static interface | 1000468834 | Agents spread across App Hub, AI tasks and screens; no single hub | Planned (spec §D, R2): AI landing + searchable Agent Hub reusing AgentRegistry/Orchestrator/task centre | — | — | Not Started | — |
| CI-01 | P2 | CI | Firestore rules job fails `npm audit --audit-level=high` on every PR | CI | websocket-driver 0.8.2 via firebase → faye-websocket (GHSA-mxfr-rg9v-vp3c, GHSA-pgmr-8h6h-x8vv) | Override to patched 0.8.3; gate unchanged | local audit | #139 | Testing | n/a |
| NAV-05 | P3 | Navigation | Transactions and Categories titled "App Hub" | 1000468831, 1000468833 | Routes had no page style, defaulting to App Hub | Money pages map to Money | — | #138 | Testing | Pending |

Earlier fixed and released items are listed in `docs/QA_FINDINGS_2026-12-04.md`.
