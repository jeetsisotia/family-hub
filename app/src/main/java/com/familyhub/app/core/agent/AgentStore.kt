package com.familyhub.app.core.agent

import android.content.Context
import com.familyhub.app.core.agent.AgentLogic.Job
import com.familyhub.app.core.agent.AgentLogic.Mode
import com.familyhub.app.core.agent.AgentLogic.Step
import com.familyhub.app.core.agent.AgentLogic.StepKind
import com.familyhub.app.core.agent.AgentLogic.StepState
import com.familyhub.app.core.agent.AgentLogic.Task
import com.familyhub.app.core.agent.AgentLogic.TaskState
import com.familyhub.app.core.ai.KeyVault
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject

/**
 * Agent tasks, the chosen agent mode, job applications and the career profile, kept on this phone only.
 * The career profile is encrypted with the phone's keystore (same vault as the AI key) and never leaves the phone
 * except when the person copies or shares their own cover note.
 */
object AgentStore {
    private const val PREFS = "fh_agent"
    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private val _tasks = MutableStateFlow<List<Task>>(emptyList())
    val tasks: StateFlow<List<Task>> = _tasks
    private var loaded = false

    fun load(ctx: Context) {
        if (loaded) return
        loaded = true
        _tasks.value = runCatching {
            val a = JSONArray(p(ctx).getString("tasks", "[]"))
            (0 until a.length()).map { taskFrom(a.getJSONObject(it)) }
        }.getOrDefault(emptyList())
    }

    private fun save(ctx: Context) {
        val a = JSONArray(); _tasks.value.take(200).forEach { a.put(taskJson(it)) }
        p(ctx).edit().putString("tasks", a.toString()).apply()
    }

    fun upsert(ctx: Context, t: Task) {
        load(ctx)
        val l = _tasks.value.toMutableList()
        val i = l.indexOfFirst { it.id == t.id }
        if (i >= 0) l[i] = t else l.add(0, t)
        _tasks.value = l
        save(ctx)
    }

    fun delete(ctx: Context, id: String) { load(ctx); _tasks.value = _tasks.value.filterNot { it.id == id }; save(ctx) }
    fun clearFinished(ctx: Context) {
        load(ctx); _tasks.value = _tasks.value.filterNot { it.state in setOf(TaskState.DONE, TaskState.CANCELLED) }; save(ctx)
    }

    fun newTask(ctx: Context, title: String, workflow: String, steps: List<Step>): Task {
        val now = System.currentTimeMillis()
        val t = AgentLogic.advance(Task("t$now", title, workflow, steps, TaskState.RUNNING, now, now), mode(ctx), now)
        upsert(ctx, t)
        return t
    }

    fun mode(ctx: Context): Mode = runCatching { Mode.valueOf(p(ctx).getString("mode", Mode.APPROVAL.name)!!) }.getOrDefault(Mode.APPROVAL)
    fun setMode(ctx: Context, m: Mode) = p(ctx).edit().putString("mode", m.name).apply()

    private fun taskJson(t: Task) = JSONObject().put("id", t.id).put("title", t.title).put("wf", t.workflow).put("state", t.state.name)
        .put("c", t.createdAt).put("u", t.updatedAt).put("r", t.result)
        .put("steps", JSONArray().also { a -> t.steps.forEach { s -> a.put(JSONObject().put("k", s.kind.name).put("t", s.title).put("d", s.detail).put("s", s.state.name).put("n", s.note)) } })

    private fun taskFrom(o: JSONObject): Task {
        val sa = o.optJSONArray("steps") ?: JSONArray()
        val steps = (0 until sa.length()).map { sa.getJSONObject(it) }.map {
            Step(runCatching { StepKind.valueOf(it.optString("k")) }.getOrDefault(StepKind.PREPARE), it.optString("t"), it.optString("d"),
                runCatching { StepState.valueOf(it.optString("s")) }.getOrDefault(StepState.WAITING), it.optString("n"))
        }
        return Task(o.optString("id"), o.optString("title"), o.optString("wf"), steps,
            runCatching { TaskState.valueOf(o.optString("state")) }.getOrDefault(TaskState.DRAFT), o.optLong("c"), o.optLong("u"), o.optString("r"))
    }

    // ---------- Details a workflow needs later (for example the trip's dates) ----------

    fun saveMeta(ctx: Context, taskId: String, m: Map<String, String>) {
        val o = JSONObject(); m.forEach { (k, v) -> o.put(k, v) }
        p(ctx).edit().putString("meta_$taskId", o.toString()).apply()
    }

    fun meta(ctx: Context, taskId: String): Map<String, String> = runCatching {
        val o = JSONObject(p(ctx).getString("meta_$taskId", "{}") ?: "{}"); o.keys().asSequence().associateWith { o.optString(it) }
    }.getOrDefault(emptyMap())

    // ---------- Jobs ----------

    fun jobs(ctx: Context): List<Job> = runCatching {
        val a = JSONArray(p(ctx).getString("jobs", "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.map { Job(it.optString("c"), it.optString("r"), it.optString("u"), it.optString("s", "Saved"), it.optLong("a")) }
    }.getOrDefault(emptyList())

    fun saveJobs(ctx: Context, l: List<Job>) {
        val a = JSONArray(); l.forEach { a.put(JSONObject().put("c", it.company).put("r", it.role).put("u", it.url).put("s", it.status).put("a", it.appliedAt)) }
        p(ctx).edit().putString("jobs", a.toString()).apply()
    }

    // ---------- Career profile (encrypted) ----------

    val PROFILE_FIELDS = listOf(
        "name" to "Full name", "email" to "Email", "phone" to "Phone", "location" to "City", "headline" to "Headline (for example Android developer, 4 years)",
        "experience" to "Work experience (your own words)", "skills" to "Skills", "education" to "Education", "links" to "Portfolio or LinkedIn link",
        "roles" to "Roles you want", "locations" to "Preferred job locations", "notice" to "Notice period"
    )

    private fun slot(uid: String) = "career:$uid"

    fun profile(ctx: Context, uid: String): Map<String, String> = runCatching {
        if (uid.isBlank()) return@runCatching emptyMap<String, String>()
        val o = JSONObject(KeyVault.load(ctx, slot(uid)) ?: "{}")
        o.keys().asSequence().associateWith { o.optString(it) }
    }.getOrDefault(emptyMap())

    fun saveProfile(ctx: Context, uid: String, m: Map<String, String>) {
        if (uid.isBlank()) return
        val o = JSONObject(); m.filterValues { it.isNotBlank() }.forEach { (k, v) -> o.put(k, v) }
        if (o.length() == 0) KeyVault.clear(ctx, slot(uid)) else KeyVault.save(ctx, slot(uid), o.toString())
    }
}
