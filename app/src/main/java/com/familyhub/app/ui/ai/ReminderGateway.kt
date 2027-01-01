package com.familyhub.app.ui.ai

import com.familyhub.app.core.platform.ActionIntent
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.formatDate
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.str

/**
 * Deterministic action gateway for reminders. Runs before every answer path in the assistant, so
 * "remove all bill reminders older than a week" is an action, never a list of upcoming bills.
 * Steps: understand (ActionIntent) → find the records → preview → confirm on the card → apply → Undo → audit log.
 * Only reminder records change: bills, payments and transactions are never deleted from here.
 */
object ReminderGateway {
    val KINDS = setOf("remove_reminders", "archive_reminders", "done_reminders")

    fun handle(text: String, env: AppEnv, now: Long = System.currentTimeMillis()): AppCommands.Result? {
        val ask = ActionIntent.parse(text) ?: return ActionIntent.clarification(text)?.let { AppCommands.Result(it, emptyList()) }
        val recs = env.data["items"].orEmpty().filter { it.str("type") == "reminder" && it["isDeleted"] != true }
        // "Done" for a whole list would end repeating reminders for good, so those are ticked day by day on their own page.
        val repeating = recs.filter { com.familyhub.app.ui.modules.repeatingReminder(it) }.map { it.str("id") }.toSet()
        val rems = recs.map { // A repeating reminder counts from its next day: its first date being long past does not make it old or overdue.
            ActionIntent.Rem(it.str("id"), it.str("title"), it.str("category"),
                it.lng("dateMillis")?.let { d -> com.familyhub.app.ui.modules.nextOccurrenceOf(it, d, it.str("repeat"), now)
                    // Its day has passed only when the day is over: one due today is not overdue from noon on.
                    .let { n -> if (it.str("id") in repeating) com.familyhub.app.work.ReminderRules.atTime(n, 23, 59) else n } }, it["done"] == true) }
        val picked = ActionIntent.select(ask, rems, now).filter { ask.verb != ActionIntent.Verb.MARK_DONE || !it.done && it.id !in repeating }
        val what = buildString {
            if (ask.keywords.isNotEmpty()) append(ask.keywords.joinToString(" / ") + " ")
            append("reminders")
            when {
                ask.olderThanDays != null -> append(" dated more than ${ask.olderThanDays} day(s) ago")
                ask.overdueOnly -> append(" whose date has passed")
            }
        }
        if (ask.olderThanDays == null && !ask.overdueOnly && !ask.all) return AppCommands.Result(
            "Which reminders should I ${verbWord(ask.verb)}? Say for example \"older than a week\", \"overdue\" or \"all card reminders\". " +
                "Nothing has been changed.", emptyList())
        if (picked.isEmpty()) return AppCommands.Result("I found no $what. Nothing was changed.", emptyList())
        val byId = recs.associateBy { it.str("id") }
        val refs = picked.mapNotNull { byId[it.id] }
        val kind = when (ask.verb) { ActionIntent.Verb.DELETE -> "remove_reminders"; ActionIntent.Verb.ARCHIVE -> "archive_reminders"; else -> "done_reminders" }
        val list = picked.sortedBy { it.dateMillis ?: 0L }.take(12).joinToString("\n") { "• ${it.title.ifBlank { "Reminder" }}" + (it.dateMillis?.let { d -> " (${formatDate(d)})" } ?: "") }
        val more = if (picked.size > 12) "\n…and ${picked.size - 12} more." else ""
        val effect = when (kind) {
            "remove_reminders" -> "This removes only these reminders. Bills, payments and transactions are not touched, and you can Undo."
            "archive_reminders" -> "They are marked done and archived; nothing else changes."
            else -> "They are marked done; repeating reminders are left out."
        }
        return AppCommands.Result("I found ${picked.size} $what:\n$list$more\n\n$effect Tap ${actionButton(kind)} to confirm.",
            listOf(AiAction(kind = kind, title = "${picked.size} reminder(s)", collection = "items", refs = refs,
                query = refs.joinToString(",") { it.str("id") + "|" + (if (it[PRIVATE_FLAG] == true) "p" else "s") },
                dateText = what)))
    }

    private fun verbWord(v: ActionIntent.Verb) = when (v) { ActionIntent.Verb.DELETE -> "remove"; ActionIntent.Verb.ARCHIVE -> "archive"; else -> "mark done" }

    /** Undo, also after the app restarts: the ids are kept on the card. */
    suspend fun undo(env: AppEnv, a: AiAction) {
        val refs = a.refs.ifEmpty {
            a.query.split(",").filter { it.contains('|') }.map { val (id, p) = it.split('|'); mapOf("id" to id, PRIVATE_FLAG to (p == "p")) }
        }
        if (refs.isEmpty()) throw IllegalStateException("Nothing to undo.")
        val now = System.currentTimeMillis()
        val fields: Map<String, Any?> = when (a.kind) {
            "remove_reminders" -> mapOf("isDeleted" to false, "updatedAt" to now)
            "archive_reminders" -> mapOf("archived" to false, "done" to false, "updatedAt" to now)
            else -> mapOf("done" to false, "updatedAt" to now)
        }
        refs.forEach { r -> env.repo.setFieldsScoped(env.familyId, env.uid, "items", r, fields) }
    }
}
