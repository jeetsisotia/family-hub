# Build 369 — Phase A implementation checkpoint (21 December 2026)

**HOLD — source checkpoint only.** Do not merge into main, publish, sign an APK,
deploy rules, or mark MNY-SCOPE-2 closed using this branch. The owner authorized
inactive claim transfers and release after every gate; no gate is waived.
Base: ac0f6d472d9fa182f13b0fd7c76605407659cdde (journal/codec foundation).
Contract: docs/ANDROID_MONEY_SCOPE_PROVENANCE.md at spec commit
4855e99b9689685654c4d9faecc8b1b8a3d62f5e.

## Work included

- Android opened-record provenance, session/profile selection guards, transactional
  ordinary create/edit and several selected Money mutation pathways.
- Firestore scope schema metadata validation, path binding, revision/lineage
  guards, and no chosen-ID lookup of unreadable family Finance data.
- Conservative holds for incompatible lender credits, narrowly constrained
  legacy reversal repair/restore, and essential web scope guards.
- CI includes JVM identity/journal/snapshot suites and serial emulator fixture
  execution; no CI workflow is disabled.

## Evidence (limited; not exact-head release evidence)

- Local JVM scope tests: 52 identity, 77 journal, 97 snapshot = 226 checks.
  Compiled with source/target Java 17 using local JDK 21 compiler API.
- Local web finance: 62 checks, including 10 loan tests; negative control
  against base code failed two new regressions as intended.
- Independent reviewer ran 121 mocked web security checks on modified web
  code with base dependencies (all passed); four targeted web guard checks
  also passed. JS syntax, YAML and JSON parse checks passed.
- Rules fixture syntax checked; no actual Firestore emulator run, no Kotlin
  or Gradle build, no device, no signed upgrade and no exact-head CI.
- Independent QA requested changes to the combined accounting work. Status
  whitelist, direct restore, creation credit guard and integer zero alignment
  were amended afterward and require independent re-review.

## Release-blocking remainder

- Actual reciprocal expense move/reverse transaction and private event,
  online retry/recovery, secure journal wiring, and duplicate reconciliation
  per contract are not implemented. Current rules/Android hold all schema-1
  moves; old schema-0 markerless ambiguity remains.
- Ordinary schema-1 delete/restore are not yet supported; rule hold is broader
  than move tombstone protection and must not accidentally ship.
- Specialized Android writers still need trusted provenance, online fresh
  validation and revision updates: importExpense, recordAccountAdjustment,
  recordStatementBalance, saveIssuerCardBill, recordSavedCardBillPayment,
  linkRenewal, unlinkImportedRenewal, saveSubscriptionDue, recordSplitPayment,
  correctStatementSettlement, reviewDuplicates, reconcileTransfer, applyRefund,
  approval execution/decision and raw item helpers. Audit UI map copies,
  observePrivate, backup/restore and source/tag/note paths; family/profile
  selection observer timing and process lifecycle require Android verification.
- Existing family-item direct-get missing-ID vs inaccessible Finance-item
  response oracle remains; coordinate typed create-only IDs/direct-read policy.
  Unknown _scope-prefixed keys remain client-rejected rather than universally
  wildcard-rejected by rules.
- Mixed-version existing stored excess/pending reader compatibility must be
  resolved or explicitly held with appropriate UX. Further review of the
  protected-field rules and all affected old and new fixtures is mandatory.
- Complete exact-head Android/Kotlin, Firestore emulator/access limits, web
  regression, security/privacy/zero-cost, signing and signed Build 368 upgrade
  checks, and independent review per AGENTS.md and #118/#172/#68. Only publish
  after all gates pass. Phase B is not authorized by Phase A completion alone.

This branch is not the release candidate. PR #288 remains held.
