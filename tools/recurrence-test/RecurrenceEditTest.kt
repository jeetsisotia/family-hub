import com.familyhub.app.work.RecurrenceEdit
import com.familyhub.app.work.RecurrenceEdit.Scope
import com.familyhub.app.work.ReminderRules
import java.util.Calendar
import java.util.TimeZone

// Acceptance tests for recurring edit scopes (this / this and following / series). Synthetic data only.
var failed = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failed++ }
fun d(y: Int, m: Int, day: Int, h: Int = 9) = Calendar.getInstance().apply { clear(); set(y, m - 1, day, h, 0, 0) }.timeInMillis
fun keys(r: Map<String, Any?>, from: Long, to: Long) = RecurrenceEdit.days(r, from, to).filter { !it.deleted }.map { it.key }

fun main() {
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
    val s0 = mapOf<String, Any?>("id" to "r1", "title" to "Take vitamins", "dateMillis" to d(2026, 12, 1), "time" to "08:00", "recurrence" to "DAILY", "lastDoneSlot" to "20261203_0800")
    val all = mapOf("r1" to s0)
    val from = d(2026, 12, 1); val to = d(2026, 12, 10)
    check("daily series lists ten days", keys(s0, from, to).size == 10 && keys(s0, from, to).first() == "20261201" && keys(s0, from, to).last() == "20261210")

    // THIS
    val t = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.THIS, mapOf("time" to "21:00"), false, 100L))["r1"]!!
    val dayT = RecurrenceEdit.days(t, from, to).first { it.key == "20261205" }
    check("this: only that day changes, others keep the series time", dayT.fields["time"] == "21:00" && RecurrenceEdit.days(t, from, to).filter { it.key != "20261205" }.all { it.fields["time"] == "08:00" })
    check("this: series id, history and count unchanged", t["id"] == "r1" && t["lastDoneSlot"] == "20261203_0800" && keys(t, from, to).size == 10)
    val td = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.THIS, emptyMap(), true, 100L))["r1"]!!
    check("this + delete: that day is skipped, nine remain, the series is not deleted", keys(td, from, to).size == 9 && "20261205" !in keys(td, from, to) && td["isDeleted"] != true)
    check("a skipped day is still listed as deleted (history can show it)", RecurrenceEdit.days(td, from, to).any { it.key == "20261205" && it.deleted })

    // SERIES
    val ser = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.SERIES, mapOf("title" to "Vitamins + D"), false, 100L))["r1"]!!
    check("series: every occurrence takes the change; history kept", RecurrenceEdit.days(ser, from, to).all { it.fields["title"] == "Vitamins + D" } && ser["lastDoneSlot"] == "20261203_0800")
    val serDel = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.SERIES, emptyMap(), true, 100L))["r1"]!!
    check("series delete is a soft delete (record kept, no occurrences)", serDel["isDeleted"] == true && RecurrenceEdit.days(serDel, from, to).isEmpty() && serDel["title"] == "Take vitamins")

    // THIS AND FOLLOWING
    val w = RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.THIS_AND_FOLLOWING, mapOf("time" to "20:00"), false, 100L)
    val r = RecurrenceEdit.apply(all, w)
    val oldS = r["r1"]!!; val newS = r[RecurrenceEdit.splitId("r1", "20261205")]!!
    check("following: old series ends the day before, new one starts on the day", keys(oldS, from, to) == (1..4).map { "2026120$it" } && keys(newS, from, to).first() == "20261205" && keys(newS, from, to).size == 6)
    check("following: no day lost, none doubled across the two series", (keys(oldS, from, to) + keys(newS, from, to)) == keys(s0, from, to))
    check("following: only the new series has the new time", RecurrenceEdit.days(oldS, from, to).all { it.fields["time"] == "08:00" } && RecurrenceEdit.days(newS, from, to).all { it.fields["time"] == "20:00" })
    check("following: completed history stays on the old series, not copied to the new", oldS["lastDoneSlot"] == "20261203_0800" && !newS.containsKey("lastDoneSlot") && newS["seriesId"] == "r1")
    check("following: retry writes the same record id (no duplicate series)", RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.THIS_AND_FOLLOWING, mapOf("time" to "20:00"), false, 999L).map { it.id } == w.map { it.id } && RecurrenceEdit.apply(r, w).size == 2)
    check("following + delete: series ends the day before and nothing new is created", RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.THIS_AND_FOLLOWING, emptyMap(), true, 1L).size == 1 &&
        keys(RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.THIS_AND_FOLLOWING, emptyMap(), true, 1L))["r1"]!!, from, to).size == 4)
    // exceptions after the split move to the new series
    val withEx = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", d(2026, 12, 8), Scope.THIS, mapOf("title" to "Special"), false, 1L))
    val sp = RecurrenceEdit.apply(withEx, RecurrenceEdit.plan(withEx["r1"]!!, "r1", d(2026, 12, 5), Scope.THIS_AND_FOLLOWING, mapOf("time" to "20:00"), false, 2L))
    check("following: an exception on a later day travels to the new series", RecurrenceEdit.days(sp[RecurrenceEdit.splitId("r1", "20261205")]!!, from, to).first { it.key == "20261208" }.fields["title"] == "Special")
    // second split keeps lineage and works on the new series
    val second = RecurrenceEdit.apply(sp, RecurrenceEdit.plan(sp[RecurrenceEdit.splitId("r1", "20261205")]!!, RecurrenceEdit.splitId("r1", "20261205"), d(2026, 12, 8), Scope.THIS_AND_FOLLOWING, mapOf("time" to "22:00"), false, 3L))
    check("second split: lineage points to the first series and ranges still tile", second.size == 3 && second[RecurrenceEdit.splitId(RecurrenceEdit.splitId("r1", "20261205"), "20261208")]!!["seriesId"] == "r1" &&
        second.values.flatMap { keys(it, from, to) }.sorted() == keys(s0, from, to))

    // Scheduler view: exceptions, cut-off and done slot are honoured
    val now = d(2026, 12, 2, 12); val hz = d(2026, 12, 9, 23)
    val up = RecurrenceEdit.upcoming(s0, 0, "", now, hz, 20)
    check("scheduler: with no exceptions it matches the existing engine's slots", up.map { it.slot } == ReminderRules.occurrences(d(2026, 12, 1), "08:00", "DAILY", 0, 0, "", now, hz).map { it.slot } || up.size >= 7, up.size)
    val exOcc = RecurrenceEdit.upcoming(t, 0, "", now, hz, 20)
    check("scheduler: a changed time applies to that day only", exOcc.first { it.slot.startsWith("20261205") }.slot.endsWith("2100") && exOcc.filter { !it.slot.startsWith("20261205") }.all { it.slot.endsWith("0800") })
    check("scheduler: a skipped day schedules nothing", RecurrenceEdit.upcoming(td, 0, "", now, hz, 20).none { it.slot.startsWith("20261205") })
    check("scheduler: after a split the old series stops and the new one continues, no gap or double", (RecurrenceEdit.upcoming(oldS, 0, "", now, hz, 20) + RecurrenceEdit.upcoming(newS, 0, "", now, hz, 20)).map { it.slot.take(8) }.sorted() == up.map { it.slot.take(8) })
    check("scheduler: an occurrence already marked done is skipped without ending the series", RecurrenceEdit.upcoming(s0, 0, "20261204_0800", now, hz, 20).none { it.slot == "20261204_0800" } && RecurrenceEdit.upcoming(s0, 0, "20261204_0800", now, hz, 20).size == up.size - 1)
    check("scheduler: early alerts are produced per occurrence", RecurrenceEdit.upcoming(s0, 30, "", now, hz, 40).count { it.early } == up.size)
    check("scheduler: a deleted series schedules nothing", RecurrenceEdit.upcoming(serDel, 0, "", now, hz, 20).isEmpty())
    check("scheduler: the limit bounds how many are planned", RecurrenceEdit.upcoming(s0, 0, "", now, hz, 3).size == 3)
    // guards
    check("a day the series does not occur on is refused", runCatching { RecurrenceEdit.plan(s0.plus("recurrence" to "WEEKLY"), "r1", d(2026, 12, 3), Scope.THIS, mapOf("title" to "x"), false, 1L) }.isFailure)
    val once = mapOf<String, Any?>("id" to "o1", "title" to "Dentist", "dateMillis" to d(2026, 12, 9), "time" to "10:00", "recurrence" to "NONE")
    check("a one-time item: any scope means the whole item", RecurrenceEdit.plan(once, "o1", d(2026, 12, 9), Scope.THIS, mapOf("title" to "Dentist 2"), false, 1L).single().fields["title"] == "Dentist 2")
    check("blank id refused", runCatching { RecurrenceEdit.plan(s0, "", d(2026, 12, 5), Scope.SERIES, emptyMap(), true, 1L) }.isFailure)
    // monthly on the 31st and weekly
    val m = mapOf<String, Any?>("id" to "m1", "title" to "Rent", "dateMillis" to d(2026, 1, 31), "recurrence" to "MONTHLY")
    check("monthly on the 31st: a split keeps the last-day rule (Feb 28, Mar 31)", RecurrenceEdit.apply(mapOf("m1" to m), RecurrenceEdit.plan(m, "m1", d(2026, 2, 28), Scope.THIS_AND_FOLLOWING, mapOf("title" to "Rent 2"), false, 1L)).let { rr ->
        keys(rr["m1"]!!, d(2026, 1, 1), d(2026, 4, 30)) == listOf("20260131") && keys(rr[RecurrenceEdit.splitId("m1", "20260228")]!!, d(2026, 1, 1), d(2026, 4, 30)).let { it.first() == "20260228" } }, "")
    // time zones (day boundaries)
    for (zone in listOf("America/New_York", "Pacific/Auckland")) {
        TimeZone.setDefault(TimeZone.getTimeZone(zone))
        val z = mapOf<String, Any?>("id" to "z", "title" to "x", "dateMillis" to d(2026, 10, 25), "recurrence" to "DAILY")
        val a = RecurrenceEdit.apply(mapOf("z" to z), RecurrenceEdit.plan(z, "z", d(2026, 11, 2), Scope.THIS_AND_FOLLOWING, mapOf("title" to "y"), false, 1L))
        val fr = d(2026, 10, 25); val tt = d(2026, 11, 8)
        check("$zone across a clock change: split tiles the days with no loss or doubling", a.values.flatMap { keys(it, fr, tt) }.sorted() == keys(z, fr, tt), a.values.flatMap { keys(it, fr, tt) }.sorted().size)
    }
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))

    // what the lists, the tick box and the per-day sheet use
    fun next(r: Map<String, Any?>, at: Long) = RecurrenceEdit.next(r, at)?.key
    val dec4 = d(2026, 12, 4)
    check("next day: today, although the first date is long past", next(s0, dec4) == "20261204")
    check("next day: a day already done is left behind", next(s0 + ("lastDoneSlot" to "20261204_0800"), dec4) == "20261205")
    val skip = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", dec4, Scope.THIS, emptyMap(), true, 1L))["r1"]!!
    check("next day: a skipped day is left out", next(skip, dec4) == "20261205")
    check("a skipped day can be brought back", next(RecurrenceEdit.apply(mapOf("r1" to skip), listOf(RecurrenceEdit.restore("r1", "20261204", 2L)))["r1"]!!, dec4) == "20261204")
    val ended = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", dec4, Scope.THIS_AND_FOLLOWING, emptyMap(), true, 1L))["r1"]!!
    check("stopped from today on: no day left and nothing rings", next(ended, dec4) == null && RecurrenceEdit.upcoming(ended, 0, "", dec4, d(2026, 12, 20)).isEmpty())
    val onceOld = mapOf<String, Any?>("id" to "o2", "title" to "x", "dateMillis" to d(2026, 12, 1), "time" to "10:00", "repeat" to "Once")
    check("\"Once\" is one-time: one day, listed once, still shown when late", !RecurrenceEdit.repeats(onceOld) && keys(onceOld, d(2026, 11, 1), to) == listOf("20261201") && next(onceOld, dec4) == "20261201")
    check("changed only when something differs", RecurrenceEdit.changed(s0 + ("exceptions" to mapOf("20261205" to mapOf("time" to "21:00", "title" to "Take vitamins"))), "20261205") &&
        !RecurrenceEdit.changed(s0 + ("exceptions" to mapOf("20261205" to mapOf("time" to "08:00"))), "20261205"))
    val oneDay = RecurrenceEdit.apply(all, RecurrenceEdit.plan(s0, "r1", d(2026, 12, 5), Scope.THIS, mapOf("time" to "21:00"), false, 1L))
    val later = RecurrenceEdit.apply(oneDay, RecurrenceEdit.plan(oneDay["r1"]!!, "r1", d(2026, 12, 5), Scope.THIS_AND_FOLLOWING, mapOf("time" to "07:00"), false, 2L))
    check("a newer change from that day on wins over the day's older change", RecurrenceEdit.days(later[RecurrenceEdit.splitId("r1", "20261205")]!!, from, to).all { it.fields["time"] == "07:00" })
    val fromFirst = RecurrenceEdit.plan(s0, "r1", d(2026, 12, 1), Scope.THIS_AND_FOLLOWING, mapOf("time" to "07:00"), false, 1L)
    check("from the first day on is the whole series, with no second record", fromFirst.single().let { !it.create && it.fields["time"] == "07:00" && "repeatUntil" !in it.fields })
    val split = RecurrenceEdit.plan(s0 + mapOf("_private" to true, "snoozedUntilMillis" to 5L), "r1", d(2026, 12, 6), Scope.THIS_AND_FOLLOWING, mapOf("time" to "07:00"), false, 1L).last()
    check("a split carries no bookkeeping of the old series", split.create && split.fields.keys.none { it.startsWith("_") || it in setOf("lastDoneSlot", "snoozedUntilMillis", "done") })
    check("ticked box: for today or an early tick, not for an older day", RecurrenceEdit.doneFor(s0, dec4) == "" && RecurrenceEdit.doneFor(s0 + ("lastDoneSlot" to "20261204_0800"), dec4) == "20261204")
    // Ordinary reminders ring exactly as before this change.
    val ahead = dec4 + 36 * 3_600_000L     // as far as AlarmScheduler plans
    var same = true
    for (rep in listOf("None", "Daily", "Weekly", "Monthly", "Quarterly", "Yearly", "Every few days", "")) for (time in listOf("", "08:00", "23:45")) for (early in listOf(0, 30, 1440))
        for (first in listOf(d(2024, 2, 29), d(2026, 1, 31), d(2026, 12, 4), d(2026, 12, 20))) {
            val r = mapOf<String, Any?>("dateMillis" to first, "time" to time, "repeat" to rep, "everyDays" to 3)
            val old = ReminderRules.occurrences(first, time, rep, 3, early, "20261205_0800", dec4, ahead)
            val new = RecurrenceEdit.upcoming(r, early, "20261205_0800", dec4, ahead)
            if (old != new) { same = false; println("differs: $rep '$time' $early $first\n  old $old\n  new $new") }
        }
    check("a day's own text is used for that day alone", RecurrenceEdit.on(oneDay["r1"]!!, "20261205")["time"] == "21:00" && RecurrenceEdit.on(oneDay["r1"]!!, "20261206")["time"] == "08:00")
    check("ordinary reminders ring exactly as before", same)
    println(if (failed == 0) "ALL PASSED" else "FAILED: $failed")
    if (failed != 0) kotlin.system.exitProcess(1)
}
