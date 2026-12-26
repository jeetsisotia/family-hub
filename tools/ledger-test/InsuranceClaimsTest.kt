import com.familyhub.app.money.InsuranceClaims
import com.familyhub.app.money.InsuranceClaims as I
import com.familyhub.app.money.InsuranceClaims.Status

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }
private const val DAY = 86_400_000L

fun main() {
    val base = I.Claim("k1", "pol1", "Asha", I.Kind.REIMBURSEMENT, insurer = "Acme", amounts = I.Amounts(claimedPaise = 5_000_000))
    check("a new claim has no status until filed", base.status == null && I.next(null) == setOf(Status.FILED))
    val (filed, e1) = I.advance(base, Status.FILED, 1000)
    check("file a claim", e1 == null && filed!!.status == Status.FILED)
    check("cannot skip to paid", I.advance(filed!!, Status.PAID, 2000).second != null)
    val (docs, _) = I.advance(filed, Status.DOCUMENTS_REQUESTED, 2000, "discharge summary")
    val (review, _) = I.advance(docs!!, Status.UNDER_REVIEW, 3000)
    val approved = I.advance(review!!, Status.PART_APPROVED, 4000).first!!.let { c -> I.Claim(c.id, c.policyId, c.insuredPerson, c.kind, c.insurer, c.tpa, c.claimRef, c.grievanceRef, c.documents, I.Amounts(5_000_000, 4_200_000, 200_000, 0), c.history) }
    check("history is append-only and in order", approved.history.map { it.status } == listOf(Status.FILED, Status.DOCUMENTS_REQUESTED, Status.UNDER_REVIEW, Status.PART_APPROVED) && approved.history.map { it.atMillis } == listOf(1000L, 2000L, 3000L, 4000L))
    check("advance never edits the old claim", filed.history.size == 1 && base.history.isEmpty())
    check("dates cannot move backwards", I.advance(approved, Status.PAID, 3500).second!!.contains("forward"))
    check("approved minus deductions is what is pending (42,000 - 2,000 = 40,000)", I.pendingPaise(approved) == 4_000_000L)
    check("what is not covered = claimed minus approved (8,000)", I.notCoveredPaise(approved) == 800_000L)
    check("not covered is unknown before a decision", I.notCoveredPaise(filed) == null)

    // rejection and reconsideration
    val rej = I.advance(filed, Status.REJECTED, 2000, "pre-existing").first!!
    check("a rejected claim can only be reconsidered or closed", I.next(rej.status) == setOf(Status.RECONSIDERATION, Status.CLOSED))
    val recon = I.advance(rej, Status.RECONSIDERATION, 3000).first!!
    check("reconsideration can lead back to a decision, history kept", I.advance(recon, Status.APPROVED, 4000).first!!.history.size == 4)

    // validation
    val ids = setOf("pol1"); val people = setOf("Asha", "Ravi")
    check("a valid claim has no problems", I.problems(approved, ids, people).isEmpty())
    check("exactly one policy: unknown policy refused", I.problems(I.Claim("k", "zzz", "Asha", I.Kind.REIMBURSEMENT), ids, people).any { it.contains("policy") })
    check("exactly one insured person: blank refused", I.problems(I.Claim("k", "pol1", "", I.Kind.REIMBURSEMENT), ids, people).any { it.contains("insured") })
    check("approved above claimed is flagged, not changed", I.problems(I.Claim("k", "pol1", "Asha", I.Kind.REIMBURSEMENT, amounts = I.Amounts(100, 200)), ids, people).any { it.contains("more than the amount claimed") })
    check("deduction above approved is flagged", I.problems(I.Claim("k", "pol1", "Asha", I.Kind.REIMBURSEMENT, amounts = I.Amounts(300, 200, 250)), ids, people).any { it.contains("deduction") })
    check("received above approved minus deductions is flagged", I.problems(I.Claim("k", "pol1", "Asha", I.Kind.REIMBURSEMENT, amounts = I.Amounts(300, 200, 50, 160)), ids, people).any { it.contains("received") })
    check("cashless needs an insurer or TPA", I.problems(I.Claim("k", "pol1", "Asha", I.Kind.CASHLESS), ids, people).any { it.contains("TPA") })
    check("negative amounts refused", I.problems(I.Claim("k", "pol1", "Asha", I.Kind.REIMBURSEMENT, amounts = I.Amounts(-1)), ids, people).any { it.contains("negative") })

    // payment received: linked, not income, counted once
    val credit = mapOf<String, Any?>("id" to "t1", "amountInr" to 40_000.0, "type" to "INCOME")
    val linked = I.markSettlement(credit, "k1")
    check("a linked insurer payment is left out of income and tagged", linked["notExpense"] == true && linked["claimId"] == "k1" && linked["isClaimSettlement"] == true)
    check("received money is counted once even if the same credit is listed twice", I.receivedPaise("k1", listOf(linked, linked)) == 4_000_000L)
    check("other claims' payments and deleted ones are ignored", I.receivedPaise("k1", listOf(linked, I.markSettlement(mapOf("id" to "t2", "amountInr" to 5.0), "k2"), I.markSettlement(mapOf("id" to "t3", "amountInr" to 7.0, "isDeleted" to true), "k1"))) == 4_000_000L)

    // attention list
    val now = 4000 + 40 * DAY
    check("approved and unpaid for over 30 days needs action", I.needsAction(listOf(approved), now).map { it.id } == listOf("k1"))
    check("recently approved does not", I.needsAction(listOf(approved), 4000 + 5 * DAY).isEmpty())
    check("documents requested always needs action", I.needsAction(listOf(docs), 2500).map { it.id } == listOf("k1"))
    val paidOff = I.Claim("k1", "pol1", "Asha", I.Kind.REIMBURSEMENT, amounts = I.Amounts(5_000_000, 4_200_000, 200_000, 4_000_000), history = approved.history)
    check("fully received: nothing pending, no action", I.pendingPaise(paidOff) == 0L && I.needsAction(listOf(paidOff), now).isEmpty())

    // Stored records and dated steps
    val aDay = 86_400_000L; val t0 = 1_798_000_000_000L
    var doc = mapOf<String, Any?>("id" to "c1", "title" to "Hospital stay", "policyTitle" to "Family health", "insuredPerson" to "Asha", "claimKind" to "Cashless", "insurer" to "Insurer A", "claimedInr" to 50000L, "approvedInr" to 45000.0, "deductedInr" to 1500.5, "settledInr" to null)
    fun add(to: InsuranceClaims.Status, at: Long, rec: Long, id: String): String? {
        val (f, why) = InsuranceClaims.step(doc, to, at, " note ", rec, id)
        f?.forEach { (k, v) -> doc = doc + ("claimEvents" to ((doc["claimEvents"] as? Map<*, *>).orEmpty() + (k.removePrefix("claimEvents.") to v))) }
        return why
    }
    check("a new claim starts with Filed only", add(InsuranceClaims.Status.PAID, t0, 1, "x") != null && add(InsuranceClaims.Status.FILED, t0, 1, "a") == null)
    check("steps of one day keep the order they were recorded in", add(InsuranceClaims.Status.REJECTED, t0 + aDay, 2, "z") == null && add(InsuranceClaims.Status.RECONSIDERATION, t0 + aDay, 3, "b") == null && add(InsuranceClaims.Status.UNDER_REVIEW, t0 + aDay, 4, "a2") == null &&
        InsuranceClaims.claimOf(doc).status == InsuranceClaims.Status.UNDER_REVIEW)
    check("an earlier date is refused and nothing is written", InsuranceClaims.step(doc, InsuranceClaims.Status.APPROVED, t0, "", 5, "q").let { it.first == null && it.second!!.contains("before the last update") })
    check("approved, then what is still to come", add(InsuranceClaims.Status.APPROVED, t0 + 2 * aDay, 6, "c") == null && InsuranceClaims.pendingPaise(InsuranceClaims.claimOf(doc)) == 4_349_950L)
    check("one step is one field: older steps are not written again", InsuranceClaims.step(doc, InsuranceClaims.Status.PAID, t0 + 3 * aDay, "", 7, "d").first!!.keys == setOf("claimEvents.d"))
    check("damaged steps are left out", InsuranceClaims.historyOf(mapOf("claimEvents" to mapOf("a" to "x", "b" to mapOf("s" to "NOPE", "at" to "1"), "c" to mapOf("s" to "FILED"), "d" to mapOf("s" to "FILED", "at" to "5")))).size == 1)
    check("figures that contradict each other are explained", InsuranceClaims.amountProblems(InsuranceClaims.claimOf(doc + ("approvedInr" to 60000.0))).isNotEmpty() && InsuranceClaims.amountProblems(InsuranceClaims.claimOf(doc)).isEmpty())
    check("waiting for payment is flagged after 30 days", InsuranceClaims.needsAction(listOf(InsuranceClaims.claimOf(doc)), t0 + 40 * aDay).size == 1 && InsuranceClaims.needsAction(listOf(InsuranceClaims.claimOf(doc)), t0 + 10 * aDay).isEmpty())

    // A part payment accepted, the rest disputed and paid later
    check("part paid, disputed, papers asked again, approved and paid a second time",
        add(InsuranceClaims.Status.PAID, t0 + 3 * aDay, 10, "e1") == null && add(InsuranceClaims.Status.RECONSIDERATION, t0 + 4 * aDay, 11, "e2") == null &&
        add(InsuranceClaims.Status.DOCUMENTS_REQUESTED, t0 + 5 * aDay, 12, "e3") == null && add(InsuranceClaims.Status.APPROVED, t0 + 6 * aDay, 13, "e4") == null && add(InsuranceClaims.Status.PAID, t0 + 7 * aDay, 14, "e5") == null)
    // A wrong step
    add(InsuranceClaims.Status.CLOSED, t0 + 8 * aDay, 15, "e6")
    val before = InsuranceClaims.historyOf(doc).size
    val fix = InsuranceClaims.withdrawLast(doc, 99)!!
    check("only a mark is written, on the latest step", fix == mapOf<String, Any?>("claimEvents.e6.x" to "99"))
    @Suppress("UNCHECKED_CAST") val events = doc["claimEvents"] as Map<String, Map<String, Any?>>
    val corrected = doc + ("claimEvents" to events + ("e6" to events.getValue("e6") + ("x" to "99")))
    check("the claim stands where it stood before, and the mistake stays readable", InsuranceClaims.claimOf(corrected).status == InsuranceClaims.Status.PAID && InsuranceClaims.historyOf(corrected).size == before - 1 && InsuranceClaims.withdrawnOf(corrected).single().status == InsuranceClaims.Status.CLOSED)
    check("then the right step can follow, also from a closed claim", InsuranceClaims.step(corrected, InsuranceClaims.Status.RECONSIDERATION, t0 + 8 * aDay, "", 16, "e7").first != null)
    fun status(s: String) = InsuranceClaims.claimOf(mapOf("id" to "p", "approvedInr" to 100000, "settledInr" to 60000, "claimEvents" to mapOf("a" to mapOf("s" to s, "at" to "1"))))
    check("a closed or rejected claim has nothing to come, a disputed one has", InsuranceClaims.pendingPaise(status("CLOSED")) == 0L && InsuranceClaims.pendingPaise(status("REJECTED")) == 0L && InsuranceClaims.pendingPaise(status("RECONSIDERATION")) == 4_000_000L)
    check("nothing to correct on a new claim", InsuranceClaims.withdrawLast(mapOf("id" to "n"), 1) == null)

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
