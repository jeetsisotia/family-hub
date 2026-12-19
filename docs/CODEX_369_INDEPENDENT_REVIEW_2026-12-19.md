# Build 369 candidate independent review (19 Dec 2026)

PR #288 head `9b0c4e8125136769be4f5450ee4534dc9b1baa72`, base `b4fe2180`. Separate, read-only accounting reviewer and gate reviewer did not author the candidate. Recommendation: **REQUEST CHANGES; do not merge or release**.

## Exact-head evidence
- Six PR workflows green, including separate Firestore rules 148/148. Cloud QA plan, build, prod-rules (actual 38/38 with zero skipped), report and four API34 crawl shards green; E2E in progress at review. The 45-route targeted crawl: 31 PASS, 14 WARNING (small touch targets), zero FAIL/BLOCKED, 155 untested. Not Android 16, dark mode, physical phone or release-inert evidence.
- Gate reviewer found fail-closed shell, mandatory fixture validation, and serial rules tests sound for this head. No assertions removed. Narrow selector's internal error path can still skip listing failure, not exercised on shared=yes; track under F21-10. Strengthen one-rupee-short EMI assertion as reviewer suggests.
- Accounting reviewer confirmed excess-first arithmetic and refund capacity, idempotent linked credits, scope checks and transaction rereads for linking/unlinking. Independently reproduced reversed debit still posted on web (100,000 cash, 10,000 spend) and identified Android equivalent.

## Findings and work
| ID | Priority / roadmap | Evidence | Next acceptance |
|---|---|---|---|
| REV-1 | P0 M22-07c/RQ-22-01 | Reversed payment reopens loan but still debits account/expense; loan detail claims otherwise | Reverse and restore unlinked payment restores every ledger exactly once; linked bank debit or refund must be unlinked first; read current record transactionally; keep reversible history; no fabricated bank credit. Android+web regression and emulator |
| EDIT-1b | P0 RQ-22-01 | Generic Android editor can turn split EMI into another type with same cash, bypass amount-only check; stale local snapshots in ordinary edit/link can overwrite current persisted facts | Typed protected fields/scope, fresh persisted-state validation and narrow metadata updates, stale snapshot tests on both clients; no silent rescale; preserve offline ordinary expense flow |
| EXCESS-1b | P0 RQ-22-01/07 | Detail sums original gross expense and excess despite linked refunds | Partial/full/mixed receipt shows actual net spending and remaining due; keep original parts as historical facts |
| EXCESS-1c | P0 RQ-22-01/07 | Unlink converts credit to generic standalone spend refund while reconstituting excess receivable; combined accounting after unlink not yet reconciled | Explicit unresolved credit treatment and end-to-end cash/spending/receivable/net worth conservation across link/unlink/relink/reversal; do not guess lender allocation or principal corrections |
| UX-369 | P1 RQ-25-03/04 | 14 undersized touch-target warnings in targeted crawl | Carry into premium UX and Money redesign, cover affected routes; no waiver of real-device acceptance |
| F21-10 | P1 CI integrity | Existing narrow scope subprocess-listing failure can be interpreted as skip | Negative-control fixture, fail closed; no reduced coverage |

## Local correction checkpoint
On separate local branch `codex/369-reversal-edit-local`, from local snapshot `ddf21f8` (business files matched exact-head remote blobs). Changes address REV-1 posting and history, transaction-based reversal, exclusion from due materialisation, link candidate protections, EXCESS-1b receipt-adjusted detail totals, and snapshot-local EDIT-1b type/date/account/parts/scope guard. Added Kotlin regression assertions; Kotlin compiler/Android SDK unavailable in this context, so no local Kotlin test or Android compile claim. Node finance/loan suite 61/61; new reversal test fails on exact previous web code. Still **not** a complete fix: persisted-state edit/link race and EXCESS-1c accounting unresolved. Must complete those before pushing a combined correction, ensure workflow files from remote head are preserved, rerun exact-head CI and independent reviewer checks. No push or dispatch in this checkpoint. Searchable category work remains separate `codex/money-selector-next` at `590b2e1`.

Physical testing is separate, non-blocking development/otherwise release-ready builds. No production writes, signing changes or recovery-backup edits.
