package com.familyhub.app.core.security

import java.security.MessageDigest
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Stable account identifiers. Raw UIDs and 32-bit String.hashCode values are never storage slots. */
object AccountScope {
    fun key(identifier: String): String? {
        if (identifier.isBlank()) return null
        return MessageDigest.getInstance("SHA-256").digest(identifier.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    /** Storage access for a caller that captured its expected Firebase UID before asynchronous work. */
    fun activeKey(expectedUid: String?, signedInUid: String?): String? =
        expectedUid?.takeIf { it == signedInUid }?.let(::key)

    fun secretSlot(identifier: String): String = "key_v2_" + requireNotNull(key(identifier))
    fun isLegacySecretSlot(slot: String): Boolean = slot.startsWith("k_")
}

/** AES-GCM binds each value to its complete slot as additional authenticated data. */
object AccountSecretCipher {
    fun encrypt(key: SecretKey, slot: String, value: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD(slot.toByteArray(Charsets.UTF_8))
        val ciphertext = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        return "v2:" + Base64.getEncoder().encodeToString(cipher.iv) + ":" + Base64.getEncoder().encodeToString(ciphertext)
    }

    fun decrypt(key: SecretKey, slot: String, packed: String): String {
        val parts = packed.split(':')
        require(parts.size == 3 && parts[0] == "v2") { "Unsupported secret format" }
        val iv = Base64.getDecoder().decode(parts[1])
        val ciphertext = Base64.getDecoder().decode(parts[2])
        require(iv.size == 12 && ciphertext.size >= 16) { "Invalid encrypted secret" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(slot.toByteArray(Charsets.UTF_8))
        return String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    }
}
