import com.familyhub.app.money.FinanceMonth
import java.util.Calendar
import com.familyhub.app.ui.home.SmartDock
import com.familyhub.app.ui.hub.homeSpaceFilter
import com.familyhub.app.ui.hub.askFamilyFor
import com.familyhub.app.ui.hub.homeSpaceRecords
import com.familyhub.app.ui.hub.homeViewFilter

fun main() {
    val alice = homeViewFilter(false, "alice", "Alex Rao")
    val bob = homeViewFilter(false, "bob", "Alex Singh")
    val bobRecord = mapOf("memberUid" to "bob", "memberName" to "Alex Singh", "createdByName" to "Alex Rao")
    check(!alice(bobRecord)) { "A different member's UID must override a name match" }
    check(bob(bobRecord)) { "The record must remain attributed to its member after switching accounts" }
    check(alice(mapOf("createdByUid" to "alice", "createdByName" to "Old name")))
    check(alice(mapOf("_private" to true)))
    check(alice(mapOf("memberName" to "  ALEX RAO ")))
    check(!alice(mapOf("createdByName" to "Alex Singh"))) { "A legacy full name must not match by first name alone" }
    val ambiguous = homeViewFilter(false, "alice", "Alex Rao", listOf("Alex Rao"))
    check(!ambiguous(mapOf("createdByName" to "Alex Rao"))) { "Duplicate display names are ambiguous" }
    check(ambiguous(mapOf("createdByUid" to "alice")))
    check(!homeViewFilter(false, "", "")(emptyMap())) { "A signed-out view must not match absent UIDs" }
    check(!homeViewFilter(true, "alice", "Alex Rao")(mapOf("_private" to true)))
    check(homeViewFilter(true, "alice", "Alex Rao")(bobRecord))
    val onlyMe = homeSpaceFilter(false)
    check(onlyMe(mapOf("_private" to true)))
    check(!onlyMe(mapOf("createdByUid" to "alice"))) { "Personal Home keeps the Only me boundary" }
    check(homeSpaceFilter(true)(mapOf("createdByUid" to "alice")))
    // One Personal rule for everyone: Only me plus the shared entries this person added, never another member's.
    val personalOf = homeSpaceFilter(false, "alice", "Alex Rao", listOf("Alex Singh"))
    check(personalOf(mapOf("_private" to true)) && personalOf(mapOf("createdByUid" to "alice"))) { "Personal includes the person's own shared entries" }
    check(!personalOf(mapOf("createdByUid" to "bob"))) { "Personal never includes another member's shared entry" }
    check(!homeSpaceFilter(true, "alice", "Alex Rao")(mapOf("_private" to true))) { "Family never includes Only me entries" }
    check(homeSpaceFilter(true, "alice", "Alex Rao")(mapOf("createdByUid" to "alice")))
    val mineShared = mapOf("id" to "m", "createdByUid" to "alice", "type" to "EXPENSE", "dateMillis" to currentMonthStart(), "amountInr" to 24674.0)
    check(FinanceMonth.view(listOf(mineShared), currentMonthStart(), personalOf).spent == 2_467_400L) { "Personal Finance and Home count the person's own shared spending" }
    val privateBill = mapOf("id" to "same-id", "_private" to true, "title" to "Private bill")
    val familyBill = mapOf("id" to "same-id", "title" to "Family bill")
    val homeInputs = mapOf("expenses" to listOf(privateBill, familyBill))
    check(homeSpaceRecords(homeInputs, familyView = true)["expenses"] == listOf(familyBill)) {
        "Family Home must never use private bill inputs for alerts"
    }
    check(homeSpaceRecords(homeInputs, familyView = false)["expenses"] == listOf(privateBill)) {
        "Personal Home must never use family bill inputs for alerts"
    }
    val now = Calendar.getInstance().apply { clear(); set(2026, Calendar.DECEMBER, 8, 12, 0) }.timeInMillis
    val previousMonth = FinanceMonth.month(now, -1).to
    val currentMonth = FinanceMonth.month(now).from
    val personalExpense = mapOf("id" to "same-id", "_private" to true, "type" to "EXPENSE", "dateMillis" to currentMonth, "amountInr" to 12.34)
    val sharedExpense = mapOf("id" to "same-id", "createdByUid" to "alice", "type" to "EXPENSE", "dateMillis" to currentMonth, "amountInr" to 87.66)
    val expenses = listOf(
        personalExpense, sharedExpense,
        personalExpense + mapOf("id" to "last-month", "dateMillis" to previousMonth, "amountInr" to 6.17),
        personalExpense + mapOf("id" to "transfer", "type" to "TRANSFER", "amountInr" to 500)
    )
    val home = FinanceMonth.view(expenses, now, onlyMe)
    val finance = FinanceMonth.view(expenses.filter(onlyMe), currentMonth)
    check(FinanceMonth.view(expenses, now, alice).spent == 10_000L) { "Fixture must reproduce the old Finance scope mismatch" }
    check(home == finance && finance.spent == 1_234L && finance.spentChangePct == 100)
    check(FinanceMonth.view(expenses, now, homeSpaceFilter(true)).spent == 8_766L)
    check(FinanceMonth.view(listOf(sharedExpense), now, onlyMe).spent == 0L) { "Shared expenses cannot become private after switching accounts" }
    val morning = SmartDock.cards(8, hasDue = true, family = false, pinned = "finance", dismissed = setOf("assistant"))
    check(morning.map { it.id } == listOf("finance", "reminders", "calendar", "health"))
    check(morning.single { it.id == "calendar" }.reason == "Start of the day")
    val evening = SmartDock.cards(20, hasDue = false, family = true, pinned = "health", dismissed = emptySet())
    check(evening.map { it.id } == listOf("calendar", "finance", "assistant"))
    check(evening.first().reason == "Review today's plans")
    val goal = mapOf("type" to "project", "planKind" to "Goal", "status" to "Planned", "_private" to true, "dueMillis" to now)
    check(SmartDock.hasDueGoal(listOf(goal), now))
    check(!SmartDock.hasDueGoal(listOf(goal + ("_private" to false), goal + ("status" to "Done"), goal + ("dueMillis" to null)), now))
    check(SmartDock.cards(8, false, false, null, emptySet(), hasGoalDue = true).first().id == "goals")
    check(SmartDock.cards(8, false, true, "goals", emptySet(), hasGoalDue = true).none { it.id == "goals" })
    // Which space an answer uses (planner, money answers, challenges).
    check(!askFamilyFor("How much did I spend on food", homeFamily = true, hasFamily = true))
    check(askFamilyFor("What did we spend on groceries", homeFamily = false, hasFamily = true))
    check(!askFamilyFor("What did we spend on groceries", homeFamily = false, hasFamily = false))
    check(askFamilyFor("schedule tomorrow", homeFamily = true, hasFamily = true) && !askFamilyFor("schedule tomorrow", homeFamily = false, hasFamily = true))
    check(!askFamilyFor("schedule tomorrow", homeFamily = true, hasFamily = false))
    check(!askFamilyFor("mera kharcha is mahine", homeFamily = true, hasFamily = true) && askFamilyFor("ghar ka kharcha", homeFamily = false, hasFamily = true))
    check(!askFamilyFor("my share of our trip", homeFamily = false, hasFamily = true) && askFamilyFor("my share of our trip", homeFamily = true, hasFamily = true))
    // Family answers built from homeSpaceFilter(true) never contain a private record, whoever wrote it.
    val privateMine = mapOf("_private" to true, "memberUid" to "me", "memberName" to "Me")
    check(!homeSpaceFilter(true, "me", "Me", listOf("Asha"))(privateMine))
    println("ALL PASSED (Home and Finance scope, totals, account switching, and Smart Dock)")
}

fun currentMonthStart(): Long = FinanceMonth.month(java.util.Calendar.getInstance().apply { clear(); set(2026, java.util.Calendar.DECEMBER, 8, 12, 0) }.timeInMillis).from
