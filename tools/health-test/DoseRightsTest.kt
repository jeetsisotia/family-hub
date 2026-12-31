import com.familyhub.app.health.DoseRights
import java.io.File

fun main() {
    var n = 0; var fails = 0
    fun check(name: String, ok: Boolean) { n++; if (!ok) { fails++; println("FAIL $name") } }
    val shared = "families/f1/items/m1"; val own = "users/me/items/m1"
    val family = mapOf<String, Any?>("ownerUid" to "asha")
    fun member(level: String?, admin: Boolean = false) = mapOf<String, Any?>("isAdmin" to admin, "perms" to if (level == null) emptyMap<String, String>() else mapOf("health" to level))
    fun refused(path: String, level: String?, admin: Boolean = false, f: Map<String, Any?>? = family) = DoseRights.knownRefused(path, "me", f, member(level, admin))

    check("own medicines always", DoseRights.mayChange(true, false) && DoseRights.mayChange(true, true))
    check("family medicines only with Edit", DoseRights.mayChange(false, true) && !DoseRights.mayChange(false, false))
    check("view is refused", refused(shared, "view")); check("none is refused", refused(shared, "none"))
    check("edit is not", !refused(shared, "edit")); check("not set means Edit, as in the rules", !refused(shared, null))
    check("an unknown level means Edit, as in Permissions", !refused(shared, "other"))
    check("a family manager is not", !refused(shared, "view", admin = true)); check("the family's owner is not", !refused(shared, "view", f = mapOf("ownerUid" to "me")))
    check("a private medicine never is", !refused(own, "view"))
    check("nothing known: the server decides", !refused(shared, "view", f = null) && !DoseRights.knownRefused(shared, "me", family, null))
    check("a member record without rights", !DoseRights.knownRefused(shared, "me", family, mapOf("role" to "ADULT")))
    check("odd stored rights do not stop anyone", !DoseRights.knownRefused(shared, "me", family, mapOf("perms" to mapOf("health" to 1, 2 to "view"))))

    // Every way to mark a dose ends in MedicineDoses; its queue asks before it writes, and the screens offer nothing that would be refused.
    val app = "app/src/main/java/com/familyhub/app/"
    fun text(f: String) = File(app + f).readText()
    val queue = text("health/MedicineDoses.kt").substringAfter("private suspend fun queue(")
    check("the queue asks before it writes", queue.indexOf("refusedHere(ref)") in 0 until queue.indexOf("ref.update("))
    for (f in listOf("ui/health/HealthScreen.kt", "ui/health/AsNeededCard.kt", "ui/health/MedicinePacksCard.kt")) check("$f follows the rule", "DoseRights.mayChange(" in text(f))
    val row = text("ui/health/HealthScreen.kt").substringAfter("Medicines today").substringBefore("AsNeededCard(")
    val habit = text("ui/health/HealthScreen.kt").substringAfter("habits.forEach { h ->").substringBefore("habitStreak(days)")
    check("a family habit is ticked only with Edit for Tasks", "access.canEditItem(\"items\", \"habit\")" in habit && "clickable(enabled = mayTick)" in habit)
    check("a refused habit is not blamed on the internet", "PERMISSION_DENIED" in habit && "permission to change this habit" in habit)
    check("habits belong to Tasks, as in the rules", com.familyhub.app.family.Permissions.sectionOf("items", "habit") == "tasks")
    check("the dose row has no button without rights", "clickable(enabled = mayMark)" in row && "!d.skipped && mayMark" in row)
    println("DoseRights: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
