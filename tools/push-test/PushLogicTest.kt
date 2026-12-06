import com.familyhub.app.push.PushLogic

fun main() {
    var n = 0
    fun ok(c: Boolean, what: String) { check(c) { "FAILED: $what" }; n++ }
    val now = 1_000_000L
    ok(PushLogic.kindOf("chat") == PushLogic.Kind.CHAT && PushLogic.kindOf("pay") == null, "only known kinds")
    ok(PushLogic.safeId("dm_abc_DEF-1") && !PushLogic.safeId("a/b") && !PushLogic.safeId("") && !PushLogic.safeId("x".repeat(129)), "ids are plain")
    ok(PushLogic.shouldRing("me", "me", "ringing", now - 5_000, now), "fresh call for me rings")
    ok(!PushLogic.shouldRing("other", "me", "ringing", now, now), "someone else's call does not ring here")
    ok(!PushLogic.shouldRing("me", "me", "ended", now, now), "an ended call does not ring")
    ok(!PushLogic.shouldRing("me", "me", "ringing", now - 120_000, now), "a late push does not ring an old call")
    ok(PushLogic.shouldNotifyExpense("asha", "me", false), "family expense notifies")
    ok(!PushLogic.shouldNotifyExpense("me", "me", false), "my own expense does not notify me")
    ok(!PushLogic.shouldNotifyExpense("asha", "me", true), "a deleted expense does not notify")
    ok(!PushLogic.shouldNotifyExpense("", "me", false), "unknown author does not notify")
    ok(PushLogic.shouldNotifyApproval("kid", "me", "pending") && !PushLogic.shouldNotifyApproval("kid", "me", "approved"), "only pending approvals")
    ok(!PushLogic.shouldNotifyApproval("me", "me", "pending"), "not my own request")
    ok(PushLogic.expenseText("Asha", 120000.0, "Groceries", "") == ("Asha added an expense" to "₹1,20,000 · Groceries"), "Indian number format")
    ok(PushLogic.expenseText("", 99.5, "Food", "Food").second == "₹99.5 · Food", "no repeated words")
    println("ALL PASSED ($n): instant push decisions")
}
