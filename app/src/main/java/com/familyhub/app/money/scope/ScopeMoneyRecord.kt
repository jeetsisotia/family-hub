package com.familyhub.app.money.scope

/**
 * Read-only trusted handle beside a Money record. Delegates only business + transient
 * metadata fields, never stores the Java Read handle as a map field (e.g. in backup JSON).
 * A transformed/copy-only map is deliberately not trusted as an edit source. A caller
 * that needs to transform the form must retain the original opened record separately.
 */
internal class ScopeMoneyRecord(
    val provenance: ScopeSnapshot.Read,
    data: Map<String, Any?>
) : Map<String, Any?> by data.toMap() {
    private val valuesSnapshot = data.toMap()
    override fun equals(other: Any?): Boolean = valuesSnapshot == other
    override fun hashCode(): Int = valuesSnapshot.hashCode()
    // Avoid accidentally logging the contents or metadata of the record.
    override fun toString(): String = "ScopeMoneyRecord"
}
