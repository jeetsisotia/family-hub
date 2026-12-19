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

## Unified correction for re-review

The integration branch combines the staged reversal checkpoint ef6521c with the unresolved credit implementation a44761f and persisted edit checks. This section records author evidence only. Keep the independent request for changes open until the unified head is reviewed.

* **EXCESS-1c**. Unlinking a payment with declared excess puts the entire bank credit into pending allocation. It remains a single bank posting, outside income and standalone spending relief. Financial health and monthly history offset the pending cash until explicit relinking. The payment once again shows the gross amount due from the lender less remaining linked refunds. A mixed credit loses its previous spending relief until allocation is confirmed. Ordinary purchase refunds retain their prior behavior. No inference or migration of unmarked legacy credits. Older clients do not understand the pending offset. Check mixed-version display before release.
* **EDIT-1b**. Android and web compare the opened document with a fresh same-space transaction read. A concurrent link, edit, deletion or reversal stops the stale write. Split payment changes are limited to metadata. Android bank links read both sides before writing, and retries with an existing loan operation ID cannot rewrite a later reversal. Moves use one transaction, preserve IDs and soft-delete the shared source. The synthetic edit fixture now uses Auth emulator and asserts stable ID. New ordinary expenses retain offline creation. Existing edits, moves and recording a loan operation require connectivity for the transaction. Review offline retry usability before acceptance.
* **Regression**. Local synthetic LoanPaymentsTest 116 checks per zone and LedgerTest passed in UTC, Asia/Kolkata and America/New_York. AccuracyTest with financial health passed. Node finance, loan and security suites passed 181/181. Six-flag debug gate and money audit passed. Re-run on the unified SHA in CI.
* **Outstanding**. Exercise cross-device stale edits and bank linking against the emulator. Confirm posted cash, liability, interest, fees, remaining excess, pending credit, net worth and monthly history after partial, full and mixed unlink/relink and reverse/restore. Reject cross-scope and duplicate links. Review metadata permissions and upgrade compatibility. No approval, signed build or physical acceptance is implied.

### Follow-up after 0e2cf638 review

Hold for another independent review. The browser failure occurred before the intended interrupted write. The mock reference lacked an ID. Refund validation now uses snapshot IDs, the fixture supplies real reference IDs and atomic deletes, and the original twelve scenarios include a Personal to Family round trip. No live provider traffic.

* Ordinary Android single-field soft deletes still use the offline queue. The server must check the **current** record on commit. The proposed Firestore rules reject deletion of linked, split or pending entries, including an admin delete and a full-document stale write. They preserve owner-only nested private data. These rules have not been deployed. The client change alone cannot protect queued writes on an older server.
* Generic field changes, bulk category updates, restore, AI undo and purge use current scoped records. Loan and refund entries require their dedicated actions. A reset containing protected history stops before the first collection is purged. Existing reset and migration limitations need review. Do not test deletion or restoration against real data.
* Reversal writes the status VOID understood by 368 and remembers the previous status for restore. No prior reversals are rewritten. Build 368 cannot show an excess receivable or pending offset. Recording new excess is held at the form, repository and proposed rules. The pending-credit implementation is tested in isolation. It is not cleared for mixed-version rollout. No inferred principal correction.
* Local evidence includes 144 loan checks per zone, ledger in three zones, financial health, 182 Node checks and all 12 synthetic Chromium scenarios. Firestore emulator download was denied locally. Require mandatory rules CI, independent review of the rules and rollback/upgrade plan, and authorized rules rollout evidence before relying on the server guard. No production changes.

### Correction after f9363e8 review, staged rules only

* Protected rows permit a metadata allowlist, an unlinked PREPAY/FORECLOSE reversal with the saved status or a reciprocal refund change. Clearing an undo map is never proof. Bank/EMI link and unlink writes are held by these rules until a reciprocal protocol is independently validated. Keep this a release blocker. Do not deploy.
* Each refund changes the purchase total and records the credit ID in the same commit. Both paths check the same scoped IDs, paise delta and net principal boundary. Only detaching an existing linked credit from an existing excess payment may create pending credit. Unsupported new excess and unpaired pending writes remain denied. Multi-credit same-purchase batches, legacy missing allocations and repairs need separate coverage before rollout.
* Same-ID destination creates and restores check the opposite scope after commit. Synthetic 368 destination-first copies are denied for both directions in an active family. The Android QA fixture supplies Alice's active family without removing any assertion. Missing or unreadable active scope blocks private creation. Review multiple-family switches, access-call budgets for imports, private-only users, and read cost before any deployment. These rules cannot establish the originating family of a historical copy from a different active family.
* Legacy reversed without VOID still differs by ₹100 on the reviewers' ₹500 fixture. A ₹100 payment with ₹80 principal and ₹10 excess still reports ₹20 versus ₹10 spending across versions. No existing records were examined or rewritten. Require explicit compatible recovery and independent upgrade evidence.

### Staged bank-pair follow-up to 2af1bc9

Android PREPAY and FORECLOSE matches now store the originating event ID on the debit. Both sides must be posted, same-scope and unlinked. Candidate selection and confirmation exclude bills, prior matches and renewals. A missing original ID on an older link requires review. No automatic repair. Regular instalment matching is a separate transition and remains held.

Proposed rules inspect both documents before and after each transition. The loan parts must agree, the debit must keep its funding account, and both saved undo maps must describe the original values. A one-sided update, wrong ID, altered split or substitute account should fail. The emulator fixtures exercise both spaces, unlink and relink. The Firebase parser only checks syntax locally. Require emulator execution and independent review at the staged revision before integration. No rules deployment.

### Regular instalment restore audit

The former Android undo walked every live row with the same mergedInto ID and set notExpense to false. An incomplete snapshot could silently skip a merged record. Missing undo data invented an ordinary expense. A partial or above-schedule debit also dropped the unallocated part of its breakdown.

The staged Android plan captures merged IDs and original spending exclusions, compares the exact same-space set and loan instalment before undo, and rejects an unexpected undo key. Both removal dialogs stop on an invalid plan. Old links without this evidence remain held. New matches carry all split parts. Check the scenario where ₹250 above schedule stays unallocated, then remove the link and verify each previous field and total. Repeat with a missing member of the pair and a same-ID entry in a different space.

This is client-side preparation. The proposed server policy still denies regular instalment link changes. Do not roll out before reciprocal server validation, emulator, mixed-version, rendered UI and independent checks. Retain the existing production configuration.

### Proposed regular instalment rules, pending emulator validation

The separate server follow-up checks a plain posted expense against an existing same-space loan, instalment number, due key, positive amount, nonnegative parts and exact sum. For a single manual record the rules read the companion before and after commit in both directions. Undo has to restore the excluded-spending flag. A partial payment with no companion can remain completely unallocated.

Hold multiple companions, legacy undo formats, changes between two matches without an intermediate undo, and transactions with existing due fields. Test restore if loan details change or access is revoked. The server bounds the allocation and checks identity. It does not recompute the lender-specific amortisation schedule. Review access counts, loan eligibility, recovery and grant boundaries independently. The additional tests in firebase/rules-test/rules.test.mjs require a fresh mandatory run. No rollout is authorized by source checks.
