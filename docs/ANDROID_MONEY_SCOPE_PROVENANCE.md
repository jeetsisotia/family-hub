# Android Money scope provenance contract

Date: 20 December 2026  
Base: `codex/369-personal-owner-scope` at `f9e0f1485cb1838364e7a7f9b015cfd0ae4e7d46`  
Finding: `MNY-SCOPE-2` (data integrity / mixed-version reliability, High)  
Target: Money v2.2 closure / Android 2.5.3

## Evidence boundary

This is a source-derived compatibility and implementation contract. It changes no runtime code.
It is not independent approval, a local test, Android compile, rules-emulator result, cloud-emulator
result, signed-upgrade proof, physical-device acceptance or release evidence.

Independent review of the first draft at `1a2a21eba589d6f67ba83d24588017965dfe7011`
requested changes. This revision incorporates those findings but requires a fresh review of its own exact
head before implementation.

## Confirmed problem

A family expense form can be opened while family A is active. If the account later switches to family B,
a released destination-first client can create `users/{uid}/expenses/{id}` while the live source remains
under `families/A/expenses/{id}`.

The current rules check only the profile's *current* active family. They can therefore inspect B, not the
actual source A. The new Android transaction code usually fails because it looks for the source in the
passed family, but released/mixed-version clients and other adapters do not carry exact source provenance.

The rules cannot query every family in `familyIds`, and they cannot distinguish these two markerless
writes:

1. a genuine new private record with a random id;
2. a stale family-A→private move reusing an existing id.

Allowing both preserves old-client creation but leaves the duplicate possible. Rejecting all markerless
private creates closes the class but breaks legitimate Build 368 creation. A strict and backward-compatible
one-step rule does not exist with the present schema.

The same class is not limited to expenses. Current non-expense Money `items` can also move
destination-first. Accounts, cards, loans, subscriptions, policies, goals, categories and other item types
must use the same provenance contract or have scope moves disabled until they do.

## Records in scope

The contract covers both:

- `expenses`, including refunds, EMI/loan events, imported renewals, excess credits and bank-linked rows;
- Money `items`, including every account, card, loan, subscription, policy, goal, category and future
  item type that can change Personal/Family scope.

No record type may retain a destination-first scope move. A type that cannot meet this contract must keep
in-place edits only and show a clear “Move not available yet” result. It is a release blocker to imply that
a move succeeded when only one path changed.

## Client provenance

Every Money record loaded into Android carries transient, path-derived metadata:

- `_scopeKind`: `personal` or `family`;
- `_scopeFamilyId`: exact family path for family records, blank for personal;
- `_scopeReadUid`: authenticated uid that read it;
- `_scopeReadRevision`: persisted revision when present;
- `_scopeReadFingerprint`: canonical fingerprint of the freshness/protected fields used by the current
  guard.

These keys are set only by the repository from the snapshot path and authenticated session. Forms never
manufacture them. They are added to `SyncMath.META`, stripped by every storage serializer and rejected if
supplied by UI, AI or import payloads.

A save validates the current authenticated account and reads the source from the recorded path. If an
opened family record says A while the profile now says B, abort with “Your family changed. Reopen this
record.” Do not silently move or edit A while B is selected, and do not retarget the record to B.

## Stored schema-1 fields

New schema records store:

- `scopeSchema: 1`;
- `scopeKind: personal|family`;
- `scopeFamilyId`: exact family id or empty for personal;
- `scopeRevision`: non-negative integer;
- `scopeLineageId`: immutable random UUID created by the trusted repository at schema-1 create/upgrade;
- `scopePersonalUid`: immutable uid that owns the personal side and private move-event namespace;
- `scopeMoveId`: operation id for the most recent move, absent before any move;
- `scopeMovedFromKind` and `scopeMovedFromFamilyId` on the destination;
- reciprocal `scopeMovedToKind`, `scopeMovedToFamilyId` and the same `scopeMoveId` on the source
  tombstone;
- `scopeMovedAt` from the server timestamp on both sides.

The serializer must not accept these fields from an untrusted form/import/AI map. Repository code derives
identity from the actual path and authenticated session and derives transition fields inside the
transaction. On schema-1 create/upgrade, `scopePersonalUid == request.auth.uid`; a personal document path
must always be `users/{scopePersonalUid}/...`. A family document retains that same uid for its entire
lineage.

## Explicit schema-1 state machine

Rules and repository tests implement these transitions and no broad fallback:

### Create

- The document path, `scopeKind` and `scopeFamilyId` agree.
- `scopeSchema == 1` and `scopeRevision == 0`.
- Move/tombstone fields are absent.
- New ids are generated by the trusted repository; a create cannot overwrite a live or tombstoned id.

### Ordinary in-place update

- Path, `scopeSchema`, `scopeLineageId`, `scopePersonalUid`, `scopeKind`, `scopeFamilyId`,
  prior move identity and tombstone status are immutable.
- A schema-aware client changes only allowed business fields and sets
  `scopeRevision == old.scopeRevision + 1`.
- Every schema-aware Money edit is online-confirmed. It executes in a transaction after comparing the exact
  server snapshot fingerprint and protected loan/refund/link fields.
- When offline, Android may retain an account-bound local edit operation and show it as “Waiting to sync”,
  but it must replay it as a fresh transaction after reconnect. It must not issue a raw offline Firestore
  `set`/`update`, show the server record as committed or advance the visible authoritative revision.
- A tombstone cannot be edited through the ordinary update path.
- The rules replace the current broad `safeExpenseUpdate` fallback for schema-1 documents with explicit
  affected-key and value checks.

### Move

- Both exact source and destination are read in one transaction.
- Source path, schema/revision, fingerprint and protected financial/link fields match the opened snapshot.
- Current uid, membership, active family and permission still match the opened decision.
- Destination is a live document with `scopeRevision == source.scopeRevision + 1`, exact business payload
  equality except a documented allowed patch, and reciprocal move metadata.
- Source becomes a tombstone with the same revision, move id, destination and server move timestamp.
- Both personal and family sources are tombstoned; neither is hard-deleted by a move.
- The transaction also creates an immutable private
  `users/{scopePersonalUid}/scopeMoveEvents/{scopeMoveId}` audit event containing the lineage id,
  personal uid, exact paths, before/after revisions, actor uid and server timestamp, but no business
  payload. Rules bind the private path, both documents and event to the same immutable personal uid.
- A destination never authorizes source tombstoning by itself.

### Reverse move

A live record may move back onto its paired tombstone only through a new transaction:

- read the live source, paired destination tombstone and last immutable move event;
- require the same `scopeLineageId`, reciprocal paths and current live revision;
- issue a new canonical move id and immutable move event;
- restore the destination as live at `currentLiveRevision + 1` with the intended business payload;
- turn the current live source into the new reciprocal tombstone at that same revision;
- replace only the current reciprocal fields; immutable move events preserve every earlier leg;
- apply the same authorization, connected-graph and online-confirmation rules as a first move.

Concurrent reverse/forward attempts serialize on the live revision. An exact retry is a no-op; a different
payload or direction conflicts. This transition supports Personal↔Family round trips without reusing a
tombstone as an unrelated new record.

### Tombstone, restore and delete

- A move tombstone is immutable except through the defined reverse-move transaction.
- Reusing a tombstoned id for an unrelated new record is forbidden.
- Phase A rules unconditionally deny permanent purge of move tombstones and move audit events. Purge stays
  disabled until a separately reviewed retention/export implementation proves that required audit history
  survives.
- Permanent purge is never part of edit/move/retry.
- Rules validate source/destination reciprocal equality with `getAfter` and reject unrelated tombstone
  recreation, one-sided transitions and forged family paths.

Rules define exact allowed and affected keys for each transition. Tests prove that provenance, revisions,
move identity and source/destination paths cannot be rewritten through an authorized business-field edit.

## Durable operation identity and retry

A move id must survive process death and an unknown commit. Before the transaction, Android persists a
pending operation containing uid, exact source path, source schema/revision/fingerprint, destination path
and intended payload fingerprint.

The operation id is SHA-256 over domain-separated canonical bytes. Every component is type-tagged and
32-bit length-prefixed; no delimiter concatenation is used:

- fixed ASCII domain `SARAH_SCOPE_MOVE_V1`;
- UTF-8 Firebase uid and exact UTF-8 source/destination document paths;
- tagged `revision` integer or tagged `legacyFingerprint` bytes, never an untagged union;
- canonical payload fingerprint;
- integer schema version and direction.

The payload fingerprint uses one shared test-vectored encoder: maps sorted by UTF-8 key bytes; lists retain
order; null, boolean, signed integer, decimal string, UTF-8 string, timestamp seconds/nanos and bytes have
distinct tags; decimal values use normalized plain notation. Transient `_scope*` fields are excluded.
`Removed`, unresolved server timestamps and platform-specific number objects are forbidden inputs rather
than normalized ambiguously. Android and every essential adapter must pass identical golden vectors.

The pending operation is cleared only after a fresh read proves the reciprocal pair and immutable move
event committed. An exact retry is a no-op. The same id with any different path, revision, fingerprint or
payload is a conflict. If the destination committed but acknowledgement was lost, recovery verifies all
three records rather than creating another destination.

The journal uses Keystore-backed encrypted local storage and contains only uid, paths, revisions and
fingerprints—not record payloads. It is partitioned by Firebase uid. Sign-out/account switch locks but does
not delete unresolved entries; the same uid resumes verification on the next sign-in. A user-requested
discard is permitted only after an online read proves that no partial/committed move needs reconciliation.
App-data loss may erase the local journal, so server reciprocal fields, immutable move events and the
reconciliation scan remain the recovery authority. Journal metadata is excluded from analytics/logs.

## Connected financial graph policy

The first safe implementation applies two conservative rules:

1. **Every Money item scope move is disabled in Phase A.** Current data has no complete, bounded,
   rules-verifiable back-reference index, and Firestore rules cannot query all expenses/items for inbound
   account/card/loan/subscription/policy/category links. A future item-move design requires an atomically
   maintained dependency index, migration and independent rules review.
2. An expense scope move is **rejected** when the record participates in any connected financial graph,
   including:

- refund/original pairs and lender excess credits;
- scheduled EMI, prepayment, reversal and loan-event rows;
- bank-debit links, match/unlink state and account balance events;
- renewal/import source links, claims, allocations and foreign-currency corrections;
- an expense linked to an account/card/loan/item that would be left in another scope;
- an item with any live linked expense or dependent item.

The rejection names the blocking relationship and leaves every document unchanged. Client-only blocking
is insufficient; rules verify the relevant exact paired reads for supported expense relationships. Moving
an item or a whole connected graph is future work and may be enabled only with an atomically maintained
bounded dependency index and one independently reviewed transaction with source/destination equality for
every node. If the graph exceeds Firestore transaction or rules document-access limits, the move remains
unavailable; it is never split into destination-first writes.

## Phase-A Build 368 compatibility

Phase A has two ordinary-update classes:

1. **Schema-aware update:** transactionally advances `scopeRevision` and preserves immutable provenance.
2. **Schema-unaware Build 368 update:** permitted only if the client round-trips every schema/provenance
   field unchanged, stays on the same path, does not move/tombstone/delete, and satisfies the existing
   protected-field checks. Revision may remain unchanged.

Therefore revision is diagnostic and an optimistic concurrency token for schema-aware clients in Phase A,
but it is not the sole freshness authority. Exact server-snapshot fingerprint comparison remains mandatory
for new-client edits and all moves. A Build 368 compatibility fixture must prove whether the released
serializer preserves unknown fields. If it drops or mutates them, editing a schema-1 record must fail with
a clear update-required message; rules must not weaken provenance to make the edit pass.

Build 368 markerless creates and schema-0 in-place edits may remain during Phase A. Old clients may not
perform scope moves on schema-1 records. Explicit mixed-version tests cover old-client create, edit,
delete, link/unlink and attempted moves. Version flags supplied by the client are never trusted.

Authorization is deliberately conservative and rules-enforced in Phase A:

- For **both** Personal→Family and Family→Personal, `request.auth.uid == scopePersonalUid`; that same
  person owns the private source/destination and private move-event namespace.
- The requester must also be the current Family Owner or Admin with Finance Edit permission.
- An owner/admin different from `scopePersonalUid` cannot read/write the private side and cannot reverse
  or complete the move on the lineage owner's behalf.
- Creator uid, ordinary Finance Edit, Finance View/None, pending/removed membership and legacy creator
  metadata never substitute for this intersection.
- Ordinary members may continue permitted same-scope edits, but scope-move controls are disabled with
  “Only a family owner or admin can move their own record between Personal and Family.”
- A later product decision may add a two-party owner-approval flow, but may not let an admin access another
  member's private path. It needs explicit owner approval, audit UX and fresh privacy/security review.

## Legacy records and reconciliation

Schema-0 records remain readable. They may be edited in place after current fresh-state checks. Their first
new-client in-place edit upgrades them to schema 1 when compatibility allows; their first move creates a
schema-1 destination and reciprocal schema-1 source tombstone in one transaction. The exact source path
comes from transient snapshot provenance, not the current toggle.

Never automatically delete one of two legacy copies. A reconciliation scan reads Personal plus every
currently known and accessible family path, and reports equal ids and strong business-key duplicates with
both paths, dates, amounts and links. Financial allocation, refund, loan, import and item dependencies must
be resolved before a person chooses which copy to retain.

A family that is no longer accessible after removal/revocation cannot be scanned by the former member.
That is an explicit residual risk. The owner/admin side receives the duplicate review when access permits;
the removed member cannot delete or move the family record. Revocation, pending-member and rejoin tests
must prove there is no cross-family disclosure.

## Offline behavior

Scope moves are online-confirmed operations. Firestore transaction unavailability shows a recoverable
“Connect to move this record” state. Android never degrades a move into queued raw `set`/`delete`
writes, never updates the UI as committed before a fresh reciprocal read, and never announces/publishes
the move before commit.

Schema-aware ordinary edits use the local pending-edit UX defined above and replay only as an online
transaction. They never use raw Firestore offline writes. Released Build 368 retains its existing
schema-0 offline behavior during Phase A only. An offline family/account change invalidates any pending
edit or opened form on reconnect and requires reopening from the authoritative path.

## Required two-phase release

### Phase A — compatibility build

- Android writes schema 1 for new expenses and Money items.
- Schema-aware same-path edits advance revisions online; proven-safe Build 368 same-path edits may preserve
  them.
- Expense scope moves and reverse moves use exact path provenance, the encrypted pending-operation journal,
  immutable move events and reciprocal transactions.
- Every Money item scope move is disabled; connected expense graphs cannot move.
- Existing schema-0 entries remain usable and upgrade lazily.
- Reconciliation reports accessible duplicates and never silently merges/deletes.
- Rules enforce the schema-1 state machine while temporarily retaining markerless legacy creates and
  compatible schema-0 in-place edits.
- Essential shared-data adapters preserve schema fields; optional web feature work stays deferred.
- Exact-head rules, mixed-version Android, offline/retry, signed upgrade and independent review gates pass.

This phase improves new-client safety but **does not claim old-client stale-move closure**.

### Phase B — enforcement cutover

Only after a signed Phase-A Android upgrade is published and the mandatory upgrade/compatibility decision
is recorded:

- reject new markerless expense/item creates and every markerless scope move;
- reject schema-unaware edits that cannot advance revision;
- allow schema-0 documents only to be read and transactionally upgraded;
- keep a clear update-required path;
- ensure every still-active essential adapter writes schema 1, or explicitly disable its writes;
- rerun production rules, downgrade/upgrade, offline retry, security, signing and independent exact-head QA.

Only Phase B may close the released old-client stale-move class. Phase A alone cannot close it.

## Rules feasibility and emulator gates

Rules-emulator tests cover:

- exact allowed/affected fields for every state transition;
- forged/malformed family path segments and provenance supplied by an untrusted payload;
- profile, membership, permission and active-family changes during a transaction;
- one-sided moves, mismatched reciprocal metadata/payloads, tombstone recreation and id reuse;
- old-client create/edit/delete/link/move behavior in each phase;
- transaction retry, rule caching and simultaneous opposite moves;
- each supported linked-record pattern;
- document-access call counts for profile, member/family, source, destination and every companion.

If a supported transition exceeds Firestore per-operation/per-transaction document-access limits, it is
redesigned or rejected before release. Tests must exercise the real production rules file, not a relaxed
fixture.

## Acceptance matrix

- family A form → switch to B → save/edit/move;
- personal form → switch active family twice → move;
- expense moves and reverse moves in both directions;
- every Money item type proves that Phase-A scope-move UI and repository writes are disabled and unchanged;
- both directions require the same `scopePersonalUid` requester plus Owner/Admin and Finance Edit;
- an ordinary Edit member's Personal→Family attempt is denied without writes; later promotion permits only
  that member's own lineage, demotion disables it again;
- member removal/rejoin preserves private isolation and does not let another admin reverse the lineage;
- an Owner/Admin whose uid differs from `scopePersonalUid` is denied every private-side read/write;
- two devices perform the same move, opposite moves, reverse moves and different edits;
- unknown commit, process death, account switch, sign-out/sign-in, app-data loss reconciliation and exact
  retry;
- canonical operation-id golden vectors across Android and essential adapters, including hostile delimiter,
  number, timestamp, map/list and forbidden-value cases;
- Build 368 create/edit/delete/link/unlink, offline edit and attempted move during Phase A;
- schema-0 upgrade, schema-1 update and retry;
- same id in Personal, A and B;
- removed/pending member, rejoin and Finance view/none/edit roles;
- refund, EMI, loan, excess-credit, imported-renewal, claim, allocation and bank-link records;
- linked item/expense graph below and above transaction/access limits;
- source tombstoned/recreated under the same id;
- account switch with same uid object replaced and different uid;
- offline attempt and reconnect after family/account change;
- malicious family id, forged provenance/revision and unauthorized AI/import fields;
- reconciliation never auto-deletes and preserves audit/export history;
- signed Build 368→Phase A→Phase B upgrade and downgrade/update-required behavior.

## Lifecycle

The owner-only availability correction `MNY-SCOPE-1` is separately staged and source-reviewed.
`MNY-SCOPE-2` remains **specified only**. It is not developed, tested, integrated, released, physically
accepted or closed. The revised exact head requires fresh independent review before implementation.
PR #288 remains held until accounting corrections are unified, exact-head independent review passes and
normal security, signing, upgrade and release gates are complete.
