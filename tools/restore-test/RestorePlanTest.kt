import com.familyhub.app.data.remote.RestorePlan
import com.familyhub.app.data.remote.RestorePlan.Kind
import com.familyhub.app.data.remote.RestorePlan.Source
import com.familyhub.app.data.remote.RestorePlan.WriteDecision

private var failures = 0
private fun check(name: String, ok: Boolean, detail: Any? = null) { if (ok) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") } }

fun main() {
    fun rec(id: String, priv: Boolean = false, vararg kv: Pair<String, Any?>): Map<String, Any?> =
        mapOf("id" to id, "title" to id) + (if (priv) mapOf("_private" to true) else emptyMap()) + kv.toMap()
    val me = "uidA"
    val src = Source("fam1", "Family", me)
    val backup = mapOf("items" to listOf(
        rec("n1"), rec("same"), rec("changed", false, "title" to "old"), rec("moved"), rec("p1", true), rec("p2", true), rec("n1")))
    val existing = mapOf("items" to listOf(
        rec("same"), rec("changed", false, "title" to "new"), rec("moved", true), rec("p1", false)))
    val plan = RestorePlan.plan(backup, existing, src, "fam1", me, sourceConfirmed = false)
    fun kindOf(k: String) = plan.firstOrNull { it.key == k }?.kind
    check("new shared entry is restored", kindOf("family:n1") == Kind.NEW)
    check("an entry repeated in the backup is planned once", plan.count { it.key == "family:n1" } == 1)
    check("identical entry left alone", kindOf("family:same") == Kind.IDENTICAL)
    check("an entry that changed here is never overwritten", kindOf("family:changed") == Kind.CONFLICT)
    check("an entry moved to the other scope is not copied back", kindOf("family:moved") == Kind.OTHER_SCOPE)
    check("same id already in the other scope is skipped and reported, never duplicated", kindOf("private:p1") == Kind.OTHER_SCOPE)
    check("my own Only me entry is restored to Only me", kindOf("private:p2") == Kind.NEW)
    check("only NEW entries are written", plan.filter { it.kind == Kind.NEW }.map { it.key }.toSet() == setOf("family:n1", "private:p2"))

    val other = RestorePlan.plan(backup, existing, Source("fam2", "Other family", me), "fam1", me, sourceConfirmed = true)
    check("a backup from another family is refused whole, even if confirmed", other.all { it.kind == Kind.REFUSED } && other.isNotEmpty())
    check("family check names the case", RestorePlan.familyCheck(Source("fam2", null, me), "fam1") == RestorePlan.FamilyCheck.OTHER_FAMILY &&
        RestorePlan.familyCheck(Source(null, null, null), "fam1") == RestorePlan.FamilyCheck.UNKNOWN_SOURCE &&
        RestorePlan.familyCheck(src, "fam1") == RestorePlan.FamilyCheck.SAME_FAMILY)
    val legacy = Source(null, null, null)
    check("an older file without its family needs confirmation", RestorePlan.plan(backup, existing, legacy, "fam1", me, false).all { it.kind == Kind.REFUSED })
    val legacyOk = RestorePlan.plan(backup, existing, legacy, "fam1", me, true)
    check("confirmed older file: shared entries restore, Only me entries of an unknown person do not",
        legacyOk.first { it.key == "family:n1" }.kind == Kind.NEW && legacyOk.first { it.key == "private:p2" }.kind == Kind.REFUSED)
    val byOther = RestorePlan.plan(backup, existing, Source("fam1", "Family", "uidB"), "fam1", me, false)
    check("another person's Only me entries are refused", byOther.first { it.key == "private:p2" }.kind == Kind.REFUSED && byOther.first { it.key == "family:n1" }.kind == Kind.NEW)
    check("records without an id are skipped", RestorePlan.plan(mapOf("items" to listOf(mapOf("title" to "x"))), emptyMap(), src, "fam1", me, false).isEmpty())
    val written = plan.filter { it.kind == Kind.NEW }
    check("verification uses scoped identities", RestorePlan.missingAfter(written, mapOf("items" to listOf(rec("n1"), rec("p2", false)))) == listOf("items/private:p2"))
    check("retry after success writes nothing new", RestorePlan.plan(backup, mapOf("items" to existing["items"]!! + listOf(rec("n1"), rec("p2", true))), src, "fam1", me, false).none { it.kind == Kind.NEW })

    fun kindOf(server: Any?, file: Any?) = RestorePlan.plan(mapOf("expenses" to listOf(mapOf("id" to "n", "_private" to false, "v" to file))),
        mapOf("expenses" to listOf(mapOf("id" to "n", "_private" to false, "v" to server))), src, "fam1", me, false).single().kind
    for ((server, file) in listOf<Pair<Any?, Any?>>(100L to 100, 100.0 to 100, 100.0 to 100L, 99.5 to 99.5, -0.0 to 0, 1798143295958L to 1798143295958L,
        mapOf("a" to listOf(1L, 2.0)) to mapOf("a" to listOf(1, 2)), null to null, true to true))
        check("$server on the server and $file in the file are the same", kindOf(server, file) == Kind.IDENTICAL)
    for ((server, file) in listOf<Pair<Any?, Any?>>(100L to 101, 100.5 to 100, 100L to "100", 1L to true, null to 0, listOf(1L) to listOf(1, 1),
        mapOf("a" to 1L) to mapOf("b" to 1), mapOf("a" to null) to mapOf("b" to null), 9007199254740993L to 9007199254740992.0, listOf(1L, 2L) to listOf(2, 1)))
        check("$server on the server and $file in the file differ", kindOf(server, file) == Kind.CONFLICT)

    check("transaction creates only when both exact scopes are absent",
        RestorePlan.writeDecision(destinationExists = false, otherScopeExists = false) == WriteDecision.CREATE)
    check("same-scope record created after planning is a conflict, never overwritten",
        RestorePlan.writeDecision(destinationExists = true, otherScopeExists = false) == WriteDecision.CONFLICT)
    check("other-scope record created after planning blocks fallback and duplication",
        RestorePlan.writeDecision(destinationExists = false, otherScopeExists = true) == WriteDecision.OTHER_SCOPE)
    check("when both scopes now exist the exact destination conflict takes precedence",
        RestorePlan.writeDecision(destinationExists = true, otherScopeExists = true) == WriteDecision.CONFLICT)

    println(if (failures == 0) "ALL PASSED" else "FAILED: $failures")
    if (failures > 0) kotlin.system.exitProcess(1)
}
