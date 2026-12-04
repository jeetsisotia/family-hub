@file:Suppress("UNUSED_PARAMETER")

package com.google.firebase.firestore

import com.google.android.gms.tasks.Task

/** No Firebase SDK or network. Only delete is exercised; other SDK shapes permit compiling the actual repositories. */
object CleanupDriver {
    val requests = mutableListOf<String>()
    var afterDelete: suspend (String) -> Unit = { }
    fun reset() { requests.clear(); afterDelete = { } }
}

class FirebaseFirestore {
    companion object { fun getInstance() = FirebaseFirestore() }
    fun collection(name: String) = CollectionReference(name)
    fun batch() = WriteBatch()
}
open class Query {
    fun whereArrayContains(field: String, value: Any) = this
    fun limit(value: Long) = this
    fun addSnapshotListener(listener: (QuerySnapshot?, Exception?) -> Unit) = ListenerRegistration()
}
class CollectionReference(private val path: String) : Query() {
    fun document(id: String) = DocumentReference("$path/$id")
}
class DocumentReference(private val path: String) {
    fun collection(name: String) = CollectionReference("$path/$name")
    fun get() = Task<DocumentSnapshot> { error("Unexpected read in cleanup test") }
    fun set(value: Any) = Task<Unit> { error("Unexpected set in cleanup test") }
    fun update(value: Map<String, Any>) = Task<Unit> { error("Unexpected update in cleanup test") }
    fun update(field: String, value: Any) = Task<Unit> { error("Unexpected update in cleanup test") }
    fun delete(): Task<Unit> {
        CleanupDriver.requests += path
        return Task { CleanupDriver.afterDelete(path) }
    }
    fun addSnapshotListener(listener: (DocumentSnapshot?, Exception?) -> Unit) = ListenerRegistration()
}
class DocumentSnapshot {
    val id = "unused"
    fun getString(field: String): String? = null
    fun getLong(field: String): Long? = null
    fun get(field: String): Any? = null
}
class QuerySnapshot { val documents = emptyList<DocumentSnapshot>() }
class ListenerRegistration { fun remove() { } }
class WriteBatch {
    fun set(ref: DocumentReference, value: Any) = this
    fun update(ref: DocumentReference, value: Map<String, Any>) = this
    fun commit() = Task<Unit> { error("Unexpected batch in cleanup test") }
}
object FieldValue {
    fun arrayUnion(value: String) = Any()
    fun arrayRemove(value: String) = Any()
}
