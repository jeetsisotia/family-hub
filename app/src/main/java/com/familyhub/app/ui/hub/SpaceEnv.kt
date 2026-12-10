package com.familyhub.app.ui.hub

/** Personal/Family filter for the signed-in person (see homeSpaceFilter). */
fun com.familyhub.app.ui.AppEnv.spaceFilter(familyView: Boolean): (Map<String, Any?>) -> Boolean =
    homeSpaceFilter(familyView, uid, profile.name, members.filter { it.uid != uid }.map { it.name })

fun com.familyhub.app.ui.AppEnv.spaceRecords(familyView: Boolean): Map<String, List<Map<String, Any?>>> =
    data.mapValues { (_, rows) -> rows.filter(spaceFilter(familyView)) }
