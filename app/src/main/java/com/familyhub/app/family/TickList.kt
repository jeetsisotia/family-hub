package com.familyhub.app.family

/**
 * A list kept as text, one thing a line, "[x]" in front when it is done (pure Kotlin, tested by TickListTest). The packing list of a trip
 * has always been kept like this. A change touches one line only and every other line stays as it was written.
 */
object TickList {
    const val MAX_LINES = 200
    const val MAX_TEXT = 120
    /** [line] is its place in the text, empty lines counted. */
    data class Item(val line: Int, val text: String, val done: Boolean)

    sealed interface Change
    data class Tick(val item: Item, val done: Boolean) : Change
    data class Remove(val item: Item) : Change
    data class Add(val text: String) : Change

    private val MARK = Regex("^\\s*(?:\\[([xX✓ ]?)]|([✓✔☑]))\\s*")
    private fun read(line: Int, raw: String): Item? {
        val m = MARK.find(raw); val text = (if (m == null) raw else raw.substring(m.range.last + 1)).trim()
        return if (text.isEmpty()) null else Item(line, text, m != null && (m.groupValues[2].isNotEmpty() || m.groupValues[1].isNotBlank()))
    }

    fun items(list: String): List<Item> = list.lines().mapIndexedNotNull(::read)
    fun clean(typed: String): String = typed.replace(Regex("[\\s\\p{Cntrl}]+"), " ").trim().let { t -> MARK.find(t)?.let { t.substring(it.range.last + 1) } ?: t }.take(MAX_TEXT).trim()
    /** The same list with nothing done yet, for the next time. */
    fun fresh(list: String): String = items(list).joinToString("\n") { it.text }
    /** "2 of 5", or "" for an empty list. */
    fun count(list: String): String = items(list).let { l -> if (l.isEmpty()) "" else "${l.count { it.done }} of ${l.size}" }

    /**
     * The list with [change] made, or null when it cannot be: the line is gone, or the list is full. Someone else may have added or removed
     * lines meanwhile, so the line is found by its words, the nearest one first.
     */
    fun apply(list: String, change: Change): String? {
        val lines = if (list.isBlank()) emptyList() else list.lines()
        fun find(i: Item) = items(list).filter { it.text == i.text }.minByOrNull { Math.abs(it.line - i.line) }
        return when (change) {
            is Add -> clean(change.text).takeIf { it.isNotEmpty() && lines.size < MAX_LINES }?.let { (lines.dropLastWhile { l -> l.isBlank() } + it).joinToString("\n") }
            is Remove -> find(change.item)?.let { at -> lines.filterIndexed { n, _ -> n != at.line }.joinToString("\n") }
            is Tick -> find(change.item)?.let { at -> if (at.done == change.done) list else
                lines.mapIndexed { n, l -> if (n != at.line) l else (if (change.done) "[x] " else "") + at.text }.joinToString("\n") }
        }
    }
}
