import com.familyhub.app.health.HealthPhrases
import com.familyhub.app.health.SaidDose
import com.familyhub.app.health.SaidTime
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/** "took my Vitamin D yesterday at 8 am": the one dose it can be, or a question. */
fun main() {
    var n = 0; var fails = 0
    fun check(name: String, ok: Boolean, seen: Any? = "") { n++; if (!ok) { fails++; println("FAIL $name -> $seen") } }
    val zone = ZoneId.of("Asia/Kolkata")
    fun ms(t: LocalDateTime) = t.atZone(zone).toInstant().toEpochMilli()
    val day = LocalDate.of(2026, 12, 31)                                   // a Thursday
    val evening = day.atTime(21, 5)
    fun med(times: String, vararg more: Pair<String, Any?>) = mapOf<String, Any?>("title" to "Vitamin D", "type" to "medicine", "times" to times, "stock" to 10) + more
    fun ask(doc: Map<String, Any?>, text: String, at: LocalDateTime): SaidDose.Answer? {
        val f = HealthPhrases.parse(text, listOf("Vitamin D"), false, ms(at), zone).found.singleOrNull { it.kind == "medicine_taken" } ?: return null
        return SaidDose.find(doc, f.said!!, ms(at), zone)
    }
    fun gives(doc: Map<String, Any?>, text: String, slot: String, at: LocalDateTime = evening) = ask(doc, text, at).let { check("$text at $at", (it as? SaidDose.Answer.Dose)?.slot == slot, it) }
    fun asks(doc: Map<String, Any?>, text: String, part: String, at: LocalDateTime = evening) = ask(doc, text, at).let {
        check("$text at $at", it is SaidDose.Answer.Ask && part in it.text && "Nothing was added" in it.text, it)
    }
    check("a strength is still a strength", HealthPhrases.parse("took Dolo 500 at 8 am", listOf("Dolo 650"), false, ms(evening), zone).found.isEmpty())
    val once = med("08:00"); val twice = med("08:00, 21:00")

    // the fault: another day was saved as today
    gives(once, "took my Vitamin D yesterday", "20261230_0800")
    gives(once, "took Vitamin D on 29 December", "20261229_0800")
    gives(once, "took Vitamin D 2 days ago", "20261229_0800")
    gives(once, "took my Vitamin D", "20261231_0800"); gives(once, "took my Vitamin D today", "20261231_0800")
    gives(twice, "took Vitamin D yesterday at 8 am", "20261230_0800"); gives(twice, "took Vitamin D yesterday at 9 pm", "20261230_2100")
    asks(twice, "took Vitamin D yesterday", "08:00 and 21:00")

    // times as people write them
    for (t in listOf("at 8 am", "at 8am", "at 8:00 am", "at 8.30 am", "at 08:00", "at 7:15 a.m.", "at 8 this morning", "this morning", "in the morning")) gives(twice, "took Vitamin D $t", "20261231_0800")
    for (t in listOf("at 9 pm", "at 21:00", "at 9 tonight".replace("tonight", "at night"), "in the evening at 8.30", "at 8:45 pm")) gives(twice, "took Vitamin D $t", "20261231_2100")
    gives(twice, "took Vitamin D an hour ago", "20261231_2100"); gives(twice, "took Vitamin D 20 minutes ago", "20261231_2100"); gives(twice, "took Vitamin D 12 hours ago", "20261231_0800")
    gives(med("12:00"), "took Vitamin D at noon", "20261231_1200"); gives(med("14:00"), "took Vitamin D this afternoon", "20261231_1400")
    asks(med("08:00, 20:00"), "took Vitamin D at 8", "08:00 and 20:00"); gives(med("08:00, 20:00"), "took Vitamin D at 8 in the evening", "20261231_2000")
    gives(once, "took Vitamin D at 8", "20261231_0800")
    for (t in listOf("at 8 am and 9 pm", "at 25:00", "at 13 pm", "at 8:75", "twice today", "since monday", "8 pm this morning", "both doses", "last night yesterday", "a while ago", "for 3 days", "at 2 at night", "yesterday an hour ago", "in the morning and at night"))
        asks(twice, "took Vitamin D $t", "could not tell")
    asks(once, "took Vitamin D at 3 pm", "no dose near that time")
    asks(twice, "took Vitamin D at 11 pm", "not come yet"); asks(med("09:00, 11:00"), "took Vitamin D at 10 am", "more than one dose")

    // around midnight, today's coming dose must stay open
    val night = day.atTime(0, 30)
    asks(med("08:00"), "took my Vitamin D", "next dose", night); asks(med("21:00"), "took my Vitamin D", "next dose", night)
    gives(med("21:00"), "took my Vitamin D last night", "20261230_2100", night); gives(med("21:00"), "took my Vitamin D yesterday", "20261230_2100", night)
    gives(med("23:45"), "took my Vitamin D an hour ago", "20261230_2345", night); gives(med("21:00"), "took Vitamin D last night", "20261230_2100")
    asks(med("08:00"), "took my Vitamin D this morning", "no dose near", night)
    gives(med("08:00"), "took my Vitamin D", "20261231_0800", day.atTime(6, 0)); asks(med("08:00"), "took my Vitamin D", "next dose", day.atTime(5, 59))

    // marks that are there already
    val morning = "taken" to mapOf("20261231_0800" to true)
    gives(med("08:00, 21:00", morning), "took my Vitamin D", "20261231_2100"); asks(med("08:00", morning), "took my Vitamin D", "already marked taken")
    asks(med("08:00, 21:00", morning), "took my Vitamin D at 8 am", "already marked taken"); asks(med("08:00, 21:00", morning), "took my Vitamin D", "already marked taken", day.atTime(12, 0))
    asks(twice, "took my Vitamin D", "more than one dose"); gives(twice, "took my Vitamin D", "20261231_0800", day.atTime(12, 0))
    val skipped = med("08:00", "skipped" to mapOf("20261231_0800" to true))
    asks(skipped, "took my Vitamin D", "marked skipped"); gives(skipped, "took my Vitamin D at 8 am", "20261231_0800")

    // only a dose that was due
    asks(med("08:00", "status" to "Paused"), "took my Vitamin D", "paused"); asks(med("08:00", "status" to "Discontinued"), "took my Vitamin D yesterday", "discontinued")
    val monday = LocalDate.of(2026, 12, 28).atTime(12, 0)
    val weekly = med("08:00", "frequency" to "Once a week", "startMillis" to ms(monday))
    asks(weekly, "took my Vitamin D", "No dose of Vitamin D was due"); gives(weekly, "took my Vitamin D on monday", "20261228_0800")
    asks(med("08:00", "startMillis" to ms(day.atTime(12, 0))), "took my Vitamin D yesterday", "was due yesterday")
    asks(med("08:00", "endMillis" to ms(day.minusDays(1).atTime(12, 0))), "took my Vitamin D", "was due today")
    val moved = med("10:00", "scheduleHistory" to mapOf("0000-00-00" to mapOf("times" to "07:00"), "2026-12-31" to mapOf("times" to "10:00")))
    asks(moved, "took my Vitamin D yesterday", "was due yesterday"); gives(moved, "took my Vitamin D", "20261231_1000")

    // without fixed times: now, or in Health
    val needed = med("", "frequency" to "As needed")
    check("as needed, now", ask(needed, "took my Vitamin D", evening) == SaidDose.Answer.Now); check("no times, now", ask(med(""), "took my Vitamin D", evening) == SaidDose.Answer.Now)
    asks(needed, "took my Vitamin D yesterday", "choose its time"); asks(needed, "took my Vitamin D at 8 am", "choose its time"); asks(med(""), "took my Vitamin D yesterday", "Add its times")

    // what SARAH tells a person to say must work
    for ((doc, text) in listOf(twice to "took Vitamin D yesterday", twice to "took Vitamin D on 29 December", skipped to "took my Vitamin D", once to "took Vitamin D at 3 pm", med("08:00, 20:00") to "took Vitamin D at 8")) {
        val said = Regex("\"(took [^\"]*)\"").find((ask(doc, text, evening) as SaidDose.Answer.Ask).text)!!.groupValues[1]
        check("the example works: $said", ask(doc, said, evening) is SaidDose.Answer.Dose, ask(doc, said, evening))
    }

    // the card's own time, checked once more when Add is tapped
    fun card(doc: Map<String, Any?>, d: LocalDate, t: String, at: LocalDateTime) = SaidDose.find(doc, SaidTime.Said(d, listOf(LocalTime.parse(t))), ms(at), zone, planned = true)
    check("an early dose from the card", card(twice, day, "21:00", day.atTime(19, 30)) == SaidDose.Answer.Dose(day, LocalTime.of(21, 0)))
    check("marked in between", (card(med("08:00", morning), day, "08:00", evening) as? SaidDose.Answer.Ask)?.text?.contains("already marked") == true)
    check("times changed in between", card(med("10:00"), day, "08:00", evening) != SaidDose.Answer.Dose(day, LocalTime.of(8, 0)))
    val app = File(System.getenv("A") ?: "app/src/main/java/com/familyhub/app", "ui/ai/AiActions.kt").readText().substringAfter("\"medicine_taken\" -> {\n            val meds").substringBefore("\"delete_dups\" ->")
    check("the save uses the dose found, never the nearest time of today", "SaidDose.find(" in app && "dayKey(now) + \"_\"" !in app && "Outcome.ALREADY)" in app.substringAfter("SaidDose.find("))
    val card = File(System.getenv("A") ?: "app/src/main/java/com/familyhub/app", "ui/ai/HealthCommands.kt").readText()
    check("a family medicine is not called Only me", "private = onlyMe" in card && "med[com.familyhub.app.data.remote.PRIVATE_FLAG] == true" in card && "member = whose" in card)
    println("SaidDose: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
