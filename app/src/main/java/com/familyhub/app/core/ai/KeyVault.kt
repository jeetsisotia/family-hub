package com.familyhub.app.core.ai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.core.security.AccountSecretCipher
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Each person's own Gemini API key (BYOK), encrypted with an Android Keystore key that never leaves this phone.
 * Stored per signed-in user, so another family member signing in on the same phone cannot use it.
 * Never logged, synced to Firestore, put in backups (excluded in backup_rules.xml and data_extraction_rules.xml)
 * or sent anywhere except to Google's Gemini API.
 */
object KeyVault {
    private const val ALIAS = "familyhub_ai_key_v1"
    private const val PREFS = "ai_key_vault"

    @Synchronized
    private fun secretKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).also { p ->
        // Legacy slots had no trustworthy owner metadata. Never guess an owner or migrate their contents.
        val legacy = p.all.keys.filter(AccountScope::isLegacySecretSlot)
        if (legacy.isNotEmpty()) p.edit().apply { legacy.forEach { remove(it) } }.apply()
    }

    fun save(ctx: Context, uid: String, apiKey: String) {
        val slot = AccountScope.secretSlot(uid)
        val packed = AccountSecretCipher.encrypt(secretKey(), slot, apiKey.trim())
        prefs(ctx).edit().putString(slot, packed).apply()
    }

    /** The saved key, or null. A key that can no longer be read (for example after a restore) is removed. */
    fun load(ctx: Context, uid: String): String? {
        if (uid.isBlank()) return null
        val slot = AccountScope.secretSlot(uid)
        val packed = prefs(ctx).getString(slot, null) ?: return null
        return try {
            AccountSecretCipher.decrypt(secretKey(), slot, packed)
        } catch (e: Exception) {
            clear(ctx, uid)
            null
        }
    }

    fun clear(ctx: Context, uid: String) {
        if (uid.isNotBlank()) prefs(ctx).edit().remove(AccountScope.secretSlot(uid)).apply()
    }

    /** "AIza…x7Qk" for showing which key is connected without revealing it. */
    fun masked(key: String): String = if (key.length < 10) "••••" else key.take(4) + "…" + key.takeLast(4)
}
