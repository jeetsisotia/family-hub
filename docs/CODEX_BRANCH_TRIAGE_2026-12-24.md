# Codex branch triage, 24 Dec 2026 (Primary)

Scope: the 55 `codex/*` branches (52 Android/app, 3 Studio-era + `iphone-video-studio-w1`, which is Claude Code's now). Method, all reproducible: `git rev-list main..tip`, `git merge-tree` against main (`995b0a84`), and replaying each branch's unique commits onto main in a scratch worktree. **No branch has been deleted or modified.** (Creating `archive/*` tags was refused by the repository proxy; the branches themselves are the preservation, and none may be deleted until its disposition below is done.)

## Findings
1. 46 of the 52 Android branches are stacked on one pre-369 base. 12 commits are shared by 30+ branches and are my own EMI-split work, **already in main** (Build 369). Unique Codex commits: **115**, in 20 chains.
2. **Zero Codex branch tips have CI evidence** (no PR, no check-runs). Anything recovered counts as *developed*, not tested, until it passes our gates.
3. Ledger/loan conflicts are confined to a small set of commits that **duplicate or contradict main's Build 369 accounting**: `ef6521c7` (reversal/split-edit checkpoint; duplicates my REV-1/EDIT-1), `0e2cf638` (EDIT-1b duplicate), `5cd1d741`/`a44761f0` (EXCESS-1c detached lender credits; **not** duplicated, a known follow-up), `f9363e8d`, `2af1bc98`, `5161ec2d`. Replaying every chain with those skipped applies the rest cleanly.

## Disposition
| Group (branches) | Content | vs main | Roadmap | Disposition |
|---|---|---|---|---|
| post369-loan-detail-recovery, -lender-credit, -android-fresh-edit, -ai-expense-undo | loan-detail excess/restore history; detached lender credit; stale-write guards; AI expense create/undo receipts | based on main, **merge-tree clean**, 15 to 20 files each | 2.1 closure (EXCESS-1b/1c, race) | **Reuse first.** Review, adopt in 370/371 behind QA. |
| android-backup-integrated (+ -atomic-restore, -integrity-v4) | v4 backup integrity preflight, bounded manifest, atomic restore, DataTools UI, tests (+328 test lines) | merge-tree clean, 9 files, +1.5k | 2.1 recovery / data retention | **Reuse.** Security-sensitive; QA review of restore atomicity. |
| settings-twelve-sections, settings-discovery, settings-label-regression | 12 searchable Settings headings, labels, alerts diagnostics, tests (+598) | unique commits apply once ledger duplicates skipped | Settings restructure (2.1/2.5) | **Reuse** (replaces my planned Settings slice). |
| navigation-first-slice, navigation-entrypoint-audit, -canonical-aliases, -scope-registry, -scope-fix, uiux-navigation-roadmap | canonical Explore, legacy route redirects, scope audit, searchable category | first-slice and entrypoint-audit replay clean (1 and 21 commits) | 2.5 navigation, Money consolidation | **Reuse**, verify against my category chooser (#292) to avoid duplicate. |
| profile-save-feedback, ai-contact-confirmation, profile-card-* | atomic profile/card save, emergency-contact confirmation, inactive-card privacy purge | save/confirm chains clean; privacy chain applies except ledger skips | family isolation / privacy | **Reuse after security review**; contains a reverted "unsafe family leave retry", review the final state only. |
| health-medicine-batches, health-history-course-dates, health-legacy-restore | exact batch/expiry allocation, adherence across course/unit changes, DoseRules/MedicineDoses/MedicineLedger, QA findings register | apply once ledger duplicates skipped | 2.3 Health and Medicine | **Reuse engines**; medicine-safety review by QA (no auto dose changes). Overlaps QA's labs/expiry engine: reconcile, one expiry model. |
| android-channel-defaults | notification audio policy at channel registration | applies clean | 374 notification reliability | **Reuse.** |
| fx-refund-scope | count each posted FX refund once per scope | applies except ledger skips | 2.1 FX | **Reuse after review** (touches Ledger). |
| android-closure-evidence, android-integration-rehearsal, android-storage-health-foundation, account-independent-handover | evidence tags, CI rehearsal, bounded storage diagnostics, handover doc | closure-evidence replays clean; others clean | governance, RQ-21-07 | Reuse docs/diagnostics; rehearsal only if CI still needs it. |
| 369-accounting*, -bank-pair, -emi-pair, -emi-restore, -unresolved-credit, -reversal-edit-staged | reciprocal bank/EMI validation, restore rejects, EXCESS-1c | **conflict with main's Build 369 ledger** | 2.1 loans | **Manual port** of the non-duplicate rules (EXCESS-1c, reciprocal bank match, EMI restore rejection) with my regression suites; drop duplicates. |
| 369-phase-a-*, 369-scope-*, 369-unified-phase-a, 369-review-stack, 369-release-family-reference-guard, 369-personal-owner-scope | "Money scope Phase A": reciprocal first-move, journaled reverse, reconciliation classifier (+8.5k lines, several marked WIP/held) | heavy conflicts; 0/13 applies for reference-guard | personal vs family Money scope (2.1/2.5 isolation) | **Hold, do not merge.** Unreviewed, WIP, large attack surface. Re-scope as a design review with QA before any port. |
| sarah-ai-ci-audit-2026-11-30 | CI audit, 583 commits behind | stale | CI | Outdated; keep, harvest guidance only. |
| studio-w46/w48/w49, iphone-video-studio-w1 | Video Studio (web) | | not Android | Claude Code owns (#289). |

## Revised delivery effect (estimate, moves only with evidence)
Recoverable and likely to pass gates with light rework: backup v4, post369 fixes, Settings 12 sections, navigation chains, channel defaults, profile save/confirm, health engines. That removes most of the **S1 (implementation)** effort for: Settings regroup, canonical navigation, Health 2.3 engines, backup integrity, 2.1 closure follow-ups. It does **not** shorten S2 to S4: each slice still needs CI, QA review and a signed build.

| Build | Previous S4 | Revised S4 (if recovered work passes review) |
|---|---|---|
| 370 Money consolidation (+Settings 12 sections, canonical nav) | 27 Dec | 30 Dec |
| 371 Health 2.3 core with batch/expiry engine + post369 fixes | 31 Dec | 4 Jan |
| 372 cards/rewards/claims/tax UI | 5 Jan | 8 Jan (unchanged scope) |
| 373 2.1/2.2 closure incl. backup v4 | 12 Jan | 12 Jan |
| 2.3 closure | 26 Jan | 19 Jan |
| 2.4 onward | | unchanged until Claude Code is free; 2.5 baseline 6 Apr to about 20 Mar |
| 2.9 signed candidate | 30 Jun (baseline) | about 12 Jun (baseline), 22 May accelerated unchanged |

The Phase A Money-scope work is **not** assumed in any date.

## Correction after code review, 24 Dec 2026 (replaces "likely to pass with light rework" for backup, and the date table above)
`android-backup-integrated` is **not safe to merge as it stands**. It merged without text conflicts, which says nothing about behaviour.
- **BK-1 (critical, confirmed by running its own test):** the strict v4 reader rejects every valid v4 file. `readBase64` consumes the closing quote and the parser then expects it again. No v4 backup could be verified or restored. A one-character fix makes all 43 checks pass; it is on `build372-backup`.
- **BK-2 (critical, confirmed by reading code):** export stops if any phone picture is unreadable. Pictures are stored only on the phone that added them, so one receipt added by another family member would stop this member making any backup. Build 369 saves the backup and reports the count.
- **BK-3 (high):** new caps of 64 MB payload and 128 MB file block larger photo libraries that Build 369 can export.
- **BK-4 (high, needs a rules test):** restoring an "Only me" expense also reads the same id in the family's Finance, which rules deny to a member without Finance access.
- **BK-5 (compatibility):** builds up to 369 cannot open v4 files. They fail closed, but members on older builds need to know.
- **Good and worth keeping:** create-if-absent in one transaction (never overwrites), refusal of another family's file, account checks at the write, exact read-back before any reset, legacy files never authorise a reset.
EXCESS-1b and EXCESS-1c are recovered from `post369-lender-credit` (in Build 370), so `5cd1d741`/`a44761f0` are superseded.
