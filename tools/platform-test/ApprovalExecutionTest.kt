import com.familyhub.app.core.platform.ApprovalExecutionRules as Rules
import com.familyhub.app.core.platform.Automations
import com.familyhub.app.core.platform.FamilyReadGate

private var checks = 0
private fun verify(name: String, condition: Boolean) {
    check(condition) { name }
    checks++
    println("CHECK $name: PASS")
}

private data class TestUser(val uid: String)
private class Fixture(action: String = "CREATE_REMINDER") {
    val now = Rules.startOfDay(1_800_000_000_000L) + 12 * 3_600_000L
    val requestPath = "families/family/approvals/request"
    val targetPath = "users/alice/${if (action == "CREATE_TASK") "tasks" else "items"}/${Rules.outputId("family", "request")}"
    val initialOwner = TestUser("alice")
    var owner: TestUser? = initialOwner
    var generation = 1L
    var active = true
    val session = Rules.Session("alice", initialOwner, { it.uid }, { owner }, generation, { generation }, { active })
    val payload: Map<String, Any?> = mapOf("act" to action, "title" to "School visit", "dueMillis" to now + 4 * 86_400_000L,
        "key" to "local-source", "ruleId" to "rule", "ruleName" to "School reminder")
    val original: Map<String, Any?> = mapOf("requesterUid" to "alice", "requesterName" to "Alice", "title" to "School visit",
        "detail" to "Next week", "kind" to "automation", "payload" to payload, "status" to "approved",
        "createdAt" to now - 86_400_000L, "guardians" to listOf("guardian"), "decidedByUid" to "guardian",
        "decidedByName" to "Guardian", "decidedAt" to now - 1000)
    val signature = Rules.signature(original)
    val records = linkedMapOf(
        "users/alice" to mapOf<String, Any?>("activeFamilyId" to "family"),
        "families/family" to mapOf("ownerUid" to "owner"),
        "families/family/members/alice" to mapOf("uid" to "alice", "status" to "ACTIVE", "guardians" to listOf("guardian")),
        "families/family/members/guardian" to mapOf("uid" to "guardian", "status" to "ACTIVE", "role" to "ADULT"),
        requestPath to original
    )
    var beforeRead: (String) -> Unit = {}
    var failCommit = false
    var lostAcknowledgement = false
    var committedOutputs = 0
    fun patch(path: String, values: Map<String, Any?>) { records[path] = records.getValue(path) + values }
    fun run(localCompleted: Boolean = false): Rules.Execution {
        // Writes become visible together, like the repository's Firestore transaction.
        val writes = linkedMapOf<String, Map<String, Any?>>()
        var outputs = 0
        val result = Rules.execute("family", "alice", "request", signature, now, localCompleted,
            read = { path -> path.joinToString("/").let { beforeRead(it); records[it]?.toMap() } },
            create = { path, data -> writes[path.joinToString("/")] = data; outputs++ },
            complete = { path -> path.joinToString("/").let { writes[it] = records.getValue(it) + ("status" to "done") } },
            assertScope = session::assertCurrent)
        session.assertCurrent()
        check(!failCommit) { "Synthetic transaction commit failure" }
        records.putAll(writes)
        committedOutputs += outputs
        check(!lostAcknowledgement) { "Synthetic lost acknowledgment after commit" }
        return result
    }
    fun unchanged(): Boolean = records[requestPath]?.get("status") == "approved" && !records.containsKey(targetPath)
}

private fun executionChecks() {
    val f = Fixture()
    val result = f.run()
    val output = f.records.getValue(f.targetPath)
    verify("cloud output and completion commit together", result.completed && !result.alreadyCompleted && f.records[f.requestPath]?.get("status") == "done")
    verify("native reminder fields and day are preserved", output["type"] == "reminder" && output["time"] == "09:00" &&
        output["dateMillis"] == f.now + 3 * 86_400_000L && output["createdByUid"] == "alice" && output["source"] == "automation")
    verify("repeated execution returns completion without another record", f.run().alreadyCompleted && f.committedOutputs == 1)
    val task = Fixture("CREATE_TASK")
    task.run()
    verify("task output preserves actual due date and completion fields", task.records[task.targetPath]?.let {
        it["type"] == "TASK" && it["dueDateMillis"] == task.now + 4 * 86_400_000L && it["isCompleted"] == false && it["status"] == "Pending"
    } == true)
    val fail = Fixture().apply { failCommit = true }
    verify("failed atomic commit leaves request and output unchanged", runCatching { fail.run() }.isFailure && fail.unchanged())
    fail.failCommit = false
    verify("retry after a failed commit creates one output", fail.run().completed && fail.committedOutputs == 1)
    val lost = Fixture().apply { lostAcknowledgement = true }
    verify("lost acknowledgement fixture commits before reporting failure", runCatching { lost.run() }.isFailure && lost.committedOutputs == 1)
    lost.lostAcknowledgement = false
    verify("lost-ack retry does not duplicate cloud output", lost.run().alreadyCompleted && lost.committedOutputs == 1)

    for (status in listOf("pending", "declined", "cancelled")) {
        val changed = Fixture().apply { patch(requestPath, mapOf("status" to status)) }
        verify("$status request cannot execute", runCatching { changed.run() }.isFailure && !changed.records.containsKey(changed.targetPath))
    }
    val payloadChanged = Fixture().apply { patch(requestPath, mapOf("payload" to (payload + ("title" to "Unreviewed action")))) }
    verify("changed payload is rejected before a write", runCatching { payloadChanged.run() }.isFailure && payloadChanged.unchanged())
    val deciderChanged = Fixture().apply { patch(requestPath, mapOf("decidedByUid" to "another")) }
    verify("changed deciding person invalidates the review", runCatching { deciderChanged.run() }.isFailure && deciderChanged.unchanged())
    val wrongOwner = Fixture().apply { patch(requestPath, mapOf("requesterUid" to "bob")) }
    verify("a different requester cannot execute", runCatching { wrongOwner.run() }.isFailure && wrongOwner.unchanged())
    val switchedFamily = Fixture().apply { patch("users/alice", mapOf("activeFamilyId" to "other")) }
    verify("fresh active-family mismatch is rejected", runCatching { switchedFamily.run() }.isFailure && switchedFamily.unchanged())
    val missing = Fixture().apply { records.remove(requestPath) }
    verify("removed request cannot recreate anything", runCatching { missing.run() }.isFailure && !missing.records.containsKey(missing.targetPath))

    for ((name, path, patch) in listOf(
        Triple("removed requester", "families/family/members/alice", mapOf("status" to "REMOVED")),
        Triple("removed guardian", "families/family/members/guardian", mapOf("status" to "REMOVED")),
        Triple("revoked guardian assignment", "families/family/members/alice", mapOf("guardians" to emptyList<String>())),
        Triple("child role approver", "families/family/members/guardian", mapOf("role" to "CHILD")),
        Triple("child flag approver", "families/family/members/guardian", mapOf("child" to true)),
        Triple("member identity mismatch", "families/family/members/alice", mapOf("uid" to "bob")),
        Triple("approver family mismatch", "families/family/members/guardian", mapOf("familyId" to "other"))
    )) {
        val revoked = Fixture().apply { patch(path, patch) }
        verify("$name blocks execution", runCatching { revoked.run() }.isFailure && revoked.unchanged())
    }
    val admin = Fixture().apply {
        patch("families/family/members/alice", mapOf("guardians" to emptyList<String>()))
        patch("families/family/members/guardian", mapOf("isAdmin" to true))
    }
    verify("an active adult admin retains approval authority", admin.run().completed)
    val owner = Fixture().apply {
        patch("families/family/members/alice", mapOf("guardians" to emptyList<String>()))
        patch("families/family", mapOf("ownerUid" to "guardian"))
    }
    verify("active adult family owner retains approval authority", owner.run().completed)
    val collision = Fixture().apply { records[targetPath] = mapOf("type" to "reminder", "title" to "Existing personal record") }
    verify("occupied output ID is never overwritten", runCatching { collision.run() }.isFailure && collision.records[collision.targetPath]?.get("title") == "Existing personal record" && collision.records[collision.requestPath]?.get("status") == "approved")
    val deleted = Fixture().apply {
        run(); patch(targetPath, mapOf("isDeleted" to true)); patch(requestPath, mapOf("status" to "approved"))
    }
    verify("a deleted output is never resurrected by retry", runCatching { deleted.run() }.isFailure && deleted.records[deleted.targetPath]?.get("isDeleted") == true)
    val existing = Fixture().apply { run(); patch(requestPath, mapOf("status" to "approved")) }
    verify("matching preexisting output is acknowledged without rewriting", existing.run().completed && existing.committedOutputs == 1)
}

private fun sessionAndLocalChecks() {
    for (boundary in listOf("users/alice", "families/family/members/guardian", Fixture().targetPath)) {
        val f = Fixture().apply { beforeRead = { if (it == boundary) { owner = TestUser("bob"); generation++ } } }
        verify("account switch at $boundary stops the transaction", runCatching { f.run() }.isFailure && f.unchanged())
    }
    val sameUid = Fixture().apply { beforeRead = { if (it.endsWith("/guardian")) owner = TestUser("alice") } }
    verify("same-UID replacement account rejects an old session", runCatching { sameUid.run() }.isFailure && sameUid.unchanged())
    val aba = Fixture().apply { beforeRead = { if (it.endsWith("/guardian")) { owner = initialOwner; generation += 2 } } }
    verify("account A-B-A generation rejects an old session", runCatching { aba.run() }.isFailure && aba.unchanged())
    val disposed = Fixture().apply { beforeRead = { if (it.endsWith("/guardian")) active = false } }
    verify("disposed family view cannot finish an action", runCatching { disposed.run() }.isFailure && disposed.unchanged())
    val completed = Fixture().apply { run(); owner = TestUser("bob") }
    verify("late completion cannot write the next account's audit", runCatching { completed.session.assertCurrent() }.isFailure)

    val local = Fixture("NOTIFY")
    verify("local preflight leaves approved state and creates no cloud output", !local.run().completed && local.unchanged())
    local.patch("families/family/members/alice", mapOf("guardians" to emptyList<String>()))
    verify("authority is checked again after a local side effect", runCatching { local.run(localCompleted = true) }.isFailure && local.unchanged())
    val localOk = Fixture("ADD_TO_PLANNER")
    verify("confirmed local action completes its request without a cloud output", localOk.run(localCompleted = true).completed && localOk.committedOutputs == 0)
    verify("local completion retry is idempotent", localOk.run(localCompleted = true).alreadyCompleted)

    var memoryReceipt: String? = null
    var diskReceipt: String? = null
    var durable = false
    var effects = 0
    var commits = 0
    fun localAttempt() = Rules.completeLocal("signature", { memoryReceipt }, { effects++ }, {
        commits++; memoryReceipt = "signature" // SharedPreferences.commit(false) still changes memory.
        if (durable) diskReceipt = memoryReceipt
        durable
    }, {})
    verify("failed receipt commit is not completion", runCatching { localAttempt() }.isFailure && effects == 1 && diskReceipt == null)
    verify("matching in-memory receipt cannot bypass a second disk failure", runCatching { localAttempt() }.isFailure && effects == 1 && commits == 2)
    durable = true
    localAttempt()
    verify("explicit retry acknowledges durability without repeating side effect", effects == 1 && commits == 3 && diskReceipt == "signature")
    verify("a changed local action cannot reuse its receipt", runCatching { Rules.completeLocal("changed", { memoryReceipt }, { effects++ }, { true }, {}) }.isFailure && effects == 1)
    var active = true
    val receipts = mutableMapOf<String, String>()
    val aliceMarker = Rules.localMarker("alice", "family", "notification")
    val bobMarker = Rules.localMarker("bob", "family", "notification")
    var notifications = 0
    fun notifyForAlice() = Rules.completeLocal("s", { receipts[aliceMarker] }, {
        notifications++
        active = false
    }, { receipts[aliceMarker] = "s"; true }, { check(active) })
    verify("account loss after notification blocks completion and retains only the initiating receipt",
        runCatching { notifyForAlice() }.isFailure && notifications == 1 &&
            receipts[aliceMarker] == "s" && receipts[bobMarker] == null)
    active = true
    notifyForAlice()
    verify("returning to the original account can finish without a second notification", notifications == 1)
    var staleWrite = false
    verify("account loss while reading the receipt prevents both notification and receipt write", runCatching {
        Rules.completeLocal("s", { active = false; null }, { notifications++ },
            { staleWrite = true; true }, { check(active) })
    }.isFailure && notifications == 1 && !staleWrite)
}

private fun snapshotChecks() {
    val alice = TestUser("alice")
    var current: TestUser? = alice
    val gate = FamilyReadGate(alice) { current }
    val ignore = FamilyReadGate.Decision.IGNORE
    val clear = FamilyReadGate.Decision.CLEAR
    val publish = FamilyReadGate.Decision.PUBLISH
    verify("cached family records never populate a new verified view", gate.snapshot(true, false, true) == ignore)
    verify("confirmed server rows populate the view", gate.snapshot(false, false, true) == publish)
    verify("optimistic local approval change is deferred", gate.snapshot(false, true, true) == ignore)
    verify("metadata-only server ack redraws the approval status", gate.snapshot(false, false, false) == publish)
    verify("unchanged confirmed metadata avoids redundant redraw", gate.snapshot(false, false, false) == ignore)
    verify("permission failure clears previously rendered records", gate.failure() == clear)
    verify("a recovered confirmed snapshot redraws even without changes", gate.snapshot(false, false, false) == publish)
    current = TestUser("bob")
    verify("old-account callback clears rather than publishing", gate.snapshot(false, false, true) == clear)
    current = TestUser("alice")
    verify("same UID with a new account object cannot reuse old callback", gate.snapshot(false, false, true) == clear)
    gate.close()
    current = alice
    verify("disposed listener cannot publish a queued callback", gate.snapshot(false, false, true) == ignore && gate.failure() == ignore)
}

private fun decisionChecks() {
    fun pending(): Pair<Fixture, Map<String, Any?>> {
        val f = Fixture()
        val reviewed = (f.original - setOf("decidedByUid", "decidedByName", "decidedAt")) + ("status" to "pending")
        f.records[f.requestPath] = reviewed
        f.records["users/guardian"] = mapOf("activeFamilyId" to "family")
        f.owner = TestUser("guardian")
        return f to reviewed
    }
    fun decide(f: Fixture, reviewed: Map<String, Any?>, status: String = "approved") {
        val session = Rules.Session("guardian", f.owner, { it.uid }, { f.owner }, f.generation, { f.generation }, { f.active })
        val writes = linkedMapOf<String, Map<String, Any?>>()
        Rules.decide("family", "guardian", "request", Rules.signature(reviewed), status, "Guardian", f.now,
            read = { path -> path.joinToString("/").let { f.beforeRead(it); f.records[it]?.toMap() } },
            update = { path, fields -> path.joinToString("/").let { writes[it] = f.records.getValue(it) + fields } },
            assertScope = session::assertCurrent)
        session.assertCurrent()
        check(!f.failCommit)
        f.records.putAll(writes)
    }
    for (status in listOf("approved", "declined")) {
        val (f, reviewed) = pending()
        decide(f, reviewed, status)
        verify("current adult can record $status for the exact reviewed request", f.records[f.requestPath]?.let {
            it["status"] == status && it["payload"] == reviewed["payload"] && it["decidedByUid"] == "guardian"
        } == true)
        verify("old decision button cannot decide an already $status request", runCatching { decide(f, reviewed) }.isFailure)
    }
    for ((name, values) in listOf(
        "payload" to mapOf("payload" to mapOf("act" to "CREATE_TASK", "title" to "Different request")),
        "detail" to mapOf("detail" to "Unreviewed details"),
        "guardian list" to mapOf("guardians" to listOf("guardian", "different")),
        "creation identity" to mapOf("createdAt" to 2L)
    )) {
        val (f, reviewed) = pending()
        f.records.remove(f.requestPath)
        f.records[f.requestPath] = reviewed + values
        verify("delete/recreate with changed $name cannot reuse an old review", runCatching { decide(f, reviewed) }.isFailure && f.records[f.requestPath]?.get("status") == "pending")
    }
    val (revoked, reviewed) = pending()
    revoked.patch("families/family/members/alice", mapOf("guardians" to emptyList<String>()))
    verify("decision rechecks current guardian assignment", runCatching { decide(revoked, reviewed) }.isFailure && revoked.records[revoked.requestPath]?.get("status") == "pending")
    val (switched, stale) = pending()
    switched.beforeRead = { path -> if (path == switched.requestPath) { switched.owner = TestUser("bob"); switched.generation++ } }
    verify("account switch while loading an approval cannot decide it", runCatching { decide(switched, stale) }.isFailure && switched.records[switched.requestPath]?.get("status") == "pending")
    val (otherFamily, oldView) = pending()
    otherFamily.patch("users/guardian", mapOf("activeFamilyId" to "other"))
    verify("decision rechecks the active family", runCatching { decide(otherFamily, oldView) }.isFailure && otherFamily.records[otherFamily.requestPath]?.get("status") == "pending")
    val (failed, retry) = pending()
    failed.failCommit = true
    verify("failed decision transaction remains pending", runCatching { decide(failed, retry) }.isFailure && failed.records[failed.requestPath]?.get("status") == "pending")
}

private fun contractChecks() {
    val f = Fixture()
    verify("lifecycle status is excluded from payload signature", f.signature == Rules.signature(f.original + ("status" to "done")))
    verify("map ordering preserves signature", f.signature == Rules.signature(f.original.entries.reversed().associate { it.toPair() }))
    verify("output identity includes unambiguous family and request IDs", Rules.outputId("a", "b_c") != Rules.outputId("a_b", "c"))
    verify("local receipts isolate accounts and families", Rules.localMarker("alice", "f", "r") != Rules.localMarker("bob", "f", "r") && Rules.localMarker("alice", "f", "r") != Rules.localMarker("alice", "other", "r"))
    verify("unsupported action types remain unexecuted", runCatching { Rules.parse(f.original + ("kind" to "connector")) }.isFailure &&
        runCatching { Rules.parse(f.original + ("payload" to (f.payload + ("act" to "PURCHASE")))) }.isFailure)
    verify("unknown payload fields fail closed", runCatching { Rules.parse(f.original + ("payload" to (f.payload + ("url" to "https://example.com")))) }.isFailure)
    verify("invalid dates fail closed", listOf<Any>(Double.NaN, f.now.toDouble() + 0.5, "tomorrow").all { date -> runCatching {
        Rules.parse(f.original + ("payload" to (f.payload + ("dueMillis" to date))))
    }.isFailure })
    verify("invalid record paths are rejected", !Rules.validId("../request") && !Rules.validId("__reserved__") && Rules.validId("request-id"))
    val action = Rules.parse(f.original)
    verify("past reminder day is clamped without changing task due date", Rules.output(action.copy(dueMillis = f.now - 86_400_000L), "alice", f.now).data["dateMillis"] == f.now &&
        Rules.output(action.copy(act = Automations.Act.CREATE_TASK, dueMillis = f.now - 86_400_000L), "alice", f.now).data["dueDateMillis"] == f.now - 86_400_000L)
}

fun main() {
    contractChecks()
    decisionChecks()
    executionChecks()
    sessionAndLocalChecks()
    snapshotChecks()
    println("Approval, account and listener checks passed: $checks")
}
