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
