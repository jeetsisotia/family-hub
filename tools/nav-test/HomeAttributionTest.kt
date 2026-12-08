import com.familyhub.app.ui.hub.homeSpaceFilter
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
    val privateBill = mapOf("id" to "same-id", "_private" to true, "title" to "Private bill")
    val familyBill = mapOf("id" to "same-id", "title" to "Family bill")
    val homeInputs = mapOf("expenses" to listOf(privateBill, familyBill))
    check(homeSpaceRecords(homeInputs, familyView = true)["expenses"] == listOf(familyBill)) {
        "Family Home must never use private bill inputs for alerts"
    }
    check(homeSpaceRecords(homeInputs, familyView = false)["expenses"] == listOf(privateBill)) {
        "Personal Home must never use family bill inputs for alerts"
    }
    println("ALL PASSED (Personal Home attribution and account switching)")
}
