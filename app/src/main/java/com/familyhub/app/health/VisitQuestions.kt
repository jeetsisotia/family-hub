package com.familyhub.app.health

import com.familyhub.app.health.schedule.CourseDay
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * What the person wants to ask at a doctor's visit, and what was answered. Kept on the appointment itself, under visitQuestions.<id>, one
 * entry per question, so two phones adding at the same time keep both. Only the person's own words: nothing is suggested. Pure Kotlin,
 * tested by VisitQuestionsTest.
 */
object VisitQuestions {
    const val FIELD = "visitQuestions"
    const val MAX_TEXT = 300; const val MAX_ANSWER = 1000
    /** A visit stays here this many days afterwards, so that the answers can still be written down. */
    const val DAYS_AFTER = 14
    data class Question(val id: String, val text: String, val asked: Boolean, val answer: String, val at: Long)
    data class Visit(val key: String, val title: String, val person: String, val date: LocalDate, val private: Boolean, val questions: List<Question>, val record: Map<String, Any?>)

    private fun text(v: Any?) = (v as? String).orEmpty().trim()
    private val ID = Regex("[A-Za-z0-9]{1,40}")

    fun questions(rec: Map<String, Any?>): List<Question> = (rec[FIELD] as? Map<*, *>).orEmpty().mapNotNull { (k, v) ->
        val m = v as? Map<*, *>; val t = text(m?.get("text"))
        if (k !is String || m == null || t.isEmpty()) null else Question(k, t, m["asked"] == true, text(m["answer"]), (m["at"] as? Number)?.toLong() ?: 0L)
    }.sortedWith(compareBy({ it.at }, { it.id }))

    /** Visits from today on, soonest first, then those of the last [DAYS_AFTER] days, latest first. An appointment without a date is not a known visit. */
    fun visits(records: Collection<Map<String, Any?>>, zone: ZoneId, now: Long): List<Visit> {
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val all = records.filter { it["type"] == "health" && text(it["category"]) == "Appointment" && it["isDeleted"] != true }.mapNotNull { r ->
            val day = (r["dateMillis"] as? Number)?.toLong()?.let { CourseDay.of(it, zone) } ?: return@mapNotNull null
            if (day.isBefore(today.minusDays(DAYS_AFTER.toLong()))) null
            else Visit("${r["id"]}|${r["_private"] == true}", text(r["title"]).ifEmpty { "Visit" }, text(r["memberName"]), day, r["_private"] == true, questions(r), r)
        }
        val (past, next) = all.partition { it.date.isBefore(today) }
        return next.sortedWith(compareBy({ it.date }, { it.title })) + past.sortedWith(compareByDescending<Visit> { it.date }.thenBy { it.title })
    }

    private fun path(id: String): String { require(ID.matches(id)) { "question id" }; return "$FIELD.$id" }
    private fun clip(s: String, max: Int) = s.map { if (it.isISOControl() && it != '\n') ' ' else it }.joinToString("").trim().take(max).trim()

    /** The fields to write for a new question; null when nothing was typed. */
    fun add(id: String, typed: String, now: Long): Map<String, Any?>? = clip(typed, MAX_TEXT).takeIf { it.isNotEmpty() }
        ?.let { mapOf(path(id) to mapOf("text" to it, "asked" to false, "answer" to "", "at" to now), "updatedAt" to now) }
    /** Only the tick, so that an answer written on another phone at the same time stays. */
    fun tick(id: String, asked: Boolean, now: Long): Map<String, Any?> = mapOf(path(id) + ".asked" to asked, "updatedAt" to now)
    /** Writing an answer also ticks the question. Null when the question was emptied. Only what changed is written. */
    fun edit(q: Question, typed: String, answer: String, now: Long): Map<String, Any?>? {
        val t = clip(typed, MAX_TEXT).ifEmpty { return null }; val a = clip(answer, MAX_ANSWER); val p = path(q.id)
        return buildMap {
            if (t != q.text) put("$p.text", t)
            if (a != q.answer) { put("$p.answer", a); if (a.isNotEmpty()) put("$p.asked", true) }
            if (isNotEmpty()) put("updatedAt", now)
        }
    }
    fun removePath(id: String): String = path(id)
}
