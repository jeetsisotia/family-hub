import com.familyhub.app.money.CardRewards
import com.familyhub.app.money.CardRewards.Rule
import com.familyhub.app.money.CardRewards.Period

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }
private fun d(m: Int, day: Int) = java.util.Calendar.getInstance().apply { clear(); set(2026, m - 1, day, 12, 0) }.timeInMillis
private fun tx(id: String, amt: Double, cat: String, m: Int, day: Int, merchant: String = "Shop", card: String = "c1", extra: Map<String, Any?> = emptyMap()) =
    mapOf<String, Any?>("id" to id, "amountInr" to amt, "category" to cat, "dateMillis" to d(m, day), "cardId" to card, "title" to merchant, "merchant" to merchant) + extra

fun main() {
    val base = Rule("c1", rateBps = 100)                                   // 1 % on everything
    val dining = Rule("c1", category = "Food", rateBps = 500, capPaise = 50_000)   // 5 % on Food, Rs 500 a month
    val fuel = Rule("c1", category = "Fuel", excluded = true)
    val amazon = Rule("c1", merchant = "Amazon", rateBps = 300)
    val rules = listOf(base, dining, fuel, amazon)

    val one = CardRewards.estimate(listOf(tx("a", 1000.0, "Shopping", 12, 1)), rules)
    check("base rate: 1% of 1,000 = 10", one.totalPaise == 1_000L)
    check("each reward carries an explanation", one.earned[0].why.contains("1.00%"))
    check("category beats base: 5% of 1,000 = 50", CardRewards.estimate(listOf(tx("a", 1000.0, "Food", 12, 1)), rules).totalPaise == 5_000L)
    check("merchant beats category: Amazon 3% of 1,000 = 30", CardRewards.estimate(listOf(tx("a", 1000.0, "Shopping", 12, 1, "Amazon")), rules).totalPaise == 3_000L)
    check("excluded category earns nothing and says why", CardRewards.estimate(listOf(tx("a", 5000.0, "Fuel", 12, 1)), rules).earned[0].let { it.paise == 0L && it.why.startsWith("Excluded") })
    check("a card with no rule earns nothing", CardRewards.estimate(listOf(tx("a", 1000.0, "Food", 12, 1, card = "c2")), rules).earned[0].ruleId == null)

    // cap: Rs 500 a month on Food
    val big = listOf(tx("a", 8000.0, "Food", 12, 1), tx("b", 8000.0, "Food", 12, 2), tx("c", 8000.0, "Food", 1, 3))
    val capped = CardRewards.estimate(big, rules)
    val byId = capped.earned.associateBy { it.txnId }
    check("cap: Dec 1 earns 400.00", byId["a"]!!.paise == 40_000L && !byId["a"]!!.capped)
    check("cap: Dec 2 earns only the 100.00 left and says it was capped", byId["b"]!!.paise == 10_000L && byId["b"]!!.capped && byId["b"]!!.why.contains("cap"))
    check("cap: January (a new month) earns the full 400.00", byId["c"]!!.paise == 40_000L)

    // refund reverses reward and frees cap
    val withRefund = listOf(tx("a", 8000.0, "Food", 12, 1), tx("b", 8000.0, "Food", 12, 2),
        tx("r", 8000.0, "Food", 12, 5, extra = mapOf("isRefund" to true, "refundOf" to "a")))
    val rf = CardRewards.estimate(withRefund, rules).earned.associateBy { it.txnId }
    check("refund: the fully refunded purchase earns nothing", rf["a"]!!.paise == 0L && rf["a"]!!.why.contains("reversed"))
    check("refund: its share of the cap is freed, so the next purchase earns the full 400", rf["b"]!!.paise == 40_000L)
    val part = CardRewards.estimate(listOf(tx("a", 1000.0, "Shopping", 12, 1), tx("r", 400.0, "Shopping", 12, 3, extra = mapOf("isRefund" to true, "refundOf" to "a"))), rules)
    check("partial refund: reward follows the net 600 (6.00)", part.totalPaise == 600L && part.earned[0].why.contains("after a refund"))
    check("deleted spends and non-spends earn nothing", CardRewards.estimate(listOf(tx("a", 1000.0, "Shopping", 12, 1, extra = mapOf("isDeleted" to true)), tx("b", 1000.0, "Shopping", 12, 1, extra = mapOf("notExpense" to true))), rules).earned.isEmpty())
    check("rounding is down to the paisa (1% of 33.33 = 0.33)", CardRewards.estimate(listOf(tx("a", 33.33, "Shopping", 12, 1)), rules).totalPaise == 33L)

    // reconciliation: estimate never overwritten
    check("no statement figure: still an estimate", CardRewards.reconcile(1000, null).status == CardRewards.Status.ESTIMATED)
    check("same as statement: matched", CardRewards.reconcile(1000, 1000).status == CardRewards.Status.MATCHED)
    CardRewards.reconcile(1000, 940).let { check("different: mismatch shown with the gap, estimate kept", it.status == CardRewards.Status.MISMATCH && it.differencePaise == -60L && it.estimatePaise == 1000L) }

    // credits, redemption and expiry
    val credits = listOf(CardRewards.Credit("c1", d(1, 1), 50_000, expiryMonths = 12), CardRewards.Credit("c2", d(6, 1), 30_000, expiryMonths = 12))
    val now = d(12, 1)
    check("balance: credited minus redeemed", CardRewards.balance(credits, listOf(CardRewards.Redemption("r1", d(7, 1), 20_000)), now) == 60_000L)
    check("redemption uses the oldest reward first", CardRewards.balance(credits, listOf(CardRewards.Redemption("r1", d(7, 1), 50_000)), now) == 30_000L)
    check("an expired reward leaves the balance", CardRewards.balance(credits, emptyList(), d(2, 1) .let { java.util.Calendar.getInstance().apply { timeInMillis = it; add(java.util.Calendar.YEAR, 1) }.timeInMillis }) == 30_000L)
    check("balance never goes negative on an over-redemption", CardRewards.balance(credits, listOf(CardRewards.Redemption("r1", d(7, 1), 999_999)), now) >= 0L)
    check("never-expiring reward stays", CardRewards.balance(listOf(CardRewards.Credit("x", d(1, 1), 100)), emptyList(), d(12, 1) + 400L * 86_400_000L) == 100L)
    check("expiring soon lists only rewards that expire inside the window (c1 on 1 Jan 2027, not c2)", CardRewards.expiringSoon(credits, d(12, 1), 45).map { it.id } == listOf("c1"))

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
