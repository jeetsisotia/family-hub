package com.familyhub.app.core.platform

/**
 * Filled-in forms kept for the next time. A template holds what was typed, never a date, a photo or a done mark,
 * and it stays on this phone in the account that made it.
 */
object RecordTemplates {
    data class Template(val id: String, val route: String, val name: String, val private: Boolean, val values: Map<String, Any>)
    /** What the form knows about a field: its key and whether it may be kept. */
    data class Field(val key: String, val keep: Boolean)

    const val MAX_PER_LIST = 20
    const val MAX_NAME = 40
    private const val MAX_TEXT = 4000

    /** Everyday lists only: medicines, readings, money, cards, insurance, documents and the vault never get one. */
    private val ROUTES = setOf("household", "shopping", "travel", "maintenance", "notes", "meals", "chores", "birthdays",
        "pets", "school", "reminders", "habits", "workouts")
    private const val CODES = "Wifi or codes"
    private const val JOURNAL = "Journal"

    fun allowed(route: String) = route in ROUTES

    /** What of a form may be kept: text, numbers and switches that are filled in and may be kept. */
    fun keepable(fields: List<Field>, draft: Map<String, Any?>, numbers: Map<String, String>): Map<String, Any> {
        val out = LinkedHashMap<String, Any>()
        for (f in fields) {
            if (!f.keep) continue
            val typed = numbers[f.key]?.trim()
            val v: Any? = if (typed != null) typed else draft[f.key]
            when (v) {
                is String -> if (v.isNotBlank()) out[f.key] = v
                is Boolean -> if (v) out[f.key] = true
            }
        }
        return out
    }

    /** Why this cannot be kept, in words for the person, or null. */
    fun refusal(route: String, name: String, values: Map<String, Any>, all: List<Template>): String? = when {
        !allowed(route) -> "Templates are not available here."
        name.isBlank() -> "Give the template a name."
        route == "notes" && values["category"] == CODES -> "Passwords and codes are not kept as a template."
        route == "notes" && values["category"] == JOURNAL -> "Journal entries are not kept as a template."
        values.isEmpty() -> "Fill in something first."
        values.values.any { it is String && it.length > MAX_TEXT } -> "This text is too long for a template. At most $MAX_TEXT characters."
        all.any { it.route == route && it.name.equals(name.trim(), ignoreCase = true) } -> "You already have a template with this name."
        all.count { it.route == route } >= MAX_PER_LIST -> "You have $MAX_PER_LIST templates here. Remove one first."
        else -> null
    }

    fun forRoute(all: List<Template>, route: String) = all.filter { it.route == route }.sortedBy { it.name.lowercase() }

    /** Only keys the form still has: a field that was renamed or removed since is left out. */
    fun usable(t: Template, fields: List<Field>): Map<String, Any> {
        val keys = fields.filter { it.keep }.map { it.key }.toSet()
        return t.values.filterKeys { it in keys }
    }

    // One line per template, each part escaped, so a broken line costs one template and not the list.
    fun write(all: List<Template>): String = all.joinToString("\n") { t ->
        (listOf(t.id, t.route, t.name, if (t.private) "1" else "0") +
            t.values.flatMap { (k, v) -> listOf(k, if (v is Boolean) "b$v" else "s$v") }).joinToString("\t") { esc(it) }
    }

    fun read(text: String?): List<Template> = text.orEmpty().split("\n").mapNotNull { line ->
        val p = line.split("\t").map { unesc(it) }
        if (p.size < 4 || p.size % 2 != 0 || p[0].isBlank() || !allowed(p[1]) || p[2].isBlank()) return@mapNotNull null
        val values = LinkedHashMap<String, Any>()
        p.drop(4).chunked(2).forEach { (k, v) ->
            if (v.startsWith("s")) values[k] = v.drop(1) else if (v == "btrue") values[k] = true
        }
        // Anything but a clear "0" is treated as private, so a damaged line can never make an entry public.
        if (values.isEmpty()) null else Template(p[0], p[1], p[2], p[3] != "0", values)
    }.distinctBy { it.id }

    private fun esc(s: String) = s.replace("\\", "\\\\").replace("\t", "\\t").replace("\n", "\\n").replace("\r", "\\r")
    private fun unesc(s: String): String {
        val b = StringBuilder(); var i = 0
        while (i < s.length) {
            val c = s[i]
            if (c == '\\' && i + 1 < s.length) {
                b.append(when (s[i + 1]) { 't' -> '\t'; 'n' -> '\n'; 'r' -> '\r'; else -> s[i + 1] }); i += 2
            } else { b.append(c); i++ }
        }
        return b.toString()
    }
}
