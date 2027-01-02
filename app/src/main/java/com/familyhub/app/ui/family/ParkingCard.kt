package com.familyhub.app.ui.family

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.CancellationSignal
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.familyhub.app.core.security.AccountScope
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.GlassInputField
import com.familyhub.app.family.Parking
import kotlinx.coroutines.delay

/** On this phone only, one place for each account; not in the phone's backup (see backup_rules.xml). */
private class ParkingStore(ctx: Context, uid: String) {
    private val prefs = ctx.applicationContext.getSharedPreferences("parking", Context.MODE_PRIVATE)
    private val slot = AccountScope.key(uid)
    fun read(): Parking.Spot? = slot?.let { Parking.decode(prefs.getString(it, null)) }
    /** True only when it is really written. */
    fun write(s: Parking.Spot?): Boolean = slot != null && prefs.edit().let { e -> if (s == null) e.remove(slot) else e.putString(slot, Parking.encode(s)) }.commit()
}

private fun granted(ctx: Context) = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION).any { ctx.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

/** Where the vehicle stands: kept with one tap, found again in the maps app. The position is read once, on the tap. */
@Composable
internal fun ParkingCard(uid: String) {
    val context = LocalContext.current
    val store = remember(uid) { ParkingStore(context, uid) }
    var spot by remember(uid) { mutableStateOf(store.read()) }
    var note by remember(uid) { mutableStateOf("") }
    var busy by remember(uid) { mutableStateOf(false) }
    var message by remember(uid) { mutableStateOf<String?>(null) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { delay(30_000); now = System.currentTimeMillis() } }
    val signal = remember(uid) { CancellationSignal() }
    DisposableEffect(signal) { onDispose { signal.cancel() } }

    fun keep(lat: Double?, lng: Double?, accuracy: Double?, why: String?) {
        busy = false
        val s = Parking.spot(System.currentTimeMillis(), note, lat, lng, accuracy)
        now = System.currentTimeMillis()
        message = when {
            s == null -> "$why Write the level or a landmark, then tap again."
            !store.write(s) -> "This could not be kept on the phone. Try again."
            else -> { spot = s; note = ""; if (s.placed) null else why }
        }
    }
    @SuppressLint("MissingPermission")   // asked for just before
    fun locate() {
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val fine = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val provider = listOfNotNull(LocationManager.GPS_PROVIDER.takeIf { fine }, LocationManager.NETWORK_PROVIDER).firstOrNull { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) }
        if (provider == null) { keep(null, null, null, "Location is turned off on this phone."); return }
        busy = true; message = null
        try {
            LocationManagerCompat.getCurrentLocation(lm, provider, signal, ContextCompat.getMainExecutor(context)) { p ->
                if (!signal.isCanceled) keep(p?.latitude, p?.longitude, p?.takeIf { it.hasAccuracy() }?.accuracy?.toDouble(), "The phone found no position here.")
            }
        } catch (_: SecurityException) { keep(null, null, null, "SARAH may not use the location.") }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { if (granted(context)) locate() else keep(null, null, null, "SARAH may not use the location.") }

    GlassCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val s = spot
            Text("Where I parked", fontWeight = FontWeight.SemiBold)
            if (s == null) {
                GlassInputField(note, { note = it.take(Parking.MAX_NOTE) }, label = { Text("Level, pillar or landmark (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                TextButton(enabled = !busy, onClick = {
                    if (granted(context)) locate() else ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                }) { Text(if (busy) "Finding the position…" else "I parked here") }
            } else {
                Text("Parked ${Parking.since(s.at, now)}")
                if (s.note.isNotEmpty()) Text(s.note, style = MaterialTheme.typography.titleMedium)
                Text(Parking.nearText(s), style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (s.placed) TextButton(onClick = {
                        val at = "${s.lat},${s.lng}"
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:$at?q=$at(" + Uri.encode("Parked here") + ")"))) }
                            .onFailure { Toast.makeText(context, "No maps app found.", Toast.LENGTH_SHORT).show() }
                    }) { Text("Show on map") }
                    TextButton(onClick = { if (store.write(null)) { spot = null; message = null } else message = "This could not be changed on the phone. Try again." }) { Text("I found it, forget it") }
                }
            }
            message?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            Text("Kept on this phone only. Your location is read once, when you tap.", style = MaterialTheme.typography.labelSmall)
        }
    }
}
