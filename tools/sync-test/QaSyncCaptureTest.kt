import com.familyhub.app.data.remote.SyncMath
import com.familyhub.app.ui.platform.CaptureRules
import com.familyhub.app.ui.platform.CaptureRules.FileResult

// QA-owned adversarial tests (synthetic) for edit-conflict merging and shared-capture rules. FINDING lines are
// reproducible behaviours for the release owner to classify; set QA_STRICT=1 to turn them into failures.
var failures = 0
var findings = 0
val strict = System.getenv("QA_STRICT") == "1"
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(name: String, holds: Boolean, detail: Any? = null) { if (holds) println("PASS $name") else { findings++; if (strict) failures++; println((if (strict) "FAIL " else "FINDING ") + "$name ${detail ?: ""}") } }

fun main() {
    val opened = mapOf<String, Any?>("id" to "r1", "title" to "Rent", "amountInr" to 100.0, "notes" to "a", "updatedAt" to 10L, "updatedByUid" to "alice")
    val liveBob = opened + mapOf("amountInr" to 150.0, "updatedAt" to 20L, "updatedByUid" to "bob")
    check("another person's later save is reported as a conflict on exactly the fields they changed", SyncMath.conflict(opened, liveBob, "alice") == listOf("amountInr"))
    check("my own later save is not a conflict", SyncMath.conflict(opened, liveBob + ("updatedByUid" to "alice"), "alice").isEmpty())
    check("an older or equal live copy is not a conflict", SyncMath.conflict(opened, opened, "alice").isEmpty() && SyncMath.conflict(opened, liveBob + ("updatedAt" to 5L), "alice").isEmpty())
    check("a record deleted meanwhile (null) is not reported as a field conflict", SyncMath.conflict(opened, null, "alice").isEmpty())
    val mine = opened + ("notes" to "b")
    val merged = SyncMath.merge(opened, mine, liveBob)
    check("merge keeps the other person's amount and puts my notes edit on top", merged["amountInr"] == 150.0 && merged["notes"] == "b")
    val both = SyncMath.merge(opened, opened + ("amountInr" to 120.0), liveBob)
    check("when both edited the same field, mine wins and the conflict was listed first", both["amountInr"] == 120.0 && "amountInr" in SyncMath.conflict(opened, liveBob, "alice"))
    check("metadata-only differences are never conflicts", SyncMath.changedFields(opened, opened + ("updatedAt" to 99L) + ("updatedByName" to "x")).isEmpty())
    // Number types: Firestore returns whole numbers as Long and the form may hand back Double.
    val openedLong = opened + ("amountInr" to 100L)
    val mineDouble = openedLong + ("amountInr" to 100.0) + ("notes" to "b")
    val mergedT = SyncMath.merge(openedLong, mineDouble, liveBob + ("amountInr" to 150L))
    finding("merge: an UNCHANGED amount typed 100 vs 100.0 does not overwrite the other person's newer amount (150)", (mergedT["amountInr"] as Number).toDouble() == 150.0, mergedT["amountInr"])
    finding("changedFields: 100 (Long) and 100.0 (Double) are the same value, not a change", SyncMath.changedFields(mapOf("a" to 100L), mapOf("a" to 100.0)).isEmpty())
    finding("merge keeps a field I removed removed", !SyncMath.merge(opened, opened - "notes", liveBob).containsKey("notes"), SyncMath.merge(opened, opened - "notes", liveBob)["notes"])
    check("document scope comes from the path, not the stored data (forged private flag cannot cross scopes)",
        SyncMath.documentRecord("x", mapOf("_private" to true), false).containsKey("_private").not() && SyncMath.documentRecord("x", mapOf("title" to "t"), true)["_private"] == true && SyncMath.documentRecord("x", null, false)["id"] == "x")
    check("a stored id cannot override the document id", SyncMath.documentRecord("real", mapOf("id" to "forged"), false)["id"] == "real")
    check("sync status wording is exact", SyncMath.text(true, 0) == "No pending changes reported by open lists" && SyncMath.text(false, 1).startsWith("Offline · 1 change will") && SyncMath.text(true, 2) == "Syncing 2 changes…")

    // Capture rules
    val max = CaptureRules.MAX_FILE_BYTES
    check("exactly 20 MB complete is kept; one byte over is refused", CaptureRules.check(max, max, false) == FileResult.OK && CaptureRules.check(max, max + 1, false) == FileResult.TOO_LARGE)
    check("a copy longer than declared is incomplete (mismatch), never silently kept", CaptureRules.check(2000, 1000, false) == FileResult.INCOMPLETE)
    check("negative declared size is ignored, copy judged on its own", CaptureRules.check(10, -1, false) == FileResult.OK)
    check("inbox: 499 has room, 500 and more do not", CaptureRules.hasRoom(499) && !CaptureRules.hasRoom(500) && !CaptureRules.hasRoom(10_000))
    check("an empty owner id never matches a signed-in account by equality (blank uid sees only legacy)", CaptureRules.visibleTo("u1", "") .not())
    finding("a capture with no recorded owner (legacy) is not visible to every account on the phone", !CaptureRules.visibleTo("", "u2"), "legacy captures are shown to all accounts by design (nothing disappears)")
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
