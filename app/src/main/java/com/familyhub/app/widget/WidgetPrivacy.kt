package com.familyhub.app.widget

import com.familyhub.app.core.security.AccountScope

/** Launcher data is usable only for the signed-in account and the active family. */
object WidgetPrivacy {
    fun owner(uid: String): String? = AccountScope.key(uid)
    fun family(id: String): String? = AccountScope.key(id)

    fun canShow(snapshotOwner: String?, snapshotFamily: String?, currentUid: String?): Boolean =
        currentUid?.let(::owner)?.let { it == snapshotOwner && snapshotFamily != null } == true
}
