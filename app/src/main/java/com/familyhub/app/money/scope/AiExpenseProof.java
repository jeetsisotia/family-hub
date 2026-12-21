package com.familyhub.app.money.scope;

import java.util.HashMap;
import java.util.Map;

/** Exact, typed proof for an AI-created expense. The receipt holds no raw financial fields. */
public final class AiExpenseProof {
    private AiExpenseProof() {}
    public static final String NONCE = "aiCreationNonce";
    public static final String RECEIPTS = "ai_expense_creations";
    private static final String CREATED = "created-v1";
    private static final String UNDONE = "undone-v1";

    public static void requireAttempt(String attempt, String id) {
        require(attempt != null && attempt.matches("[a-f0-9]{32}") &&
                ("ai" + attempt.substring(0, 24)).equals(id));
    }

    /** Nest the payload so even scope metadata keys are included in the exact proof. */
    public static String proof(String uid, String path, String attempt, Map<String, ?> payload) {
        return digest(uid, path, attempt, payload, false);
    }

    private static String digest(String uid, String path, String attempt, Map<String, ?> payload, boolean reversal) {
        String[] p = path.split("/", -1);
        require(p.length == 4 && "expenses".equals(p[2]) && !uid.isEmpty() &&
                (("users".equals(p[0]) && uid.equals(p[1])) ||
                        ("families".equals(p[0]) && !p[1].isEmpty())));
        requireAttempt(attempt, p[3]);
        if (reversal && "users".equals(p[0])) require(payload == null);
        else require(payload != null && attempt.equals(payload.get(NONCE)) &&
                uid.equals(payload.get("memberUid")) && Boolean.valueOf(reversal).equals(payload.get("isDeleted")));
        Map<String, Object> canonical = new HashMap<>();
        if (payload != null) for (Map.Entry<String, ?> field : payload.entrySet()) {
            Object value = field.getValue();
            // AI creation writes only scalars. Encode the exact finite double bits, keeping
            // the Firestore integer and double types distinct. Any later complex field fails closed.
            if (value instanceof Double) {
                double number = (Double) value;
                require(Double.isFinite(number));
                value = java.nio.ByteBuffer.allocate(8).putLong(Double.doubleToRawLongBits(number)).array();
            } else {
                require(value == null || value instanceof String || value instanceof Boolean ||
                        value instanceof Long || value instanceof Integer);
            }
            canonical.put(field.getKey(), value);
        }
        Map<String, Object> envelope = new HashMap<>();
        envelope.put("domain", reversal ? "SARAH_AI_EXPENSE_REVERSAL_V1" : "SARAH_AI_EXPENSE_CREATION_V1");
        envelope.put("uid", uid);
        envelope.put("path", path);
        envelope.put("attempt", attempt);
        envelope.put("payload", payload == null ? null : canonical);
        return ScopeIdentity.hex(ScopeIdentity.fingerprint(envelope));
    }

    public static Map<String, Object> receipt(String proof) {
        require(proof != null && proof.matches("[a-f0-9]{64}"));
        Map<String, Object> receipt = new HashMap<>();
        receipt.put("proof", proof);
        receipt.put("state", CREATED);
        return receipt;
    }

    public static Map<String, Object> reversedReceipt(String proof, String uid, String path,
                                                      String attempt, Map<String, ?> after) {
        Map<String, Object> receipt = receipt(proof);
        receipt.put("state", UNDONE);
        receipt.put("reversedProof", digest(uid, path, attempt, after, true));
        return receipt;
    }

    /** Only absent expense + absent receipt may create. An exact replay is a no-op. */
    public static boolean shouldCreate(Map<String, ?> receipt, Map<String, ?> current,
                                       String uid, String path, String attempt, String expectedProof) {
        receipt(expectedProof); // Validate even on a fresh creation.
        if (receipt == null && current == null) return true;
        requireUndo(receipt, current, uid, path, attempt, expectedProof);
        return false;
    }

    /** No legacy/path-only, changed, deleted, moved, or already-undone record can be reversed. */
    public static void requireUndo(Map<String, ?> receipt, Map<String, ?> current,
                                   String uid, String path, String attempt, String expectedProof) {
        require(receipt != null && receipt.equals(receipt(expectedProof)) &&
                current != null && expectedProof.equals(proof(uid, path, attempt, current)));
    }

    /** An acknowledgement-lost Undo is an exact no-op; restored/replaced records are not deleted again. */
    public static boolean shouldUndo(Map<String, ?> receipt, Map<String, ?> current,
                                     String uid, String path, String attempt, String expectedProof) {
        if (receipt != null && UNDONE.equals(receipt.get("state"))) {
            require(receipt.equals(reversedReceipt(expectedProof, uid, path, attempt, current)));
            return false;
        }
        requireUndo(receipt, current, uid, path, attempt, expectedProof);
        return true;
    }

    private static void require(boolean ok) {
        if (!ok) throw new IllegalStateException("The AI transaction changed or its original creation cannot be verified. Review it in Money.");
    }
}
