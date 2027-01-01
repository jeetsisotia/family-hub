package com.familyhub.app.health

import com.google.firebase.firestore.FieldPath
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.SetOptions
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/** The drinks of a day lie beside the water in the person's own daily record, which only they can read. Each has its own key, so two phones never overwrite each other. */
object DrinksStore {
    private fun key(d: LocalDate) = d.format(DateTimeFormatter.BASIC_ISO_DATE)
    private fun days(uid: String) = FirebaseFirestore.getInstance().collection("users").document(uid).collection("activity")

    /** Follows the days from [first] to [last]; a change made without signal is shown at once and sent later. [onRead] gets null when it cannot be read. */
    fun watch(uid: String, first: LocalDate, last: LocalDate, onRead: (Map<LocalDate, List<Drinks.Drink>>?) -> Unit): ListenerRegistration =
        days(uid).whereGreaterThanOrEqualTo(FieldPath.documentId(), key(first)).whereLessThanOrEqualTo(FieldPath.documentId(), key(last)).addSnapshotListener { rows, _ ->
            onRead(rows?.documents?.mapNotNull { r ->
                val d = runCatching { LocalDate.parse(r.id, DateTimeFormatter.BASIC_ISO_DATE) }.getOrNull() ?: return@mapNotNull null
                Drinks.read(r.get("drinks")).takeIf { it.isNotEmpty() }?.let { d to it }
            }?.toMap())
        }

    fun add(uid: String, date: LocalDate, drink: Drinks.Drink, onRefused: () -> Unit) = write(uid, date, drink.id, mapOf("kind" to drink.kind, "ml" to drink.ml, "at" to drink.at), onRefused)
    fun remove(uid: String, date: LocalDate, id: String, onRefused: () -> Unit) = write(uid, date, id, FieldValue.delete(), onRefused)

    private fun write(uid: String, date: LocalDate, id: String, value: Any, onRefused: () -> Unit) {
        days(uid).document(key(date)).set(mapOf("day" to key(date), "drinks" to mapOf(id to value)), SetOptions.merge()).addOnFailureListener { onRefused() }
    }
}
