// Offline sync status, edit conflicts and restore checks (run by the Unit tests workflow).
import com.familyhub.app.data.remote.SyncMath as S
import com.familyhub.app.data.remote.ChatSyncMath as C

var failures = 0
fun check(name: String, cond: Boolean, detail: Any? = null) { if (cond) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") } }

fun main() {
    val historicalFamilyRow = mapOf("id" to "legacy-id", "_private" to true, "title" to "Shared")
    val historicalPrivateRow = mapOf("id" to "legacy-id", "_private" to false, "title" to "Only me")
    val shared = S.documentRecord("same-id", historicalFamilyRow, private = false)
    val personal = S.documentRecord("same-id", historicalPrivateRow, private = true)
    check("family record scope follows its collection even with older metadata",
        shared == mapOf("id" to "same-id", "title" to "Shared"))
    check("account record scope follows its collection and keeps its document ID",
        personal == mapOf("id" to "same-id", "title" to "Only me", "_private" to true))
    val opened = mapOf("id" to "r1", "title" to "Milk", "qty" to 1, "updatedAt" to 100L, "updatedByUid" to "me")
    val theirs = opened + mapOf("qty" to 3, "updatedAt" to 200L, "updatedByUid" to "asha", "updatedByName" to "Asha")
    check("someone else's newer save is a conflict, naming the field", S.conflict(opened, theirs, "me") == listOf("qty"))
    check("my own newer save is not a conflict", S.conflict(opened, theirs + ("updatedByUid" to "me"), "me").isEmpty())
    check("no newer save, no conflict", S.conflict(opened, opened, "me").isEmpty())
    check("only metadata changed, no conflict", S.conflict(opened, opened + mapOf("updatedAt" to 300L, "updatedByUid" to "asha"), "me").isEmpty())
    check("deleted meanwhile (no live copy), no conflict", S.conflict(opened, null, "me").isEmpty())
    val mine = opened + ("title" to "Oat milk")
    val merged = S.merge(opened, mine, theirs)
    check("keep both: their quantity and my title", merged["qty"] == 3 && merged["title"] == "Oat milk", merged)
    check("status: no reported pending changes is not a global save confirmation", S.text(true, 0) == "No pending changes reported by open lists" && S.level(true, 0) == S.Level.SAVED)
    check("status: offline with no listener pending count is still offline", S.text(false, 0).startsWith("Offline") && S.text(false, 0) != S.text(true, 0))
    check("status: syncing", S.text(true, 2) == "Syncing 2 changes…")
    check("status: offline with waiting changes", S.text(false, 1).startsWith("Offline · 1 change will sync") && S.level(false, 1) == S.Level.OFFLINE_PENDING)
    check("status: offline", S.level(false, 0) == S.Level.OFFLINE)
    check("restore check finds what the server lacks", S.missingAfterRestore(mapOf("items" to setOf("a", "b"), "tasks" to setOf("t")), mapOf("items" to setOf("a"), "tasks" to setOf("t"))) == mapOf("items" to setOf("b")))
    // AI conversations: same conversation on Android and the web.
    fun st(id: String, u: Long, d: Boolean = false) = C.Stamp(id, u, d)
    val p = C.plan(listOf(st("a", 100), st("b", 300), st("c", 100), st("d", 50)), listOf(st("a", 200), st("b", 250), st("c", 150, true), st("e", 10), st("f", 20, true)))
    check("chat sync: newer cloud copy is taken", "a" in p.takeRemote && "e" in p.takeRemote)
    check("chat sync: newer local copy is sent", "b" in p.push && "d" in p.push)
    check("chat sync: deleted elsewhere is removed here", p.dropLocal == listOf("c"))
    check("chat sync: a tombstone never creates a conversation", "f" !in p.takeRemote)
    check("chat sync: equal times do nothing", C.plan(listOf(st("x", 5)), listOf(st("x", 5))).let { it.takeRemote.isEmpty() && it.push.isEmpty() && it.dropLocal.isEmpty() })
    check("chat sync: edited after the delete on this device is kept and sent", C.plan(listOf(st("x", 9)), listOf(st("x", 5, true))).push == listOf("x"))
    check("chat sync: messages only in the older copy are kept", C.extraFromOlder(listOf("me:hi", "ai:hello", "me:q2", "ai:a2"), listOf("me:hi", "ai:hello", "me:q3")) == listOf(2))
    check("chat sync: repeated messages counted, not merged away", C.extraFromOlder(listOf("me:ok"), listOf("me:ok", "me:ok")) == listOf(1))
    check("chat sync: earlier messages missing from a trimmed copy stay first",
        C.extraFromOlder(listOf("ai:a2", "me:q3"), listOf("me:q1", "ai:a1", "me:q2", "ai:a2")).let { it == listOf(0, 1, 2) && C.leadingRun(it) == 3 })
    check("chat sync: later offline messages still go last", C.leadingRun(listOf(2)) == 0 && C.leadingRun(listOf(0, 3)) == 1 && C.leadingRun(emptyList()) == 0)
    check("chat sync: trims oldest to fit", C.trimToBytes(listOf(400_000, 300_000, 300_000)) == 1 && C.trimToBytes(listOf(10, 10)) == 0)
    // S1/S2 (QA finding): a whole number stored as Long and returned by a form as Double is the same amount.
    val opened1 = mapOf<String, Any?>("amountInr" to 100L, "title" to "Rent")
    val mine1 = mapOf<String, Any?>("amountInr" to 100.0, "title" to "Rent")
    val live1 = mapOf<String, Any?>("amountInr" to 150L, "title" to "Rent")
    check("S1: my unchanged amount (100 vs 100.0) does not overwrite their newer 150", S.merge(opened1, mine1, live1)["amountInr"] == 150L, S.merge(opened1, mine1, live1))
    check("S2: 100 and 100.0 are not reported as a changed field", S.changedFields(opened1, mine1).isEmpty(), S.changedFields(opened1, mine1))
    check("S1: an amount I really changed still wins", S.merge(opened1, mapOf("amountInr" to 120.5, "title" to "Rent"), live1)["amountInr"] == 120.5)
    check("a real change from 100 to 100.5 is still a changed field", S.changedFields(opened1, mapOf("amountInr" to 100.5, "title" to "Rent")) == listOf("amountInr"))
    check("S3: a field I cleared stays cleared", S.merge(mapOf("a" to 1, "b" to 2), mapOf("b" to 2), mapOf("a" to 1, "b" to 2, "c" to 3)).let { !it.containsKey("a") && it["c"] == 3 }, 0)
    check("S3: a field I cleared but they changed keeps their value", S.merge(mapOf("a" to 1), emptyMap(), mapOf("a" to 9))["a"] == 9)
    println(if (failures == 0) "ALL PASSED" else "FAILED: $failures")
    if (failures > 0) kotlin.system.exitProcess(1)
}
