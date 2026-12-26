package com.familyhub.app.money

/**
 * Credit-card rewards (v2.2). Rules are the person's own, shown before use. A reward is an ESTIMATE with an explanation until
 * the person matches it to a statement; a statement figure never overwrites the estimate (a mismatch is shown). A refunded
 * purchase earns less, and because the cap is re-worked from net spending a reversal also frees cap. Money is in paise.
 */
object CardRewards {
    enum class Period { MONTH, YEAR }
    enum class Status { ESTIMATED, MATCHED, MISMATCH }

    /**
     * One rule for one card. [category] and [merchant] null means "everything else on the card" (the base rate).
     * A merchant rule beats a category rule, which beats the base rate. [excluded] earns nothing (fuel, rent, wallet loads...).
     * [rateBps] is basis points of net spend (150 = 1.5 %). [capPaise] is the most this rule can earn in one [period]; null = no cap.
     */
    class Rule(
        val cardId: String, val category: String? = null, val merchant: String? = null,
        val rateBps: Int = 0, val excluded: Boolean = false, val capPaise: Long? = null, val period: Period = Period.MONTH
    ) {
        val id: String get() = "$cardId|${merchant.orEmpty().lowercase()}|${category.orEmpty().lowercase()}"
    }

    class Earned(val txnId: String, val paise: Long, val ruleId: String?, val why: String, val capped: Boolean)
    class Estimate(val earned: List<Earned>) {
        val totalPaise: Long get() = earned.sumOf { it.paise }
    }

    private fun cardKey(name: String) = name.trim().lowercase()

    /** The person's own rules. A rule without a card, or without a usable rate while not excluded, is left out and never guessed. */
    fun rulesOf(records: List<Map<String, Any?>>): List<Rule> = records.mapNotNull { r ->
        fun text(k: String) = (r[k] as? String).orEmpty().trim()
        fun number(k: String) = (r[k] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }
        val card = text("card").takeIf { it.isNotBlank() && it != "None" }
        val excluded = r["excluded"] == true
        val rate = number("ratePercent")?.takeIf { it <= 100 }
        if (r["isDeleted"] == true || card == null || (rate == null && !excluded)) null
        else Rule(cardKey(card), text("category").takeIf { it.isNotBlank() && it != ANY_CATEGORY }, text("merchant").takeIf { it.isNotBlank() },
            Math.round((rate ?: 0.0) * 100).toInt(), excluded, number("capInr")?.let(Ledger::paise), if (text("capPeriod") == "Each year") Period.YEAR else Period.MONTH)
    }
    /** Cards named in rules that are not among the saved cards, for example after a card was renamed. Their rules count for nothing until changed. */
    fun rulesWithoutCard(records: List<Map<String, Any?>>, cards: List<Map<String, Any?>>): List<String> {
        val known = cards.map { cardKey(str(it, "title")) }.toSet()
        return records.filter { live(it) }.map { str(it, "card") }.filter { it.isNotBlank() && it != "None" && cardKey(it) !in known }.distinctBy(::cardKey)
    }
    const val ANY_CATEGORY = "Everything else"

    /**
     * Real card spending, named by its card, for [estimate]: a card bill, a transfer or a planned entry earns nothing and is left out.
     * [cards] are the saved cards, so an entry linked by id finds its card's present name.
     */
    fun spendsOf(ledger: List<Map<String, Any?>>, cards: List<Map<String, Any?>>): List<Map<String, Any?>> {
        val names = cards.associate { Ledger.scopedKey(it) to str(it, "title") }
        return ledger.filter { live(it) }.mapNotNull { t ->
            if (str(t, "refundOf").isNotBlank()) return@mapNotNull t
            if (!Ledger.isSpend(t) || str(t, "dueKind") == "card") return@mapNotNull null
            val name = names[Ledger.isPersonal(t) to str(t, "cardId")] ?: str(t, "card")
            if (name.isBlank() || name == "None") null else t + ("cardId" to cardKey(name))
        }
    }

    /** The rewards of one card on spends from [from] until before [until]; caps are worked out over everything in [estimate]. */
    fun between(estimate: Estimate, spends: List<Map<String, Any?>>, card: String, from: Long, until: Long): List<Pair<Map<String, Any?>, Earned>> {
        val byId = spends.associateBy { str(it, "id") }
        return estimate.earned.mapNotNull { e -> byId[e.txnId]?.takeIf { str(it, "cardId") == cardKey(card) && at(it) in from until until }?.let { it to e } }
    }

    private fun live(t: Map<String, Any?>) = t["isDeleted"] != true
    private fun paise(t: Map<String, Any?>): Long = ((t["amountInr"] as? Number)?.toDouble() ?: 0.0).let { Ledger.paise(it) }
    private fun at(t: Map<String, Any?>): Long = (t["dateMillis"] as? Number)?.toLong() ?: 0L
    private fun str(t: Map<String, Any?>, k: String) = (t[k] as? String).orEmpty()

    /** The rule that applies to a purchase, or null when the card has no rule for it. */
    fun ruleFor(rules: List<Rule>, t: Map<String, Any?>): Rule? {
        val card = rules.filter { it.cardId == str(t, "cardId") }
        val merchant = MerchantRules.key(MerchantRules.merchantOf(t))
        card.firstOrNull { it.merchant != null && MerchantRules.key(it.merchant) == merchant && merchant.isNotBlank() }?.let { return it }
        val cat = str(t, "category")
        card.firstOrNull { it.merchant == null && it.category != null && it.category.equals(cat, true) }?.let { return it }
        return card.firstOrNull { it.merchant == null && it.category == null }
    }

    private fun periodKey(p: Period, millis: Long): String {
        val c = java.util.Calendar.getInstance().apply { timeInMillis = millis }
        return if (p == Period.YEAR) "${c.get(java.util.Calendar.YEAR)}" else "${c.get(java.util.Calendar.YEAR)}-${c.get(java.util.Calendar.MONTH)}"
    }

    /**
     * Estimated rewards for the card spends in [txns], in date order. Refunds linked by `refundOf` reduce the purchase they
     * refund before the rate and the cap are applied, so a reversal reverses its reward and returns its share of the cap.
     */
    fun estimate(txns: List<Map<String, Any?>>, rules: List<Rule>): Estimate {
        val spends = txns.filter { live(it) && str(it, "cardId").isNotBlank() && it["isRefund"] != true && it["notExpense"] != true && paise(it) > 0 }
        val refunded = HashMap<String, Long>()
        txns.filter { live(it) && (it["isRefund"] == true || str(it, "refundOf").isNotBlank()) && str(it, "refundOf").isNotBlank() }
            .forEach { refunded[str(it, "refundOf")] = (refunded[str(it, "refundOf")] ?: 0L) + paise(it) }
        val usedCap = HashMap<String, Long>()
        val out = ArrayList<Earned>()
        for (t in spends.sortedWith(compareBy({ at(it) }, { str(it, "id") }))) {
            val id = str(t, "id")
            val net = (paise(t) - (refunded[id] ?: 0L)).coerceAtLeast(0L)
            val rule = ruleFor(rules, t)
            when {
                rule == null -> out.add(Earned(id, 0, null, "No reward rule for this card", false))
                rule.excluded -> out.add(Earned(id, 0, rule.id, "Excluded: ${rule.merchant ?: rule.category ?: "this spend"} earns nothing", false))
                net == 0L -> out.add(Earned(id, 0, rule.id, "Fully refunded, so the reward is reversed", false))
                else -> {
                    val raw = net * rule.rateBps / 10_000
                    val key = rule.id + "|" + periodKey(rule.period, at(t))
                    val left = rule.capPaise?.let { it - (usedCap[key] ?: 0L) }
                    val paise = if (left == null) raw else raw.coerceIn(0L, left.coerceAtLeast(0L))
                    usedCap[key] = (usedCap[key] ?: 0L) + paise
                    val why = "${rule.rateBps / 100}.${"%02d".format(rule.rateBps % 100)}% of net spend" + (if (net != paise(t)) " after a refund" else "") +
                        if (left != null && paise < raw) ", limited by the ${rule.period.name.lowercase()} cap" else ""
                    out.add(Earned(id, paise, rule.id, why, left != null && paise < raw))
                }
            }
        }
        return Estimate(out)
    }

    /** Compare the estimate with what the statement credited. The estimate is never replaced; a gap is shown. */
    class Reconciliation(val status: Status, val estimatePaise: Long, val statementPaise: Long?, val differencePaise: Long)
    fun reconcile(estimatePaise: Long, statementPaise: Long?): Reconciliation = when {
        statementPaise == null -> Reconciliation(Status.ESTIMATED, estimatePaise, null, 0L)
        statementPaise == estimatePaise -> Reconciliation(Status.MATCHED, estimatePaise, statementPaise, 0L)
        else -> Reconciliation(Status.MISMATCH, estimatePaise, statementPaise, statementPaise - estimatePaise)
    }

    /** A reward actually credited by the bank. It expires [expiryMonths] after crediting (0 = never). */
    class Credit(val id: String, val atMillis: Long, val paise: Long, val expiryMonths: Int = 0)
    class Redemption(val id: String, val atMillis: Long, val paise: Long)

    /** Balance at [now]: credited, minus redeemed, minus expired. Redemptions use the oldest rewards first. Never negative. */
    fun balance(credits: List<Credit>, redemptions: List<Redemption>, now: Long): Long {
        fun expiry(c: Credit): Long = if (c.expiryMonths <= 0) Long.MAX_VALUE else java.util.Calendar.getInstance().apply { timeInMillis = c.atMillis; add(java.util.Calendar.MONTH, c.expiryMonths) }.timeInMillis
        val live = credits.filter { it.atMillis <= now }.sortedBy { it.atMillis }.map { it to it.paise }.toMutableList()
        for (r in redemptions.filter { it.atMillis <= now }.sortedBy { it.atMillis }) {
            var need = r.paise
            for (i in live.indices) {
                if (need <= 0) break
                val (c, left) = live[i]
                if (expiry(c) <= r.atMillis) continue   // already expired when redeemed
                val take = minOf(left, need); live[i] = c to (left - take); need -= take
            }
        }
        return live.filter { expiry(it.first) > now }.sumOf { it.second }
    }

    /** Rewards that will expire within [days] of [now], oldest first. */
    fun expiringSoon(credits: List<Credit>, now: Long, days: Int): List<Credit> = credits.filter { c ->
        c.expiryMonths > 0 && java.util.Calendar.getInstance().apply { timeInMillis = c.atMillis; add(java.util.Calendar.MONTH, c.expiryMonths) }.timeInMillis.let { it > now && it <= now + days * 86_400_000L }
    }.sortedBy { it.atMillis }
}
