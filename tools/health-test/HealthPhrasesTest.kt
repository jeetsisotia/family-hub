import com.familyhub.app.health.HealthPhrases
import java.io.File
import java.time.LocalDate
import java.time.ZoneId

fun main() {
    var n = 0; var fails = 0
    fun check(name: String, ok: Boolean, seen: Any? = "") { n++; if (!ok) { fails++; println("FAIL $name $seen") } }
    val zone = ZoneId.of("Asia/Kolkata"); val today = LocalDate.of(2026, 12, 31)   // a Thursday
    val now = today.atTime(21, 0).atZone(zone).toInstant().toEpochMilli()
    val meds = listOf("Vitamin D", "Dolo 650", "Thyroxine 50 mcg")
    fun p(s: String, ongoing: Boolean = false) = HealthPhrases.parse(s, meds, ongoing, now, zone)
    fun short(s: String, ongoing: Boolean = false) = p(s, ongoing).found.map { f -> listOf(f.kind, f.title, f.value, f.minutes ?: f.count ?: "").joinToString("|").trimEnd('|') + if (f.day == today) "" else "@" + f.day }
    fun gives(s: String, vararg want: String) = check(s, short(s) == want.toList(), short(s))
    /** Offered nothing, told to the person, and not sent to the AI. */
    fun stays(s: String, ongoing: Boolean = false) = p(s, ongoing).let { check(s, it.found.isEmpty() && it.unclear.isNotEmpty() && it.rest.isEmpty(), it) }
    fun goesOn(s: String) = p(s).let { check(s, it.found.isEmpty() && it.unclear.isEmpty() && it.rest.isNotEmpty(), it) }

    // what the app itself suggests must keep working
    gives("weight 63.5 kg", "vital|Weight (kg)|63.5"); gives("BP 120/80", "vital|Blood pressure|120/80"); gives("sugar fasting 98", "vital|Sugar fasting|98")
    gives("slept 7 hours", "vital|Sleep (hours)|7"); gives("walked 30 minutes", "workout|Walk||30"); gives("2 glasses of water", "water|Water||2"); gives("took my Vitamin D", "medicine_taken|Vitamin D")
    gives("Weight 63.5 kg and BP 118/76", "vital|Blood pressure|118/76", "vital|Weight (kg)|63.5"); gives("Walked 30 minutes today", "workout|Walk||30"); gives("Weight 70 kg today", "vital|Weight (kg)|70")
    gives("Start my periods from today with heavy flow", "period|Period started"); gives("period started today, heavy flow", "period|Period started"); gives("period ended yesterday", "period_end|Period ended@2026-12-30")
    check("symptoms while it is on", short("cramps and headache today", true) == listOf("period_log|Period symptoms") && p("cramps and headache today", true).found[0].symptoms == listOf("Cramps", "Headache"))
    check("period cramps while it is on is no new start", short("period cramps today", true) == listOf("period_log|Period symptoms"))

    // units and numbers as said
    gives("weight 154 lb", "vital|Weight (kg)|154 lb"); gives("I weigh 154 pounds", "vital|Weight (kg)|154 lb"); gives("my weight is 72,5", "vital|Weight (kg)|72.5"); gives("63.5 kg today", "vital|Weight (kg)|63.5"); gives("वजन weight ७२ kg", "vital|Weight (kg)|72")
    gives("fever 101.2 F", "vital|Temperature|101.2 F"); gives("temperature 37.5 c", "vital|Temperature|37.5 C"); gives("oxygen 98%", "vital|SpO2 (%)|98"); gives("pulse 72", "vital|Heart rate|72")
    gives("sugar after lunch 140", "vital|Sugar after food|140"); gives("sugar level fasting is 5.6 mmol", "vital|Sugar fasting|5.6 mmol/L")
    gives("slept 7 hours 30 minutes", "vital|Sleep (hours)|7.5"); gives("slept 7h 15m", "vital|Sleep (hours)|7.25"); gives("slept 7:30 hours", "vital|Sleep (hours)|7.5"); gives("slept for 6 and a half hours", "vital|Sleep (hours)|6.5"); gives("8 hours of sleep", "vital|Sleep (hours)|8")
    gives("walked 1 hour 30 minutes", "workout|Walk||90"); gives("1.5 hours yoga", "workout|Yoga||90"); gives("lifted weights 45 minutes", "workout|Gym||45"); gives("weight lifting 30 minutes", "workout|Gym||30")

    // no reading in it, or not a clear one
    listOf("what was my weight 10 days ago", "weight goal 60 kg", "fever for 10 days", "sugar 140", "sugar 12.5", "sugar tablet 500 mg", "weight 1054", "bp 80/120", "weight 11 stone", "slept 2 hours ago", "pulse oximeter 98", "BP tablet 40 mg", "sugar fasting 98 last week", "weight 70 last month",
        "is my BP 150/90 normal?", "weight loss 10 kg").forEach { stays(it) }
    listOf("lifted 60 kg", "carried 20 kg rice", "running late by 10 minutes", "plan a 30 minute yoga session", "walk 30 minutes tomorrow", "how long to walk 5 km").forEach { goesOn(it) }

    // periods
    listOf("when will my period start", "what is my next period?", "my period is late by 3 days", "no period yet", "my period has not started", "period not over yet", "period will start tomorrow", "period").forEach { stays(it) }
    listOf("notice period is 60 days", "grace period ended yesterday", "free look period started", "trial period of 30 days").forEach { goesOn(it) }

    // medicines: only when taken, and only the one named
    listOf("I have not taken my Vitamin D", "forgot to take Thyroxine", "should I take Dolo", "missed my vitamin d", "didn't take thyroxine today", "need to take Dolo", "Thyroxine finished").forEach { stays(it) }
    goesOn("took vitamin c"); stays("took Dolo 500"); gives("took dolo", "medicine_taken|Dolo 650"); gives("took Dolo 650 and thyroxine", "medicine_taken|Dolo 650", "medicine_taken|Thyroxine 50 mcg"); gives("took thyroxine at 9", "medicine_taken|Thyroxine 50 mcg")

    // the day
    gives("weight 70 on 5 dec", "vital|Weight (kg)|70@2026-12-05"); gives("weight 70 on 3 jan", "vital|Weight (kg)|70@2026-01-03"); gives("walked 20 minutes on monday", "workout|Walk||20@2026-12-28"); gives("weight 70 kg 10 days ago", "vital|Weight (kg)|70@2026-12-21"); gives("bp 120/80 day before yesterday", "vital|Blood pressure|120/80@2026-12-29")

    val mixed = p("weight 63.5 kg. add 200 rs tea. Remind me to buy sugar")
    check("a mixed message is split", mixed.found.size == 1 && mixed.unclear.isEmpty() && "tea" in mixed.rest && "sugar" in mixed.rest, mixed)
    val ui = File("app/src/main/java/com/familyhub/app/ui/ai/AssistantScreen.kt").readText()
    check("nothing is called saved before Add is tapped", "Saved on your phone only" !in ui)
    println("HealthPhrases: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
