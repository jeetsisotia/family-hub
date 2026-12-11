package com.familyhub.app.ui.hub

import com.familyhub.app.data.remote.PRIVATE_FLAG

/** Which records a Home view counts: the family's shared ones, or the person's own. */
fun homeViewFilter(
    familyView: Boolean,
    uid: String,
    name: String,
    otherMemberNames: List<String> = emptyList()
): (Map<String, Any?>) -> Boolean {
    if (familyView) return { it[PRIVATE_FLAG] != true }
    if (uid.isBlank()) return { false }

    val legacyName = name.trim().takeIf { candidate ->
        candidate.isNotEmpty() && otherMemberNames.none { it.trim().equals(candidate, ignoreCase = true) }
    }
    val identityKeys = listOf("createdByUid", "memberUid", "assignedToUid", "uid")
    val labelKeys = listOf("memberName", "assignedToName", "assignedTo", "createdByName")
    return { record ->
        if (record[PRIVATE_FLAG] == true) true
        else {
            val identities = identityKeys.mapNotNull { (record[it] as? String)?.takeIf(String::isNotBlank) }
            if (identities.isNotEmpty()) uid in identities
            else legacyName != null && labelKeys.any { key ->
                (record[key] as? String)?.trim()?.equals(legacyName, ignoreCase = true) == true
            }
        }
    }
}

/**
 * The one rule for Personal and Family everywhere (Home, Finance, lists, the daily brief, the assistant):
 * Family = entries shared with the family; Personal = "Only me" entries plus the shared entries this person added
 * (owner access to own shared records), never another member's. Without a signed-in identity Personal is only the
 * "Only me" entries. The old strict boundary showed Personal as zero for anyone who saves spending as shared.
 */
fun homeSpaceFilter(
    familyView: Boolean,
    uid: String = "",
    name: String = "",
    otherMemberNames: List<String> = emptyList()
): (Map<String, Any?>) -> Boolean =
    if (familyView || uid.isBlank()) { record -> (record[PRIVATE_FLAG] == true) != familyView }
    else homeViewFilter(false, uid, name, otherMemberNames)

/** Scope inputs before computing alerts so the totals and their source records agree. */
fun homeSpaceRecords(
    records: Map<String, List<Map<String, Any?>>>,
    familyView: Boolean,
    uid: String = "",
    name: String = "",
    otherMemberNames: List<String> = emptyList()
): Map<String, List<Map<String, Any?>>> {
    val inSpace = homeSpaceFilter(familyView, uid, name, otherMemberNames)
    return records.mapValues { (_, rows) -> rows.filter(inSpace) }
}

private val ASK_MINE = Regex("\\b(i|my|me|mine|maine|mera|meri|mere|mujhe)\\b")
private val ASK_FAMILY = Regex("\\b(we|our|us|family|humne|hamara|humara|hum|ghar)\\b")

/**
 * Whether a request is about Family (true) or Personal (false): "my…" is Personal, "our…/family" is Family (only
 * when the person has a family), and mixed or neither follows the space chosen on Home. Never a combined view.
 */
fun askFamilyFor(text: String, homeFamily: Boolean, hasFamily: Boolean): Boolean {
    val s = text.lowercase()
    val mine = ASK_MINE.containsMatchIn(s)
    val fam = ASK_FAMILY.containsMatchIn(s)
    return when {
        mine && !fam -> false
        fam && !mine -> hasFamily
        else -> homeFamily && hasFamily
    }
}
