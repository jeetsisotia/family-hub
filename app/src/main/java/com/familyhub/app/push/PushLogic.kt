package com.familyhub.app.push


/** Plain decisions for push notifications, unit tested. */
object PushLogic {
    enum class Kind { CHAT, CALL, EXPENSE, APPROVAL }
    fun kindOf(t: String): Kind? = when (t) { "chat" -> Kind.CHAT; "call" -> Kind.CALL; "expense" -> Kind.EXPENSE; "approval" -> Kind.APPROVAL; else -> null }
    fun safeId(s: String) = s.length in 1..128 && s.all { it.isLetterOrDigit() || it == '_' || it == '-' }

    /** A call rings only if it is for me, still ringing and recent (a late push must not ring an old call). */
    fun shouldRing(calleeUid: String, me: String, state: String, clientAt: Long, now: Long) =
        calleeUid == me && state == "ringing" && now - clientAt in -30_000..60_000

    /** An expense notifies others in the family, never its own author and never once deleted or private. */
    fun shouldNotifyExpense(createdBy: String, me: String, deleted: Boolean) = createdBy.isNotBlank() && createdBy != me && !deleted

    /** An approval notifies everyone except the person asking, only while it is pending. */
    fun shouldNotifyApproval(requester: String, me: String, status: String) = requester.isNotBlank() && requester != me && (status.isBlank() || status == "pending")

    /** ₹ with Indian grouping (1,20,000), done by hand so every phone shows the same. */
    fun rupees(amount: Double): String {
        val paise = Math.round(Math.abs(amount) * 100)
        val whole = (paise / 100).toString(); val frac = paise % 100
        val grouped = if (whole.length <= 3) whole else {
            val head = whole.dropLast(3); val tail = whole.takeLast(3)
            head.reversed().chunked(2).joinToString(",").reversed() + "," + tail
        }
        val f = when { frac == 0L -> ""; frac % 10 == 0L -> "." + (frac / 10); else -> "." + frac.toString().padStart(2, '0') }
        return (if (amount < 0) "-₹" else "₹") + grouped + f
    }

    fun expenseText(who: String, amount: Double, category: String, title: String): Pair<String, String> {
        val name = who.ifBlank { "A family member" }
        val what = listOf(title.trim(), category.trim()).filter { it.isNotEmpty() }.distinct().joinToString(" · ")
        return "$name added an expense" to (rupees(amount) + if (what.isNotEmpty()) " · $what" else "")
    }
}
