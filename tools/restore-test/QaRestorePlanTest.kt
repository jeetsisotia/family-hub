import com.familyhub.app.data.remote.RestorePlan
import com.familyhub.app.data.remote.RestorePlan.Kind
import com.familyhub.app.data.remote.RestorePlan.Source
import com.familyhub.app.core.search.SearchPrivacy
import com.familyhub.app.core.search.SearchPrivacy.Dest
import com.familyhub.app.core.search.SearchSeed

// QA-owned adversarial acceptance tests (synthetic data) for backup restoration scope and search privacy (#172 addendum, #267).
private var failures = 0
private fun check(name: String, ok: Boolean, detail: Any? = null) { if (ok) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") } }
private fun rec(id: String, priv: Boolean = false, vararg kv: Pair<String, Any?>): Map<String, Any?> =
    mapOf("id" to id, "title" to "T-$id", "amountInr" to 100.5) + (if (priv) mapOf("_private" to true) else emptyMap()) + kv.toMap()

fun main() {
    val me = "alice"; val fam = "famA"
    val src = Source(fam, "A", me)
    // --- restore ---
    val backup = mapOf("items" to listOf(rec("x"), rec("x", true), rec("del"), rec("same-private", true)),
        "expenses" to listOf(rec("x"), rec("e2")))
    val here = mapOf("items" to listOf(rec("del", false, "isDeleted" to true), rec("same-private", false)), "expenses" to emptyList())
    val plan = RestorePlan.plan(backup, here, src, fam, me, false)
    fun k(c: String, key: String) = plan.firstOrNull { it.collection == c && it.key == key }?.kind
    check("same id in Personal and Family inside one backup: both are separate NEW entries", k("items", "family:x") == Kind.NEW && k("items", "private:x") == Kind.NEW)
    check("same id in two collections is two entries", k("expenses", "family:x") == Kind.NEW && plan.count { it.key == "family:x" } == 2)
    check("an entry deleted here is left exactly as it is (never revived or duplicated)", k("items", "family:del") == Kind.IDENTICAL || k("items", "family:del") == Kind.CONFLICT, k("items", "family:del"))
    check("restoring never writes a second copy when the id lives in the other scope", k("items", "private:same-private") == Kind.OTHER_SCOPE)
    check("counts add up to the number of planned entries", RestorePlan.counts(plan).values.sum() == plan.size)
    check("destination family blank is never a match", RestorePlan.familyCheck(src, "") == RestorePlan.FamilyCheck.OTHER_FAMILY)
    check("case differences in the family id are a different family", RestorePlan.familyCheck(Source("FAMA", null, me), fam) == RestorePlan.FamilyCheck.OTHER_FAMILY)
    check("whitespace-only source family counts as unknown, needs confirmation", RestorePlan.familyCheck(Source("  ", null, me), fam) == RestorePlan.FamilyCheck.UNKNOWN_SOURCE)
    val refused = RestorePlan.plan(backup, here, Source("famB", "B", me), fam, me, true)
    check("cross-family: nothing is NEW or planned for writing even when confirmed", refused.none { it.kind == Kind.NEW } && refused.size == plan.size)
    val noOwner = RestorePlan.plan(backup, here, Source(fam, "A", null), fam, me, false)
    check("backup without an author: Only me entries refused, shared entries restored", noOwner.first { it.key == "private:x" }.kind == Kind.REFUSED && noOwner.first { it.key == "family:x" && it.collection == "items" }.kind == Kind.NEW)
    val idemp = RestorePlan.plan(backup, mapOf("items" to here["items"]!! + listOf(rec("x"), rec("x", true)), "expenses" to listOf(rec("x"), rec("e2"))), src, fam, me, false)
    check("second run after a full restore plans no NEW writes (no duplicates on retry)", idemp.none { it.kind == Kind.NEW })
    val changed = RestorePlan.plan(backup, mapOf("items" to listOf(rec("x", false, "title" to "newer edit")), "expenses" to emptyList()), src, fam, me, false)
    check("a newer local edit is a CONFLICT, kept as is, never overwritten", changed.first { it.collection == "items" && it.key == "family:x" }.kind == Kind.CONFLICT)
    val half = plan.filter { it.kind == Kind.NEW }
    val after = mapOf("items" to listOf(rec("x")), "expenses" to listOf(rec("x")))
    check("persisted accuracy: verification lists exactly the scoped keys that did not arrive", RestorePlan.missingAfter(half, after).toSet() == half.map { it.collection + "/" + it.key }.toSet() - setOf("items/family:x", "expenses/family:x"))
    check("a record with the same id in the wrong scope does not satisfy verification", RestorePlan.missingAfter(half.filter { it.key == "private:x" }, mapOf("items" to listOf(rec("x")))) == listOf("items/private:x"))
    check("blank and whitespace ids are skipped", RestorePlan.plan(mapOf("items" to listOf(rec(""), rec("  "), mapOf("title" to "n"))), emptyMap(), src, fam, me, false).none { it.key.endsWith(":") })

    // --- search privacy ---
    for (q in listOf("", "a", "icici statement", "x".repeat(500)))
        check("typing alone sends nothing anywhere (len ${q.length})", SearchPrivacy.allowed(q, null, 3).isEmpty())
    check("a tap sends to that one destination only", SearchPrivacy.allowed("icici", Dest.WIKIPEDIA, 3) == setOf(Dest.WIKIPEDIA) && SearchPrivacy.allowed("icici", Dest.WEB, 0) == setOf(Dest.WEB))
    check("connected apps are never contacted when none is connected (revoked)", SearchPrivacy.allowed("icici", Dest.CONNECTED_APPS, 0).isEmpty())
    check("blank words are never sent even after a tap", SearchPrivacy.allowed("   ", Dest.WEB, 2).isEmpty())
    check("remote results are dropped when the words change", SearchPrivacy.stillValid("icici", " icici ") && !SearchPrivacy.stillValid("icici", "icic") && !SearchPrivacy.stillValid("", ""))
    check("recent searches: one slot per account, none when signed out", SearchPrivacy.recentSlot("uidA") != SearchPrivacy.recentSlot("uidB") && SearchPrivacy.recentSlot(null) == null && SearchPrivacy.recentSlot("") == null)
    check("the old device-wide list is never an account slot", listOf("uidA", "recent", "", "x").mapNotNull { SearchPrivacy.recentSlot(it) }.none { it == SearchPrivacy.LEGACY_SLOT })
    SearchSeed.put("uidA", "finance", "icici")
    check("a seed left by account A is dropped, not shown, for account B", SearchSeed.take("uidB", "finance") == "" && SearchSeed.take("uidA", "finance") == "")
    SearchSeed.put("uidA", "finance", "icici")
    check("a seed is shown only to its own account, once", SearchSeed.take("uidA", "finance") == "icici" && SearchSeed.take("uidA", "finance") == "")
    SearchSeed.put("", "finance", "icici")
    check("with no account signed in a seed is never shown", SearchSeed.take("", "finance") == "")
    println(if (failures == 0) "ALL PASSED" else "FAILED: $failures")
    if (failures > 0) kotlin.system.exitProcess(1)
}
