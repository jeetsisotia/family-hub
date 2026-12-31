package com.familyhub.app.fitness

import android.content.Context
import android.util.Log
import com.familyhub.app.core.security.AccountScope
import java.io.File

/** Keeps the unfinished gym workout in this phone's private storage, one file per account, outside every backup, until it is saved or thrown away. */
object GymDraftStore {
    /** Counts how often a kept workout went away, so that a page opened during a slow save hears about it. */
    val cleared = kotlinx.coroutines.flow.MutableStateFlow(0)
    private fun file(ctx: Context, uid: String): File? = AccountScope.key(uid)?.let { File(ctx.noBackupFilesDir, "gym/$it.txt") }

    fun load(ctx: Context, uid: String): GymDraft? =
        runCatching { file(ctx, uid)?.takeIf { it.isFile }?.readText()?.let(GymDraft::read) }.getOrNull()?.takeIf { it.sets.isNotEmpty() }

    /** False when it could not be written. The old file stays until the new one is complete. */
    fun save(ctx: Context, uid: String, draft: GymDraft): Boolean {
        val f = file(ctx, uid) ?: return false
        return try {
            f.parentFile?.mkdirs()
            val next = File(f.path + ".new"); next.writeText(draft.write())
            next.renameTo(f)
        } catch (e: Exception) { Log.w("GymDraftStore", "Workout not written (${e.javaClass.simpleName})"); false }
    }

    fun clear(ctx: Context, uid: String) { runCatching { file(ctx, uid)?.delete() }; cleared.value++ }
}
