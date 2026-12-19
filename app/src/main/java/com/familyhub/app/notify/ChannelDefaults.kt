package com.familyhub.app.notify

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.provider.Settings
import com.familyhub.app.notify.policy.Alert
import com.familyhub.app.notify.policy.Category
import com.familyhub.app.notify.policy.NotificationPolicy

/** Only new channels receive defaults. Android keeps all choices on previously registered IDs. */
internal fun NotificationManager.registerIfAbsent(channel: NotificationChannel, category: Category?) {
    if (getNotificationChannel(channel.id) != null) return
    // The ongoing call service has no actionable alert. Ringing uses its own channel.
    val alert = category?.let { NotificationPolicy.defaultAlert(it) } ?: Alert.SILENT
    val ring = category == Category.INCOMING_CALL
    val attributes = AudioAttributes.Builder()
        .setUsage(if (ring) AudioAttributes.USAGE_NOTIFICATION_RINGTONE else AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
    val tone = if (ring) Settings.System.DEFAULT_RINGTONE_URI else Settings.System.DEFAULT_NOTIFICATION_URI
    channel.setSound(if (alert == Alert.SOUND_AND_VIBRATE || alert == Alert.SOUND_ONLY) tone else null, attributes)
    channel.enableVibration(alert == Alert.SOUND_AND_VIBRATE || alert == Alert.VIBRATE_ONLY)
    if (category?.sensitive == true) channel.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
    createNotificationChannel(channel)
}
