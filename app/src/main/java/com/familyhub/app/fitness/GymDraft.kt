package com.familyhub.app.fitness

/**
 * A gym workout that is still going on: what was logged so far, so that going back, a call or Android ending the app loses nothing.
 * Pure Kotlin, tested by GymDraftTest. Numbers are only what the person typed.
 */
data class GymDraft(val started: Long, val name: String, val exercises: List<Exercise>, val sets: List<GymSet> = emptyList(), val unreadable: Int = 0) {
    /** [target] is the plan's own text, for example "3×10"; empty when there is none. */
    /** [joined] = a superset with the exercise above: done straight after it, the rest comes after the last one of them. */
    data class Exercise(val name: String, val target: String = "", val joined: Boolean = false)
    data class GymSet(val exercise: String, val weight: Double, val reps: Int, val at: Long)

    fun add(exercise: String): GymDraft = clean(exercise).let { n -> if (n.isEmpty() || exercises.any { it.name == n }) this else copy(exercises = exercises + Exercise(n)) }
    fun join(i: Int): GymDraft = copy(exercises = exercises.joinedAt(i))
    /** The exercise that follows without a rest, or null when the rest comes now. */
    fun straightAfter(exercise: String): String? = exercises.getOrNull(exercises.indexOfFirst { it.name == exercise }.takeIf { it >= 0 }?.plus(1) ?: -1)?.takeIf { it.joined }?.name
    fun log(exercise: String, weight: Double, reps: Int, at: Long): GymDraft = copy(sets = sets + GymSet(exercise, weight, reps, at))
    /** [index] counts the sets of this exercise, as they are shown. */
    fun remove(exercise: String, index: Int): GymDraft {
        val i = sets.withIndex().filter { it.value.exercise == exercise }.getOrNull(index)?.index ?: return this
        return copy(sets = sets.filterIndexed { n, _ -> n != i })
    }

    /** True when the last set is so long ago that the workout was left open: then the time counts up to that set. */
    fun leftOpen(now: Long): Boolean = sets.isNotEmpty() && now - sets.maxOf { it.at } > LEFT_OPEN_MS
    /** Milliseconds of this workout. A clock set back never gives a negative time. */
    fun duration(now: Long): Long = ((if (leftOpen(now)) sets.maxOf { it.at } else now) - started).coerceAtLeast(0L)
    fun minutes(now: Long): Int = (duration(now) / 60_000L).coerceIn(1L, 24 * 60L).toInt()

    fun write(): String = buildString {
        append("gym1\t").append(started).append('\t').append(name).append('\n')
        exercises.forEach { append("E\t").append(it.name).append('\t').append(it.target).append('\n') }
        // Lines of their own, so an older version still reads the exercises.
        exercises.filter { it.joined }.forEach { append("J\t").append(it.name).append('\n') }
        sets.forEach { append("S\t").append(it.exercise).append('\t').append(it.weight).append('\t').append(it.reps).append('\t').append(it.at).append('\n') }
    }

    /**
     * Whether the workout still open may go now that [this] one is saved: only when nothing was logged since. [stored] is what the phone
     * holds, [open] what the page shows (used when the phone could not keep it, [kept] false).
     */
    fun mayClose(stored: GymDraft?, open: GymDraft?, kept: Boolean): Boolean = write().let { it == stored?.write() || (!kept && it == open?.write()) }

    companion object {
        const val LEFT_OPEN_MS = 60 * 60_000L
        private fun clean(s: String) = s.map { if (it.isISOControl()) ' ' else it }.joinToString("").trim().take(120)

        fun start(now: Long, name: String, items: List<Pair<String, String>>, joined: Set<String> = emptySet()): GymDraft =
            GymDraft(now, clean(name), items.map { Exercise(clean(it.first), clean(it.second), it.first in joined) }.filter { it.name.isNotEmpty() }.distinctBy { it.name }.firstFree())

        /** Null when it is not such a file. A line that cannot be read is counted, not hidden. */
        fun read(text: String): GymDraft? {
            val lines = text.split('\n').filter { it.isNotEmpty() }
            val head = lines.firstOrNull()?.split('\t') ?: return null
            val started = head.getOrNull(1)?.toLongOrNull()
            if (head.size != 3 || head[0] != "gym1" || started == null || started <= 0) return null
            val exercises = ArrayList<Exercise>(); val sets = ArrayList<GymSet>(); var bad = 0
            for (l in lines.drop(1)) {
                val f = l.split('\t')
                val w = f.getOrNull(2)?.toDoubleOrNull(); val r = f.getOrNull(3)?.toIntOrNull(); val at = f.getOrNull(4)?.toLongOrNull()
                if (f[0] == "E" && f.size == 3 && f[1].isNotEmpty()) { if (exercises.none { it.name == f[1] }) exercises += Exercise(f[1], f[2]) }
                else if (f[0] == "J" && f.size == 2 && exercises.any { it.name == f[1] }) { val i = exercises.indexOfFirst { it.name == f[1] }; if (i > 0) exercises[i] = exercises[i].copy(joined = true) }
                else if (f[0] == "S" && f.size == 5 && f[1].isNotEmpty() && w != null && validWeight(w) && r != null && r in 1..1000 && at != null) sets += GymSet(f[1], w, r, at)
                else bad++
            }
            // A set is always shown under its exercise.
            sets.forEach { s -> if (exercises.none { it.name == s.exercise }) exercises += Exercise(s.exercise) }
            return GymDraft(started, head[2], exercises, sets, bad)
        }

        private fun validWeight(w: Double) = w.isFinite() && w >= 0.0 && w <= 100_000.0
        /** Kilograms as typed (0-9 digits); a comma is a decimal point, empty is body weight. Null when it is not a weight: never read as 0. */
        fun weight(typed: String): Double? {
            val t = typed.trim().replace(',', '.')
            if (t.isEmpty()) return 0.0
            return if (Regex("[0-9]*\\.?[0-9]+|[0-9]+\\.").matches(t)) t.toDoubleOrNull()?.takeIf(::validWeight) else null
        }
        fun reps(typed: String): Int? = typed.trim().toIntOrNull()?.takeIf { it in 1..1000 }
    }
}

/** Joins the exercise at [i] with the one above it, or parts them again. The first has none above it. */
internal fun List<GymDraft.Exercise>.joinedAt(i: Int): List<GymDraft.Exercise> = if (i !in 1 until size) this else mapIndexed { n, e -> if (n == i) e.copy(joined = !e.joined) else e }
internal fun List<GymDraft.Exercise>.firstFree(): List<GymDraft.Exercise> = mapIndexed { n, e -> if (n == 0 && e.joined) e.copy(joined = false) else e }
