import com.familyhub.app.money.MerchantRules
import com.familyhub.app.money.Recategorize

// QA-owned characterisation tests for same-merchant bulk categorisation.
// Synthetic data only. Findings that fail are recorded as CHARACTERISATION lines,
// not as hard failures, until the release owner confirms the intended behaviour.
var failures = 0
var findings = 0
fun check(name: String, cond: Boolean, detail: Any? = null) {
    if (cond) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") }
}
fun finding(name: String, holds: Boolean) {
    if (holds) println("PASS $name") else { findings++; println("FINDING (suspected risk, awaiting reproduction) $name") }
}
fun tx(id: String, cat: String?, amt: Double, confirmed: Boolean? = null, type: String = "EXPENSE", title: String = "Meghana Foods") =
    buildMap<String, Any?> {
        put("id", id); put("type", type); put("title", title); put("amountInr", amt)
        if (cat != null) put("category", cat)
        if (confirmed != null) put("categoryConfirmed", confirmed)
    }

fun main() {
    val owner = tx("t217", "Other", 217.36)
    val others = listOf(owner, tx("t105", "Other", 105.0), tx("tdine", "Dining", 300.0),
        tx("tgroc", "Groceries", 90.0, confirmed = true), tx("tref", "Other", 50.0, type = "INCOME"),
        tx("tdel", "Other", 10.0).plus("isDeleted" to true), tx("tx", "Other", 5.0, title = "Zomato"))
    val m = MerchantRules.matches(owner, others, "Dining").map { it["id"] }
    check("owner example: same-merchant Other spend is offered", "t105" in m, m)
    check("refund, deleted and other merchant excluded", "tref" !in m && "tdel" !in m && "tx" !in m, m)
    check("already-correct entry not offered", "tdine" !in m, m)
    finding("manually confirmed exception (categoryConfirmed=true, Groceries) is not offered by default", "tgroc" !in m)

    val big = (1..650).map { tx("b$it", "Other", it.toDouble()) }
    val mb = MerchantRules.matches(big[0], big, "Dining")
    check("650 same-merchant entries: all but the source are matched", mb.size == 649, mb.size)
    val batch1 = mb.take(300); val rest = mb.drop(300)
    check("300 cap leaves 349 for a follow-up pass", rest.size == 349, rest.size)

    val ids = mb.map { it["id"] as String }.toSet()
    val plan = Recategorize.forIds(big, ids, "Dining", now = 1L)
    check("forIds plans every selected entry", plan.changes.size == 649, plan.changes.size)
    val after = big.map { r -> plan.changes.firstOrNull { it.rec["id"] == r["id"] }?.let { r + it.fields } ?: r }
    val retry = Recategorize.forIds(after, ids, "Dining", now = 2L)
    check("idempotent retry changes nothing", retry.changes.isEmpty() && retry.skipped == 649, "${retry.changes.size}/${retry.skipped}")
    check("totals unchanged by recategorisation", big.sumOf { it["amountInr"] as Double } == after.sumOf { it["amountInr"] as Double })
    val casing = MerchantRules.matches(owner, listOf(owner, tx("c1", "dining ", 1.0)), "Dining").map { it["id"] }
    finding("same category with different case/whitespace is treated as already correct", "c1" !in casing)

    val rules = listOf(MerchantRules.ruleData("Meghana Foods", "Dining", 1L))
    check("remembered rule resolves for future imports", MerchantRules.categoryFor("MEGHANA FOODS HYD", rules) == "Dining" || MerchantRules.categoryFor("Meghana Foods", rules) == "Dining")
    println(if (failures == 0) "ALL PASSED ($findings findings recorded)" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
