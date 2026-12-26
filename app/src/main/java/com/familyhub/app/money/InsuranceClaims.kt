package com.familyhub.app.money

/**
 * Insurance claims linked to a policy (v2.2). A claim belongs to exactly one policy and one insured person. Its status history
 * is append-only and dated. Claimed, approved, deducted and settled amounts are kept apart (paise). Money received from the
 * insurer links to the claim and never counts as income. Nothing here gives advice on whether a claim should be paid.
 */
object InsuranceClaims {
    enum class Kind { CASHLESS, REIMBURSEMENT }
    enum class Status(val label: String) {
        FILED("Filed"), DOCUMENTS_REQUESTED("Documents requested"), UNDER_REVIEW("Under review"),
        APPROVED("Approved"), PART_APPROVED("Partly approved"), REJECTED("Rejected"),
        RECONSIDERATION("Reconsideration requested"), PAID("Paid"), CLOSED("Closed")
    }

    class Event(val status: Status, val atMillis: Long, val note: String = "")
    class Amounts(val claimedPaise: Long = 0, val approvedPaise: Long = 0, val deductedPaise: Long = 0, val settledPaise: Long = 0)
    class Claim(
        val id: String, val policyId: String, val insuredPerson: String, val kind: Kind,
        val insurer: String = "", val tpa: String = "", val claimRef: String = "", val grievanceRef: String = "",
        val documents: List<String> = emptyList(), val amounts: Amounts = Amounts(), val history: List<Event> = emptyList()
    ) {
        val status: Status? get() = last?.status
        /** The latest step; of several on one day, the one recorded last. */
        val last: Event? get() = history.withIndex().maxWithOrNull(compareBy({ it.value.atMillis }, { it.index }))?.value
    }

    /**
     * The dated steps of a stored claim, oldest first: `claimEvents.<id>` = { s status, at ms text, r recorded ms text, n note }.
     * Steps of one day follow the order they were recorded in. Unreadable ones, and steps marked as a mistake (`x`), are left out.
     */
    fun historyOf(r: Map<String, Any?>): List<Event> = (r["claimEvents"] as? Map<*, *>).orEmpty().mapNotNull { (id, v) ->
        val m = v as? Map<*, *> ?: return@mapNotNull null
        if (m["x"] != null) return@mapNotNull null
        val status = Status.entries.firstOrNull { it.name == m["s"] } ?: return@mapNotNull null
        val at = (m["at"] as? String)?.toLongOrNull() ?: return@mapNotNull null
        Triple((m["r"] as? String)?.toLongOrNull() ?: 0L, id.toString(), Event(status, at, (m["n"] as? String).orEmpty()))
    }.sortedWith(compareBy({ it.third.atMillis }, { it.first }, { it.second })).map { it.third }

    /** Steps marked as a mistake, for showing: they stay readable but no longer count. */
    fun withdrawnOf(r: Map<String, Any?>): List<Event> {
        val all = (r["claimEvents"] as? Map<*, *>).orEmpty().mapNotNull { (id, v) -> (v as? Map<*, *>)?.takeIf { it["x"] != null }?.let { id to (it - "x") } }.toMap()
        return historyOf(mapOf("claimEvents" to all))
    }

    /** Marks the latest step as a mistake. The step itself is kept as it was written; the claim stands where it stood before. */
    fun withdrawLast(r: Map<String, Any?>, nowMs: Long): Map<String, Any?>? {
        val last = claimOf(r).last ?: return null
        val id = (r["claimEvents"] as? Map<*, *>).orEmpty().entries.filter { (_, v) ->
            v is Map<*, *> && v["x"] == null && v["s"] == last.status.name && v["at"] == last.atMillis.toString() && (v["n"] as? String).orEmpty() == last.note
        }.maxByOrNull { ((it.value as Map<*, *>)["r"] as? String)?.toLongOrNull() ?: 0L }?.key ?: return null
        return mapOf("claimEvents.$id.x" to nowMs.toString())
    }

    /** A stored record as a claim. */
    fun claimOf(r: Map<String, Any?>): Claim {
        fun text(k: String) = (r[k] as? String).orEmpty().trim()
        fun paise(k: String) = (r[k] as? Number)?.toDouble()?.takeIf { it.isFinite() }?.let(Ledger::paise) ?: 0L
        return Claim(text("id"), text("policyTitle").takeIf { it != "None" }.orEmpty(), text("insuredPerson"),
            if (text("claimKind") == "Cashless") Kind.CASHLESS else Kind.REIMBURSEMENT, text("insurer"), text("tpa"), text("claimRef"), text("grievanceRef"),
            emptyList(), Amounts(paise("claimedInr"), paise("approvedInr"), paise("deductedInr"), paise("settledInr")), historyOf(r))
    }

    /** What an entered amount contradicts, in plain words; empty when the figures fit together. */
    fun amountProblems(c: Claim): List<String> = problems(c, setOf(c.policyId), emptySet()).filter { "amount" in it.lowercase() || "deduction" in it.lowercase() }

    /** The one new field for a step, or the reason why it cannot follow the last one. Older steps are never written again. */
    fun step(r: Map<String, Any?>, to: Status, atMillis: Long, note: String, recordedMs: Long, id: String): Pair<Map<String, Any?>?, String?> {
        val (claim, why) = advance(claimOf(r), to, atMillis, note)
        return if (claim == null) null to why
        else mapOf("claimEvents.$id" to mapOf("s" to to.name, "at" to atMillis.toString(), "r" to recordedMs.toString(), "n" to note.trim().take(200))) to null
    }

    /** Allowed next statuses. A paid claim can still be disputed: people often accept a part payment and ask for the rest. */
    fun next(from: Status?): Set<Status> = when (from) {
        null -> setOf(Status.FILED)
        Status.FILED -> setOf(Status.DOCUMENTS_REQUESTED, Status.UNDER_REVIEW, Status.APPROVED, Status.PART_APPROVED, Status.REJECTED)
        Status.DOCUMENTS_REQUESTED -> setOf(Status.UNDER_REVIEW, Status.APPROVED, Status.PART_APPROVED, Status.REJECTED)
        Status.UNDER_REVIEW -> setOf(Status.DOCUMENTS_REQUESTED, Status.APPROVED, Status.PART_APPROVED, Status.REJECTED)
        Status.APPROVED, Status.PART_APPROVED -> setOf(Status.PAID, Status.RECONSIDERATION)
        Status.REJECTED -> setOf(Status.RECONSIDERATION, Status.CLOSED)
        Status.RECONSIDERATION -> setOf(Status.DOCUMENTS_REQUESTED, Status.UNDER_REVIEW, Status.APPROVED, Status.PART_APPROVED, Status.REJECTED)
        Status.PAID -> setOf(Status.CLOSED, Status.RECONSIDERATION)
        Status.CLOSED -> emptySet()
    }

    /** Appends one status event, or says why not. The old history is never edited. */
    fun advance(claim: Claim, to: Status, atMillis: Long, note: String = ""): Pair<Claim?, String?> {
        val last = claim.last
        if (last != null && atMillis < last.atMillis) return null to "That date is before the last update (${last.status.label}). Dates only move forward."
        if (to !in next(claim.status)) return null to "A claim that is ${claim.status?.label?.lowercase() ?: "new"} cannot move to ${to.label.lowercase()}."
        return Claim(claim.id, claim.policyId, claim.insuredPerson, claim.kind, claim.insurer, claim.tpa, claim.claimRef, claim.grievanceRef,
            claim.documents, claim.amounts, claim.history + Event(to, atMillis, note)) to null
    }

    /** Problems with a claim as entered; empty means it can be saved. */
    fun problems(c: Claim, policyIds: Set<String>, insured: Set<String>): List<String> {
        val out = ArrayList<String>()
        if (c.policyId.isBlank() || c.policyId !in policyIds) out += "Choose the policy this claim is for."
        if (c.insuredPerson.isBlank() || (insured.isNotEmpty() && c.insuredPerson !in insured)) out += "Choose who is insured on this claim."
        val a = c.amounts
        if (a.claimedPaise < 0 || a.approvedPaise < 0 || a.deductedPaise < 0 || a.settledPaise < 0) out += "Amounts cannot be negative."
        if (a.approvedPaise > a.claimedPaise && a.claimedPaise > 0) out += "The approved amount is more than the amount claimed. Check it against the insurer's letter."
        if (a.deductedPaise > a.approvedPaise) out += "The deduction is more than the approved amount."
        if (a.settledPaise > a.approvedPaise - a.deductedPaise && a.approvedPaise > 0) out += "The amount received is more than approved minus deductions."
        if (c.kind == Kind.CASHLESS && c.tpa.isBlank() && c.insurer.isBlank()) out += "Enter the insurer or TPA for a cashless claim."
        return out
    }

    /** What the insurer still owes: approved minus deductions minus what has been received. Zero until something is approved, and once the claim is closed or rejected. */
    fun pendingPaise(c: Claim): Long = if (c.status in setOf(Status.CLOSED, Status.REJECTED)) 0L else (c.amounts.approvedPaise - c.amounts.deductedPaise - c.amounts.settledPaise).coerceAtLeast(0L)

    /** Claimed money not coming back: claimed minus approved (plus nothing is guessed). Null until a decision exists. */
    fun notCoveredPaise(c: Claim): Long? = if (c.status in setOf(Status.APPROVED, Status.PART_APPROVED, Status.PAID, Status.CLOSED, Status.REJECTED))
        (c.amounts.claimedPaise - c.amounts.approvedPaise).coerceAtLeast(0L) else null

    /** A bank credit that is an insurer payment: linked to its claim, left out of income. */
    fun markSettlement(txn: Map<String, Any?>, claimId: String): Map<String, Any?> = txn + mapOf("claimId" to claimId, "notExpense" to true, "isClaimSettlement" to true)

    /** Received money per claim from linked bank credits, each counted once even if linked twice. */
    fun receivedPaise(claimId: String, txns: List<Map<String, Any?>>): Long =
        txns.filter { it["isDeleted"] != true && it["claimId"] == claimId && it["isClaimSettlement"] == true }
            .distinctBy { it["id"] }.sumOf { Ledger.paise((it["amountInr"] as? Number)?.toDouble() ?: 0.0) }

    /** Open claims that need attention: documents requested, or approved and still unpaid for [days] days. */
    fun needsAction(claims: List<Claim>, now: Long, days: Int = 30): List<Claim> = claims.filter { c ->
        val last = c.last ?: return@filter false
        when (last.status) {
            Status.DOCUMENTS_REQUESTED -> true
            Status.APPROVED, Status.PART_APPROVED -> pendingPaise(c) > 0 && now - last.atMillis > days * 86_400_000L
            else -> false
        }
    }
}
