package com.familyhub.app.core.platform

import android.content.Context

object Plugins {
    @Suppress("UNUSED_PARAMETER") fun enabled(ctx: Context, id: String): Boolean = true
}
object AuditLog {
    @Suppress("UNUSED_PARAMETER") fun add(ctx: Context, source: String, action: String, details: String) = Unit
}
