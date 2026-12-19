// Shared-expense splitting (run by the Unit tests workflow).
import com.familyhub.app.money.Split
import com.familyhub.app.money.Split.Expense

var failures = 0
fun check(name: String, cond: Boolean, detail: Any? = null) { if (cond) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") } }

fun main() {
    val ppl = listOf("Asha", "Ravi", "Dadi")
    val eq = Split.shares(Expense("1", 100.0, "Asha"), ppl)!!
    check("equal split adds up exactly (₹100 / 3)", eq.values.sum().let { kotlin.math.abs(it - 100.0) < 1e-9 } && eq.values.all { it in 33.33..33.34 }, eq)
    check("equal split among chosen people only", Split.shares(Expense("2", 90.0, "Asha", listOf("asha", "ravi")), ppl) == mapOf("Asha" to 45.0, "Ravi" to 45.0))
    check("exact amounts", Split.shares(Expense("3", 800.0, "Ravi", mode = Split.EXACT, detail = "Asha 500, Ravi: 300"), ppl) == mapOf("Asha" to 500.0, "Ravi" to 300.0))
    check("exact amounts that don't add up are refused", Split.shares(Expense("4", 800.0, "Ravi", mode = Split.EXACT, detail = "Asha 500, Ravi 200"), ppl) == null)
    check("percentages", Split.shares(Expense("5", 1000.0, "Asha", mode = Split.PERCENT, detail = "Asha 60%, Ravi 40%"), ppl) == mapOf("Asha" to 600.0, "Ravi" to 400.0))
    check("percentages must total 100", Split.shares(Expense("6", 1000.0, "Asha", mode = Split.PERCENT, detail = "Asha 60, Ravi 30"), ppl) == null)
    check("shares (2:1)", Split.shares(Expense("7", 300.0, "Asha", mode = Split.SHARES, detail = "Asha 2, Ravi 1"), ppl) == mapOf("Asha" to 200.0, "Ravi" to 100.0))
    check("amounts with ₹ and commas", Split.parseDetail("Asha ₹1,200, Ravi=300.50") == mapOf("Asha" to 1200.0, "Ravi" to 300.5))
    check("names: commas and 'and'", Split.names("asha, Ravi and dadi", ppl) == listOf("Asha", "Ravi", "Dadi"))

    val b = Split.balances(listOf(
        Expense("a", 300.0, "Asha"),                           // each owes 100
        Expense("b", 150.0, "Ravi", listOf("Ravi", "Dadi"))    // Dadi owes Ravi 75
    ), ppl)
    check("balances: payer is owed, others owe", b.net == mapOf("Asha" to 200.0, "Ravi" to -25.0, "Dadi" to -175.0), b.net)
    check("balances add to zero", kotlin.math.abs(b.net.values.sum()) < 1e-9 && b.total == 450.0)
    val t = Split.settlements(b.net)
    check("fewest payments settle everyone", t == listOf(Split.Transfer("Dadi", "Asha", 175.0), Split.Transfer("Ravi", "Asha", 25.0)), t)
    val after = Split.balances(listOf(Expense("a", 300.0, "Asha"), Expense("b", 150.0, "Ravi", listOf("Ravi", "Dadi"))) + t.mapIndexed { i, x -> Split.payment("p$i", x) }, ppl)
    check("recording the suggested payments settles everyone and leaves purchases unchanged", after.net.isEmpty() && after.total == 450.0, after.net)
    val bad = Split.balances(listOf(Expense("x", 100.0, "Asha", mode = Split.EXACT, detail = "Ravi 10")), ppl)
    check("an expense that cannot be split is skipped and reported", bad.skipped == listOf("x") && bad.net.isEmpty())
    check("no payer, skipped", Split.balances(listOf(Expense("y", 50.0, "")), ppl).skipped == listOf("y"))
    val many = Split.balances((1..7).map { Expense("m$it", 10.0 * it, ppl[it % 3]) }, ppl)
    check("settlements never exceed people − 1", Split.settlements(many.net).size <= 2)
    val members = listOf(Split.Party("a", "Asha"), Split.Party("b", "Asha"))
    val invoice = mapOf("id" to "invoice", "amountInr" to 100.01, "paidBy" to "Asha (member 1)", "updatedAt" to 100L)
    val stored = Split.memberFields(invoice, members)
    check("same-name members have stable independent amounts",
        stored?.get("paidByUid") == "a" && stored["splitSharesPaise"] == mapOf("a" to 5001L, "b" to 5000L))
    check("ambiguous legacy payer requires review", Split.fromRecord(invoice + ("paidBy" to "Asha"), members) == null)
    check("legacy blank participants require review before using current membership", Split.fromRecord(invoice, members) == null)
    val row = invoice + stored.orEmpty()
    val renamed = listOf(Split.Party("a", "Renamed"))
    val charge = Split.fromRecord(row, renamed)!!
    val payment = Split.fromRecord(mapOf("id" to "payment", "amountInr" to 50.0, "paidByUid" to "b", "isPayment" to true,
        "splitSharesPaise" to mapOf("a" to 5000L)), renamed)!!
    check("member departure cannot reallocate stored shares", Split.balances(listOf(charge), emptyList()).net ==
        mapOf("member:a" to 50.0, "member:b" to -50.0))
    val cleared = Split.balances(listOf(charge, payment), emptyList())
    check("recorded payment settles balances and does not increase spending", cleared.net.isEmpty() && cleared.total == 100.01)
    val settlement = Split.Transfer("member:b", "member:a", 50.0)
    check("the same settlement snapshot has one compatible payment ID", Split.paymentIdentity(settlement, listOf(row)) ==
        "split_pay_a7e6bf49d4d6ebc0fa89984875ebb9d8ad34811b2ef880263a61a09647281f6a")
    // Valid splits that used to be refused: three people at 33.33% each (99.99, within 0.01 of 100) and "2x" for shares.
    val trio = listOf("Asha", "Ravi", "Dadi")
    val p3 = Split.shares(Split.Expense("p3", 100.0, "Asha", emptyList(), Split.PERCENT, "Asha 33.33, Ravi 33.33, Dadi 33.33"), trio)
    check("33.33% x 3 is accepted and the shares add up to the amount", p3 != null && Math.round(p3.values.sum() * 100) == 10_000L, p3)
    check("percentages 0.02 short of 100 are still refused", Split.shares(Split.Expense("p4", 100.0, "Asha", emptyList(), Split.PERCENT, "Asha 33.33, Ravi 33.32, Dadi 33.33"), trio) == null)
    check("percentages over 100 are still refused", Split.shares(Split.Expense("p5", 100.0, "Asha", emptyList(), Split.PERCENT, "Asha 60, Ravi 50"), trio) == null)
    val sx = Split.shares(Split.Expense("sx", 90.0, "Asha", emptyList(), Split.SHARES, "Asha 2x, Ravi 1x"), trio)
    check("shares written as 2x and 1x are read", sx == mapOf("Asha" to 60.0, "Ravi" to 30.0), sx)
    println(if (failures == 0) "ALL PASSED" else "FAILED: $failures")
    if (failures > 0) kotlin.system.exitProcess(1)
}
