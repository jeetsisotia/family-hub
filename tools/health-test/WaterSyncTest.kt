import com.familyhub.app.health.WaterSync

/** Synthetic values only; no Firebase or Android runtime needed. */
fun main() {
    val uid = "owner-a"
    val day = "20261201"
    fun change(id: String, delta: Int, at: Long = 1L, owner: String = uid, date: String = day) =
        WaterSync.Change(id, owner, date, delta, at)

    val first = change("native_op_0001", 1)
    val added = WaterSync.merge(uid, day, 8, emptyMap(), listOf(first))
    check(added.water == 9) { "A native tap adds to the latest web value" }
    check(added.operations[first.id] == 1L)
    check(WaterSync.merge(uid, day, added.water, added.operations, listOf(first)).water == 9) { "Transaction retry must not add twice" }
    check(WaterSync.afterAcknowledgement(WaterSync.Result(8, emptyMap()), added, listOf(first)).water == 9) { "A committed old day without a listener must update its cached count" }
    val newerListener = WaterSync.Result(12, added.operations + ("later_web_op_1" to 30L))
    check(WaterSync.afterAcknowledgement(newerListener, added, listOf(first)).water == 12) { "A late transaction callback must not replace a newer listener value" }

    val webMarker = mapOf("web_operation_01" to 20L)
    val combined = WaterSync.merge(uid, day, 5, webMarker, listOf(change("web_operation_01", 1), change("native_op_0002", -1, 21)))
    check(combined.water == 4) { "Shared web operation IDs must be recognized" }
    check(combined.operations.keys.containsAll(listOf("web_operation_01", "native_op_0002")))

    check(WaterSync.merge(uid, day, 2, emptyMap(), listOf(
        change("wrong_account_1", 10, owner = "owner-b"),
        change("wrong_date_0001", 10, date = "20261130")
    )).water == 2) { "A queued tap must never follow an account or day switch" }
    check(WaterSync.merge("", day, 2, emptyMap(), listOf(first)).water == 2)
    check(WaterSync.forDay(listOf(first), "owner-b", day).isEmpty())
    check(WaterSync.forDay(listOf(first), uid, "not-a-day").isEmpty())

    check(WaterSync.merge(uid, day, 30, emptyMap(), listOf(first)).water == 30)
    check(WaterSync.merge(uid, day, 0, emptyMap(), listOf(change("native_minus_1", -1))).water == 0)
    check(WaterSync.merge(uid, day, null, emptyMap(), listOf(first)).water == 1)
    check(WaterSync.merge(uid, day, 8, emptyMap(), listOf(first, first)).water == 9)
    check(WaterSync.merge(uid, day, 8, emptyMap(), listOf(change("invalid/id", 1), change("invalid_delta_1", 100))).water == 8)

    val ordered = WaterSync.merge(uid, day, 30, emptyMap(), listOf(change("later_minus_01", -1, 3), change("earlier_plus_1", 1, 2)))
    check(ordered.water == 29) { "Chronological tap order must preserve the native upper clamp" }

    // A long offline batch must keep its own old IDs, even if remote IDs have
    // newer timestamps; otherwise a retry could replay pruned offline changes.
    val offline = (0 until 600).map { change("offline_%04d".format(it), if (it % 2 == 0) 1 else -1, it.toLong()) }
    val newerRemote = (0 until 500).associate { "remote_%04d".format(it) to 10_000L + it }
    val merged = WaterSync.merge(uid, day, 4, newerRemote, offline)
    check(merged.operations.keys.containsAll(offline.map { it.id }))
    check(WaterSync.merge(uid, day, merged.water, merged.operations, offline).water == merged.water)

    val compact = WaterSync.merge(uid, day, 4, newerRemote + ("remote_extra_01" to 20_000L), emptyList())
    check(compact.operations.size == 500)
    println("ALL PASSED: WaterSync remote merge, retry, bounds, offline queue and account isolation")
}
