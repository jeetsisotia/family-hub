package com.familyhub.app.ui.money

import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.familyhub.app.money.AutoSmsLogic
import com.familyhub.app.money.SmsAuto
import java.text.DateFormat
import java.util.Date

/** Background bank-SMS tracking: on/off, what it did last, what Android is limiting, and notification choices. */
@Composable
fun AutoSmsSettings(context: Context, uid: String) {
    var auto by remember(uid) { mutableStateOf(SmsAuto.autoAdd(context, uid)) }
    var lock by remember(uid) { mutableStateOf(SmsAuto.lockScreenDetails(context, uid)) }
    var quiet by remember(uid) { mutableStateOf(SmsAuto.quiet(context, uid).let { it.first != it.second }) }
    val kinds = remember(uid) { mutableStateMapOf<String, Boolean>().apply { AutoSmsLogic.KINDS.forEach { put(it, SmsAuto.notifyOn(context, uid, it)) } } }
    val st = SmsAuto.status(context, uid)
    fun open(i: Intent) { runCatching { context.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }
    Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Add new bank SMS automatically", fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)
                Text("Even when the app is closed. Clear messages go to your private Finance; unsure ones wait here for review.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Switch(auto, onCheckedChange = { auto = it; SmsAuto.setAutoAdd(context, uid, it) })
        }
        if (auto) {
            val last = if (st.lastRun == 0L) "Not run yet." else "Last checked " + DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(st.lastRun)) +
                ": " + (AutoSmsLogic.summary(st.lastAdded, st.lastReview).ifBlank { "nothing new" }) + "."
            Text(last, style = MaterialTheme.typography.bodySmall)
            if (st.error.isNotBlank()) Text(st.error, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            if (!SmsAuto.receiveAllowed(context)) Text("Instant capture needs the Receive SMS permission, which wasn't allowed. Checks still run about every 15 minutes.",
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (!SmsAuto.notificationsAllowed(context)) {
                Text("Notifications are off, so you won't be told about new transactions.", style = MaterialTheme.typography.labelSmall)
                TextButton(onClick = { open(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)) }) { Text("Notification settings") }
            }
            if (SmsAuto.batteryRestricted(context)) {
                Text("Some phones (OnePlus and others) pause apps in the background. If new SMS are added late, set this app's battery use to Unrestricted. Android decides; nothing here can override it, and a force-stopped app waits until you open it.",
                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                TextButton(onClick = { open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + context.packageName))) }) { Text("App battery settings") }
            }
            Text("Notify me about", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
            AutoSmsLogic.KINDS.forEach { kind ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(AutoSmsLogic.label(kind), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                    Switch(kinds[kind] != false, onCheckedChange = { kinds[kind] = it; SmsAuto.setNotify(context, uid, kind, it) })
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Show amounts on the lock screen", style = MaterialTheme.typography.bodyMedium)
                    Text("Off: the lock screen only says a transaction was added.", style = MaterialTheme.typography.labelSmall)
                }
                Switch(lock, onCheckedChange = { lock = it; SmsAuto.setLockScreenDetails(context, uid, it) })
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Quiet hours 10 pm – 7 am", style = MaterialTheme.typography.bodyMedium)
                    Text("Transactions are still added; alerts arrive silently.", style = MaterialTheme.typography.labelSmall)
                }
                Switch(quiet, onCheckedChange = { quiet = it; if (it) SmsAuto.setQuiet(context, uid, 22 * 60, 7 * 60) else SmsAuto.setQuiet(context, uid, 0, 0) })
            }
        }
    }
}
