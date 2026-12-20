package com.familyhub.app.data.remote

/** Compare only fields about to be written. Background sync may update unrelated preferences. */
internal object ProfileSave {
    private val publicFields = setOf("name", "photoData", "phone", "emergencyName", "emergencyPhone",
        "dobMillis", "anniversaryMillis", "bloodGroup", "heightCm", "weightKg")

    private val sharedBy = mapOf(
        "sharePhoto" to setOf("photoData"),
        "shareContact" to setOf("phone", "emergencyName", "emergencyPhone"),
        "shareDob" to setOf("dobMillis", "anniversaryMillis"),
        "shareBlood" to setOf("bloodGroup"),
        "shareBody" to setOf("heightCm", "weightKg")
    )

    /**
     * A non-active membership is not a sharing destination. Remove every previously shared detail
     * regardless of today's toggle values; retain only the display name needed to identify the card.
     */
    private val inactiveCardFields = publicFields - "name"

    fun inactiveFields(stored: Map<String, Any?>): Set<String> =
        inactiveCardFields.intersect(stored.keys)

    fun validate(
        opened: Map<String, Any?>, current: Map<String, Any?>, fields: Set<String>,
        cardFields: Set<String>, requestedFamilies: List<String>
    ) {
        require(cardFields.all { it in publicFields }) { "Unexpected profile sharing field." }
        require(opened["shareContact"] == current["shareContact"]) { "Contact sharing changed." }
        require(fields.all { opened[it] == current[it] }) { "Profile changed on another device." }
        val families = (current["familyIds"] as? List<*>)?.filterIsInstance<String>().orEmpty() +
            listOfNotNull(current["activeFamilyId"] as? String)
        require(requestedFamilies.toSet() == families.filter { it.isNotBlank() }.toSet()) {
            "Family membership changed."
        }
    }
}
