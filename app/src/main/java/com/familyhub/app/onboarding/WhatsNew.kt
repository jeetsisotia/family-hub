package com.familyhub.app.onboarding

/**
 * The first-run tour and the "What's new" notes after an update. Content lives in assets/whats-new.json (the web
 * app ships the same file); this file holds only the decisions, in plain Kotlin so they are unit tested.
 */
object WhatsNew {
    data class TourPage(val id: String, val emoji: String, val title: String, val text: String)
    data class Item(val emoji: String, val text: String)
    data class Release(val id: Int, val build: Int, val web: Boolean, val date: String, val title: String, val items: List<Item>)
    data class Content(val tour: List<TourPage>, val releases: List<Release>)

    sealed class Show {
        object Nothing : Show()
        object Tour : Show()
        data class News(val releases: List<Release>) : Show()
    }

    /** Releases this build contains, newest first. */
    fun inThisVersion(releases: List<Release>, currentBuild: Int): List<Release> =
        releases.filter { it.build in 1..currentBuild }.sortedByDescending { it.id }

    /**
     * What to show when the app opens: the tour for someone who has never seen it (a new member, or the first
     * version with the tour); otherwise the notes this person has not seen yet; otherwise nothing.
     */
    fun decide(content: Content, tourSeen: Boolean, lastSeenRelease: Int, currentBuild: Int): Show {
        if (!tourSeen && content.tour.isNotEmpty()) return Show.Tour
        val unseen = inThisVersion(content.releases, currentBuild).filter { it.id > lastSeenRelease }
        return if (unseen.isEmpty()) Show.Nothing else Show.News(unseen.take(3))
    }

    /** After the tour or the notes, everything this build contains counts as seen (the tour covers it for new people). */
    fun seenUpTo(content: Content, currentBuild: Int): Int = inThisVersion(content.releases, currentBuild).maxOfOrNull { it.id } ?: 0
}
