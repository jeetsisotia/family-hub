package com.familyhub.app.core.platform

import android.content.Context

/** Puts this phone's app settings back to the defaults. Never touches data, sign-in or connected-app tokens. */
object AppReset {
    private val SETTINGS = listOf("family_hub_ui", "fh_home", "fh_lang", "fh_agent_tasks", "fh_free_data", "fh_brief")

    fun resetSettings(ctx: Context) {
        val c = ctx.applicationContext
        SETTINGS.forEach { runCatching { c.getSharedPreferences(it, Context.MODE_PRIVATE).edit().clear().apply() } }
        com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid?.let { uid ->
            com.familyhub.app.core.connectors.FreeData.clearPlace(c, uid)
            com.familyhub.app.work.MorningBriefWorker.setEnabled(c, uid, false)
        }
        runCatching { com.familyhub.app.core.theme.Palettes.load(c) }
        runCatching { com.familyhub.app.core.theme.DesignPrefs.reset(c); com.familyhub.app.core.theme.Haptics.setEnabled(c, true) }
        runCatching { com.familyhub.app.core.theme.ThemeChoice.set(c, com.familyhub.app.core.theme.ThemeChoice.SYSTEM) }
        runCatching { com.familyhub.app.core.theme.GlassPrefs.setReduceTransparency(c, false) }
        runCatching { com.familyhub.app.core.theme.Lang.init(c) }
        runCatching { com.familyhub.app.ui.home.Space.set(c, true) }
    }
}
