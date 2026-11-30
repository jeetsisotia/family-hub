package com.familyhub.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import com.familyhub.app.ui.platform.CaptureInbox
import java.io.File

/**
 * "Save to SARAH AI" in the Android share sheet: text, links, pictures and PDFs from any app. The item waits in
 * Captured (on this phone) until you file it; nothing is uploaded here. Bank SMS keep their own share target.
 */
class CaptureActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        runCatching { capture(intent) }
        startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.EXTRA_ROUTE, "capture_inbox")
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        finish()
    }

    private fun capture(i: Intent?) {
        if (i?.action != Intent.ACTION_SEND) return
        val text = listOfNotNull(i.getStringExtra(Intent.EXTRA_SUBJECT), i.getStringExtra(Intent.EXTRA_TEXT)).joinToString("\n").trim()
        @Suppress("DEPRECATION")
        val uri: Uri? = if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableExtra(Intent.EXTRA_STREAM)
        var path = ""
        if (uri != null) {
            val name = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
                ?: "shared-${System.currentTimeMillis()}"
            val dir = File(filesDir, "tools/captures").apply { mkdirs() }
            val out = File(dir, System.currentTimeMillis().toString() + "-" + name.replace(Regex("[^\\w .-]"), "_"))
            contentResolver.openInputStream(uri)?.use { input ->
                // At most 20 MB, so a huge file can't fill the phone.
                out.outputStream().use { o -> val buf = ByteArray(64 * 1024); var total = 0L
                    while (true) { val n = input.read(buf); if (n < 0) break; total += n; if (total > 20L * 1024 * 1024) break; o.write(buf, 0, n) } }
            }
            path = out.path
        }
        if (text.isBlank() && path.isBlank()) return
        CaptureInbox.add(this, CaptureInbox.Item("c" + System.currentTimeMillis(), text, path, i.type.orEmpty(), System.currentTimeMillis()))
    }
}
