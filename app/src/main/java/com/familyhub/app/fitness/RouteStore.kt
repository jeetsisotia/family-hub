package com.familyhub.app.fitness

import android.content.Context
import android.util.Log
import com.familyhub.app.core.security.AccountScope
import java.io.File

/**
 * Routes the person chose to keep. Off unless switched on. They stay in this phone's private storage, in one folder per account, outside every
 * backup, and are never sent: not to the family, the assistant, a map service or an export. Only fitness/ and ui/fitness/ may use this
 * (checked by RouteLineTest).
 */
object RouteStore {
    /** The owner agreed to keeping routes, off by default and only on the phone. While this is false there is no switch, and no position is ever written. */
    const val ALLOWED = true

    private const val PREFS = "route_recording"
    data class Kept(val id: Long, val line: RouteLine)

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun on(ctx: Context, uid: String) = ALLOWED && prefs(ctx).getBoolean("keep_$uid", false)
    fun setOn(ctx: Context, uid: String, on: Boolean) = prefs(ctx).edit().putBoolean("keep_$uid", on).apply()

    private fun dir(ctx: Context, uid: String): File? = AccountScope.key(uid)?.let { File(ctx.noBackupFilesDir, "routes/$it") }
    private fun file(ctx: Context, uid: String, id: Long): File? = dir(ctx, uid)?.let { File(it, "$id.txt") }

    /** Whether the route of this recording is kept: decided when it starts. */
    fun keeps(ctx: Context, uid: String, id: Long) = file(ctx, uid, id)?.isFile == true

    fun begin(ctx: Context, uid: String, id: Long, kind: RouteKind): Boolean = write("start") {
        val f = file(ctx, uid, id) ?: return false
        f.parentFile?.mkdirs(); f.writeText(RouteLine.head(kind))
    }
    fun add(ctx: Context, uid: String, id: Long, p: RoutePoint): Boolean = write("place") { file(ctx, uid, id)!!.appendText(RouteLine.line(p)) }
    fun finish(ctx: Context, uid: String, id: Long, meters: Double, ms: Long): Boolean = write("total") { file(ctx, uid, id)!!.appendText(RouteLine.total(meters, ms)) }

    /** Time of the last written place. */
    fun end(ctx: Context, uid: String, id: Long): Long = runCatching { RouteLine.read(file(ctx, uid, id)!!.readText())?.end }.getOrNull() ?: 0L

    /** Newest first. */
    fun all(ctx: Context, uid: String): List<Kept> = dir(ctx, uid)?.listFiles().orEmpty().mapNotNull { f ->
        val id = f.name.removeSuffix(".txt").toLongOrNull() ?: return@mapNotNull null
        runCatching { RouteLine.read(f.readText()) }.getOrNull()?.let { Kept(id, it) }
    }.sortedByDescending { it.id }

    /** False = the file is still there. */
    fun delete(ctx: Context, uid: String, id: Long): Boolean = file(ctx, uid, id)?.let { !it.exists() || it.delete() } ?: true

    /** The only way to a file. */
    private inline fun write(what: String, block: () -> Unit): Boolean = if (!ALLOWED) false else try { block(); true } catch (e: Exception) { Log.w("RouteStore", "Route not written: $what (${e.javaClass.simpleName})"); false }
}
