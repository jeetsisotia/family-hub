import com.familyhub.app.safety.*
import java.io.File
import java.time.ZoneId

// QA-owned privacy spec for the emergency card and the family "member card" (Health 2.3). Synthetic data only.
// Part A runs the real SafetyLogic. Part B pins the privacy rules in the source text (the profile save lives in a Composable and cannot
// be unit-run): a new health field that is added to the shared card, to the SMS, or to an AI context without a flag fails here and forces a review.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }

fun main() {
    val z = ZoneId.of("Asia/Kolkata"); val now = 1_800_000_000_000L
    val loc = SeenLocation(12.97, 77.59, 20f, now - 60_000)
    val secret = EmergencyCard(enabled = true, bloodGroup = "QA-O+", allergies = "QA-penicillin", notes = "QA-note", includeInSms = true)

    // ---- A. what the SMS may carry
    val d = EmergencyCard()
    check("default card: off, not in SMS, empty", !d.enabled && !d.includeInSms && d.isEmpty)
    check("card needs BOTH 'use card' and 'add to SOS SMS'", listOf(secret.copy(enabled = false), secret.copy(includeInSms = false), secret.copy(enabled = false, includeInSms = false))
        .none { SafetyLogic.sosText("Asha", now, loc, it, z).contains("QA-") })
    check("card with both switches on adds exactly the three fields", SafetyLogic.sosText("Asha", now, loc, secret, z).let { it.contains("QA-O+") && it.contains("QA-penicillin") && it.contains("QA-note") })
    check("whitespace-only fields count as empty: no 'Medical:' line", !SafetyLogic.sosText("Asha", now, loc, EmergencyCard(true, " ", "  ", "\t", true), z).contains("Medical"))
    check("no card object: no 'Medical:' line", !SafetyLogic.sosText("Asha", now, loc, null, z).contains("Medical"))
    check("low-battery and safe-arrival texts have no card parameter and never carry medical data",
        !SafetyLogic.lowBatteryText("Asha", 5, now, loc, z).contains("Medical") && !SafetyLogic.arrivalText("Asha", "Home", now, loc, z).contains("Medical"))
    val long = secret.copy(allergies = "A".repeat(200), notes = "N".repeat(300))
    val sms = SafetyLogic.sosText("Asha", now, loc, long, z)
    check("long allergies/notes are cut to 80 characters each in the SMS", !sms.contains("A".repeat(81)) && !sms.contains("N".repeat(81)), sms.length)
    check("EmergencyCard holds ONLY blood group, allergies, notes and the two switches (a new field must be reviewed here)",
        EmergencyCard::class.java.declaredFields.map { it.name }.toSet() == setOf("enabled", "bloodGroup", "allergies", "notes", "includeInSms"),
        EmergencyCard::class.java.declaredFields.map { it.name })

    // ---- B. source-pinned rules (skipped loudly, never passed, when the source is not reachable)
    val root = listOf("../../app/src/main/java/com/familyhub/app", "app/src/main/java/com/familyhub/app").map(::File).firstOrNull { it.isDirectory }
    if (root == null) { println("FAIL source not reachable: part B not run"); failures++ }
    else {
        val profile = File(root, "ui/profile/ProfileScreen.kt").readText()
        val keys = Regex("""card\["(\w+)"]\s*=""").findAll(profile.substringAfter("val card = HashMap").substringBefore("repo.updateUserDoc(uid, data)")).map { it.groupValues[1] }.toSet()
        val allowed = setOf("name", "photoData", "phone", "emergencyName", "emergencyPhone", "dobMillis", "anniversaryMillis", "bloodGroup", "heightCm", "weightKg")
        check("the family member card carries only the approved fields (no allergies, conditions, insurer, ID numbers, address, notes)", keys == allowed, "extra=${keys - allowed} missing=${allowed - keys}")
        val body = profile.substringAfter("val card = HashMap").substringBefore("repo.updateUserDoc(uid, data)")
        // every shared field is removed (FieldValue.delete) when its share switch is off
        val unguarded = listOf("photoData", "phone", "emergencyName", "emergencyPhone", "dobMillis", "anniversaryMillis", "bloodGroup", "heightCm", "weightKg").filter { k ->
            val seg = Regex("""card\["$k"]\s*=([^\n]*(\n\s+[^\n]*)?)""").find(body)?.groupValues?.get(1).orEmpty()
            !(seg.contains("FieldValue.delete()") && Regex("""share\[|contact|body""").containsMatchIn(seg))
        }
        check("each shared health/contact field is guarded by its switch and deleted when the switch is off (revocation)", unguarded.isEmpty(), unguarded)
        // AI context and every AI prompt builder must not see the card or profile health fields
        val sensitive = Regex("""EmergencyCard|SafetyStore|bloodGroup|allergies|conditions|healthInsurer|includeInSms""")
        val aiFiles = File(root, "ui/ai").listFiles { f -> f.extension == "kt" }.orEmpty().toList()
        val leaks = aiFiles.filter { f -> f.readLines().any { l -> sensitive.containsMatchIn(l) && !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.contains("never includes") && !l.contains("never sent") && !l.contains("Never") } }.map { it.name }
        check("no AI assistant file reads the emergency card or profile health fields (${aiFiles.size} files scanned)", leaks.isEmpty() && aiFiles.isNotEmpty(), leaks)
        // the card is written only to this phone's private store (no Firestore/network write of it)
        val store = File(root, "safety/SafetyStore.kt").readText()
        check("SafetyStore keeps the card on this phone (SharedPreferences) and never touches Firestore, URLs or the network",
            !Regex("""Firebase|firestore|http|HttpURLConnection|OkHttp""", RegexOption.IGNORE_CASE).containsMatchIn(store.substringAfter("// ---------- emergency card").substringBefore("// ---------- low-battery")))
    }
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
