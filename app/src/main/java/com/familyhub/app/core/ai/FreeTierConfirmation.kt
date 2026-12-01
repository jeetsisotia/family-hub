package com.familyhub.app.core.ai

import java.security.MessageDigest

/** A person's account-configuration statement, not a provider billing check or a spending guarantee. */
object FreeTierConfirmation {
    private const val VERSION = "free-account-v1"

    fun fingerprint(uid: String, provider: String, key: String): String {
        require(uid.isNotBlank() && provider.isNotBlank() && key.isNotBlank())
        // Length-prefix each component so the statement belongs to exactly this account, provider and key.
        val value = listOf(VERSION, uid, provider, key).joinToString("") { "${it.length}:$it" }
        return MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    fun statement(provider: String): String = when (provider) {
        "gemini" -> "I confirm this saved key's Gemini project uses the Free tier and has billing disabled."
        "groq" -> "I confirm this saved key belongs to a Groq Free tier organization with no paid usage enabled."
        "openrouter" -> "I confirm this saved key uses a free, unbilled OpenRouter account with no paid default plugins or provider BYOK credentials."
        else -> "This provider is unavailable in free-only mode."
    }

    const val EXPLANATION = "This records your account configuration; the app cannot verify provider billing or guarantee a zero bill. Turn it off before enabling billing or paid account features. Local assistance remains available."
}
