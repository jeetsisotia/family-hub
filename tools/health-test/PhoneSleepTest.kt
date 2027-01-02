import com.familyhub.app.health.PhoneSleep
import com.familyhub.app.health.PhoneSleep.Event
import com.familyhub.app.health.PhoneSleep.Kind.*
import com.familyhub.app.health.PhoneSleep.Night
import com.familyhub.app.health.PhoneSleep.Window
import java.time.LocalDate
import java.time.ZoneId

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val zone = ZoneId.of("Asia/Kolkata"); val d = LocalDate.of(2027, 1, 2); val w = Window()
    // "-23:40" is the evening before.
    fun t(s: String, z: ZoneId = zone): Long { val (h, m) = s.removePrefix("-").split(":").map { it.toInt() }; return (if (s[0] == '-') d.minusDays(1) else d).atTime(h, m).atZone(z).toInstant().toEpochMilli() }
    fun use(vararg s: String, z: ZoneId = zone) = s.flatMap { val (a, b) = it.split(" "); listOf(Event(t(a, z), USE), Event(t(b, z), OFF)) }
    fun g(e: List<Event>, now: String = "12:00", win: Window = w, z: ZoneId = zone) = PhoneSleep.guess(e.sortedBy { it.at }, d, win, z, t(now, z))
    fun say(x: PhoneSleep.Guess?, z: ZoneId = zone) = x?.let { PhoneSleep.minuteOfDay(it.start, z).let { m -> "%d:%02d".format(m / 60, m % 60) } + "-" + PhoneSleep.minuteOfDay(it.end, z).let { m -> "%d:%02d".format(m / 60, m % 60) } + " " + it.minutes }

    val plain = use("-22:10 -23:40", "6:50 7:20")
    check("last use to first pickup", say(g(plain)) == "23:40-6:50 430" && g(plain)!!.let { it.away == 0L && !it.unsure && it.date == d })
    check("not asked while the night may go on", g(plain, "8:00") == null && g(plain, "8:20") != null)
    check("a short look at 3 is taken off, the night goes on", say(g(use("-22:10 -23:40", "3:00 3:05", "6:50 7:20"))) == "23:40-6:50 425")
    check("looks close together are one", say(g(use("-22:10 -23:40", "3:00 3:02", "3:10 3:12", "6:50 7:20"))) == "23:40-6:50 418")
    check("after the look at 3 nobody is asked before the real morning", g(use("-22:10 -23:40", "3:00 3:05"), "3:10") == null)
    check("an hour on the phone ends the night, the longer part stays", say(g(use("-22:10 -23:00", "3:30 4:45", "7:00 7:20"))) == "23:00-3:30 270")
    check("the evening walk is not sleep", say(g(use("-20:10 -21:00", "-23:10 -23:12", "6:50 7:20"))) == "23:12-6:50 458")
    check("nor is the morning without the phone", say(g(use("-22:10 -23:40", "6:50 7:00", "9:30 9:40"))) == "23:40-6:50 430")
    check("three parts", say(g(use("-22:10 -23:00", "1:00 1:05", "3:00 3:05", "5:30 6:00"))) == "23:00-5:30 380")
    check("phone put down before the window: no guess", g(use("-18:00 -19:30", "6:50 7:20")) == null)
    check("first pickup after the window: no guess", g(use("-22:10 -23:40", "11:30 11:40"), "14:00") == null)
    check("a nap is no night", g(use("-20:30 -23:50", "1:00 1:50", "4:00 9:00")) == null)
    check("nothing known", g(emptyList()) == null && g(use("-22:10 -23:40")) == null && g(listOf(Event(t("6:50"), USE))) == null)
    check("the screen lit by a message is no use", say(g(plain + Event(t("2:00"), OFF) + Event(t("4:00"), OFF))) == "23:40-6:50 430")
    check("an interruption in the night is named", g(plain + Event(t("4:00"), START))!!.unsure && !g(plain + Event(t("7:10"), START) + Event(t("7:11"), USE))!!.unsure)
    check("stopped while in use: when it was put down is not known", g(listOf(Event(t("-23:00"), USE), Event(t("6:00"), START), Event(t("6:50"), USE), Event(t("7:20"), OFF))) == null)
    check("only this morning's night", g(use("-22:10 -23:40", "6:50 7:20").map { it.copy(at = it.at - 86_400_000) }) == null)
    val day = Window(9 * 60, 18 * 60)
    check("a night shift", day.problem == null && say(g(use("7:00 9:30", "16:45 17:30"), "19:00", day)) == "9:30-16:45 435")
    check("a window too short", Window(60, 300).problem != null && Window(60, 60).problem != null && g(plain, win = Window(60, 300)) == null && Window(60, 360).problem == null)
    val ny = ZoneId.of("America/New_York"); val dd = LocalDate.of(2027, 3, 14)
    fun z(date: LocalDate, h: Int, m: Int) = date.atTime(h, m).atZone(ny).toInstant().toEpochMilli()
    check("the night the clock goes forward is an hour shorter", PhoneSleep.guess(listOf(Event(z(dd.minusDays(1), 22, 0), USE), Event(z(dd.minusDays(1), 23, 0), OFF), Event(z(dd, 7, 0), USE), Event(z(dd, 7, 5), OFF)), dd, w, ny, z(dd, 12, 0))!!.minutes == 420)

    check("kept and read again", PhoneSleep.decode(PhoneSleep.encode(plain)) == plain && PhoneSleep.decode(null).isEmpty() && PhoneSleep.decode("x;5;6,q;7,u") == listOf(Event(7, USE)))
    val old = listOf(Event(0, USE), Event(10, OFF)); val later = PhoneSleep.KEEP_MS + 5
    check("old ones are forgotten", PhoneSleep.add(old, Event(later, USE)) == listOf(Event(10, OFF), Event(later, USE)))
    check("so are ones from the future", PhoneSleep.add(listOf(Event(1000, USE)), Event(500, OFF)) == listOf(Event(500, OFF)))
    check("the same twice is one, an OFF never is dropped", PhoneSleep.add(listOf(Event(1000, USE)), Event(2000, USE)).size == 1 && PhoneSleep.add(listOf(Event(1000, OFF)), Event(2000, OFF)).size == 2)

    val c = PhoneSleep.fromClock(d, 23 * 60 + 30, 6 * 60 + 30, zone)
    check("corrected across midnight", c == Night(t("-23:30"), t("6:30"), 0) && c.minutes == 420 && PhoneSleep.problem(c, t("7:00")) == null)
    check("corrected after midnight", PhoneSleep.fromClock(d, 15, 6 * 60, zone) == Night(t("0:15"), t("6:00"), 0))
    check("impossible corrections", PhoneSleep.problem(c, t("6:00")) != null && PhoneSleep.problem(PhoneSleep.fromClock(d, 360, 360, zone), t("12:00")) != null && PhoneSleep.problem(PhoneSleep.fromClock(d, 360, 380, zone), t("12:00")) != null)
    println("PhoneSleep: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
