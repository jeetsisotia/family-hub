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

---

# Reassessment, 24 Dec 2026 10:39 IST — five stages, critical path, incremental releases

Owner direction: physical-device testing is **never** a reason to delay unrelated development, integration or automated verification. The schedule above is superseded where it differs from this section.

## 1. The five stages (exit evidence for each)
| Stage | Meaning | Exit evidence | Needs owner? |
|---|---|---|---|
| S1 Feature implementation | Code written for the milestone scope | merged to its integration branch; source review | no |
| S2 Integration and automated tests | On main, unit + CI compile/tests + emulator shards green | CI green at the exact head | no |
| S3 Independent QA and security | QA review at the exact head, rules/CodeQL/isolation/upgrade checks, no open critical defect | QA approval comment | no |
| S4 Signed APK release readiness | Published signed build, certificate unchanged, upgrade check, gates green | release evidence on #68 | no |
| S5 Physical-device acceptance | Real OnePlus and other phones: SMS, background, calls, sensors, biometrics, Live Island | owner or QA physical evidence | only here, in consolidated sessions |

S1 to S4 run for every increment without waiting for S5. S5 is batched (section 6) and only gates **2.9 final acceptance and the "accepted/closed" state**, not releases.

## 2. Earliest achievable dates per stage
Two scenarios, both with zero added spend. **Baseline** = today's lanes (Primary builds Android, QA reviews and writes engines, Codex on Studio). **Accelerated** = baseline plus an Android implementation lane from Codex after Video Studio ships (disjoint paths: 2.6/2.7 communication and life modules) and QA writing every engine before its screen. The accelerated lane is an owner decision; I do not assume it in the baseline.

| Milestone | S1 baseline | S2 | S3 | S4 baseline | S4 accelerated |
|---|---|---|---|---|---|
| 2.1 closure, 2.2 (370–373) | 12 Jan | 14 Jan | 16 Jan | 19 Jan | 12 Jan |
| 2.3 Health and Medicine (371, 374) | 19 Jan | 21 Jan | 23 Jan | 26 Jan | 19 Jan |
| 2.4 Unified assistant (375–376) | 2 Feb | 4 Feb | 6 Feb | 9 Feb | 2 Feb |
| 2.5 Premium UI/UX and Live Island (377–382) | 28 Mar | 30 Mar | 2 Apr | 6 Apr | 16 Mar |
| 2.6 Family and communication (383–385) | 18 Apr | 20 Apr | 23 Apr | 27 Apr | 6 Apr |
| 2.7 Digital life and productivity (386–388) | 16 May | 18 May | 21 May | 25 May | 27 Apr |
| 2.8 Smart tools and automation (389–391) | 13 Jun | 15 Jun | 18 Jun | 22 Jun | 11 May |
| 2.9 Android final acceptance: automated route/calculation suite, exact-candidate QA, signed candidate | 20 Jun | 22 Jun | 27 Jun | 30 Jun | 22 May |
| 2.9 S5 physical acceptance (consolidated, section 6) | 1–7 Jul | | | | 25–29 May |
| v3 Web 3.0–3.4 | Jul–Aug 2027 | | | Sep 2027 | |
| v4 Intelligence 4.0–4.5 | Sep–Nov 2027 | | | Dec 2027 | |
| v5 Workspace 5.0–5.5 | Nov 2027–Feb 2028 | | | Mar 2028 | |
| v6 Digital life 6.0–6.4 | Jan–Apr 2028 | | | May 2028 | |
| v7 Devices 7.0–7.4 (conditional) | after feasibility | | | not dated | |
| v8 Professional 8.0–8.3 (conditional, employer authorisation) | not dated | | | not dated | |
| v9 Extensions 9.0–9.3 | Apr–Jul 2028 | | | Aug 2028 | |
| v10 Operating layer 10.0–10.3 | Aug–Nov 2028 | | | Dec 2028 | |

v3 to v10 are planning windows, **low confidence**, because each starts only after its prerequisite acceptance and v7/v8 need feasibility and authorisation I cannot judge yet. Android v2 dates are the only ones I will defend; every date moves only with evidence and is restated on each release. The June 2027 figure from the first schedule corresponds to the baseline S4 of 2.9 (30 Jun); the change from the first schedule is that **physical acceptance is separated and no longer part of the date for S1 to S4.**

## 3. What the "14%" means
The 14% is the lifecycle-weighted score of the **57 rows of the closure matrix** (planned 0, designed 10, developed 30, integrated 45, tested 60, released 80, accepted/closed 100). It is a measure of **acceptance requirements**, not of features or lines of code, and it is only as complete as the matrix.

| Question | Count (of 57 rows) | Rows |
|---|---|---|
| Existing working (a base already works; acceptance evidence missing) | 28 | 3 "existing" + 25 "existing-extended" |
| Genuinely new (nothing exists) | 29 | 1 developed, 1 tested, 27 planned |
| Implemented (developed, integrated, tested) | 13 | developed 4, integrated 1, tested 8 |
| Tested (unit/CI evidence only; none on emulator or physical) | 8 | RQ-21 1, RQ-22 4, RQ-23 3 |
| Released in a published APK as accepted | 0 | |
| Formally accepted (owner or physical QA evidence) | **0** | |

Weights: 15 designed ×10 + 4 developed ×30 + 1 integrated ×45 + 8 tested ×60 = 795 of 5,700 = **13.9%**. The headline cannot exceed 80% before the first acceptance, and nothing is claimed physically verified.

Known weaknesses of the number: (a) the matrix is thin outside 2.1 to 2.3 (RQ-26 has 3 rows for milestones 2.6 to 2.9; v7 to v10 have 2 to 3 each), so it **overstates** completeness there; (b) rows are not equal in effort; (c) work released in Builds 367 to 369 that is not in a matrix row (EMI breakdown, FX report, loan accounting engine, medicine ledger) is not counted. Planned fix, owner Primary: expand the matrix to every one of the 48 milestones **before** the next headline percentage, and report the five stage counts (S1 to S5) per milestone instead of a single number.

## 4. Critical path, effort and parallelism
**Measured effort** (git history, since 30 Nov 2026): 371 squash merges to main; +26,371 / −6,740 lines under `app/src/main` (net ≈19.6k, ≈785 per calendar day); 26 merges since 17 Dec; 59 published builds since 1 Dec (before the 18 Dec consolidation policy). These are the only throughput facts I use; I do not convert them into line-count estimates for unwritten scope.

**Critical path:** 2.1/2.2 closure (372–373) → 2.4 assistant contracts (routing, approvals) → 2.5.0 premium design foundations **with owner acceptance of previews** → 2.6 and 2.7 (both depend on 2.4 and the shared UI) → 2.8 (depends on 2.5) → 2.9. Per-increment gates add ~45 min of CI and ~1 working day of QA review.

**Not on the critical path (run in parallel now):** Health 2.3 and Medicine; Money cards, claims and tax UI; labs and expiry engines (QA); notification reliability and compatibility matrix (QA); Settings and Profile regrouping; family data isolation and security work; all QA engines.

**Dependencies that need the owner (short):** acceptance of the 2.5.0 previews (needed before navigation changes; ~1 day of attention); an Android lane decision for the accelerated scenario; physical sessions in section 6 (never blocking).

## 5. Smaller incremental releases
The 18 Dec policy ("one consolidated release per family") is replaced for Android by **weekly verified increments**: a build ships whenever a batch passes S1 to S4, independent of milestone acceptance. Planned increments: 370 (27 Dec), 371 (31 Dec), 372 (5 Jan), 373 (12 Jan), 374 (19 Jan), then roughly weekly. Every increment is a signed in-place upgrade over the previous build, with its own QA approval and release evidence on #68. Intermediate builds are not duplicated CI runs: one dispatch per verified head.

## 6. Consolidated physical test sessions (minimising your time)
Each session is one sitting of 45 to 60 minutes with a checklist generated from the accumulated builds; findings go into the defect tracker and **never pause development**.
| Session | Window | Covers | Checks |
|---|---|---|---|
| D1 | after 372, ~10 Jan | Builds 368–372: Money and loans, FX save and re-open, prepayment dialog with keyboard, medicine take/undo, Health core, labs and expiry, searchable pickers | ~25 |
| D2 | ~15 Feb | 373–376: recovery and backup, report capture, assistant, notification sound on your phone, plus the manufacturer matrix QA prepares as source evidence | ~25 |
| D3 | ~10 Apr | 2.5 premium UI, navigation decision, Live Island | ~30 |
| D4 | ~10 May | 2.6 chat and calls, 2.7 life and documents | ~30 |
| D5 | 1–7 Jul baseline (25–29 May accelerated) | 2.8 and **2.9 final acceptance**: SMS ingestion, background, calls, sensors, biometrics, signed upgrade over the previous build, route reachability | ~40 |
No other session is required for the Android roadmap; if you are unavailable a session slips alone and only the "accepted" state of the affected rows moves.

## 7. Ownership
| Workstream | Owner | Independent QA | Paths |
|---|---|---|---|
| Android money, health, UI/UX, settings, assistant | Primary (Claude) | QA (Claude Code) | `app/src/main/**`, `docs/**` |
| Android engines, compatibility matrix, defect register, safety probes | QA | Primary reviews | `tools/android-qa/`, QA test suites, QA-owned docs, engine branches |
| Video Studio (iPhone Safari web, **not Android**) | Codex | QA + Primary exact-head review | `web/video-*`, `tools/video/`, `tools/web-test/*video*`, `.github/workflows/video-*` |

## 8. Ownership change, 24 Dec 2026 22:22 IST (owner directive; supersedes section 7 and every Codex assignment)
Only Primary Claude and Claude Code (QA) are authorised to continue the project. Codex has no assigned work.
- **Video Studio (iPhone Safari web, not Android): Claude Code owns PR #289** and all its fixes. Primary independently reviews every fix, security check, test result and the release decision. All existing commits are preserved; no history rewrite.
- **Handover control:** the head at handover is recorded on #289. Claude Code is the only writer to the PR branch after it confirms the freeze; Primary does not push to it.
- **Android:** Primary leads; after Video Studio is released, Claude Code becomes the second Android implementation lane on disjoint paths and its own branches.
- Gates, zero spend, privacy and the "no waiver without owner decision" rules are unchanged.

## 9. Current schedule, 25 Dec 2026 (replaces every earlier date)
Source for the feature counts, pace and dates: `docs/FEATURE_AUDIT_2026-12-25.md` on `claude/roadmap-audit-1225`. No feature, engine or milestone has been removed.

**Freeze rule:** a build's scope is fixed when its branch is declared frozen. After that only defect fixes for that scope enter. A slice that is not ready moves to the next build; the date does not move for it. Nothing moved leaves the roadmap.

| Build | Target | Scope | State on 25 Dec, 11:30 IST |
|---|---|---|---|
| 370 | 27 Dec | Category chooser; loan credits | **Released 25 Dec** |
| 371 | 31 Dec | Stale-edit guard; assistant expense receipts; alert sounds; signed-writer check | **Released 25 Dec** |
| 372 | 5 Jan | Backup v4 and atomic restore | **Released 25 Dec** |
| 373 | 8 Jan | One Explore catalogue, redirected hub links | PR #296 at `49c03fa9`; emulator checks and re-review in progress |
| 374 | 12 Jan | Twelve Settings sections; profile and contact saving; App health; **medicine doses kept on a weak signal (high priority, moved forward from 375)** | PR #299 at `f2db5fc3`; first checks running |
| 375 | 19 Jan | Labs, medicine packs, dose history | PR #297; checks running |
| 376 | 26 Jan | Card rewards, claims and tax screens; app-icon shortcuts | engines tested; no screens yet |
| 377 | 2 Feb | Report and prescription capture, each field confirmed | confirmation model only |

**Audit result.** 325 features. v2 for Android has 251: 52% built, 29% built with a dedicated test, 0% accepted on a phone. Measured pace: 2.5 features a day. 115 v2 features remain before final acceptance.

| Target | Best case | Planning date | Confidence |
|---|---|---|---|
| v2 signed final candidate | 1 Feb 2027 | 28 Feb 2027 | Medium-low |
| v3 to v10, without conditional features | April 2027 | mid-May 2027 | Low |
| 19 conditional features | none | none | Each needs a decision, a device or an authorisation |

The planning dates add 30% to v2 for larger remaining items and count each later feature as three v2 features. Both are judgements. Recalculate weekly from real merges.

**Critical path:** action registry, typed events and feature switches (2.1); one assistant with verified actions (2.4); redesign previews accepted by the owner (2.5); family, daily life and tools on top of both (2.6 to 2.8, in parallel); final candidate and acceptance (2.9). Money, Health, recovery, browser tools and widgets are off this path.

**Dependency corrections:** 4.0 needs 2.4, not v3. 6.0 needs 2.7. 5.0 needs 2.7 and v3. 3.0 waits for the owner to accept Android.

**What limits the pace:** independent review, not runners. Nobody approves their own work. The Health and audit lanes may review each other's exact heads and Primary's; Claude Code reviews money, security and release heads.

**Stretch target (owner, 25 Dec):** v10 by 28 February 2027. It is not the planning date: at the measured pace v10 falls between April and mid-May 2027.

**Known defect in released builds (up to 372):** a medicine dose is queued on the phone only when the server reports that it is unavailable. On a stalled connection, closing the app can lose it. Fixed in 374 (#299), not yet released. The fix also covers the app being killed while saving, leaving the screen, and late retries.

**Video Studio** is separate from this roadmap. Live since 25 Dec (`b0dab6a9`, #289). Its redesign plan is on #289.

**Dependency alerts, 25 Dec:** all three are in `firebase/rules-test`, a development tool. No Studio or Android file uses it. `hono` is fixed by #291. Both `minimatch` alerts stay open: forcing the patched version made file matching return nothing, and `firebase-tools` 15.40.0 still contains the old one. Recheck when `firebase-tools` updates.

**Money Phase A:** no merge without architecture review, conflict resolution and full regression. In no date above.
**Historical branches:** all 55 `codex/*` branches stay until integrated or formally dispositioned.
