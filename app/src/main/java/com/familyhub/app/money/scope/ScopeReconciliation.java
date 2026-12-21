package com.familyhub.app.money.scope;

import java.util.*;

/**
 * Read-only reconciliation candidates from one current account's server scan.
 * This class never reads Firebase or authorizes access or repair. The trusted
 * caller must validate membership, permissions, and session before and after
 * fetching each collection and before displaying the report. A covered path
 * means a complete, successful server query, including deleted documents.
 */
public final class ScopeReconciliation {
    private ScopeReconciliation() {}
    public enum Kind { SAME_ID, SAME_LINEAGE, BUSINESS_MATCH, MISSING_PAIR, INCONSISTENT_PAIR, UNVERIFIED_PAIR, MALFORMED }
    public static final class Finding {
        public final Kind kind;
        public final List<String> paths;
        private Finding(Kind kind, Collection<String> paths) {
            this.kind = kind;
            this.paths = Collections.unmodifiableList(new ArrayList<>(new TreeSet<>(paths)));
        }
    }
    public static final class Report {
        public final List<Finding> findings;
        /** False means one or more required collections could not be fully scanned. */
        public final boolean complete;
        private Report(List<Finding> findings, boolean complete) {
            this.findings = Collections.unmodifiableList(new ArrayList<>(findings));
            this.complete = complete;
        }
    }
    private static boolean segment(String s) {
        return s != null && !s.isEmpty() && s.length() <= 1500 && !s.equals(".") && !s.equals("..")
                && !s.contains("/") && s.indexOf(0) < 0 && !(s.startsWith("__") && s.endsWith("__"));
    }
    private static String root(String path) { return path.substring(0, path.lastIndexOf('/')); }
    private static String id(String path) { return path.substring(path.lastIndexOf('/') + 1); }
    private static boolean owned(String path, String uid) { return path.startsWith("users/" + uid + "/"); }
    private static boolean validRoot(String path, String uid, Set<String> families) {
        if (path == null) return false;
        String[] p = path.split("/", -1);
        return p.length == 3 && ("expenses".equals(p[2]) || "items".equals(p[2]))
                && (("users".equals(p[0]) && uid.equals(p[1]))
                || ("families".equals(p[0]) && families.contains(p[1])));
    }
    private static boolean positiveRevision(Object o) { return o instanceof Long && (Long)o >= 0; }
    private static boolean string(Object o) { return o instanceof String && !((String)o).isEmpty(); }
    private static boolean has(Map<String, ?> m, String... keys) {
        for (String k : keys) if (m.containsKey(k)) return true;
        return false;
    }
    private static String counterpart(String path, String uid, Map<String, ?> row, boolean source) {
        String prefix = source ? "scopeMovedTo" : "scopeMovedFrom";
        Object kind = row.get(prefix + "Kind"), family = row.get(prefix + "FamilyId");
        if (owned(path, uid)) {
            if (!"family".equals(kind) || !(family instanceof String) || !segment((String)family)) return null;
            return "families/" + family + "/" + root(path).substring(root(path).lastIndexOf('/') + 1) + "/" + id(path);
        }
        if (!"personal".equals(kind) || !"".equals(family)) return null;
        // Never construct another member's private path.
        return "users/" + uid + "/" + root(path).substring(root(path).lastIndexOf('/') + 1) + "/" + id(path);
    }
    private static boolean schemaPath(String path, String uid, Map<String, ?> row) {
        String family = owned(path, uid) ? "" : path.split("/", -1)[1];
        return Long.valueOf(1).equals(row.get("scopeSchema"))
                && (family.isEmpty() ? "personal" : "family").equals(row.get("scopeKind"))
                && family.equals(row.get("scopeFamilyId"))
                && positiveRevision(row.get("scopeRevision"))
                && row.get("scopeLineageId") instanceof String
                && ((String)row.get("scopeLineageId")).matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
                && row.get("scopePersonalUid") instanceof String && segment((String)row.get("scopePersonalUid"))
                && ((String)row.get("scopePersonalUid")).length() <= 128
                && (!family.isEmpty() || uid.equals(row.get("scopePersonalUid")));
    }
    private static boolean moveShape(String path, String uid, Map<String, ?> row, boolean source) {
        if (!schemaPath(path, uid, row) || !(row.get("scopeMoveId") instanceof String)
                || !((String)row.get("scopeMoveId")).matches("[0-9a-f]{64}") || row.get("scopeMovedAt") == null)
            return false;
        boolean from = has(row, "scopeMovedFromKind", "scopeMovedFromFamilyId");
        boolean to = has(row, "scopeMovedToKind", "scopeMovedToFamilyId");
        return source ? to && !from && Boolean.TRUE.equals(row.get("isDeleted")) : from && !to;
    }
    private static boolean pairMatches(String path, String other, String uid,
                                       Map<String, ?> a, Map<String, ?> b, boolean aSource) {
        if (!moveShape(other, uid, b, !aSource) || !path.equals(counterpart(other, uid, b, !aSource)))
            return false;
        for (String k : Arrays.asList("scopeMoveId", "scopeLineageId", "scopePersonalUid", "scopeMovedAt"))
            if (!Objects.equals(a.get(k), b.get(k))) return false;
        long ar = (Long)a.get("scopeRevision"), br = (Long)b.get("scopeRevision");
        // Ordinary moved-live edits may advance revision while the tombstone stays frozen.
        return aSource ? br >= ar : ar >= br;
    }
    private static List<Object> businessKey(String path, Map<String, ?> row) {
        // Only exact comparable expense/income keys are candidates, never proof of duplication.
        if (!root(path).endsWith("/expenses")) return null;
        Object type = row.get("type"), date = row.get("dateMillis"), amount = row.get("amountInr");
        Object title = row.get("title"), merchant = row.get("merchant");
        if (!("EXPENSE".equals(type) || "INCOME".equals(type)) || !(date instanceof Long)
                || !(amount instanceof Long || (amount instanceof Double && Double.isFinite((Double)amount)))
                || !string(title) || !string(merchant)) return null;
        return Arrays.asList(type, date, amount, title, merchant);
    }
    private static void add(Map<List<Object>, List<String>> index, List<Object> key, String path) {
        index.computeIfAbsent(key, ignored -> new ArrayList<>()).add(path);
    }
    private static void grouped(List<Finding> out, Map<List<Object>, List<String>> index, Kind kind) {
        for (List<String> paths : index.values()) {
            Set<String> roots = new HashSet<>();
            for (String path : paths) roots.add(root(path));
            if (roots.size() > 1) out.add(new Finding(kind, paths));
        }
    }
    /**
     * Scan only explicitly authorized families and complete collections.
     * Missing coverage is never treated as proof of absence. Inputs must be
     * server snapshots, not UI maps; no private event proof or recovery action
     * is minted here. Reports contain only paths already present in the scan.
     */
    public static Report scan(String uid, Set<String> families, Set<String> covered,
                              Map<String, ? extends Map<String, ?>> records) {
        if (!segment(uid) || uid.length() > 128 || families == null || covered == null || records == null)
            throw new IllegalArgumentException("Invalid scan");
        Set<String> required = new HashSet<>(Arrays.asList("users/" + uid + "/expenses", "users/" + uid + "/items"));
        for (String f : families) {
            if (!segment(f)) throw new IllegalArgumentException("Invalid family");
            required.add("families/" + f + "/expenses"); required.add("families/" + f + "/items");
        }
        for (String r : covered) if (!validRoot(r, uid, families)) throw new IllegalArgumentException("Invalid coverage");
        for (String p : records.keySet()) {
            if (p == null || p.lastIndexOf('/') < 0 || !segment(id(p)) || !covered.contains(root(p))
                    || records.get(p) == null) throw new IllegalArgumentException("Record outside scan");
        }
        List<Finding> out = new ArrayList<>();
        Set<List<String>> reportedPairs = new HashSet<>();
        Map<List<Object>, List<String>> ids = new LinkedHashMap<>(), business = new LinkedHashMap<>(), lineages = new LinkedHashMap<>();
        for (String path : new TreeSet<>(records.keySet())) {
            Map<String, ?> row = records.get(path);
            boolean move = has(row, "scopeMoveId", "scopeMovedFromKind", "scopeMovedFromFamilyId",
                    "scopeMovedToKind", "scopeMovedToFamilyId", "scopeMovedAt");
            boolean anySchema = has(row, "scopeSchema", "scopeKind", "scopeFamilyId", "scopeRevision",
                    "scopeLineageId", "scopePersonalUid");
            boolean deleted = Boolean.TRUE.equals(row.get("isDeleted"));
            if ((anySchema && !schemaPath(path, uid, row)) || (row.containsKey("isDeleted")
                    && !(row.get("isDeleted") instanceof Boolean))) {
                out.add(new Finding(Kind.MALFORMED, Arrays.asList(path))); continue;
            }
            if (move) {
                boolean source = has(row, "scopeMovedToKind", "scopeMovedToFamilyId");
                if (!moveShape(path, uid, row, source)) {
                    out.add(new Finding(Kind.MALFORMED, Arrays.asList(path))); continue;
                }
                if (!uid.equals(row.get("scopePersonalUid"))) {
                    out.add(new Finding(Kind.UNVERIFIED_PAIR, Arrays.asList(path)));
                } else {
                    String other = counterpart(path, uid, row, source);
                    if (other == null) out.add(new Finding(Kind.MALFORMED, Arrays.asList(path)));
                    else if (!covered.contains(root(other))) out.add(new Finding(Kind.UNVERIFIED_PAIR, Arrays.asList(path)));
                    else if (!records.containsKey(other)) out.add(new Finding(Kind.MISSING_PAIR, Arrays.asList(path)));
                    else if (!pairMatches(path, other, uid, row, records.get(other), source)) {
                        List<String> pair = new ArrayList<>(new TreeSet<>(Arrays.asList(path, other)));
                        if (reportedPairs.add(pair)) out.add(new Finding(Kind.INCONSISTENT_PAIR, pair));
                    }
                }
            }
            if (!deleted) {
                add(ids, Arrays.asList(root(path).substring(root(path).lastIndexOf('/') + 1), id(path)), path);
                if (anySchema) add(lineages, Arrays.asList(row.get("scopePersonalUid"), row.get("scopeLineageId")), path);
                List<Object> key = businessKey(path, row);
                if (key != null) add(business, key, path);
            }
        }
        grouped(out, ids, Kind.SAME_ID); grouped(out, lineages, Kind.SAME_LINEAGE); grouped(out, business, Kind.BUSINESS_MATCH);
        return new Report(out, covered.containsAll(required));
    }
}
