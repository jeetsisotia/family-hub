package com.familyhub.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import com.familyhub.app.ui.platform.CaptureInbox
import com.familyhub.app.ui.platform.CaptureRules
import java.io.File

/**
 * "Save to SARAH AI" in the Android share sheet: text, links, pictures and PDFs from any app. The item waits in
 * Captured (on this phone) until you file it; nothing is uploaded here. Bank SMS keep their own share target.
 */
class CaptureActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val message = runCatching { capture(intent) }.getOrElse { "Could not save what you shared: ${it.message ?: "try again"}" }
        if (message != null) android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show()
        startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.EXTRA_ROUTE, "capture_inbox")
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        finish()
    }

    /** Saves the shared item for the signed-in account. Returns a message for the person when something was not saved. */
    private fun capture(i: Intent?): String? {
        if (i?.action != Intent.ACTION_SEND) return null
        val text = listOfNotNull(i.getStringExtra(Intent.EXTRA_SUBJECT), i.getStringExtra(Intent.EXTRA_TEXT)).joinToString("\n").trim()
        @Suppress("DEPRECATION")
        val uri: Uri? = if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableExtra(Intent.EXTRA_STREAM)
        val owner = com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid.orEmpty()
        if (!CaptureRules.hasRoom(CaptureInbox.all(this).size)) return "Captured is full (${CaptureRules.MAX_ITEMS} items). File or discard some, then share again."
        var path = ""
        var note = ""
        if (uri != null) {
            var name = "shared-${System.currentTimeMillis()}"
            var declared: Long? = null
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    c.getString(0)?.let { name = it }
                    if (!c.isNull(1)) declared = c.getLong(1)
                }
            }
            // Each account's captures in its own folder, so another account on this phone never sees the file.
            val dir = File(filesDir, "tools/captures/" + (owner.ifBlank { "signed-out" }).replace(Regex("[^A-Za-z0-9_-]"), "_")).apply { mkdirs() }
            val out = File(dir, System.currentTimeMillis().toString() + "-" + name.replace(Regex("[^\\w .-]"), "_"))
            var copied = 0L
            var hitLimit = (declared ?: 0L) > CaptureRules.MAX_FILE_BYTES
            if (!hitLimit) try {
                contentResolver.openInputStream(uri)?.use { input ->
                    out.outputStream().use { o ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf); if (n < 0) break
                            if (copied + n > CaptureRules.MAX_FILE_BYTES) { hitLimit = true; break }
                            o.write(buf, 0, n); copied += n
                        }
                    }
                }
            } catch (e: Exception) { out.delete(); throw e }
            when (CaptureRules.check(copied, declared, hitLimit)) {
                CaptureRules.FileResult.OK -> path = out.path
                CaptureRules.FileResult.TOO_LARGE -> { out.delete(); note = "The file ($name) is larger than 20 MB, so it was not saved." }
                CaptureRules.FileResult.INCOMPLETE -> { out.delete(); note = "The file ($name) could not be copied completely, so it was not saved. Share it again." }
            }
        }
        if (text.isBlank() && path.isBlank()) return note.ifBlank { null }
        if (!CaptureInbox.add(this, CaptureInbox.Item("c" + System.currentTimeMillis(), text, path, i.type.orEmpty(), System.currentTimeMillis(), owner, note)))
            return "Captured is full. File or discard some, then share again."
        return note.ifBlank { null }
    }
}
