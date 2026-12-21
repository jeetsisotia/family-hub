package com.familyhub.app.money.scope;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Standalone JVM regression; no Android/Firebase runtime or real credentials. */
public final class ScopeMoveJournalTest {
    private static int checks;
    private static final String UID = "u", SOURCE = "users/u/expenses/id|x", DEST = "families/f/expenses/id|x";
    private static final byte[] SOURCE_HASH = ScopeIdentity.fingerprint(Collections.singletonMap("amount", 7L));
    private static final byte[] PAYLOAD = ScopeIdentity.fingerprint(Collections.singletonMap("amount", 8L));

    private static void check(boolean value, String label) {
        checks++;
        if (!value) throw new AssertionError(label);
    }

    private static void rejects(Runnable action, String label) {
        try {
            action.run();
        } catch (IllegalStateException | IllegalArgumentException expected) {
            checks++;
            return;
        }
        throw new AssertionError(label);
    }

    private static ScopePendingOperation op(String id) {
        return new ScopePendingOperation(UID, "users/u/expenses/" + id,
                "families/f/expenses/" + id, 1, 7L, SOURCE_HASH, PAYLOAD);
    }

    private static final class FakeAuth implements ScopeMoveJournalCore.Auth {
        ScopeMoveJournalCore.Session user;
        @Override public ScopeMoveJournalCore.Session current() { return user; }
    }

    /** Distinguishes SharedPreferences memory from durable state after a failed commit. */
    private static final class FakeStorage implements ScopeMoveJournalCore.Storage {
        Map<String, String> memory = new HashMap<>(), disk = new HashMap<>();
        int reads, saves;
        boolean fail, readFailure, writeFailure;
        Runnable afterRead = () -> {};
        Runnable afterWrite = () -> {};
        @Override public String load(String uid) {
            reads++;
            if (readFailure) throw new IllegalStateException("Synthetic corrupt store");
            String result = memory.get(uid);
            afterRead.run();
            return result;
        }
        @Override public boolean saveDurable(String uid, String value) {
            saves++;
            if (writeFailure) throw new IllegalStateException("Synthetic storage error");
            memory.put(uid, value);
            if (!fail) disk.put(uid, value);
            afterWrite.run();
            return !fail;
        }
        void restart() { memory = new HashMap<>(disk); }
    }

    private static String pack(byte[] value) { return Base64.getEncoder().encodeToString(value); }
    private static byte[] unpack(String value) { return Base64.getDecoder().decode(value); }

    public static void main(String[] args) {
        ScopePendingOperation operation = op("id|x");
        check(operation.getOperationId().equals(ScopeIdentity.operationId(UID, SOURCE, DEST, 7L, null, PAYLOAD)),
                "canonical identity");
        ScopePendingOperation legacy = new ScopePendingOperation(UID, SOURCE, DEST, 0, null, SOURCE_HASH, PAYLOAD);
        check(legacy.getOperationId().equals(ScopeIdentity.operationId(UID, SOURCE, DEST, null, SOURCE_HASH, PAYLOAD)),
                "legacy version tagged");
        check(!legacy.getOperationId().equals(operation.getOperationId()), "legacy distinct");
        byte[] mutableSource = SOURCE_HASH.clone(), mutablePayload = PAYLOAD.clone();
        ScopePendingOperation copy = new ScopePendingOperation(UID, SOURCE, DEST, 1, 7L, mutableSource, mutablePayload);
        mutableSource[0] ^= 1; mutablePayload[0] ^= 1;
        copy.getSourceFingerprint()[0] ^= 1; copy.getPayloadFingerprint()[0] ^= 1;
        check(copy.equals(operation), "defensive digest copying");
        check(copy.hashCode() == operation.hashCode(), "metadata hash consistent");
        check(copy.toString().equals("ScopePendingOperation"), "diagnostic string has no metadata");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 2, 7L, SOURCE_HASH, PAYLOAD), "unknown source schema");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 0, 7L, SOURCE_HASH, PAYLOAD), "legacy revision forbidden");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 1, null, SOURCE_HASH, PAYLOAD), "missing modern revision");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 1, -1L, SOURCE_HASH, PAYLOAD), "negative revision");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 1, Long.MAX_VALUE, SOURCE_HASH, PAYLOAD), "revision overflow");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 1, 7L, new byte[31], PAYLOAD), "source digest");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 1, 7L, SOURCE_HASH, new byte[31]), "payload digest");
        rejects(() -> new ScopePendingOperation("v", SOURCE, DEST, 1, 7L, SOURCE_HASH, PAYLOAD), "other account");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, "families/f/items/id|x", 1, 7L, SOURCE_HASH, PAYLOAD), "different collection");

        String encoded = ScopeMoveJournalCore.encode(UID, Collections.singletonList(operation));
        check(ScopeMoveJournalCore.decode(UID, encoded).equals(Collections.singletonList(operation)), "modern round trip");
        check(ScopeMoveJournalCore.decode(UID, ScopeMoveJournalCore.encode(UID, Collections.singletonList(legacy)))
                .equals(Collections.singletonList(legacy)), "legacy round trip");
        check(ScopeMoveJournalCore.decode(UID, ScopeMoveJournalCore.encode(UID, Collections.emptyList())).isEmpty(), "empty format");
        check(ScopeMoveJournalCore.encode(UID, ScopeMoveJournalCore.decode(UID, encoded)).equals(encoded), "stable serialization");
        rejects(() -> ScopeMoveJournalCore.decode("v", encoded), "wrong partition");
        rejects(() -> ScopeMoveJournalCore.decode(UID, ""), "empty string is not absent");
        rejects(() -> ScopeMoveJournalCore.decode(UID, "!not-base64"), "invalid base64");
        rejects(() -> ScopeMoveJournalCore.decode(UID, "A".repeat(ScopeMoveJournalCore.MAX_BYTES * 2)), "oversize input");
        rejects(() -> ScopeMoveJournalCore.decode(UID, encoded.substring(0, encoded.length() - 1)), "truncated encoding");
        byte[] original = unpack(encoded);
        byte[] altered = original.clone(); altered[3] = 3;
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(altered)), "unknown journal version");
        byte[] huge = original.clone(); ByteBuffer.wrap(huge).putInt(4, Integer.MAX_VALUE);
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(huge)), "oversized count");
        byte[] negative = original.clone(); ByteBuffer.wrap(negative).putInt(4, -1);
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(negative)), "negative count");
        byte[] badLength = original.clone(); ByteBuffer.wrap(badLength).putInt(8, Integer.MAX_VALUE);
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(badLength)), "oversized text length");
        byte[] invalidUtf = original.clone(); invalidUtf[12] = (byte)0xff;
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(invalidUtf)), "invalid UTF-8");
        byte[] wrongId = original.clone(); wrongId[wrongId.length - 1] ^= 1;
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(wrongId)), "stored identity mismatch");
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(Arrays.copyOf(original, original.length + 1))), "trailing bytes");
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(Arrays.copyOf(original, original.length - 1))), "truncated field");
        byte[] duplicate = Arrays.copyOf(original, 2 * original.length - 8);
        System.arraycopy(original, 8, duplicate, original.length, original.length - 8);
        ByteBuffer.wrap(duplicate).putInt(4, 2);
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(duplicate)), "duplicate metadata in decoded journal");
        rejects(() -> ScopeMoveJournalCore.encode(UID, Arrays.asList(operation, operation)), "duplicate on encode");

        // First-move-only format is still v1. A mixed reverse journal explicitly
        // preserves the historical event ID across restart, without business data.
        check(ByteBuffer.wrap(original).getInt() == 1, "existing first move wire format retained");
        String priorId = "b".repeat(64);
        ScopePendingOperation reverse = new ScopePendingOperation(UID, "families/f/expenses/reverse", "users/u/expenses/reverse",
                1, 8L, SOURCE_HASH, PAYLOAD, priorId);
        ScopePendingOperation noPrior = new ScopePendingOperation(UID, reverse.getSourcePath(), reverse.getDestinationPath(),
                1, 8L, SOURCE_HASH, PAYLOAD);
        check(reverse.getOperationId().equals(noPrior.getOperationId()) && !reverse.equals(noPrior), "prior metadata is exact equality, not canonical identity change");
        check(priorId.equals(reverse.getPriorMoveId()) && operation.getPriorMoveId() == null, "optional prior metadata");
        String mixed = ScopeMoveJournalCore.encode(UID, Arrays.asList(operation, reverse));
        check(ByteBuffer.wrap(unpack(mixed)).getInt() == 2, "reverse wire format");
        check(ScopeMoveJournalCore.decode(UID, mixed).equals(Arrays.asList(operation, reverse)), "mixed v2 exact roundtrip");
        check(ScopeMoveJournalCore.encode(UID, ScopeMoveJournalCore.decode(UID, mixed)).equals(mixed), "stable v2 encoding");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 0, null, SOURCE_HASH, PAYLOAD, priorId), "legacy cannot reverse");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 1, 7L, SOURCE_HASH, PAYLOAD, "bad"), "malformed prior ID");
        rejects(() -> new ScopePendingOperation(UID, SOURCE, DEST, 1, 7L, SOURCE_HASH, PAYLOAD, operation.getOperationId()), "new event cannot be prior");
        byte[] invalidMarker = unpack(mixed);
        // Header + first v1 entry minus its length-prefixed 64-byte operation ID;
        // the new v2 marker appears immediately before that field.
        invalidMarker[original.length - 68] = 2;
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(invalidMarker)), "malformed v2 previous marker");
        byte[] v2Truncated = unpack(mixed);
        rejects(() -> ScopeMoveJournalCore.decode(UID, pack(Arrays.copyOf(v2Truncated, v2Truncated.length - 69))), "truncated reverse event identity");

        FakeAuth auth = new FakeAuth();
        FakeStorage storage = new FakeStorage();
        ScopeMoveJournalCore core = new ScopeMoveJournalCore(auth, storage);
        Object token = new Object();
        ScopeMoveJournalCore.Session u = new ScopeMoveJournalCore.Session(UID, token);
        ScopeMoveJournalCore.Session otherUid = new ScopeMoveJournalCore.Session("v", new Object());
        ScopeMoveJournalCore.Session newU = new ScopeMoveJournalCore.Session(UID, new Object());
        auth.user = u;
        check(core.pending(u).isEmpty(), "absent journal");
        check(core.prepare(u, operation).equals(operation.getOperationId()), "durable prepare returns identity");
        check(storage.saves == 1 && storage.disk.containsKey(UID), "durable slot saved");
        storage.restart();
        check(core.pending(u).equals(Collections.singletonList(operation)), "survives process restart");
        check(core.prepare(u, copy).equals(operation.getOperationId()) && storage.saves == 2,
                "idempotent retry recommits");
        check(core.pending(u).size() == 1, "retry no duplicate");
        ScopePendingOperation conflictFp = new ScopePendingOperation(UID, SOURCE, DEST, 1, 7L, PAYLOAD, PAYLOAD);
        check(conflictFp.getOperationId().equals(operation.getOperationId()), "same identity but changed source fingerprint");
        rejects(() -> core.prepare(u, conflictFp), "same identity changed fingerprint forbidden");
        ScopePendingOperation overlap = new ScopePendingOperation(UID, DEST, SOURCE, 1, 8L, SOURCE_HASH, PAYLOAD);
        rejects(() -> core.prepare(u, overlap), "reverse blocked until reconciliation");
        ScopePendingOperation changedIntent = new ScopePendingOperation(UID, SOURCE, DEST, 1, 7L, SOURCE_HASH, SOURCE_HASH);
        rejects(() -> core.prepare(u, changedIntent), "different intent blocked on same paths");
        check(storage.saves == 2, "conflicts did not rewrite");
        core.prepare(u, op("other"));
        check(core.pending(u).size() == 2, "disjoint operations retained");

        FakeStorage reverseStorage = new FakeStorage();
        ScopeMoveJournalCore reverseCore = new ScopeMoveJournalCore(auth, reverseStorage);
        reverseCore.prepare(u, operation);
        reverseCore.prepare(u, reverse);
        reverseStorage.restart();
        check(reverseCore.pending(u).equals(Arrays.asList(operation, reverse)), "v2 reverse survives process restart");
        rejects(() -> reverseCore.prepare(u, noPrior), "missing prior cannot reuse reverse operation ID");
        ScopePendingOperation wrongPrior = new ScopePendingOperation(UID, reverse.getSourcePath(), reverse.getDestinationPath(),
                1, 8L, SOURCE_HASH, PAYLOAD, "c".repeat(64));
        rejects(() -> reverseCore.prepare(u, wrongPrior), "different prior event cannot reuse reverse ID");

        auth.user = null;
        int readsBefore = storage.reads;
        rejects(() -> core.pending(u), "signed-out pending denied");
        rejects(() -> core.prepare(u, op("third")), "signed-out prepare denied");
        check(storage.reads == readsBefore, "signed-out no storage reads");
        auth.user = otherUid;
        check(core.pending(otherUid).isEmpty(), "other uid separate empty partition");
        rejects(() -> core.pending(u), "other uid cannot read");
        rejects(() -> core.prepare(otherUid, operation), "other uid cannot write");
        ScopePendingOperation v = new ScopePendingOperation("v", "users/v/expenses/id|x", DEST, 1, 7L, SOURCE_HASH, PAYLOAD);
        core.prepare(otherUid, v);
        check(core.pending(otherUid).equals(Collections.singletonList(v)), "other uid own metadata");
        auth.user = newU;
        rejects(() -> core.pending(u), "same uid replacement locks earlier auth instance");
        rejects(() -> core.prepare(u, op("third")), "same uid replacement denies prepare");
        check(core.pending(newU).size() == 2, "same uid new authorized session resumes entries");
        auth.user = u;
        storage.afterRead = () -> auth.user = otherUid;
        rejects(() -> core.pending(u), "switched account during read");
        storage.afterRead = () -> {};
        auth.user = u;
        storage.afterRead = () -> auth.user = newU;
        rejects(() -> core.prepare(u, op("third")), "same uid replacement during read");
        storage.afterRead = () -> {};
        auth.user = u;
        storage.afterWrite = () -> auth.user = otherUid;
        rejects(() -> core.prepare(u, op("third")), "changed account after durable write cannot return success");
        storage.afterWrite = () -> {};
        auth.user = newU;
        check(core.pending(newU).size() == 3, "interrupted account switch retains pending metadata");

        FakeStorage failStorage = new FakeStorage();
        ScopeMoveJournalCore failCore = new ScopeMoveJournalCore(auth, failStorage);
        failStorage.fail = true;
        rejects(() -> failCore.prepare(newU, operation), "commit failure aborts");
        check(failStorage.disk.isEmpty() && failStorage.memory.containsKey(UID), "memory not durability");
        rejects(() -> failCore.prepare(newU, operation), "cached retry cannot bypass durable failure");
        check(failStorage.saves == 2, "failed retries attempted durability");
        failStorage.fail = false;
        check(failCore.prepare(newU, operation).equals(operation.getOperationId()), "later durable retry");
        failStorage.restart();
        check(failCore.pending(newU).size() == 1, "only durable commit survives restart");
        failStorage.writeFailure = true;
        rejects(() -> failCore.prepare(newU, op("third")), "storage write exception");
        failStorage.writeFailure = false;
        failStorage.readFailure = true;
        int savesBefore = failStorage.saves;
        rejects(() -> failCore.prepare(newU, op("third")), "read/decrypt failure");
        check(failStorage.saves == savesBefore, "read failure no overwrite");
        failStorage.readFailure = false;
        failStorage.memory.put(UID, "broken");
        rejects(() -> failCore.prepare(newU, op("third")), "corruption prevents write");
        check(failStorage.memory.get(UID).equals("broken") && failStorage.saves == savesBefore,
                "corrupt entry retained");

        List<ScopePendingOperation> full = new ArrayList<>();
        for (int i = 0; i < ScopeMoveJournalCore.MAX_PENDING; i++) full.add(op("row" + i));
        failStorage.memory.put(UID, ScopeMoveJournalCore.encode(UID, full));
        check(failCore.pending(newU).size() == ScopeMoveJournalCore.MAX_PENDING, "bounded full journal");
        rejects(() -> failCore.prepare(newU, op("too-many")), "full journal fails closed");
        check(failStorage.saves == savesBefore, "full journal not overwritten");
        check(failCore.prepare(newU, full.get(0)).equals(full.get(0).getOperationId()), "full journal retry allowed");
        try {
            failCore.pending(newU).clear();
            throw new AssertionError("mutable list");
        } catch (UnsupportedOperationException expected) { checks++; }
        check(failCore.pending(newU).size() == ScopeMoveJournalCore.MAX_PENDING, "pending list immutable");
        System.out.println("ScopeMoveJournal: " + checks + " checks ALL PASSED");
    }
}
