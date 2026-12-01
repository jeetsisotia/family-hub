package com.familyhub.app.core.agent

import android.content.Context
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.ai.KeyVault
import com.familyhub.app.core.agent.AgentLogic.Job
import com.familyhub.app.core.agent.AgentLogic.Mode
import com.familyhub.app.core.agent.AgentLogic.Step
import com.familyhub.app.core.agent.AgentLogic.StepKind
import com.familyhub.app.core.agent.AgentLogic.StepState
import com.familyhub.app.core.agent.AgentLogic.Task
import com.familyhub.app.core.agent.AgentLogic.TaskState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Agent tasks, job tracking, workflow metadata and mode are encrypted on this phone and scoped to the signed-in
 * account. The career profile uses its own encrypted slot. The old device-wide store is migrated once to the first
 * account that opens the agent centre; it is never copied to every account.
 */
object AgentStore {
    private const val LEGACY_PREFS = "fh_agent"
    private const val BLOB_NAMESPACE = "sarah_ai_agent_store"
    private const val SCHEMA_VERSION = 1

    private data class Snapshot(
        val tasks: List<Task>,
        val mode: Mode,
        val jobs: List<Job>,
        val meta: Map<String, Map<String, String>>
    )

    private class AccountState {
        val tasks = MutableStateFlow<List<Task>>(emptyList())
        var mode: Mode = Mode.APPROVAL
        var jobs: List<Job> = emptyList()
        var meta: Map<String, Map<String, String>> = emptyMap()
        var loaded = false
        var writable = true
        var migrationPending = false
    }

    private val accounts = ConcurrentHashMap<String, AccountState>()
    private val noAccountTasks = MutableStateFlow<List<Task>>(emptyList())

    private fun state(uid: String): AccountState? =
        AgentLogic.AgentStorePolicy.accountKey(uid)?.let { key -> accounts.computeIfAbsent(key) { AccountState() } }

    /** A separate flow per UID prevents one signed-in account from briefly displaying another account's tasks. */
    fun tasks(uid: String = AiSession.uid): StateFlow<List<Task>> = state(uid)?.tasks ?: noAccountTasks

    fun load(ctx: Context, uid: String = AiSession.uid) {
        val account = state(uid) ?: return
        synchronized(account) {
            if (account.loaded) return
            val encrypted = KeyVault.loadBlob(ctx, BLOB_NAMESPACE, uid)
            if (encrypted != null) {
                try {
                    apply(account, decode(encrypted))
                    clearLegacyIfOwned(ctx, uid)
                } catch (_: Exception) {
                    // An unknown or corrupt schema must not be overwritten by an empty store.
                    account.writable = false
                }
                account.loaded = true
                return
            }

            val legacy = ctx.applicationContext.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
            val old = legacy.all
            val accountKey = AgentLogic.AgentStorePolicy.accountKey(uid) ?: return
            if (old.isNotEmpty()) {
                val owner = legacy.getString("migration_owner", null)
                if (AgentLogic.AgentStorePolicy.canMigrateLegacy(accountKey, owner)) {
                    if (owner.isNullOrBlank() && !legacy.edit().putString("migration_owner", accountKey).commit()) {
                        // Do not copy or clear legacy data unless its migration owner is durable too.
                        account.loaded = false
                        return
                    }
                    apply(account, decodeLegacy(old))
                    account.migrationPending = true
                    // Migration uses a synchronous encrypted commit before the plaintext source is cleared.
                    persist(ctx, uid, account)
                }
            }
            account.loaded = true
        }
    }

    private fun clearLegacyIfOwned(ctx: Context, uid: String) {
        val legacy = ctx.applicationContext.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
        val accountKey = AgentLogic.AgentStorePolicy.accountKey(uid) ?: return
        if (AgentLogic.AgentStorePolicy.canClearLegacy(accountKey, legacy.getString("migration_owner", null))) {
            legacy.edit().clear().apply()
        }
    }

    private fun persist(
        ctx: Context,
        uid: String,
        account: AccountState,
        tasks: List<Task> = account.tasks.value,
        mode: Mode = account.mode,
        jobs: List<Job> = account.jobs,
        meta: Map<String, Map<String, String>> = account.meta
    ): Boolean {
        if (!account.writable || uid.isBlank()) return false
        return try {
            val payload = encode(tasks, mode, jobs, meta)
            val saved = if (account.migrationPending) {
                KeyVault.saveBlobDurable(ctx, BLOB_NAMESPACE, uid, payload)
            } else {
                KeyVault.saveBlob(ctx, BLOB_NAMESPACE, uid, payload)
                true
            }
            if (!saved) return false
            account.migrationPending = false
            clearLegacyIfOwned(ctx, uid)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun apply(account: AccountState, snapshot: Snapshot) {
        account.tasks.value = snapshot.tasks
        account.mode = snapshot.mode
        account.jobs = snapshot.jobs
        account.meta = snapshot.meta
    }

    private fun encode(
        tasks: List<Task>,
        mode: Mode,
        jobs: List<Job>,
        meta: Map<String, Map<String, String>>
    ): String {
        val metaJson = JSONObject()
        meta.forEach { (taskId, values) ->
            val entry = JSONObject()
            values.forEach { (key, value) -> entry.put(key, value) }
            metaJson.put(taskId, entry)
        }
        return JSONObject()
            .put("schema", SCHEMA_VERSION)
            .put("tasks", JSONArray().also { array -> tasks.take(200).forEach { array.put(taskJson(it)) } })
            .put("mode", mode.name)
            .put("jobs", JSONArray().also { array -> jobs.take(500).forEach { array.put(jobJson(it)) } })
            .put("meta", metaJson)
            .toString()
    }

    private fun decode(raw: String): Snapshot {
        val root = JSONObject(raw)
        val version = root.optInt("schema", 0)
        require(AgentLogic.AgentStorePolicy.schemaSupported(version, SCHEMA_VERSION)) { "Unsupported agent-store schema $version" }
        val metaObject = root.optJSONObject("meta") ?: JSONObject()
        val meta = LinkedHashMap<String, Map<String, String>>()
        val keys = metaObject.keys()
        while (keys.hasNext()) {
            val taskId = keys.next()
            val values = metaObject.optJSONObject(taskId) ?: continue
            meta[taskId] = stringMap(values)
        }
        return Snapshot(
            tasks = parseTasks(root.optJSONArray("tasks") ?: JSONArray()),
            mode = parseMode(root.optString("mode", Mode.APPROVAL.name)),
            jobs = parseJobs(root.optJSONArray("jobs") ?: JSONArray()),
            meta = meta
        )
    }

    private fun decodeLegacy(values: Map<String, *>): Snapshot {
        // SharedPreferences stored JSON arrays as strings, unlike the encrypted schema's JSON arrays.
        // Parse each legacy section independently so one malformed value does not discard the rest.
        val tasks = runCatching { parseTasks(JSONArray(values["tasks"]?.toString() ?: "[]")) }.getOrDefault(emptyList())
        val mode = parseMode(values["mode"]?.toString() ?: Mode.APPROVAL.name)
        val jobs = runCatching { parseJobs(JSONArray(values["jobs"]?.toString() ?: "[]")) }.getOrDefault(emptyList())
        val meta = LinkedHashMap<String, Map<String, String>>()
        values.forEach { (key, value) ->
            if (key.startsWith("meta_")) {
                val taskId = key.removePrefix("meta_")
                runCatching { JSONObject(value?.toString().orEmpty()) }.getOrNull()?.let { meta[taskId] = stringMap(it) }
            }
        }
        return Snapshot(tasks, mode, jobs, meta)
    }

    private fun parseTasks(array: JSONArray): List<Task> =
        (0 until array.length()).mapNotNull { index ->
            runCatching { taskFrom(array.getJSONObject(index)) }.getOrNull()
        }.take(200)

    private fun parseJobs(array: JSONArray): List<Job> =
        (0 until array.length()).mapNotNull { index ->
            runCatching { jobFrom(array.getJSONObject(index)) }.getOrNull()
        }.take(500)

    private fun parseMode(value: String): Mode =
        runCatching { Mode.valueOf(value) }.getOrDefault(Mode.APPROVAL)

    private fun stringMap(value: JSONObject): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        val keys = value.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            if (!value.isNull(key)) out[key] = value.optString(key)
        }
        return out
    }

    private fun taskJson(t: Task) = JSONObject()
        .put("id", t.id).put("title", t.title).put("wf", t.workflow).put("state", t.state.name)
        .put("c", t.createdAt).put("u", t.updatedAt).put("r", t.result)
        .put("steps", JSONArray().also { array ->
            t.steps.forEach { step ->
                array.put(JSONObject().put("k", step.kind.name).put("t", step.title).put("d", step.detail)
                    .put("s", step.state.name).put("n", step.note).put("a", step.agentId))
            }
        })

    private fun taskFrom(o: JSONObject): Task {
        val array = o.optJSONArray("steps") ?: JSONArray()
        val steps = (0 until array.length()).map { array.getJSONObject(it) }.map { item ->
            Step(
                runCatching { StepKind.valueOf(item.optString("k")) }.getOrDefault(StepKind.PREPARE),
                item.optString("t"),
                item.optString("d"),
                runCatching { StepState.valueOf(item.optString("s")) }.getOrDefault(StepState.WAITING),
                item.optString("n"),
                item.optString("a", "assistant")
            )
        }
        return Task(
            o.optString("id"), o.optString("title"), o.optString("wf"), steps,
            runCatching { TaskState.valueOf(o.optString("state")) }.getOrDefault(TaskState.DRAFT),
            o.optLong("c"), o.optLong("u"), o.optString("r")
        )
    }

    private fun jobJson(job: Job) = JSONObject()
        .put("c", job.company).put("r", job.role).put("u", job.url)
        .put("s", job.status).put("a", job.appliedAt)

    private fun jobFrom(o: JSONObject) = Job(
        o.optString("c"), o.optString("r"), o.optString("u"), o.optString("s", "Saved"), o.optLong("a")
    )

    fun upsert(ctx: Context, t: Task, uid: String = AiSession.uid) {
        val account = state(uid) ?: return
        load(ctx, uid)
        synchronized(account) {
            val next = account.tasks.value.toMutableList()
            val index = next.indexOfFirst { it.id == t.id }
            if (index >= 0) next[index] = t else next.add(0, t)
            if (persist(ctx, uid, account, tasks = next)) account.tasks.value = next
        }
    }

    fun delete(ctx: Context, id: String, uid: String = AiSession.uid) {
        val account = state(uid) ?: return
        load(ctx, uid)
        synchronized(account) {
            val next = account.tasks.value.filterNot { it.id == id }
            if (persist(ctx, uid, account, tasks = next)) account.tasks.value = next
        }
    }

    fun clearFinished(ctx: Context, uid: String = AiSession.uid) {
        val account = state(uid) ?: return
        load(ctx, uid)
        synchronized(account) {
            val next = account.tasks.value.filterNot { it.state in setOf(TaskState.DONE, TaskState.CANCELLED) }
            if (persist(ctx, uid, account, tasks = next)) account.tasks.value = next
        }
    }

    fun newTask(ctx: Context, title: String, workflow: String, steps: List<Step>, uid: String = AiSession.uid): Task {
        val now = System.currentTimeMillis()
        val task = AgentLogic.advance(Task("t$now", title, workflow, steps, TaskState.RUNNING, now, now), mode(ctx, uid), now)
        upsert(ctx, task, uid)
        return task
    }

    fun mode(ctx: Context, uid: String = AiSession.uid): Mode {
        load(ctx, uid)
        val account = state(uid) ?: return Mode.APPROVAL
        return synchronized(account) { account.mode }
    }

    fun setMode(ctx: Context, mode: Mode, uid: String = AiSession.uid) {
        val account = state(uid) ?: return
        load(ctx, uid)
        synchronized(account) {
            if (persist(ctx, uid, account, mode = mode)) account.mode = mode
        }
    }

    fun saveMeta(ctx: Context, taskId: String, values: Map<String, String>, uid: String = AiSession.uid) {
        if (taskId.isBlank()) return
        val account = state(uid) ?: return
        load(ctx, uid)
        synchronized(account) {
            val next = account.meta.toMutableMap()
            next[taskId] = values.toMap()
            if (persist(ctx, uid, account, meta = next)) account.meta = next
        }
    }

    fun meta(ctx: Context, taskId: String, uid: String = AiSession.uid): Map<String, String> {
        load(ctx, uid)
        val account = state(uid) ?: return emptyMap()
        return synchronized(account) { account.meta[taskId]?.toMap().orEmpty() }
    }

    fun jobs(ctx: Context, uid: String = AiSession.uid): List<Job> {
        load(ctx, uid)
        val account = state(uid) ?: return emptyList()
        return synchronized(account) { account.jobs.toList() }
    }

    fun saveJobs(ctx: Context, jobs: List<Job>, uid: String = AiSession.uid) {
        val account = state(uid) ?: return
        load(ctx, uid)
        synchronized(account) {
            val next = jobs.take(500)
            if (persist(ctx, uid, account, jobs = next)) account.jobs = next
        }
    }

    // ---------- Career profile (encrypted separately, per account) ----------

    val PROFILE_FIELDS = listOf(
        "name" to "Full name", "email" to "Email", "phone" to "Phone", "location" to "City", "headline" to "Headline (for example Android developer, 4 years)",
        "experience" to "Work experience (your own words)", "skills" to "Skills", "education" to "Education", "links" to "Portfolio or LinkedIn link",
        "roles" to "Roles you want", "locations" to "Preferred job locations", "notice" to "Notice period"
    )

    private fun slot(uid: String) = "career:$uid"

    fun profile(ctx: Context, uid: String): Map<String, String> {
        if (uid.isBlank()) return emptyMap()
        return runCatching {
            val o = JSONObject(KeyVault.load(ctx, slot(uid)) ?: "{}")
            val keys = o.keys()
            val values = LinkedHashMap<String, String>()
            while (keys.hasNext()) {
                val key = keys.next()
                if (!o.isNull(key)) values[key] = o.optString(key)
            }
            values
        }.getOrDefault(emptyMap())
    }

    fun saveProfile(ctx: Context, uid: String, values: Map<String, String>) {
        if (uid.isBlank()) return
        val o = JSONObject()
        values.filterValues { it.isNotBlank() }.forEach { (key, value) -> o.put(key, value) }
        if (o.length() == 0) KeyVault.clear(ctx, slot(uid)) else KeyVault.save(ctx, slot(uid), o.toString())
    }
}
