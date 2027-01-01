package com.familyhub.app.family

/**
 * Handing a family over to another member: who may, to whom, and what changes on the two member cards.
 * Pure Kotlin, tested by HandoverTest; the web app has the same rules in family-tools.mjs. The database rules allow it only to the owner.
 */
object Handover {
    /** Typed by the person, because only the new owner could undo it. */
    const val WORD = "HAND OVER"
    fun confirmed(typed: String): Boolean = typed.trim().replace(Regex("\\s+"), " ").equals(WORD, ignoreCase = true)

    /** Whether the menu offers it for this member; the newest stored cards are checked again when it is done. */
    fun mayReceive(status: String, role: String, child: Boolean): Boolean = status == "ACTIVE" && !child && role != "CHILD"

    /** Why it cannot be done, or null. The maps are the stored documents, read in the same transaction. */
    fun problem(uid: String, targetUid: String, family: Map<String, Any?>?, me: Map<String, Any?>?, target: Map<String, Any?>?): String? = when {
        family == null -> "This family no longer exists."
        uid.isBlank() || family["ownerUid"] != uid -> "Only the family owner can hand over the family."
        me == null || me["status"] != "ACTIVE" -> "Your own member card could not be read. Try again when you are online."
        targetUid.isBlank() || targetUid == uid -> "Choose another member."
        target == null -> "This person is no longer in the family."
        target["status"] != "ACTIVE" -> "Approve this person before handing over the family."
        target["child"] == true || target["role"] == "CHILD" -> "A child cannot be the family owner."
        else -> null
    }

    /** The person who hands over stays in the family as a manager, so nothing they do today stops working. */
    fun formerOwner(): Map<String, Any?> = mapOf("role" to "ADULT", "isAdmin" to true)
    /** An owner sees every section, so limits set earlier go. */
    fun newOwner(): Map<String, Any?> = mapOf("role" to "OWNER", "canViewPrivateDocs" to true) + Permissions.memberFields(emptyMap())
}
