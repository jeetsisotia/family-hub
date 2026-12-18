package com.familyhub.app.money
import kotlin.random.Random
import kotlin.math.abs
import kotlin.math.roundToLong
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FINDING ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
fun p(x: Double) = (x * 100).roundToLong()
fun main() {
    val people = listOf("Asha", "Ravi", "Dadi", "Mira", "Kabir")
    val rnd = Random(7)
    var shareBad = 0; var consBad = 0; var settleBad = 0; var countBad = 0; var nulls = 0; var n = 0
    repeat(3000) {
        val k = rnd.nextInt(1, 6); val who = people.shuffled(rnd).take(k)
        val amt = rnd.nextLong(1, 5_000_000) / 100.0
        val mode = listOf(Split.EQUAL, Split.SHARES, Split.PERCENT, Split.EXACT).random(rnd)
        val detail = when (mode) {
            Split.SHARES -> who.joinToString(", ") { "$it ${rnd.nextInt(1, 6)}" }
            Split.PERCENT -> { val parts = IntArray(k) { 1 }.also { a -> repeat(100 - k) { a[rnd.nextInt(k)]++ } }; who.indices.joinToString(", ") { "${who[it]} ${parts[it]}" } }
            Split.EXACT -> { val tot = p(amt); val cuts = (0 until k - 1).map { rnd.nextLong(0, tot + 1) }.sorted(); val parts = (listOf(0L) + cuts + tot).zipWithNext { a, b -> b - a }; who.indices.joinToString(", ") { "${who[it]} ${parts[it] / 100.0}" } }
            else -> ""
        }
        val e = Split.Expense("e$it", amt, people.random(rnd), who, mode, detail)
        val s = Split.shares(e, people)
        n++
        if (s == null) { nulls++; return@repeat }
        if (s.values.sumOf { p(it) } != p(amt)) shareBad++
        if (s.values.any { it < 0 }) shareBad++
    }
    check("every computable split adds up to the amount to the paisa (3000 random expenses, 4 modes)", shareBad == 0, "$shareBad bad, $nulls/$n returned null")
    check("valid random splits are not wrongly refused (null rate < 2%)", nulls * 50 < n, "$nulls of $n null")
    val exps = (0 until 400).map { i ->
        val k = rnd.nextInt(1, 6); val who = people.shuffled(rnd).take(k)
        Split.Expense("x$i", rnd.nextLong(1, 2_000_000) / 100.0, people.random(rnd), who, Split.EQUAL)
    }
    val b = Split.balances(exps, people)
    check("balances conserve money: nets add up to 0 (within paise rounding)", abs(b.net.values.sumOf { p(it) }) <= 0L, "${b.net.values.sumOf { p(it) }} paise")
    val tr = Split.settlements(b.net)
    val after = HashMap<String, Long>().also { m -> b.net.forEach { (k, v) -> m[k] = p(v) }; tr.forEach { t -> m[t.from] = (m[t.from] ?: 0L) + p(t.amount); m[t.to] = (m[t.to] ?: 0L) - p(t.amount) } }
    check("paying the suggested transfers settles everyone to exactly 0", after.values.all { it == 0L }, "$after")
    check("at most (people - 1) transfers", tr.size <= people.size - 1, "${tr.size}")
    check("no transfer to self, none zero or negative", tr.none { it.from == it.to || it.amount <= 0 })
    // payments recorded via Split.payment cancel exactly the transfer
    val withPay = exps + tr.mapIndexed { i, t -> Split.payment("p$i", t) }
    val b2 = Split.balances(withPay, people)
    check("recording the suggested payments leaves no balance", b2.net.isEmpty(), "${b2.net}")
    check("a payment does not count towards the group's total spend", b2.total == b.total)
    check("1 rupee split 3 ways: 0.34 / 0.33 / 0.33 (largest remainders, deterministic)", Split.shares(Split.Expense("t", 1.0, "A", listOf("A", "B", "C")), listOf("A", "B", "C"))!!.values.map { p(it) }.sorted() == listOf(33L, 33L, 34L))
    check("zero, negative, NaN, Infinity amounts refused", listOf(0.0, -5.0, Double.NaN, Double.POSITIVE_INFINITY).all { Split.shares(Split.Expense("z", it, "A", listOf("A")), listOf("A")) == null })
    check("percentages that do not add to 100 refused", Split.shares(Split.Expense("q", 100.0, "A", listOf("A", "B"), Split.PERCENT, "A 60, B 30"), listOf("A", "B")) == null)
    check("exact amounts that do not add up refused", Split.shares(Split.Expense("q", 100.0, "A", listOf("A", "B"), Split.EXACT, "A 60, B 30"), listOf("A", "B")) == null)
    check("thousands separators in details are one number (A 1,20,000 B 80,000)", Split.parseDetail("A 1,20,000, B 80,000") == mapOf("A" to 120000.0, "B" to 80000.0), "${Split.parseDetail("A 1,20,000, B 80,000")}")
    check("same display name for two members stays two people", Split.parties(listOf(Split.Party("u1", "Asha"), Split.Party("u2", "asha"))).map { it.name }.distinct().size == 2)
    println(if (fails == 0) "ALL PASSED (0 findings)" else "FINDINGS: $fails")
}
