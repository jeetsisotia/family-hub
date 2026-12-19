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

    /** Inactive memberships may lose revoked fields, never receive new profile values. */
    fun revokedFields(changes: Map<String, Any?>, stored: Map<String, Any?>): Set<String> =
        sharedBy.filterKeys { changes[it] == false }.values.flatten().intersect(stored.keys)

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
