package com.familyhub.app.safety

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * WhatsApp for safety alerts. WhatsApp has no free way for an app to send a message by itself, so ALZÉRA opens
 * the chat with the message and location already written: one tap on Send. SMS still goes out automatically.
 */
object SafetyWhatsApp {
    private val PACKAGES = listOf("com.whatsapp", "com.whatsapp.w4b")

    fun intent(ctx: Context, phone: String, text: String): Intent? {
        val link = SafetyLogic.waLink(phone, text) ?: return null
        val base = Intent(Intent.ACTION_VIEW, Uri.parse(link)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pkg = PACKAGES.firstOrNull { p -> runCatching { ctx.packageManager.getPackageInfo(p, 0) }.isSuccess }
        return if (pkg != null) Intent(base).setPackage(pkg) else base
    }

    /** Opens WhatsApp with the message; false if there is no valid number or nothing can open it. */
    fun open(ctx: Context, phone: String, text: String): Boolean = intent(ctx, phone, text)?.let { runCatching { ctx.startActivity(it) }.isSuccess } ?: false

    fun pending(ctx: Context, code: Int, phone: String, text: String): PendingIntent? = intent(ctx, phone, text)?.let {
        PendingIntent.getActivity(ctx, code, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}
