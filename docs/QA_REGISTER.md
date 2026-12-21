# QA handover index

Canonical defect evidence stays in [QA_FINDINGS_REGISTER.md](QA_FINDINGS_REGISTER.md), [DEFECT_TRACKER.md](DEFECT_TRACKER.md), [REQUIREMENT_CLOSURE_MATRIX.md](REQUIREMENT_CLOSURE_MATRIX.md), #118 and #172. This file is a compact 21 Dec checkpoint; reconcile new findings to existing IDs before coding.

| Risk / requirement | Latest evidence and acceptance needed |
|---|---|
| EXCESS-1 / EDIT-1 / RQ-22-01 | Refund excess-first compatibility is not full lender-specific allocation/principal correction. Verify fresh persisted state for mutation/link/reverse/delete, reciprocal records, retry/atomicity and mixed-version correctness; regress old reader/writer paths, scope and pending credits. #288 remains held despite CI. |
| MNY-SCOPE-2 | Spec-only approved exact 4855e99b9689685654c4d9faecc8b1b8a3d62f5e; runtime rules/client/compatibility must implement provenance safely. Rule guard exact 7fe0650365d99a65c9b292ff04faded0d0e0bc8b leaks existence/deleted status through allow/deny for Finance=None; no bypass or weakened collision guard. [Review](https://github.com/jeetsisotia/family-hub/issues/118#issuecomment-7901726538). |
| Backup RQ-21-03/05 | Exact integrated 28905710d953e08f8daa1c89c74e6a4c1e95b3b5 rejected: bijective tagged numeric/map codec, strict v4/unknown schema, fresh admin/account/family checks at reset/media boundaries, partial reset reconciliation, wire atomic source guard. [Review](https://github.com/jeetsisotia/family-hub/issues/118#issuecomment-7901760349). Isolated foundations approved only for staging. Python source guard author-run; no integrated Kotlin/Android compile/emulator/device CI. |
| Navigation RQ-25-01 / A05 | Canonical Explore registry source-approved only, delayed/external entrypoints still need central enforcement, route reachability/back/permissions/scope, contextual shortcuts and actual previews. No physical acceptance. [Audit](https://github.com/jeetsisotia/family-hub/issues/118#issuecomment-7890407798). |
| Health / profile privacy | See #118 and assignments; source-approved slices still require integrated regression, permission/old-data tests and runtime/physical evidence. |

Evidence record per requirement: severity/class, milestone/ID, user journey, author/session, exact commit and file or log, observed vs expected, test command & outcome/negative control, independent reviewer and verdict (same head), actual CI job/shard, emulator, physical acceptance and outstanding scope. Different evidence tiers never substitute for one another. An interrupted/unavailable reviewer is not approval. No requirement marked closed on source-only evidence. Verify prior regression list before each release. Owner physical checklist: [OWNER_DEVICE_ACCEPTANCE_CHECKLIST.md](OWNER_DEVICE_ACCEPTANCE_CHECKLIST.md) (update from actual released scope); do not uninstall/clear data.

No QA or runtime tests were executed for this docs-only handover.
