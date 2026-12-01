package com.familyhub.app.core.platform

import java.math.BigDecimal
import java.security.MessageDigest
import java.util.Calendar

/** Pure rules shared by the family-request UI and its transactional executor.
 * Approval is a decision, never permission to run an unrecognised payload.
 */
object ApprovalExecutionRules {
    data class Action(
        val act: Automations.Act,
        val title: String,
        val dueMillis: Long?,
        val key: String,
        val ruleId: String,
        val ruleName: String
    ) {
        val cloud get() = act == Automations.Act.CREATE_REMINDER || act == Automations.Act.CREATE_TASK
    }
    data class Output(val collection: String, val data: Map<String, Any?>)
    data class Execution(val action: Action, val completed: Boolean, val alreadyCompleted: Boolean = false)

    /** Captures an exact sign-in lifetime, including a sign-out/sign-in to the same UID. */
    class Session<T : Any>(
        private val uid: String, private val owner: T?, private val uidOf: (T) -> String,
        private val currentOwner: () -> T?, private val generation: Long,
        private val currentGeneration: () -> Long, private val active: () -> Boolean
    ) {
        fun assertCurrent() {
            check(uid.isNotBlank() && owner != null && uidOf(owner) == uid && currentOwner() === owner &&
                currentGeneration() == generation && active()) { "The account session changed. Review this request again." }
        }
    }

    fun validId(value: String): Boolean = value.isNotBlank() && value != "." && value != ".." &&
        !value.startsWith("__") && value.none { it == '/' || it.code < 32 } && value.toByteArray(Charsets.UTF_8).size <= 1500

    fun parse(request: Map<String, Any?>): Action {
        require(request["kind"] == "automation") { "This request belongs to an action this app cannot execute. It remains approved." }
        val payload = request["payload"] as? Map<*, *> ?: error("The approved action has no valid payload.")
        require(payload.keys.all { it is String && it in setOf("act", "title", "dueMillis", "key", "ruleId", "ruleName") }) {
            "This action contains unsupported details. It remains approved."
        }
        val act = runCatching { Automations.Act.valueOf(payload["act"] as? String ?: "") }.getOrNull()
            ?: error("This action is not supported. It remains approved.")
        val title = (payload["title"] as? String)?.trim().orEmpty()
        require(title.isNotBlank() && title.length <= 500) { "The approved action needs a valid title." }
        val rawDue = payload["dueMillis"]
        val due = (rawDue as? Number)?.toLong()
        require(rawDue == null || (rawDue is Number && due != null && rawDue.toDouble().isFinite() &&
            rawDue.toDouble() == due.toDouble() && due in -62_135_596_800_000L..253_402_300_799_999L)) { "The approved action has an invalid due date." }
        fun text(key: String): String {
            val value = payload[key]
            require(value == null || value is String && value.length <= 2000) { "The approved automation details are invalid." }
            return value as? String ?: ""
        }
        return Action(act, title, due, text("key"), text("ruleId"), text("ruleName"))
    }

    fun isChild(member: Map<String, Any?>): Boolean = member["child"] == true || member["role"] == "CHILD"
    private fun guardians(member: Map<String, Any?>): List<String> = (member["guardians"] as? List<*>)?.filterIsInstance<String>().orEmpty()

    /** Removed guardians, children and removed members cannot leave executable approvals behind. */
    fun decisionAuthority(approverUid: String, request: Map<String, Any?>, requester: Map<String, Any?>,
                          approver: Map<String, Any?>, familyOwnerUid: String): Boolean =
        approverUid.isNotBlank() && approverUid != request["requesterUid"] &&
            requester["status"] == "ACTIVE" && approver["status"] == "ACTIVE" && !isChild(approver) &&
            (familyOwnerUid == approverUid || approver["isAdmin"] == true ||
                approverUid in guardians(request) && approverUid in guardians(requester))

    private fun canonical(value: Any?): String = when (value) {
        null -> "null"
        is String -> "s${value.length}:$value"
        is Boolean -> if (value) "true" else "false"
        is Number -> { require(value.toDouble().isFinite()) { "The request contains an invalid number." }; "n" + BigDecimal(value.toString()).stripTrailingZeros().toPlainString() }
        is List<*> -> "[" + value.joinToString(",") { canonical(it) } + "]"
        is Map<*, *> -> {
            require(value.keys.all { it is String }) { "The request contains an invalid field." }
            "{" + value.keys.filterIsInstance<String>().sorted().joinToString(",") { canonical(it) + ":" + canonical(value[it]) } + "}"
        }
        else -> error("The request contains unsupported data.")
    }
    private fun digest(value: String): String = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    /** Includes the exact payload and deciding adult, but not the lifecycle status. */
    fun signature(request: Map<String, Any?>): String = digest(canonical(listOf(
        "requesterUid", "requesterName", "title", "detail", "kind", "payload", "createdAt", "guardians",
        "decidedByUid", "decidedByName", "decidedAt"
    ).associateWith { request[it] }))

    fun outputId(familyId: String, requestId: String): String {
        require(validId(familyId) && validId(requestId)) { "The request identity is invalid." }
        return "native_family_approval_" + digest(canonical(listOf(familyId, requestId)))
    }
    fun localMarker(uid: String, familyId: String, requestId: String): String {
        require(validId(uid) && validId(familyId) && validId(requestId)) { "The request identity is invalid." }
        return "approval_" + digest(canonical(listOf(uid, familyId, requestId)))
    }
    /** Compatibility identifier only; all active focus persistence uses a session-bound PlannerFocusStore. */
    fun focusKey(uid: String, day: Long): String {
        require(uid.isNotBlank()) { "Sign in before saving day focus." }
        return "focus_" + digest(uid) + "_" + day
    }
    fun requiresLocalRun(signature: String, savedSignature: String?): Boolean {
        require(savedSignature.isNullOrBlank() || savedSignature == signature) { "This request changed after a local action ran. Ask for a new request." }
        return savedSignature != signature
    }

    /** A failed commit may already update preferences in memory. Always demand
     * an acknowledged commit on retry, including when its receipt matches.
     */
    fun completeLocal(
        signature: String, savedSignature: () -> String?, perform: () -> Unit,
        commitReceipt: () -> Boolean, assertScope: () -> Unit
    ) {
        assertScope()
        if (requiresLocalRun(signature, savedSignature())) { assertScope(); perform() }
        assertScope()
        check(commitReceipt()) { "The phone could not save this action's completion. The request remains approved." }
        assertScope()
    }

    /** Compare the exact pending row the adult reviewed. Delete/recreate of the
     * same ID cannot substitute another payload behind an old approval button.
     */
    fun decide(
        familyId: String, uid: String, requestId: String, reviewedSignature: String,
        status: String, actorName: String, now: Long,
        read: (List<String>) -> Map<String, Any?>?,
        update: (List<String>, Map<String, Any?>) -> Unit,
        assertScope: () -> Unit
    ) {
        require(validId(familyId) && validId(uid) && validId(requestId)) { "The request identity is invalid." }
        require(status in setOf("approved", "declined")) { "Choose Approve or Decline." }
        fun current(path: List<String>): Map<String, Any?>? {
            assertScope()
            val value = read(path)
            assertScope()
            return value
        }
        val root = listOf("families", familyId)
        val path = root + listOf("approvals", requestId)
        val profile = current(listOf("users", uid)) ?: error("Your account profile is unavailable.")
        check(profile["activeFamilyId"] == familyId) { "The selected family changed. Review this action again." }
        val family = current(root) ?: error("This family is unavailable.")
        val request = current(path) ?: error("This request was removed.")
        check(request["status"] == "pending" && signature(request) == reviewedSignature) {
            "This request changed since you reviewed it. Reopen it before deciding."
        }
        val requesterUid = request["requesterUid"] as? String ?: error("The requester is invalid.")
        require(validId(requesterUid)) { "The requester is invalid." }
        val requester = current(root + listOf("members", requesterUid)) ?: error("The requester is no longer available.")
        val approver = current(root + listOf("members", uid)) ?: error("Your membership is no longer available.")
        check((requester["uid"] == null || requester["uid"] == requesterUid) &&
            (requester["familyId"] == null || requester["familyId"] == familyId) &&
            (approver["uid"] == null || approver["uid"] == uid) &&
            (approver["familyId"] == null || approver["familyId"] == familyId) &&
            decisionAuthority(uid, request, requester, approver, family["ownerUid"] as? String ?: "")) {
            "Your approval authority changed. Ask a current guardian or admin."
        }
        assertScope()
        update(path, mapOf("status" to status, "decidedByUid" to uid, "decidedByName" to actorName, "decidedAt" to now))
    }

    /** Runs inside the repository's transaction. The same authority and write
     * sequence is exercised by the offline fixture; no local side effect runs here.
     */
    fun execute(
        familyId: String, uid: String, requestId: String, reviewedSignature: String, now: Long,
        localCompleted: Boolean = false,
        read: (List<String>) -> Map<String, Any?>?,
        create: (List<String>, Map<String, Any?>) -> Unit,
        complete: (List<String>) -> Unit,
        assertScope: () -> Unit
    ): Execution {
        require(validId(familyId) && validId(uid) && validId(requestId)) { "The request identity is invalid." }
        fun current(path: List<String>): Map<String, Any?>? {
            assertScope()
            val value = read(path)
            assertScope()
            return value
        }
        val root = listOf("families", familyId)
        val requestPath = root + listOf("approvals", requestId)
        val profile = current(listOf("users", uid)) ?: error("Your account profile is unavailable.")
        check(profile["activeFamilyId"] == familyId) { "The selected family changed. Review this action again." }
        val family = current(root) ?: error("This family is unavailable.")
        val requester = current(root + listOf("members", uid)) ?: error("This family membership is unavailable.")
        check(requester["status"] == "ACTIVE" && (requester["uid"] == null || requester["uid"] == uid) &&
            (requester["familyId"] == null || requester["familyId"] == familyId)) { "This family membership is no longer active." }
        val request = current(requestPath) ?: error("This request was removed.")
        check(request["requesterUid"] == uid) { "Only the requester can execute this action." }
        check(signature(request) == reviewedSignature) { "The approved action changed. Review it again." }
        val action = parse(request)
        if (request["status"] == "done") return Execution(action, true, true)
        check(request["status"] == "approved") { "This request is no longer approved." }
        val approverUid = request["decidedByUid"] as? String ?: error("This request has no verified decision maker.")
        require(validId(approverUid)) { "The decision maker is invalid." }
        val approver = current(root + listOf("members", approverUid)) ?: error("The approving member is no longer available.")
        check((approver["uid"] == null || approver["uid"] == approverUid) &&
            (approver["familyId"] == null || approver["familyId"] == familyId) &&
            decisionAuthority(approverUid, request, requester, approver, family["ownerUid"] as? String ?: "")) {
            "The approving guardian no longer has authority. Ask for a new approval."
        }
        if (action.cloud) {
            val output = output(action, uid, now)
            val target = listOf("users", uid, output.collection, outputId(familyId, requestId))
            val existing = current(target)
            if (existing != null) check(existing["isDeleted"] != true && existing["type"] == output.data["type"] &&
                existing["_nativeFamilyApprovalSignature"] == reviewedSignature &&
                existing["_nativeFamilyApprovalFamilyId"] == familyId && existing["_nativeFamilyApprovalId"] == requestId) {
                "The destination is already used or was deleted. No personal record was overwritten."
            }
            assertScope()
            if (existing == null) create(target, output.data + mapOf(
                "_nativeFamilyApprovalSignature" to reviewedSignature, "_nativeFamilyApprovalFamilyId" to familyId,
                "_nativeFamilyApprovalId" to requestId
            ))
            assertScope()
            complete(requestPath)
            return Execution(action, true)
        }
        assertScope()
        if (localCompleted) complete(requestPath)
        return Execution(action, localCompleted)
    }

    fun startOfDay(at: Long): Long = Calendar.getInstance().apply {
        timeInMillis = at; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    /** Exact native fields. The repository adds only an execution identity marker. */
    fun output(action: Action, uid: String, now: Long): Output {
        require(action.cloud) { "This action belongs on this phone, not in a cloud record." }
        val noonToday = startOfDay(now) + 12 * 3_600_000L
        val day = action.dueMillis?.let { (startOfDay(it) + 12 * 3_600_000L - 86_400_000L).coerceAtLeast(noonToday) } ?: noonToday
        return if (action.act == Automations.Act.CREATE_REMINDER) Output("items", mapOf(
            "type" to "reminder", "title" to action.title, "dateMillis" to day, "time" to "09:00", "repeat" to "Once",
            "createdAt" to now, "createdByUid" to uid, "source" to "automation"
        )) else Output("tasks", mapOf(
            "type" to "TASK", "title" to action.title, "isCompleted" to false, "status" to "Pending",
            "dueDateMillis" to (action.dueMillis ?: day), "createdAt" to now, "source" to "automation"
        ))
    }
}
