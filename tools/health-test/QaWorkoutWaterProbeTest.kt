import com.familyhub.app.health.WaterSync
import com.familyhub.app.health.WorkoutRecords
import java.util.TimeZone

/**
 * QA probes for WorkoutRecords and WaterSync (synthetic data only). Each probe states a requirement; failures are
 * FINDINGS (printed), not crashes. QA_STRICT_WORKOUT=1 makes findings fail the run; default is report-only.
 */
private var findings = 0
private var checks = 0
private fun check(name: String, ok: Boolean, detail: String = "") {
    checks++
    if (ok) println("PASS $name") else { findings++; println("FINDING $name${if (detail.isNotEmpty()) " -> $detail" else ""}") }
}

private val IST = TimeZone.getTimeZone("Asia/Kolkata")
private fun w(id: String?, at: Long, upd: Long, sets: List<Triple<String, Double, Int>>, extra: Map<String, Any?> = emptyMap()): Map<String, Any?> =
    buildMap {
        put("type", "workout"); if (id != null) put("id", id); put("dateMillis", at); put("updatedAt", upd)
        put("gymSets", sets.map { mapOf("exercise" to it.first, "weight" to it.second, "reps" to it.third) }); putAll(extra)
    }

fun main() {
    val day = 86_400_000L; val t0 = 1_700_000_000_000L
    // WR-1 sanity: heaviest and 1RM
    val r1 = WorkoutRecords.compute(listOf(w("a", t0, t0, listOf(Triple("Bench", 60.0, 5), Triple("Bench", 80.0, 1)))), IST)
    check("WR-1 heaviest set is the 80 kg single; its one-rep max is 80", r1.exercises.single().heaviest.weight == 80.0 && r1.exercises.single().bestOneRepMax == 80.0.coerceAtLeast(60.0 * (1 + 5 / 30.0)))
    // WR-2 same exercise spelled with different case/inner spaces is one exercise
    val r2 = WorkoutRecords.compute(listOf(w("a", t0, t0, listOf(Triple("Bench Press", 60.0, 5), Triple("bench press", 70.0, 3), Triple("Bench  Press", 65.0, 4)))), IST)
    check("WR-2 'Bench Press', 'bench press' and 'Bench  Press' (two spaces) are one exercise", r2.exercises.size == 1, "exercises=${r2.exercises.map { it.name }}")
    // WR-3 two workouts without ids at the same instant are not one session
    val r3 = WorkoutRecords.compute(listOf(w(null, t0, 1, listOf(Triple("Squat", 100.0, 5))), w(null, t0, 2, listOf(Triple("Squat", 100.0, 5)))), IST)
    check("WR-3 two id-less workouts at the same millisecond keep separate session volumes (best session 500, not 1000)",
        r3.exercises.single().bestSessionVolume == 500.0, "bestSessionVolume=${r3.exercises.single().bestSessionVolume}")
    // WR-4 the newest copy decides who owns the workout: an older copy must not count for a person it was moved away from
    val older = w("x", t0, 1, listOf(Triple("Squat", 100.0, 5)), mapOf("memberName" to "Asha"))
    val newer = w("x", t0, 2, listOf(Triple("Squat", 100.0, 5)), mapOf("memberName" to "Ravi"))
    val r4 = WorkoutRecords.compute(listOf(older, newer), IST, include = { it["memberName"] == "Asha" })
    check("WR-4 a workout moved from Asha to Ravi (newest copy) does not appear in Asha's records", r4.exercises.isEmpty(), "Asha still sees ${r4.exercises.size} exercise(s)")
    // WR-5 deleted newest copy hides the workout even if an older live copy is passed
    val live = w("d", t0, 1, listOf(Triple("Row", 50.0, 8))); val gone = w("d", t0, 2, listOf(Triple("Row", 50.0, 8)), mapOf("isDeleted" to true))
    check("WR-5 deleted newest copy wins over an older live copy", WorkoutRecords.compute(listOf(live, gone), IST).exercises.isEmpty())
    // WR-6 dropped sets are counted
    val r6 = WorkoutRecords.compute(listOf(w("e", t0, t0, listOf(Triple("Row", -5.0, 8), Triple("Row", 40.0, 0), Triple("Row", 40.0, 8)))), IST)
    check("WR-6 two invalid sets counted as skipped, one kept", r6.skippedSets == 2 && r6.exercises.single().totalSets == 1)
    // WR-7 progression is one point per local day (IST 23:30 and next-day 00:30 are two days)
    val ist2330 = 1_700_000_000_000L - (1_700_000_000_000L % day) + 18L * 3_600_000      // 18:00 UTC = 23:30 IST
    val r7 = WorkoutRecords.compute(listOf(w("p", ist2330, 1, listOf(Triple("Dead", 100.0, 3))), w("q", ist2330 + 3_600_000, 2, listOf(Triple("Dead", 105.0, 3)))), IST)
    check("WR-7 23:30 and 00:30 IST are different days", r7.exercises.single().progression.size == 2)
    // WS-1 retried operation never adds twice
    val ch = WaterSync.Change("op-00000001", "u1", "20261218", 1, 10)
    val m1 = WaterSync.merge("u1", "20261218", 3, emptyMap(), listOf(ch))
    val m2 = WaterSync.merge("u1", "20261218", m1.water, m1.operations, listOf(ch))
    check("WS-1 a retried glass is added once", m1.water == 4 && m2.water == 4)
    // WS-2 another account's or another day's change is ignored
    val m3 = WaterSync.merge("u1", "20261218", 3, emptyMap(), listOf(ch.copy(uid = "u2", id = "op-00000002"), ch.copy(day = "20261217", id = "op-00000003")))
    check("WS-2 other-account and other-day changes are not applied", m3.water == 3)
    // WS-3 result does not depend on input order when two taps share a timestamp
    val a = WaterSync.Change("op-0000000a", "u1", "20261218", 30, 5); val b = WaterSync.Change("op-0000000b", "u1", "20261218", -5, 5)
    val ab = WaterSync.merge("u1", "20261218", 0, emptyMap(), listOf(a, b)).water
    val ba = WaterSync.merge("u1", "20261218", 0, emptyMap(), listOf(b, a)).water
    check("WS-3 same-millisecond taps (+30, -5) give the same count in either arrival order", ab == ba, "order a,b -> $ab; order b,a -> $ba")
    // WS-4 count stays within 0..30
    check("WS-4 water never leaves 0..30", WaterSync.merge("u1", "20261218", 99, emptyMap(), emptyList()).water == 30)
    println(if (findings == 0) "ALL PASSED ($checks checks)" else "FINDINGS: $findings of $checks")
    if (findings > 0 && System.getenv("QA_STRICT_WORKOUT") == "1") System.exit(1)
}
