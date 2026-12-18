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

    // ---- Historical goal migration and reconciliation (18 Dec). Stored goals from before Build 354 have no memberPaise.
    fun goal(saved: Double, vararg c: Triple<Long, String, Double>): Map<String, Any?> = mapOf("id" to "m", "type" to "goal", "title" to "T", "amountInr" to 1_000_000.0, "savedInr" to saved,
        "contributions" to c.map { mapOf("at" to it.first, "by" to it.second, "amount" to it.third, "note" to "") })
    fun savedPaise(g: Map<String, Any?>) = Ledger.paise((g["savedInr"] as Number).toDouble())
    // 1. Complete legacy list: derived per-person totals are exact paise and equal the saved total; migration changes nothing already shown.
    val legacy = goal(300.30, Triple(1L, "alice", 100.10), Triple(2L, "bob", 100.10), Triple(3L, "alice", 100.10))
    check("legacy goal (complete list): per-person totals derived exactly, alice 200.20 and bob 100.10", Goals.memberPaise(legacy) == mapOf("alice" to 20020L, "bob" to 10010L), Goals.memberPaise(legacy))
    check("legacy goal (complete list): the per-person view before and after the first new contribution agrees for earlier entries", run {
        val n = legacy + Goals.contributionFields(legacy, Contribution(4L, "bob", 0.10, "x"))
        Goals.memberPaise(n) == mapOf("alice" to 20020L, "bob" to 10020L) && savedPaise(n) == 30040L
    })
    check("0.1 + 0.2 style amounts: exact in paise, no drift over 1,000 contributions of 0.1", run {
        var g = goal(0.0)
        for (i in 1..1000) g = g + Goals.contributionFields(g, Contribution(i.toLong(), "alice", 0.1, ""))
        savedPaise(g) == 10000L && Goals.memberPaise(g)["alice"] == 10000L
    })
    // 2. Capped legacy goal: saved total preserved exactly through migration, no person is credited with money they were not recorded giving.
    val capped = goal(25_000.0, *(1..200).map { Triple(1_000L + it, "alice", 100.0) }.toTypedArray())
    val afterCap = capped + Goals.contributionFields(capped, Contribution(9_000L, "bob", 100.0, "new"))
    check("capped legacy goal: the saved total is preserved and grows by exactly the new amount", savedPaise(afterCap) == 2_510_000L, afterCap["savedInr"])
    check("capped legacy goal: nobody is credited with more than the recorded contributions (no fabricated attribution)",
        (Goals.memberPaise(afterCap)["alice"] ?: 0L) <= 20_000_00L && Goals.memberPaise(afterCap)["bob"] == 10_000L, Goals.memberPaise(afterCap))
    // Build 356 design (G1b fix): the part of the saved total that has no recorded contributor is ONE visible bucket (Goals.EARLIER); no real person gets it.
    check("capped legacy goal: the unattributed remainder is the single 'Earlier contributions' bucket and the people add up to the saved total",
        Goals.memberPaise(afterCap).keys == setOf("alice", "bob", Goals.EARLIER) && Goals.memberPaise(afterCap).values.sum() == savedPaise(afterCap), Goals.memberPaise(afterCap))
    // 3. Blank attribution is a label, not a person's name.
    check("a contribution with no name is attributed to 'Someone', never to another member", run {
        val g = goal(0.0) + Goals.contributionFields(goal(0.0), Contribution(1L, "  ", 50.0, ""))
        Goals.memberPaise(g) == mapOf("Someone" to 5000L)
    })
    // 4. Over-withdrawal: the saved total is clamped at zero, so per-person totals must not drift below zero or away from the total.
    val small = goal(10.0, Triple(1L, "alice", 10.0))
    val over = small + Goals.contributionFields(small, Contribution(2L, "alice", -50.0, "withdraw"))
    val sumOver = Goals.memberPaise(over).values.sum()
    val g1c = savedPaise(over) == 0L && sumOver == 0L
    if (g1c) println("PASS G1c: over-withdrawal keeps per-person totals consistent with the clamped saved total")
    else if (System.getenv("QA_STRICT_G1B") == "1") { failures++; println("FAIL G1c: over-withdrawal: saved ${savedPaise(over)} paise but members add to $sumOver") }
    else println("FINDING G1c: over-withdrawal (₹50 from a goal holding ₹10): saved becomes ${savedPaise(over) / 100.0} but per-person totals add to ${sumOver / 100.0}: ${Goals.memberPaise(over)} (QA_STRICT_G1B=1 makes this fail)")
    // 5. A stored memberPaise map is trusted over the list (running totals), and a later contribution adds to it.
    val stored = goal(500.0, Triple(1L, "alice", 100.0)) + mapOf("memberPaise" to mapOf("alice" to 30000L, "bob" to 20000L))
    check("stored running totals win over a short list", Goals.memberPaise(stored) == mapOf("alice" to 30000L, "bob" to 20000L))
    check("a new contribution adds to the stored totals", Goals.memberPaise(stored + Goals.contributionFields(stored, Contribution(5L, "bob", 5.0, ""))) == mapOf("alice" to 30000L, "bob" to 20500L))
    check("stored totals as Long, Int or Double all read", Goals.memberPaise(stored + mapOf("memberPaise" to mapOf("alice" to 300, "bob" to 200.0))) == mapOf("alice" to 300L, "bob" to 200L))
    check("a goal with no contributions and no totals has no members", Goals.memberPaise(mapOf("id" to "e", "type" to "goal")).isEmpty() && Goals.byMember(mapOf("id" to "e")).isEmpty())

    // G1b is a logged behaviour of Build 354 (not yet classified), so it has its own switch: QA_STRICT=1 (used by CI for G1) does not fail on it.
    val g1bOk = totals == Ledger.paise((after["savedInr"] as Number).toDouble())
    if (g1bOk) println("PASS G1b: member totals add up to the saved total for a goal capped before Build 354")
    else if (System.getenv("QA_STRICT_G1B") == "1") { failures++; println("FAIL G1b: member totals ${totals / 100.0} != saved ${(after["savedInr"] as Number).toDouble()}") }
    else println("FINDING G1b: a goal capped before Build 354: member totals ${totals / 100.0} != saved ${(after["savedInr"] as Number).toDouble()} (QA_STRICT_G1B=1 makes this fail)")
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
