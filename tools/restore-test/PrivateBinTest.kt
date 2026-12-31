import com.familyhub.app.data.remote.PrivateBin
import java.io.File

var fails = 0; var n = 0
fun check(what: String, ok: Boolean) { n++; if (!ok) { fails++; println("FAIL $what") } }

fun main() {
    val now = 1_800_000_000_000L; val day = 86_400_000L
    val note = mapOf("id" to "n1", "_private" to true, "type" to "note", "title" to "Plan", "isDeleted" to false, "nested" to mapOf("a" to listOf(1L, 2L)), "none" to null)
    val stored = PrivateBin.wrap("items", "n1", note, now)
    val back = PrivateBin.read(PrivateBin.key("items", "n1"), stored)
    check("what comes back is exactly what was stored", back?.record == note - "id" - "_private" && back?.id == "n1" && back.collection == "items" && back.deletedAt == now)
    check("the same id in two collections waits twice", PrivateBin.key("items", "x") != PrivateBin.key("tasks", "x"))
    for (bad in listOf("chats" to "x", "deleted" to "x", "items" to "", "users" to "x"))
        check("refused: $bad", runCatching { PrivateBin.wrap(bad.first, bad.second, note, now) }.isFailure)
    check("a copy under another key is not put back", PrivateBin.read("items__other", stored) == null)
    for (hole in stored.keys) check("incomplete without $hole", PrivateBin.read("items__n1", stored - hole) == null)
    check("an unknown collection is not put back", PrivateBin.read("vaults__n1", stored + ("collection" to "vaults")) == null && PrivateBin.read("items__n1", null) == null)

    check("diary entries and periods are really deleted", !PrivateBin.keeps(mapOf("type" to "period")) && !PrivateBin.keeps(mapOf("type" to "health", "category" to "Diary ")))
    check("other health entries are kept", PrivateBin.keeps(mapOf("type" to "health", "category" to "Medical report")) && PrivateBin.keeps(mapOf("type" to "medicine")) && PrivateBin.keeps(mapOf("id" to "only-the-id")))

    fun left(ago: Long) = PrivateBin.Entry("k", "items", "n1", now - ago, note).daysLeft(now)
    check("days left", left(0) == 30 && left(1) == 30 && left(day) == 29 && left(29 * day) == 1 && left(30 * day - 1) == 1 && left(30 * day) == 0 && left(90 * day) == 0)
    check("a phone clock that is ahead shows no more than 30", PrivateBin.Entry("k", "items", "n1", now + 5 * day, note).daysLeft(now) == 30)
    check("removed only after 30 days", now - 30 * day - 1 < PrivateBin.cutoff(now) && !(now - 30 * day < PrivateBin.cutoff(now)))

    // The write: the copy and the removal belong together, and nothing is put back over another entry.
    val repo = File("app/src/main/java/com/familyhub/app/data/remote/RecordRepository.kt").readText()
    val del = repo.substringAfter("private suspend fun deletePrivate(").substringBefore("/** This person's own deleted entries")
    check("one write", del.contains("firestore.batch().set(binRef(") && del.contains(".delete(ref).commit()") && del.indexOf("checkNotNull(answer)") in 1 until del.indexOf("firestore.batch()"))
    val expense = repo.substringAfter("private suspend fun mutateFreshExpense").substringBefore("private fun planned(")
    check("a personal money entry too, online and offline", Regex("binRef\\(uid, \"expenses\", ref.id\\)").findAll(expense).count() == 2 && expense.indexOf("tx.set(binRef(") < expense.indexOf("tx.delete(ref)"))
    val put = repo.substringAfter("suspend fun restorePrivate(").substringBefore("suspend fun purgePrivate(")
    check("restore checks the place before it writes", put.indexOf("check(!tx.get(back).exists())") in 1 until put.indexOf("tx.set(back") && put.contains("tx.delete(bin)") && !put.contains("merge"))
    for ((file, what) in listOf("ui/health/HealthDiaryCard.kt" to "diary", "ui/health/PeriodScreen.kt" to "period", "ui/fitness/RouteScreen.kt" to "recording"))
        check("the $what page still deletes at once", Regex("deleteScoped\\([^\\n]*keep = false\\)").containsMatchIn(File("app/src/main/java/com/familyhub/app/$file").readText()))

    val mark = repo.substringAfter("suspend fun setFieldsScoped(").substringBefore("if (fields.isEmpty())")
    check("marking deleted stores the moment once, before the write is planned", "\"deletedAt\" !in asked" in mark && "\"deletedByUid\" to uid" in mark)

    println("PrivateBin: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
