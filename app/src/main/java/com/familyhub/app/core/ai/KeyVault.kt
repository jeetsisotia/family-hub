package com.familyhub.app.core.ai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.core.security.AccountSecretCipher
import android.util.Base64
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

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

    // Older short-hash slots stay on-device without being assigned to the current account.
    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun save(ctx: Context, uid: String, apiKey: String) {
        val slot = AccountScope.secretSlot(uid)
        val packed = AccountSecretCipher.encrypt(secretKey(), slot, apiKey.trim())
        prefs(ctx).edit().putString(slot, packed).apply()
    }

    /** The saved key, or null if missing or unreadable. */
    fun load(ctx: Context, uid: String): String? {
        if (uid.isBlank()) return null
        val slot = AccountScope.secretSlot(uid)
        val packed = prefs(ctx).getString(slot, null) ?: return null
        return try {
            AccountSecretCipher.decrypt(secretKey(), slot, packed)
        } catch (e: Exception) {
            null
        }
    }

    fun clear(ctx: Context, uid: String) {
        if (uid.isNotBlank()) prefs(ctx).edit().remove(AccountScope.secretSlot(uid)).apply()
    }

    /** "AIza…x7Qk" for showing which key is connected without revealing it. */
    fun masked(key: String): String = if (key.length < 10) "••••" else key.take(4) + "…" + key.takeLast(4)
    private fun blobSlot(namespace: String, identifier: String): String {
        require(namespace.isNotBlank() && identifier.isNotBlank())
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(("$namespace:$identifier").toByteArray(Charsets.UTF_8))
        return "blob_" + digest.joinToString("") { "%02x".format(it) }
    }

    fun saveBlob(ctx: Context, namespace: String, identifier: String, value: String) {
        val slot = blobSlot(namespace, identifier)
        prefs(ctx).edit().putString(slot, AccountSecretCipher.encrypt(secretKey(), slot, value)).apply()
    }

    /** Commit before callers remove an older on-device migration source. */
    fun saveBlobDurable(ctx: Context, namespace: String, identifier: String, value: String): Boolean {
        val slot = blobSlot(namespace, identifier)
        return prefs(ctx).edit().putString(slot, AccountSecretCipher.encrypt(secretKey(), slot, value)).commit()
    }

    fun loadBlob(ctx: Context, namespace: String, identifier: String): String? {
        if (namespace.isBlank() || identifier.isBlank()) return null
        val key = blobSlot(namespace, identifier)
        val packed = prefs(ctx).getString(key, null) ?: return null
        if (packed.startsWith("v2:")) return AccountSecretCipher.decrypt(secretKey(), key, packed)
        // Keep data written by earlier builds under the same full-account slot readable.
        val parts = packed.split(":")
        require(parts.size == 2)
        val iv = Base64.decode(parts[0], Base64.NO_WRAP)
        val ct = Base64.decode(parts[1], Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
        return String(cipher.doFinal(ct), Charsets.UTF_8)

    }

    fun clearBlob(ctx: Context, namespace: String, identifier: String) {
        if (namespace.isNotBlank() && identifier.isNotBlank()) {
            prefs(ctx).edit().remove(blobSlot(namespace, identifier)).apply()
        }
    }

    /** A revocation is acknowledged only after the encrypted slot removal reaches persistent storage. */
    fun clearBlobDurable(ctx: Context, namespace: String, identifier: String): Boolean {
        if (namespace.isBlank() || identifier.isBlank()) return false
        return prefs(ctx).edit().remove(blobSlot(namespace, identifier)).commit()
    }

}
