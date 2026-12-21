package com.familyhub.app.money.scope;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Injectable journal logic. Storage must be account-partitioned, authenticated encryption
 * and a synchronous durable commit. Android supplies these via KeyVault.
 *
 * There is no arbitrary clear/discard method. Completion requires evidence of the
 * committed reciprocal documents and immutable server move event.
 * A successful prepare does not authorize a Firestore write; callers still check the
 * authenticated account, family, membership and exact server snapshot in the transaction.
 */
public final class ScopeMoveJournalCore {
    static final int MAX_PENDING = 32;
    static final int MAX_BYTES = 256 * 1024;
    private static final int MAX_PACKED = ((MAX_BYTES + 2) / 3) * 4;
    private static final int MAX_PATH_BYTES = 6100;
    private static final int MAX_UID_BYTES = 512;
    private static final int FIRST_MOVE_WIRE_VERSION = 1;
    private static final int REVERSE_WIRE_VERSION = 2;
    private final Auth auth;
    private final Storage storage;
    private final CompletionRecovery recovery;

    /**
     * Process-local, account-partitioned recovery of the prior metadata if a completion
     * write fails after mutating the preference cache. Android shares this across its
     * core instances under its process-wide lock. No metadata is exposed to the UI.
     */
    static final class CompletionRecovery {
        private final Map<String, String> original = new HashMap<>();
    }

    public interface Auth {
        /** Null when signed out. Identity token must be the actual current auth-user instance. */
        Session current();
    }

    public interface CurrentSelection {
        /** Trusted live account/family context, not the proof's captured selection. */
        ScopeSnapshot.SelectionContext current();
    }

    public interface Storage {
        /** Null only for an absent slot; read/decryption failures must throw. */
        String load(String uid);
        /** False means not durably saved, even if the in-memory cache changed. */
        boolean saveDurable(String uid, String encryptedStoragePlaintext);
    }

    public static final class Session {
        private final String uid;
        private final Object token;
        public Session(String uid, Object token) {
            if (uid == null || uid.isEmpty() || uid.length() > 128 || token == null)
                throw new IllegalArgumentException("Invalid account session");
            this.uid = uid;
            this.token = token;
        }
    }

    public ScopeMoveJournalCore(Auth auth, Storage storage) {
        this(auth, storage, new CompletionRecovery());
    }

    ScopeMoveJournalCore(Auth auth, Storage storage, CompletionRecovery recovery) {
        this.auth = Objects.requireNonNull(auth);
        this.storage = Objects.requireNonNull(storage);
        this.recovery = Objects.requireNonNull(recovery);
    }

    private void requireCurrent(Session expected) {
        Session current = auth.current();
        if (expected == null || current == null || !expected.uid.equals(current.uid) ||
                expected.token != current.token)
            throw new IllegalStateException("Account changed; reopen the operation");
    }

    private List<ScopePendingOperation> load(Session expected) {
        requireCurrent(expected);
        restoreFailedCompletion(expected);
        String packed;
        try {
            packed = storage.load(expected.uid);
        } catch (RuntimeException e) {
            // Do not propagate storage or parse exceptions containing private metadata.
            throw new IllegalStateException("Pending journal unavailable");
        }
        requireCurrent(expected);
        return packed == null ? Collections.emptyList() : decode(expected.uid, packed);
    }

    private void restoreFailedCompletion(Session expected) {
        String original = recovery.original.get(expected.uid);
        if (original == null) return;
        // A failed commit may still have modified the preferences' in-memory state.
        // Do not accept any further reads/prepares/completions for this account until
        // the last full pre-completion journal is durably restored.
        requireCurrent(expected);
        boolean restored;
        try {
            restored = storage.saveDurable(expected.uid, original);
        } catch (RuntimeException e) {
            throw new IllegalStateException("Pending journal recovery unavailable");
        }
        if (!restored)
            throw new IllegalStateException("Pending journal recovery unavailable");
        recovery.original.remove(expected.uid);
        requireCurrent(expected);
    }

    /** Account-bound metadata for online reconciliation only; never returns business payload. */
    public synchronized List<ScopePendingOperation> pending(Session expected) {
        List<ScopePendingOperation> entries = load(expected);
        requireCurrent(expected);
        return Collections.unmodifiableList(entries);
    }

    /**
     * Persist before attempting any transaction. A byte-identical retry is permitted but
     * recommits the full journal: Android SharedPreferences.commit() may return false
     * after updating memory, which would otherwise look like an already durable retry.
     */
    public synchronized String prepare(Session expected, ScopePendingOperation operation) {
        requireCurrent(expected);
        if (operation == null || !expected.uid.equals(operation.getUid()))
            throw new IllegalArgumentException("Pending operation account mismatch");
        List<ScopePendingOperation> entries = new ArrayList<>(load(expected));
        boolean found = false;
        for (ScopePendingOperation entry : entries) {
            if (entry.getOperationId().equals(operation.getOperationId())) {
                if (!entry.equals(operation))
                    throw new IllegalStateException("Conflicting pending operation");
                found = true;
            } else if (entry.overlaps(operation)) {
                // Unknown-commit reconciliation comes before moving either exact path again.
                throw new IllegalStateException("Resolve the earlier pending move first");
            }
        }
        if (!found) {
            if (entries.size() >= MAX_PENDING)
                throw new IllegalStateException("Pending journal full");
            entries.add(operation);
        }
        String packed = encode(expected.uid, entries);
        requireCurrent(expected);
        boolean committed;
        try {
            committed = storage.saveDurable(expected.uid, packed);
        } catch (RuntimeException e) {
            throw new IllegalStateException("Pending journal could not be saved");
        }
        if (!committed)
            throw new IllegalStateException("Pending journal could not be saved");
        requireCurrent(expected);
        return operation.getOperationId();
    }

    /**
     * Complete exactly one durably prepared first or reverse move after full, online verification.
     * The proof is bound to both the exact immutable operation and the captured actual
     * auth-user instance, and cannot be claimed twice. Not an ID-based delete API.
     */
    public synchronized void completeVerified(Session expected, ScopeMovePlan.VerifiedCommit proof,
                                               CurrentSelection selection) {
        requireCurrent(expected);
        if (proof == null || selection == null)
            throw new IllegalArgumentException("Verified move proof and live selection required");
        proof.requireSelection(selection.current());
        ScopePendingOperation operation = proof.claimForCompletion(expected.uid, expected.token);
        List<ScopePendingOperation> entries = new ArrayList<>(load(expected));
        int matched = entries.indexOf(operation);
        if (matched < 0) throw new IllegalStateException("Verified move is not pending");
        String original = encode(expected.uid, entries);
        entries.remove(matched);
        String completed = encode(expected.uid, entries);
        proof.requireSelection(selection.current());
        requireCurrent(expected);
        recovery.original.put(expected.uid, original);
        boolean committed;
        try {
            committed = storage.saveDurable(expected.uid, completed);
        } catch (RuntimeException e) {
            committed = false;
        }
        if (!committed) {
            // Best effort immediately; if it fails (including an auth change),
            // keep recovery blocked for a later, authenticated durable restoration.
            try {
                restoreFailedCompletion(expected);
            } catch (RuntimeException ignored) { }
            throw new IllegalStateException("Pending journal completion could not be saved");
        }
        recovery.original.remove(expected.uid);
        requireCurrent(expected);
        proof.requireSelection(selection.current());
        requireCurrent(expected);
    }

    private static void text(DataOutputStream out, String value, int cap) throws IOException {
        byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
        if (bytes.length == 0 || bytes.length > cap)
            throw new IllegalArgumentException("Invalid pending journal text");
        out.writeInt(bytes.length);
        out.write(bytes);
    }

    private static String text(DataInputStream in, int cap) throws IOException {
        int size = in.readInt();
        if (size <= 0 || size > cap || size > in.available())
            throw new IllegalArgumentException("Invalid pending journal text");
        byte[] bytes = new byte[size];
        in.readFully(bytes);
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            throw new IllegalArgumentException("Invalid pending journal text");
        }
    }

    private static byte[] digest(DataInputStream in) throws IOException {
        byte[] bytes = new byte[32];
        in.readFully(bytes);
        return bytes;
    }

    private static void validateEntry(String uid, List<ScopePendingOperation> previous, ScopePendingOperation op) {
        if (!uid.equals(op.getUid()))
            throw new IllegalArgumentException("Invalid pending journal account");
        for (ScopePendingOperation entry : previous) {
            if (entry.getOperationId().equals(op.getOperationId()) || entry.overlaps(op))
                throw new IllegalArgumentException("Duplicate or overlapping pending journal entry");
        }
    }

    static String encode(String uid, List<ScopePendingOperation> entries) {
        if (entries.size() > MAX_PENDING) throw new IllegalArgumentException("Pending journal too large");
        try {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            DataOutputStream out = new DataOutputStream(buffer);
            // Keep the existing encoding for first-move-only journals. A newer
            // journal includes just a prior event ID, never a business record.
            boolean reverse = false;
            for (ScopePendingOperation op : entries) reverse |= op.getPriorMoveId() != null;
            out.writeInt(reverse ? REVERSE_WIRE_VERSION : FIRST_MOVE_WIRE_VERSION);
            out.writeInt(entries.size());
            List<ScopePendingOperation> previous = new ArrayList<>();
            for (ScopePendingOperation op : entries) {
                validateEntry(uid, previous, op);
                previous.add(op);
                text(out, op.getUid(), MAX_UID_BYTES);
                text(out, op.getSourcePath(), MAX_PATH_BYTES);
                text(out, op.getDestinationPath(), MAX_PATH_BYTES);
                out.writeInt(op.getSourceSchema());
                if (op.getSourceRevision() != null) out.writeLong(op.getSourceRevision());
                out.write(op.getSourceFingerprint());
                out.write(op.getPayloadFingerprint());
                if (reverse) {
                    out.writeByte(op.getPriorMoveId() == null ? 0 : 1);
                    if (op.getPriorMoveId() != null) text(out, op.getPriorMoveId(), 64);
                }
                text(out, op.getOperationId(), 64);
                if (buffer.size() > MAX_BYTES)
                    throw new IllegalArgumentException("Pending journal too large");
            }
            return Base64.getEncoder().encodeToString(buffer.toByteArray());
        } catch (IOException e) {
            throw new IllegalStateException("Pending journal unavailable");
        }
    }

    static List<ScopePendingOperation> decode(String expectedUid, String packed) {
        // Bound before allocating bytes; authenticated storage can still contain an invalid old format.
        if (packed == null || packed.isEmpty() || packed.length() > MAX_PACKED)
            throw new IllegalStateException("Pending journal is corrupt or unsupported");
        try {
            byte[] bytes = Base64.getDecoder().decode(packed);
            if (bytes.length > MAX_BYTES || !Base64.getEncoder().encodeToString(bytes).equals(packed))
                throw new IllegalArgumentException("Invalid pending journal");
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(bytes));
            int version = in.readInt();
            if (version != FIRST_MOVE_WIRE_VERSION && version != REVERSE_WIRE_VERSION)
                throw new IllegalArgumentException("Unknown journal version");
            int count = in.readInt();
            if (count < 0 || count > MAX_PENDING) throw new IllegalArgumentException("Invalid journal count");
            List<ScopePendingOperation> entries = new ArrayList<>(count);
            boolean hasReverse = false;
            for (int i = 0; i < count; i++) {
                String uid = text(in, MAX_UID_BYTES);
                String source = text(in, MAX_PATH_BYTES);
                String destination = text(in, MAX_PATH_BYTES);
                int schema = in.readInt();
                if (schema != 0 && schema != 1)
                    throw new IllegalArgumentException("Unsupported source schema");
                Long revision = schema == 1 ? in.readLong() : null;
                byte[] sourceDigest = digest(in), payloadDigest = digest(in);
                String prior = null;
                if (version == REVERSE_WIRE_VERSION) {
                    int marker = in.readUnsignedByte();
                    if (marker != 0 && marker != 1) throw new IllegalArgumentException("Invalid previous move marker");
                    if (marker == 1) prior = text(in, 64);
                    hasReverse |= prior != null;
                }
                ScopePendingOperation op = new ScopePendingOperation(uid, source, destination, schema, revision,
                        sourceDigest, payloadDigest, prior);
                String id = text(in, 64);
                if (!op.getOperationId().equals(id))
                    throw new IllegalArgumentException("Invalid pending operation identity");
                validateEntry(expectedUid, entries, op);
                entries.add(op);
            }
            if (in.available() != 0 || (version == REVERSE_WIRE_VERSION && !hasReverse))
                throw new IllegalArgumentException("Invalid journal format");
            return entries;
        } catch (IOException | IllegalArgumentException e) {
            // Invalid data is never treated as an absent/empty journal or overwritten.
            throw new IllegalStateException("Pending journal is corrupt or unsupported");
        }
    }
}
