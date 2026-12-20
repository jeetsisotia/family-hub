# Android Money scope provenance contract

Date: 20 December 2026  
Base: `codex/369-personal-owner-scope` at `f9e0f1485cb1838364e7a7f9b015cfd0ae4e7d46`  
Finding: `MNY-SCOPE-2` (data integrity / mixed-version reliability, High)  
Target: Money v2.2 closure / Android 2.5.3

## Evidence boundary

This is a source-derived compatibility and implementation contract. It changes no runtime code.
It is not independent approval, a local test, Android compile, rules-emulator result, cloud-emulator
result, signed-upgrade proof, physical-device acceptance or release evidence.

## Confirmed problem

A family expense form can be opened while family A is active. If the account later switches to family B,
a released destination-first client can create `users/{uid}/expenses/{id}` while the live source remains
under `families/A/expenses/{id}`.

The current rules check only the profile's *current* active family. They can therefore inspect B, not the
actual source A. The new Android transaction code usually fails because it looks for the source in the
passed family, but released/mixed-version clients and other adapters do not carry exact source provenance.

The rules cannot query every family in `familyIds`, and they cannot distinguish these two markerless
writes:

1. a genuine new private expense with a random id;
2. a stale family-A→private move reusing an existing id.

Allowing both preserves old-client creation but leaves the duplicate possible. Rejecting all markerless
private creates closes the class but breaks legitimate Build 368 creation. A strict and backward-compatible
one-step rule does not exist with the present schema.

## Client provenance

Every record loaded into Android must carry transient, path-derived metadata:

- `_scopeKind`: `personal` or `family`;
- `_scopeFamilyId`: exact family path for family records, blank for personal;
- `_scopeReadUid`: authenticated uid that read it;
- `_scopeReadRevision`: stable persisted revision or the exact freshness fields used by the current guard.

These keys are set only by the repository from the snapshot path. Forms never manufacture them. They are
added to `SyncMath.META`, stripped by every storage serializer and rejected if supplied by UI/AI/import
payloads.

A save validates the current authenticated account and reads the source from the recorded path. If an
opened family record says A while the profile now says B, abort with “Your family changed. Reopen this
transaction.” Do not silently move or edit A while B is selected, and do not retarget the record to B.

## Stored move contract

New schema records use explicit stored metadata:

- `scopeSchema: 1`;
- `scopeKind: personal|family`;
- `scopeFamilyId`: exact family id or empty for personal;
- `scopeRevision`: monotonic integer;
- `scopeMoveId`: unique operation id for a move;
- `scopeMovedFromKind` and `scopeMovedFromFamilyId` on the destination;
- reciprocal `scopeMovedToKind`, `scopeMovedToFamilyId` and the same `scopeMoveId` on the source tombstone.

A move is one Firestore transaction:

1. read the exact source and destination;
2. compare source path, schema/revision and protected financial/link fields with the form snapshot;
3. require the current account and active family still match the opened source/destination decision;
4. create the destination with revision + 1 and reciprocal move metadata;
5. tombstone the family source, or delete a personal source only when the paired destination is valid;
6. never announce/publish until the transaction commits.

Retry with the same move id and identical pair is a no-op. Same id with different source, destination,
revision or payload is a conflict. A destination never authorizes deletion by itself.

Rules validate the claimed source path from `scopeMovedFromFamilyId`, membership/Finance edit permission,
exact reciprocal metadata, source state after the transaction and protected loan/refund/link invariants.
The claimed family id must be a safe single path segment. Personal ownership remains independent of family
Finance *visibility*; moving a shared record still needs permission to change that family source.

## Legacy records

Schema-0 records remain readable and may be edited in place after the current fresh-state checks.
The first new-client move of a schema-0 record upgrades it to a schema-1 destination and reciprocal
source tombstone in one transaction. The exact source path comes from transient snapshot provenance, not
the current toggle.

Never automatically delete one of two legacy copies. If both personal and any known family contain the
same live id, show a review item with both paths, dates, amounts and links. Financial allocation, refund,
loan and import links must be resolved before a person chooses which copy to retain.

## Required two-phase release

### Phase A — compatibility build

- Android writes schema 1 for new expenses and all moves.
- Existing schema-0 entries remain usable and upgrade lazily.
- A reconciliation scan reads Personal plus every currently known/accessible `familyIds` path, reports
  duplicate ids and never silently merges/deletes.
- Rules require reciprocal provenance for schema-1 moves but temporarily retain markerless legacy creates.
- Essential shared-data adapters must preserve schema fields; optional web feature work stays deferred.
- Run exact-head rules, mixed-version Android, offline/retry, signed upgrade and independent review gates.

This phase improves new-client safety but **does not claim old-client stale-move closure**.

### Phase B — enforcement cutover

Only after a signed Phase-A Android upgrade is published and the mandatory upgrade/compatibility decision
is recorded:

- reject new markerless expense creates and all markerless scope moves;
- allow legacy schema-0 documents only to be read and safely upgraded/edited in place;
- keep a clear update-required error path;
- ensure any still-active essential adapter can write schema 1, or explicitly disable its writes;
- rerun production rules, downgrade/upgrade, offline retry, security, signing and independent exact-head QA.

This is the point at which the old-client stale-move class may be marked closed. Phase A alone cannot close it.

## Acceptance matrix

- family A form → switch to B → save/edit/move;
- personal form → switch active family twice → move;
- same family move in both directions;
- two devices perform the same move, opposite moves and different edits;
- unknown commit followed by exact retry;
- old client creates, edits and attempts destination-first move during Phase A;
- schema-0 upgrade and schema-1 retry;
- same id in Personal, A and B;
- removed/pending member and Finance view/none/edit roles;
- refund, EMI, loan, excess-credit, imported-renewal and bank-link records;
- source deleted/recreated under the same id;
- account switch with the same uid object replaced and different uid;
- offline queue after family/account change;
- malicious/malformed family id and forged provenance fields;
- reconciliation never auto-deletes and preserves audit/export history.

## Lifecycle

The owner-only availability correction `MNY-SCOPE-1` is separately staged and source-reviewed.
`MNY-SCOPE-2` is **specified only**. It is not developed, tested, integrated, released, physically
accepted or closed. PR #288 must remain held until the accounting corrections are unified, exact-head
independent review passes and the normal signed release gates are complete.
