package com.familyhub.app.core.chat

/**
 * Disappearing messages, like WhatsApp, on the free plan and the existing rules: the setting is a short notice
 * in the chat ("⏱ Disappearing messages: 24 hours"), so everyone in the chat sees who turned it on and when.
 * Messages sent after it are hidden on every phone once the time passes, and the sender's phone erases its own
 * expired messages from the server (the rules let only the sender do that). Pure Kotlin, tested in tools/agent-test.
 */
object Disappearing {
    const val PREFIX = "⏱ Disappearing messages: "
    private const val H = 3_600_000L
    val OPTIONS: List<Pair<String, Long>> = listOf("Off" to 0L, "24 hours" to 24 * H, "7 days" to 7 * 24 * H, "90 days" to 90 * 24 * H)

    data class Msg(val id: String, val senderUid: String, val text: String, val at: Long, val deleted: Boolean = false)

    fun notice(label: String) = PREFIX + label
    fun isNotice(text: String) = text.startsWith(PREFIX)
    fun durationOf(text: String): Long? = if (!isNotice(text)) null else OPTIONS.firstOrNull { it.first.equals(text.removePrefix(PREFIX).trim(), true) }?.second

    /** The timer in force now (0 when off), from the newest notice. */
    fun current(msgs: List<Msg>): Long = msgs.filter { !it.deleted }.sortedBy { it.at }.lastOrNull { durationOf(it.text) != null }?.let { durationOf(it.text) } ?: 0L

    /** The timer that applied when this message was sent (the newest notice before it). */
    private fun timerFor(m: Msg, notices: List<Msg>): Long = notices.lastOrNull { it.at <= m.at }?.let { durationOf(it.text) } ?: 0L

    fun expired(msgs: List<Msg>, now: Long): Set<String> {
        val sorted = msgs.sortedBy { it.at }
        val notices = sorted.filter { !it.deleted && durationOf(it.text) != null }
        if (notices.isEmpty()) return emptySet()
        return sorted.filter { m -> !isNotice(m.text) && timerFor(m, notices).let { t -> t > 0 && now - m.at >= t } }.map { it.id }.toSet()
    }

    /** My own expired messages that still have text on the server: these my phone erases. */
    fun toErase(msgs: List<Msg>, myUid: String, now: Long): List<String> {
        val gone = expired(msgs, now)
        return msgs.filter { it.id in gone && it.senderUid == myUid && !it.deleted }.map { it.id }
    }

    fun label(ms: Long): String = OPTIONS.firstOrNull { it.second == ms }?.first ?: "Off"
}
