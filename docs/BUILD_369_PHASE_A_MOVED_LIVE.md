# Build 369 — Phase A moved-live lifecycle and advanced reverse checkpoint

**HOLD — isolated source checkpoint. Not a release candidate or permission to activate public scope moves or deploy intermediate rules.**
Base `7ea550b418fd1e777f0d89e3b3443d5368b0b52c`; claim #118 comment 7912246121.
Contract `docs/ANDROID_MONEY_SCOPE_PROVENANCE.md` at `4855e99b9689685654c4d9faecc8b1b8a3d62f5e`.
Coordinator/client implementation, separate rules implementation, separate independent QA.

## Implemented

- Ordinary moved-from live expenses/income can be edited in their same exact
  authoritative path with a +1 revision, allowed scalar business fields only.
  Immutable lineage, personal UID, prior move ID, direction, time and all
  unedited fields remain unchanged. The pure `ScopeMovedLiveLifecycle` validates
  both states and rejects a changed link, foreign attribution, move-to tombstone,
  stale/cache-only selection, malformed deletion or unreviewed field. Actual
  `RecordRepository` opens this path only for normal save and non-link/non-purge
  mutation, after exact fresh opened-handle comparison; specialized writers
  remain denied for moved records. Ordinary family editor has current selected
  family and ACTIVE Finance Edit (not admin bypass); private live edits need
  no access to old family/private counterpart. Server rules independently check
  before/after authorization. No private counterpart or event read in same-path
  ordinary update. Related rules and typed scalar validation remain fail closed.
- Ordinary deletion/restore of the moved-from live record increments revision,
  adds/removes only normal deletion markers and never purges or resurrects a
  move-to tombstone. Recently Deleted excludes move-to tombstones and offers
  restore for ordinary deleted moved-from rows; permanent purge remains held.
  Repository validates actual provenance before any write; UI is not authority.
- Reverse now permits a current live revision advanced by allowed ordinary edits
  or a delete followed by restore, while the prior event and tombstone retain
  their historical move revision. Old historical event afterRevision equals
  the old tombstone revision and cannot exceed current live revision. Identical
  revision still requires exact typed payload equality; advanced revision allows
  differences only in the ordinary editable fields, compares immutable typed
  payload, and independently checks eligibility of both old states. A fresh
  atomic reverse copies the current live payload, not the older tombstone's
  content; both new documents get current revision +1 and fresh event. Reverse
  proof reconstructs the exact pre-reverse live fingerprint using prior event
  metadata and **current** source revision. No change to pending journal format.
- Static rule-access estimate reverse event-create 10 + source-update 4 +
  destination-update 2 = 16 before caching. Same-path family rule reads current/
  after profile and membership only; personal needs no family document. Actual
  production emulator expression/access semantics remain mandatory. No Firebase
  config, signing, data, app ID, dependencies or paid services changed.

## Validation (not release approval)

- JVM Java 17 source/target via JDK 21 compiler API: 52 identity + 91 journal +
  97 snapshot + 528 move/lifecycle = **768 passed** (author and independent QA).
  Includes both directions after ordinary edit and delete/restore, advanced
  previous revision/fingerprint proof, unchanged historical tombstone/lineage,
  denied other attribution/links/unknown fields, stale/cache, tombstone restore,
  and personal edits after family selection switch. Temporary immutable-payload
  bypass negative control failed expected advanced-attribution assertion.
- Five source-structure tests passed, existing web finance 62 passed. Unit
  workflow compiles the new pure helper; YAML parses. Four new rule fixture
  blocks (44 total), including explicit other family editor, prior family
  revocation on personal live, both-direction edit/restore/reverse and denied
  stale/forged/partial/permission cases. Both JS fixture scripts syntax-only;
  delimiter validation; emulator assertions **not run**. No Android/Kotlin SDK
  compile, actual device/emulator, integrated CI, signed upgrade, deploy or release.

## Remaining release blockers / next claim

Public move button still held. Complete explicit read-only journal/event recovery
and accessible duplicate/orphan reconciliation/UI, including unknown commit if
another device has advanced a live record since the move (exact immediate-pair
proof deliberately fails closed; do not clear or replay from guesswork). Recheck
specialized writers/inbound graph/item lifecycle & privacy, legacy Build 368 and
essential web compatibility, all existing mandatory integrated checks. Phase B
legacy markerless stale-family cutover is separately gated after signed Phase A
publication/compatibility decision. Coordinate one exact-head CI batch only when
all integration blockers addressed and independent review passes; verify signed
368→369 upgrade, single public SMS APK and updater. No publication at this slice.
