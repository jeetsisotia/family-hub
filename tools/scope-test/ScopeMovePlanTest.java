package com.familyhub.app.money.scope;

import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Pure planner contract assertions; not Firebase/rules, Android or authorization tests. */
public final class ScopeMovePlanTest {
    private static int checks;
    private static final String PERSONAL = "users/u/expenses/id";
    private static final String FAMILY = "families/A/expenses/id";
    private static final String LINEAGE = "bff448d9-ebc1-43af-9fcb-130098404778";
    private static final String OTHER_LINEAGE = "550e8400-e29b-41d4-a716-446655440001";
    private static final Object USER = new Object(), SESSION = new Object(), EPOCH = new Object();
    private static final ScopeSnapshot.SelectionContext CURRENT = selection("u", USER, SESSION, EPOCH, "A");
    private static final ScopeIdentity.Time STAMP = new ScopeIdentity.Time(100L, 123456789);
    private static final ScopeMovePlan.CanonicalSpecial SPECIAL = value -> {
        if (value instanceof ScopeIdentity.Time) return value;
        if (value instanceof byte[]) return ((byte[])value).clone();
        throw new IllegalArgumentException("Unsupported test value");
    };

    private static ScopeSnapshot.SelectionContext selection(String uid, Object auth, Object session, Object epoch, String family) {
        return new ScopeSnapshot.SelectionContext(uid, auth, session, epoch, family);
    }

    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
        checks++;
    }

    private static void rejects(Runnable action, String message) {
        try { action.run(); } catch (IllegalArgumentException expected) { checks++; return; }
        throw new AssertionError(message);
    }

    private static void immutable(Runnable action, String message) {
        try { action.run(); } catch (UnsupportedOperationException expected) { checks++; return; }
        throw new AssertionError(message);
    }

    private static Map<String, Object> changed(Map<String, ?> original, String key, Object value) {
        Map<String, Object> result = new LinkedHashMap<>(original);
        result.put(key, value);
        return result;
    }

    private static Map<String, Object> removed(Map<String, ?> original, String key) {
        Map<String, Object> result = new LinkedHashMap<>(original);
        result.remove(key);
        return result;
    }

    private static ScopeSnapshot.Read read(String path, Map<String, ?> data, boolean server) {
        return read(path, data, server, CURRENT);
    }

    private static ScopeSnapshot.Read read(String path, Map<String, ?> data, boolean server,
                                           ScopeSnapshot.SelectionContext context) {
        return ScopeSnapshot.fromCommittedSnapshot(path, context, data, SPECIAL::canonical, server);
    }

    private static Map<String, Object> business() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("title", "Ordinary synthetic expense");
        result.put("type", "EXPENSE");
        result.put("amountInr", 19.25d);
        result.put("dateMillis", 1000L);
        result.put("notes", null);
        result.put("account", "None");
        result.put("accountId", "");
        result.put("createdAt", new ScopeIdentity.Time(90L, 100_000));
        result.put("proofPhoto", "");
        result.put("familyId", "A"); // legacy form field, not authority for the path
        result.put("memberUid", "u"); // present in the ordinary UI default
        result.put("memberName", "Self");
        return result;
    }

    private static Map<String, Object> schema(String path, String owner, long rev) {
        Map<String, Object> result = business();
        result.put("scopeSchema", 1L);
        result.put("scopeKind", path.startsWith("users/") ? "personal" : "family");
        result.put("scopeFamilyId", path.startsWith("users/") ? "" : "A");
        result.put("scopeRevision", rev);
        result.put("scopePersonalUid", owner);
        result.put("scopeLineageId", LINEAGE);
        return result;
    }

    private static ScopeMovePlan move(String source, String target, Map<String, Object> row, String newLineage) {
        return ScopeMovePlan.firstMove(read(source, row, false), read(source, row, true), CURRENT, target,
                null, true, newLineage, SPECIAL);
    }

    private static ScopeMovePlan.VerifiedCommit verify(ScopeMovePlan plan, Map<String, Object> src, Map<String, Object> dst,
                               Map<String, Object> event) {
        ScopePendingOperation op = plan.operation();
        return ScopeMovePlan.requireCommittedFirstMove(op, read(op.getSourcePath(), src, true),
                read(op.getDestinationPath(), dst, true), plan.eventPath(), event, true, CURRENT, SPECIAL);
    }

    private static ScopeMovePlan.VerifiedCommit proof(ScopeMovePlan plan) {
        ScopeMovePlan.WriteSet writes = plan.writes(plan.eventPath(), false, true, STAMP);
        return verify(plan, writes.source(), writes.destination(), writes.event());
    }

    private static void journalRejects(Runnable action, String label) {
        try { action.run(); } catch (IllegalStateException | IllegalArgumentException expected) { checks++; return; }
        throw new AssertionError(label);
    }

    private static final class JournalFixture implements ScopeMoveJournalCore.Auth,
            ScopeMoveJournalCore.Storage {
        final ScopeMoveJournalCore.Session user = new ScopeMoveJournalCore.Session("u", USER);
        final ScopeMoveJournalCore.Session otherSession = new ScopeMoveJournalCore.Session("u", new Object());
        ScopeMoveJournalCore.Session active = user;
        ScopeSnapshot.SelectionContext selection = CURRENT;
        final ScopeMoveJournalCore.CompletionRecovery recovery = new ScopeMoveJournalCore.CompletionRecovery();
        final ScopeMoveJournalCore core = new ScopeMoveJournalCore(this, this, recovery);
        String memory, disk;
        int saves, failedWrites;
        boolean throwAfterMemoryUpdate;
        Runnable afterRead = () -> {}, afterWrite = () -> {};
        @Override public ScopeMoveJournalCore.Session current() { return active; }
        @Override public String load(String uid) {
            String result = memory;
            afterRead.run();
            return result;
        }
        @Override public boolean saveDurable(String uid, String value) {
            saves++;
            memory = value;
            boolean failed = failedWrites > 0;
            if (failed) failedWrites--;
            else disk = value;
            afterWrite.run();
            if (failed && throwAfterMemoryUpdate) throw new IllegalStateException("Synthetic commit error");
            return !failed;
        }
    }

    private static void completion() {
        ScopeMovePlan first = move(PERSONAL, FAMILY, schema(PERSONAL, "u", 4L), null);
        ScopeMovePlan unrelated = move("users/u/expenses/other", "families/A/expenses/other",
                business(), LINEAGE);
        ScopePendingOperation operation = first.operation(), other = unrelated.operation();
        JournalFixture j = new JournalFixture();
        ScopeMoveJournalCore.CurrentSelection live = () -> j.selection;
        j.core.prepare(j.user, operation);
        j.core.prepare(j.user, other);
        ScopeMovePlan.VerifiedCommit verified = proof(first);
        check("ScopeMoveVerifiedCommit".equals(verified.toString()), "proof diagnostic redacted");
        int originalSaves = j.saves;
        journalRejects(() -> j.core.completeVerified(j.user, null, live), "no proof no clear");
        journalRejects(() -> j.core.completeVerified(j.user, verified, null), "no live selection no clear");
        j.active = j.otherSession;
        journalRejects(() -> j.core.completeVerified(j.otherSession, verified, live), "same uid changed auth instance cannot clear");
        j.active = j.user;
        j.selection = selection("u", USER, SESSION, new Object(), "A");
        journalRejects(() -> j.core.completeVerified(j.user, verified, live), "family ABA epoch cannot clear");
        j.selection = CURRENT;
        j.afterRead = () -> j.selection = selection("u", USER, SESSION, new Object(), "A");
        journalRejects(() -> j.core.completeVerified(j.user, verified, live), "selection changed during storage read cannot clear");
        j.selection = CURRENT;
        j.afterRead = () -> j.active = j.otherSession;
        journalRejects(() -> j.core.completeVerified(j.user, proof(first), live), "auth changed during storage read cannot clear");
        j.active = j.user;
        j.afterRead = () -> {};
        check(j.saves == originalSaves && j.core.pending(j.user).equals(List.of(operation, other)),
                "rejected clears never save");
        journalRejects(() -> j.core.completeVerified(j.user, verified, live), "used proof cannot replay");
        ScopeMovePlan.VerifiedCommit success = proof(first);
        j.core.completeVerified(j.user, success, live);
        check(j.saves == originalSaves + 1 && j.core.pending(j.user).equals(List.of(other)),
                "durably removes exact operation, preserves unrelated");
        j.memory = j.disk;
        check(j.core.pending(j.user).equals(List.of(other)), "durable completed journal");
        journalRejects(() -> j.core.completeVerified(j.user, proof(first), live), "absent matching entry no clear");
        j.core.prepare(j.user, operation);
        journalRejects(() -> j.core.completeVerified(j.user, success, live), "completed proof cannot clear re-prepared entry");
        check(j.core.pending(j.user).equals(List.of(other, operation)), "replay preserved entries");

        // Schema-1 operation identity does not include the source fingerprint; exact
        // pending operation comparison must still reject a different fingerprint.
        JournalFixture conflict = new JournalFixture();
        byte[] wrong = operation.getSourceFingerprint(); wrong[0] ^= 1;
        ScopePendingOperation mismatched = new ScopePendingOperation(operation.getUid(),
                operation.getSourcePath(), operation.getDestinationPath(), operation.getSourceSchema(),
                operation.getSourceRevision(), wrong, operation.getPayloadFingerprint());
        check(mismatched.getOperationId().equals(operation.getOperationId()) && !mismatched.equals(operation),
                "synthetic same-id journal conflict");
        conflict.core.prepare(conflict.user, mismatched);
        journalRejects(() -> conflict.core.completeVerified(conflict.user, proof(first), () -> conflict.selection),
                "different full operation must not match");
        check(conflict.core.pending(conflict.user).equals(List.of(mismatched)), "conflicting entry unchanged");

        for (boolean throwing : new boolean[] { false, true }) {
            JournalFixture failing = new JournalFixture();
            failing.core.prepare(failing.user, operation);
            failing.core.prepare(failing.user, other);
            String old = failing.disk;
            failing.failedWrites = 1;
            failing.throwAfterMemoryUpdate = throwing;
            ScopeMovePlan.VerifiedCommit attempt = proof(first);
            journalRejects(() -> failing.core.completeVerified(failing.user, attempt, () -> failing.selection),
                    "commit false/exception after memory mutation must report failure");
            check(old.equals(failing.disk) && old.equals(failing.memory), "durable pre-clear journal restored");
            check(failing.core.pending(failing.user).equals(List.of(operation, other)), "both entries remain pending");
            journalRejects(() -> failing.core.completeVerified(failing.user, attempt, () -> failing.selection),
                    "failed clear requires new proof");
            failing.failedWrites = 3;
            journalRejects(() -> failing.core.completeVerified(failing.user, proof(first), () -> failing.selection),
                    "failed rollback remains blocked");
            ScopeMoveJournalCore recreated = new ScopeMoveJournalCore(failing, failing, failing.recovery);
            journalRejects(() -> recreated.pending(failing.user), "cannot read until durable restoration");
            check(recreated.pending(failing.user).equals(List.of(operation, other)) && old.equals(failing.disk),
                    "shared recovery restores entire journal before later access");
            recreated.completeVerified(failing.user, proof(first), () -> failing.selection);
            check(recreated.pending(failing.user).equals(List.of(other)), "later fresh proof can durably reconcile");
        }

        JournalFixture switched = new JournalFixture();
        switched.core.prepare(switched.user, operation);
        switched.core.prepare(switched.user, other);
        switched.afterWrite = () -> switched.active = switched.otherSession;
        journalRejects(() -> switched.core.completeVerified(switched.user, proof(first), () -> switched.selection),
                "auth changed during durable completion cannot report success");
        switched.afterWrite = () -> {};
        check(switched.core.pending(switched.otherSession).equals(List.of(other)),
                "genuinely verified completion may already be durable, unrelated entry retained");
    }

    private static void happy(String source, String destination, Map<String, Object> row, Long before, String newLineage) {
        ScopeMovePlan plan = move(source, destination, row, newLineage);
        ScopePendingOperation op = plan.operation();
        ScopeMovePlan.WriteSet writes = plan.writes(plan.eventPath(), false, true, STAMP);
        check(op.getUid().equals("u") && op.getSourcePath().equals(source) && op.getDestinationPath().equals(destination),
                "journal paths and uid");
        check(Objects.equals(op.getSourceRevision(), before) && op.getSourceSchema() == (before == null ? 0 : 1), "journal revision");
        check(op.getOperationId().matches("[0-9a-f]{64}") && plan.eventPath().equals("users/u/scopeMoveEvents/" + op.getOperationId()),
                "canonical operation id and event path");
        check(Arrays.equals(op.getSourceFingerprint(), read(source, row, true).fingerprint()), "exact typed opened source");
        check(plan.operation().equals(move(source, destination, row, newLineage).operation()), "idempotent preparation");
        check("ScopeMovePlan".equals(plan.toString()) && "ScopeMoveWriteSet".equals(writes.toString()), "redacted stringify");
        Long after = before == null ? 0L : before + 1L;
        check(after.equals(writes.source().get("scopeRevision")) && after.equals(writes.destination().get("scopeRevision")), "paired revisions");
        check(Boolean.TRUE.equals(writes.source().get("isDeleted")) && Boolean.FALSE.equals(writes.destination().get("isDeleted")), "tombstone and live");
        check(writes.source().get("scopeLineageId").equals(writes.destination().get("scopeLineageId")), "paired lineage");
        check(writes.source().get("scopeMovedToKind").equals(writes.destination().get("scopeKind")) &&
                writes.destination().get("scopeMovedFromKind").equals(writes.source().get("scopeKind")), "reciprocal kind");
        check(writes.source().get("scopeMovedToFamilyId").equals(writes.destination().get("scopeFamilyId")) &&
                writes.destination().get("scopeMovedFromFamilyId").equals(writes.source().get("scopeFamilyId")), "reciprocal family");
        check(!writes.source().containsKey("scopeMovedFromKind") && !writes.destination().containsKey("scopeMovedToKind"), "no stale direction fields");
        check(!writes.source().containsKey("deletedAt") && !writes.source().containsKey("deletedByUid") &&
                !writes.source().containsKey("movedToPrivate"), "no ordinary delete marker");
        check(writes.source().get("scopeMovedAt") == STAMP && writes.destination().get("scopeMovedAt") == STAMP &&
                writes.event().get("scopeMovedAt") == STAMP, "one timestamp transform");
        check(writes.event().size() == 14 && writes.event().containsKey("beforeRevision") &&
                Objects.equals(writes.event().get("beforeRevision"), before) && Objects.equals(writes.event().get("afterRevision"), after),
                "exact event shape and revision");
        check(!writes.event().containsKey("amountInr") && !writes.event().containsKey("title") && !writes.event().containsKey("notes"),
                "event no payload");
        check(Objects.equals(writes.source().get("amountInr"), row.get("amountInr")) &&
                Objects.equals(writes.destination().get("amountInr"), row.get("amountInr")) &&
                writes.destination().containsKey("notes") && writes.destination().get("notes") == null,
                "business numeric and null presence preservation");
        check(Objects.equals(writes.source().get("familyId"), row.get("familyId")) &&
                Objects.equals(writes.destination().get("familyId"), row.get("familyId")), "literal familyId preserved");
        check(Objects.equals(writes.source().get("memberUid"), row.get("memberUid")) &&
                Objects.equals(writes.destination().get("memberName"), row.get("memberName")), "own member attribution preserved");
        immutable(() -> writes.destination().put("title", "tamper"), "destination map immutable");
        immutable(() -> writes.event().put("actorUid", "tamper"), "event immutable");
        verify(plan, writes.source(), writes.destination(), writes.event());
        checks++;
        rejects(() -> verify(plan, writes.source(), changed(writes.destination(), "amountInr", 19L), writes.event()), "typed destination mismatch");
        rejects(() -> verify(plan, writes.source(), removed(writes.destination(), "notes"), writes.event()), "no null/absent conflation");
        rejects(() -> verify(plan, changed(writes.source(), "title", "tamper"), writes.destination(), writes.event()), "source payload mismatch");
        rejects(() -> verify(plan, writes.source(), changed(writes.destination(), "scopeMoveId", "a".repeat(64)), writes.event()), "forged operation id");
        rejects(() -> verify(plan, changed(writes.source(), "scopeRevision", after + 1), writes.destination(), writes.event()), "advanced revision");
        rejects(() -> verify(plan, writes.source(), changed(writes.destination(), "scopeMovedAt", new ScopeIdentity.Time(100L, 123456790)), writes.event()), "timestamp nanos mismatch");
        rejects(() -> verify(plan, writes.source(), writes.destination(), changed(writes.event(), "scopeMovedAt", null)), "unresolved timestamp");
        rejects(() -> verify(plan, writes.source(), writes.destination(), changed(writes.event(), "scopeMovedAt", 100L)), "timestamp wrong type");
        rejects(() -> verify(plan, writes.source(), writes.destination(), changed(writes.event(), "title", "leaked")), "extra event payload");
        rejects(() -> verify(plan, writes.source(), writes.destination(), changed(writes.event(), "scopePersonalUid", "other")), "forged event owner");
        rejects(() -> verify(plan, writes.source(), writes.destination(), changed(writes.event(), "scopeLineageId", OTHER_LINEAGE)), "forged event lineage");
        rejects(() -> verify(plan, writes.source(), writes.destination(), changed(writes.event(), "familyId", "B")), "forged event family");
        rejects(() -> verify(plan, writes.source(), writes.destination(), removed(writes.event(), "beforeRevision")), "missing beforeRevision");
        rejects(() -> verify(plan, changed(writes.source(), "scopeMovedFromKind", "family"), writes.destination(), writes.event()), "extra source marker");
        rejects(() -> ScopeMovePlan.requireCommittedFirstMove(op, read(source, writes.source(), false),
                read(destination, writes.destination(), true), plan.eventPath(), writes.event(), true, CURRENT, SPECIAL), "cached source");
        rejects(() -> ScopeMovePlan.requireCommittedFirstMove(op, read(source, writes.source(), true),
                read(destination, writes.destination(), true), plan.eventPath(), writes.event(), false, CURRENT, SPECIAL), "cached event");
        rejects(() -> ScopeMovePlan.requireCommittedFirstMove(op, read(source, writes.source(), true),
                read(destination, writes.destination(), true), plan.eventPath() + "x", writes.event(), true, CURRENT, SPECIAL), "wrong event path");
        byte[] wrong = op.getSourceFingerprint(); wrong[0] ^= 1;
        ScopePendingOperation different = new ScopePendingOperation(op.getUid(), source, destination,
                op.getSourceSchema(), op.getSourceRevision(), wrong, op.getPayloadFingerprint());
        rejects(() -> ScopeMovePlan.requireCommittedFirstMove(different, read(source, writes.source(), true),
                read(destination, writes.destination(), true), plan.eventPath(), writes.event(), true, CURRENT, SPECIAL), "journal source mismatch");
        rejects(() -> ScopeMovePlan.firstMove(read(destination, writes.destination(), false), read(destination, writes.destination(), true),
                CURRENT, source, read(source, writes.source(), true), true, null, SPECIAL), "reverse unavailable");
    }

    public static void main(String[] args) {
        completion();
        happy(PERSONAL, FAMILY, schema(PERSONAL, "u", 4L), 4L, null);
        happy(FAMILY, PERSONAL, changed(schema(FAMILY, "u", 0L), "isDeleted", false), 0L, null);
        happy(PERSONAL, FAMILY, business(), null, LINEAGE);
        happy(FAMILY, PERSONAL, changed(business(), "isDeleted", false), null, LINEAGE);
        rejects(() -> move("users/u/expenses/" + "a".repeat(129), "families/A/expenses/" + "a".repeat(129),
                business(), LINEAGE), "oversized document id");
        String longFamily = "a".repeat(129);
        ScopeSnapshot.SelectionContext longSelection = selection("u", USER, SESSION, EPOCH, longFamily);
        rejects(() -> ScopeMovePlan.firstMove(read(PERSONAL, business(), false, longSelection),
                read(PERSONAL, business(), true, longSelection), longSelection, "families/" + longFamily + "/expenses/id",
                null, true, LINEAGE, SPECIAL), "oversized family id");
        Map<String, Object> old = schema(PERSONAL, "u", 2L);
        ScopeSnapshot.Read opened = read(PERSONAL, old, false), fresh = read(PERSONAL, old, true);
        rejects(() -> ScopeMovePlan.firstMove(opened, read(PERSONAL, changed(old, "amountInr", 20d), true),
                CURRENT, FAMILY, null, true, null, SPECIAL), "stale same revision");
        rejects(() -> ScopeMovePlan.firstMove(opened, opened, CURRENT, FAMILY, null, true, null, SPECIAL), "cache not proof");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, CURRENT, FAMILY,
                read(FAMILY, business(), true), true, null, SPECIAL), "destination collision");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, CURRENT, "families/B/expenses/id", null, true, null, SPECIAL), "inactive family");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, CURRENT, "families/A/expenses/different", null, true, null, SPECIAL), "wrong doc id");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, CURRENT, "users/u/expenses/id", null, true, null, SPECIAL), "same scope");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, CURRENT, "families/A/items/id", null, true, null, SPECIAL), "item move");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, CURRENT, FAMILY, null, true, OTHER_LINEAGE, SPECIAL), "schema1 cannot replace lineage");
        rejects(() -> move(PERSONAL, FAMILY, business(), null), "legacy requires generated lineage");
        rejects(() -> move(PERSONAL, FAMILY, business(), "bad"), "invalid lineage");
        rejects(() -> move(FAMILY, PERSONAL, schema(FAMILY, "other", 2L), null), "other lineage owner");
        rejects(() -> move(PERSONAL, FAMILY, schema(PERSONAL, "u", Long.MAX_VALUE), null), "overflow revision");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, selection("u", USER, SESSION, new Object(), "A"),
                FAMILY, null, true, null, SPECIAL), "family A-B-A epoch changed");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, selection("u", new Object(), SESSION, EPOCH, "A"),
                FAMILY, null, true, null, SPECIAL), "same uid new account identity");
        for (String key : List.of("refundOf", "loanEvent", "importedRenewal", "duplicateOf", "refNo", "splitMode",
                "sourceKey", "fxRate", "unknownFutureLink", "deletedAt", "deletedByUid", "movedToPrivate", "scopeMoveId",
                "scopeMovedFromKind", "scopeMovedToKind", "scopeFuture", "_scopeReadUid")) {
            rejects(() -> move(PERSONAL, FAMILY, changed(old, key, null), null), "held field " + key);
        }
        for (String key : List.of("type", "accountId", "cardId", "toAccountId", "account", "card", "toAccount")) {
            rejects(() -> move(PERSONAL, FAMILY, changed(old, key, "linked"), null), "linked " + key);
        }
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "familyId", "B"), null), "stale family marker");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "familyId", 0L), null), "malformed family marker");
        check(move(PERSONAL, FAMILY, changed(old, "familyId", ""), null).operation() != null, "blank family marker remains eligible");
        check(move(PERSONAL, FAMILY, changed(old, "familyId", null), null).operation() != null, "null family marker remains eligible");
        check(move(PERSONAL, FAMILY, removed(old, "familyId"), null).operation() != null, "absent family marker remains eligible");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "dueDateMillis", 12L), null), "due date");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "notExpense", true), null), "not expense");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "isDeleted", true), null), "deleted");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "isDeleted", null), null), "malformed deleted marker");
        ScopeMovePlan proof = move(PERSONAL, FAMILY, old, null);
        rejects(() -> proof.writes(proof.eventPath(), false, true, null), "timestamp sentinel required");
        rejects(() -> proof.writes(proof.eventPath(), true, true, STAMP), "event reuse");
        rejects(() -> proof.writes(proof.eventPath(), false, false, STAMP), "event cache cannot prove absence");
        rejects(() -> proof.writes(proof.eventPath() + "x", false, true, STAMP), "wrong event absence path");
        rejects(() -> ScopeMovePlan.firstMove(opened, fresh, CURRENT, FAMILY, null, false, null, SPECIAL), "destination cache cannot prove absence");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "proofPhoto", new byte[]{1}), null), "unsupported blob payload");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "proofPhoto", "synthetic-reference"), null), "linked attachment held");
        check(move(PERSONAL, FAMILY, changed(old, "proofPhoto", null), null).operation() != null, "null attachment remains eligible");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "memberUid", "other"), null), "foreign member attribution held");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "memberUid", ""), null), "nonblank label without own uid held");
        rejects(() -> move(PERSONAL, FAMILY, removed(old, "memberUid"), null), "label-only attribution held");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "memberName", 1L), null), "malformed attribution held");
        check(move(PERSONAL, FAMILY, changed(changed(old, "memberUid", ""), "memberName", ""), null).operation() != null, "blank member attribution remains eligible");
        check(move(PERSONAL, FAMILY, changed(old, "memberName", null), null).operation() != null, "own uid with null name remains eligible");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "notes", Collections.singletonMap("n", null)), null), "unsupported nested payload");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "notes", List.of("a")), null), "unsupported list payload");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "amountInr", null), null), "missing amount");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "amountInr", "10"), null), "string amount");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "isPaid", "true"), null), "string flag");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "dateMillis", 10d), null), "double date");
        rejects(() -> move(PERSONAL, FAMILY, changed(old, "createdAt", "2026-12-21"), null), "unsupported audit timestamp");
        ScopeMovePlan integral = move(PERSONAL, FAMILY, changed(old, "amountInr", 19L), null);
        ScopeMovePlan equivalentDouble = move(PERSONAL, FAMILY, changed(old, "amountInr", 19.0d), null);
        check(!integral.operation().getOperationId().equals(equivalentDouble.operation().getOperationId()), "equivalent double and int distinct");
        ScopeMovePlan.WriteSet intWrites = integral.writes(integral.eventPath(), false, true, STAMP);
        rejects(() -> verify(integral, intWrites.source(), changed(intWrites.destination(), "amountInr", 19.0d), intWrites.event()), "equivalent double change rejected");
        ScopeMovePlan a = move(PERSONAL, FAMILY, old, null);
        ScopeMovePlan b = move(PERSONAL, FAMILY, changed(old, "amountInr", 19L), null);
        check(!a.operation().getOperationId().equals(b.operation().getOperationId()), "numeric payload types bound to operation");
        System.out.println("ScopeMovePlan: " + checks + " checks ALL PASSED");
    }
}
