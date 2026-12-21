package com.familyhub.app.money.scope;

import java.util.Collections;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** Pure Phase-A ordinary same-path lifecycle. The repository must supply an
 * authoritative opened/transaction comparison and current selection; rules
 * independently enforce authorization and allowed fields. Never reads or
 * modifies the opposite scope, its tombstone, or a private move event. */
public final class ScopeMovedLiveLifecycle {
    private ScopeMovedLiveLifecycle() {}
    static final Set<String> EDITABLE = Collections.unmodifiableSet(new HashSet<>(Arrays.asList("title", "type", "amountInr", "dateMillis", "category",
            "subcategory", "categoryConfirmed", "merchant", "paymentMethod", "notes", "isPaid", "status",
            "updatedAt", "updatedByUid", "updatedByName")));

    private static void require(boolean condition, String reason) {
        if (!condition) throw new IllegalArgumentException(reason);
    }

    static Map<String, Object> immutablePayload(Map<String, Object> payload) {
        Map<String, Object> result = new LinkedHashMap<>(payload);
        EDITABLE.forEach(result::remove);
        return result;
    }

    private static boolean segment(Object value) {
        if (!(value instanceof String)) return false;
        String id = (String) value;
        return !id.isEmpty() && id.length() <= 128 && !id.contains("/") && id.indexOf(0) < 0 &&
                !id.equals(".") && !id.equals("..") && !(id.startsWith("__") && id.endsWith("__"));
    }

    private static void validate(ScopeSnapshot.Read read, Map<String, Object> row,
                    ScopeMovePlan.CanonicalSpecial special) {
        require("expenses".equals(read.collection()) && read.revision() != null &&
                row.get("scopeMoveId") instanceof String && ((String)row.get("scopeMoveId")).matches("^[0-9a-f]{64}$") &&
                row.get("scopeLineageId") instanceof String && ((String)row.get("scopeLineageId")).matches(
                        "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$") &&
                !row.containsKey("scopeMovedToKind") && !row.containsKey("scopeMovedToFamilyId") &&
                row.get("isDeleted") instanceof Boolean && segment(row.get("scopePersonalUid")),
                "Only an ordinary moved-live transaction may be changed.");
        String owner = (String)row.get("scopePersonalUid"), family;
        if ("personal".equals(read.kind())) {
            require(owner.equals(read.readUid()) && "family".equals(row.get("scopeMovedFromKind")) &&
                    segment(row.get("scopeMovedFromFamilyId")), "Invalid personal move provenance.");
            // Personal remains personal, also after leaving/switching families.
            family = (String)row.get("scopeMovedFromFamilyId");
        } else {
            require("family".equals(read.kind()) && "personal".equals(row.get("scopeMovedFromKind")) &&
                    "".equals(row.get("scopeMovedFromFamilyId")), "Invalid family move provenance.");
            family = read.familyId();
        }
        ScopeMovePlan.timestamp(row.get("scopeMovedAt"), special);
        if (Boolean.TRUE.equals(row.get("isDeleted"))) {
            require(row.get("deletedAt") instanceof Long && (Long)row.get("deletedAt") > 0 &&
                    segment(row.get("deletedByUid")), "Ordinary deletion cannot be verified.");
        } else require(!row.containsKey("deletedAt") && !row.containsKey("deletedByUid"), "Unexpected deletion markers.");
        Map<String, Object> payload = new LinkedHashMap<>(row);
        payload.remove("deletedAt");
        payload.remove("deletedByUid");
        ScopeMovePlan.business(payload, family, owner, special);
    }

    private static Map<String, Object> checked(ScopeSnapshot.Read fresh, ScopeSnapshot.SelectionContext current,
                    ScopeMovePlan.CanonicalSpecial special) {
        require(fresh != null && fresh.isServerFresh(), "Connect and refresh this record.");
        fresh.requireCurrent(current);
        Map<String, Object> row = fresh.storageSnapshot();
        validate(fresh, row, special);
        require(fresh.revision() != Long.MAX_VALUE, "Record revision cannot advance.");
        return new LinkedHashMap<>(row);
    }

    /** Apply only explicit allowed scalar additions/changes/removals. Full
     * replacement preserves every unmodified business and provenance value. */
    public static Map<String, Object> edit(ScopeSnapshot.Read fresh, Map<String, Object> writes,
                    Set<String> removes, ScopeSnapshot.SelectionContext current, ScopeMovePlan.CanonicalSpecial special) {
        Map<String, Object> next = checked(fresh, current, special);
        require(Boolean.FALSE.equals(next.get("isDeleted")) && writes != null && removes != null &&
                EDITABLE.containsAll(writes.keySet()) && EDITABLE.containsAll(removes) &&
                Collections.disjoint(writes.keySet(), removes), "Restore this record or review unsupported changes first.");
        next.putAll(writes);
        removes.forEach(next::remove);
        validate(fresh, next, special);
        if (!next.equals(fresh.storageSnapshot())) next.put("scopeRevision", fresh.revision() + 1L);
        return Collections.unmodifiableMap(next);
    }

    /** Delete or restore the moved-FROM live copy only. Move-TO tombstones
     * are never normal deletion records; the prior move metadata stays intact. */
    public static Map<String, Object> deletion(ScopeSnapshot.Read fresh, boolean delete, long now,
                    ScopeSnapshot.SelectionContext current, ScopeMovePlan.CanonicalSpecial special) {
        Map<String, Object> next = checked(fresh, current, special);
        require(Boolean.valueOf(!delete).equals(next.get("isDeleted")), "Reopen the transaction before changing deletion state.");
        next.put("isDeleted", delete);
        if (delete) {
            require(now > 0, "Invalid deletion time.");
            next.put("deletedAt", now);
            next.put("deletedByUid", fresh.readUid());
        } else {
            next.remove("deletedAt");
            next.remove("deletedByUid");
        }
        next.put("scopeRevision", fresh.revision() + 1L);
        validate(fresh, next, special);
        return Collections.unmodifiableMap(next);
    }
}
