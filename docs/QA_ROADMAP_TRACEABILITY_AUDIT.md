# QA-owned requirement traceability review: all 48 roadmap milestones (v2.1 to v10.3)

Source: `docs/SARAH_AI_VERSION_ROADMAP.md` (scope rows) and #172. Author: independent QA, 19 Dec. **Evidence level: SPECIFICATION TEXT ONLY.** v2.1-2.3 have actual source and test evidence in other QA documents; v2.4-v10.3 are FUTURE planned scope and nothing here labels them a current product defect.

## How to read the matrix
For every milestone and cross-cutting concern the matrix says only whether the milestone's own scope text mentions the concern (`S` = mentioned in the scope text, `.` = not mentioned). `.` means **absent from the specification**, not absent from the product, and `S` means **named**, not designed, implemented or tested. It is a keyword screen over the roadmap text: it can miss a concern expressed in other words and can credit a passing mention. Each `.` for a milestone where the concern plainly applies is a specification gap to resolve in that milestone's acceptance criteria, listed in the next section.

| ID | Milestone | Dep | Phase | C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C9 | C10 | C11 | C12 | C13 | C14 | C15 | gaps |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2.1 | Engineering, Stability & Foundation | Current active work | CURRENT (audited with source) | S | S | S | S | S | S | . | . | S | . | S | . | S | S | . | 5 |
| 2.2 | Money Intelligence | 2.1 | CURRENT (audited with source) | . | . | S | . | S | . | . | . | S | . | . | S | S | . | . | 10 |
| 2.3 | Health Intelligence | 2.1 | CURRENT (audited with source) | S | S | S | S | S | . | . | . | S | S | S | . | S | . | . | 6 |
| 2.4 | Unified SARAH AI | 2.1; domain contracts | NEXT/ACTIVE planning | S | . | . | S | . | S | S | . | S | . | S | . | . | . | S | 8 |
| 2.5 | Premium UI/UX & Live Island | 2.1 primitives; apply progressively during 2.2–2.4 | NEXT/ACTIVE planning | S | S | . | . | . | . | S | . | . | S | . | . | S | . | . | 10 |
| 2.6 | Family & Communication | 2.1, 2.5 shared design | NEXT/ACTIVE planning | S | S | S | S | . | . | . | S | S | S | S | . | S | . | . | 6 |
| 2.7 | Digital Life & Productivity | 2.1–2.6 shared contracts | NEXT/ACTIVE planning | . | . | . | S | S | . | . | S | . | . | . | . | . | . | S | 11 |
| 2.8 | Smart Tools & Automation | 2.1–2.7 | NEXT/ACTIVE planning | S | S | . | . | . | S | . | S | S | S | S | . | S | . | S | 6 |
| 2.9 | Android Final Acceptance | All applicable 2.x | NEXT/ACTIVE planning | . | . | . | . | S | . | . | S | . | S | . | . | . | S | . | 11 |
| 3.0 | Web Foundation | 2.9 owner approval | FUTURE | . | S | . | . | . | . | . | . | . | . | . | S | S | S | . | 11 |
| 3.1 | Complete Feature Parity | 3.0 | FUTURE | . | . | . | . | . | . | . | S | . | S | . | . | . | . | . | 13 |
| 3.2 | Responsive Experience | 3.0 | FUTURE | . | . | . | . | . | . | . | S | . | . | . | S | . | . | . | 13 |
| 3.3 | Cross-Device Experience | 3.0–3.2 | FUTURE | . | S | . | S | . | . | . | . | . | . | . | S | . | . | . | 12 |
| 3.4 | Platform Acceptance | 3.1–3.3 | FUTURE | . | . | . | . | . | S | . | . | . | . | . | S | . | . | . | 13 |
| 4.0 | Intelligence Core | 2.4 | FUTURE | . | . | S | . | . | S | . | . | . | . | . | . | . | . | . | 13 |
| 4.1 | Personal Knowledge | 4.0 | FUTURE | . | S | . | . | . | . | . | . | . | . | . | . | . | . | . | 14 |
| 4.2 | AI Workforce | 4.0 | FUTURE | . | S | . | . | . | . | . | . | . | . | . | . | . | . | . | 14 |
| 4.3 | Proactive Companion | 4.0, 2.8 | FUTURE | . | . | . | . | . | . | . | . | . | . | . | . | . | . | . | 15 |
| 4.4 | Adaptive Automation | 4.0, 2.8 | FUTURE | . | . | . | S | . | S | . | . | . | . | S | . | . | S | . | 11 |
| 4.5 | Private & Predictive AI | 4.0–4.4; feasibility | FUTURE | S | . | . | S | . | . | . | . | . | S | . | . | . | . | . | 12 |
| 5.0 | Workspace Foundation | 2.7, 3.x | FUTURE | . | S | S | . | . | . | . | . | . | . | S | . | . | S | . | 11 |
| 5.1 | Office Suite | 5.0 | FUTURE | . | . | . | . | . | . | . | . | S | . | . | . | . | . | . | 14 |
| 5.2 | Projects & Knowledge | 5.0 | FUTURE | . | S | . | . | . | . | . | . | . | . | . | . | . | . | . | 14 |
| 5.3 | Academy & Studio | 5.0 | FUTURE | . | . | . | . | . | . | . | . | . | . | . | . | . | . | S | 14 |
| 5.4 | Developer Workspace | 5.0 | FUTURE | . | . | . | . | . | S | . | S | . | . | . | . | . | . | . | 13 |
| 5.5 | No-Code Creation | 5.0, 2.8 | FUTURE | . | . | . | . | . | S | . | . | . | . | . | S | S | . | . | 12 |
| 6.0 | Digital Life Foundation | 2.7 | FUTURE | . | . | S | . | . | . | . | . | . | . | . | . | . | . | . | 14 |
| 6.1 | Secure Digital Vault | 6.0, security review | FUTURE | . | . | . | . | S | . | . | S | . | . | . | . | . | . | . | 13 |
| 6.2 | Family Intelligence | 6.0, 2.6 | FUTURE | . | . | . | . | . | . | . | . | . | . | S | . | S | . | . | 13 |
| 6.3 | Personal Digital Twin | 6.0, 4.x | FUTURE | . | . | . | . | S | . | . | . | . | . | . | S | S | . | . | 12 |
| 6.4 | Universal Life Management | 6.0–6.3 | FUTURE | . | S | S | . | . | . | . | . | . | . | . | . | . | . | . | 13 |
| 7.0 | Device Foundation | 2.x; feasibility | FUTURE | S | S | . | . | . | . | . | . | . | . | . | . | . | . | . | 13 |
| 7.1 | Wearable Ecosystem | 7.0 | FUTURE | . | . | . | . | . | . | . | . | . | . | . | . | . | . | . | 15 |
| 7.2 | Home & Vehicle Intelligence | 7.0 | FUTURE | . | . | . | . | . | . | . | . | . | S | . | . | . | . | . | 14 |
| 7.3 | Ambient Experience | 7.0 | FUTURE | . | . | . | . | . | S | S | . | . | . | . | S | S | . | S | 10 |
| 7.4 | Private Device Network | 7.0 | FUTURE | . | . | . | . | . | . | . | . | . | . | . | . | . | . | S | 14 |
| 8.0 | Professional Foundation | 5.x; approved use case | FUTURE | . | S | . | . | . | . | . | . | . | . | . | . | S | . | . | 13 |
| 8.1 | Operations & CRM | 8.0 | FUTURE | . | S | . | . | S | . | . | . | . | . | . | . | . | . | . | 13 |
| 8.2 | Business Management | 8.0 | FUTURE | . | . | . | . | . | . | . | . | . | . | . | . | . | . | . | 15 |
| 8.3 | Business Automation & Compliance | 8.0 | FUTURE | . | . | . | . | . | S | S | . | . | . | . | . | . | . | . | 13 |
| 9.0 | Extension Framework | 2.8, 5.5 | FUTURE | . | S | . | . | . | S | . | . | . | . | . | . | . | S | S | 11 |
| 9.1 | Reusable Libraries | 9.0 | FUTURE | . | . | . | . | . | S | . | . | . | . | . | . | . | . | . | 14 |
| 9.2 | Developer Ecosystem | 9.0 | FUTURE | . | . | . | . | . | S | S | . | . | . | . | . | . | S | . | 12 |
| 9.3 | Private Marketplace | 9.0–9.2 | FUTURE | S | S | . | . | . | . | . | . | . | . | . | . | . | . | . | 13 |
| 10.0 | Unified Operating Layer | Mature applicable prior milestones | FUTURE | . | . | . | . | . | . | . | . | . | . | . | . | . | . | . | 15 |
| 10.1 | AI-Native Experience | 10.0 | FUTURE | . | . | . | . | . | S | . | . | . | . | . | . | . | . | . | 14 |
| 10.2 | Universal Continuity | 10.0 | FUTURE | S | . | . | . | . | . | . | S | . | S | . | . | . | . | . | 12 |
| 10.3 | Adaptive Intelligence | 10.0–10.2 | FUTURE | . | . | . | S | . | S | . | . | . | . | S | . | . | . | . | 12 |

Columns: C1 = Account/device lifecycle; C2 = Permissions/revocation; C3 = Concurrency/duplicates; C4 = Offline/recovery; C5 = Financial/medical integrity; C6 = Web/AI action safety; C7 = Approval/confirmation; C8 = Credentials/private docs; C9 = Export/delete/portability; C10 = Android device/a11y; C11 = Automation failure recovery; C12 = Cross-platform; C13 = Shared-device/org separation; C14 = Upgrade/migration/rollback; C15 = Cost/provider dependency.

## Screen result (specification text only)
Count of the 48 milestones whose scope text names each concern: C1 account/device lifecycle 10, C2 permissions/revocation 17, C3 concurrency/duplicates 8, C4 offline/recovery 9, C5 financial/medical integrity 8, C6 web/AI action safety 15, C7 approval/confirmation 5, C8 credentials/private documents 9, C9 export/deletion/portability 7, C10 Android device/accessibility 9, C11 automation failure recovery 9, C12 cross-platform 8, C13 shared-device/organisation separation 12, C14 upgrade/migration/rollback 7, C15 cost/provider dependency 7.

## Candidate specification gaps (to be confirmed by reading each milestone, not asserted as defects)
1. **Approval / transactional confirmation (C7) is named in only 5 of 48 milestones**, yet web/AI action safety (C6) is named in 15. Any milestone where the assistant acts on money, medicine, documents or websites needs an explicit per-action approval criterion. Recommended acceptance test: for each such milestone, an unapproved action must be impossible, a rejected one must leave no side effect, an approved one must be logged once even after a retry.
2. **Concurrency/duplicates (C3) in 8 of 48.** Android and web already disagree on medicine stock (WEB-1..6), so the same question applies to every milestone that adds a second writer (assistant, automation, second device). Recommended test: duplicate action and concurrent edit on the same record, stale write rejected, no double deduction or double payment.
3. **Export/deletion/portability (C9) in 7 of 48** while credentials/private documents (C8) appear in 9. Recommended test: delete or export of an account removes or includes the vault and document records, and leaves nothing readable.
4. **Upgrade/migration/rollback (C14) in 7 of 48.** Legacy-data defects are already observed in v2.1/2.2 (unit conversion, legacy medicine times, loan prepayment history), so each milestone that changes a record shape needs a migration and rollback test.
5. **Cost/provider dependency (C15) in 7 of 48.** The user constraint of strict zero cost applies to every milestone that adds an external provider; each needs a free-tier limit, a fallback and a stop condition.
6. **Android accessibility/device (C10) in 9 of 48.** The premium redesign makes U-A11Y checks (docs/QA_BUILD367_ACCEPTANCE_SPECS.md) a cross-milestone requirement; physical-device checks remain BLOCKED (no device).
7. **Cross-platform (C12) in 8 of 48.** Full web parity is scheduled for v3.1; until then every record written by Android must be safe when edited by the web page (web compatibility approvals WEB-1/2, WEB-4, WEB-6 only).

## Limits of this review
- Keyword screen, not a reading. A concern expressed in other words is missed, a passing mention is over-credited. Next step is a manual read of each milestone, starting with 2.4 to 2.9 and 3.0 to 3.4 (nearest, with dependencies on current code).
- No claim is made about implementation for v2.4 onward; those are future scope.
- Not yet compared with Primary's `docs/V21_V22_CLOSURE_AUDIT.md` (not on a fetched ref when this was written).
- For v2.1-2.3 the evidence is in `docs/QA_V21_V22_COMPLETENESS_AUDIT.md` and `docs/QA_FINDINGS_REGISTER.md`; this file does not repeat it.

## Rules that every milestone's acceptance should inherit (proposed)
Synthetic data only; separate source / unit / CI / emulator / physical-device evidence; a test that cannot run reports BLOCKED, never PASSED; no acceptance by keyword search, only by real user journeys.

---
# Manual review, pass 1: milestones 2.1 to 3.4 (read by QA on 19 Dec; source and documents only; nothing run on a device)
Reference points: the roadmap rows (`docs/SARAH_AI_VERSION_ROADMAP.md`), Primary's canonical matrix (`docs/REQUIREMENT_CLOSURE_MATRIX.md` on `med-redesign` @ ed6a41d1: 57 rows, 0 accepted or closed) and the source of that head. The matrix adds acceptance detail to the roadmap, it does not restate every clause (2.4 to 3.4 have 15 matrix rows for about 100 roadmap clauses). **A clause with no matrix row is therefore "scope stated, acceptance criteria not written", not "absent".** The check below read each clause against the matrix and the source.

## What is genuinely missing, what is inherited, what is described differently
| Milestone | Finding | Class | Evidence |
|---|---|---|---|
| 2.1 | The roadmap lists "feature flags", "typed events", "application health diagnostics", "shared design primitives" as part of the current milestone. The matrix says feature flags and typed events do not exist (RQ-21-10 "none today", RQ-24-04 "Typed events (none)"). A string-typed `EventBus` exists. **2.1 cannot be accepted, and 2.4 (depends on 2.1) cannot start its action receipts, until these are either built or removed from 2.1's scope.** | scope vs reality | roadmap row 2.1; matrix RQ-21-10, RQ-24-04; `core/platform/EventBus` |
| 2.4 | **Matrix row RQ-24-01 ("In-chat browser with private manual takeover and resumable sessions") is classed `new`, implementation "None", state `planned`. The source already has a browser with private tabs (no history, cache or form data), history, per-site camera/microphone permissions and an in-browser agent panel with Pause, Resume, Stop and "Take over"** (`ui/browser/BrowserScreen.kt` 779 lines, `BrowserAgentPanel.kt` 230 lines). Probably `existing-extended`; the genuinely new part is "resumable across sessions" and "in-chat" (inside the assistant conversation). Misclassification inflates the "new" count and hides what needs acceptance testing now. | matrix inaccuracy | source, matrix RQ-24-01 |
| 2.4 / 2.8 | **Browser appears in both**: 2.4 ("resumable browser agent") and 2.8 ("browser tabs/private/history/bookmarks/downloads/site permissions/media controls"). 2.8 depends on 2.1 to 2.7, so the site-permission and private-session controls that the 2.4 agent needs are scheduled after it. Dependency inversion: either move the browser safety controls into 2.4 or state that 2.4 uses the existing browser as is. | dependency conflict | roadmap rows 2.4, 2.8 |
| 2.4 | Approval-based execution, task-specific permissions and instruction-boundary safety exist as rows RQ-24-03/04/05 (designed or planned). No acceptance criterion says what a **rejected, expired or half-approved** action does. Recommended criteria: rejected leaves no side effect; approval is single-use and bound to the exact action; a price or recipient change after approval needs re-approval; a retry after an uncertain outcome never repeats the action without a fresh check. | missing acceptance criteria | matrix V2.4 |
| 2.4 | Clauses with no matrix row and no acceptance text: free model routing / Model Lab / quotas / second opinions, connected apps, cited research, multilingual, daily suggestions, live voice and task progress. Quotas and free-tier limits interact with the strict zero-cost rule; no row states the stop condition when a free quota is exhausted. | missing acceptance criteria | roadmap 2.4 |
| 2.5 | Roadmap: "**four proposed tabs**". The app **already has four bar tabs** (Home, Explore, SARAH, You) plus six non-bar destinations in `PrimaryTab` (Chat, Browser, Finance, Health, Family, All modules). Matrix RQ-25-01: "five-vs-four evaluation after previews". The words "proposed" and "five-vs-four" do not match the code. Finance and Health are separate destinations as well as being inside Explore: this is the structural source of the duplicate Money navigation (QA_FINANCE_UX_AND_ACCEPTANCE sections A and E). | described differently | `ui/navigation/MainNavHost.kt:28` |
| 2.5 | "all categories, compact Home, Smart Inbox, Quick Add, eight workspaces, contextual modes" have no matrix row; "contextual modes" appears again in 2.8. | missing acceptance criteria; duplicated | roadmap 2.5, 2.8 |
| 2.6 | "**Two real-device call/network acceptance**" and 2.9 "real OnePlus SMS/background/calls/sensors/biometrics/Live Island" need physical devices. In this project all physical-device checks are BLOCKED (cloud-only, no device) and the owner has the only device. The matrix RQ-26-03 says the compatibility matrix "replaces any OnePlus-only assumption", while 2.9 still names OnePlus. | contradiction (2.9 vs RQ-26-03) and an acceptance step that only the owner can execute | roadmap 2.6, 2.9; matrix RQ-26-03 |
| 2.6 | Privacy centre clauses (permissions, biometrics, sessions, exports, deletion, audit, revoke, emergency stop): matrix has RQ-26-01/02/03 only for caregivers, travel and compatibility; **none for export, deletion, revocation or session list**. RQ-21-02 (remote session revocation) is `new`, planned, with no source. Recovery/export/deletion criteria for medical, financial and document records are not written anywhere. | missing acceptance criteria (high importance: privacy, deletion, revocation) | roadmap 2.6; matrix V2.1, V2.6 |
| 2.6 | "disappearing messages", "expiring consented location/journeys", "AI translation/replies/summaries opt-in": each creates a retention rule (when data is deleted). No row defines deletion timing, what a backup or export contains of an expired item, or what the AI provider may see. | missing acceptance criteria | roadmap 2.6 |
| 2.7 | Large scope (calendar to vehicles to career to learning); 4 of 11 clause groups have no matrix row (journal/mood, life timeline, notes/saved articles, learning/flashcards/quizzes/coding/meetings/projects). Most are inherited from existing modules (`Hubs.kt` lists them) and need acceptance evidence, not new code. | inherited, acceptance missing | roadmap 2.7, `Hubs.kt` |
| 2.8 | "one workflow engine, templates, permissions, limits, execution history and shared extension contract" is one clause; the matrix has RQ-26-02 (conflict prevention) only. Failure recovery of an automation (a step fails halfway, device offline, permission revoked mid-run) has no row. | missing acceptance criteria | roadmap 2.8 |
| 2.9 | "Complete applicable Android A-packages, exact candidate tests, route reachability, calculations, privacy, signed upgrade": the evidence kinds are listed, the **pass criteria are not** (for example what share of routes must be reachable, which calculations). QA already has reachability crawl, calculation suites and signed-upgrade checks, so criteria can be written from them. | missing acceptance criteria | roadmap 2.9 |
| 3.0 to 3.4 | Web: "Android only" rule is lifted for WEB-1/2/4/6 by owner decision; matrix V3 has RQ-30-01 (transactional compatibility) and RQ-30-02 (browser session controls, shared-computer privacy) only. Clauses with no row: desktop split-pane chat, tablet/foldable layout, mouse and keyboard, persistent Home/header, opt-in activity sync, mobile Island/desktop panel, explicit clipboard handoff, "native apps only on proven need" (no definition of "proven need"). | missing acceptance criteria | roadmap 3.2 to 3.4 |
| 3.1 | "Accepted Android workflows/editors/charts/AI with documented native-only alternatives": parity target depends on 2.9 acceptance. Until then every Android write must be safe when edited by the web (WEB-2b is the current known break: a short Android take undone on the web shows full stock). | dependency with known defect | QA register WEB-2b |

## Cross-cutting concerns checked in this pass
| Concern | Where it is specified | Verdict |
|---|---|---|
| Approval / transactional confirmation | 2.4 rows RQ-24-03/04/05 | **partial**: concept present, criteria for reject / expire / re-approve missing |
| Concurrency and duplicate prevention | RQ-30-01; finance and medicine engines (QA property tests exist) | **partial**: strong in medicine ledger and loans, absent for chat, documents, automation |
| Privacy, deletion, export, revocation | RQ-21-02, RQ-26-xx | **mostly absent as criteria**; 2.1 lists backup/export/restore/delete as scope, matrix has recovery rows only |
| Migration and rollback | RQ-21-08 (upgrade check, tested) | **present for upgrade**, **absent for rollback** (no downgrade or schema-rollback criterion) |
| Cost / provider dependency | roadmap 2.4 "free model routing"; matrix section "External dependencies, free capabilities" | **present as a list**, no stop-condition when quota ends |
| Device compatibility and accessibility | RQ-25-03/04, RQ-26-03 | **partial**; physical-device evidence is owner-only |
| Recovery and automation failure | RQ-21-01..06 | **present for backup/restore**, **absent for automation and browser-agent failure** |
| Shared-device and organisation separation | RQ-30-02 (shared computer), RQ-26-01 | **partial**: personal vs family exists in code, no criterion for a shared phone with two sign-ins |

## Contradictions and inconsistencies (to resolve in the roadmap or the matrix)
1. 2.9 names OnePlus; RQ-26-03 says it replaces the OnePlus-only assumption.
2. 2.5 says four proposed tabs; the code already has four bar tabs and ten destinations.
3. RQ-24-01 says nothing exists; the source has a browser and an agent panel with take-over.
4. 2.1 includes feature flags and typed events; the matrix says none exist, and 2.4 relies on them.
5. Browser is in 2.4 and in 2.8 with the safety controls scheduled later.
6. The matrix marks FX-3 ("Missing-rupee review clears once the amount is entered", RQ-22-04) as `tested`; QA found that the unit tests inspect the map and the stored document keeps the flag (FX-3b). It should read `developed` until verified on the emulator.
7. RQ-22-01 (loans) and RQ-22-02 (foreign entry) are `tested` at unit level but the matrix itself says the screens are "source only, not compiled here".

## Manual review pass 2 (milestones 4.0 to 10.3)
Method: each roadmap row read against the matrix rows of its family (RQ-40..RQ-100). Source/document review only; nothing executed. "Absent" = no matrix row and no roadmap words; "inherited" = a prior milestone's row covers it; "terminology" = same idea under a different name.

| Milestone | Finding |
|---|---|
| 4.0 to 4.5 | Matrix has 3 rows for 6 milestones. No row for 4.1 (knowledge graph, citations, projects), 4.2 (twelve specialist groups, multimodal), 4.3 (companion, scheduled briefs), 4.5 (on-device models, prediction transparency, AI evaluation). 4.5 names "AI evaluation/acceptance" but no criterion or test corpus exists. "Permission-aware graph" (4.1) = "permission boundaries" in RQ-40-01 (terminology). RQ-40-03 "verified outcomes" is 4.4 content in the roadmap, so the 4.0 row depends on 4.4. |
| 4.1 | "Advanced editable memory" overlaps RQ-40-02 "memory correction" (inherited); deletion and export of memory are absent. A semantic index of family data needs a rule for a member leaving or revoking consent: absent. |
| 4.3 | "Contextual suggestions" and "scheduled briefs" need a notification budget, quiet hours and per-member opt-out: absent. Depends on 2.8, which has only a conflict row. |
| 4.4 | "Safe simulations" and "recovery" have no row; RQ-40-03 covers duplicate prevention only. Rollback of an automation that already acted: absent. |
| 4.5 | On-device models need storage, download-size and battery criteria: absent. Needs feasibility approval (roadmap says so) but the matrix's conditional-feasibility list omits it. |
| 5.0 to 5.5 | RQ-50-01 (fidelity, formulas, large files) and RQ-50-02 (collaboration, versions, approval, recovery, sandbox). No row for 5.2 (meetings, consented transcripts), 5.3 (tutors, exams, media), 5.4 (developer workspace), 5.5 (no-code builders). Transcript consent is in roadmap words but not a criterion (who consents, what is stored, retention). "Verified free image/audio/video" (5.3) has no definition of "verified" or licence evidence. 5.4 "isolated execution", 5.5 "sandbox" and RQ-50-02 "sandboxed execution" state one capability three times with no single owner. |
| 5.1 | Seven formats vs RQ-50-01: only formulas and size named; no per-format fidelity corpus; no hostile-file handling (macros, zip bombs); no storage-cap criterion. |
| 6.0 to 6.4 | RQ-60-01 (trusted contacts, emergency access, revocation) and RQ-60-02 (inheritance, succession, incapacity, simulations). No row for 6.1 vault (encryption, expiry, key recovery), the most security-sensitive milestone, or 6.2 (family tree, elder care). "Prefer reviewed password-manager integration" has no feasibility entry. Vault encryption has an unanswered key-loss versus recovery conflict (RQ-21 covers backups, not vault keys). 6.3 "no impersonation" is untestable as written; "transparent assumptions" needs a test (every output lists assumptions and input records). 6.4 emergency access/legacy duplicate RQ-60-01/02 (terminology). |
| 7.0 to 7.4 | RQ-70-01 (device loss, re-pairing, transfer; depends on RQ-21-02, itself needing feasibility approval) and RQ-70-02 (dedup, battery, stale state, physical-action confirmation). No rows for 7.1 wearables, 7.3 ambient, 7.4 device network. 7.2 opt-in geofences has no location-privacy or retention criterion. Cameras/doorbells: no consent rule for visitors. "Future iOS ActivityKit" contradicts Android-only unless separately approved (roadmap says so; matrix silent). Physical-action confirmation is the only safety criterion for locks, appliances, vehicles; no failure-mode criterion (command sent, device offline). |
| 8.0 to 8.3 | RQ-80-01..03. Matrix puts insurance/customer-service workflows (RQ-80-02) under the foundation row while the roadmap puts them in 8.1; 8.2 (HR, recruitment, invoices, MIS) and 8.3 (SOPs, approvals, audits, risk) are only partly covered by RQ-80-03. Employer authorisation (8.0) is not a testable row. Safe default: no employer or customer data ever enters this app or its test fixtures; legal and company-policy questions are not settled by QA tests and are flagged for the owner. |
| 9.0 to 9.3 | RQ-90-01/02 only. No rows for 9.1 libraries, 9.2 SDK/MCP, 9.3 private marketplace. "Trusted-host MCP with per-call approval" should inherit RQ-24-03/04; it does not say so. "No public marketplace by default" has no test. Signed publishers vs zero cost: signing-key custody is an owner decision not yet listed. |
| 10.0 to 10.3 | RQ-100-01/02 only. No row for 10.0, 10.1, 10.2; 10.3 "monitored improvement" has no metric. "Not a replacement OS" has no check. RQ-100-02 bundles five unrelated criteria (dedup, portability, explainability, provider discontinuation, recovery); one row cannot reach `accepted` without all five, which hides partial progress. |

### Counts from pass 2 (from the rows read, nothing estimated)
- Milestones reviewed: 28 (4.0 to 10.3 as listed in the roadmap). Matrix rows for them: 15 (RQ-40..RQ-100).
- Milestones with no row of their own (covered at most by a family-level row): 4.1 to 4.5, 5.2 to 5.5, 6.1 to 6.4, 7.1 to 7.4, 8.2, 8.3, 9.1 to 9.3, 10.0 to 10.3.
- Expected for far-future work (all 15 rows are `planned` or `designed`), but the matrix header claims to cover every requirement, so either that claim or the row granularity should change.

### Cross-cutting findings for V4 to V10
1. Consent, retention and deletion recur in 4.1, 5.2, 6.1, 7.2, 8.x and are never a row. Recommend one shared "data lifecycle" requirement (consent, retention, export, deletion, revocation) that later milestones inherit.
2. Sandbox/isolation appears in 5.4, 5.5, 9.0 and RQ-50-02 with no single owner; recommend one prerequisite row.
3. Human-in-loop approval is defined only in 2.4. 4.2, 4.4, 7.x physical actions, 8.3 and 9.2 rely on it; each should say it inherits RQ-24-03/04.
4. Zero-cost conflicts to check before design: 4.5 on-device models (download size), 5.3 media generation, 7.4 self-hosted hub (hosting), 9.0 signing (key custody), 10.2 private cloud.
5. Employer data boundary (8.x) needs an owner/legal decision before any build. QA will not use real customer or employer data in any test.
6. No milestone after 2.9 declares which evidence kind (source / unit / CI / emulator / physical device) it needs for acceptance.

None is a Build 367 blocker; these are planning-quality findings for the owner and Primary.

## Next
Compare Primary's 44-group v2.1/v2.2 audit (docs/V21_V22_CLOSURE_AUDIT.md) with both passes; finance and usability audits continue.
