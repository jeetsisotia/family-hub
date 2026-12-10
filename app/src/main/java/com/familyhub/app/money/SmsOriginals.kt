package com.familyhub.app.money

import android.content.Context
import com.familyhub.app.core.ai.AiSession
import com.familyhub.app.core.ai.KeyVault
import org.json.JSONObject
import java.time.ZoneId

/** Original bank messages stay in the importing phone's account-bound encrypted vault. */
object SmsOriginals {
    private const val SLOT = "bank_sms_original"

    data class Original(
        val sender: String,
        val body: String,
        val receivedAt: Long,
        val importedAt: Long,
        val importZone: String
    ) {
        override fun toString() = "OriginalBankSms(redacted)"
    }

    private fun identifier(lease: AiSession.Lease, familyId: String, personal: Boolean, sourceKey: String): String =
        JSONObject().put("owner", lease.uid).put("space", if (personal) "personal" else "family:$familyId")
            .put("source", sourceKey).toString()

    fun retain(ctx: Context, access: SmsInbox.Access, familyId: String, personal: Boolean, sourceKey: String, sms: SmsText.InboxSms): Boolean {
        if (!SmsInbox.isCurrent(ctx, access) || !sourceKey.startsWith("sms-")) return false
        val id = identifier(access.lease, familyId, personal, sourceKey)
        return runCatching {
            if (KeyVault.loadBlob(ctx, SLOT, id) != null) return@runCatching true
            val record = JSONObject().put("sender", sms.address).put("body", sms.body).put("receivedAt", sms.dateMillis)
                .put("deviceId", sms.id).put("importedAt", System.currentTimeMillis()).put("importZone", ZoneId.systemDefault().id)
            if (!SmsInbox.isCurrent(ctx, access)) return@runCatching false
            KeyVault.saveBlobDurable(ctx, SLOT, id, record.toString())
        }.getOrDefault(false)
    }

    fun load(ctx: Context, lease: AiSession.Lease, familyId: String, personal: Boolean, sourceKey: String): Original? {
        if (AiSession.leaseFor(lease.uid) != lease) return null
        val id = identifier(lease, familyId, personal, sourceKey)
        return runCatching {
            val value = KeyVault.loadBlob(ctx, SLOT, id) ?: return@runCatching null
            if (AiSession.leaseFor(lease.uid) != lease) return@runCatching null
            val rec = JSONObject(value)
            Original(rec.getString("sender"), rec.getString("body"), rec.getLong("receivedAt"), rec.getLong("importedAt"), rec.getString("importZone"))
        }.getOrNull()
    }

    fun remove(ctx: Context, lease: AiSession.Lease, familyId: String, personal: Boolean, sourceKey: String): Boolean =
        AiSession.leaseFor(lease.uid) == lease &&
            KeyVault.clearBlobDurable(ctx, SLOT, identifier(lease, familyId, personal, sourceKey))
}
