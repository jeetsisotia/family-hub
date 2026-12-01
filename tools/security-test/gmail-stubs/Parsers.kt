package com.familyhub.app.money

/** Parsing itself is covered by the import suites; this suite tests account/auth/HTTP boundaries. */
data class ParsedTxn(val key: String = "")
data class ParsedAlert(val kind: String, val title: String, val dueMillis: Long?, val receivedMillis: Long)
object TxnParser {
    @Suppress("UNUSED_PARAMETER")
    fun parse(text: String, sender: String, date: Long, source: String): ParsedTxn? = null
}
object AlertParser {
    @Suppress("UNUSED_PARAMETER")
    fun parse(text: String, sender: String, date: Long, source: String, key: String): ParsedAlert? = null
}
