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
    /** One change to make; [collection] is "expenses" for entries and "items" for accounts and cards. */
    data class Fix(val rec: Map<String, Any?>, val fields: Map<String, Any?>, val why: String, val collection: String = "expenses")

    /**
     * Safe, reversible fixes: extra copies in high-confidence duplicate groups are moved to Recently deleted
     * (keeping the most detailed one), and card bill payments saved as spending stop counting as spending.
     */
    /**
     * Entries that name a card or account number (ending 1234) but aren't linked to it: links them to the matching
     * credit card, debit card (and its bank account) or account, and sets the payment method.
     */
    fun linkFixes(items: List<Map<String, Any?>>, txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()): List<Fix> {
        val scopedItems = items.filter { Ledger.live(it) }.groupBy(Ledger::isPersonal)
        val endRx = Regex("(?i)(?:ending|xx+|\\*+|a/c\\s*(?:no\\.?)?\\s*x*|card\\s*(?:no\\.?)?\\s*x*)\\s*([0-9]{4})\\b")
        val out = ArrayList<Fix>()
        for (t in txns.filter { Ledger.live(it) }) {
            val scoped = scopedItems[Ledger.isPersonal(t)].orEmpty()
            val linked = t.s("cardId").isNotBlank() || t.s("accountId").isNotBlank() || t.s("toAccountId").isNotBlank() ||
                (t.s("card").isNotBlank() && t.s("card") != "None") || t.s("account").isNotBlank()
            val text = (t.s("title") + " " + t.s("notes") + " " + t.s("merchant")).lowercase()
            val pm = t.s("paymentMethod")
            val ty0 = Ledger.type(t)
            if (linked) {
                // Already linked to an account (not a card): only fill a missing payment method from the entry's words.
                val onCard = t.s("cardId").isNotBlank() || (t.s("card").isNotBlank() && t.s("card") != "None")
                val m = if (!onCard && ty0 != "TRANSFER" && ty0 != "CARD_PAYMENT" && (pm.isBlank() || pm == "Other")) methodFromText(text) else null
                if (m != null) out.add(Fix(t, mapOf("paymentMethod" to m, "updatedAt" to now), "Linked payment method: $m"))
                continue
            }
            if (t["sourceReviewRequired"] == true) continue
            val l4 = t.s("last4").ifBlank { endRx.find(t.s("notes") + " " + t.s("title"))?.groupValues?.get(1).orEmpty() }
            if (l4.length != 4) {
                val m = if ((pm.isBlank() || pm == "Other") && ty0 != "TRANSFER" && ty0 != "CARD_PAYMENT") methodFromText(text) else null
                // The bank's own alert with no number: link it only when you have exactly one account and no card with that bank.
                val bankHit = if (ty0 == "CARD_PAYMENT" || !t.s("notes").startsWith("Added from bank")) null else {
                    val words = scoped.filter { it.s("type") in setOf("account", "card", "debit_card") }
                        .map { it.s("bank").substringBefore(' ').lowercase() }.filter { it.length >= 3 }.distinct()
                        .filter { w -> Regex("\\b" + Regex.escape(w) + "\\b").containsMatchIn(text) }
                    words.singleOrNull()?.let { w ->
                        val same = scoped.filter { it.s("bank").lowercase().startsWith(w) && it.s("type") in setOf("account", "card", "debit_card") }
                        same.singleOrNull()?.takeIf { it.s("type") == "account" }
                    }
                }
                if (bankHit != null) {
                    val f = HashMap<String, Any?>(); f["accountId"] = bankHit.s("id"); f["account"] = bankHit.s("title"); f["updatedAt"] = now
                    if (m != null) f["paymentMethod"] = m
                    out.add(Fix(t, f, "Linked to " + bankHit.s("title") + " (your only " + bankHit.s("bank") + " account)"))
                } else if (m != null) out.add(Fix(t, mapOf("paymentMethod" to m, "updatedAt" to now), "Linked payment method: $m"))
                continue
            }
            val targetType = when {
                ty0 == "TRANSFER" -> "account"
                ty0 == "CARD_PAYMENT" || pm == "Credit card" -> "card"
                pm == "Debit card" -> "debit_card"
                else -> null
            }
            val source = scoped.singleOrNull {
                it.s("type") in setOf("account", "card", "debit_card") && it.s("last4") == l4 &&
                    (targetType == null || it.s("type") == targetType)
            } ?: continue
            val f = HashMap<String, Any?>()
            when (source.s("type")) {
                "card" -> {
                    f["cardId"] = source.s("id"); f["card"] = source.s("title")
                    if (ty0 != "CARD_PAYMENT") { f["cardKind"] = "credit"; f["paymentMethod"] = "Credit card" }
                }
                "debit_card" -> {
                    f["cardId"] = source.s("id"); f["card"] = source.s("title")
                    f["cardKind"] = "debit"; f["paymentMethod"] = "Debit card"
                    val accountId = source.s("accountId")
                    val accountName = source.s("account")
                    val account = scoped.singleOrNull { it.s("type") == "account" &&
                        if (accountId.isNotBlank()) it.s("id") == accountId else accountName.isNotBlank() && it.s("title") == accountName }
                    if (account != null) { f["accountId"] = account.s("id"); f["account"] = account.s("title") }
                }
                "account" -> {
                    f["accountId"] = source.s("id"); f["account"] = source.s("title")
                    if (ty0 != "TRANSFER" && (pm.isBlank() || pm == "Other")) methodFromText(text)?.let { f["paymentMethod"] = it }
                }
            }
            if (f.isEmpty()) continue
            f["last4"] = l4; f["updatedAt"] = now
            out.add(Fix(t, f, "Linked to " + ((f["card"] ?: f["account"]) as? String).orEmpty() + " (ending $l4)"))
        }
        return out
    }

    /** The payment method named in an entry's text: UPI, net banking, cash (ATM) or wallet. Null when it says nothing clear. */
    fun methodFromText(text: String): String? {
        val t = text.lowercase()
        return when {
            Regex("\\bfastag\\b|\\bnetc\\b|\\btoll\\b").containsMatchIn(t) -> "FASTag"
            Regex("\\bupi\\b|\\bvpa\\b|@ok(?:axis|hdfc|icici|sbi)|@ybl|@paytm|@upi|@ibl|@axl|gpay|phonepe|bhim").containsMatchIn(t) -> "UPI"
            Regex("\\b(neft|imps|rtgs|net ?banking|netbanking)\\b").containsMatchIn(t) -> "Net banking"
            Regex("\\batm\\b|cash withdrawal|\\bcash\\b").containsMatchIn(t) -> "Cash"
            Regex("\\b(wallet|paytm wallet|amazon pay|mobikwik)\\b").containsMatchIn(t) -> "Wallet"
            else -> null
        }
    }

    /**
     * UPI and net-banking spends with no card or account, when you have exactly one bank account: that account is
     * the only place they can have come from. Offered under Fix automatically (you confirm), never applied by itself.
     */
    fun onlyAccountFixes(items: List<Map<String, Any?>>, txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()): List<Fix> {
        val accounts = items.filter { Ledger.live(it) && it.s("type") == "account" }
        return txns.filter { t -> Ledger.live(t) && Ledger.isSpend(t) && t["sourceReviewRequired"] != true &&
            t.s("paymentMethod") in setOf("UPI", "Net banking") &&
            t.s("cardId").isBlank() && t.s("accountId").isBlank() && (t.s("card").isBlank() || t.s("card") == "None") && t.s("account").isBlank() }
            .mapNotNull { txn ->
                val only = accounts.singleOrNull { Ledger.isPersonal(it) == Ledger.isPersonal(txn) } ?: return@mapNotNull null
                Fix(txn, mapOf("accountId" to only.s("id"), "account" to only.s("title"), "updatedAt" to now), "Linked to " + only.s("title") + " (your only bank account)")
            }
    }

    /** The link fixes that are safe to apply without asking: only for entries the app imported from the bank. */
    fun autoLinkFixes(items: List<Map<String, Any?>>, txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()): List<Fix> =
        linkFixes(items, txns, now).filter { it.rec.s("notes").startsWith("Added from bank") || it.rec.s("sourceKey").isNotBlank() }

    /**
     * Accounts with no opening balance but a balance the bank reported (an alert's "Avl Bal"): the opening balance is
     * set so the app's balance equals the bank's on that day. Nothing is guessed when the bank never said.
     */
    fun accountFixes(items: List<Map<String, Any?>>, txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()): List<Fix> {
        val live = items.filter { Ledger.live(it) }
        val debit = live.filter { it.s("type") == "debit_card" }
        return live.filter { it.s("type") == "account" && (it.n("openingBalance") == null || it.l("openingDateMillis") == null) }.mapNotNull { a ->
            val seen = a.n("lastSeenBalance") ?: return@mapNotNull null
            val at = a.l("lastSeenBalanceAt") ?: return@mapNotNull null
            val day = Ledger.startOfDay(at)
            // What already moved that day before the bank's figure, so the start-of-day balance is right.
            val moved = Ledger.accountBalance(a + mapOf("openingBalance" to 0.0, "openingDateMillis" to day), txns, debit, at).balance
            val opening = Ledger.round2(seen - moved)
            Fix(a, mapOf("openingBalance" to opening, "openingDateMillis" to day, "updatedAt" to now),
                "Opening balance for ${a.s("title")} from the bank's ${"%,.0f".format(seen)} on that day", "items")
        }
    }

    fun autoFixes(txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis(), items: List<Map<String, Any?>> = emptyList()): List<Fix> {
        val tx = txns.filter { Ledger.live(it) }
        val linked = linkFixes(items, tx, now)
        val linkedIds = linked.map { Ledger.isPersonal(it.rec) to it.rec["id"] }.toSet()
        val out = ArrayList<Fix>(linked + onlyAccountFixes(items, tx, now).filter { (Ledger.isPersonal(it.rec) to it.rec["id"]) !in linkedIds })
        runCatching { Duplicates.find(tx) }.getOrDefault(emptyList()).filter { it.confidence == Duplicates.Confidence.HIGH }.forEach { g ->
            g.remove.forEach { r -> out.add(Fix(r, Duplicates.removeFields(g.keep, now), "Duplicate of " + (g.keep["title"] as? String).orEmpty())) }
        }
        tx.filter { Ledger.type(it) == "EXPENSE" && it["notExpense"] != true &&
            Regex("(?i)credit ?card (bill|payment)|cc bill|card payment").containsMatchIn((it["title"] as? String).orEmpty() + " " + (it["notes"] as? String).orEmpty()) }
            .forEach { out.add(Fix(it, mapOf("notExpense" to true, "updatedAt" to now), "Card bill payment, not new spending")) }
        if (items.isNotEmpty()) out.addAll(accountFixes(items, txns, now))
        return out
    }

    /** Accounts that have a number on bank messages (savings, salary, current, joint). Wallets, FASTag, cash and the like don't. */
    fun needsLast4(a: Map<String, Any?>): Boolean {
        // The account type is saved in "category" (Savings, Salary, Current, Joint, Cash, Wallet, Other).
        val kind = (a["category"] as? String).orEmpty().trim().lowercase()
        return kind.isEmpty() || kind in setOf("savings", "salary", "current", "joint", "bank", "nre", "nro", "od", "overdraft")
    }

    data class ReviewGroup(val title: String, val entries: List<Map<String, Any?>>)

    /** Suggestions use scoped records and remain read-only until the user opens an entry. */
    fun reviewGroups(
        items: List<Map<String, Any?>>,
        txns: List<Map<String, Any?>>,
        now: Long = System.currentTimeMillis()
    ): List<ReviewGroup> {
        val rows = txns.filter { Ledger.live(it) && it.s("id").isNotBlank() }
        val excluded = setOf("DISPUTED", "REVERSED")
        val available = rows.filter {
            (it.l("dateMillis") ?: 0L) in 1..Ledger.endOfDay(now) &&
                Ledger.isPosted(it) && it.s("status").trim().uppercase(java.util.Locale.ROOT) !in excluded
        }
        val claimed = rows.map { Ledger.isPersonal(it) to it.s("dueKey") }.toSet()
        val instruments = items.groupBy(Ledger::isPersonal)
        val deleted = instruments.mapValues { Recategorize.deletedCategoryNames(it.value) }
        return listOf(
            ReviewGroup("Unposted transactions", rows.filter {
                Ledger.type(it) in setOf("EXPENSE", "INCOME", "TRANSFER", "CARD_PAYMENT") && !Ledger.isPosted(it)
            }),
            ReviewGroup("Unmatched refunds", available.filter {
                Ledger.type(it) == "INCOME" && (it["isRefund"] == true || it["pendingLoanCredit"] == true) && it.s("refundOf").isBlank()
            }),
            ReviewGroup("Possible subscription renewals", available.filter { row ->
                Recategorize.imported(row) && Ledger.matchImportedRenewal(row, items, now)?.let {
                    (Ledger.isPersonal(row) to it.key) !in claimed
                } == true
            }),
            ReviewGroup("Transfers to reconcile", available.filter {
                Ledger.type(it) == "TRANSFER" &&
                    ((it.s("accountId").isBlank() && it.s("account").isBlank()) ||
                        (it.s("toAccountId").isBlank() && it.s("toAccount").isBlank()))
            }),
            ReviewGroup("Needs a category", available.filter {
                Ledger.isSpend(it) && Recategorize.uncategorised(it, deleted[Ledger.isPersonal(it)].orEmpty())
            }),
            ReviewGroup("Needs a payment source", available.filter {
                val sources = instruments[Ledger.isPersonal(it)].orEmpty()
                if (Ledger.type(it) == "CARD_PAYMENT") {
                    sources.none { card -> card.s("type") == "card" && Ledger.touchesCard(it, card) }
                } else {
                    Ledger.isSpend(it) && (it["sourceReviewRequired"] == true || Recategorize.untagged(it, sources))
                }
            })
        ).filter { it.entries.isNotEmpty() }
    }

    fun check(items: List<Map<String, Any?>>, txns: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()): List<Issue> {
        val out = ArrayList<Issue>()
        val live = items.filter { Ledger.live(it) }
        val tx = txns.filter { Ledger.live(it) }
        val accounts = live.filter { it.s("type") == "account" }
        val debit = live.filter { it.s("type") == "debit_card" }
        val cards = live.filter { it.s("type") == "card" }

        // D03: only bank accounts and cards have a number on the bank SMS. Wallets, FASTag, cash, UPI and prepaid
        // sources never need last 4 digits.
        val noNumber = (accounts.filter { needsLast4(it) } + cards + debit).filter { it.s("last4").isBlank() }
        if (noNumber.isNotEmpty()) out.add(Issue(2, "${noNumber.size} cards or accounts without their last 4 digits",
            noNumber.take(3).joinToString { it.s("title") } + (if (noNumber.size > 3) "…" else "") +
                ". Add the last 4 digits (as on the bank SMS) so new entries link to them by themselves.",
            if (noNumber.any { it.s("type") == "account" }) "accounts" else "cards", noNumber.size))
        // The same last 4 digits on two accounts or cards: one was probably saved from the wrong bank's message.
        val sameNumber = (accounts + cards + debit).filter { it.s("last4").length == 4 }.groupBy { it.s("last4") }.filter { it.value.size > 1 }
        sameNumber.forEach { (l4, list) ->
            out.add(Issue(2, "Ending $l4 is on ${list.size} accounts or cards",
                list.joinToString(" and ") { it.s("title") } + " share the same last 4 digits. If one was added by mistake, delete it; " +
                    "otherwise entries ending $l4 may be linked to the wrong one.", if (list.any { it.s("type") == "account" }) "accounts" else "cards", list.size))
        }
        for (a in accounts) {
            if (a.n("openingBalance") == null || a.l("openingDateMillis") == null)
                out.add(Issue(1, "${a.s("title")}: no opening balance", "Every balance starts from it. Add the balance on a date you know.", "accounts"))
            val seen = a.n("lastSeenBalance"); val at = a.l("lastSeenBalanceAt")
            if (seen != null && at != null) {
                val app = Ledger.accountBalance(a, tx, debit, Ledger.reportCutoff(a, at)).balance
                val off = Ledger.round2(seen - app)
                if (kotlin.math.abs(off) >= 1) out.add(Issue(1, "${a.s("title")}: differs from the bank by ${inr(off)}",
                    "The bank said ${inr(seen)}; SARAH AI has ${inr(app)}. Usually missing or doubled entries; or tap Match to correct it.", "acct:" + Ledger.instrumentRouteKey(a)))
            }
        }
        for (c in cards) {
            val limit = c.n("limitInr")
            if (limit == null || limit <= 0) out.add(Issue(2, "${c.s("title")}: no credit limit", "Add the limit so available credit and the bank comparison work.", "card_list"))
            val report = Ledger.reportedCardCredit(c, now)
            if (report != null && limit != null && limit > 0) {
                val closing = Ledger.endOfDay(report.seenAt)
                val opening = c.l("openingDateMillis")
                val calculated = if (opening == null || Ledger.startOfDay(opening) <= closing)
                    Ledger.cardStatus(c, tx, closing).available else null
                if (calculated != null && kotlin.math.abs(report.available - calculated) >= 1) {
                    val diff = Ledger.round2(report.available - calculated)
                    out.add(Issue(1, "${c.s("title")}: issuer credit differs by ${inr(diff)}",
                        "On the report date, the issuer showed ${inr(report.available)} available and SARAH AI calculated ${inr(calculated)} using the saved limit.",
                        "ccard:" + Ledger.instrumentRouteKey(c)))
                }
            }
        }
        val spendNoSource = tx.filter { t -> Ledger.isSpend(t) && Recategorize.untagged(t, live) }
        if (spendNoSource.isNotEmpty()) out.add(Issue(2, "${spendNoSource.size} spends with no account or card",
            "They count as spending but don't change any balance. Tap to see exactly these and set where each was paid from.", "transactions_untagged", spendNoSource.size))
        val transfersNoTo = tx.filter { Ledger.type(it) == "TRANSFER" && it.s("toAccountId").isBlank() && it.s("toAccount").isBlank() }
        if (transfersNoTo.isNotEmpty()) out.add(Issue(2, "${transfersNoTo.size} transfers with no destination",
            "Money leaves one account but never arrives. Pick the account it went to.", "transactions", transfersNoTo.size))
        val billAsSpend = tx.filter { Ledger.type(it) == "EXPENSE" && it["notExpense"] != true && Regex("(?i)credit ?card (bill|payment)|cc bill|card payment").containsMatchIn(it.s("title") + " " + it.s("notes")) }
        if (billAsSpend.isNotEmpty()) out.add(Issue(1, "${billAsSpend.size} card bill payments counted as spending",
            "Paying a card bill is not new spending (the purchases already were). Change them to Card payment.", "transactions", billAsSpend.size))
        val links = linkFixes(items, tx, now)
        if (links.isNotEmpty()) out.add(Issue(1, "${links.size} entries not linked to their card or account",
            "They mention a card or account number (ending 1234) you have saved. Fix automatically links them and sets the payment method.", "accuracy", links.size))
        val dups = runCatching { Duplicates.find(tx) }.getOrDefault(emptyList())
        if (dups.isNotEmpty()) out.add(Issue(1, "${dups.size} possible duplicate entries", "The same payment saved twice (for example from SMS and email). Review and keep one.", "duplicates", dups.size))
        // D02: one rule (Recategorize.uncategorised): no category, a deleted one, or Other filled in by an import and
        // never chosen. Other that a person chose is a real category and is counted apart.
        val deleted = Recategorize.deletedCategoryNames(items)
        val uncategorised = tx.count { Ledger.isSpend(it) && Recategorize.uncategorised(it, deleted) }
        if (uncategorised > 0) out.add(Issue(2, "$uncategorised spends need a category",
            "No category yet, or put in Other by an import. Tap to see exactly these and choose a category for each (or several at once).",
            "transactions_uncategorised", uncategorised))
        // D08: an EMI saved in the app and the bank's own debit for the same payment both counting as spending.
        val doubles = runCatching { EmiLink.possibleDoubles(tx) }.getOrDefault(emptyList())
        if (doubles.isNotEmpty()) out.add(Issue(1, "${doubles.size} EMI ${if (doubles.size == 1) "payment" else "payments"} may be counted twice",
            "An EMI saved here and a bank debit of the same amount within 3 days. Open the bank debit and choose Link to loan EMI: it becomes the payment and the other entry stops counting.",
            "transactions_emi_doubles", doubles.size))
        val inOther = tx.count { Ledger.isSpend(it) && !Recategorize.uncategorised(it, deleted) && FinanceMonth.normName(it.s("category")) == "other" }
        if (inOther >= 20) out.add(Issue(3, "$inOther spends filed under Other",
            "Other is a real category, but reports are clearer with specific ones. Tap to review them.", "transactions_other", inOther))
        return out.sortedBy { it.severity }
    }
}
