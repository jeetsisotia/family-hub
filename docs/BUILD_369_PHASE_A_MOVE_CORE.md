# Build 369 — Phase A first-move core checkpoint

**HOLD. Isolated implementation ingredient; never deploy these rules independently.**
Base: d832b767309fb719ca7ecd62c8daf56173f31a6d (ordinary expense lifecycle + UI privacy correction).
Contract: docs/ANDROID_MONEY_SCOPE_PROVENANCE.md, reviewed specification at
4855e99b9689685654c4d9faecc8b1b8a3d62f5e. Claim #118 7909740478.

## Narrow transition and ownership

The new first-move rule and pure client plan cover only a live, never-moved,
unconnected ordinary expense or income. Source/destination paths are exact,
same document ID and opposite personal/current-family scope. An unchanged business
payload is required; no simultaneous editing. Unknown/nested business fields,
linked instruments, proof-photo references and foreign/unbound member attribution
are held. Existing own-UID attribution may be preserved unchanged (the default
Android form sets the actor UID/name); name-only attribution is not accepted. The
existing non-authoritative business familyId is only preserved if blank/null
or exactly the verified selected family; it never determines a path. Actual
forms that include held attribution or attachments remain ineligible. Source
becomes a tombstone; destination
is live; a fresh private event is required in the same atomic operation. None of these
three writes authorizes itself on its own. No event overwrite or hard purge.
The lineage owner is the signed-in UID and must be an active Family Owner/Admin
with Finance Edit. A schema-1 source retains its lineage and personal UID; a schema-0
source receives fresh lineage with event beforeRevision null, afterRevision 0.
An existing destination, even a tombstone, cannot be reused by a first move.

The pure Java planner is not a Firestore write adapter. A repository transaction
must derive immutable paths from authenticated opened provenance, compare a fresh
typed snapshot fingerprint, persist the account-bound encrypted pending operation
before the transaction, resolve a single server timestamp on all three records,
and compare the authoritative pair and event before clearing the pending entry.
Firestore rules cannot recompute the canonical SHA-256 identity; client code must
not trust caller-supplied operation IDs. Real rules-emulator type equality, expression evaluation and access
limits and Android transaction semantics remain mandatory validation gates.

## Remaining work and nonclaims

- Wire the planner to actual Android repository transactions, durable encrypted
  journal, server-timestamp resolution, exact fresh post-commit verification,
  and account/family-switch/unknown-commit UI. Do not use queued raw writes.
- Implement and verify reciprocal reverse moves and edit/lifecycle of a moved
  live record, while protecting the paired tombstone and prior immutable event.
  The first-move-only intermediate state intentionally cannot ship.
- Reconcile accessible duplicates without automatically deleting either copy.
  Existing markerless cross-family ambiguity remains through Phase A; Phase B
  requires separate compatibility/update decision after a verified publication.
- Remaining specialized writers, connected/linked records, Money item lifecycle,
  legacy orphaned/inbound dependencies not verifiable from the source allowlist,
  family item read privacy oracle, other client/backup paths and mixed-version
  reader/writer compatibility remain unclosed.
- Mandatory integrated Kotlin/Android, Firestore emulator, existing web/security/
  zero-cost checks, independent exact-head QA, signed upgrade and publication
  gates remain. No candidate PR CI, main merge, release, or production changes.

## Local evidence

- Pure JVM regression run: 52 identity, 77 journal, 97 snapshot and 237
  move-plan checks (463 total), source/target Java 17 via JDK 21 compiler API.
  Author negative control bypassed digest equality in a temporary copy;
  the new typed destination mismatch assertion failed as expected.
- Existing web finance/loan regression suites: 62 passed.
- Nine new production-rules fixture test blocks (33 total in the Phase-A fixture);
  both rule fixture scripts passed Node syntax only. Rule delimiter balance
  checked by implementer; no actual rule compilation/execution. Static access
  estimate: event validation <=10 reads, source and destination <=2 each;
  actual emulator/document access/1,000-expression budget must be proven.
- CI unit workflow now includes all four mandatory pure JVM suites. Workflow
  YAML parsed. No exact-head hosted workflow, Android compile, emulator, device,
  signed-upgrade, deployment or publication. This is not a release candidate.
