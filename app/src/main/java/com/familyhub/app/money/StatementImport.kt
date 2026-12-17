package com.familyhub.app.money

/**
 * Turns alerts and statement lines into Finance entries linked to the right account or card,
 * with card bill payments and own transfers saved as money moved (never as spending).
 */
object StatementImport {

    private fun Map<String, Any?>.s(k: String): String = when (val v = this[k]) { null -> ""; is String -> v; else -> v.toString() }
    private fun Map<String, Any?>.n(k: String): Long? = (this[k] as? Number)?.toLong()

    private val METHODS = setOf("UPI", "Credit card", "Debit card", "Net banking", "Wallet", "FASTag", "Cash", "EMI", "Pay later", "Cheque", "Auto-debit", "Other")

    fun typeFor(t: ParsedTxn): String = when {
        t.isCardPayment -> "CARD_PAYMENT"
        t.isTransfer -> "TRANSFER"
        t.isCredit -> "INCOME"
        else -> "EXPENSE"
    }

    /** What an alert would be saved as, for the duplicate check. */
    fun candidate(t: ParsedTxn): Map<String, Any?> = mapOf(
        "type" to typeFor(t), "amountInr" to t.amount, "dateMillis" to t.dateMillis, "last4" to t.last4,
        "refNo" to t.refNo, "merchant" to t.merchant, "title" to t.merchant
    )

    private fun live(items: List<Map<String, Any?>>) = items.filter { it["isDeleted"] != true }

    private fun byLast4(items: List<Map<String, Any?>>, type: String, last4: String) =
        if (last4.length != 4) null else items.singleOrNull { it.s("type") == type && it.s("last4") == last4 }

    private fun accountOfDebit(items: List<Map<String, Any?>>, debit: Map<String, Any?>): Map<String, Any?>? {
        val id = debit.s("accountId")
        val name = debit.s("account")
        return items.singleOrNull { it.s("type") == "account" && Ledger.isPersonal(it) == Ledger.isPersonal(debit) &&
            if (id.isNotBlank()) it.s("id") == id else name.isNotBlank() && it.s("title") == name }
    }

    /** The only card from that bank, when the bank's own SMS does not name the card. */
    private fun cardOfBank(items: List<Map<String, Any?>>, bank: String): Map<String, Any?>? {
        if (bank.isBlank()) return null
        return items.singleOrNull { item -> item.s("type") == "card" &&
            AlertParser.bankName("", item.s("bank").ifBlank { item.s("title") }).ifBlank { item.s("bank") }.equals(bank, ignoreCase = true) }
    }

    /** A Finance entry for an SMS or email alert. */
    fun entryFor(t: ParsedTxn, allItems: List<Map<String, Any?>>, category: String): HashMap<String, Any?> {
        val items = live(allItems)
        val matches = items.filter { item ->
            val bank = item.s("bank").ifBlank { AlertParser.bankName("", item.s("title")).ifBlank {
                if (item.s("type") == "debit_card") accountOfDebit(items, item)?.s("bank").orEmpty() else ""
            } }
            t.bank.isNotBlank() && AlertParser.bankName("", bank).ifBlank { bank }.equals(t.bank, ignoreCase = true)
        }
        val knownType = when (t.instrument) {
            "account" -> "account"
            "credit" -> "card"
            "debit" -> "debit_card"
            else -> null
        }
        val source = matches.singleOrNull {
            it.s("type") in setOf("card", "debit_card", "account") && t.last4.length == 4 &&
                it.s("last4") == t.last4 && (knownType == null || it.s("type") == knownType)
        }
        val credit = source?.takeIf { it.s("type") == "card" }
        val debit = source?.takeIf { it.s("type") == "debit_card" }
        val acct = if (debit != null) accountOfDebit(matches, debit) else source?.takeIf { it.s("type") == "account" }
        val type = typeFor(t)
        val m = HashMap<String, Any?>()
        m["type"] = type
        m["amountInr"] = t.amount
        m["dateMillis"] = t.dateMillis
        m["merchant"] = t.merchant
        m["refNo"] = t.refNo
        m["last4"] = t.last4
        m["confidence"] = t.confidence
        if (source == null) m["sourceReviewRequired"] = true
        // A refund or reversal lowers spending in the month it arrives and is never counted as income.
        if (t.isRefund) { m["isRefund"] = true; m["notExpense"] = true }
        m["isPaid"] = true
        m["isDeleted"] = false
        m["notes"] = "Added from bank ${if (t.source == "SMS") "SMS" else "email"}" + (if (t.last4.isNotBlank()) " (ending ${t.last4})" else "") +
            (if (t.foreignCurrency.isNotBlank()) ". Charged in ${t.foreignText()}" +
                (if (t.rupeeUnknown) ", the rupee amount was not in the message: open this transaction and enter what your statement shows." else ", rupee amount as charged.") else "")
        // A spend in another currency keeps its currency and amount beside the rupee figure (never converted by guess).
        if (t.foreignCurrency.isNotBlank()) { m["foreignCurrency"] = t.foreignCurrency; m["foreignAmount"] = t.foreignAmount }
        if (t.rupeeUnknown) { m["sourceReviewRequired"] = true; m["rupeeAmountMissing"] = true }
        when (type) {
            "CARD_PAYMENT" -> {
                val card = credit ?: cardOfBank(items, t.bank).takeIf { t.last4.isBlank() }
                m["title"] = (card?.s("title") ?: t.bank.ifBlank { "Credit card" }) + " payment"
                m["category"] = "Credit card"
                if (card != null) { m["cardId"] = card.s("id"); m["card"] = card.s("title") }
                if (acct != null) { m["accountId"] = acct.s("id"); m["account"] = acct.s("title") }
            }
            "TRANSFER" -> {
                m["title"] = t.merchant.ifBlank { if (t.isCredit) "Money in (own transfer)" else "Own transfer" }
                m["category"] = "Transfer"
                if (acct != null) {
                    if (t.isCredit) { m["toAccountId"] = acct.s("id"); m["toAccount"] = acct.s("title") }
                    else { m["accountId"] = acct.s("id"); m["account"] = acct.s("title") }
                }
            }
            else -> {
                m["title"] = t.merchant.ifBlank { if (t.isCredit) "Money received" else "Payment" }
                m["category"] = category
                when {
                    credit != null -> {
                        m["paymentMethod"] = "Credit card"; m["card"] = credit.s("title"); m["cardId"] = credit.s("id"); m["cardKind"] = "credit"
                        // Money back on a card is a refund that lowers what is owed, not income.
                        if (t.isCredit) m["notExpense"] = true
                    }
                    debit != null -> {
                        m["paymentMethod"] = "Debit card"; m["card"] = debit.s("title"); m["cardId"] = debit.s("id"); m["cardKind"] = "debit"
                        if (acct != null) { m["accountId"] = acct.s("id"); m["account"] = acct.s("title") }
                    }
                    else -> {
                        m["paymentMethod"] = if (t.method in METHODS) t.method else "Other"
                        if (t.method == "Credit card") m["cardKind"] = "credit"
                        m["card"] = "None"
                        if (acct != null) { m["accountId"] = acct.s("id"); m["account"] = acct.s("title") }
                    }
                }
            }
        }
        return m
    }

    private fun issuerKey(bank: String): String =
        AlertParser.bankName("", bank).ifBlank { bank }.trim().lowercase(java.util.Locale.ROOT)

    private fun issuerOf(item: Map<String, Any?>): String =
        issuerKey(item.s("bank").ifBlank { AlertParser.bankName("", item.s("title")) })

    /** Require issuer and masked account evidence together, within the import space. */
    private fun settlementCard(narration: String, items: List<Map<String, Any?>>): Map<String, Any?>? =
        items.singleOrNull { card ->
            val issuer = card.s("bank").trim().replace(Regex("""(?i)\s+bank$"""), "")
            val last4 = card.s("last4")
            card.s("type") == "card" && card.s("id").isNotBlank() && issuer.isNotBlank() &&
                last4.matches(Regex("[0-9]{4}")) &&
                Regex("""(?i)(?<![\p{L}\p{N}])${Regex.escape(issuer)}(?:\s+bank)?\s*[-:/]?\s*(?:card\s*)?(?:ending(?:\s+(?:in|with))?\s*|[x*•]{2,}\s*)${last4}(?![\p{L}\p{N}])""")
                    .containsMatchIn(narration)
        }

    fun legacySettlementChange(record: Map<String, Any?>, narration: String, undo: Boolean): Map<String, Any?>? {
        if (record.s("source") != "statement_csv" || record["hasStatementSource"] != true ||
            !Ledger.isPosted(record) || Ledger.hasRefundLink(record) || record["importedRenewal"] == true ||
            listOf("dueKey", "loanId", "mergedInto", "duplicateOf", "subscriptionId")
                .any { record.s(it).isNotBlank() } ||
            !StatementParser.isBankCardPayment(narration)) return null
        return if (undo) {
            if (Ledger.type(record) != "CARD_PAYMENT" || record["statementSettlementCorrected"] != true) null
            else mapOf("type" to "EXPENSE", "statementSettlementCorrected" to false, "cardId" to "", "card" to "")
        } else {
            if (Ledger.type(record) != "EXPENSE" || record.s("cardId").isNotBlank() ||
                !Ledger.isSpend(record)) null
            else mapOf("type" to "CARD_PAYMENT", "statementSettlementCorrected" to true)
        }
    }

    private fun reportedInstrument(items: List<Map<String, Any?>>, t: ParsedTxn, type: String): Map<String, Any?>? {
        val issuer = issuerKey(t.bank)
        if (issuer.isBlank() || !t.last4.matches(Regex("[0-9]{4}"))) return null
        return items.singleOrNull { item ->
            if (item.s("type") != type || item.s("last4") != t.last4) return@singleOrNull false
            val bank = issuerOf(item).ifBlank {
                if (type == "debit_card") accountOfDebit(items, item)?.let(::issuerOf).orEmpty() else ""
            }
            bank == issuer
        }
    }

    /** Latest reported balance and available limit for each unambiguous instrument. */
    fun balanceUpdates(txns: List<ParsedTxn>, allItems: List<Map<String, Any?>>): List<Pair<Map<String, Any?>, Map<String, Any?>>> {
        val items = live(allItems)
        val balances = mutableMapOf<Map<String, Any?>, ParsedTxn>()
        val limits = mutableMapOf<Map<String, Any?>, ParsedTxn>()
        for (txn in txns) {
            if (txn.balance != null) {
                val account = when (txn.instrument) {
                    "account" -> reportedInstrument(items, txn, "account")
                    "debit" -> reportedInstrument(items, txn, "debit_card")?.let { accountOfDebit(items, it) }
                        ?.takeIf { issuerOf(it) == issuerKey(txn.bank) }
                    else -> null
                }
                if (account != null && txn.dateMillis > maxOf(account.n("lastSeenBalanceAt") ?: 0L, balances[account]?.dateMillis ?: 0L)) {
                    balances[account] = txn
                }
            }
            if (txn.availableLimit != null && txn.instrument == "credit") {
                val card = reportedInstrument(items, txn, "card")
                if (card != null && txn.dateMillis > maxOf(card.n("lastSeenAvailableAt") ?: 0L, limits[card]?.dateMillis ?: 0L)) {
                    limits[card] = txn
                }
            }
        }
        return balances.map { (account, txn) ->
            account to mapOf("lastSeenBalance" to txn.balance, "lastSeenBalanceAt" to txn.dateMillis, "lastSeenBalanceFrom" to txn.source)
        } + limits.map { (card, txn) ->
            card to mapOf("lastSeenAvailable" to txn.availableLimit, "lastSeenAvailableAt" to txn.dateMillis)
        }
    }

    /**
     * A Finance entry for one statement line. [target] is the account or credit card the statement belongs to
     * (null when the person chose not to link it). ATM cash goes to a Cash account when there is one.
     */
    fun entryForRow(r: StatementRow, target: Map<String, Any?>?, allItems: List<Map<String, Any?>>, category: String): HashMap<String, Any?> {
        val items = live(allItems).filter { target == null || Ledger.isPersonal(it) == Ledger.isPersonal(target) }
        val isCard = target?.s("type") == "card"
        val cash = items.firstOrNull { it.s("type") == "account" && (it.s("category") == "Cash" || it.s("category") == "Wallet") }
        val merchant = StatementParser.merchantOf(r.description)
        val m = HashMap<String, Any?>()
        m["amountInr"] = r.amount
        m["dateMillis"] = r.dateMillis
        m["merchant"] = merchant
        m["refNo"] = r.refNo
        m["isPaid"] = true
        m["isDeleted"] = false
        m["notes"] = "From statement: " + r.description.take(120)
        if (isCard) StatementParser.cardStatementKind(r.description, r.isCredit)?.let { m["cardStatementKind"] = it }
        fun linkAccount() { if (target != null && !isCard) { m["accountId"] = target.s("id"); m["account"] = target.s("title") } }
        when {
            isCard && r.isCredit && StatementParser.isCardPayment(r.description) -> {
                m["type"] = "CARD_PAYMENT"; m["title"] = target!!.s("title") + " payment"; m["category"] = "Credit card"
                m["cardId"] = target.s("id"); m["card"] = target.s("title")
            }
            isCard -> {
                m["type"] = if (r.isCredit) "INCOME" else "EXPENSE"
                m["title"] = merchant.ifBlank { if (r.isCredit) "Refund" else "Card purchase" }
                m["category"] = category
                m["paymentMethod"] = "Credit card"; m["cardKind"] = "credit"
                m["cardId"] = target!!.s("id"); m["card"] = target.s("title")
                // A refund or cashback lowers what is owed; it is not income.
                if (r.isCredit) m["notExpense"] = true
                if (r.isCredit && TxnParser.refundRx.containsMatchIn(r.description)) m["isRefund"] = true
            }
            !r.isCredit && StatementParser.isBankCardPayment(r.description) -> {
                m["type"] = "CARD_PAYMENT"; m["category"] = "Credit card"; linkAccount()
                val card = settlementCard(r.description, items)
                m["title"] = (card?.s("title") ?: "Credit card") + " payment"
                if (card != null) { m["cardId"] = card.s("id"); m["card"] = card.s("title") }
            }
            StatementParser.isSelfTransfer(r.description) -> {
                m["type"] = "TRANSFER"; m["title"] = merchant.ifBlank { "Own transfer" }; m["category"] = "Transfer"
                if (target != null) {
                    if (r.isCredit) { m["toAccountId"] = target.s("id"); m["toAccount"] = target.s("title") } else linkAccount()
                }
            }
            !r.isCredit && StatementParser.isAtm(r.description) && cash != null && cash.s("id") != target?.s("id") -> {
                m["type"] = "TRANSFER"; m["title"] = "ATM cash"; m["category"] = "Transfer"; linkAccount()
                m["toAccountId"] = cash.s("id"); m["toAccount"] = cash.s("title")
            }
            else -> {
                m["type"] = if (r.isCredit) "INCOME" else "EXPENSE"
                m["title"] = merchant.ifBlank { if (r.isCredit) "Money received" else "Payment" }
                if (r.isCredit && TxnParser.refundRx.containsMatchIn(r.description)) { m["isRefund"] = true; m["notExpense"] = true }
                m["category"] = category
                val d = r.description.lowercase()
                m["paymentMethod"] = when {
                    "upi" in d -> "UPI"
                    "neft" in d || "imps" in d || "rtgs" in d || "netbanking" in d || "net banking" in d -> "Net banking"
                    "atm" in d -> "Cash"
                    "pos" in d || "debit card" in d -> "Debit card"
                    else -> "Other"
                }
                m["card"] = "None"
                linkAccount()
            }
        }
        return m
    }

    /** Keep only an unambiguous latest balance from the records the person imported. */
    fun reportedBalance(rows: List<StatementRow>, now: Long): StatementRow? {
        val reported = rows.filter { it.dateMillis in 1..Ledger.endOfDay(now) && it.balance?.isFinite() == true }
        val date = reported.maxOfOrNull { Ledger.startOfDay(it.dateMillis) } ?: return null
        val onDate = reported.filter { Ledger.startOfDay(it.dateMillis) == date }
        return onDate.distinctBy { Ledger.paise(it.balance!!) }.singleOrNull()
    }

    private val issuerReference = Regex("[a-z0-9][a-z0-9_.-]{5,119}")
    private val placeholderReferences = setOf("unknown", "notavailable", "noref", "not_applicable")

    data class ImportKeys(val source: String, val prior: String?)

    fun stableReference(raw: String): String? {
        val value = raw.trim().lowercase(java.util.Locale.ROOT)
        return value.takeIf { it.matches(issuerReference) && it !in placeholderReferences && it.any { c -> c in '1'..'9' } }
    }

    /** Separate genuine same-day, same-amount rows when their issuer references distinguish them. */
    fun importKeys(row: StatementRow, target: Map<String, Any?>?, saved: List<Map<String, Any?>>): ImportKeys {
        val prior = rowKey(row, target)
        val reference = stableReference(row.refNo) ?: return ImportKeys(prior, null)
        if (saved.any { it.s("sourceKey") == prior && stableReference(it.s("refNo")) == reference }) return ImportKeys(prior, null)
        val day = java.time.Instant.ofEpochMilli(row.dateMillis).atZone(java.time.ZoneId.systemDefault()).toLocalDate()
        val identity = listOf(target?.s("id") ?: "none", day.toString(), Ledger.paise(row.amount).toString(),
            if (row.isCredit) "credit" else "debit", reference).joinToString("\u0000")
        val digest = java.security.MessageDigest.getInstance("SHA-256").digest(identity.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(java.util.Locale.ROOT, it.toInt() and 255) }
        return ImportKeys("stmt-ref-$digest", prior)
    }

    fun publicKey(source: String): String = "stmt-key-" + Ledger.statementReferenceKey(source)

    /** The key used before issuer references were included. */
    fun rowKey(r: StatementRow, target: Map<String, Any?>?): String =
        "stmt-" + (target?.s("id") ?: "none") + "-" + (r.dateMillis / 86_400_000L) + "-" + "%.2f".format(java.util.Locale.ROOT, r.amount) + "-" +
            (if (r.isCredit) "c" else "d") + "-" + r.description.lowercase().filter { it.isLetterOrDigit() }.take(24)
}
