package com.familyhub.app.ui.browser

import android.content.Context
import android.util.Log
import com.familyhub.app.core.security.AccountScope
import java.io.File

/** Saved articles of one account: files in this phone's private storage, outside every backup. Call it away from the main thread. */
class ArticleStore(ctx: Context, uid: String) {
    private val dir: File? = AccountScope.key(uid)?.let { File(ctx.applicationContext.noBackupFilesDir, "articles/$it") }
    private fun file(url: String): File? = dir?.let { d -> AccountScope.key(url)?.let { File(d, "$it.txt") } }

    fun list(): List<Articles.Head> = dir?.listFiles { f -> f.name.endsWith(".txt") }.orEmpty().mapNotNull { f ->
        runCatching { f.bufferedReader().use { Articles.readHead(it.readLine()) } }.getOrNull()
    }.let(Articles::order)

    fun open(url: String): Articles.Article? = runCatching { file(url)?.takeIf { it.isFile }?.readText()?.let(Articles::read) }.getOrNull()

    /** False when it could not be written. An older copy stays until the new one is complete. */
    fun save(a: Articles.Article): Boolean {
        val f = file(a.head.url) ?: return false
        return try {
            f.parentFile?.mkdirs()
            val next = File(f.path + ".new"); next.writeText(Articles.write(a))
            next.renameTo(f)
        } catch (e: Exception) { Log.w("ArticleStore", "Article not written (${e.javaClass.simpleName})"); false }
    }

    fun remove(url: String): Boolean = file(url)?.let { !it.exists() || it.delete() } ?: false
    fun clear(): Boolean = dir?.let { !it.exists() || it.deleteRecursively() } ?: false
}
