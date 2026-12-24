# Consolidated schedule, ownership and evidence — 24 Dec 2026

Owner: Primary (Claude), release owner. Execution authority: [#172](https://github.com/jeetsisotia/family-hub/issues/172); coordination [#118](https://github.com/jeetsisotia/family-hub/issues/118); release evidence [#68](https://github.com/jeetsisotia/family-hub/issues/68). Product scope stays in [SARAH_AI_VERSION_ROADMAP.md](SARAH_AI_VERSION_ROADMAP.md) (9 families, 48 milestones, 12 engines). This file adds **dates, owners and evidence-based percentages**; it creates no milestone, family or engine and removes nothing.

## Correction to the 24 Dec 10:30 IST estimate
The first #172/#118 post said "v2 family acceptance earliest mid/late January 2027". **That is withdrawn.** Milestones 2.4 to 2.8 are large (assistant, premium UI with owner-approved previews, family and calls, life, automation) and 2.9 needs physical OnePlus acceptance by the owner. The dates below are the honest planning ones.

## How the percentage is computed (nothing estimated by feel)
Counts come from the 57 rows of [REQUIREMENT_CLOSURE_MATRIX.md](REQUIREMENT_CLOSURE_MATRIX.md). Weights by lifecycle state: planned 0, designed 10, developed 30, integrated 45, tested 60, released 80, accepted 100 (physical or owner), closed 100. A row only reaches **released** when a published build contains it, and **accepted** only with owner or QA physical evidence. **No row is accepted or closed today**, so no family can exceed 80%, and none is claimed physically verified.

| Family | Rows | States | Evidence score |
|---|---|---|---|
| 2.1 Reliability and recovery | 10 | designed 3, planned 4, developed 1, tested 1, integrated 1 | 16% |
| 2.2 Money accuracy | 9 | tested 4, developed 2, planned 1, designed 2 | 36% |
| 2.3 Health | 7 | developed 1, tested 3, planned 2, designed 1 | 31% |
| 2.4 Assistant and browser | 5 | planned 3, designed 2 | 4% |
| 2.5 Premium design | 5 | planned 4, designed 1 | 2% |
| 2.6–2.9 Family, life, automation | 3 | planned 2, designed 1 | 3% |
| 3 Web | 2 | designed 1, planned 1 | 5% |
| 4 Intelligence | 3 | designed 2, planned 1 | 7% |
| 5 Workspace | 2 | designed 1, planned 1 | 5% |
| 6 Digital life | 2 | designed 1, planned 1 | 5% |
| 7 Devices | 2 | planned 2 | 0% |
| 8 Professional | 3 | planned 3 | 0% |
| 9 Extensions | 2 | planned 2 | 0% |
| 10 Operating layer | 2 | planned 2 | 0% |
| **All** | 57 | | **14%** |

The matrix covers acceptance-level requirements, not every feature line; the 48 milestone rows remain the scope. A milestone that is not in the matrix has score 0 until it is audited into it (planned work: "audit each family's remaining requirements into it", owner Primary).

## Android release plan (each build one verified, consolidated candidate)
Dates are earliest realistic and move only with evidence. A build ships only when CI is green at the exact head, independent QA approves that head, no known critical data, security or medicine-safety defect is open, the signing certificate is unchanged and upgrade checks pass.

| Build | Content | Milestone | Dependencies | Earliest date | Lanes |
|---|---|---|---|---|---|
| 369 | EMI breakdown, bank-debit matching, reversal/edit fixes | 2.2 | — | **Released 21 Dec** (not physically verified) | Primary, QA |
| 370 | Money consolidation: searchable category chooser (PR #292), flat categories and subcategories, one Money directory, Settings/Profile regrouping, duplicate navigation removal, **actual screen previews for owner acceptance** | 2.2, 2.5.0 | none | 27 Dec | Primary builds; QA reviews each independently testable slice as it lands |
| 371 | Health v2.3 core: medicine schedule/dose/inventory/meal instructions finish, lab-result tracking and medicine expiry engine (QA branch `claude/health-labs-expiry-engine`, pure Kotlin, unwired), clinician-follow-up suggestions kept apart from orders | 2.3 | QA engine reviewed first | 31 Dec | Primary wires UI; QA owns engine and safety probes |
| 372 | Cards, rewards and reconciliation UI; policy-linked insurance claims; tax records and financial-year export | 2.2 | engines exist on `card-rewards`, `insurance-claims`, `tax-records`; need rebase | 5 Jan | Primary |
| 373 | v2.1/2.2 closure: undo and drafts, typed events, failed-sync dashboard, lost-phone recovery, remote session revocation, backup integrity | 2.1 | 372 | 12 Jan | Primary, QA |
| 374 | Health v2.3 part 2: prescription and report capture with confirm-every-field (on-device OCR first), AI explanations with source/date/uncertainty, notification sound and manufacturer reliability | 2.3, 2.7 | 371; physical-device gaps stay listed | 19 Jan | Primary, QA |
| 375–376 | Unified assistant 2.4: one composer, history/projects, model routing, specialist agents, approvals, embedded browser requirements | 2.4 | 373 | 2 Feb | Primary |
| 377–382 | Premium UI/UX 2.5.0 to 2.5.9: shared design system, five-vs-four navigation decision after previews, 12-section Settings, Home/Smart Inbox/Quick Add, Live Island | 2.5 | owner acceptance of previews (2.5.0 gate) | Feb–Mar 2027 | Primary builds; owner decides previews |
| 383–385 | Family and communication 2.6: roles, chat, calls, media, translation opt-in, encryption review | 2.6 | 2.4 | Mar–Apr 2027 | Primary, QA |
| 386–388 | Digital life and productivity 2.7: calendar, tasks, habits, documents/OCR, inventory, recurrence UI | 2.7 | 2.4, 2.6 | Apr–May 2027 | Primary |
| 389–391 | Smart tools and automation 2.8: widgets, Quick Settings, guided tour, Office export, browser tabs | 2.8 | 2.5 | May–Jun 2027 | Primary |
| 2.9 | Android final acceptance on physical OnePlus and a range of devices, signed upgrade, owner sign-off | 2.9 | all applicable 2.x; **owner device time** | **Jun 2027 earliest** | QA, owner |

## Later families (planning estimates, low confidence; each starts only after its prerequisite)
| Family | Starts after | Planning window | Notes |
|---|---|---|---|
| v3 Web (3.0–3.4) | 2.9 owner approval | Jul–Sep 2027 | Android-only rule applies until then; owner-approved narrow web exceptions only |
| v4 Intelligence (4.0–4.5) | 2.4 | Sep–Dec 2027 | 4.5 on-device models subject to feasibility |
| v5 Workspace (5.0–5.5) | 2.7, 3.x | Q4 2027–Q1 2028 | |
| v6 Digital Life (6.0–6.4) | 2.7 | Q1 2028 | 6.1 Vault needs a security review; medical documents live here |
| v7 Devices (7.0–7.4) | 2.x | Conditional | feasibility, owner authorisation, zero cost |
| v8 Professional (8.0–8.3) | 5.x | Conditional | needs an approved use case and employer authorisation |
| v9 Extensions (9.0–9.3) | 2.8, 5.5 | Q2 2028 | no public marketplace by default |
| v10 Operating layer (10.0–10.3) | mature prior milestones | H2 2028 | not a replacement OS |

## Separate web feature, not part of this roadmap: SARAH AI Video Studio (PR #289)
Owner clarification (24 Dec 10:36 IST): Video Studio is a **separate SARAH AI Web feature optimised for iPhone Safari**. It is not an Android milestone, adds nothing to and removes, defers or changes nothing in the Android roadmap above. It has its own owner (Codex), branch (`codex/iphone-video-studio-w1`), QA and release cycle. Its release is prioritised today, 24 Dec, **subject to its mandatory gates**; no ETA is promised until one exact head has the full browser matrix, `release-gate` and QA approval green, and no gate is weakened. Status is tracked on #289, not in the Android percentages.

## Acceleration without weakening gates
1. **Engine-first QA:** pure-Kotlin engines (labs, expiry, loans, cards, tax) are reviewed and unit-tested by QA before any screen exists (already started on `claude/health-labs-expiry-engine`).
2. **Slice reviews:** QA reviews each independently testable slice at its exact commit; CI is dispatched once per consolidated head, not per slice.
3. **Optimised CI:** docs-only and web-only pushes skip emulator shards; stop `call-android16` hanging for 30 minutes (make it fail fast, then decide whether it becomes a publish dependency); rebalance smoke shards. Any such change goes through QA review, never weakens a check.
4. **Smaller verified releases** only where a defect needs a hotfix; otherwise the consolidated policy stands.
5. **Parallel lanes** with disjoint paths (Primary: `ui/`, `money/`, `health/` screens; QA: its own engines and tests; Codex: Studio only).

## Deferred register (nothing silently removed)
| Item | Status | Owner | Next |
|---|---|---|---|
| Card-rewards, claims, tax UI | In 372 | Primary | rebase branches on main |
| Searchable category selector | In 370 (slice 1 pushed, PR #292) | Primary | CI compile |
| Money Overview/transaction redesign previews | In 370 | Primary | produce previews for owner |
| Health H11–H15, medicine expiry, labs | 371/374 | QA engine, Primary UI | review engine |
| Notification sound and manufacturer reliability | 374; physical evidence needed | Primary, QA | compatibility matrix |
| Shard rebalancing; Android 16 as a publish dependency | CI plan item 3 | QA with Primary | design, then review |
| S4 legacy captures; v2.7 recurrence UI; 3.1 web parity for H14/H15 | Planned in 2.7/3.1 | Primary | none before their milestone |
| PostHog telemetry (#117) | On hold by owner | — | none |
| Search grounding | Off by owner decision | — | none |
| Owner device checks after Builds 368 and 369 | Open | Owner | OWNER_DEVICE_ACCEPTANCE_CHECKLIST.md |
| Web refundable-excess extension of WEB-7 | Released in 369, flagged | Owner/QA | acknowledgement |

## Blockers needing the owner
None for Android development. Needed later: acceptance of the 2.5.0 previews, physical-device sessions for 2.9, any spend, any employer authorisation for v8.
