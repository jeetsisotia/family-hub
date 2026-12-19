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
    val pending = mapOf("role" to "ADULT", "name" to "Name", "phone" to "old", "emergencyPhone" to "old",
        "photoData" to "old", "heightCm" to 170, "bloodGroup" to "old", "dobMillis" to 10L)
    fun revoked(vararg changes: Pair<String, Any?>) = ProfileSave.revokedFields(mapOf(*changes), pending)
    check(revoked("shareContact" to false) == setOf("phone", "emergencyPhone"))
    check(revoked("sharePhoto" to false, "shareBody" to false) == setOf("photoData", "heightCm"))
    check(revoked("shareBlood" to false, "shareDob" to false) == setOf("bloodGroup", "dobMillis"))
    check(revoked("shareContact" to true, "phone" to "new").isEmpty())
    check(revoked("emergency1Phone" to "new").isEmpty())
    check(revoked("role" to false, "name" to false).isEmpty())
    println("ALL PASSED (21 profile save guards)")
}
