package com.familyhub.app.core.platform

/**
 * Assistant foundation (2.4, RQ-24-04): what an assistant action is, whether trying it again is safe, and an honest
 * record of how it ended. No Android code (tools/platform-test/ActionLedgerTest.kt checks it).
 *
 * The rule behind all of it: a save that was sent but never answered is neither done nor failed. It is "not confirmed",
 * and it may be repeated only when repeating cannot add a second copy or count something twice.
 */
object ActionRegistry {

    enum class Repeat {
        /** Writes the same record, or sets the same value: a second run changes nothing more. */
        SAME_RESULT,
        /** Adds to a total, picks its target from the current time, or changes linked records: look before repeating. */
        CHECK_FIRST
    }

    /** [section] is the access section the action changes; null when it changes no shared section. */
    data class Spec(val kind: String, val section: String?, val repeat: Repeat)

    private fun same(section: String?, vararg kinds: String) = kinds.map { Spec(it, section, Repeat.SAME_RESULT) }
    private fun check(section: String?, vararg kinds: String) = kinds.map { Spec(it, section, Repeat.CHECK_FIRST) }

    val ALL: List<Spec> =
        same("tasks", "shopping", "task", "reminder", "note", "remove_reminders", "archive_reminders", "done_reminders") +
        same("calendar", "event") +
        // Money cards carry one attempt id and a server receipt, so the same card cannot be saved twice.
        same("finance", "expense", "income", "bill", "budget", "category", "not_expense") +
        check("finance", "merge_refund", "recategorize") +
        // Section comes from the records on the card.
        same(null, "task_done") + check(null, "delete_dups") +
        // Health stays "Only me". Water adds to today's count; a medicine dose picks the slot nearest to now;
        // a period card starts a new period or edits the current one, depending on what is there at that moment.
        same(null, "vital", "workout", "period_end", "period_log") +
        check(null, "water", "medicine_taken", "period") +
        same(null, "theme", "palette") +
        // The contact preview is made for one state of the profile and has to be made again.
        check(null, "emergency")

    private val byKind = ALL.associateBy { it.kind }

    fun spec(kind: String): Spec? = byKind[kind]
}

object ActionLedger {

    enum class Outcome { STARTED, DONE, FAILED, UNCONFIRMED, UNDONE }

    data class Receipt(
        /** The card's attempt id: every try of one card shares it. */
        val id: String,
        val kind: String,
        /** A short label, never the typed message. */
        val what: String,
        val outcome: Outcome,
        val at: Long,
        val reason: String = ""
    )

    /** Answers from the server that prove nothing was saved. Every other error may have come after the save. */
    private val REFUSALS = setOf("PERMISSION_DENIED", "UNAUTHENTICATED", "INVALID_ARGUMENT", "NOT_FOUND",
        "FAILED_PRECONDITION", "RESOURCE_EXHAUSTED", "ALREADY_EXISTS", "OUT_OF_RANGE", "UNIMPLEMENTED")

    /**
     * How an unsuccessful try ended. [sent] is true once any write was handed over; before that nothing can have changed.
     * [severalWrites] is true when the card changes more than one record in separate writes: a refusal of a later one
     * does not prove that the earlier ones were refused too.
     */
    fun unsuccessful(sent: Boolean, serverCode: String?, severalWrites: Boolean = false): Outcome = when {
        !sent -> Outcome.FAILED
        serverCode in REFUSALS && !severalWrites -> Outcome.FAILED
        else -> Outcome.UNCONFIRMED
    }

    /** Whether the card may offer Retry. An action the registry does not know is never repeated after an unclear end. */
    fun mayRetry(kind: String, outcome: Outcome): Boolean = when (outcome) {
        Outcome.FAILED -> true
        Outcome.UNCONFIRMED -> ActionRegistry.spec(kind)?.repeat == ActionRegistry.Repeat.SAME_RESULT
        Outcome.STARTED, Outcome.DONE, Outcome.UNDONE -> false
    }

    /** What the card says. */
    fun text(kind: String, outcome: Outcome): String = when (outcome) {
        Outcome.STARTED -> "Saving…"
        Outcome.DONE -> "Done"
        Outcome.FAILED -> "Not saved. Nothing was changed."
        Outcome.UNDONE -> "Undone"
        Outcome.UNCONFIRMED ->
            if (mayRetry(kind, outcome)) "Not confirmed yet. Trying again will not add it twice."
            else "Not confirmed. Check whether it is there before you ask again."
    }

    private fun allowed(from: Outcome, to: Outcome): Boolean = when (from) {
        // An answer always replaces "saving"; an unclear end can still be answered or tried again.
        Outcome.STARTED, Outcome.UNCONFIRMED -> to != Outcome.UNDONE
        Outcome.FAILED -> to == Outcome.STARTED || to == Outcome.DONE
        // A late failure never turns a finished save into "failed". Only Undo changes it.
        Outcome.DONE -> to == Outcome.UNDONE
        Outcome.UNDONE -> false
    }

    /**
     * Adds or updates one receipt, newest last, at most [keep]. A late or impossible step leaves the list unchanged.
     * A failed retry after an unclear first try stays unclear: the first try may still have been saved.
     */
    fun record(list: List<Receipt>, r: Receipt, keep: Int = 50): List<Receipt> {
        if (r.id.isBlank()) return list
        val old = list.lastOrNull { it.id == r.id } ?: return if (r.outcome == Outcome.UNDONE) list else (list + r).takeLast(keep)
        if (old.kind != r.kind || !allowed(old.outcome, r.outcome)) return list
        val unclearBefore = old.outcome == Outcome.UNCONFIRMED || old.reason == EARLIER_UNCLEAR
        val next = when {
            unclearBefore && r.outcome == Outcome.FAILED -> r.copy(outcome = Outcome.UNCONFIRMED)
            unclearBefore && r.outcome == Outcome.STARTED -> r.copy(reason = EARLIER_UNCLEAR)
            else -> r
        }
        return (list.filterNot { it.id == r.id } + next).takeLast(keep)
    }

    private const val EARLIER_UNCLEAR = "An earlier try was not confirmed."

    /** After the app restarts, anything still marked as saving has an unknown end. */
    fun afterRestart(list: List<Receipt>): List<Receipt> =
        list.map { if (it.outcome == Outcome.STARTED) it.copy(outcome = Outcome.UNCONFIRMED, reason = "The app closed before the answer came.") else it }

    /** The typed event for the shared bus, or null while there is nothing to announce. */
    fun event(r: Receipt): ActionEvent? = when (r.outcome) {
        Outcome.STARTED -> null
        Outcome.DONE -> ActionEvent.Done(r.id, r.kind, r.at)
        Outcome.FAILED -> ActionEvent.Failed(r.id, r.kind, r.at, r.reason)
        Outcome.UNCONFIRMED -> ActionEvent.Unconfirmed(r.id, r.kind, r.at)
        Outcome.UNDONE -> ActionEvent.Undone(r.id, r.kind, r.at)
    }
}

/** Typed results for listeners, which must handle every ending. They carry no titles or amounts. */
sealed interface ActionEvent {
    val id: String
    val kind: String
    val at: Long
    data class Done(override val id: String, override val kind: String, override val at: Long) : ActionEvent
    data class Failed(override val id: String, override val kind: String, override val at: Long, val reason: String) : ActionEvent
    data class Unconfirmed(override val id: String, override val kind: String, override val at: Long) : ActionEvent
    data class Undone(override val id: String, override val kind: String, override val at: Long) : ActionEvent
}
