package com.familyhub.app.ui.common

/**
 * One shared reading of digits (QA PH-1, NUM-1). Phones with a Hindi, Arabic or other keyboard type digits
 * such as "५००"; Kotlin's isDigit() accepts them but toDouble()/an SMS number do not. Every input filter and
 * phone reader maps them to 0-9 first, so what is shown, saved and sent is the same number.
 */
fun String.asciiDigits(): String {
    var plain = true
    for (c in this) if (c.code > 127 && Character.digit(c, 10) >= 0) { plain = false; break }
    if (plain) return this
    val sb = StringBuilder(length)
    for (c in this) {
        val d = if (c.code > 127) Character.digit(c, 10) else -1
        sb.append(if (d >= 0) ('0' + d) else c)
    }
    return sb.toString()
}

object Numerals {
    /** A typed amount: digits and at most one decimal point, any script of digits accepted. */
    fun amount(raw: String): String {
        var dot = false
        val sb = StringBuilder()
        for (c in raw.asciiDigits()) {
            if (c in '0'..'9') sb.append(c)
            else if (c == '.' && !dot) { dot = true; sb.append(c) }
        }
        return sb.toString()
    }

    /** Message for a screen reader and for the field, or null when the amount is usable. */
    fun amountProblem(text: String, allowZero: Boolean = false): String? {
        if (text.isBlank()) return "Enter an amount"
        val v = text.asciiDigits().toDoubleOrNull() ?: return "That is not a valid amount"
        if (v < 0) return "The amount cannot be negative"
        if (!allowZero && v == 0.0) return "The amount must be more than zero"
        return null
    }
}
