package com.familyhub.app.money.scope;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ScopeIdentityTest {
    private static int checks;
    private static final String SOURCE = "users/u/expenses/id|x", DEST = "families/f/expenses/id|x";
    private static final String EMPTY = "c87d13de80a97d6dfb9611b41f6cefdb729dfc33bb101e5a0795ffcc09327916";
    private static final String MIXED = "25db5460e7ce4f5b19e175f2dcbb96b1b2ecc6f4d051f404142868dae3110c9c";
    private static final String FORWARD = "256489a0d4910401853fa34e90268f339566af720b7a9c52551e331e81269270";
    private static final String REVERSE = "68ad144959c41a6f576ea6e542130f4399e767f1c5c2e7588e129f1fb4fbdd23";

    private static void check(boolean test, String message) {
        checks++;
        if (!test) throw new AssertionError(message);
    }
    private static void rejects(Runnable r, String message) {
        try { r.run(); } catch (IllegalArgumentException expected) { checks++; return; }
        throw new AssertionError(message);
    }
    private static String hash(Map<String, ?> value) {
        return ScopeIdentity.hex(ScopeIdentity.fingerprint(value));
    }
    private static Map<String, Object> one(Object value) {
        return Collections.singletonMap("value", value);
    }
    private static String id(Long revision, byte[] legacy, byte[] payload) {
        return ScopeIdentity.operationId("u", SOURCE, DEST, revision, legacy, payload);
    }
    public static void main(String[] args) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("\uD800\uDC00", 8L); v.put("\uE000", 7L);
        v.put("nested", Collections.singletonMap("_scopeReadUid", "business"));
        v.put("z", Arrays.asList(null, true, false, -1L, "a|b", new byte[]{0, (byte)255}, new ScopeIdentity.Time(-1, 123456789)));
        v.put("a", new ScopeIdentity.Decimal("12.3400"));
        byte[] empty = ScopeIdentity.fingerprint(Collections.emptyMap()), mixed = ScopeIdentity.fingerprint(v);
        check(ScopeIdentity.hex(empty).equals(EMPTY), "empty golden");
        check(ScopeIdentity.hex(mixed).equals(MIXED), "mixed golden");
        check(ScopeIdentity.hex(ScopeIdentity.payloadBytes(Collections.emptyMap())).equals("080000000400000000"), "empty bytes");
        check(ScopeIdentity.hex(ScopeIdentity.payloadBytes(v)).equals("08000000bd00000005050000000161040000000531322e333405000000066e6573746564080000002300000001050000000d5f73636f7065526561645569640500000008627573696e65737305000000017a0900000040000000070000000000020000000001000000000300000008ffffffffffffffff0500000003617c62070000000200ff060000000cffffffffffffffff075bcd150500000003ee8080030000000800000000000000070500000004f090808003000000080000000000000008"), "mixed bytes");
        check(id(7L, null, mixed).equals(FORWARD), "forward golden");
        check(ScopeIdentity.operationId("u", DEST, SOURCE, null, empty, mixed).equals(REVERSE), "reverse golden");
        check(id(7L, null, mixed).equals(id(7L, null, mixed)), "retry stable");
        check(!id(8L, null, mixed).equals(FORWARD), "revision changes identity");
        check(!id(7L, null, empty).equals(FORWARD), "payload changes identity");
        check(!id(null, mixed, mixed).equals(FORWARD), "legacy version distinct");
        check(!ScopeIdentity.operationId("u", DEST, SOURCE, 7L, null, mixed).equals(FORWARD), "direction distinct");
        check(!ScopeIdentity.operationId("u", "users/u/expenses/id", "families/f|x/expenses/id", 7L, null, mixed).equals(FORWARD), "delimiter distinct");
        Map<String, Object> reordered = new LinkedHashMap<>();
        List<String> keys = new ArrayList<>(v.keySet()); Collections.reverse(keys);
        for (String key : keys) reordered.put(key, v.get(key));
        check(hash(reordered).equals(MIXED), "map order irrelevant");
        for (String key : Arrays.asList("_scopeKind", "_scopeFamilyId", "_scopeReadUid", "_scopeReadRevision", "_scopeReadFingerprint")) reordered.put(key, new Object());
        check(hash(reordered).equals(MIXED), "known root transient keys excluded");
        reordered.put("nested", Collections.singletonMap("_scopeReadUid", "changed"));
        check(!hash(reordered).equals(MIXED), "nested ordinary map keys not excluded");
        check(hash(one(new ScopeIdentity.Decimal("1.000"))).equals(hash(one(new ScopeIdentity.Decimal("1")))), "normalized decimals");
        check(hash(one(new ScopeIdentity.Decimal("-0.00"))).equals(hash(one(new ScopeIdentity.Decimal("0")))), "decimal negative zero");
        check(!hash(one(1L)).equals(hash(one(new ScopeIdentity.Decimal("1")))), "integer vs decimal");
        check(!hash(one("1")).equals(hash(one(new ScopeIdentity.Decimal("1")))), "string vs decimal");
        check(!hash(one(false)).equals(hash(one(null))), "boolean vs null");
        check(!hash(one(new byte[]{65})).equals(hash(one("A"))), "bytes vs string");
        check(!hash(one(Arrays.asList("ab", "c"))).equals(hash(one(Arrays.asList("a", "bc")))), "length boundaries");
        check(!hash(one(Arrays.asList(1, 2))).equals(hash(one(Arrays.asList(2, 1)))), "list order");
        check(!hash(one(new ScopeIdentity.Time(0, 1))).equals(hash(one(new ScopeIdentity.Time(0, 2)))), "nanos retained");
        check(hash(one(Integer.MIN_VALUE)).equals(hash(one((long)Integer.MIN_VALUE))), "integer width normalized");
        check(!hash(one(Long.MIN_VALUE)).equals(hash(one(Long.MAX_VALUE))), "integer limits");
        rejects(() -> hash(one(1.0)), "raw float");
        rejects(() -> hash(one(Double.NaN)), "nonfinite float");
        rejects(() -> hash(one(new Object())), "unsupported sentinel");
        rejects(() -> hash(one(Collections.singletonMap(1, "bad"))), "non-string key");
        rejects(() -> hash(Collections.singletonMap("_scopeUnknown", true)), "unknown transient");
        rejects(() -> hash(one("\uD800")), "unpaired surrogate");
        rejects(() -> new ScopeIdentity.Decimal("1e5"), "exponents must be normalized by adapter");
        rejects(() -> new ScopeIdentity.Decimal("02"), "invalid decimal");
        rejects(() -> new ScopeIdentity.Time(0, 1000000000), "bad nanos");
        rejects(() -> new ScopeIdentity.Time(Long.MAX_VALUE, 0), "bad seconds");
        rejects(() -> id(-1L, null, mixed), "negative revision");
        rejects(() -> id(null, null, mixed), "missing source version");
        rejects(() -> id(0L, empty, mixed), "ambiguous version");
        rejects(() -> id(0L, null, new byte[31]), "bad payload digest");
        rejects(() -> id(null, new byte[31], mixed), "bad legacy digest");
        rejects(() -> ScopeIdentity.operationId("u", "users/v/expenses/id|x", DEST, 7L, null, mixed), "other private owner");
        rejects(() -> ScopeIdentity.operationId("u", SOURCE, "families/f/items/id|x", 7L, null, mixed), "different collection");
        rejects(() -> ScopeIdentity.operationId("u", SOURCE, "families/f/expenses/other", 7L, null, mixed), "different id");
        rejects(() -> ScopeIdentity.operationId("u", SOURCE, "families/f/extra/expenses/id|x", 7L, null, mixed), "injected path");
        rejects(() -> ScopeIdentity.operationId("u", SOURCE, "families/../expenses/id|x", 7L, null, mixed), "invalid family segment");
        rejects(() -> ScopeIdentity.operationId("u", SOURCE, "families/__reserved__/expenses/id|x", 7L, null, mixed), "reserved segment");
        rejects(() -> ScopeIdentity.operationId("u", SOURCE, SOURCE, 7L, null, mixed), "same scope");
        rejects(() -> hash(one(new byte[1024 * 1024 + 1])), "byte cap");
        rejects(() -> hash(one(Collections.nCopies(100001, 1))), "node cap");
        List<Object> cycle = new ArrayList<>(); cycle.add(cycle);
        rejects(() -> hash(one(cycle)), "cycle depth cap");
        check(v.size() == 5 && ((List<?>)v.get("z")).size() == 7, "no mutation");
        System.out.println("ScopeIdentity: " + checks + " checks ALL PASSED");
    }
}
