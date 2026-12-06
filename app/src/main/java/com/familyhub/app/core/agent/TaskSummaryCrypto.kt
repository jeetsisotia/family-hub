package com.familyhub.app.core.agent

import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * The opt-in encrypted task summary for the web task centre. Same format as web/task-summary.mjs:
 * PBKDF2-SHA-256 from a passphrase only the owner knows, AES-256-GCM, additional data bound to the owner's uid.
 * Firebase stores one unreadable blob; task text never leaves the phone in readable form.
 * This file has no Android or JSON dependency so a plain JVM test can prove it matches the web format.
 */
object TaskSummaryCrypto {
    const val VERSION = 1
    const val ITERATIONS = 310000
    const val MAX_PLAIN_BYTES = 200 * 1024
    private val random = SecureRandom()
    private val UID = Regex("[A-Za-z0-9_-]{1,128}")

    /** The stored envelope: version, PBKDF2 rounds, salt, nonce, ciphertext (all Base64 except v and i). */
    data class Envelope(val v: Int, val i: Int, val s: String, val n: String, val c: String)

    fun passphraseProblem(p: String): String? = if (p.length < 10) "Use at least 10 characters." else null

    // Firebase uids are plain letters, digits, - and _; anything else is refused so the bound data always matches the web's.
    private fun aad(uid: String): ByteArray {
        require(UID.matches(uid)) { "Unexpected account id" }
        return "[\"sarah-task-summary\",$VERSION,\"$uid\"]".toByteArray(Charsets.UTF_8)
    }

    private fun key(passphrase: String, salt: ByteArray, iterations: Int): SecretKeySpec {
        val spec = PBEKeySpec(passphrase.toCharArray(), salt, iterations, 256)
        return SecretKeySpec(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded, "AES")
    }

    fun seal(uid: String, passphrase: String, plain: ByteArray, iterations: Int = ITERATIONS): Envelope {
        passphraseProblem(passphrase)?.let { throw IllegalArgumentException(it) }
        require(plain.size <= MAX_PLAIN_BYTES) { "Too many tasks to sync." }
        val salt = ByteArray(16).also(random::nextBytes)
        val iv = ByteArray(12).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.ENCRYPT_MODE, key(passphrase, salt, iterations), GCMParameterSpec(128, iv)); updateAAD(aad(uid))
        }
        val b64 = Base64.getEncoder()
        return Envelope(VERSION, iterations, b64.encodeToString(salt), b64.encodeToString(iv), b64.encodeToString(cipher.doFinal(plain)))
    }

    /** The decrypted bytes, or null for a wrong passphrase, another account, tampering or an unsupported envelope. */
    fun open(uid: String, passphrase: String, e: Envelope): ByteArray? = try {
        if (e.v != VERSION || e.i < 100000 || e.i > 2000000) null else {
            val d = Base64.getDecoder()
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
                init(Cipher.DECRYPT_MODE, key(passphrase, d.decode(e.s), e.i), GCMParameterSpec(128, d.decode(e.n))); updateAAD(aad(uid))
            }
            cipher.doFinal(d.decode(e.c))
        }
    } catch (_: Exception) { null }
}
