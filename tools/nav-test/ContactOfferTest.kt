import com.familyhub.app.data.remote.ContactOffer
import com.familyhub.app.data.remote.ProfileSave

fun main() {
    val profile = mapOf("shareContact" to true, "familyIds" to listOf("a"), "emergency1Name" to "Old",
        "emergency1Phone" to "9999999999", "idPassport" to "private")
    val families = mutableListOf("a")
    val offer = ContactOffer("me", profile, families, 1)
    families.add("other")
    check(offer.recipients == listOf("a") && "idPassport" !in offer.opened)
    fun edits(preview: ContactOffer, uid: String = "me") = preview.changes(uid, "New", "Parent", "0000000000")
    val (data, card) = edits(offer)
    check(data.keys == setOf("emergency1Name", "emergency1Relation", "emergency1Phone"))
    check(card == mapOf("emergencyName" to "New", "emergencyPhone" to "0000000000"))
    fun valid(current: Map<String, Any?>) = runCatching {
        ProfileSave.validate(offer.opened, current, data.keys, card.keys, offer.recipients)
    }.isSuccess
    check(valid(profile))
    check(!valid(profile + ("shareContact" to false)))
    check(!valid(profile + ("emergency1Phone" to "1234567890")))
    check(!valid(profile + ("familyIds" to listOf("a","b"))))
    check(runCatching { edits(offer, "other") }.isFailure)
    check(runCatching { ContactOffer("me", profile, families, 3) }.isFailure)
    check(edits(ContactOffer("me", profile, families, 2)).second.isEmpty())
    check(edits(ContactOffer("me", profile - "shareContact", families, 1)).second.isEmpty())
    check(edits(ContactOffer("me", profile + ("shareContact" to false), families, 1)).second.isEmpty())
    println("ALL PASSED (12 contact confirmation checks)")
}
