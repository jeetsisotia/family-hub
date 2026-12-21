package com.familyhub.app.money.scope;

import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * Pure, bounded first/reverse-move planner and post-commit proof for MNY-SCOPE-2.
 * Not a repository write path. The transaction adapter must read the exact source,
 * destination, private event, profile and permissions, revalidate the live auth/selection,
 * durably prepare the journal before writes, and atomically set all three full documents.
 * Never accept these arguments from a form, AI, import or cache. Rules remain authoritative.
 * Reverse supports an eligible moved-live record advanced by ordinary same-path edits;
 * linked and item moves are held.
 */
public final class ScopeMovePlan {
    private static final Set<String> BASE = keys("scopeSchema", "scopeKind", "scopeFamilyId",
            "scopeRevision", "scopeLineageId", "scopePersonalUid");
    private static final Set<String> MOVE = keys("scopeMoveId", "scopeMovedFromKind", "scopeMovedFromFamilyId",
            "scopeMovedToKind", "scopeMovedToFamilyId", "scopeMovedAt");
    private static final Set<String> BUSINESS = keys("title", "type", "amountInr", "dateMillis", "dueDateMillis",
            "category", "subcategory", "categoryConfirmed", "merchant", "paymentMethod", "account", "accountId",
            "toAccount", "toAccountId", "card", "cardId", "cardKind", "memberName", "memberUid",
            "proofPhoto", "notes", "isPaid", "notExpense", "status", "createdAt", "createdByUid",
            "createdByName", "updatedAt", "updatedByUid", "updatedByName", "familyId");
    private static final Set<String> EVENT = keys("scopeMoveId", "scopeSchema", "scopeLineageId", "scopePersonalUid",
            "sourcePath", "destinationPath", "sourceKind", "destinationKind", "familyId", "documentId",
            "beforeRevision", "afterRevision", "actorUid", "scopeMovedAt");

    /** Only a trusted SDK bridge may implement this adapter for Timestamp/Blob. */
    public interface CanonicalSpecial {
        Object canonical(Object value);
    }

    private final ScopePendingOperation operation;
    private final Map<String, Object> source, destination, event;

    private ScopeMovePlan(ScopePendingOperation operation, Map<String, Object> source,
                          Map<String, Object> destination, Map<String, Object> event) {
        this.operation = operation;
        this.source = Collections.unmodifiableMap(source);
        this.destination = Collections.unmodifiableMap(destination);
        this.event = Collections.unmodifiableMap(event);
    }

    private static Set<String> keys(String... values) {
        return Collections.unmodifiableSet(new HashSet<>(Arrays.asList(values)));
    }

    private static void require(boolean expression, String reason) {
        if (!expression) throw new IllegalArgumentException(reason);
    }

    private static boolean lineage(String id) {
        return id != null && id.matches("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$");
    }

    private static String alternateKind(String kind) {
        return kind.equals("personal") ? "family" : "personal";
    }

    private static boolean empty(Object value) { return value == null || "".equals(value); }
    private static boolean unlinkedLabel(Object value) { return empty(value) || "None".equals(value); }

    /** Unknown fields are not presumed harmless. Only the reviewed plain expense subset is movable. */
    static Map<String, Object> business(Map<String, Object> data, String verifiedFamily, String verifiedUid, CanonicalSpecial special) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entry : data.entrySet()) {
            String key = entry.getKey();
            if (BASE.contains(key) || MOVE.contains(key) || key.equals("isDeleted")) continue;
            require(BUSINESS.contains(key), "Review unsupported or linked transaction fields before moving.");
            result.put(key, entry.getValue());
        }
        // Phase-A first moves are restricted to scalar business fields whose type
        // equality can also be enforced by rules. Do not infer from display numbers.
        Object amount = result.get("amountInr");
        require(amount instanceof Long || (amount instanceof Double && Double.isFinite((Double)amount)),
                "The transaction amount cannot be verified.");
        for (Map.Entry<String, Object> entry : result.entrySet()) {
            String key = entry.getKey(); Object value = entry.getValue();
            if (value == null || key.equals("amountInr")) continue;
            if (key.equals("dateMillis") || key.equals("dueDateMillis")) {
                require(value instanceof Long, "Unsupported transaction date.");
            } else if (key.equals("createdAt") || key.equals("updatedAt")) {
                if (!(value instanceof Long)) timestamp(value, special);
            } else if (key.equals("categoryConfirmed") || key.equals("isPaid") || key.equals("notExpense")) {
                require(value instanceof Boolean, "Unsupported transaction flag.");
            } else {
                require(value instanceof String, "Unsupported transaction text.");
            }
        }
        // Legacy form familyId is just preserved business data. The authoritative
        // family was derived from the verified opposite document path, not this field.
        require(empty(result.get("familyId")) || verifiedFamily.equals(result.get("familyId")),
                "The saved family reference does not match the current family.");
        require("EXPENSE".equals(result.get("type")) || "INCOME".equals(result.get("type")),
                "Only ordinary expenses or income can be moved.");
        require(empty(result.get("accountId")) && empty(result.get("cardId")) && empty(result.get("toAccountId"))
                && unlinkedLabel(result.get("account")) && unlinkedLabel(result.get("card"))
                && unlinkedLabel(result.get("toAccount")) && result.get("dueDateMillis") == null
                && empty(result.get("proofPhoto"))
                && ((empty(result.get("memberUid")) && empty(result.get("memberName")))
                    || verifiedUid.equals(result.get("memberUid")))
                && (result.get("notExpense") == null || Boolean.FALSE.equals(result.get("notExpense"))),
                "Review linked transactions, attachments or member attribution before moving.");
        return result;
    }

    // Use the same raw SDK typed adapter as ScopeSnapshot, never stringify Double/Timestamp/Blob.
    private static byte[] fingerprint(String path, ScopeSnapshot.SelectionContext current,
                                      Map<String, Object> data, CanonicalSpecial special) {
        return read(path, current, data, special).fingerprint();
    }

    private static ScopeSnapshot.Read read(String path, ScopeSnapshot.SelectionContext current,
                                           Map<String, Object> data, CanonicalSpecial special) {
        require(special != null, "Missing trusted snapshot adapter.");
        return ScopeSnapshot.fromCommittedSnapshot(path, current, data, special::canonical, true);
    }

    private static void noPriorTransition(Map<String, Object> data) {
        require(Collections.disjoint(data.keySet(), MOVE)
                && !data.containsKey("deletedAt") && !data.containsKey("deletedByUid")
                && !data.containsKey("movedToPrivate")
                && (!data.containsKey("isDeleted") || Boolean.FALSE.equals(data.get("isDeleted"))),
                "Move, reverse or restore is not available for this record.");
    }

    private static String exactPaths(ScopeSnapshot.Read a, ScopeSnapshot.Read b) {
        require("expenses".equals(a.collection()) && "expenses".equals(b.collection()),
                "Money item moves are not available.");
        String family = a.kind().equals("family") ? a.familyId() : b.familyId();
        require(a.documentId().length() <= 128 && !family.isEmpty() && family.length() <= 128,
                "Move path is outside the reviewed scope.");
        require(a.documentId().equals(b.documentId()) && a.readUid().equals(b.readUid())
                && alternateKind(a.kind()).equals(b.kind()), "The move paths do not match.");
        return family;
    }

    private static Map<String, Object> scoped(Map<String, Object> business, ScopeSnapshot.Read path,
                                               String owner, String lineageId, long revision) {
        Map<String, Object> result = new LinkedHashMap<>(business);
        result.put("scopeSchema", 1L);
        result.put("scopeKind", path.kind());
        result.put("scopeFamilyId", path.familyId());
        result.put("scopeRevision", revision);
        result.put("scopeLineageId", lineageId);
        result.put("scopePersonalUid", owner);
        return result;
    }

    private static Map<String, Object> event(ScopePendingOperation op, ScopeSnapshot.Read a,
                                              ScopeSnapshot.Read b, String lineageId, long after) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("scopeMoveId", op.getOperationId());
        result.put("scopeSchema", 1L);
        result.put("scopeLineageId", lineageId);
        result.put("scopePersonalUid", op.getUid());
        result.put("sourcePath", a.path());
        result.put("destinationPath", b.path());
        result.put("sourceKind", a.kind());
        result.put("destinationKind", b.kind());
        result.put("familyId", a.kind().equals("family") ? a.familyId() : b.familyId());
        result.put("documentId", a.documentId());
        result.put("beforeRevision", op.getSourceRevision());
        result.put("afterRevision", after);
        result.put("actorUid", op.getUid());
        return result;
    }

    private static long nextRevision(Long before) {
        require(before == null || before < Long.MAX_VALUE, "Record revision cannot advance.");
        return before == null ? 0L : before + 1L;
    }

    /**
     * Ephemeral, single-use evidence. Only the full three-document verification below
     * can mint it. It is neither serialized nor a capability to write Firestore.
     */
    public static final class VerifiedCommit {
        private final ScopePendingOperation operation;
        private final ScopeSnapshot.SelectionContext selection;
        private boolean claimed;

        private VerifiedCommit(ScopePendingOperation operation, ScopeSnapshot.SelectionContext selection) {
            this.operation = operation;
            this.selection = selection;
        }

        void requireSelection(ScopeSnapshot.SelectionContext current) {
            selection.requireSame(current);
        }

        synchronized ScopePendingOperation claimForCompletion(String uid, Object authenticatedUser) {
            require(!claimed && operation.getUid().equals(uid) && selection.belongsTo(authenticatedUser),
                    "Move proof account or completion state changed.");
            // Even a failed clear requires new, fresh verification before another attempt.
            claimed = true;
            return operation;
        }

        @Override public String toString() { return "ScopeMoveVerifiedCommit"; }
    }

    /**
     * Prepare a first move. opened is the original trusted Read, fresh is the transaction
     * read. existingDestination is null ONLY after a trusted online exact-path read proved
     * absence; a live/deleted existing destination always conflicts. The transaction adapter
     * must then read eventPath() and prove absence before any writes; existing events require
     * reconciliation, not a fresh move. A new random v4 lineage is required for a legacy
     * source only; never generate it from a form or overwrite an existing lineage.
     */
    public static ScopeMovePlan firstMove(ScopeSnapshot.Read opened, ScopeSnapshot.Read fresh,
                                          ScopeSnapshot.SelectionContext current, String destinationPath,
                                          ScopeSnapshot.Read existingDestination, boolean destinationServerFresh, String newLegacyLineage,
                                          CanonicalSpecial special) {
        require(opened != null && fresh != null, "Reopen the transaction before moving.");
        opened.requireSameFreshRead(fresh, current);
        require(destinationServerFresh, "Connect to verify the destination.");
        require(existingDestination == null, "The destination already exists. Review the records first.");
        ScopeSnapshot.Read target = read(destinationPath, current, Collections.emptyMap(), special);
        String verifiedFamily = exactPaths(fresh, target);
        Map<String, Object> old = fresh.storageSnapshot();
        noPriorTransition(old);
        Map<String, Object> payload = business(old, verifiedFamily, fresh.readUid(), special);
        String owner = fresh.readUid();
        Long before = fresh.revision();
        String lineageId;
        if (before == null) {
            lineageId = newLegacyLineage;
        } else {
            require(newLegacyLineage == null, "Cannot replace an existing lineage.");
            require(owner.equals(old.get("scopePersonalUid")), "Only the lineage owner can move this record.");
            lineageId = (String)old.get("scopeLineageId");
        }
        require(lineage(lineageId), "Invalid move lineage.");
        long after = nextRevision(before);
        byte[] payloadFingerprint = fingerprint(fresh.path(), current, payload, special);
        ScopePendingOperation operation = new ScopePendingOperation(owner, fresh.path(), target.path(),
                before == null ? 0 : 1, before, fresh.fingerprint(), payloadFingerprint);
        return plan(operation, fresh, target, payload, lineageId, after);
    }

    /**
     * Reverse a previously committed ordinary move. Both old documents and the
     * last event must be read in the same online transaction. No prior event
     * or direction is accepted from a form. A live record may have advanced
     * beyond the previous event's revision by allowed same-path changes only.
     * The paired tombstone and historical event retain their original revision.
     */
    public static ScopeMovePlan reverseMove(ScopeSnapshot.Read opened, ScopeSnapshot.Read fresh,
                    ScopeSnapshot.Read pairedTombstone, String previousEventPath, Map<String, Object> previousEvent,
                    boolean previousEventFresh, ScopeSnapshot.SelectionContext current, CanonicalSpecial special) {
        require(opened != null && fresh != null && pairedTombstone != null && pairedTombstone.isServerFresh(),
                "Connect to verify the previously moved pair.");
        opened.requireSameFreshRead(fresh, current);
        pairedTombstone.requireCurrent(current);
        String family = exactPaths(fresh, pairedTombstone), owner = fresh.readUid();
        Map<String, Object> old = fresh.storageSnapshot(), paired = pairedTombstone.storageSnapshot();
        Long before = fresh.revision();
        Long historical = pairedTombstone.revision();
        require(before != null && historical != null && before >= historical, "The moved pair revision changed.");
        String lineageId = old.get("scopeLineageId") instanceof String ? (String)old.get("scopeLineageId") : null;
        require(lineage(lineageId), "Invalid move lineage.");
        String previousId = old.get("scopeMoveId") instanceof String ? (String)old.get("scopeMoveId") : null;
        Map<String, Object> payload = business(old, family, owner, special),
                pairedPayload = business(paired, family, owner, special);
        byte[] payloadFingerprint = fingerprint(fresh.path(), current, payload, special);
        if (before.equals(historical)) {
            require(sameBytes(payloadFingerprint, fingerprint(pairedTombstone.path(), current, pairedPayload, special)),
                    "The moved pair payload changed without a revision.");
        } else {
            require(sameBytes(fingerprint(fresh.path(), current, ScopeMovedLiveLifecycle.immutablePayload(payload), special),
                    fingerprint(pairedTombstone.path(), current, ScopeMovedLiveLifecycle.immutablePayload(pairedPayload), special)),
                    "The moved pair immutable payload changed.");
        }
        Object previousTime = previousLeg(owner, previousId, lineageId, pairedTombstone, fresh, historical,
                previousEventPath, previousEvent, previousEventFresh, special);
        // Exact old shape, no stale move direction or ordinary delete metadata.
        Map<String, Object> expectedLive = formerLive(payload, fresh, pairedTombstone, owner, lineageId, before, previousId, previousTime);
        Map<String, Object> expectedTombstone = scoped(pairedPayload, pairedTombstone, owner, lineageId, historical);
        expectedTombstone.put("isDeleted", true);
        expectedTombstone.put("scopeMoveId", previousId);
        expectedTombstone.put("scopeMovedToKind", fresh.kind());
        expectedTombstone.put("scopeMovedToFamilyId", fresh.familyId());
        expectedTombstone.put("scopeMovedAt", previousTime);
        exactMap(old, expectedLive, true);
        exactMap(paired, expectedTombstone, true);
        require(sameBytes(timestamp(previousTime, special), timestamp(old.get("scopeMovedAt"), special)) &&
                sameBytes(timestamp(previousTime, special), timestamp(paired.get("scopeMovedAt"), special)),
                "The previous move timestamps do not match.");
        ScopePendingOperation operation = new ScopePendingOperation(owner, fresh.path(), pairedTombstone.path(),
                1, before, fresh.fingerprint(), payloadFingerprint, previousId);
        return plan(operation, fresh, pairedTombstone, payload, lineageId, nextRevision(before));
    }

    private static Map<String, Object> formerLive(Map<String, Object> payload, ScopeSnapshot.Read live,
                    ScopeSnapshot.Read oldSource, String owner, String lineageId, long revision,
                    String previousId, Object previousTime) {
        Map<String, Object> result = scoped(payload, live, owner, lineageId, revision);
        result.put("isDeleted", false);
        result.put("scopeMoveId", previousId);
        result.put("scopeMovedFromKind", oldSource.kind());
        result.put("scopeMovedFromFamilyId", oldSource.familyId());
        result.put("scopeMovedAt", previousTime);
        return result;
    }

    /** Verify exact private event reference and previous leg, not a caller-selected prior ID. */
    private static Object previousLeg(String owner, String previousId, String lineageId,
                    ScopeSnapshot.Read oldSource, ScopeSnapshot.Read oldDestination, long oldRevision,
                    String path, Map<String, Object> document, boolean fresh, CanonicalSpecial special) {
        require(previousId != null && previousId.matches("^[0-9a-f]{64}$") && fresh && document != null &&
                ("users/" + owner + "/scopeMoveEvents/" + previousId).equals(path), "Previous event not verified online.");
        Object before = document.get("beforeRevision");
        require((oldRevision == 0 && before == null) || (oldRevision > 0 && before instanceof Long &&
                ((Long)before) == oldRevision - 1), "Previous move revision does not match.");
        Map<String, Object> expected = new LinkedHashMap<>();
        expected.put("scopeMoveId", previousId); expected.put("scopeSchema", 1L);
        expected.put("scopeLineageId", lineageId); expected.put("scopePersonalUid", owner);
        expected.put("sourcePath", oldSource.path()); expected.put("destinationPath", oldDestination.path());
        expected.put("sourceKind", oldSource.kind()); expected.put("destinationKind", oldDestination.kind());
        expected.put("familyId", oldSource.kind().equals("family") ? oldSource.familyId() : oldDestination.familyId());
        expected.put("documentId", oldSource.documentId()); expected.put("beforeRevision", before);
        expected.put("afterRevision", oldRevision); expected.put("actorUid", owner);
        expected.put("scopeMovedAt", null);
        exactMap(document, expected, false);
        Object time = document.get("scopeMovedAt");
        timestamp(time, special);
        return time;
    }

    private static ScopeMovePlan plan(ScopePendingOperation operation, ScopeSnapshot.Read fresh,
                    ScopeSnapshot.Read target, Map<String, Object> payload, String lineageId, long after) {
        String owner = operation.getUid();
        Map<String, Object> source = scoped(payload, fresh, owner, lineageId, after);
        source.put("isDeleted", true);
        source.put("scopeMoveId", operation.getOperationId());
        source.put("scopeMovedToKind", target.kind());
        source.put("scopeMovedToFamilyId", target.familyId());
        Map<String, Object> destination = scoped(payload, target, owner, lineageId, after);
        destination.put("isDeleted", false);
        destination.put("scopeMoveId", operation.getOperationId());
        destination.put("scopeMovedFromKind", fresh.kind());
        destination.put("scopeMovedFromFamilyId", fresh.familyId());
        return new ScopeMovePlan(operation, source, destination, event(operation, fresh, target, lineageId, after));
    }

    public ScopePendingOperation operation() { return operation; }

    public String eventPath() { return eventPath(operation); }

    private static String eventPath(ScopePendingOperation op) {
        return "users/" + op.getUid() + "/scopeMoveEvents/" + op.getOperationId();
    }

    /**
     * Adapter supplies Firebase FieldValue.serverTimestamp() for all three writes.
     * Unresolved server timestamps are never included in operation identity or payload
     * fingerprints. These are FULL document maps; a merge/update leaving old transition
     * keys behind is forbidden. Timestamp type and request.time are enforced by rules.
     */
    // The transaction adapter supplies the actual event snapshot reference,
    // existence and freshness, not a caller-supplied "move authorized" flag.
    public WriteSet writes(String freshEventPath, boolean eventExists, boolean eventServerFresh,
                           Object serverTimestampSentinel) {
        require(eventServerFresh && eventPath().equals(freshEventPath) && !eventExists,
                "The move event must be absent on a fresh server read. Reconcile an earlier move first.");
        require(serverTimestampSentinel != null, "Missing server timestamp transform.");
        return new WriteSet(stamped(source, serverTimestampSentinel), stamped(destination, serverTimestampSentinel),
                stamped(event, serverTimestampSentinel));
    }

    private static Map<String, Object> stamped(Map<String, Object> input, Object timestamp) {
        Map<String, Object> result = new LinkedHashMap<>(input);
        result.put("scopeMovedAt", timestamp);
        return Collections.unmodifiableMap(result);
    }

    public static final class WriteSet {
        private final Map<String, Object> source, destination, event;
        private WriteSet(Map<String, Object> source, Map<String, Object> destination, Map<String, Object> event) {
            this.source = source; this.destination = destination; this.event = event;
        }
        public Map<String, Object> source() { return source; }
        public Map<String, Object> destination() { return destination; }
        public Map<String, Object> event() { return event; }
        @Override public String toString() { return "ScopeMoveWriteSet"; }
    }

    private static boolean sameBytes(byte[] x, byte[] y) { return MessageDigest.isEqual(x, y); }

    static byte[] timestamp(Object value, CanonicalSpecial special) {
        require(value != null && special != null, "Move timestamp is unresolved.");
        Object canonical = special.canonical(value);
        require(canonical instanceof ScopeIdentity.Time, "Invalid move timestamp.");
        return ScopeIdentity.fingerprint(Collections.singletonMap("t", canonical));
    }

    private static void exactMap(Map<String, Object> stored, Map<String, Object> expected, boolean payloadComparedSeparately) {
        require(stored.keySet().equals(expected.keySet()), "Move proof fields do not match.");
        for (String key : expected.keySet()) {
            // Payload comparison is canonical separately; only typed schema/transition
            // scalar values are compared here. Timestamps use canonical time below.
            if ((!payloadComparedSeparately || !BUSINESS.contains(key)) && !key.equals("scopeMovedAt")) {
                require(java.util.Objects.equals(stored.get(key), expected.get(key)), "Move proof metadata does not match.");
            }
        }
    }

    /**
     * Verify a committed first move using journal identity and the exact three current,
     * online server documents. eventServerFresh must be derived from the SDK metadata,
     * and eventDocumentPath from the actual snapshot reference; neither is a UI flag.
     * The journal is NOT cleared here. Missing, edited, partial, wrong-session or
     * ambiguous reads fail closed and must remain pending for explicit reconciliation.
     */
    public static VerifiedCommit requireCommittedFirstMove(ScopePendingOperation op, ScopeSnapshot.Read source,
                    ScopeSnapshot.Read destination, String eventDocumentPath, Map<String, Object> eventDocument,
                    boolean eventServerFresh, ScopeSnapshot.SelectionContext current, CanonicalSpecial special) {
        require(op != null && op.getPriorMoveId() == null, "Reverse recovery requires the previous immutable event.");
        Committed moved = committedTriplet(op, source, destination, eventDocumentPath, eventDocument,
                eventServerFresh, current, special);
        // Reconstruct the exact pre-first-move typed source. Only deletion state
        // (absent or false) and repository transition metadata could have changed.
        Map<String, Object> prior = op.getSourceSchema() == 0 ? new LinkedHashMap<>(moved.payload)
                : scoped(moved.payload, source, op.getUid(), moved.lineageId, op.getSourceRevision());
        boolean original = sameBytes(op.getSourceFingerprint(), fingerprint(source.path(), current, prior, special));
        prior.put("isDeleted", false);
        require(original || sameBytes(op.getSourceFingerprint(), fingerprint(source.path(), current, prior, special)),
                "The pending source fingerprint does not match.");
        return new VerifiedCommit(op, current);
    }

    /** Exact reverse recovery requires the two committed records AND both events.
     * The persisted prior event ID gives a bounded exact-path read after restart.
     * Rebuild the original moved-live source from the immutable previous event,
     * compare its full typed fingerprint, then mint the same single-use proof. */
    public static VerifiedCommit requireCommittedReverse(ScopePendingOperation op, ScopeSnapshot.Read source,
                    ScopeSnapshot.Read destination, String eventDocumentPath, Map<String, Object> eventDocument,
                    boolean eventServerFresh, String previousEventPath, Map<String, Object> previousEvent,
                    boolean previousEventFresh, ScopeSnapshot.SelectionContext current, CanonicalSpecial special) {
        require(op != null && op.getPriorMoveId() != null && op.getSourceSchema() == 1,
                "Missing pending reverse identity.");
        Committed moved = committedTriplet(op, source, destination, eventDocumentPath, eventDocument,
                eventServerFresh, current, special);
        long before = op.getSourceRevision();
        Object historical = previousEvent == null ? null : previousEvent.get("afterRevision");
        require(historical instanceof Long && (Long)historical >= 0 && (Long)historical <= before,
                "Previous event revision cannot follow the pending live revision.");
        Object time = previousLeg(op.getUid(), op.getPriorMoveId(), moved.lineageId,
                destination, source, (Long)historical, previousEventPath, previousEvent, previousEventFresh, special);
        Map<String, Object> prior = formerLive(moved.payload, source, destination, op.getUid(), moved.lineageId,
                before, op.getPriorMoveId(), time);
        require(sameBytes(op.getSourceFingerprint(), fingerprint(source.path(), current, prior, special)),
                "The pending reverse source fingerprint does not match.");
        return new VerifiedCommit(op, current);
    }

    private static final class Committed {
        final String lineageId;
        final Map<String, Object> payload;
        Committed(String lineageId, Map<String, Object> payload) { this.lineageId = lineageId; this.payload = payload; }
    }

    private static Committed committedTriplet(ScopePendingOperation op, ScopeSnapshot.Read source,
                    ScopeSnapshot.Read destination, String eventDocumentPath, Map<String, Object> eventDocument,
                    boolean eventServerFresh, ScopeSnapshot.SelectionContext current, CanonicalSpecial special) {
        require(op != null && source != null && destination != null && eventDocument != null
                && eventServerFresh && source.isServerFresh() && destination.isServerFresh(),
                "Connect to verify the pending move.");
        source.requireCurrent(current);
        destination.requireCurrent(current);
        String verifiedFamily = exactPaths(source, destination);
        require(op.getUid().equals(source.readUid()) && op.getSourcePath().equals(source.path())
                && op.getDestinationPath().equals(destination.path()) && eventPath(op).equals(eventDocumentPath),
                "Move proof belongs to a different path or account.");
        Map<String, Object> a = source.storageSnapshot(), b = destination.storageSnapshot();
        String lineageId = a.get("scopeLineageId") instanceof String ? (String)a.get("scopeLineageId") : null;
        require(lineage(lineageId), "Invalid move lineage.");
        long after = nextRevision(op.getSourceRevision());
        require(Long.valueOf(after).equals(source.revision()) && Long.valueOf(after).equals(destination.revision()),
                "The move revision changed. Review the records.");
        Map<String, Object> sourcePayload = business(a, verifiedFamily, source.readUid(), special),
                destPayload = business(b, verifiedFamily, destination.readUid(), special);
        require(sameBytes(op.getPayloadFingerprint(), fingerprint(source.path(), current, sourcePayload, special))
                && sameBytes(op.getPayloadFingerprint(), fingerprint(destination.path(), current, destPayload, special)),
                "The move payload changed. Review the records.");
        Map<String, Object> expectSource = scoped(sourcePayload, source, op.getUid(), lineageId, after);
        expectSource.put("isDeleted", true); expectSource.put("scopeMoveId", op.getOperationId());
        expectSource.put("scopeMovedToKind", destination.kind()); expectSource.put("scopeMovedToFamilyId", destination.familyId());
        Map<String, Object> expectDest = scoped(destPayload, destination, op.getUid(), lineageId, after);
        expectDest.put("isDeleted", false); expectDest.put("scopeMoveId", op.getOperationId());
        expectDest.put("scopeMovedFromKind", source.kind()); expectDest.put("scopeMovedFromFamilyId", source.familyId());
        Map<String, Object> expectEvent = event(op, source, destination, lineageId, after);
        // Placeholder only, used to compare exact keys; actual server time validated separately.
        expectSource.put("scopeMovedAt", null); expectDest.put("scopeMovedAt", null); expectEvent.put("scopeMovedAt", null);
        require(eventDocument.keySet().equals(EVENT), "Move event fields do not match.");
        exactMap(a, expectSource, true); exactMap(b, expectDest, true); exactMap(eventDocument, expectEvent, false);
        byte[] time = timestamp(a.get("scopeMovedAt"), special);
        require(sameBytes(time, timestamp(b.get("scopeMovedAt"), special))
                && sameBytes(time, timestamp(eventDocument.get("scopeMovedAt"), special)), "Move timestamps do not match.");

        return new Committed(lineageId, sourcePayload);
    }

    @Override public String toString() { return "ScopeMovePlan"; }
}
