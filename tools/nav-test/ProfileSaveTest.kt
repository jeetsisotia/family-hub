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
    println("ALL PASSED (15 profile save guards)")
}
