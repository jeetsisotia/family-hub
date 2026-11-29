package com.familyhub.app.money

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat

/**
 * Reads bank and card SMS from this phone's inbox, only when the person turned "Read bank SMS" on and allowed it.
 * Everything stays on the phone: messages are read here, only bank ones are used, OTPs are skipped, and nothing
 * is sent anywhere or to the AI.
 */
object SmsInbox {
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("fh_sms", Context.MODE_PRIVATE)
    fun enabled(c: Context) = prefs(c).getBoolean("on", false)
    fun setEnabled(c: Context, on: Boolean) = prefs(c).edit().putBoolean("on", on).apply()
    fun allowed(c: Context) = ContextCompat.checkSelfPermission(c, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED
    fun lastRead(c: Context) = prefs(c).getLong("last", 0L)
    fun setLastRead(c: Context, at: Long) = prefs(c).edit().putLong("last", at).apply()

    /** Bank SMS received since [sinceMillis], newest first, at most [max]. */
    fun read(c: Context, sinceMillis: Long, max: Int = 3000): List<SmsText.InboxSms> {
        if (!enabled(c) || !allowed(c)) return emptyList()
        val out = ArrayList<SmsText.InboxSms>()
        runCatching {
            c.contentResolver.query(
                Telephony.Sms.Inbox.CONTENT_URI,
                arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
                "${Telephony.Sms.DATE} >= ?", arrayOf(sinceMillis.toString()),
                "${Telephony.Sms.DATE} DESC"
            )?.use { cur ->
                while (cur.moveToNext() && out.size < max) {
                    val address = cur.getString(1).orEmpty()
                    val body = cur.getString(2).orEmpty()
                    if (SmsText.isBankSms(address, body)) out.add(SmsText.InboxSms(cur.getLong(0), address, body, cur.getLong(3)))
                }
            }
        }
        return out
    }
}
