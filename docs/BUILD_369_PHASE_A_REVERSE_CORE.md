# Build 369 — Phase A reciprocal reverse checkpoint

**HOLD: source checkpoint, not a release candidate. Do not enable the public move UI or deploy intermediate rules.**
Base `2ce791eda20dee78af1a57432748911dc5e23a03`, claim #118 comment 7911404442.
Contract `docs/ANDROID_MONEY_SCOPE_PROVENANCE.md` at `4855e99b9689685654c4d9faecc8b1b8a3d62f5e`.
Separate coordinator/client implementer, rules implementer and independent QA reviewer.

## Reverse transition

- Existing internal Android move adapter now chooses first/reverse from the
  exact authoritative source, not a form flag. First move still requires absent
  destination; reverse requires the exact previously paired tombstone and old
  immutable event in the same authorized server transaction. Current account,
  family epoch, membership, owner/admin and Finance Edit requirements remain.
- For this narrow ordinary unlinked expense/income slice, old live and paired
  tombstone must retain the same lineage, personal UID, revision, exact typed
  business payload, reciprocal move ID/paths and timestamp. A changed/edited
  or ordinarily deleted moved-live record is held until its lifecycle is
  implemented. New event is fresh, private, unchanged 14-field shape; both
  documents swap roles at +1 revision and contain only new reciprocal markers.
  Previous events cannot be edited, reused or purged. No partial or unrelated
  destination update, old-client raw restoration, automated replay or deletion.
- Encrypted pending metadata now optionally stores just the previous event ID
  (not a business payload). Canonical operation ID is unchanged; full equality
  includes the prior ID and original source/payload fingerprints. Journals with
  only first moves retain v1 encoding; mixed journals use v2, read both versions,
  and revert to v1 after verified removal of the last reverse. Failed completion
  restores the complete prior v2 journal or blocks access pending durable recovery.
- Exact preflight/re-read before the atomic three-set transaction and a consistent
  post-commit read of both documents, new event and previous event. Reverse proof
  reconstructs original moved-live state and matches its full typed fingerprint;
  the same single-use, current-session journal completion gate is used. No
  changes to Firebase configuration, data, signing, app ID, dependencies or services.
- Production rules bind both old and new reciprocal pairs, new event and before/
  after authority; the source update independently requires the existing prior
  event without exceeding static event-create read limits (10 event, 3 source,
  2 destination; 15 total before caching). Actual emulator rule expression and
  access budgets remain mandatory. The existing user-facing move hold stays.

## Validation evidence

- Local source/target Java 17 compilation via JDK 21 compiler API: 52 identity +
  91 journal + 97 snapshot + 444 move plan = **684 checks passed**; coordinator
  and separate independent QA reran. Includes personal→family→personal and inverse
  round trips, legacy/schema-1, repeated reverse, previous-event path/type/time/
  revision/owner checks, wrong tombstone/lineage/session/typed payload, durable
  mixed journal restart, failed v2 clear/rollback and exact v1 downgrade on success.
  Temporary negative control removing original reverse-source fingerprint check
  failed expected prior-timestamp assertion; actual files unchanged.
- Four Android adapter source-structure checks pass (not runtime tests); 62 web
  finance regression tests pass. Seven new production rules fixture blocks (40
  total in Phase A), both JS fixture syntax checks plus rule delimiter checks pass.
  Independent source reviewer confirmed the bounded slice locally. Actual rules
  compilation/emulator fixtures, Kotlin/Android SDK build, full-checkout source
  scan, network/retry/family-switch behavior, integrated security/zero-cost and
  signed upgrade have **not** been executed for this head. No CI dispatch or release.

## Next release blockers

Extend same-scope moved-live edit/delete/restore (retaining immutable old event and
paired tombstone; validate differing current live vs previous move revision and
intentional edited payload on reverse). Explicit duplicate/orphan/unknown outcome
reconciliation and safe UI; specialized writers, item lifecycle/inbound graph,
family-item privacy and mixed-version compatibility. Review exact final candidate
then run one coordinated mandatory CI batch, signed upgrade and public updater
verification. Phase B old-client markerless stale-family gap remains separately
gated after signed Phase-A release and recorded compatibility decision.
