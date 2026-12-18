# Personal & Family Health Intelligence — consolidated roadmap addendum

Owner-approved 18 Dec 2026 (#172, comment 7831778925). This is **future** scope mapped onto the frozen blueprint: nine version families, 48 milestones, 12 shared engines are unchanged. Nothing here is implemented unless the "Status" column says so; no AI capability is promised before it exists, and no health data leaves the phone for external processing without separate owner approval and a privacy/security review.

## Mapping to existing milestones (no duplicate requirements)
| Capability | Milestone / package | Status (18 Dec 2026) |
|---|---|---|
| Medicine dose schedules, quantities, units, stock, adherence, undo, history | 2.3 / A08 | Partial: engine fixed through Build 358; redesign phases 2–4 implemented in source with unit tests (19 Dec, unreleased); see [ROADMAP_RECONCILIATION_2026-12-19.md](ROADMAP_RECONCILIATION_2026-12-19.md); spec in [MEDICINE_MANAGEMENT_REDESIGN.md](MEDICINE_MANAGEMENT_REDESIGN.md) |
| Vitals history, neutral BMI, workouts and personal records, steps, sleep, hydration, nutrition, period | 2.3 / A08 | Partial/implemented: vitals changes (355), gym records (355), neutral BMI (358); Health Connect audit pending |
| Account-scoped emergency card, contacts, safety data | 2.1 A02 + 2.3 | Fixed in Build 358 (source proof, unit; emulator needs two accounts) |
| Secure digital medical vault, document upload/OCR/extraction with confirmation | 6.1 Secure Digital Vault, 2.7 documents/local OCR | Planned; on-device first |
| Plain-language report explanation, historical comparison | 2.4 Unified AI + 6.1 | Planned; sources and uncertainty shown |
| Medicine identity, side effects, interactions, allergy conflicts, duplicate ingredients | 2.3 + 2.4 | Planned; authoritative sources only, flags for clinician/pharmacist review |
| Investigation and preventive planner (clinician order vs AI suggestion for discussion) | 2.3 + 2.7 reminders | Planned |
| Appointments, follow-ups, discharge instructions, consultation summaries | 2.7 calendar/tasks + 2.3 | Planned |
| Family history, child growth/vaccination, elder care, pregnancy, chronic-condition records | 2.3 + 6.2 Family Intelligence | Planned as optional structured history |
| Medical expenses, insurance, claims, reimbursements | 2.2 Money (claims on reimbursements exist) + 8.1 policies | Partial |
| Proactive reminders, medical timeline, voice logging, natural-language search, selective export | 2.4/2.7/2.8/4.3 | Planned |
| ABHA/ABDM, connected devices | 7.1 Wearables, conditional | Conditional: feasibility, owner authorization, zero cost, privacy review |

## Binding rules
- No diagnosis, no autonomous medication or dose changes, no ordering of tests, no unsafe dietary advice, no assurance that a combination is safe. Urgent-care escalation uses verified guidance. Informational output cites its source, date and uncertainty and says when clinician review is needed.
- Recorded measurements are distinguished from estimates; clinician instructions from AI suggestions; user-confirmed from extracted fields.
- Explicit confirmation before any extracted data becomes a medical record, reminder or investigation plan.
- Zero additional cost; Android-first with Web-compatible contracts; signing, rules, retention and release gates unchanged.

## Sequence
1. Correctness and privacy closure (account isolation done in 358; medicine correctness; engines audit; Health Connect audit).
2. Medicine redesign phases 1–5.
3. Structured records and vault.
4. Document and medicine intelligence.
5. Investigation/follow-up and contextual education.
6. Family and cross-module features, premium experiences, conditional integrations.

## Independent QA scope (Claude Code)
Document/OCR ambiguity, member identity, structured extraction and confirmation, medicine arithmetic and historical integrity, units and comparisons, hallucination and unsafe-output handling, offline, retries and stale actions, account/family isolation, consent and revocation, export authorization, migration/backup/restore, no external health-data egress, accessibility, Android/Web parity. Evidence levels (source, unit, CI, emulator, device) are never merged.
