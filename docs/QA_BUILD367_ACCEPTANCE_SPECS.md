# QA acceptance specifications for Build 367 (medicine redesign) and the premium UX redesign

Status: **specification, written before the candidate exists** (QA, 19 Dec). Nothing here has been executed. Evidence labels used throughout: SOURCE (reading code), UNIT (local JVM test), EMULATOR (CI emulator, API 34), DEVICE (physical phone; always BLOCKED until a person runs it). Synthetic data only. A requirement is never weakened to obtain a pass: a test that cannot run reports BLOCKED, a missing behaviour reports FINDING.

## A. Medicine, Android (candidate: Primary's `med-redesign`, to be reviewed at its exact pushed head)
Each row is one independent assertion in `QaMedicineMatrixTest` (or a sibling test) against the NEW pure `MedicineLedger` / `MedicineModel` / schedule paths. Old `DoseRules` assertions that still describe live behaviour are kept; assertions that were findings against the old path are re-pointed, never deleted.

| ID | Requirement | Level | Expected |
|---|---|---|---|
| M-1 | Several doses per day, each with its own quantity, unit and meal instruction (before/with/after food) | UNIT | each dose keeps its own amount; editing one never changes another |
| M-2 | Fractional tablets (0.5, 1.5, 0.25) | UNIT | stock moves by the exact fraction; no float drift after 1,000 take/undo pairs (use exact decimal or paise-like integer) |
| M-3 | mL / L and valid unit conversions (1 L = 1000 mL; tablet to mL is NOT convertible) | UNIT | valid conversion exact; invalid conversion refused with a message, never guessed |
| M-4 | Insufficient stock | UNIT | the dose is recorded, stock stays >= 0, a short flag is kept per dose, undo restores nothing extra |
| M-5 | Unknown vs zero inventory | UNIT | "no count" (null) never blocks, never deducts, never shows "0 left"; zero blocks deduction and shows "none left" |
| M-6 | Offline duplicate takes (same dose id from two taps / two replays) | UNIT | exactly one event counts; idempotent by stable event id |
| M-7 | Concurrent devices (two phones take the same dose, or take and undo) | UNIT | deterministic merge; stock equals start minus doses actually taken; documented tie-break; never negative |
| M-8 | Undo before take / after take / twice | UNIT | undo before take is a no-op; undo after take restores exactly what that dose deducted; second undo is a no-op |
| M-9 | Clock skew (device clock hours or days off) and event replay | UNIT | dose identity is the scheduled slot, not the tap time; replaying the whole event log gives the same state |
| M-10 | Skip, refill, manual adjustment, stock reconciliation | UNIT | skip is not taken and deducts nothing; refill adds; adjustment records a reason; reconciliation shows expected vs counted and never silently rewrites history |
| M-11 | Schedule edits preserve historical adherence | UNIT | past days keep the schedule that applied then; adherence % for a past week is unchanged after an edit |
| M-12 | Paused, discontinued, archived, as-needed | UNIT | no reminders and no missed-dose alerts for paused/discontinued/archived; as-needed never produces "missed"; history stays readable |
| M-13 | Legacy migration | UNIT | every legacy field (title, times text, taken map, stock, stockUsed) maps without loss; unreadable legacy times keep a "needs review" marker; migration is idempotent |
| M-14 | Reminder rescheduling | UNIT + SOURCE | edit/pause/delete cancels the old alarms and schedules the new set; `TimeText.activeTimes` rule for unreviewed legacy text still holds |
| M-15 | Invalid historical records (negative stock, NaN, bad slot ids, future takes, duplicate ids) | UNIT | never crash, never negative stock, flagged in diagnostics |
| M-16 | Account isolation and private medicine visibility | UNIT + EMULATOR | a private medicine is never listed, counted, alerted or reminded for another member; two-account fixture extended with one private medicine per account (EMULATOR, to be requested, not dispatched without approval) |
| H14 / H15 | Web v3.1 items | tracked separately | stay DEFERRED (Android-only rule); web compatibility is audited in section B |

## B. Web compatibility with new Android records (audit, no edits to Primary-owned files)
Questions to answer from source: (1) does `web/` read medicine `times`, `taken`, `stock`, `stockUsed` and would it mis-read the new ledger/event fields or canonical "HH:mm, HH:mm"; (2) does a web save overwrite Android-only fields (whole-document set vs merge update); (3) do web writes recreate `taken.<slot>` without the event ledger (silently diverging stock); (4) unit/quantity fields shown as numbers without units. Each answer is a data-integrity risk with severity, reported on #118.

## C. Premium UX redesign: regression and acceptance specification (source-level starting points)
Observed structure (SOURCE, today): bottom bar = Home, Explore, SARAH, You (4 tabs); Chat, Browser, Finance, Health are tabs outside the bar; the More/Explore list has about 9 hand-listed rows plus every module not hidden or grouped (84 `ContentDescription`/semantics references and 25 `clickable` sites in `ui/`; 38 `ModuleDef`s).
Acceptance rules for every redesigned screen (each becomes a check):
- **U-NAV-1** every feature has exactly one home; no feature appears in two unrelated places (list the duplicates found, e.g. Reminders vs Calendar events vs Weekly brief).
- **U-NAV-2** any screen is reachable in at most 3 taps from Home; the back button always returns to the previous screen, never exits the app from a deep screen.
- **U-SET-1** Settings is grouped (Appearance, Accessibility, Privacy and safety, Data and backup, Account, About); no setting lives in two groups; destructive actions are last and confirmed.
- **U-A11Y-1** every tappable element has a non-empty accessible name and a touch target of at least 48 dp; no information by colour alone; text scales to 200% without clipped or overlapping content; Reduce transparency stays honoured.
- **U-FORM-1** forms: label always visible, units shown beside numbers, one error message per field in plain words, no more than about 7 fields before a section break, Save disabled with a reason shown when invalid.
- **U-SCROLL-1** the primary action of a screen is reachable without scrolling on a 360x640 dp screen; long lists use sections, not one endless column.
- **U-DATA-1** a redesign never changes saved data shape; all stored fields round-trip unchanged (checked by the existing round-trip/crawl tests).
Evidence: SOURCE audit and UNIT checks now; EMULATOR crawl (existing shards) for crashes and touch-target/label scans; DEVICE (TalkBack, real font scale) stays BLOCKED until a person runs it.
