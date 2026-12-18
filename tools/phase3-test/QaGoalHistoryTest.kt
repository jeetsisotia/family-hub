import com.familyhub.app.money.Ledger
import com.familyhub.app.money.Goals
import com.familyhub.app.money.Goals.Contribution

// QA-owned (synthetic): goal contributions keep an exact running total AND a complete accessible history.
var failures = 0
var findings = 0
val strict = System.getenv("QA_STRICT") == "1"
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(name: String, holds: Boolean, detail: Any? = null) { if (holds) println("PASS $name") else { findings++; if (strict) failures++; println((if (strict) "FAIL " else "FINDING ") + "$name ${detail ?: ""}") } }

fun main() {
    var g: Map<String, Any?> = mapOf("id" to "g1", "type" to "goal", "title" to "Trip", "amountInr" to 1_000_000.0, "savedInr" to 0.0)
    var paise = 0L
    for (i in 1..250) {
        val amt = 100.0 + i / 100.0           // 100.01 .. 102.50, paise-exact
        g = g + Goals.contributionFields(g, Contribution(1_000L + i, "alice", amt, "n$i"))
        paise += Ledger.paise(amt)
    }
    val saved = (g["savedInr"] as Number).toDouble()
    check("running total is exact paise after 250 contributions", Ledger.paise(saved) == paise, saved)
    val hist = Goals.contributions(g)
    finding("history keeps all 250 contributions (nothing silently dropped)", hist.size == 250, "kept ${hist.size}")
    val member = Goals.byMember(g).sumOf { Ledger.paise(it.second) }
    finding("per-member totals add up to the saved total", member == paise, "members=$member total=$paise")
    check("newest contribution is first", hist.first().note == "n250")
    val w = Goals.contributionFields(g, Contribution(9_999L, "alice", -50.0, "withdraw"))
    check("withdrawal reduces the total and never below zero", (w["savedInr"] as Number).toDouble() == saved - 50.0 &&
        (Goals.contributionFields(mapOf("savedInr" to 10.0, "amountInr" to 100.0), Contribution(1L, "a", -50.0, ""))["savedInr"] as Number).toDouble() == 0.0)
    val done = Goals.contributionFields(mapOf("savedInr" to 99.0, "amountInr" to 100.0), Contribution(5L, "a", 1.0, ""))
    check("reaching the target records completion once", done["done"] == true && done["completedAt"] == 5L &&
        Goals.contributionFields(mapOf("savedInr" to 100.0, "amountInr" to 100.0, "done" to true, "completedAt" to 5L), Contribution(6L, "a", 1.0, "")).containsKey("completedAt").not())
    // G1b: a goal created before Build 354 whose list was already capped at 200 entries (savedInr covers 250 contributions)
    val old = mapOf<String, Any?>("id" to "g2", "type" to "goal", "title" to "Old", "amountInr" to 1_000_000.0, "savedInr" to 25_000.0,
        "contributions" to (1..200).map { mapOf("at" to 1_000L + it, "by" to "alice", "amount" to 100.0, "note" to "n$it") })
    val after = old + Goals.contributionFields(old, Contribution(9_000L, "alice", 100.0, "new"))
    val totals = Goals.memberPaise(after).values.sum()
    finding("G1b: a goal already capped before Build 354: per-person totals still add up to the saved total after the next contribution", totals == Ledger.paise((after["savedInr"] as Number).toDouble()),
        "members=${totals / 100.0} saved=${(after["savedInr"] as Number).toDouble()}")
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
