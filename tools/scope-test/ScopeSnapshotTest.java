package com.familyhub.app.money.scope;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ScopeSnapshotTest {
    private static int checks;
    private static final String FAMILY = "families/A/expenses/id", PERSONAL = "users/u/expenses/id";
    private static final String LINEAGE = "bff448d9-ebc1-43af-9fcb-130098404778";

    private static void check(boolean condition, String name) {
        if (!condition) throw new AssertionError(name);
        checks++;
    }
    private static void rejects(Runnable r, String name) {
        try { r.run(); } catch (IllegalArgumentException expected) { checks++; return; }
        throw new AssertionError(name);
    }
    private static void rejectsMutation(Runnable r, String name) {
        try { r.run(); } catch (UnsupportedOperationException expected) { checks++; return; }
        throw new AssertionError(name);
    }
    private static Map<String, Object> one(Object value) { return Collections.singletonMap("v", value); }
    private static ScopeSnapshot.Read read(String path, String uid, Map<String, ?> map, boolean server) {
        return ScopeSnapshot.fromCommittedSnapshot(path, uid, map, v -> {
            if (v instanceof TestTime) return new ScopeIdentity.Time(((TestTime)v).seconds, ((TestTime)v).nanos);
            if (v instanceof TestBlob) return ((TestBlob)v).bytes.clone();
            throw new IllegalArgumentException("Unsupported");
        }, server);
    }
    private static final class TestTime {
        final long seconds; final int nanos;
        TestTime(long seconds, int nanos) { this.seconds = seconds; this.nanos = nanos; }
    }
    private static final class TestBlob {
        final byte[] bytes;
        TestBlob(byte... bytes) { this.bytes = bytes.clone(); }
    }
    private static Map<String, Object> schema(String kind, String family, String owner, long rev) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("scopeSchema", 1L); m.put("scopeKind", kind); m.put("scopeFamilyId", family);
        m.put("scopePersonalUid", owner); m.put("scopeLineageId", LINEAGE); m.put("scopeRevision", rev);
        m.put("amount", 10L);
        return m;
    }
    private static String fingerprint(ScopeSnapshot.Read r) { return ScopeIdentity.hex(r.fingerprint()); }
    private static String canonical(Map<String, ?> m) { return ScopeIdentity.hex(ScopeIdentity.fingerprint(m)); }
    private static void guard(String key) {
        rejects(() -> ScopeSnapshot.rejectUntrustedScopeFields(Collections.singletonMap(key, null)), "reserved write " + key);
    }
    @SuppressWarnings("unchecked")
    public static void main(String[] args) {
        ScopeSnapshot.Read opened = read(FAMILY, "u", one(42L), false);
        check(opened.path().equals(FAMILY) && opened.documentId().equals("id") && opened.collection().equals("expenses"), "exact path");
        check(opened.kind().equals("family") && opened.familyId().equals("A") && opened.readUid().equals("u"), "path-derived fields");
        check(opened.revision() == null && opened.record().containsKey("_scopeReadRevision"), "legacy null revision");
        check(opened.record().get("_scopeReadFingerprint").equals(canonical(one(42L))), "typed fingerprint decoration");
        check(opened.storageSnapshot().equals(one(42L)), "only trusted storage excludes transient metadata");
        check(!opened.isServerFresh(), "opened not fresh");
        rejectsMutation(() -> opened.record().put("_scopeKind", "personal"), "read handle immutable");
        rejectsMutation(() -> opened.storageSnapshot().put("v", 99L), "storage immutable");
        byte[] digest = opened.fingerprint(); digest[0] ^= 1;
        check(!Arrays.equals(digest, opened.fingerprint()), "defensive fingerprint");
        ScopeSnapshot.Read personal = read(PERSONAL, "u", one(42L), true);
        check(personal.kind().equals("personal") && personal.familyId().isEmpty(), "personal path");
        check(read("families/A/items/id", "u", one(42L), true).collection().equals("items"), "item path");
        rejects(() -> read("users/other/expenses/id", "u", one(42L), true), "other account private path");
        rejects(() -> read("families/A/members/id", "u", one(42L), true), "other collection");
        rejects(() -> read("families/A/expenses/id/extra", "u", one(42L), true), "extra segments");
        rejects(() -> read("families/../expenses/id", "u", one(42L), true), "invalid family segment");
        rejects(() -> read("families/A/expenses/__reserved__", "u", one(42L), true), "reserved id");
        rejects(() -> read(FAMILY, "", one(42L), true), "missing auth");
        rejects(() -> opened.requireCurrent("other", "A"), "account switched");
        rejects(() -> opened.requireCurrent("u", "B"), "family switched");
        opened.requireCurrent("u", "A"); checks++;
        personal.requireCurrent("u", "B"); checks++;
        rejects(() -> opened.requireSameFreshRead(opened, "u", "A"), "cache/opened cannot prove fresh");
        opened.requireSameFreshRead(read(FAMILY, "u", one(42L), true), "u", "A"); checks++;
        rejects(() -> opened.requireSameFreshRead(read(FAMILY, "u", one(43L), true), "u", "A"), "legacy stale edit");
        rejects(() -> opened.requireSameFreshRead(read(PERSONAL, "u", one(42L), true), "u", "A"), "same id different path");
        rejects(() -> opened.requireSameFreshRead(null, "u", "A"), "missing source");
        check(!fingerprint(read(FAMILY, "u", one(42.0), true)).equals(fingerprint(opened)), "integer and double distinct");
        check(fingerprint(read(FAMILY, "u", one(12.34), true)).equals(canonical(one(new ScopeIdentity.Decimal(new BigDecimal(12.34).toPlainString())))), "explicit exact finite binary64 conversion");
        check(!fingerprint(read(FAMILY, "u", one(12.34), true)).equals(canonical(one(new ScopeIdentity.Decimal("12.34")))), "no shortest-decimal ambiguity");
        check(fingerprint(read(FAMILY, "u", one(-0.0), true)).equals(fingerprint(read(FAMILY, "u", one(0.0), true))), "normalized decimal zero");
        rejects(() -> read(FAMILY, "u", one(Double.NaN), true), "NaN");
        rejects(() -> read(FAMILY, "u", one(Double.POSITIVE_INFINITY), true), "infinity");
        rejects(() -> read(FAMILY, "u", one(Double.MIN_VALUE), true), "outside decimal bound");
        rejects(() -> read(FAMILY, "u", one(42), true), "unsupported SDK integer class");
        rejects(() -> read(FAMILY, "u", one(42F), true), "unsupported SDK float class");
        rejects(() -> read(FAMILY, "u", one(new Object()), true), "unsupported sentinel");
        check(fingerprint(read(FAMILY, "u", one(new TestTime(-1, 123456789)), true))
                .equals(canonical(one(new ScopeIdentity.Time(-1, 123456789)))), "timestamp type/nanos");
        check(fingerprint(read(FAMILY, "u", one(new TestBlob((byte)0, (byte)-1)), true))
                .equals(canonical(one(new byte[]{0, -1}))), "blob exact bytes");
        rejects(() -> read(FAMILY, "u", one(new TestTime(0, 1000000000)), true), "bad timestamp");
        Map<String, Object> familySchema = schema("family", "A", "other", 0L);
        ScopeSnapshot.Read opened1 = read(FAMILY, "u", familySchema, false);
        check(opened1.revision() == 0L, "schema 1 family reader may differ lineage owner");
        Map<String, Object> changed = new LinkedHashMap<>(familySchema); changed.put("amount", 11L);
        rejects(() -> opened1.requireSameFreshRead(read(FAMILY, "u", changed, true), "u", "A"), "schema unaware changed amount same revision");
        changed.put("scopeRevision", 1L);
        rejects(() -> opened1.requireSameFreshRead(read(FAMILY, "u", changed, true), "u", "A"), "revision changed");
        rejects(() -> read(FAMILY, "u", schema("family", "B", "other", 0), true), "stored wrong family");
        rejects(() -> read(FAMILY, "u", schema("personal", "", "other", 0), true), "stored wrong kind");
        rejects(() -> read(PERSONAL, "u", schema("personal", "", "other", 0), true), "stored wrong personal lineage owner");
        rejects(() -> read(FAMILY, "u", schema("family", "A", "u", -1), true), "negative revision");
        rejects(() -> read(FAMILY, "u", Collections.singletonMap("scopeRevision", 1L), true), "orphan schema field");
        rejects(() -> read(FAMILY, "u", Collections.singletonMap("_scopeReadUid", "u"), true), "persisted transient forged");
        rejects(() -> read(FAMILY, "u", Collections.singletonMap("_scopeOther", "u"), true), "unknown transient forged");
        for (String key : Arrays.asList("_scopeKind", "_scopeFamilyId", "_scopeReadUid", "_scopeReadRevision",
                "_scopeReadFingerprint", "_scopeUnknown", "scopeSchema", "scopeRevision", "scopeLineageId",
                "scopePersonalUid", "scopeKind", "scopeFamilyId", "scopeMoveId", "scopeMovedAt",
                "scopeMovedToKind", "scopeMovedToFamilyId", "scopeMovedFromKind", "scopeMovedFromFamilyId",
                "scopeRevision.child", "`scopeRevision`")) guard(key);
        ScopeSnapshot.rejectUntrustedScopeFields(Collections.singletonMap("business", Collections.singletonMap("scopeRevision", 3L))); checks++;
        List<Object> inner = new ArrayList<>(); inner.add(1L);
        Map<String, Object> nested = one(inner);
        ScopeSnapshot.Read nestedRead = read(FAMILY, "u", nested, true);
        inner.add(2L);
        check(((List<?>)nestedRead.storageSnapshot().get("v")).size() == 1, "nested snapshot detached");
        rejectsMutation(() -> ((List<Object>)nestedRead.storageSnapshot().get("v")).add(5L), "nested list immutable");
        List<Object> cycle = new ArrayList<>(); cycle.add(cycle);
        rejects(() -> read(FAMILY, "u", one(cycle), true), "bounded recursive adapter");
        rejects(() -> read(FAMILY, "u", one(Collections.nCopies(100001, 1L)), true), "bounded array");
        Map raw = new LinkedHashMap(); raw.put(7L, "bad");
        rejects(() -> read(FAMILY, "u", raw, true), "non-string key");
        rejects(() -> read(FAMILY, "u", one("\uD800"), true), "malformed UTF-8");
        check(fingerprint(read(FAMILY, "u", one(null), true)).equals(canonical(one(null))), "null supported committed data");
        System.out.println("ScopeSnapshot: " + checks + " checks ALL PASSED");
    }
}
