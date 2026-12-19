# SARAH AI development handover — 19 December 2026

GitHub remains the source of truth. The owner asked ChatGPT/Codex to continue implementation, QA and release coordination in place of Claude. Keep work isolated; preserve earlier QA evidence rather than re-running it without a changed risk. The canonical roadmap remains SARAH_AI_VERSION_ROADMAP.md, ROADMAP_TRACKER.md and REQUIREMENT_CLOSURE_MATRIX.md.

## First candidate: Build 369

Base: PR #287, d05e2a1b. Latest confirmed published build: 368. Claude QA's exact-head review #118 comment 7868901863 recommended holding #287, citing EXCESS-1 and EDIT-1. The code correction branch is separate from Claude's branch. Do not merge the old head or claim acceptance until the corrected exact head has passed all mandatory checks and an independent review.

- EXCESS-1: deterministic compatibility policy for aggregate linked refunds is excess-first. The refund clears the receivable before reducing consumption; account balance uses the actual credit. Non-principal remaining cash is the eligible refund capacity. Both clients must follow the same rule. Late excess refunds are eligible; explicit confirmation warns of the allocation. Principal corrections and alternative allocations (interest-only refund while excess is outstanding, mixed principal corrections) need their own reviewed workflow; do not silently infer these.
- EDIT-1: existing Android save was wired to afterAmountEdit, while generic web edit was not. Rather than silently truncate or rescale lender allocations, restrict ordinary split-payment amount changes on both clients. Correct via reverse/re-record; unlink any refunds before reworking the payment. Preserve existing split and history while editing metadata.
- Evidence: source inspection and local JVM/Node checks; no Android compile, Firestore runtime, physical-device or independent approval from this author. New regression assertions are in the existing mandatory suites.
- Remaining acceptance: real refund and edit UI, bank reconciliation, independent review, all release gates, signing/upgrade and physical-device checklist.

### CI gate audit (19 December)

The apparently green PR #288 head `83824fc6` concealed two failing selection self-tests (run 50506444551, plan job 155841045756) and five failing production-rules tests (job 155841300549, 33/38 passed). The `tee` pipelines did not propagate the failing command's exit code. This is a release hold, not a confirmed production permission breach. The selection reports `FinanceHome.kt` as shared (42 direct users, over the existing 40-file threshold); the old self-test still expected a narrow screen. Retain that conservative widening, and test a dedicated Insights screen separately. All three production-rules suites clear and reseed the same emulator project; run them serially to prevent cross-suite fixture deletion and transaction-lock races. Make the matrix, fixture security, selection, scope and production-rules pipeline failures fail closed with explicit Bash. No authorization assertions or production rules were changed. The revised selection and fixture self-tests pass locally; the serial Firestore suite still needs exact-head CI. Do not merge or publish until the corrected gates actually pass and independent review is recorded.

## Work sequence

1. Resolve the candidate's outstanding accounting and security checks; record exact-head evidence in #118 and #172. Reconcile any Claude branches that advanced concurrently. Release only through the established workflow.
2. Complete v2.1/v2.2 closure matrix: remaining Money requirements, searchable category, Money overview and transaction details; insurance claims, cards/rewards, tax, reporting and reconciliation. Review existing code first to avoid duplicating shipped engines. Keep actual previews and owner acceptance separate from source completion.
3. Health v2.3: medicine schedule/stock and historical adherence acceptance, remaining cross-client gaps and device checks. Prescription/report interpretation, safe health guidance and follow-up test suggestions remain prerequisites-bound roadmap features.
4. Continue the approved v2.4–v10 milestone order; reuse existing browser/agent capabilities, deduplicate navigation and provide an original premium UI with accessibility and coherent settings/notifications. Reconcile every requirement and dependency into the canonical matrix, with no unsupported completion claims.

Guardrails: Android first, narrow web parity only to protect correctness, no new paid dependency, production writes, credentials, signing changes, destructive data migration, or recovery-backup/ edits. No overlapping branches, no weakened mandatory gates, no manual release assets. Distinguish source, unit, CI/emulator, independent QA, physical and owner acceptance. Keep all required tests and coordinate one CI window at a time.
