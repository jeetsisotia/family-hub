package com.familyhub.app.core.agent

import android.content.Context
import com.familyhub.app.core.ai.KeyVault
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Optional: show your AI tasks on the web (master spec §D.21). Off by default. When on, the task list is encrypted
 * with a passphrase and uploaded as one blob to users/{uid}/private/taskSummary (owner-only by the Firestore rules).
 * The passphrase stays on this phone, in the same encrypted store as the tasks; Firebase only holds ciphertext.
 */
object TaskSummarySync {
    private const val NS = "sarah_task_summary"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val pending = ConcurrentHashMap<String, Job>()

    /** The saved passphrase when sync is on for this account, else null. */
    fun passphrase(ctx: Context, uid: String): String? = KeyVault.loadBlob(ctx, NS, uid)?.takeIf { it.isNotBlank() }
    fun enabled(ctx: Context, uid: String) = passphrase(ctx, uid) != null

    private fun doc(uid: String) = FirebaseFirestore.getInstance().collection("users").document(uid).collection("private").document("taskSummary")

    /** The JSON the web shows: one entry per task with its spec status name. Notes, results and step details never leave. */
    fun plain(tasks: List<AgentLogic.Task>): ByteArray {
        val arr = JSONArray()
        tasks.take(200).forEach { t ->
            val o = JSONObject().put("id", t.id).put("t", t.title.take(200)).put("s", AgentLogic.status(t).name).put("u", t.updatedAt)
            if (t.blocked.isNotBlank()) o.put("b", t.blocked.take(200))
            arr.put(o)
        }
        return arr.toString().toByteArray(Charsets.UTF_8)
    }

    /** Turns sync on (or changes the passphrase) and uploads now. Returns a message for the person on failure, else null. */
    suspend fun enable(ctx: Context, uid: String, passphrase: String): String? {
        TaskSummaryCrypto.passphraseProblem(passphrase)?.let { return it }
        if (FirebaseAuth.getInstance().currentUser?.uid != uid) return "Sign in again first."
        return try {
            AgentStore.load(ctx, uid)
            upload(uid, passphrase, AgentStore.tasks(uid).value)
            KeyVault.saveBlobDurable(ctx, NS, uid, passphrase)
            null
        } catch (e: IllegalArgumentException) { e.message ?: "Could not turn this on." }
        catch (_: Exception) { "Could not reach your account. Check your connection and try again." }
    }

    /** Turns sync off: forgets the passphrase here and removes the uploaded blob. */
    suspend fun disable(ctx: Context, uid: String): Boolean {
        pending.remove(uid)?.cancel()
        return try {
            if (FirebaseAuth.getInstance().currentUser?.uid == uid) doc(uid).delete().await()
            KeyVault.clearBlobDurable(ctx, NS, uid)
            true
        } catch (_: Exception) { false }
    }

    /** Called after any task change; uploads once things settle for 3 seconds. Does nothing when sync is off. */
    fun changed(ctx: Context, uid: String) {
        val app = ctx.applicationContext
        val pass = passphrase(app, uid) ?: return
        pending.remove(uid)?.cancel()
        pending[uid] = scope.launch {
            delay(3000)
            try {
                if (FirebaseAuth.getInstance().currentUser?.uid == uid) upload(uid, pass, AgentStore.tasks(uid).value)
            } catch (_: Exception) { /* the next change tries again */ }
        }
    }

    private suspend fun upload(uid: String, pass: String, tasks: List<AgentLogic.Task>) {
        val e = TaskSummaryCrypto.seal(uid, pass, plain(tasks))
        doc(uid).set(mapOf("v" to e.v, "i" to e.i, "s" to e.s, "n" to e.n, "c" to e.c, "updatedAt" to System.currentTimeMillis())).await()
    }
}
