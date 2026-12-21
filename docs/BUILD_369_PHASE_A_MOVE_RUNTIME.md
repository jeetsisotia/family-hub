# Build 369 — Phase A first-move runtime checkpoint

**HOLD — source checkpoint, not a release candidate. Do not activate the move UI or deploy intermediate rules.**

Base `7325402b0c15ba482962a920be71e4d0313e363e` (`codex/369-phase-a-move-core`).
Contract: `docs/ANDROID_MONEY_SCOPE_PROVENANCE.md` at `4855e99b9689685654c4d9faecc8b1b8a3d62f5e`,
and `docs/BUILD_369_PHASE_A_MOVE_CORE.md`. Coordination claim #118 comment 7911117782.
Separate executor and journal implementers; independent reviewer. No production,
Firebase configuration, user data, signing, main branch or public release changes.

## Implemented bounded slice

- `ScopeMoveExecutor.kt` integrates first-move planning with real Android Firestore
  transaction API calls. Exact original opened provenance, actual `FirebaseUser`,
  current profile/family epoch, owner/admin and active Finance Edit are required.
  The first read transaction checks the source, destination, event and authority;
  absent targets must be exact-path, server-fresh and free of pending writes.
  An overlapping local operation blocks any new first move. One generated legacy
  lineage and server timestamp transform are reused. An encrypted, synchronously
  committed journal entry is required before the write transaction, which rereads
  the authority and all documents and compares exact operation and three write maps.
  It makes only three full sets in one transaction (no queued writes).
- The process-wide mutex holds through an already dispatched transaction even
  if the caller cancels. After returning, cancellation/session checks precede
  verification. No automatic replay or optimistic success. A consistent online
  read transaction checks source, destination and the private immutable event;
  only then can the journal complete. Explicit reconciliation uses the same
  read-only transaction, derives the exact currently selected family pair from
  authenticated state, and refuses missing/partial/changed/inaccessible proof.
- `ScopeMovePlan.VerifiedCommit` is an ephemeral private-constructor, single-use
  proof minted by full three-document verification. Completion checks the full
  immutable pending operation, actual auth-user identity and live selection epoch;
  only the verified operation is removed. A false/throwing durable storage commit
  restores the prior full journal; if restoration fails the process-local,
  account-partitioned recovery blocks journal access until durable restoration.
  A genuine verified completion may already be durable if auth or family changes
  during synchronous storage commit; the caller must not report success in that
  case. Process death/storage corruption and app-data loss still require server
  reconciliation; no claim of delivery or deletion based on the local slot alone.
- Repository entrypoints are internal and not called by user-facing flows. Ordinary
  saves still refuse scope moves. No new rule, SDK dependency, backend service,
  periodic reader or paid resource, and no new logging of journal or record data.

## Evidence and limits

- Local Java 17 source/target compilation via JDK 21 compiler API and four JVM
  regression suites: 52 identity + 77 journal + 97 snapshot + 272 move plan =
  **498 passed**. Completion tests include exact full-operation matching,
  single-use proof, other UID/session/family epoch, unrelated entries, storage
  false/throw including failed rollback and later durable restoration. Temporary
  negative control (operation-ID-only matching) failed as expected; no mutant
  persisted. Author/coordinator and independent QA reran these suites.
- Four Python source-structure regression checks passed (ordering, authority,
  atomic write shape, proof/recovery and internal-only hold); mandatory unit
  workflow now invokes these checks. The local call-site scan is a partial
  checkout scan; the full checkout scan must pass in CI. They are not runtime tests.
- Existing web finance/loan suites: 62 passed. Unit workflow YAML parsed and
  existing scope rules fixture passed Node syntax. No rule changes in this slice.
- Android actual Kotlin/SDK build, emulator rules execution, network/transaction
  retry/unknown-commit/cancellation/device behavior, full web/security/strict-cost
  review, exact-candidate CI and signed APK upgrade/release have not been run on
  this checkpoint. Local toolchain lacks Kotlin/Gradle/Android/Firebase emulator.

## Next safe tasks

1. Reciprocal reverse moves using already moved source, paired tombstone and last
   private event; revision and lineage protection; fresh new event; extend the
   journal/proof recovery for reverse rather than reuse first-move proof incorrectly.
2. Same-scope edits and soft delete/restore of moved live records, tombstone and
   event protection; duplicate/orphan/unknown-commit reconciliation and truthful
   UI, without implicit replay, deletion or disclosure across accounts/families.
3. Review all specialized Money writers and inbound dependencies, item lifecycle,
   family-item read privacy, mixed-version Android/legacy/web/backup behavior.
   Phase A retains the documented markerless old-client gap until Phase B's
   separately recorded compatibility decision after signed Phase-A publication.
4. Once integrated and independently reviewed, coordinate one exact-head CI
   batch and complete the required signed upgrade, cost, security and publication
   gates (single SMS APK and updater). Do not deploy this intermediate checkpoint.
