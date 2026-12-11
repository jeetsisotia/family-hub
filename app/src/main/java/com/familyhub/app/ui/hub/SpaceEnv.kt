package com.familyhub.app.ui.hub

/** Personal/Family filter for the signed-in person (see homeSpaceFilter). */
fun com.familyhub.app.ui.AppEnv.spaceFilter(familyView: Boolean): (Map<String, Any?>) -> Boolean =
    homeSpaceFilter(familyView, uid, profile.name, members.filter { it.uid != uid }.map { it.name })

fun com.familyhub.app.ui.AppEnv.spaceRecords(familyView: Boolean): Map<String, List<Map<String, Any?>>> =
    data.mapValues { (_, rows) -> rows.filter(spaceFilter(familyView)) }

/** The payment sources and loans for the space shown on Home: one rule for the Accounts, Cards and Loans lists. */
@androidx.compose.runtime.Composable
fun com.familyhub.app.ui.AppEnv.itemsInSpace(): List<Map<String, Any?>> {
    val familyView = com.familyhub.app.ui.home.Space.family.value && familyId.isNotBlank()
    return androidx.compose.runtime.remember(data["items"], familyView, uid, profile.name, members) {
        data["items"].orEmpty().filter(spaceFilter(familyView))
    }
}

private val ASK_MINE = Regex("\\b(i|my|me|mine|maine|mera|meri|mere|mujhe)\\b")
private val ASK_FAMILY = Regex("\\b(we|our|us|family|humne|hamara|humara|hum|ghar)\\b")

/**
 * Which space a request is about: "my…" means Personal, "our…/family" means Family, and otherwise the space chosen
 * on Home. Answers are limited to that space; there is no silent combined view (private records never reach Family).
 */
fun com.familyhub.app.ui.AppEnv.askFamily(text: String): Boolean {
    val s = text.lowercase()
    val mine = ASK_MINE.containsMatchIn(s)
    val fam = ASK_FAMILY.containsMatchIn(s)
    return when {
        mine && !fam -> false
        fam && !mine -> familyId.isNotBlank()
        else -> com.familyhub.app.ui.home.Space.family.value && familyId.isNotBlank()
    }
}

/** This environment with every record list reduced to the space the request is about. */
fun com.familyhub.app.ui.AppEnv.scopedFor(text: String): com.familyhub.app.ui.AppEnv = copy(data = spaceRecords(askFamily(text)))

fun spaceLabel(familyView: Boolean) = if (familyView) "Family" else "Personal"
