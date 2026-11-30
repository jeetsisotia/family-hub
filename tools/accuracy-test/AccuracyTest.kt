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
    check("method words", Accuracy.methodFromText("NEFT to landlord") == "Net banking" && Accuracy.methodFromText("Big Bazaar") == null)
    val issues = Accuracy.check(items, tx, now)
    check("missing last4 flagged", issues.any { it.title.contains("without their last 4 digits") && it.count == 1 })
    check("not linked flagged", issues.any { it.title.contains("not linked") })
    onlyAccountChecks()
    openingChecks()
    println(if (fails == 0) "ALL PASSED" else "$fails FAILED")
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
