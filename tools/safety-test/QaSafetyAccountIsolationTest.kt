import java.io.File

// QA-owned source-proof spec for SafetyStore account isolation (Health 2.3 / Family safety). SafetyStore keeps contacts, the emergency card, settings,
// live-share and safe-arrival state in ONE SharedPreferences file ("family_hub_safety") that is not keyed by account. These checks read the source:
// FINDING lines are reproducible by reading the code (no device needed); QA_STRICT_SAFETY=1 makes them fail. Emulator proof with two accounts is BLOCKED
// (the debug demo has one fixed account). Synthetic: reads only source text.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(id: String, name: String, ok: Boolean, detail: Any? = null) {
    if (ok) { println("PASS $id $name"); return }
    if (System.getenv("QA_STRICT_SAFETY") == "1") { println("FAIL $id $name -> $detail"); failures++ } else { println("FINDING $id $name -> $detail"); findings++ }
}

fun main() {
    val root = listOf("../../app/src/main/java/com/familyhub/app", "app/src/main/java/com/familyhub/app").map(::File).firstOrNull { it.isDirectory }
    if (root == null) { println("FAIL source not reachable"); System.exit(1); return }
    val store = File(root, "safety/SafetyStore.kt").readText()
    val auth = File(root, "data/remote/AuthRepository.kt").readText()
    val main = File(root, "MainActivity.kt").readText()
    val all = root.walkTopDown().filter { it.isFile && it.extension == "kt" }.toList()

    check("one preferences file holds every safety item", store.contains("private const val PREFS = \"family_hub_safety\"") && !Regex("""getSharedPreferences\(PREFS\s*\+""").containsMatchIn(store))
    val setIdentity = store.substringAfter("fun setIdentity").substringBefore("fun myName")
    finding("S-ISO-1", "switching to a different account on this phone clears or re-keys the previous account's contacts, card, settings and share/arrival state",
        Regex("""(?s)getString\("uid".*!=\s*uid|clear\(\)|remove\("contacts"\)""").containsMatchIn(setIdentity),
        "setIdentity only overwrites uid/name/familyId; contacts, card, lowBattery, share and arrival stay (the stored uid is never compared)")
    val signOutBlock = main.substringAfter("val signOut: () -> Unit").substringBefore("val saveBudget")
    finding("S-ISO-2", "sign-out clears the safety data of the account that signs out",
        signOutBlock.contains("SafetyStore") || auth.substringAfter("suspend fun signOutAndSwitchAccount").substringBefore("suspend fun deleteAccount").contains("Safety"),
        "neither MainActivity.signOut nor AuthRepository.signOutAndSwitchAccount touches SafetyStore")
    val restore = store.substringAfter("suspend fun restoreFromCloud").substringBefore("\n    }\n}")
    finding("S-ISO-3", "restoreFromCloud(uid) only skips when the saved data belongs to THAT uid (it skips on any 'editedAt', so account B inherits account A's data and never restores its own)",
        restore.contains("myUid") || restore.contains("getString(\"uid\""), "guard is `p(ctx).contains(\"editedAt\")`")
    val save = store.substringAfter("suspend fun saveToCloud").substringBefore("/** On a new phone")
    finding("S-ISO-4", "saveToCloud(uid) refuses to upload data that belongs to another account (otherwise account B's private record receives account A's contacts and medical card)",
        save.contains("myUid") || save.contains("getString(\"uid\""), "uploads whatever the phone holds to users/<current uid>/safety/settings")
    finding("S-ISO-5", "restoreFromCloud is atomic: contacts, card and the 'editedAt' marker are written together (a restore cut off after the contacts leaves a phone that never restores the card)",
        !restore.contains("saveContacts(ctx") && !restore.contains("saveCard(ctx"),
        "saveContacts sets editedAt first; a second call returns at once (`contains(\"editedAt\")`)")
    finding("S-ISO-6", "after the awaited cloud read, restoreFromCloud checks the signed-in account is still the same before writing (a delayed answer for account A must not land under account B)",
        restore.substringAfter("cloudDoc(uid).get().await()").contains("myUid") || restore.contains("currentUser"), "no check after the await")
    check("the emergency card is never uploaded anywhere except the owner's private record", all.filter { it.name != "SafetyStore.kt" }.none { f -> f.readText().contains("safety\").document(\"settings") })
    check("only the screens, the startup hook and the Today card use SafetyStore (no AI or export path)", all.filter { it.readText().contains("SafetyStore.") }.map { it.parentFile.name }.toSet().subtract(setOf("sos", "safety", "screens", "work")).isEmpty(),
        all.filter { it.readText().contains("SafetyStore.") }.map { it.path.substringAfter("familyhub/app/") })
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
