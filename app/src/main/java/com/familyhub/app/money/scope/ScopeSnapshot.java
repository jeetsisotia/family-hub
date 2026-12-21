package com.familyhub.app.money.scope;

import java.math.BigDecimal;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Path-derived Money snapshot provenance. Only the snapshot adapter in this package can
 * construct a Read. Keep this immutable handle beside the form; do not reconstruct it
 * from form values. Firebase rules and a fresh transaction still authorize every write.
 */
public final class ScopeSnapshot {
    private ScopeSnapshot() {}
    private static final int MAX_DEPTH = 32;
    private static final int MAX_NODES = 100_000;
    private static final int MAX_BYTES = 1024 * 1024;
    private static final Set<String> TRANSIENT = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "_scopeKind", "_scopeFamilyId", "_scopeReadUid", "_scopeReadRevision", "_scopeReadFingerprint")));
    private static final Set<String> STORED = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "scopeSchema", "scopeKind", "scopeFamilyId", "scopeRevision", "scopeLineageId",
            "scopePersonalUid", "scopeMoveId", "scopeMovedFromKind", "scopeMovedFromFamilyId",
            "scopeMovedToKind", "scopeMovedToFamilyId", "scopeMovedAt")));

    // Only the Android adapter converts SDK Timestamp / Blob instances. Unknown SDK values
    // must throw, not stringify or use a generic platform Number conversion.
    interface SpecialValue { Object canonical(Object value); }

    private static IllegalArgumentException bad(String reason) {
        return new IllegalArgumentException(reason);
    }

    private static int utf8Length(String value) {
        if (value == null || value.length() > MAX_BYTES) throw bad("Invalid text");
        try {
            return StandardCharsets.UTF_8.newEncoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .encode(CharBuffer.wrap(value)).remaining();
        } catch (CharacterCodingException e) { throw bad("Invalid UTF-8"); }
    }

    private static void requireSegment(String value) {
        if (value == null || value.isEmpty() || value.equals(".") || value.equals("..")
                || (value.startsWith("__") && value.endsWith("__"))
                || value.indexOf('/') >= 0 || value.indexOf(0) >= 0 || utf8Length(value) > 1500) {
            throw bad("Invalid path segment");
        }
    }

    private static void requireUid(String uid) {
        requireSegment(uid);
        if (uid.length() > 128) throw bad("Invalid account");
    }

    private static final class Path {
        final String exact, kind, family, collection, id;
        Path(String exact, String uid) {
            requireUid(uid);
            if (exact == null || exact.length() > 6000) throw bad("Invalid snapshot path");
            String[] parts = exact.split("/", -1);
            if (parts.length != 4 || !(parts[0].equals("users") || parts[0].equals("families"))
                    || !(parts[2].equals("items") || parts[2].equals("expenses")))
                throw bad("Not a Money document path");
            requireSegment(parts[1]); requireSegment(parts[3]);
            boolean personal = parts[0].equals("users");
            if (personal && !parts[1].equals(uid)) throw bad("Private account mismatch");
            this.exact = exact;
            kind = personal ? "personal" : "family";
            family = personal ? "" : parts[1];
            collection = parts[2]; id = parts[3];
        }
    }

    private static final class Budget {
        int nodes, bytes;
        void add(int size, int depth) {
            if (depth > MAX_DEPTH || ++nodes > MAX_NODES || size < 0 || size > MAX_BYTES - bytes)
                throw bad("Snapshot exceeds fingerprint limits");
            bytes += size;
        }
        void content(int size) {
            if (size < 0 || size > MAX_BYTES - bytes) throw bad("Snapshot exceeds fingerprint limits");
            bytes += size;
        }
    }

    private static final class Adapted {
        final Object raw, canonical;
        Adapted(Object raw, Object canonical) { this.raw = raw; this.canonical = canonical; }
    }

    private static Adapted adapt(Object value, SpecialValue special, Budget budget, int depth) {
        budget.add(5, depth);
        if (value == null || value instanceof Boolean || value instanceof Long) return new Adapted(value, value);
        if (value instanceof String) {
            budget.content(utf8Length((String)value));
            return new Adapted(value, value);
        }
        if (value instanceof Double) {
            double number = (Double)value;
            if (!Double.isFinite(number)) throw bad("Non-finite snapshot number");
            // The SDK delivered a binary64, not a decimal string. Preserve its exact
            // represented value without rounding to display cents or a platform-dependent
            // shortest spelling. Extremely small values outside Decimal's 512-char
            // bound fail closed. Integer and double types retain distinct tags.
            String exact = new BigDecimal(number).toPlainString();
            budget.content(exact.length());
            return new Adapted(value, new ScopeIdentity.Decimal(exact));
        }
        if (value instanceof Map<?, ?>) {
            Map<?, ?> map = (Map<?, ?>)value;
            if (map.size() > MAX_NODES) throw bad("Too many snapshot entries");
            Map<String, Object> raw = new LinkedHashMap<>(), canonical = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (!(entry.getKey() instanceof String)) throw bad("Non-string snapshot key");
                String key = (String)entry.getKey();
                budget.add(5, depth + 1);
                budget.content(utf8Length(key));
                if (raw.containsKey(key)) throw bad("Duplicate snapshot key");
                Adapted child = adapt(entry.getValue(), special, budget, depth + 1);
                raw.put(key, child.raw); canonical.put(key, child.canonical);
            }
            return new Adapted(Collections.unmodifiableMap(raw), canonical);
        }
        if (value instanceof List<?>) {
            List<?> input = (List<?>)value;
            if (input.size() > MAX_NODES) throw bad("Too many snapshot entries");
            List<Object> raw = new ArrayList<>(), canonical = new ArrayList<>();
            for (Object childValue : input) {
                Adapted child = adapt(childValue, special, budget, depth + 1);
                raw.add(child.raw); canonical.add(child.canonical);
            }
            return new Adapted(Collections.unmodifiableList(raw), canonical);
        }
        Object typed = special.canonical(value);
        if (typed instanceof byte[]) {
            byte[] bytes = (byte[])typed;
            budget.content(bytes.length);
            return new Adapted(value, bytes.clone());
        }
        if (typed instanceof ScopeIdentity.Time) return new Adapted(value, typed);
        throw bad("Unsupported snapshot value");
    }

    /**
     * Reject reserved root field names and dotted update paths rooted there before merging
     * form/import/AI data. A nested business map with a same-named field is not root
     * provenance. Call before constructing ANY write from untrusted data.
     * This guard is not the business-field allowlist or server authorization.
     */
    public static void rejectUntrustedScopeFields(Map<String, ?> input) {
        if (input == null) throw bad("Missing write payload");
        for (Object rawKey : input.keySet()) {
            if (!(rawKey instanceof String)) throw bad("Non-string write key");
            String key = (String)rawKey;
            // Firestore dotted field-path updates can target the root even when the key
            // isn't an exact reserved field; reject the reserved root rather than strip.
            String root = key.split("\\.", 2)[0];
            // Quoted/escaped field-path syntax is not accepted by this business guard.
            if (key.indexOf('`') >= 0 || key.indexOf('\\') >= 0)
                throw bad("Unsafe field path");
            if (root.startsWith("_scope") || STORED.contains(root))
                throw bad("Scope fields are repository-owned");
        }
    }

    private static Long revision(Map<String, ?> data, Path path) {
        for (String key : data.keySet()) {
            if (key.startsWith("_scope")) throw bad("Transient metadata persisted in snapshot");
        }
        if (!data.containsKey("scopeSchema")) {
            for (String key : STORED) if (data.containsKey(key)) throw bad("Incomplete scope schema");
            return null;
        }
        if (!Long.valueOf(1).equals(data.get("scopeSchema"))
                || !path.kind.equals(data.get("scopeKind")) || !path.family.equals(data.get("scopeFamilyId"))
                || !(data.get("scopeRevision") instanceof Long) || ((Long)data.get("scopeRevision")) < 0
                || !(data.get("scopePersonalUid") instanceof String)
                || !(data.get("scopeLineageId") instanceof String))
            throw bad("Stored scope schema does not match snapshot path");
        String owner = (String)data.get("scopePersonalUid"), lineage = (String)data.get("scopeLineageId");
        requireUid(owner);
        if ("personal".equals(path.kind) && !path.exact.split("/", -1)[1].equals(owner))
            throw bad("Private lineage mismatch");
        try {
            if (!UUID.fromString(lineage).toString().equals(lineage)) throw bad("Invalid scope lineage");
        } catch (IllegalArgumentException invalid) { throw bad("Invalid scope lineage"); }
        return (Long)data.get("scopeRevision");
    }

    /**
     * Immutable repository-owned auth/selection snapshot. Tokens compare by identity,
     * not by equals/hash/string: the repository rotates the session token on every
     * sign-in/out and the selection epoch on every family selection transition,
     * even A -> B -> A or personal -> family -> personal. A blank family is allowed
     * only for an explicitly known solo selection; null/unknown is rejected.
     * Never derive these tokens or intended family from form data.
     */
    public static final class SelectionContext {
        private final String uid, activeFamilyId;
        private final Object authenticatedUser, sessionToken, selectionEpoch;

        SelectionContext(String uid, Object authenticatedUser, Object sessionToken,
                         Object selectionEpoch, String activeFamilyId) {
            requireUid(uid);
            if (authenticatedUser == null || sessionToken == null || selectionEpoch == null)
                throw bad("Missing authenticated selection context");
            if (activeFamilyId == null) throw bad("Missing active family context");
            if (!activeFamilyId.isEmpty()) requireSegment(activeFamilyId);
            this.uid = uid; this.authenticatedUser = authenticatedUser;
            this.sessionToken = sessionToken; this.selectionEpoch = selectionEpoch;
            this.activeFamilyId = activeFamilyId;
        }

        boolean belongsTo(Object user) { return authenticatedUser == user; }

        void requireSame(SelectionContext current) {
            if (current == null || !uid.equals(current.uid)
                    || authenticatedUser != current.authenticatedUser || sessionToken != current.sessionToken)
                throw bad("Your account changed. Reopen this record.");
            if (!activeFamilyId.equals(current.activeFamilyId) || selectionEpoch != current.selectionEpoch)
                throw bad("Your family changed. Reopen this record.");
        }
    }

    /**
     * Immutable trusted read handle. raw storage excludes only adapter-added transients,
     * and is never built from an untrusted form. record() is the read/UI representation.
     */
    public static final class Read {
        private final Path path;
        private final SelectionContext openedContext;
        private final Long revision;
        private final boolean serverFresh;
        private final byte[] fingerprint;
        private final Map<String, Object> storage, record;

        private Read(Path path, SelectionContext openedContext, Long revision, boolean serverFresh, byte[] fingerprint, Map<String, Object> storage) {
            this.path = path; this.openedContext = openedContext; this.revision = revision; this.serverFresh = serverFresh;
            this.fingerprint = fingerprint.clone();
            this.storage = storage;
            if (!Collections.disjoint(storage.keySet(), TRANSIENT)) throw bad("Unexpected transient metadata");
            Map<String, Object> decorated = new LinkedHashMap<>(storage);
            decorated.put("_scopeKind", path.kind);
            decorated.put("_scopeFamilyId", path.family);
            decorated.put("_scopeReadUid", openedContext.uid);
            decorated.put("_scopeReadRevision", revision);
            decorated.put("_scopeReadFingerprint", ScopeIdentity.hex(this.fingerprint));
            this.record = Collections.unmodifiableMap(decorated);
        }
        public String path() { return path.exact; }
        public String kind() { return path.kind; }
        public String familyId() { return path.family; }
        public String collection() { return path.collection; }
        public String documentId() { return path.id; }
        public String readUid() { return openedContext.uid; }
        public Long revision() { return revision; }
        public boolean isServerFresh() { return serverFresh; }
        public byte[] fingerprint() { return fingerprint.clone(); }
        public Map<String, Object> record() { return record; }
        /** Serializer boundary for a trusted snapshot; do not pass untrusted form data here. */
        public Map<String, Object> storageSnapshot() { return storage; }

        /** Evaluate against the live repository-owned selection context, not caller/form strings.
         * This applies to personal records too: their intended family/selection must not drift. */
        public void requireCurrent(SelectionContext current) {
            openedContext.requireSame(current);
            if ("family".equals(path.kind) && !path.family.equals(current.activeFamilyId))
                throw bad("Your family changed. Reopen this record.");
        }

        /** Caller must obtain fresh by an online transaction read and recheck auth/rules.
         * Phase-A schema-unaware edits may retain revision, so compare the full typed
         * persisted snapshot digest, not revision alone. */
        public void requireSameFreshRead(Read fresh, SelectionContext current) {
            requireCurrent(current);
            if (fresh == null) throw bad("Record no longer exists. Reopen this record.");
            fresh.requireCurrent(current);
            if (!fresh.serverFresh) throw bad("Connect and refresh this record.");
            if (!path.exact.equals(fresh.path.exact) || !java.util.Objects.equals(revision, fresh.revision)
                    || !MessageDigest.isEqual(fingerprint, fresh.fingerprint))
                throw bad("This record changed. Reopen this record.");
        }
    }

    @SuppressWarnings("unchecked")
    static Read fromCommittedSnapshot(String exactPath, SelectionContext selection, Map<String, ?> data,
                                      SpecialValue special, boolean serverFresh) {
        if (data == null || special == null || selection == null) throw bad("No committed snapshot or selection");
        Path path = new Path(exactPath, selection.uid);
        if ("family".equals(path.kind) && !path.family.equals(selection.activeFamilyId))
            throw bad("Your family changed. Reopen this record.");
        Adapted adapted = adapt(data, special, new Budget(), 0);
        Map<String, Object> storage = (Map<String, Object>)adapted.raw;
        Long revision = revision(storage, path);
        byte[] fingerprint = ScopeIdentity.fingerprint((Map<String, Object>)adapted.canonical);
        return new Read(path, selection, revision, serverFresh, fingerprint, storage);
    }
}
