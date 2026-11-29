package com.familyhub.app.money

/**
 * Finds what makes account and card figures wrong: missing opening balances, balances that differ from what the bank
 * last said, cards whose used limit differs from the bank alert, entries with no account or card, duplicates, card
 * bills counted as spending, and transfers without a destination. Pure; the screen shows each with a fix.
 */
object Accuracy {
    data class Issue(val severity: Int, val title: String, val detail: String, val route: String, val count: Int = 1)

    private fun Map<String, Any?>.s(k: String) = (this[k] as? String).orEmpty()
    private fun Map<String, Any?>.n(k: String) = (this[k] as? Number)?.toDouble()
    private fun Map<String, Any?>.l(k: String) = (this[k] as? Number)?.toLong()
    private fun inr(v: Double) = "₹" + String.format("%,.0f", kotlin.math.abs(v))

    /** A change to one record: the record and the fields to set. */
    data class Fix(val rec: Map<String, Any?>, val fields: Map<String, Any?>, val why: String)

    /**
     * Safe, reversible fixes: extra copies in high-confidence duplicate groups are moved to Recently deleted
     * (keeping the most detailed one), and card bill payments saved as spending stop counting as spending.
     */
    fun autoFixes(txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()): List<Fix> {
        val tx = txns.filter { Ledger.live(it) }
        val out = ArrayList<Fix>()
        runCatching { Duplicates.find(tx) }.getOrDefault(emptyList()).filter { it.confidence == Duplicates.Confidence.HIGH }.forEach { g ->
            g.remove.forEach { r -> out.add(Fix(r, Duplicates.removeFields(g.keep, now), "Duplicate of " + (g.keep["title"] as? String).orEmpty())) }
        }
        tx.filter { Ledger.type(it) == "EXPENSE" && it["notExpense"] != true &&
            Regex("(?i)credit ?card (bill|payment)|cc bill|card payment").containsMatchIn((it["title"] as? String).orEmpty() + " " + (it["notes"] as? String).orEmpty()) }
            .forEach { out.add(Fix(it, mapOf("notExpense" to true, "updatedAt" to now), "Card bill payment, not new spending")) }
        return out
    }

    fun check(items: List<Map<String, Any?>>, txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()): List<Issue> {
        val out = ArrayList<Issue>()
        val live = items.filter { Ledger.live(it) }
        val tx = txns.filter { Ledger.live(it) }
        val accounts = live.filter { it.s("type") == "account" }
        val debit = live.filter { it.s("type") == "debit_card" }
        val cards = live.filter { it.s("type") == "card" }

        for (a in accounts) {
            if (a.n("openingBalance") == null || a.l("openingDateMillis") == null)
                out.add(Issue(1, "${a.s("title")}: no opening balance", "Every balance starts from it. Add the balance on a date you know.", "accounts"))
            val seen = a.n("lastSeenBalance"); val at = a.l("lastSeenBalanceAt")
            if (seen != null && at != null) {
                val app = Ledger.accountBalance(a, tx, debit, Ledger.endOfDay(at)).balance
                val off = Ledger.round2(seen - app)
                if (kotlin.math.abs(off) >= 1) out.add(Issue(1, "${a.s("title")}: differs from the bank by ${inr(off)}",
                    "The bank said ${inr(seen)}; ALZÉRA has ${inr(app)}. Usually missing or doubled entries; or tap Match to correct it.", "acct:" + a.s("id")))
            }
        }
        for (c in cards) {
            val st = Ledger.cardStatus(c, tx, now)
            val avail = c.n("lastSeenAvailable"); val lim = st.limit
            if (lim == null || lim <= 0) out.add(Issue(2, "${c.s("title")}: no credit limit", "Add the limit so available credit and the bank comparison work.", "card_list"))
            if (avail != null && lim != null && lim > 0) {
                val diff = Ledger.round2((lim - avail) - st.outstanding)
                if (kotlin.math.abs(diff) >= 1) out.add(Issue(1, "${c.s("title")}: differs from the bank by ${inr(diff)}",
                    "Bank alert: ${inr(lim - avail)} used; ALZÉRA: ${inr(st.outstanding)}. Import the card statement to fill the gap.", "statement_import"))
            }
        }
        val spendNoSource = if (accounts.isEmpty() && cards.isEmpty()) emptyList() else
            tx.filter { t -> Ledger.isSpend(t) && accounts.none { Ledger.touchesAccount(t, it, debit) } && cards.none { Ledger.touchesCard(t, it) } &&
                !t.s("paymentMethod").equals("Cash", true) }
        if (spendNoSource.isNotEmpty()) out.add(Issue(2, "${spendNoSource.size} spends with no account or card",
            "They count as spending but don't change any balance. Set where each was paid from.", "transactions", spendNoSource.size))
        val transfersNoTo = tx.filter { Ledger.type(it) == "TRANSFER" && it.s("toAccountId").isBlank() && it.s("toAccount").isBlank() }
        if (transfersNoTo.isNotEmpty()) out.add(Issue(2, "${transfersNoTo.size} transfers with no destination",
            "Money leaves one account but never arrives. Pick the account it went to.", "transactions", transfersNoTo.size))
        val billAsSpend = tx.filter { Ledger.type(it) == "EXPENSE" && it["notExpense"] != true && Regex("(?i)credit ?card (bill|payment)|cc bill|card payment").containsMatchIn(it.s("title") + " " + it.s("notes")) }
        if (billAsSpend.isNotEmpty()) out.add(Issue(1, "${billAsSpend.size} card bill payments counted as spending",
            "Paying a card bill is not new spending (the purchases already were). Change them to Card payment.", "transactions", billAsSpend.size))
        val dups = runCatching { Duplicates.find(tx) }.getOrDefault(emptyList())
        if (dups.isNotEmpty()) out.add(Issue(1, "${dups.size} possible duplicate entries", "The same payment saved twice (for example from SMS and email). Review and keep one.", "duplicates", dups.size))
        val uncategorised = tx.count { Ledger.isSpend(it) && (it.s("category").isBlank() || it.s("category") == "Other") }
        if (uncategorised >= 5) out.add(Issue(3, "$uncategorised spends without a category", "Reports and budgets are clearer with categories.", "categories", uncategorised))
        return out.sortedBy { it.severity }
    }
}
