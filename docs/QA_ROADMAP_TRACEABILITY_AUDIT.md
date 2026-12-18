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
