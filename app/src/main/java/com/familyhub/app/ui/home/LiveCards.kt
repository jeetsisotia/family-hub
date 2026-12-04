package com.familyhub.app.ui.home

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyhub.app.core.connectors.FreeData
import com.familyhub.app.core.connectors.FreeParse
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.Lang
import com.familyhub.app.ui.AppEnv
import kotlinx.coroutines.launch

private fun weatherIcon(code: Int): ImageVector = when (code) {
    0 -> Icons.Outlined.WbSunny; 1, 2 -> Icons.Outlined.WbCloudy; 3, 45, 48 -> Icons.Outlined.Cloud
    in 51..67, in 80..82 -> Icons.Outlined.Umbrella; in 71..77 -> Icons.Outlined.AcUnit; in 95..99 -> Icons.Outlined.Thunderstorm
    else -> Icons.Outlined.WbSunny
}

/** Today's weather for your city (free, Open-Meteo). Asks for a city once; only the city name leaves the phone. */
@Composable
fun WeatherCard(env: AppEnv) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var place by remember { mutableStateOf(FreeData.savedPlace(ctx)) }
    var w by remember { mutableStateOf<FreeData.Weather?>(null) }
    var city by remember { mutableStateOf("") }
    var msg by remember { mutableStateOf("") }
    LaunchedEffect(place) { place?.let { p -> w = runCatching { FreeData.weather(p) }.getOrNull(); if (w == null) msg = "Weather isn't available right now." } }
    GlassCard {
        val p = place
        if (p == null) Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(Lang.t("Weather", "मौसम"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(city, { city = it }, Modifier.weight(1f), singleLine = true, placeholder = { Text(Lang.t("Your city, e.g. Pune", "आपका शहर")) })
                TextButton(enabled = city.isNotBlank(), onClick = { scope.launch {
                    val f = runCatching { FreeData.findPlace(city) }.getOrNull()
                    if (f == null) msg = "Couldn't find that city." else { FreeData.savePlace(ctx, f); place = f; msg = "" }
                } }) { Text(Lang.t("Set", "सेट")) }
            }
            if (msg.isNotBlank()) Text(msg, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        } else Row(Modifier.fillMaxWidth().clickable { env.navigate("browser:https://www.google.com/search?q=" + java.net.URLEncoder.encode("weather ${p.name}", "UTF-8")) }
            .padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            val ww = w
            Icon(weatherIcon(ww?.code ?: 0), null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(36.dp))
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(p.name, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (ww != null) "${ww.summary} · ${ww.loC}–${ww.hiC}°" else msg.ifBlank { "Loading…" }, style = MaterialTheme.typography.bodyMedium)
                if (ww != null && ww.rainPct >= 40) Text(Lang.t("${ww.rainPct}% chance of rain: take an umbrella", "${ww.rainPct}% बारिश की संभावना: छाता ले जाएँ"),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                // Open-Meteo data is CC BY 4.0: credit the source wherever it is shown.
                Text("Weather data by Open-Meteo.com", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (ww != null) Text("${ww.tempC}°", fontSize = 40.sp, fontWeight = FontWeight.Light)
        }
    }
}

/** Top headlines (free, Google News). Tap one to read it in the browser. */
@Composable
fun HeadlinesCard(env: AppEnv) {
    var list by remember { mutableStateOf<List<FreeParse.Headline>?>(null) }
    LaunchedEffect(Unit) { list = runCatching { FreeData.headlines(max = 4) }.getOrDefault(emptyList()) }
    val l = list
    if (l != null && l.isEmpty()) return
    GlassCard {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(Lang.t("Top news", "मुख्य समाचार"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Text(Lang.t("More", "और"), color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge,
                    modifier = Modifier.clickable { env.navigate("browser:https://news.google.com/?hl=en-IN&gl=IN&ceid=IN:en") })
            }
            if (l == null) Text("Loading…", style = MaterialTheme.typography.bodySmall)
            else l.forEach { h ->
                Column(Modifier.fillMaxWidth().clickable { if (h.url.startsWith("http")) env.navigate("browser:" + h.url) }) {
                    Text(h.title, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    if (h.source.isNotBlank()) Text(h.source, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}
