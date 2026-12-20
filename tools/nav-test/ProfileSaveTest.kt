import com.familyhub.app.data.remote.ProfileSave

fun main() {
    val saved = mapOf<String, Any?>("familyIds" to listOf("a", "b"), "activeFamilyId" to "a",
        "shareContact" to false, "phone" to "000", "heightCm" to 170)
    val fields = setOf("shareContact", "phone", "heightCm")
    val card = setOf("name", "phone", "emergencyName", "emergencyPhone")
    fun accepts(current: Map<String, Any?>, shared: Set<String> = card, families: List<String> = listOf("b", "a")) =
        runCatching { ProfileSave.validate(saved, current, fields, shared, families) }.isSuccess
    check(accepts(saved))
    check(accepts(saved + ("stepCount" to 200)))
    check(!accepts(saved + ("shareContact" to true)))
    check(!accepts(saved + ("phone" to "011")))
    check(!accepts(saved - "heightCm"))
    check(!accepts(saved + ("familyIds" to listOf("a"))))
    check(!accepts(saved, families = listOf("a", "b", "another")))
    for (key in listOf("idPassport", "idAadhaar", "allergies", "conditions", "address", "notes", "role", "perms")) {
        check(!accepts(saved, card + key)) { key }
    }
    val pending = mapOf("role" to "ADULT", "name" to "Name", "phone" to "old", "emergencyName" to "old",
        "emergencyPhone" to "old", "photoData" to "old", "heightCm" to 170, "weightKg" to 70,
        "bloodGroup" to "old", "dobMillis" to 10L, "anniversaryMillis" to 11L)
    val inactive = ProfileSave.inactiveFields(pending)
    check(inactive == setOf("phone", "emergencyName", "emergencyPhone", "photoData", "heightCm", "weightKg",
        "bloodGroup", "dobMillis", "anniversaryMillis"))
    check("name" !in inactive)
    check("role" !in inactive)
    check("perms" !in inactive)
    // Toggle state does not matter: inactive cards are never sharing destinations.
    check(ProfileSave.inactiveFields(pending + mapOf("shareContact" to true, "shareBody" to true)) == inactive)
    check(ProfileSave.inactiveFields(mapOf("name" to "Name", "role" to "ADULT")).isEmpty())
    println("ALL PASSED (22 profile save guards)")
}
