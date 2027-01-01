import com.familyhub.app.health.DoseHistory
import com.familyhub.app.health.MedicineModel
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val z = ZoneId.of("Asia/Kolkata"); val today = LocalDate.of(2027, 1, 1)
    fun at(d: LocalDate, h: Int) = d.atTime(h, 0).atZone(z).toInstant().toEpochMilli()
    val now = LocalDateTime.of(2027, 1, 1, 12, 0).atZone(z).toInstant().toEpochMilli()
    val base = mapOf<String, Any?>("type" to "medicine", "id" to "m", "title" to "Tab A", "times" to "08:00, 20:00", "startMillis" to at(LocalDate.of(2026, 12, 29), 0), "createdAtMillis" to at(LocalDate.of(2026, 12, 1), 9))
    fun of(vararg m: Map<String, Any?>) = DoseHistory.build(m.toList(), z, now)
    val a = of(base + mapOf("taken" to mapOf("20261231_0800" to true, "20261230_0800" to true, "20261230_2000" to false, "20270101_0800" to true), "skipped" to mapOf("20261231_2000" to true))).single()
    check("counts, today left out", a.taken == 2 && a.skipped == 1 && a.notMarked == 3); check("words", a.text == "Taken 2, skipped 1, not marked 3")
    check("newest first, from the start day", a.days.map { it.date.dayOfMonth } == listOf(31, 30, 29))
    check("a day in words", a.days[0].text == "08:00 taken, 20:00 skipped" && a.days[1].text == "08:00 taken, 20:00 not marked")
    check("never called missed", "miss" !in a.days.joinToString { it.text } + a.text)
    val changed = base + mapOf(MedicineModel.HISTORY to mapOf("0000-00-00" to MedicineModel.snapshot(base), "2026-12-31" to MedicineModel.snapshot(base + ("times" to "09:00"))), "times" to "09:00")
    check("each day keeps its own times", of(changed).single().days.map { it.doses.map { d -> d.time } } == listOf(listOf("09:00"), listOf("08:00", "20:00"), listOf("08:00", "20:00")))
    val paused = base + mapOf("status" to "Paused", MedicineModel.HISTORY to mapOf("0000-00-00" to MedicineModel.snapshot(base), "2026-12-31" to MedicineModel.snapshot(base + ("status" to "Paused"))))
    check("a paused medicine keeps its earlier days", of(paused).single().days.map { it.date.dayOfMonth } == listOf(30, 29))
    check("marked at another time is listed", of(base + ("taken" to mapOf("20261231_1015" to true))).single().let { it.taken == 1 && it.days[0].text == "08:00 not marked, 10:15 taken, 20:00 not marked" })
    val needed = mapOf<String, Any?>("type" to "medicine", "id" to "p", "title" to "Tab P", "frequency" to "As needed", "createdAtMillis" to 1L, "taken" to mapOf("20261220_1100" to true))
    check("when needed: only what was taken", of(needed).single().let { it.taken == 1 && it.notMarked == 0 && it.days.size == 1 })
    check("30 days, not more", of(base - "startMillis" + ("createdAtMillis" to 1L)).single().days.let { it.size == 30 && it.last().date == today.minusDays(30) })
    check("added today, deleted or not a medicine: nothing", of(base - "startMillis" + ("createdAtMillis" to now), base + ("isDeleted" to true), base + ("type" to "vital")).isEmpty())
    val late = DoseHistory.build(listOf(base + ("times" to "23:50")), z, LocalDateTime.of(2027, 1, 1, 0, 10).atZone(z).toInstant().toEpochMilli()).single()
    check("just after midnight last night's dose is still open", late.days[0].text == "23:50 not marked yet" && late.notMarked == 2)
    check("sorted by name", of(needed, base).map { it.title } == listOf("Tab A", "Tab P"))
    println("DoseHistory: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
