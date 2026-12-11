package com.familyhub.app.money

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.safety.SafetyNotify
import java.util.UUID

/**
 * Reads bank and card SMS from this phone's inbox, only when the person turned "Read bank SMS" on and allowed it.
 * Everything stays on the phone: messages are read here, only bank ones are used, OTPs are skipped, and nothing
 * is sent anywhere or to the AI.
 */
object SmsInbox {
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("fh_sms", Context.MODE_PRIVATE)
    private const val OWNER = "owner_v2"
    private const val GRANT = "grant_v2"
    const val NOTIFICATION_ID = 4501
    class Access internal constructor(internal val lease: AiSession.Lease, internal val grant: String)

    fun allowed(c: Context) = ContextCompat.checkSelfPermission(c, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED

    fun linkedElsewhere(c: Context, uid: String): Boolean =
        !SmsConsent.canChange(prefs(c).getString(OWNER, null), uid)

    @Synchronized
    fun setEnabled(c: Context, lease: AiSession.Lease, on: Boolean): Boolean {
        if (AiSession.leaseFor(lease.uid) != lease || linkedElsewhere(c, lease.uid)) return false
        val edit = prefs(c).edit()
        if (on) {
            if (!allowed(c)) return false
            edit.putString(OWNER, AccountScope.key(lease.uid)).putString(GRANT, UUID.randomUUID().toString())
            SmsAuto.setAutoAdd(c, lease.uid, true)
        } else {
            SmsAuto.setAutoAdd(c, lease.uid, false)
            SmsAuto.clearNotifications(c)
            edit.remove(OWNER).remove(GRANT)
            SafetyNotify.cancel(c, NOTIFICATION_ID)
        }
        edit.apply()
        return true
    }

    @Synchronized
    fun access(c: Context, uid: String): Access? {
        val lease = AiSession.leaseFor(uid) ?: return null
        val grant = prefs(c).getString(GRANT, null) ?: return null
        return Access(lease, grant).takeIf { isCurrent(c, it) }
    }

    fun isCurrent(c: Context, access: Access): Boolean {
        if (AiSession.leaseFor(access.lease.uid) != access.lease || !allowed(c)) return false
        val p = prefs(c)
        return SmsConsent.canRead(p.getString(OWNER, null), access.lease.uid, p.getString(GRANT, null), access.grant)
    }

    private fun mark(name: String, access: Access) = name + ":" + AccountScope.key(access.lease.uid)
    fun lastRead(c: Context, access: Access) = prefs(c).getLong(mark("last_v2", access), 0L)
    fun lastNotified(c: Context, access: Access) = prefs(c).getLong(mark("notified_v2", access), 0L)
    fun markRead(c: Context, access: Access, at: Long) = saveMark(c, access, "last_v2", at)
    fun markNotified(c: Context, access: Access, at: Long) = saveMark(c, access, "notified_v2", at)

    @Synchronized
    private fun saveMark(c: Context, access: Access, name: String, at: Long) {
        if (isCurrent(c, access)) prefs(c).edit().putLong(mark(name, access), at).apply()
    }

    /** Bank SMS received since [sinceMillis], newest first, at most [max]. */
    fun read(c: Context, access: Access, sinceMillis: Long, max: Int = 3000): List<SmsText.InboxSms> {
        if (!isCurrent(c, access)) return emptyList()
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
        return out.takeIf { isCurrent(c, access) }.orEmpty()
    }
}
