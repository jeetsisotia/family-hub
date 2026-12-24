import com.familyhub.app.money.Accuracy

// Data accuracy rules: linking entries to cards/accounts, payment methods, missing card numbers.
var fails = 0
fun check(name: String, ok: Boolean) { if (!ok) { fails++; println("FAIL $name") } else println("ok   $name") }

fun main() {
    forecastChecks(::check)
    finHealthChecks(::check)
    val now = 1_800_000_000_000L
    val items = listOf(
        mapOf("id" to "c1", "type" to "card", "title" to "HDFC Regalia", "bank" to "HDFC Bank", "last4" to "4321"),
        mapOf("id" to "d1", "type" to "debit_card", "title" to "ICICI Debit", "bank" to "ICICI", "last4" to "5555", "accountId" to "a2"),
        mapOf("id" to "a1", "type" to "account", "title" to "SBI Savings", "bank" to "SBI", "last4" to "9988"),
        mapOf("id" to "a2", "type" to "account", "title" to "ICICI Salary", "bank" to "ICICI", "last4" to "7777"),
        mapOf("id" to "a3", "type" to "account", "title" to "Kotak", "bank" to "Kotak"))
    fun e(id: String, vararg kv: Pair<String, Any?>) = mapOf("id" to id, "type" to "EXPENSE", "amountInr" to 100.0, "dateMillis" to now) + kv
    val tx = listOf(
        e("t1", "title" to "Amazon", "last4" to "4321", "card" to "None", "notes" to "Added from bank SMS (ending 4321)"),
        e("t2", "title" to "Rent", "notes" to "Added from bank SMS (ending 9988) via UPI"),
        e("t3", "title" to "Tea", "cardId" to "c1"),
        e("t4", "title" to "Paid to ravi@ybl", "paymentMethod" to "Other"),
        e("t5", "title" to "ATM withdrawal", "accountId" to "a1"),
        e("t6", "title" to "Groceries", "paymentMethod" to "Cash"),
        e("t7", "title" to "Swiggy", "notes" to "Added from bank SMS sbi"),
        e("t8", "title" to "Fuel", "last4" to "5555"),
        e("t9", "title" to "Typed by hand", "last4" to "4321"))
    val fx = Accuracy.linkFixes(items, tx, now).associateBy { it.rec["id"] }
    check("credit card by last4", fx["t1"]?.fields?.get("cardId") == "c1" && fx["t1"]?.fields?.get("paymentMethod") == "Credit card")
    check("account from notes, UPI method", fx["t2"]?.fields?.get("accountId") == "a1" && fx["t2"]?.fields?.get("paymentMethod") == "UPI")
    check("already on a card: untouched", fx["t3"] == null)
    check("UPI id gives UPI", fx["t4"]?.fields?.get("paymentMethod") == "UPI")
    check("ATM on account gives Cash", fx["t5"]?.fields?.get("paymentMethod") == "Cash")
    check("method set by hand kept", fx["t6"] == null)
    check("only SBI account by bank name", fx["t7"]?.fields?.get("accountId") == "a1")
    check("debit card links its account", fx["t8"]?.fields?.get("cardId") == "d1" && fx["t8"]?.fields?.get("accountId") == "a2" && fx["t8"]?.fields?.get("paymentMethod") == "Debit card")
    val auto = Accuracy.autoLinkFixes(items, tx, now).map { it.rec["id"] }.toSet()
    check("auto-link only imported entries", "t1" in auto && "t2" in auto && "t9" !in auto && "t8" !in auto)
    // QA 370-1: a batch with a refunded entry and a waiting lender credit must link as a whole, as it did in Build 369.
    val mixed = Accuracy.autoLinkFixes(items, tx.map { when (it["id"]) { "t1" -> it + ("refundAmount" to 100.0); "t2" -> it + mapOf("type" to "INCOME", "pendingLoanCredit" to true); else -> it } }, now)
    check("one refunded entry never stops automatic linking for its batch", "t1" in mixed.map { it.rec["id"] } && mixed.size > 1 &&
        mixed.all { com.familyhub.app.money.Ledger.refundLockReason(it.rec, it.fields.keys) == null })
    check("method words", Accuracy.methodFromText("NEFT to landlord") == "Net banking" && Accuracy.methodFromText("Big Bazaar") == null)
    val privateCard = items[0] + mapOf("id" to "personal", "_private" to true)
    val familyCard = items[0] + mapOf("id" to "family", "title" to "Family card")
    val familyEntry = tx[0]
    check("bank auto-link never reads a private card for a Family transaction", Accuracy.autoLinkFixes(listOf(privateCard), listOf(familyEntry), now).isEmpty())
    check("same last four digits match the card in the transaction space",
        Accuracy.autoLinkFixes(listOf(privateCard, familyCard), listOf(familyEntry), now).single().fields["cardId"] == "family")
    check("ambiguous instruments in one space require manual selection",
        Accuracy.autoLinkFixes(listOf(familyCard, familyCard + ("id" to "other")), listOf(familyEntry), now).isEmpty())
    check("a mismatched issuer marked for review stays unlinked",
        Accuracy.autoLinkFixes(listOf(familyCard), listOf(familyEntry + ("sourceReviewRequired" to true)), now).isEmpty())
    check("unknown payment method stays unclassified",
        Accuracy.linkFixes(items, listOf(e("unknown", "last4" to "9988", "paymentMethod" to "Other")), now)
            .single().fields["paymentMethod"] == null)
    val samePayment = familyEntry + mapOf("id" to "same", "refNo" to "BANKREF")
    val firstPayment = familyEntry + ("refNo" to "BANKREF")
    check("deduplication never links transactions across spaces",
        com.familyhub.app.money.Duplicates.find(listOf(firstPayment, samePayment + ("_private" to true))).isEmpty())
    check("deduplication still detects repeated payments within one space",
        com.familyhub.app.money.Duplicates.find(listOf(firstPayment, samePayment)).size == 1)
    check("deduplication preserves the canonical linked renewal",
        com.familyhub.app.money.Duplicates.find(listOf(firstPayment + ("dueKey" to "subscription:a:2026-12"), samePayment)).isEmpty())
    val issues = Accuracy.check(items, tx, now)
    check("missing last4 flagged", issues.any { it.title.contains("without their last 4 digits") && it.count == 1 })
    check("not linked flagged", issues.any { it.title.contains("not linked") })
    val refund = e("unlinked", "type" to "INCOME", "isRefund" to true)
    val review = Accuracy.reviewGroups(items, listOf(
        refund, refund + mapOf("id" to "pending", "status" to "PENDING"),
        refund + mapOf("id" to "linked", "refundOf" to "t1"),
        e("transfer", "type" to "TRANSFER", "accountId" to "a1"),
        e("private", "_private" to true, "accountId" to "a1", "category" to "Food"),
        e("imported", "category" to "Other", "refNo" to "abc", "paymentMethod" to "Cash"),
        e("chosen", "category" to "Other", "categoryConfirmed" to true, "refNo" to "def", "paymentMethod" to "Cash")
    ), now).associate { group -> group.title to group.entries.map { it["id"] } }
    check("review flags only confirmed unlinked refunds", review["Unmatched refunds"] == listOf("unlinked"))
    check("review flags an incomplete move", review["Transfers to reconcile"] == listOf("transfer"))
    check("review distinguishes imported Other and chosen Other", review["Needs a category"] == listOf("imported"))
    check("private review does not infer a source from Family instruments", "Needs a payment source" !in review)
    onlyAccountChecks()
    openingChecks()
    recordingChecks()
    println(if (fails == 0) "ALL PASSED" else "$fails FAILED")
    kotlin.system.exitProcess(if (fails == 0) 0 else 1)
}

fun onlyAccountChecks() {
    val now = 1_800_000_000_000L
    val one = listOf(mapOf("id" to "a1", "type" to "account", "title" to "SBI Savings", "bank" to "SBI", "last4" to "9988"))
    val two = one + mapOf("id" to "a2", "type" to "account", "title" to "HDFC", "bank" to "HDFC", "last4" to "1111")
    val tx = listOf(
        mapOf("id" to "u1", "type" to "EXPENSE", "title" to "Chai", "amountInr" to 20.0, "dateMillis" to now, "paymentMethod" to "UPI", "category" to "Food"),
        mapOf("id" to "u2", "type" to "EXPENSE", "title" to "Cash tea", "amountInr" to 20.0, "dateMillis" to now, "paymentMethod" to "Cash", "category" to "Food"))
    val f = Accuracy.onlyAccountFixes(one, tx, now)
    check("UPI spend goes to the only account", f.size == 1 && f[0].fields["accountId"] == "a1")
    check("two accounts: no guess", Accuracy.onlyAccountFixes(two, tx, now).isEmpty())
    check("not applied by itself", Accuracy.autoLinkFixes(one, tx, now).isEmpty())
    check("offered under Fix automatically", Accuracy.autoFixes(tx, now, one).any { it.rec["id"] == "u1" })
}

fun openingChecks() {
    val now = 1_800_000_000_000L; val d = 86_400_000L
    val day = com.familyhub.app.money.Ledger.startOfDay(now - 10 * d)
    val items = listOf(
        mapOf("id" to "a1", "type" to "account", "title" to "HDFC", "last4" to "2855", "lastSeenBalance" to 85279.0, "lastSeenBalanceAt" to day + 15 * 3_600_000L),
        mapOf("id" to "c1", "type" to "card", "title" to "HDFC card", "last4" to "2855"),
        mapOf("id" to "a2", "type" to "account", "title" to "SBI", "last4" to "3270"))
    val tx = listOf(mapOf("id" to "t1", "type" to "EXPENSE", "title" to "Lunch", "amountInr" to 279.0, "dateMillis" to day + 12 * 3_600_000L, "accountId" to "a1", "category" to "Food"))
    val f = Accuracy.accountFixes(items, tx, now)
    check("opening balance from the bank's figure", f.size == 1 && f[0].collection == "items" && f[0].fields["openingBalance"] == 85558.0)
    val after = items.map { if (it["id"] == "a1") it + f[0].fields else it }
    check("balance then equals the bank's", com.familyhub.app.money.Ledger.accountBalance(after[0], tx, emptyList(), day + 15 * 3_600_000L).balance == 85279.0)
    check("same last 4 flagged", Accuracy.check(items, tx, now).any { it.title.contains("Ending 2855") })
}

// UAT of build 244 (owner recording 1000469132, 5 Dec 2026): 1,191 imported bank debits filed under Other by the
// import were not offered as needing a category; an EMI saved in SARAH AI and its bank debit both counted.
fun buildUatChecks() {
    val now = 1_800_000_000_000L; val d = 86_400_000L
    val R = com.familyhub.app.money.Recategorize
    val items = listOf(mapOf("id" to "a1", "type" to "account", "title" to "HDFC Bank account", "last4" to "2855", "openingBalance" to 0.0))
    fun t(id: String, extra: Map<String, Any?>) = mapOf<String, Any?>("id" to id, "type" to "EXPENSE", "title" to id, "amountInr" to 60.0,
        "dateMillis" to now - 3 * d, "accountId" to "a1", "isPaid" to true, "isDeleted" to false) + extra
    val tx = listOf(
        t("smsOther", mapOf("category" to "Other", "notes" to "Added from bank SMS (ending 2855)", "confidence" to "HIGH")),
        t("stmtOther", mapOf("category" to "Other", "notes" to "From statement: UPI/RAJVAHADUR", "refNo" to "123")),
        t("confirmedOther", mapOf("category" to "Other", "notes" to "From statement: x", "refNo" to "9", "categoryConfirmed" to true)),
        t("typedOther", mapOf("category" to "Other")),
        t("importedDining", mapOf("category" to "Dining", "refNo" to "77")),
        t("blank", mapOf("category" to "")),
        t("transferOther", mapOf("type" to "TRANSFER", "category" to "Other", "refNo" to "5")))
    val unc = tx.filter { com.familyhub.app.money.Ledger.isSpend(it) && R.uncategorised(it) }.map { it["id"] }.toSet()
    check("UAT244 D02: Other put there by an import and never chosen needs a category", unc == setOf("smsOther", "stmtOther", "blank"))
    check("UAT244 D02: Other chosen by a person (or typed in) is a real category", "confirmedOther" !in unc && "typedOther" !in unc)
    check("UAT244 D02: an imported entry with a real category is not uncategorised", "importedDining" !in unc)
    val issues = Accuracy.check(items, tx, now)
    val card = issues.firstOrNull { it.title.contains("need a category") }
    check("UAT244 D02: the card counts exactly the entries its list shows", card?.count == unc.size && card.route == "transactions_uncategorised")
    val plan = R.forIds(tx, setOf("smsOther"), "Other", 5L)
    check("UAT244 D02: confirming an automatic Other as Other is a change, and marks it chosen",
        plan.count == 1 && plan.changes[0].fields["categoryConfirmed"] == true)
    val after = tx.map { if (it["id"] == "smsOther") it + plan.changes[0].fields else it }
    check("UAT244 D02: once chosen it leaves the list at once", after.none { it["id"] == "smsOther" && R.uncategorised(it) })
    check("UAT244 D02: picking a category from the sheet marks it chosen", R.chosen("Saloon", 1L) == mapOf("category" to "Saloon", "categoryConfirmed" to true, "updatedAt" to 1L))

    // D08: an EMI saved here plus the bank's ACH debit of the same amount on the same day.
    val emi = mapOf<String, Any?>("id" to "emi25", "type" to "EMI", "title" to "KIA Seltos EMI 25/84", "amountInr" to 20660.0, "dateMillis" to now,
        "loanId" to "kia", "installmentNo" to 25.0, "isPaid" to true, "dueKey" to "loan:kia:25", "isDeleted" to false)
    val ach = t("ach", mapOf("title" to "ACH D- Racpc II Gurugram-no", "amountInr" to 20660.0, "dateMillis" to now + 3600_000L, "category" to "EMI", "refNo" to "ach1"))
    val di = Accuracy.check(items, listOf(emi, ach), now).firstOrNull { it.title.contains("counted twice") }
    check("UAT244 D08: the Accuracy check finds the EMI counted twice", di?.count == 1 && di.route == "transactions_emi_doubles")
    val linked = listOf(emi + mapOf("mergedInto" to "ach", "notExpense" to true),
        ach + mapOf("type" to "EMI", "loanId" to "kia", "installmentNo" to 25.0, "emiLinkedAt" to now))
    check("UAT244 D08: after linking nothing is counted twice", Accuracy.check(items, linked, now).none { it.title.contains("counted twice") })
}

// Owner recordings 1000468831-833 (5 Dec 2026): D02 uncategorised, D03 last 4 digits, D04 untagged.
fun recordingChecks() {
    val now = 1_800_000_000_000L; val d = 86_400_000L
    val items = listOf(
        mapOf("id" to "a1", "type" to "account", "title" to "HDFC Bank account", "category" to "Savings", "last4" to "2855", "openingBalance" to 0.0, "openingDateMillis" to now - 400 * d),
        mapOf("id" to "w1", "type" to "account", "title" to "ICICI Fastag HR26FP1827", "category" to "Wallet", "openingBalance" to 185.0, "openingDateMillis" to now - 2 * d),
        mapOf("id" to "w2", "type" to "account", "title" to "Amazon Pay Balance", "category" to "Wallet", "openingBalance" to 0.0, "openingDateMillis" to now - 2 * d),
        mapOf("id" to "a3", "type" to "account", "title" to "Axis Bank account", "category" to "Savings", "openingBalance" to 0.0, "openingDateMillis" to now - 2 * d),
        mapOf("id" to "c1", "type" to "card", "title" to "ICICI Bank card", "last4" to "9007", "creditLimit" to 100000.0),
        mapOf("id" to "cat1", "type" to "category", "title" to "Saloon", "isDeleted" to true))
    fun spend(id: String, cat: String?, extra: Map<String, Any?> = emptyMap()) =
        mapOf<String, Any?>("id" to id, "type" to "EXPENSE", "title" to id, "amountInr" to 100.0, "dateMillis" to now - 3 * d, "accountId" to "a1") +
            (if (cat == null) emptyMap() else mapOf("category" to cat)) + extra
    val tx = listOf(spend("blank", ""), spend("none", "None"), spend("missing", null), spend("legacy", "Uncategorized"), spend("deleted", "Saloon"),
        spend("other", "Other"), spend("dining", "Dining"), spend("imported", "Software"),
        spend("untagged", "Dining", mapOf("accountId" to "", "account" to "")), spend("oldcard", "Dining", mapOf("accountId" to "", "card" to "Old closed card")),
        spend("cash", "Dining", mapOf("accountId" to "", "paymentMethod" to "Cash")))
    val issues = Accuracy.check(items, tx, now)
    val deleted = com.familyhub.app.money.Recategorize.deletedCategoryNames(items)
    // D02
    val unc = tx.filter { com.familyhub.app.money.Ledger.isSpend(it) && com.familyhub.app.money.Recategorize.uncategorised(it, deleted) }.map { it["id"] }
    check("D02: blank, None, missing, legacy and deleted categories are uncategorised", unc.toSet() == setOf("blank", "none", "missing", "legacy", "deleted"))
    check("D02: Other is a real category, not uncategorised", "other" !in unc)
    check("D02: an imported custom name is kept, not guessed", "imported" !in unc)
    val uncIssue = issues.firstOrNull { it.title.contains("need a category") }
    check("D02: card counts exactly those and opens exactly those", uncIssue?.count == 5 && uncIssue.route == "transactions_uncategorised")
    buildUatChecks()
    // D03
    val noLast4 = issues.firstOrNull { it.title.contains("last 4 digits") }
    check("D03: wallets and FASTag never need last 4 digits", noLast4 != null && !noLast4.detail.contains("Fastag") && !noLast4.detail.contains("Amazon Pay"))
    check("D03: a savings account still does", noLast4?.detail?.contains("Axis Bank account") == true && noLast4.count == 1)
    check("D03: wallet types by name", !Accuracy.needsLast4(mapOf("category" to "Wallet")) && !Accuracy.needsLast4(mapOf("category" to "Cash")) && Accuracy.needsLast4(mapOf("category" to "Current")))
    // D04
    val unt = tx.filter { com.familyhub.app.money.Ledger.isSpend(it) && com.familyhub.app.money.Recategorize.untagged(it, items) }.map { it["id"] }
    check("D04: one rule finds untagged spends, including a card that no longer exists", unt.toSet() == setOf("untagged", "oldcard"))
    check("D04: cash is never untagged", "cash" !in unt)
    check("UAT244 D04: a spend paid by wallet or FASTag is not untagged",
        !com.familyhub.app.money.Recategorize.untagged(spend("w", "Fuel", mapOf("accountId" to "", "paymentMethod" to "FASTag")), items) &&
            !com.familyhub.app.money.Recategorize.untagged(spend("w2", "Shopping", mapOf("accountId" to "", "paymentMethod" to "Wallet")), items))
    val untIssue = issues.firstOrNull { it.title.contains("no account or card") }
    check("D04: card count equals the drill-down and opens it", untIssue?.count == 2 && untIssue.route == "transactions_untagged")
    check("D04: nothing is untagged when no account or card is saved", !com.familyhub.app.money.Recategorize.untagged(tx[8], emptyList()))
}
