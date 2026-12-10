package com.familyhub.app.ui.modules

/** Same shape as the app's AlertItem, so the Home brief can be tested without the whole UI. */
data class AlertItem(val title: String, val label: String, val dateMillis: Long, val route: String, val overdue: Boolean)
