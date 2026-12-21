package com.familyhub.app.money.scope;

import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * Pure MNY-SCOPE-2 canonical identity codec. No Firebase, persistence or authorization.
 * Only repository adapters may supply canonical values derived from authoritative snapshots.
 * Wire format: one-byte tag, unsigned 32-bit BE body length, body. Containers have a
 * 32-bit BE element count followed by child frames; map keys are string frames sorted by
 * unsigned UTF-8 bytes. All integers are signed 64-bit BE. Timestamp body is 8+4 bytes.
 * Version 1 tags: null=0, false=1, true=2, integer=3, decimal=4, string=5,
 * timestamp=6, bytes=7, map=8, list=9; operation-only revision=10, legacy=11,
 * domain=12, direction=13, schema=14. Operation is eight frames, in the order documented
 * by operationId. No raw platform Number, sentinel, or map-key coercion.
 */
public final class ScopeIdentity {
    private ScopeIdentity() {}
    private static final int MAX_BYTES = 1024 * 1024;
    private static final int MAX_NODES = 100_000;
    private static final int MAX_DEPTH = 32;
    private static final String DOMAIN = "SARAH_SCOPE_MOVE_V1";
    private static final List<String> TRANSIENT = Arrays.asList(
            "_scopeKind", "_scopeFamilyId", "_scopeReadUid", "_scopeReadRevision", "_scopeReadFingerprint");

    /** Explicit wire decimal; adapters must not silently turn binary floats into decimal strings. */
    public static final class Decimal {
        private final String plain;
        public Decimal(String value) {
            if (value == null || value.length() > 512 ||
                    !value.matches("-?(0|[1-9][0-9]*)(\\.[0-9]+)?")) throw bad("Invalid decimal");
            BigDecimal d = new BigDecimal(value);
            plain = d.signum() == 0 ? "0" : d.stripTrailingZeros().toPlainString();
        }
    }

    /** Explicit Firestore timestamp representation, retaining nanoseconds. */
    public static final class Time {
        private final long seconds;
        private final int nanos;
        public Time(long seconds, int nanos) {
            if (seconds < -62135596800L || seconds > 253402300799L || nanos < 0 || nanos > 999999999)
                throw bad("Invalid timestamp");
            this.seconds = seconds;
            this.nanos = nanos;
        }
    }

    private static IllegalArgumentException bad(String reason) {
        return new IllegalArgumentException(reason);
    }

    private static byte[] utf8(String value) {
        if (value == null || value.length() > MAX_BYTES) throw bad("Invalid string");
        try {
            ByteBuffer buf = StandardCharsets.UTF_8.newEncoder()
                    .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                    .encode(CharBuffer.wrap(value));
            if (buf.remaining() > MAX_BYTES) throw bad("String too large");
            byte[] out = new byte[buf.remaining()];
            buf.get(out);
            return out;
        } catch (CharacterCodingException e) {
            throw bad("Invalid UTF-8");
        }
    }

    private static int compare(byte[] a, byte[] b) {
        for (int i = 0; i < Math.min(a.length, b.length); i++) {
            int delta = (a[i] & 255) - (b[i] & 255);
            if (delta != 0) return delta;
        }
        return Integer.compare(a.length, b.length);
    }

    private static final class Writer {
        private byte[] buf = new byte[256];
        private int size, nodes;
        void room(int count) {
            if (count < 0 || count > MAX_BYTES - size) throw bad("Encoding too large");
            int needed = size + count;
            if (needed > buf.length) buf = Arrays.copyOf(buf, Math.min(MAX_BYTES, Math.max(needed, buf.length * 2)));
        }
        void octet(int n) { room(1); buf[size++] = (byte) n; }
        void raw(byte[] data) { room(data.length); System.arraycopy(data, 0, buf, size, data.length); size += data.length; }
        void i32(int n) { for (int shift = 24; shift >= 0; shift -= 8) octet(n >>> shift); }
        void i64(long n) { for (int shift = 56; shift >= 0; shift -= 8) octet((int)(n >>> shift)); }
        int start(int tag) {
            if (++nodes > MAX_NODES) throw bad("Too many values");
            octet(tag); int lengthAt = size; i32(0); return lengthAt;
        }
        void end(int at) {
            int length = size - at - 4;
            for (int i = 0; i < 4; i++) buf[at + i] = (byte)(length >>> (24 - i * 8));
        }
        void frame(int tag, byte[] data) { int at = start(tag); raw(data); end(at); }
        void number(int tag, long n) { int at = start(tag); i64(n); end(at); }
        byte[] bytes() { return Arrays.copyOf(buf, size); }
    }

    private static final class Key {
        final byte[] bytes;
        final Object value;
        Key(byte[] bytes, Object value) { this.bytes = bytes; this.value = value; }
    }

    private static void encode(Writer w, Object value, int depth, boolean root) {
        if (depth > MAX_DEPTH) throw bad("Too deeply nested");
        if (value == null) w.frame(0, new byte[0]);
        else if (value instanceof Boolean) w.frame((Boolean)value ? 2 : 1, new byte[0]);
        else if (value instanceof Byte || value instanceof Short || value instanceof Integer || value instanceof Long)
            w.number(3, ((Number)value).longValue());
        else if (value instanceof Decimal) w.frame(4, utf8(((Decimal)value).plain));
        else if (value instanceof String) w.frame(5, utf8((String)value));
        else if (value instanceof Time) {
            Time t = (Time)value; int at = w.start(6); w.i64(t.seconds); w.i32(t.nanos); w.end(at);
        } else if (value instanceof byte[]) w.frame(7, (byte[])value);
        else if (value instanceof Map<?, ?>) {
            Map<?, ?> map = (Map<?, ?>)value;
            if (map.size() > MAX_NODES) throw bad("Too many map entries");
            ArrayList<Key> keys = new ArrayList<>();
            int keyBytes = 0;
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (!(entry.getKey() instanceof String)) throw bad("Non-string map key");
                String key = (String)entry.getKey();
                if (root && TRANSIENT.contains(key)) continue;
                if (root && key.startsWith("_scope")) throw bad("Unknown transient scope key");
                byte[] bytes = utf8(key);
                if (bytes.length > MAX_BYTES - keyBytes) throw bad("Map keys too large");
                keyBytes += bytes.length;
                keys.add(new Key(bytes, entry.getValue()));
            }
            keys.sort((a,b) -> compare(a.bytes,b.bytes));
            int at = w.start(8); w.i32(keys.size());
            byte[] last = null;
            for (Key key : keys) {
                if (last != null && compare(last, key.bytes) == 0) throw bad("Duplicate map key");
                w.frame(5, key.bytes); encode(w, key.value, depth + 1, false); last = key.bytes;
            }
            w.end(at);
        } else if (value instanceof List<?>) {
            List<?> list = (List<?>)value;
            if (list.size() > MAX_NODES) throw bad("Too many list entries");
            int at = w.start(9); w.i32(list.size());
            for (Object child : list) encode(w, child, depth + 1, false);
            w.end(at);
        } else throw bad("Unsupported canonical value");
    }

    /** Canonical bytes of business payload. Only known transient metadata at the root is excluded. */
    public static byte[] payloadBytes(Map<String, ?> payload) {
        if (payload == null) throw bad("Missing payload");
        Writer w = new Writer();
        encode(w, payload, 0, true);
        return w.bytes();
    }

    public static byte[] fingerprint(Map<String, ?> payload) {
        return sha256(payloadBytes(payload));
    }

    private static boolean validSegment(String segment) {
        return !segment.isEmpty() && !segment.equals(".") && !segment.equals("..") &&
                !(segment.startsWith("__") && segment.endsWith("__")) && segment.indexOf('/') < 0 && segment.indexOf(0) < 0 &&
                utf8(segment).length <= 1500;
    }

    private static String[] path(String path) {
        if (path == null || path.length() > 6000) throw bad("Invalid document path");
        String[] p = path.split("/", -1);
        if (p.length != 4 || !(p[0].equals("users") || p[0].equals("families")) ||
                !(p[2].equals("expenses") || p[2].equals("items")) ||
                !validSegment(p[1]) || !validSegment(p[3])) throw bad("Invalid document path");
        return p;
    }

    /**
     * An operation consists of domain, uid, source, destination, revision OR legacy fingerprint,
     * payload fingerprint, schema=1, direction (1 personal->family, 2 family->personal).
     * Fingerprints must be SHA-256 of the canonical payload, caller supplies fresh source revision.
     * This is identity only: callers and rules must separately authorize paths and all writes.
     */
    public static String operationId(String uid, String source, String destination,
                                     Long revision, byte[] legacyFingerprint, byte[] payloadFingerprint) {
        if (uid == null || !validSegment(uid) || uid.length() > 128) throw bad("Invalid uid");
        String[] s = path(source), d = path(destination);
        if (s[0].equals(d[0]) || !s[2].equals(d[2]) || !s[3].equals(d[3])) throw bad("Invalid move paths");
        String[] personal = s[0].equals("users") ? s : d;
        if (!personal[1].equals(uid)) throw bad("Private path mismatch");
        if ((revision == null) == (legacyFingerprint == null)) throw bad("Choose one source version");
        if (revision != null && revision < 0) throw bad("Invalid revision");
        requireDigest(payloadFingerprint);
        if (legacyFingerprint != null) requireDigest(legacyFingerprint);
        Writer w = new Writer();
        w.frame(12, utf8(DOMAIN)); w.frame(5, utf8(uid)); w.frame(5, utf8(source)); w.frame(5, utf8(destination));
        if (revision != null) w.number(10, revision); else w.frame(11, legacyFingerprint);
        w.frame(7, payloadFingerprint); w.number(14, 1); w.number(13, s[0].equals("users") ? 1 : 2);
        return hex(sha256(w.bytes()));
    }

    private static void requireDigest(byte[] bytes) {
        if (bytes == null || bytes.length != 32) throw bad("Invalid SHA-256 digest");
    }

    private static byte[] sha256(byte[] bytes) {
        try { return MessageDigest.getInstance("SHA-256").digest(bytes); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException("SHA-256 unavailable", ex); }
    }

    public static String hex(byte[] bytes) {
        char[] out = new char[bytes.length * 2];
        String chars = "0123456789abcdef";
        for (int i = 0; i < bytes.length; i++) {
            int b = bytes[i] & 255;
            out[i * 2] = chars.charAt(b >>> 4);
            out[i * 2 + 1] = chars.charAt(b & 15);
        }
        return new String(out);
    }
}
