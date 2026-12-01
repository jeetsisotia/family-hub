@file:Suppress("UNUSED_PARAMETER")
package com.google.firebase.firestore

import com.google.android.gms.tasks.Task

class SnapshotMetadata(val isFromCache: Boolean = false, private val pending: Boolean = false) {
    fun hasPendingWrites() = pending
}
class DocumentSnapshot(
    private val data: Map<String, Any?> = emptyMap(),
    private val present: Boolean = true,
    val metadata: SnapshotMetadata = SnapshotMetadata()
) {
    fun exists() = present
    fun getString(field: String): String? = data[field] as String?
    fun <T> toObject(type: Class<T>): T? = null
}
enum class MetadataChanges { INCLUDE }
class SetOptions { companion object { fun merge() = SetOptions() } }
interface ListenerRegistration { fun remove() }

class TestListener(
    val path: String,
    val metadataChanges: MetadataChanges?,
    private val callback: (DocumentSnapshot?, Exception?) -> Unit
) : ListenerRegistration {
    var removed = false
        private set
    override fun remove() { removed = true }
    // Deliberately permits delivery after removal, as a queued SDK callback can still arrive.
    fun deliver(snapshot: DocumentSnapshot? = null, error: Exception? = null) { callback(snapshot, error) }
}

class FirebaseFirestore {
    val listeners = arrayListOf<TestListener>()
    fun collection(path: String) = CollectionReference(this, path)
    fun active(path: String): List<TestListener> = listeners.filter { it.path == path && !it.removed }
    fun latest(path: String): TestListener = active(path).lastOrNull() ?: error("No active listener at $path")
    fun emit(path: String, snapshot: DocumentSnapshot? = null, error: Exception? = null) {
        active(path).toList().forEach { it.deliver(snapshot, error) }
    }
}
class CollectionReference(private val db: FirebaseFirestore, private val path: String) {
    fun document(id: String) = DocumentReference(db, "$path/$id")
}
class DocumentReference(private val db: FirebaseFirestore, private val path: String) {
    fun collection(name: String) = CollectionReference(db, "$path/$name")
    fun addSnapshotListener(callback: (DocumentSnapshot?, Exception?) -> Unit): ListenerRegistration = listen(null, callback)
    fun addSnapshotListener(metadataChanges: MetadataChanges, callback: (DocumentSnapshot?, Exception?) -> Unit): ListenerRegistration = listen(metadataChanges, callback)
    private fun listen(metadataChanges: MetadataChanges?, callback: (DocumentSnapshot?, Exception?) -> Unit): ListenerRegistration {
        val listener = TestListener(path, metadataChanges, callback)
        db.listeners += listener
        return listener
    }
    fun get(): Task<DocumentSnapshot> = Task { error("Unexpected network read at $path") }
    fun set(value: Any, options: SetOptions): Task<Unit> = Task { error("Unexpected write at $path") }
    fun delete(): Task<Unit> = Task { error("Unexpected delete at $path") }
}
