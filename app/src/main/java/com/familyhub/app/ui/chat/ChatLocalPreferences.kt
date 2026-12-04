package com.familyhub.app.ui.chat

import android.content.Context
import android.content.SharedPreferences

/** Account-private chat preferences; never read the legacy unscoped file. */
object ChatLocalPreferences {
    fun forUid(context: Context, uid: String): SharedPreferences {
        val name = if (uid.isBlank()) "family_hub_chat_signed_out" else
            "family_hub_chat_" + ChatCacheNamespace.folder(uid, "chat-preferences", "v2")
        return context.applicationContext.getSharedPreferences(name, Context.MODE_PRIVATE)
    }
}
