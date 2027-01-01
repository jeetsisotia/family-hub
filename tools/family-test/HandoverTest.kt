import com.familyhub.app.family.Handover
import com.familyhub.app.family.Permissions
import java.io.File

private var n = 0; private var fails = 0
private fun check(name: String, ok: Boolean) { n++; if (!ok) { fails++; println("FAIL $name") } }

fun main() {
    val fam = mapOf<String, Any?>("ownerUid" to "a")
    val me = mapOf<String, Any?>("status" to "ACTIVE", "role" to "OWNER")
    val b = mapOf<String, Any?>("status" to "ACTIVE", "role" to "ADULT", "perms" to mapOf("health" to "none"))
    fun p(uid: String = "a", to: String = "b", f: Map<String, Any?>? = fam, m: Map<String, Any?>? = me, t: Map<String, Any?>? = b) = Handover.problem(uid, to, f, m, t)
    check("the owner to an approved member", p() == null)
    check("a manager may not", p(uid = "c")?.contains("Only the family owner") == true)
    check("no account", p(uid = "", f = mapOf("ownerUid" to "")) != null)
    check("a forged OWNER role on the card is not enough", p(uid = "c", m = me) != null)
    check("family gone", p(f = null) != null); check("own card missing", p(m = null) != null)
    check("not to oneself", p(to = "a") != null); check("nobody chosen", p(to = "") != null)
    check("member gone meanwhile", p(t = null)?.contains("no longer") == true)
    check("waiting for approval", p(t = b + ("status" to "PENDING_APPROVAL"))?.contains("Approve") == true)
    check("no status is not approved", p(t = b - "status") != null)
    check("a child by flag", p(t = b + ("child" to true))?.contains("child") == true)
    check("a child by role", p(t = b + ("role" to "CHILD"))?.contains("child") == true)
    check("menu: adult", Handover.mayReceive("ACTIVE", "ADULT", false))
    check("menu: child or waiting", !Handover.mayReceive("ACTIVE", "CHILD", false) && !Handover.mayReceive("ACTIVE", "ADULT", true) && !Handover.mayReceive("PENDING_APPROVAL", "ADULT", false))
    check("former owner is a manager, no longer owner", Handover.formerOwner() == mapOf("role" to "ADULT", "isAdmin" to true))
    val next = Handover.newOwner()
    check("new owner sees everything", next["role"] == "OWNER" && next["perms"] == emptyMap<String, String>() && next["canEditFinance"] == true && next["canViewPrivateDocs"] == true)
    check("word", Handover.confirmed(" hand  over ") && Handover.confirmed("HAND OVER") && !Handover.confirmed("handover") && !Handover.confirmed(""))
    val repo = File("app/src/main/java/com/familyhub/app/data/remote/FamilyRepository.kt").readText().substringAfter("suspend fun transferOwnership(")
    check("one transaction, checked on stored cards", "runTransaction" in repo && "Handover.problem(" in repo && "runBatch" !in repo)
    val web = File("web/family-tools.mjs").readText()
    check("the web uses the same word", "HANDOVER_WORD = \"${Handover.WORD}\"" in web)
    println("Handover: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
