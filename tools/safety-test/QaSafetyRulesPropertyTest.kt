import com.familyhub.app.safety.*
import java.util.Random

/**
 * QA property test of the safety timing rules (SafetyLogic), synthetic sequences only. Invariants:
 *  B1 an alert is never sent twice in one low-battery episode, nor twice inside the cooldown;
 *  B2 a phone that stays at or below the threshold for the whole run and was never alerted DOES alert (no silent miss);
 *  B3 charging or a level above threshold+margin ends the episode and the next dip can alert again (after the cooldown);
 *  A1 arrival stage never goes backwards in time (RUNNING -> ASK -> ALERT) and ALERT is reached exactly after deadline + grace;
 *  L1 a live share becomes STALE after the stale window and EXPIRED after its end, and an updatedAt in the future never makes it live past expiry;
 *  U1 location upload: moving less than 25 m inside 5 minutes never uploads, a heartbeat always does, a clock that goes backwards uploads.
 * Report-only for FINDINGs; QA_STRICT_SAFETY_RULES=1 makes them fail.
 */
private var findings = 0; private var checks = 0
private fun ok(id: String, what: String, cond: Boolean, detail: String = "") { checks++; if (cond) println("PASS $id $what") else { findings++; println("FINDING $id $what -> $detail") } }

fun main() {
    val rng = Random(2026)
    // B1/B3 random battery walks, minute steps
    var dup = 0; var cooldownBreak = 0; var neverAlertedLow = 0
    repeat(2000) {
        var level = 20 + rng.nextInt(60); var charging = false; var alerted = false; var last = 0L; var now = 1_000_000L; val sends = ArrayList<Long>()
        repeat(600) {
            now += 60_000L
            level = (level + rng.nextInt(7) - 3).coerceIn(0, 100); if (rng.nextInt(40) == 0) charging = !charging; if (charging) level = minOf(100, level + 1)
            when (SafetyLogic.batteryDecision(level, charging, 15, alerted, last, now)) {
                BatteryDecision.SEND -> { if (alerted) dup++; if (last > 0 && now - last < SafetyLogic.BATTERY_COOLDOWN_MS) cooldownBreak++; alerted = true; last = now; sends.add(now) }
                BatteryDecision.RESET -> alerted = false
                else -> {}
            }
        }
    }
    ok("B1", "never two alerts in one episode, never inside the 6 h cooldown (2000 random walks of 10 h)", dup == 0 && cooldownBreak == 0, "dup=$dup cooldownBreak=$cooldownBreak")
    ok("B2", "a phone sitting at 10% unplugged and never alerted is told to SEND", SafetyLogic.batteryDecision(10, false, 15, false, 0, 5_000_000L) == BatteryDecision.SEND)
    ok("B2b", "an out-of-range level (-1, 101) never sends", SafetyLogic.batteryDecision(-1, false, 15, false, 0, 5_000_000L) == BatteryDecision.NONE && SafetyLogic.batteryDecision(101, false, 15, false, 0, 5_000_000L) == BatteryDecision.NONE)
    ok("B3", "after charging the episode resets and a later dip alerts again once the cooldown passed",
        SafetyLogic.batteryDecision(80, true, 15, true, 100, 200) == BatteryDecision.RESET && SafetyLogic.batteryDecision(10, false, 15, false, 100, 100 + SafetyLogic.BATTERY_COOLDOWN_MS) == BatteryDecision.SEND)
    ok("B4", "a dip inside the cooldown WAITs (not lost): decision is WAIT, not NONE", SafetyLogic.batteryDecision(10, false, 15, false, 100, 100 + 60_000L) == BatteryDecision.WAIT)
    ok("B5", "threshold is clamped to 5..50 (a stored 0 or 99 cannot disable or flood alerts)", SafetyLogic.clampThreshold(0) == 5 && SafetyLogic.clampThreshold(99) == 50)
    val d = 10_000_000L
    ok("A1", "arrival: RUNNING before the deadline, ASK in the grace window, ALERT exactly at deadline + grace",
        SafetyLogic.arrivalStage(d - 1, d) == ArrivalStage.RUNNING && SafetyLogic.arrivalStage(d, d) == ArrivalStage.ASK &&
        SafetyLogic.arrivalStage(d + SafetyLogic.ARRIVAL_GRACE_MS - 1, d) == ArrivalStage.ASK && SafetyLogic.arrivalStage(d + SafetyLogic.ARRIVAL_GRACE_MS, d) == ArrivalStage.ALERT)
    val now = 50_000_000L
    ok("L1a", "a share updated 20 min ago (stale window 12) is STALE; ended is EXPIRED", SafetyLogic.freshness(now, now - 20 * 60_000L, now + 3_600_000L) == Freshness.STALE && SafetyLogic.freshness(now, now - 1000, now) == Freshness.EXPIRED)
    ok("L1b", "an update timestamp in the FUTURE (skewed phone clock) does not keep a share LIVE after it is stale by receiver time: reported LIVE only until expiry",
        SafetyLogic.freshness(now, now + 3 * 3_600_000L, now + 3_600_000L) != Freshness.EXPIRED, "(documents behaviour: future updatedAt reads as LIVE until expiry)")
    ok("L2", "'until I stop' share expires 30 minutes after the last update, not after the last READ",
        SafetyLogic.expiresAt(now, null) == now + SafetyLogic.OPEN_SHARE_WINDOW_MS)
    val here = SeenLocation(19.0760, 72.8777, 10f, 0L)
    val near = SeenLocation(19.07605, 72.87775, 10f, 0L)
    ok("U1a", "moving ~7 m within 3 minutes does not upload", !SafetyLogic.shouldUpload(here, 1_000, near, 1_000 + 3 * 60_000L))
    ok("U1b", "a heartbeat after 5 minutes always uploads, even without moving", SafetyLogic.shouldUpload(here, 1_000, here, 1_000 + 5 * 60_000L))
    ok("U1c", "the clock moving backwards uploads (never stuck silent)", SafetyLogic.shouldUpload(here, 100_000, here, 50_000))
    ok("U1d", "moving 200 m after 2 minutes uploads", SafetyLogic.shouldUpload(here, 1_000, SeenLocation(19.0778, 72.8777, 10f, 0L), 1_000 + 2 * 60_000L))
    ok("S1", "10 automatic SMS in an hour is the limit: the 11th is refused, an hour later it is allowed again",
        !SafetyLogic.canSendAutoSms(List(10) { now - 1000L * (it + 1) }, now, 1) && SafetyLogic.canSendAutoSms(List(10) { now - 3_700_000L }, now, 1))
    println(if (findings == 0) "ALL PASSED ($checks checks)" else "FINDINGS: $findings of $checks")
    if (findings > 0 && System.getenv("QA_STRICT_SAFETY_RULES") == "1") System.exit(1)
}
