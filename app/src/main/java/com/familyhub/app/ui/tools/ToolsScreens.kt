package com.familyhub.app.ui.tools

import android.Manifest
import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.pdf.PdfDocument
import android.hardware.ConsumerIrManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.AlarmClock
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar
import kotlinx.coroutines.delay
import java.io.File
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class ToolDef(val id: String, val title: String, val icon: ImageVector, val about: String)

val TOOLS: List<ToolDef> = listOf(
    ToolDef("calculator", "Calculator", Icons.Outlined.Calculate, "Basic and scientific"),
    ToolDef("converter", "Converter", Icons.Outlined.SwapHoriz, "Units and currency"),
    ToolDef("stopwatch", "Stopwatch", Icons.Outlined.Timer, "With laps"),
    ToolDef("timer", "Timer", Icons.Outlined.HourglassBottom, "Countdown"),
    ToolDef("alarm", "Alarm", Icons.Outlined.Alarm, "Set in your clock app"),
    ToolDef("world_clock", "World clock", Icons.Outlined.Public, "Times around the world"),
    ToolDef("compass", "Compass", Icons.Outlined.Explore, "Needs a compass sensor"),
    ToolDef("torch", "Torch", Icons.Outlined.FlashlightOn, "Camera flash"),
    ToolDef("qr", "QR codes", Icons.Outlined.QrCodeScanner, "Scan or make one"),
    ToolDef("scanner", "Document scanner", Icons.Outlined.DocumentScanner, "Photos to PDF"),
    ToolDef("recorder", "Voice notes", Icons.Outlined.Mic, "Record and play back"),
    ToolDef("translate", "Translator", Icons.Outlined.Translate, "Google Translate"),
    ToolDef("weather", "Weather", Icons.Outlined.WbSunny, "Forecast on the web"),
    ToolDef("device", "Device info", Icons.Outlined.PhoneAndroid, "Battery, storage, hardware"),
    ToolDef("network", "Network info", Icons.Outlined.Wifi, "Connection details"),
    ToolDef("files", "SARAH AI files", Icons.Outlined.Folder, "Recordings, scans, downloads"),
    ToolDef("smart_home", "Smart home & remote", Icons.Outlined.Home, "What this phone supports")
)

@Composable
fun ToolsHubScreen(env: AppEnv) {
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Tools", env.onBack)
        LazyVerticalGrid(GridCells.Adaptive(150.dp), contentPadding = PaddingValues(16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(TOOLS, key = { it.id }) { t ->
                GlassCard(onClick = { env.navigate("tool:" + t.id) }) {
                    Column(Modifier.padding(14.dp).fillMaxWidth()) {
                        Icon(t.icon, null)
                        Text(t.title, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp))
                        Text(t.about, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable
fun ToolScreen(env: AppEnv, id: String) {
    val def = TOOLS.firstOrNull { it.id == id }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar(def?.title ?: "Tool", env.onBack)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            when (id) {
                "calculator" -> Calculator()
                "converter" -> Converter()
                "stopwatch" -> Stopwatch()
                "timer" -> CountdownTimer()
                "alarm" -> AlarmTool(env)
                "world_clock" -> WorldClock()
                "compass" -> Compass()
                "torch" -> Torch()
                "qr" -> QrTool()
                "scanner" -> DocScanner()
                "recorder" -> Recorder()
                "translate" -> Translator(env)
                "weather" -> Weather(env)
                "device" -> DeviceInfo()
                "network" -> NetworkInfo()
                "files" -> FilesTool()
                "smart_home" -> SmartHome(env)
                else -> Text("Unknown tool")
            }
        }
    }
}

private fun toolDir(ctx: Context, sub: String) = File(ctx.filesDir, "tools/$sub").apply { mkdirs() }

private fun share(ctx: Context, f: File, mime: String) {
    val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".fileprovider", f)
    ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share"))
}

private fun openFile(ctx: Context, f: File, mime: String) {
    val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".fileprovider", f)
    try { ctx.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)) }
    catch (e: ActivityNotFoundException) { Toast.makeText(ctx, "No app can open this", Toast.LENGTH_SHORT).show() }
}

// ---------- Calculator ----------

@Composable
private fun Calculator() {
    var expr by remember { mutableStateOf("") }
    var result by remember { mutableStateOf("") }
    var sci by remember { mutableStateOf(false) }
    var rad by remember { mutableStateOf(false) }
    val history = remember { mutableStateListOf<String>() }
    fun press(k: String) {
        when (k) {
            "C" -> { expr = ""; result = "" }
            "⌫" -> expr = expr.dropLast(1)
            "=" -> runCatching { ToolMath.format(ToolMath.eval(expr, rad)) }.fold(
                { r -> history.add(0, "$expr = $r"); expr = r; result = "" },
                { e -> result = e.message ?: "Error" })
            "sin", "cos", "tan", "ln", "log", "√", "asin", "acos", "atan", "abs" -> expr += "$k("
            else -> expr += k
        }
        if (k != "=" && k != "C") result = runCatching { ToolMath.format(ToolMath.eval(expr, rad)) }.getOrDefault("")
    }
    Text(expr.ifBlank { "0" }, Modifier.fillMaxWidth(), textAlign = TextAlign.End, fontSize = 36.sp, fontFamily = FontFamily.Monospace)
    Text(result, Modifier.fillMaxWidth(), textAlign = TextAlign.End, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Row(verticalAlignment = Alignment.CenterVertically) {
        FilterChip(sci, { sci = !sci }, label = { Text("Scientific") })
        Spacer(Modifier.width(8.dp))
        if (sci) FilterChip(rad, { rad = !rad }, label = { Text(if (rad) "Radians" else "Degrees") })
    }
    val rows = (if (sci) listOf(listOf("sin", "cos", "tan", "^"), listOf("asin", "acos", "atan", "!"), listOf("ln", "log", "√", "π"), listOf("e", "abs", "(", ")")) else emptyList()) +
        listOf(listOf("C", "⌫", "%", "÷"), listOf("7", "8", "9", "×"), listOf("4", "5", "6", "−"), listOf("1", "2", "3", "+"), listOf("(", "0", ".", "="))
    rows.forEach { r ->
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            r.forEach { k ->
                val main = k == "="
                if (main) Button(onClick = { press(k) }, Modifier.weight(1f).height(56.dp)) { Text(k, fontSize = 20.sp) }
                else FilledTonalButton(onClick = { press(k) }, Modifier.weight(1f).height(56.dp)) { Text(k, fontSize = 18.sp) }
            }
        }
    }
    history.take(10).forEach { Text(it, style = MaterialTheme.typography.bodySmall, modifier = Modifier.clickable { expr = it.substringAfter("= ") }) }
}

// ---------- Converter ----------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Converter() {
    val ctx = LocalContext.current
    var cat by remember { mutableStateOf("Length") }
    val units = ToolMath.UNITS[cat] ?: ToolMath.UNITS.getValue("Length")
    var from by remember(cat) { mutableStateOf(units[0].name) }
    var to by remember(cat) { mutableStateOf(units[1].name) }
    var value by remember { mutableStateOf("1") }
    androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        items((ToolMath.UNITS.keys + "Currency").toList()) { c -> FilterChip(cat == c, { cat = c }, label = { Text(c) }) }
    }
    OutlinedTextField(value, { value = it }, Modifier.fillMaxWidth(), label = { Text("Value") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
    if (cat == "Currency") {
        val prefs = ctx.getSharedPreferences("fh_tools", Context.MODE_PRIVATE)
        var code by remember { mutableStateOf(prefs.getString("cur_code", "USD") ?: "USD") }
        var rate by remember { mutableStateOf(prefs.getString("cur_rate", "") ?: "") }
        OutlinedTextField(code, { code = it.uppercase().take(3) }, Modifier.fillMaxWidth(), label = { Text("Currency code") }, singleLine = true)
        OutlinedTextField(rate, { rate = it; prefs.edit().putString("cur_rate", it).putString("cur_code", code).apply() }, Modifier.fillMaxWidth(),
            label = { Text("₹ for 1 $code (today's rate, typed by you)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
        val v = value.toDoubleOrNull(); val r = rate.toDoubleOrNull()
        if (v != null && r != null && r > 0) {
            Text("$value $code = ₹" + ToolMath.format(Math.round(ToolMath.currency(v, r) * 100) / 100.0), style = MaterialTheme.typography.headlineSmall)
            Text("₹$value = " + ToolMath.format(Math.round(v / r * 10000) / 10000.0) + " $code", style = MaterialTheme.typography.titleMedium)
        }
        Text("SARAH AI has no live exchange-rate feed. Check today's rate with your bank or a search.", style = MaterialTheme.typography.bodySmall)
        TextButton(onClick = { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/search?q=" + URLEncoder.encode("$code to INR", "UTF-8"))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }) { Text("Look up today's rate") }
        return
    }
    @Composable fun pick(label: String, cur: String, set: (String) -> Unit) {
        var open by remember { mutableStateOf(false) }
        Box { OutlinedButton(onClick = { open = true }) { Text("$label: $cur") }
            DropdownMenu(open, { open = false }) { units.forEach { u -> DropdownMenuItem(text = { Text(u.name) }, onClick = { set(u.name); open = false }) } } }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        pick("From", from) { from = it }
        IconButton(onClick = { val f = from; from = to; to = f }) { Icon(Icons.Outlined.SwapHoriz, "Swap") }
        pick("To", to) { to = it }
    }
    val amount = value.toDoubleOrNull()?.takeIf { it.isFinite() }
    val converted = amount?.let { ToolMath.convert(cat, it, from, to) }
    val result = when {
        converted == null -> "Type a finite number"
        !converted.isFinite() -> "Result is outside the supported range"
        else -> "$value $from = " + ToolMath.format(converted) + " $to"
    }
    Text(result, style = MaterialTheme.typography.headlineSmall)
}

// ---------- Stopwatch and timer ----------

@Composable
private fun Stopwatch() {
    var running by remember { mutableStateOf(false) }
    var base by remember { mutableLongStateOf(0L) }
    var elapsed by remember { mutableLongStateOf(0L) }
    val laps = remember { mutableStateListOf<Long>() }
    LaunchedEffect(running) { while (running) { elapsed = System.currentTimeMillis() - base; delay(50) } }
    Text(ToolMath.clock(elapsed) + "." + ((elapsed % 1000) / 100), Modifier.fillMaxWidth(), textAlign = TextAlign.Center, fontSize = 56.sp, fontFamily = FontFamily.Monospace)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(onClick = { if (running) running = false else { base = System.currentTimeMillis() - elapsed; running = true } }, Modifier.weight(1f)) { Text(if (running) "Stop" else "Start") }
        OutlinedButton(onClick = { if (running) laps.add(0, elapsed) else { elapsed = 0; laps.clear() } }, Modifier.weight(1f)) { Text(if (running) "Lap" else "Reset") }
    }
    laps.forEachIndexed { i, l -> Text("Lap ${laps.size - i}: " + ToolMath.clock(l) + "." + ((l % 1000) / 100)) }
}

@Composable
private fun CountdownTimer() {
    val ctx = LocalContext.current
    var minutes by remember { mutableStateOf("5") }
    var left by remember { mutableLongStateOf(0L) }
    var running by remember { mutableStateOf(false) }
    LaunchedEffect(running) {
        while (running && left > 0) { delay(1000); left -= 1000 }
        if (running && left <= 0) { running = false; runCatching { android.media.ToneGenerator(android.media.AudioManager.STREAM_ALARM, 100).startTone(android.media.ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 2000) } }
    }
    Text(ToolMath.clock(left), Modifier.fillMaxWidth(), textAlign = TextAlign.Center, fontSize = 56.sp, fontFamily = FontFamily.Monospace)
    OutlinedTextField(minutes, { minutes = it }, Modifier.fillMaxWidth(), label = { Text("Minutes") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(onClick = { if (running) running = false else { if (left <= 0) left = ((minutes.toDoubleOrNull() ?: 0.0) * 60_000).toLong(); running = left > 0 } }, Modifier.weight(1f)) { Text(if (running) "Pause" else "Start") }
        OutlinedButton(onClick = { running = false; left = 0 }, Modifier.weight(1f)) { Text("Reset") }
    }
    Text("This timer runs while this screen is open. For one that rings with the phone locked, use the clock app:", style = MaterialTheme.typography.bodySmall)
    OutlinedButton(onClick = {
        val secs = ((minutes.toDoubleOrNull() ?: 0.0) * 60).toInt()
        try { ctx.startActivity(Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, secs).putExtra(AlarmClock.EXTRA_SKIP_UI, false).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        catch (e: ActivityNotFoundException) { Toast.makeText(ctx, "No clock app found", Toast.LENGTH_SHORT).show() }
    }) { Text("Set in clock app") }
}

@Composable
private fun AlarmTool(env: AppEnv) {
    val ctx = LocalContext.current
    var h by remember { mutableStateOf("7") }
    var m by remember { mutableStateOf("00") }
    var label by remember { mutableStateOf("") }
    Text("Alarms are set in your phone's clock app, so they ring even if SARAH AI is closed.")
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(h, { h = it.take(2) }, Modifier.weight(1f), label = { Text("Hour (0–23)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
        OutlinedTextField(m, { m = it.take(2) }, Modifier.weight(1f), label = { Text("Minute") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
    }
    OutlinedTextField(label, { label = it }, Modifier.fillMaxWidth(), label = { Text("Label") }, singleLine = true)
    Button(enabled = (h.toIntOrNull() ?: -1) in 0..23 && (m.toIntOrNull() ?: -1) in 0..59, onClick = {
        try { ctx.startActivity(Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, h.toInt()).putExtra(AlarmClock.EXTRA_MINUTES, m.toInt())
            .putExtra(AlarmClock.EXTRA_MESSAGE, label.ifBlank { "SARAH AI" }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        catch (e: Exception) { Toast.makeText(ctx, "No clock app found", Toast.LENGTH_SHORT).show() }
    }, modifier = Modifier.fillMaxWidth()) { Text("Set alarm") }
    OutlinedButton(onClick = { env.navigate("reminders") }, modifier = Modifier.fillMaxWidth()) { Text("SARAH AI reminders instead") }
}

private val ZONES = listOf("Asia/Kolkata" to "India", "Asia/Dubai" to "Dubai", "Europe/London" to "London", "Europe/Berlin" to "Berlin", "America/New_York" to "New York",
    "America/Los_Angeles" to "San Francisco", "Asia/Singapore" to "Singapore", "Asia/Tokyo" to "Tokyo", "Australia/Sydney" to "Sydney", "America/Toronto" to "Toronto")

@Composable
private fun WorldClock() {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { delay(1000); now = System.currentTimeMillis() } }
    ZONES.forEach { (z, n) ->
        val f = remember(z) { SimpleDateFormat("EEE h:mm:ss a", Locale.getDefault()).apply { timeZone = TimeZone.getTimeZone(z) } }
        val off = TimeZone.getTimeZone(z).getOffset(now) / 60000
        ListItem(headlineContent = { Text(n) }, supportingContent = { Text("UTC" + (if (off >= 0) "+" else "−") + "%d:%02d".format(Math.abs(off) / 60, Math.abs(off) % 60)) },
            trailingContent = { Text(f.format(Date(now)), fontWeight = FontWeight.SemiBold) })
    }
}

// ---------- Sensors ----------

@Composable
private fun Compass() {
    val ctx = LocalContext.current
    val sm = remember { ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager }
    val sensor = remember { sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) }
    var azimuth by remember { mutableFloatStateOf(0f) }
    if (sensor == null) { Text("This phone has no compass sensor, so the compass can't work here."); return }
    DisposableEffect(Unit) {
        val l = object : SensorEventListener {
            override fun onSensorChanged(e: SensorEvent) {
                val r = FloatArray(9); SensorManager.getRotationMatrixFromVector(r, e.values)
                val o = FloatArray(3); SensorManager.getOrientation(r, o)
                azimuth = ((Math.toDegrees(o[0].toDouble()) + 360) % 360).toFloat()
            }
            override fun onAccuracyChanged(s: Sensor?, a: Int) {}
        }
        sm.registerListener(l, sensor, SensorManager.SENSOR_DELAY_UI)
        onDispose { sm.unregisterListener(l) }
    }
    val dirs = listOf("N", "NE", "E", "SE", "S", "SW", "W", "NW")
    Text("${azimuth.toInt()}° " + dirs[((azimuth + 22.5f) / 45f).toInt() % 8], Modifier.fillMaxWidth(), textAlign = TextAlign.Center, fontSize = 44.sp, fontWeight = FontWeight.Bold)
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Navigation, "Points north", Modifier.size(200.dp).rotate(-azimuth)) }
    Text("Hold the phone flat, away from metal and magnets. Move it in a figure 8 if it seems wrong.", style = MaterialTheme.typography.bodySmall)
}

@Composable
private fun Torch() {
    val ctx = LocalContext.current
    val cm = remember { ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager }
    val id = remember { runCatching { cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true } }.getOrNull() }
    var on by remember { mutableStateOf(false) }
    DisposableEffect(Unit) { onDispose { if (id != null) runCatching { cm.setTorchMode(id, false) } } }
    if (id == null) { Text("This phone has no camera flash, so the torch can't work here."); return }
    Button(onClick = {
        runCatching { cm.setTorchMode(id, !on); on = !on }.onFailure { Toast.makeText(ctx, "The camera is busy in another app", Toast.LENGTH_SHORT).show() }
    }, Modifier.fillMaxWidth().height(120.dp)) { Icon(if (on) Icons.Outlined.FlashlightOff else Icons.Outlined.FlashlightOn, null); Spacer(Modifier.width(8.dp)); Text(if (on) "Turn off" else "Turn on", fontSize = 22.sp) }
    Text("The torch turns off when you leave this screen.", style = MaterialTheme.typography.bodySmall)
}

// ---------- QR ----------

private fun decodeQr(b: Bitmap): String? = runCatching {
    val w = b.width; val h = b.height; val px = IntArray(w * h); b.getPixels(px, 0, w, 0, 0, w, h)
    val src = com.google.zxing.RGBLuminanceSource(w, h, px)
    com.google.zxing.MultiFormatReader().decode(com.google.zxing.BinaryBitmap(com.google.zxing.common.HybridBinarizer(src)),
        mapOf(com.google.zxing.DecodeHintType.TRY_HARDER to true)).text
}.getOrNull()

private fun makeQr(text: String, size: Int = 600): Bitmap {
    val m = com.google.zxing.qrcode.QRCodeWriter().encode(text, com.google.zxing.BarcodeFormat.QR_CODE, size, size)
    val b = Bitmap.createBitmap(size, size, Bitmap.Config.RGB_565)
    for (x in 0 until size) for (y in 0 until size) b.setPixel(x, y, if (m[x, y]) android.graphics.Color.BLACK else android.graphics.Color.WHITE)
    return b
}

@Composable
private fun QrTool() {
    val ctx = LocalContext.current
    var result by remember { mutableStateOf<String?>(null) }
    var make by remember { mutableStateOf("") }
    val shot = rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { b -> result = b?.let { decodeQr(it) } ?: "No QR code found. Try closer, with more light." }
    val perm = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) shot.launch(null) else Toast.makeText(ctx, "Camera permission is needed to scan", Toast.LENGTH_SHORT).show() }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) result = runCatching { ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } }.getOrNull()?.let { decodeQr(it) } ?: "No QR code found in that picture."
    }
    Text("Scan", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(onClick = {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) shot.launch(null) else perm.launch(Manifest.permission.CAMERA)
        }, Modifier.weight(1f)) { Text("Take a photo") }
        OutlinedButton(onClick = { pick.launch("image/*") }, Modifier.weight(1f)) { Text("From a picture") }
    }
    result?.let { r ->
        GlassCard { Column(Modifier.padding(14.dp)) {
            Text(r, style = MaterialTheme.typography.bodyLarge)
            Row {
                TextButton(onClick = { (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("QR", r)) }) { Text("Copy") }
                if (QrHandoff.canOpenWeb(r)) TextButton(onClick = {
                    runCatching {
                        ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(r).normalizeScheme())
                            .addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    }.onFailure { Toast.makeText(ctx, "No app could open this link", Toast.LENGTH_SHORT).show() }
                }) { Text("Open link") }
            }
            if (r.startsWith("upi:")) Text("This is a UPI payment code. Pay from your UPI app, where you check the payee and amount.", style = MaterialTheme.typography.bodySmall)
        } }
    }
    Text("Make a QR code", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
    OutlinedTextField(make, { make = it }, Modifier.fillMaxWidth(), label = { Text("Text, link or Wi-Fi details") })
    if (make.isNotBlank()) {
        val bmp = remember(make) { runCatching { makeQr(make) }.getOrNull() }
        bmp?.let { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { Image(it.asImageBitmap(), "QR code", Modifier.size(240.dp)) } }
    }
}

// ---------- Document scanner ----------

@Composable
private fun DocScanner() {
    val ctx = LocalContext.current
    val pages = remember { mutableStateListOf<File>() }
    var pending by remember { mutableStateOf<File?>(null) }
    var name by remember { mutableStateOf("Scan " + SimpleDateFormat("d MMM HH.mm", Locale.getDefault()).format(Date())) }
    val take = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> pending?.let { if (ok && it.length() > 0) pages.add(it) else it.delete() }; pending = null }
    fun shoot() {
        val f = File(toolDir(ctx, "scans/pages"), "p${System.currentTimeMillis()}.jpg")
        pending = f
        take.launch(FileProvider.getUriForFile(ctx, ctx.packageName + ".fileprovider", f))
    }
    val perm = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) shoot() else Toast.makeText(ctx, "Camera permission is needed", Toast.LENGTH_SHORT).show() }
    Text("Photograph each page on a flat, well-lit surface. The pages become one PDF.")
    Button(onClick = { if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) shoot() else perm.launch(Manifest.permission.CAMERA) },
        Modifier.fillMaxWidth()) { Icon(Icons.Outlined.PhotoCamera, null); Spacer(Modifier.width(6.dp)); Text(if (pages.isEmpty()) "Photograph first page" else "Add page ${pages.size + 1}") }
    pages.forEachIndexed { i, f -> Row(verticalAlignment = Alignment.CenterVertically) { Text("Page ${i + 1}", Modifier.weight(1f)); TextButton(onClick = { pages.remove(f); f.delete() }) { Text("Remove") } } }
    if (pages.isNotEmpty()) {
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("File name") }, singleLine = true)
        Button(onClick = {
            val out = File(toolDir(ctx, "scans"), name.replace(Regex("[^\\w .-]"), "_") + ".pdf")
            runCatching {
                val doc = PdfDocument()
                pages.forEachIndexed { i, f ->
                    val opts = BitmapFactory.Options().apply { inSampleSize = 2 }
                    val b = BitmapFactory.decodeFile(f.path, opts) ?: return@forEachIndexed
                    val pw = 595; val ph = (595f * b.height / b.width).toInt()
                    val page = doc.startPage(PdfDocument.PageInfo.Builder(pw, ph, i + 1).create())
                    page.canvas.drawBitmap(b, null, android.graphics.Rect(0, 0, pw, ph), null)
                    doc.finishPage(page)
                }
                out.outputStream().use { doc.writeTo(it) }; doc.close()
                pages.forEach { it.delete() }; pages.clear()
                share(ctx, out, "application/pdf")
            }.onFailure { Toast.makeText(ctx, "Could not make the PDF: ${it.message}", Toast.LENGTH_LONG).show() }
        }, Modifier.fillMaxWidth()) { Text("Save PDF and share") }
    }
    Text("Saved scans are in Tools → SARAH AI files. To keep one with your records, add it in Documents.", style = MaterialTheme.typography.bodySmall)
}

// ---------- Voice notes ----------

@Composable
private fun Recorder() {
    val ctx = LocalContext.current
    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var current by remember { mutableStateOf<File?>(null) }
    var started by remember { mutableLongStateOf(0L) }
    var now by remember { mutableLongStateOf(0L) }
    var files by remember { mutableStateOf(toolDir(ctx, "voice").listFiles()?.sortedByDescending { it.lastModified() }.orEmpty()) }
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    var playing by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(recorder) { while (recorder != null) { now = System.currentTimeMillis(); delay(500) } }
    DisposableEffect(Unit) { onDispose { runCatching { recorder?.stop() }; recorder?.release(); player?.release() } }
    fun start() {
        val f = File(toolDir(ctx, "voice"), "Voice " + SimpleDateFormat("yyyy-MM-dd HH.mm.ss", Locale.US).format(Date()) + ".m4a")
        @Suppress("DEPRECATION")
        val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(ctx) else MediaRecorder()
        try {
            r.setAudioSource(MediaRecorder.AudioSource.MIC); r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC); r.setAudioEncodingBitRate(96_000); r.setAudioSamplingRate(44_100)
            r.setOutputFile(f.path); r.prepare(); r.start()
            recorder = r; current = f; started = System.currentTimeMillis()
        } catch (e: Exception) { r.release(); Toast.makeText(ctx, "Could not record: ${e.message}", Toast.LENGTH_LONG).show() }
    }
    val perm = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) start() else Toast.makeText(ctx, "Microphone permission is needed", Toast.LENGTH_SHORT).show() }
    if (recorder == null) Button(onClick = {
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) start() else perm.launch(Manifest.permission.RECORD_AUDIO)
    }, Modifier.fillMaxWidth().height(64.dp)) { Icon(Icons.Outlined.Mic, null); Spacer(Modifier.width(6.dp)); Text("Record") }
    else Button(onClick = {
        runCatching { recorder?.stop() }; recorder?.release(); recorder = null
        files = toolDir(ctx, "voice").listFiles()?.sortedByDescending { it.lastModified() }.orEmpty()
    }, Modifier.fillMaxWidth().height(64.dp), colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)) {
        Icon(Icons.Outlined.Stop, null); Spacer(Modifier.width(6.dp)); Text("Stop  " + ToolMath.clock(now - started))
    }
    Text("Recordings stay on this phone. Share one to keep it elsewhere.", style = MaterialTheme.typography.bodySmall)
    files.forEach { f ->
        ListItem(headlineContent = { Text(f.nameWithoutExtension) }, supportingContent = { Text("${f.length() / 1024} KB") },
            trailingContent = { Row {
                IconButton(onClick = {
                    player?.release(); player = null
                    if (playing == f.path) { playing = null } else {
                        player = MediaPlayer().apply { setDataSource(f.path); prepare(); start(); setOnCompletionListener { playing = null } }; playing = f.path
                    }
                }) { Icon(if (playing == f.path) Icons.Outlined.Stop else Icons.Outlined.PlayArrow, "Play") }
                IconButton(onClick = { share(ctx, f, "audio/mp4") }) { Icon(Icons.Outlined.Share, "Share") }
                IconButton(onClick = { f.delete(); files = files - f }) { Icon(Icons.Outlined.Delete, "Delete") }
            } })
    }
}

// ---------- Web helpers ----------

@Composable
private fun Translator(env: AppEnv) {
    var text by remember { mutableStateOf("") }
    var lang by remember { mutableStateOf("hi") }
    val langs = listOf("hi" to "Hindi", "en" to "English", "bn" to "Bengali", "ta" to "Tamil", "te" to "Telugu", "mr" to "Marathi", "gu" to "Gujarati", "kn" to "Kannada", "ml" to "Malayalam", "pa" to "Punjabi", "ur" to "Urdu")
    OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 120.dp), label = { Text("Text to translate") })
    androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { items(langs) { (c, n) -> FilterChip(lang == c, { lang = c }, label = { Text(n) }) } }
    Button(enabled = text.isNotBlank(), onClick = { env.navigate("browser:https://translate.google.com/?sl=auto&tl=$lang&op=translate&text=" + URLEncoder.encode(text, "UTF-8")) }, modifier = Modifier.fillMaxWidth()) { Text("Translate with Google") }
    Text("Opens Google Translate. With your Gemini key you can also ask the AI chat to translate.", style = MaterialTheme.typography.bodySmall)
}

@Composable
private fun Weather(env: AppEnv) {
    var city by remember { mutableStateOf("") }
    Text("SARAH AI has no weather service of its own, so this opens the forecast on the web.")
    OutlinedTextField(city, { city = it }, Modifier.fillMaxWidth(), label = { Text("City (blank = where you are)") }, singleLine = true)
    Button(onClick = { env.navigate("browser:https://www.google.com/search?q=" + URLEncoder.encode("weather " + city, "UTF-8")) }, modifier = Modifier.fillMaxWidth()) { Text("Show forecast") }
}

// ---------- Device and network ----------

@Composable
private fun DeviceInfo() {
    val ctx = LocalContext.current
    val rows = remember {
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mi = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val st = StatFs(Environment.getDataDirectory().path)
        val pm = ctx.packageManager
        val ir = (ctx.getSystemService(Context.CONSUMER_IR_SERVICE) as? ConsumerIrManager)?.hasIrEmitter() == true
        val dm = ctx.resources.displayMetrics
        fun gb(b: Long) = "%.1f GB".format(b / 1073741824.0)
        fun has(f: String) = if (pm.hasSystemFeature(f)) "Yes" else "No"
        listOf(
            "Model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "Android" to "${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
            "Battery" to "${bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)}%" + if (bm.isCharging) ", charging" else "",
            "Memory" to "${gb(mi.availMem)} free of ${gb(mi.totalMem)}",
            "Storage" to "${gb(st.availableBytes)} free of ${gb(st.totalBytes)}",
            "Screen" to "${dm.widthPixels} × ${dm.heightPixels} px, ${dm.densityDpi} dpi",
            "Camera flash" to has(PackageManager.FEATURE_CAMERA_FLASH),
            "Compass" to has(PackageManager.FEATURE_SENSOR_COMPASS),
            "NFC" to has(PackageManager.FEATURE_NFC),
            "Bluetooth" to has(PackageManager.FEATURE_BLUETOOTH),
            "Infrared blaster (TV remote)" to if (ir) "Yes" else "No",
            "Fingerprint" to has(PackageManager.FEATURE_FINGERPRINT),
            "Step counter" to has(PackageManager.FEATURE_SENSOR_STEP_COUNTER)
        )
    }
    rows.forEach { (k, v) -> ListItem(headlineContent = { Text(k) }, trailingContent = { Text(v, fontWeight = FontWeight.SemiBold) }) }
}

@Composable
private fun NetworkInfo() {
    val ctx = LocalContext.current
    var tick by remember { mutableIntStateOf(0) }
    val rows = remember(tick) {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val n = cm.activeNetwork
        val caps = n?.let { cm.getNetworkCapabilities(it) }
        val lp = n?.let { cm.getLinkProperties(it) }
        if (caps == null) listOf("Connection" to "Offline")
        else listOf(
            "Connection" to when {
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"; caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "Mobile data"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "Ethernet"; else -> "Other"
            },
            "Internet" to if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) "Working" else "Not confirmed",
            "VPN" to if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) "On" else "Off",
            "Metered" to if (cm.isActiveNetworkMetered) "Yes (data may cost)" else "No",
            "Speed estimate" to "${caps.linkDownstreamBandwidthKbps / 1000} Mbps down, ${caps.linkUpstreamBandwidthKbps / 1000} Mbps up",
            "IP addresses" to (lp?.linkAddresses?.joinToString("\n") { it.address.hostAddress.orEmpty() } ?: "—"),
            "DNS" to (lp?.dnsServers?.joinToString(", ") { it.hostAddress.orEmpty() } ?: "—")
        )
    }
    rows.forEach { (k, v) -> ListItem(headlineContent = { Text(k) }, supportingContent = { Text(v) }) }
    OutlinedButton(onClick = { tick++ }) { Text("Refresh") }
}

// ---------- Files ----------

@Composable
private fun FilesTool() {
    val ctx = LocalContext.current
    fun all(): List<File> = (listOf(File(ctx.filesDir, "tools")) + listOfNotNull(ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)))
        .flatMap { d -> d.walkTopDown().filter { it.isFile && !it.path.contains("/pages/") }.toList() }.sortedByDescending { it.lastModified() }
    var files by remember { mutableStateOf(all()) }
    Text("Files SARAH AI made or downloaded. SARAH AI can't browse the rest of your phone's storage.", style = MaterialTheme.typography.bodySmall)
    if (files.isEmpty()) Text("No files yet.")
    files.forEach { f ->
        val mime = when (f.extension.lowercase()) { "pdf" -> "application/pdf"; "m4a" -> "audio/mp4"; "jpg", "jpeg" -> "image/jpeg"; "png" -> "image/png"; else -> "*/*" }
        ListItem(headlineContent = { Text(f.name) }, supportingContent = { Text("${f.length() / 1024} KB · " + SimpleDateFormat("d MMM yyyy", Locale.getDefault()).format(Date(f.lastModified()))) },
            modifier = Modifier.clickable { openFile(ctx, f, mime) },
            trailingContent = { Row {
                IconButton(onClick = { share(ctx, f, mime) }) { Icon(Icons.Outlined.Share, "Share") }
                IconButton(onClick = { f.delete(); files = all() }) { Icon(Icons.Outlined.Delete, "Delete") }
            } })
    }
}

// ---------- Smart home ----------

private val HOME_APPS = listOf("Google Home" to "com.google.android.apps.chromecast.app", "Amazon Alexa" to "com.amazon.dee.app",
    "SmartThings" to "com.samsung.android.oneconnect", "Mi Home" to "com.xiaomi.smarthome", "Tuya / Smart Life" to "com.tuya.smartlife")

@Composable
private fun SmartHome(env: AppEnv) {
    val ctx = LocalContext.current
    val ir = remember { (ctx.getSystemService(Context.CONSUMER_IR_SERVICE) as? ConsumerIrManager)?.hasIrEmitter() == true }
    GlassCard { Column(Modifier.padding(16.dp)) {
        Text("TV and AC remote (infrared)", fontWeight = FontWeight.Bold)
        Text(if (ir) "This phone has an infrared blaster. SARAH AI doesn't include remote codes for TVs and ACs yet, so use your phone maker's remote app for now."
             else "This phone has no infrared blaster, so it can't work as a TV or AC remote.")
    } }
    GlassCard { Column(Modifier.padding(16.dp)) {
        Text("Smart devices", fontWeight = FontWeight.Bold)
        Text("No smart-home hub is connected to SARAH AI. Lights, plugs and cameras are controlled in their own apps. Open one here:")
        HOME_APPS.forEach { (n, p) ->
            val has = remember(p) { ctx.packageManager.getLaunchIntentForPackage(p) != null }
            ListItem(headlineContent = { Text(n) }, supportingContent = { Text(if (has) "Installed" else "Not installed") },
                modifier = Modifier.clickable {
                    val i = ctx.packageManager.getLaunchIntentForPackage(p)
                    if (i != null) ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) else env.navigate("browser:https://play.google.com/store/apps/details?id=$p")
                })
        }
    } }
    Text("Keep Wi-Fi passwords and device details in Home vault.", style = MaterialTheme.typography.bodySmall)
}
