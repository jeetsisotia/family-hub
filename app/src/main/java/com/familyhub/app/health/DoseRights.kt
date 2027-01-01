package com.familyhub.app.health

import com.familyhub.app.family.Permissions

/**
 * Who may mark a dose or change a medicine: the person's own "Only me" medicines always; the family's with Edit access to Health,
 * as in the database rules. Pure Kotlin: tested by DoseRightsTest.
 */
object DoseRights {
    const val REFUSED = "You don't have permission to change this medicine. Nothing was saved."

    class Refused : IllegalStateException(REFUSED)

    fun mayChange(onlyMe: Boolean, canEditHealth: Boolean) = onlyMe || canEditHealth

    fun ofFamily(path: String) = path.startsWith("families/")

    /**
     * For a change made without a connection, from the copies on this phone: [path] of the medicine, the [family] and this person's
     * [member] record. True only when these copies say the server will refuse it. Not known is not refused: the server decides later.
     */
    fun knownRefused(path: String, uid: String, family: Map<String, Any?>?, member: Map<String, Any?>?): Boolean {
        if (!ofFamily(path) || family == null || member == null) return false
        val admin = family["ownerUid"] == uid || member["isAdmin"] == true
        val perms = (member["perms"] as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) -> if (k is String && v is String) k to v else null }.toMap()
        return !Permissions.canEdit(perms, "health", admin)
    }
}
