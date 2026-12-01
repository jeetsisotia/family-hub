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
    fun focusKey(uid: String, day: Long): String {
        require(uid.isNotBlank()) { "Sign in before saving day focus." }
        return "focus_" + digest(uid) + "_" + day
    }
    fun requiresLocalRun(signature: String, savedSignature: String?): Boolean {
        require(savedSignature.isNullOrBlank() || savedSignature == signature) { "This request changed after a local action ran. Ask for a new request." }
        return savedSignature != signature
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
