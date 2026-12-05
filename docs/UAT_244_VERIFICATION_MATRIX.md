# UAT 244 verification matrix (5 Dec 2026)

Requirements: `docs/SARAH_AI_UAT_BUILD_244_REQUIREMENTS_2026-12-05.md`. Defects: `docs/DEFECT_TRACKER.md`.
Columns follow §31 of the requirements. "CI" is automated tests and compile on the PR head; "Emulator" is the
Build APK workflow; "Device" is the owner's phone. Nothing is marked passed without its own evidence.

| Screen / feature | Issue | Root cause | Correction | Status | PR | Regression tests | CI | Emulator | Web | Device | Remaining limitations |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Transaction details sheet | Transparent, every category as a chip, Salary for an EMI, Saloon missing | Glass panel colour; hard-coded list | Solid compact sheet (type, status, category, paid from, space, added by); searchable picker by kind | Implemented | #152 | ledger-test, accuracy-test | Green | Pending | n/a | Pending | — |
| Category picker (bulk, imports, budgets, AI) | Custom categories absent | Hard-coded list | `categoriesFor` everywhere | Implemented | #152 | ledger-test | Green | Pending | Form + bulk | Pending | Web has no searchable picker yet (select list) |
| Accuracy → needs a category | 1,191 in Other not offered; breakdown mismatched | Import Other treated as chosen; breakdown from unfiltered list | `autoOther` rule, `categoryConfirmed`, one filtered set | Implemented | #152 | accuracy-test UAT244 (ids) | Green | Pending | Rule n/a on web Accuracy | Pending | Existing imported Other entries need a category once (by design) |
| Accuracy → no account or card | Wallet/FASTag stuck untagged | Method not recognised | Cash/Wallet/FASTag tagged | Implemented | #152 | accuracy-test | Green | Pending | n/a | Pending | — |
| Loan EMI ↔ bank transaction | No link; EMI counted twice | No reconciliation model | `EmiLink` link/unlink both ways, merge, PARTIAL, Accuracy "counted twice" | Implemented | #152 | ledger-test +25, web +1 | Green | Pending | Status/dues only | Pending | Web link UI; outstanding principal treats a part-paid EMI as unpaid |
| Chat attachment menu | Long list, overlapping options, transparent | One action per picker kind | 4×2 icon grid; Camera photo/video; Gallery multi; GIF unified; Contact; Audio; preview with quality and caption | Implemented | #153 | chat-test | Green | Pending | Web menu unchanged | Pending | Web keeps its own menu |
| Sent/received images | Blurred, also full screen | Preview thumbnail from camera; 1280 px cap; viewer by powers of two | Full camera photo; Standard/HD/Original; EXIF; viewer 2560 px | Implemented | #153 | chat-test +8 | Green | Pending | 1920 px | Pending | Android→Web and Web→Android to be checked on device; no swipe between photos yet |
| Bottom tab highlight | You lit on Money/Travel/AI tasks | Tab of origin used | `ActiveTab` | Implemented | #154 | nav-test | Pending | Pending | n/a | Pending | — |
| Header | Duplicate Home and App Hub | Both on every page | App Hub only | Implemented | #154 | emulator check updated | Pending | Pending | Web header unchanged | Pending | — |
| Home SOS | Not above the fold; could be hidden | SOS was a hideable quick action | SOS in the header, both spaces | Implemented | #154 | — | Pending | Pending | Web not changed | Pending | SOS screen itself unchanged (existing safeguards) |
| You | Large Open App Hub button; mixed groups; language toggle | — | Grouped as requested; language selector; Help & About with updates | Implemented | #154 | emulator check updated | Pending | Pending | Not yet | Pending | App Hub ordering/favourites; Help and Legal pages do not exist |
| Settings | Repeated account/family/budget/invite; manual theme | — | Searchable six groups; theme automatic | Implemented | #154 | emulator check updated | Pending | Pending | Not yet | Pending | — |
| Browser | Two rows, Home and App Hub repeated | — | One compact row; extras in menu | Implemented | #154 | — | Pending | Pending | n/a | Pending | — |
| Trip planner | Calendar/budget before booking | Plan order | Booking order, one after-booking step, international suggestion | Implemented | #155 | agent-test +8 | Pending | Pending | Web trip editor unchanged | Pending | Live prices/hotels not retrieved (no free API) |
| Jobs agent | Every site sent outside | D05 fix applied to all sites | Internal browser except LinkedIn; search kept | Implemented | #155 | agent-test | Pending | Pending | n/a | Pending | No job listings retrieved by SARAH AI itself |
| AI page without key | Whole page unusable | Single "connect a key" state | Local capabilities + provider card | Implemented | #155 | — | Pending | Pending | n/a | Pending | — |
| Deployed web (WEB01) | Needs verification | — | Pages deploy checked through the API | Blocked | — | — | — | — | — | — | Signed-in checks of the live site need a browser session |

## Next APK
- Baseline: installed 2.1.244 (build 244); `com.familyhub.app`, same signing identity, higher version code (CI run number).
- Gate: the Build APK workflow on `main` (unit, rules, compile, emulator checks, upgrade over 214 on API 34 and 28) before any release is published. Physical-device upgrade from 244 is the owner's check.
