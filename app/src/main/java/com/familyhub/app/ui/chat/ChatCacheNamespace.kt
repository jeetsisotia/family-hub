package com.familyhub.app.ui.chat

import java.security.MessageDigest

/** A storage namespace for one authenticated user's one family chat.
 * Exposes no raw account ID or family ID in filenames.
 */
object ChatCacheNamespace {
    fun folder(uid: String, familyId: String, chatId: String): String {
        require(uid.isNotBlank() && familyId.isNotBlank() && chatId.isNotBlank()) {
            "Authenticated chat scope is required"
        }
        val input = listOf(uid, familyId, chatId).joinToString("\u0000").toByteArray(Charsets.UTF_8)
        val digest = MessageDigest.getInstance("SHA-256").digest(input)
        val chars = "0123456789abcdef"
        return buildString(64) {
            for (byte in digest) {
                val unsigned = byte.toInt() and 255
                append(chars[unsigned ushr 4])
                append(chars[unsigned and 15])
            }
        }
    }
}
