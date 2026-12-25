import com.familyhub.app.money.scope.AiExpenseProof;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

public final class AiExpenseProofTest {
    private static int passed;
    private static final String UID = "alice", ATTEMPT = "abcdef0123456789abcdef0123456789";
    private static final String ID = "ai" + ATTEMPT.substring(0, 24);
    private static final String PERSONAL = "users/" + UID + "/expenses/" + ID;
    private static final String FAMILY = "families/home/expenses/" + ID;

    private static Map<String,Object> payload() {
        Map<String,Object> data = new LinkedHashMap<>();
        data.put("memberUid", UID);
        data.put("isDeleted", false);
        data.put("type", "EXPENSE");
        data.put("amountInr", 123.45);
        data.put("title", "AI expense");
        data.put("createdAt", 42L);
        data.put(AiExpenseProof.NONCE, ATTEMPT);
        return data;
    }
    private static Map<String,Object> change(Map<String,Object> data, String key, Object value) {
        Map<String,Object> copy = new HashMap<>(data);
        copy.put(key, value);
        return copy;
    }
    private static void yes(boolean result, String name) {
        if (!result) throw new AssertionError(name);
        passed++;
    }
    private static void reject(Runnable f, String name) {
        try { f.run(); } catch (IllegalArgumentException | IllegalStateException e) { passed++; return; }
        throw new AssertionError("accepted " + name);
    }
    public static void main(String[] args) {
        Map<String,Object> data = payload();
        String proof = AiExpenseProof.proof(UID, PERSONAL, ATTEMPT, data);
        Map<String,Object> receipt = AiExpenseProof.receipt(proof);
        Map<String,Object> undone = AiExpenseProof.reversedReceipt(proof, UID, PERSONAL, ATTEMPT, null);
        yes(proof.matches("[a-f0-9]{64}"), "proof is opaque digest");
        yes(receipt.size() == 2 && receipt.containsKey("proof") && receipt.containsKey("state"), "receipt minimal");
        yes(proof.equals(AiExpenseProof.proof(UID, PERSONAL, ATTEMPT, new HashMap<>(data))), "ordering stable");
        yes(AiExpenseProof.shouldCreate(null, null, UID, PERSONAL, ATTEMPT, proof), "fresh");
        yes(!AiExpenseProof.shouldCreate(receipt, data, UID, PERSONAL, ATTEMPT, proof), "replay no-op");
        AiExpenseProof.requireUndo(receipt, data, UID, PERSONAL, ATTEMPT, proof); passed++;
        String familyProof = AiExpenseProof.proof(UID, FAMILY, ATTEMPT, data);
        yes(!familyProof.equals(proof), "family bound");
        AiExpenseProof.requireUndo(AiExpenseProof.receipt(familyProof), data, UID, FAMILY, ATTEMPT, familyProof); passed++;
        reject(() -> AiExpenseProof.requireUndo(receipt, data, UID, FAMILY, ATTEMPT, proof), "scope move");
        reject(() -> AiExpenseProof.requireUndo(receipt, data, "bob", PERSONAL, ATTEMPT, proof), "other account");
        reject(() -> AiExpenseProof.requireUndo(receipt, data, UID, "families/other/expenses/" + ID, ATTEMPT, proof), "other family");
        reject(() -> AiExpenseProof.requireUndo(receipt, data, UID, PERSONAL, ATTEMPT, familyProof), "wrong card proof");
        reject(() -> AiExpenseProof.requireUndo(null, data, UID, PERSONAL, ATTEMPT, proof), "legacy");
        reject(() -> AiExpenseProof.shouldCreate(null, data, UID, PERSONAL, ATTEMPT, proof), "collision");
        reject(() -> AiExpenseProof.shouldCreate(receipt, null, UID, PERSONAL, ATTEMPT, proof), "deleted by older client");
        reject(() -> AiExpenseProof.shouldCreate(undone, null, UID, PERSONAL, ATTEMPT, proof), "delayed retry after private undo");
        reject(() -> AiExpenseProof.shouldCreate(undone, data, UID, PERSONAL, ATTEMPT, proof), "restored after undo");
        reject(() -> AiExpenseProof.requireUndo(undone, data, UID, PERSONAL, ATTEMPT, proof), "repeat undo with restored record");
        yes(AiExpenseProof.shouldUndo(receipt, data, UID, PERSONAL, ATTEMPT, proof), "initial undo");
        yes(!AiExpenseProof.shouldUndo(undone, null, UID, PERSONAL, ATTEMPT, proof), "private lost ack");
        reject(() -> AiExpenseProof.shouldUndo(undone, data, UID, PERSONAL, ATTEMPT, proof), "private replacement");
        reject(() -> AiExpenseProof.shouldUndo(undone, null, UID, FAMILY, ATTEMPT, proof), "wrong scope replay");
        Map<String,Object> tombstone = change(change(change(data, "isDeleted", true), "deletedAt", 100L), "deletedByUid", UID);
        Map<String,Object> familyUndone = AiExpenseProof.reversedReceipt(familyProof, UID, FAMILY, ATTEMPT, tombstone);
        yes(!AiExpenseProof.shouldUndo(familyUndone, tombstone, UID, FAMILY, ATTEMPT, familyProof), "family lost ack");
        reject(() -> AiExpenseProof.shouldUndo(familyUndone, change(tombstone, "deletedAt", 101L), UID, FAMILY, ATTEMPT, familyProof), "different tombstone");
        reject(() -> AiExpenseProof.shouldUndo(familyUndone, data, UID, FAMILY, ATTEMPT, familyProof), "family restored");
        reject(() -> AiExpenseProof.shouldUndo(familyUndone, null, UID, FAMILY, ATTEMPT, familyProof), "family purged");
        for (String key : new String[]{"refundOf", "loanLinkUndo", "emiLinkUndo", "pendingLoanCredit", "_scopeReadRevision", "unknownField"}) {
            reject(() -> AiExpenseProof.requireUndo(receipt, change(data, key, "changed"), UID, PERSONAL, ATTEMPT, proof), key);
        }
        reject(() -> AiExpenseProof.requireUndo(receipt, change(data, "isDeleted", true), UID, PERSONAL, ATTEMPT, proof), "already deleted");
        reject(() -> AiExpenseProof.requireUndo(receipt, change(data, "amountInr", 123.46), UID, PERSONAL, ATTEMPT, proof), "edited amount");
        reject(() -> AiExpenseProof.requireUndo(receipt, change(data, "amountInr", 123L), UID, PERSONAL, ATTEMPT, proof), "number type");
        reject(() -> AiExpenseProof.requireUndo(receipt, change(data, "title", null), UID, PERSONAL, ATTEMPT, proof), "null edit");
        reject(() -> AiExpenseProof.requireUndo(receipt, change(data, "notes", null), UID, PERSONAL, ATTEMPT, proof), "missing vs null");
        reject(() -> AiExpenseProof.requireUndo(receipt, change(data, "metadata", Map.of("x",1)), UID, PERSONAL, ATTEMPT, proof), "complex edit");
        reject(() -> AiExpenseProof.proof(UID, PERSONAL, ATTEMPT, change(data, "amountInr", Double.NaN)), "NaN");
        reject(() -> AiExpenseProof.proof(UID, PERSONAL, ATTEMPT, change(data, "amountInr", Double.POSITIVE_INFINITY)), "infinity");
        reject(() -> AiExpenseProof.requireUndo(receipt, change(data, AiExpenseProof.NONCE, "bad"), UID, PERSONAL, ATTEMPT, proof), "wrong nonce");
        reject(() -> AiExpenseProof.requireUndo(receipt, data, UID, PERSONAL + "x", ATTEMPT, proof), "wrong document");
        reject(() -> AiExpenseProof.requireAttempt("bad", ID), "invalid attempt");
        reject(() -> AiExpenseProof.shouldCreate(receipt, change(data, "createdAt", 43L), UID, PERSONAL, ATTEMPT, proof), "changed retry");
        yes(!AiExpenseProof.proof(UID, PERSONAL, ATTEMPT, change(data, "amountInr", -0.0)).equals(
                AiExpenseProof.proof(UID, PERSONAL, ATTEMPT, change(data, "amountInr", 0.0))), "exact double bit distinction");
        yes(AiExpenseProof.proof(UID, PERSONAL, ATTEMPT, change(data, "createdAt", 42)).equals(proof), "Firestore integer round trip");
        System.out.println(passed + "/" + passed + " AI expense proof checks passed");
    }
}
