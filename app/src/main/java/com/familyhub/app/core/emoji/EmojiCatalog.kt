package com.familyhub.app.core.emoji

/**
 * All emojis with their English and Hindi search words, in the order of a phone's emoji keyboard (pure Kotlin, tested by EmojiCatalogTest).
 * The pictures are the phone's own; only names are kept here. An emoji the phone cannot draw is left out by [only].
 */
class EmojiCatalog(val all: List<Emoji>) {
    /** [tones] are the five skin tones, or empty. */
    data class Emoji(val group: Int, val text: String, val tones: List<String>, val name: String, val words: String)
    enum class Group(val title: String) { PEOPLE("Smileys and people"), ANIMALS("Animals and nature"), FOOD("Food and drink"), ACTIVITY("Activity"),
        TRAVEL("Travel and places"), OBJECTS("Objects"), SYMBOLS("Symbols"), FLAGS("Flags") }

    private val byText = HashMap<String, Emoji>().apply { all.forEach { e -> put(e.text, e); e.tones.forEach { put(it, e) } } }
    private val longest = byText.keys.maxOfOrNull { it.length } ?: 0
    fun find(text: String): Emoji? = byText[text]
    fun only(drawn: (String) -> Boolean) = EmojiCatalog(all.filter { drawn(it.text) }.map { e -> if (e.tones.all(drawn)) e else e.copy(tones = emptyList()) })
    fun group(g: Group): List<Emoji> = all.filter { it.group == g.ordinal }

    /** Every word typed must begin a search word. Names that match come before other words; within that the keyboard's own order. */
    fun search(typed: String, limit: Int = 120): List<Emoji> {
        val t = typed.trim().lowercase()
        find(typed.trim())?.let { return listOf(it) }
        val terms = t.split(SPACE).filter { it.isNotEmpty() }
        if (terms.isEmpty()) return emptyList()
        fun starts(text: String, term: String): Boolean { var i = text.indexOf(term)
            while (i >= 0) { if (i == 0 || text[i - 1] == ' ' || text[i - 1] == '-' || text[i - 1] == ',') return true; i = text.indexOf(term, i + 1) }; return false }
        return all.mapNotNull { e ->
            val name = e.name.lowercase()
            when { name == t -> 0 to e; terms.all { starts(name, it) } -> 1 to e; terms.all { starts(name, it) || starts(e.words, it) } -> 2 to e; else -> null }
        }.sortedBy { it.first }.take(limit).map { it.second }
    }

    /** [text] without its last character as a person sees it: a whole emoji goes at once, also a family, a flag or one with a skin tone. */
    fun deleteLast(text: String): String {
        if (text.isEmpty()) return text
        for (n in minOf(longest, text.length) downTo 2) if (byText.containsKey(text.takeLast(n))) return text.dropLast(n)
        val it = java.text.BreakIterator.getCharacterInstance(); it.setText(text)
        val end = it.last(); val from = it.previous()
        return if (from == java.text.BreakIterator.DONE || from >= end) "" else text.substring(0, from)
    }

    companion object {
        private val SPACE = Regex("\\s+")
        fun read(lines: Sequence<String>): EmojiCatalog = EmojiCatalog(lines.filter { it.isNotEmpty() && !it.startsWith("#") }.mapNotNull { l ->
            val f = l.split('\t'); val g = f[0].toIntOrNull()
            if (f.size != 5 || g == null || g !in Group.entries.indices || f[1].isEmpty()) null else Emoji(g, f[1], f[2].split(' ').filter { it.isNotEmpty() }, f[3], f[4])
        }.toList())
    }
}
