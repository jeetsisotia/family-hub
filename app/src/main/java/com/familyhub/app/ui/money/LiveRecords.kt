package com.familyhub.app.ui.money

/**
 * Which records a screen that follows the database itself should show.
 * The live list is the authoritative, correctly scoped state of this account (the same stream the app root reads),
 * so once it has arrived it replaces the list handed down by the route whatever its size: an edit that keeps the
 * count, a deletion that lowers it, a revocation that empties it. Until it arrives, the route's list is shown.
 * A new account or family starts a new stream (the caller keys on both), so nothing from the previous scope remains.
 */
object LiveRecords {
    fun <T> effective(fromRoute: List<T>, live: List<T>?): List<T> = live ?: fromRoute

    /**
     * The space a list should show when it opens one record (a notification tap): the record's own space, so that after
     * the record is closed the list behind it contains it. An "Only me" record (the private flag, as RecordRepository
     * sets it) opens Personal; a shared record opens Family. Returns true for the Family view.
     */
    fun familyViewFor(record: Map<String, Any?>): Boolean = record["_private"] != true
}
