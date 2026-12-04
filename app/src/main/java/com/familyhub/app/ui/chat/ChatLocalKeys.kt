package com.familyhub.app.ui.chat

/** Explicit family/chat identity for local-only message and conversation UI state. */
object ChatLocalKeys {
    fun conversation(familyId: String, chatId: String): String {
        require(familyId.isNotBlank() && chatId.isNotBlank())
        return "${familyId.length}:${familyId}${chatId.length}:${chatId}"
    }
    fun message(familyId: String, chatId: String, messageId: String): String {
        require(messageId.isNotBlank())
        return conversation(familyId, chatId) + "${messageId.length}:${messageId}"
    }
}
