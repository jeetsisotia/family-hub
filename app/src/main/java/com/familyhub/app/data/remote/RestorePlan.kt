package com.familyhub.app.data.remote

/**
 * Decides what a backup restore may write (A02/A11), without Android or Firestore so it can be unit-tested.
 *
 * Records are identified by their scoped identity, "private:<id>" (Only me) or "family:<id>" (shared), never by the
 * bare id: the same id can exist once in each scope and they are different records.
 *
 * Rules:
 *  - A backup made for another family is refused as a whole. A backup that does not say which family it came from
 *    (older files) is restored only after the person confirms it is from this family.
 *  - "Only me" entries are restored only for the person who made the backup; another person's private entries are
 *    refused, never copied into the restorer's own Personal space.
 *  - Anything already here (same scoped identity, deleted ones included) is left exactly as it is.
 *  - An entry whose id now lives in the other scope (moved between Only me and the family) is skipped, so restoring
 *    never creates a second copy of it.
 *  - Only NEW entries are written, each once.
 */
object RestorePlan {
    enum class Kind { NEW, IDENTICAL, CONFLICT, OTHER_SCOPE, REFUSED }

    /**
     * The final, transaction-time decision for one restore write.
     *
     * Planning is only a preview: another device may create the same scoped id before the write.
     * The repository must read both exact scopes in one transaction and call this before writing.
     */
    enum class WriteDecision { CREATE, CONFLICT, OTHER_SCOPE }

    fun writeDecision(destinationExists: Boolean, otherScopeExists: Boolean): WriteDecision = when {
        destinationExists -> WriteDecision.CONFLICT
        otherScopeExists -> WriteDecision.OTHER_SCOPE
        else -> WriteDecision.CREATE
    }

    data class Source(val familyId: String?, val familyName: String?, val byUid: String?)
    data class Entry(val collection: String, val rec: Map<String, Any?>, val key: String, val kind: Kind)

    enum class FamilyCheck { SAME_FAMILY, UNKNOWN_SOURCE, OTHER_FAMILY }

    private const val PRIVATE = "_private"

    fun familyCheck(src: Source, destFamilyId: String): FamilyCheck = when {
        src.familyId.isNullOrBlank() -> FamilyCheck.UNKNOWN_SOURCE
        src.familyId == destFamilyId -> FamilyCheck.SAME_FAMILY
        else -> FamilyCheck.OTHER_FAMILY
    }

    /** "private:<id>" or "family:<id>"; null without an id. */
    fun key(r: Map<String, Any?>): String? = (r["id"] as? String)?.takeIf { it.isNotBlank() }?.let { (if (r[PRIVATE] == true) "private:" else "family:") + it }

    private fun otherKey(k: String): String = if (k.startsWith("private:")) "family:" + k.removePrefix("private:") else "private:" + k.removePrefix("family:")

    private fun content(r: Map<String, Any?>) = r - PRIVATE

    /**
     * The same stored value, whatever number type carries it: a file writes 100.0 as 100 and reads it back as an Int, while the
     * server answers Long or Double. Whole numbers are compared exactly; nothing else is rounded or converted.
     */
    fun sameValue(a: Any?, b: Any?): Boolean = when {
        a is Number && b is Number -> number(a) == number(b)
        a is Map<*, *> && b is Map<*, *> -> a.size == b.size && a.all { (k, v) -> b.containsKey(k) && sameValue(v, b[k]) }
        a is List<*> && b is List<*> -> a.size == b.size && a.indices.all { sameValue(a[it], b[it]) }
        else -> a == b
    }

    private fun number(n: Number): Any = when (n) {
        is Double, is Float -> n.toDouble().let { if (it % 1.0 == 0.0 && Math.abs(it) <= 9007199254740992.0) it.toLong() else it }
        is Byte, is Short, is Int, is Long -> n.toLong()
        else -> n
    }

    /**
     * Every backup entry with its decision. [restorerUid] is the person restoring. Nothing is planned when the family
     * check is OTHER_FAMILY, or UNKNOWN_SOURCE without [sourceConfirmed].
     */
    fun plan(
        backup: Map<String, List<Map<String, Any?>>>,
        existing: Map<String, List<Map<String, Any?>>>,
        src: Source,
        destFamilyId: String,
        restorerUid: String,
        sourceConfirmed: Boolean
    ): List<Entry> {
        val check = familyCheck(src, destFamilyId)
        val allowed = check == FamilyCheck.SAME_FAMILY || (check == FamilyCheck.UNKNOWN_SOURCE && sourceConfirmed)
        val out = ArrayList<Entry>()
        for ((collection, recs) in backup) {
            val here = existing[collection].orEmpty().mapNotNull { r -> key(r)?.let { it to r } }.toMap()
            val seen = HashSet<String>()
            for (r in recs) {
                val k = key(r) ?: continue
                if (!seen.add(k)) continue
                val kind = when {
                    !allowed -> Kind.REFUSED
                    r[PRIVATE] == true && (src.byUid.isNullOrBlank() || src.byUid != restorerUid) -> Kind.REFUSED
                    here.containsKey(k) -> if (sameValue(content(here.getValue(k)), content(r))) Kind.IDENTICAL else Kind.CONFLICT
                    here.containsKey(otherKey(k)) -> Kind.OTHER_SCOPE
                    else -> Kind.NEW
                }
                out.add(Entry(collection, r, k, kind))
            }
        }
        return out
    }

    fun counts(entries: List<Entry>): Map<Kind, Int> = Kind.values().associateWith { k -> entries.count { it.kind == k } }

    /** Scoped identities written per collection that are not on the server afterwards. */
    fun missingAfter(written: List<Entry>, after: Map<String, List<Map<String, Any?>>>): List<String> {
        val have = after.mapValues { (_, l) -> l.mapNotNull(::key).toSet() }
        return written.filter { it.key !in have[it.collection].orEmpty() }.map { it.collection + "/" + it.key }
    }
}
