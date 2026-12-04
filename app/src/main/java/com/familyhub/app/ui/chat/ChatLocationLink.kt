package com.familyhub.app.ui.chat

import java.util.Locale

/** Link only bounded shared location URLs, without requesting receiver GPS permission. */
object ChatLocationLink {
    private val pattern = Regex("""https://www\.openstreetmap\.org/\?mlat=(-?\d{1,2}(?:\.\d{1,8})?)&mlon=(-?\d{1,3}(?:\.\d{1,8})?)#map=16/(-?\d{1,2}(?:\.\d{1,8})?)/(-?\d{1,3}(?:\.\d{1,8})?)""")
    fun url(message: String): String? {
        val match = pattern.find(message) ?: return null
        val coords = match.groupValues.drop(1).map { it.toDoubleOrNull() ?: return null }
        val (lat, lon, mapLat, mapLon) = coords
        if (!lat.isFinite() || !lon.isFinite() || kotlin.math.abs(lat) > 90.0 ||
            kotlin.math.abs(lon) > 180.0 || lat != mapLat || lon != mapLon) return null
        val a = String.format(Locale.US, "%.4f", lat)
        val b = String.format(Locale.US, "%.4f", lon)
        return "https://www.openstreetmap.org/?mlat=$a&mlon=$b#map=16/$a/$b"
    }
}
