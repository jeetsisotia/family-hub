package com.familyhub.app.data.remote

/** Memory-only confirmation. A restored conversation must request a fresh offer. */
class ContactOffer(
    private val uid: String, profile: Map<String, Any?>, families: List<String>, private val slot: Int
) {
    init { require(slot in 1..2 && uid.isNotBlank() && profile.isNotEmpty()) }
    val recipients = families.toList()
    val opened = profile.filterKeys { it == "shareContact" || it in contactKeys }
    val shared = slot == 1 && opened["shareContact"] == true

    fun changes(account: String, name: String, relation: String, phone: String): Pair<Map<String, String>, Map<String, String>> {
        require(account == uid && name.isNotBlank() && phone.count { it.isDigit() } >= 10) {
            "Request a fresh contact preview in My Profile."
        }
        val data = mapOf("emergency${slot}Name" to name, "emergency${slot}Relation" to relation,
            "emergency${slot}Phone" to phone)
        val card = if (shared) mapOf("emergencyName" to name, "emergencyPhone" to phone) else emptyMap()
        return data to card
    }

    private companion object {
        val contactKeys = (1..2).flatMap { slot -> listOf("Name", "Phone", "Relation").map { "emergency$slot$it" } }
    }
}
