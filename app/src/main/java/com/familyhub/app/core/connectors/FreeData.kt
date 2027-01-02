package com.familyhub.app.core.connectors

import android.content.Context
import com.familyhub.app.health.FoodBarcode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Free live data with no key, no sign-up and no cost: weather (Open-Meteo), currency rates (Frankfurter, ECB rates),
 * Wikipedia summaries, news headlines (Google News RSS) and packaged food by barcode (Open Food Facts).
 * Nothing personal is sent: only a city name, search words or a barcode number.
 */
object FreeData {
    // Wikimedia requires a User-Agent with contact details; the others accept it too.
    private const val USER_AGENT = "SarahAI-Android (https://github.com/jeetsisotia/family-hub)"
    // Local ceiling per service, far below each provider's free limit (Open-Meteo allows 600 a minute).
    // Over it, the request is refused here and the card shows "unavailable", as for any network error.
    private const val MAX_PER_MINUTE = 30
    private val recent = HashMap<String, ArrayDeque<Long>>()
    internal fun allow(host: String, now: Long = System.currentTimeMillis()): Boolean = synchronized(recent) {
        val calls = recent.getOrPut(host) { ArrayDeque() }
        while (calls.isNotEmpty() && now - calls.first() >= 60_000) calls.removeFirst()
        if (calls.size >= MAX_PER_MINUTE) false else { calls.addLast(now); true }
    }
    private fun get(url: String, notFoundIsAnswer: Boolean = false): String {
        val u = URL(url)
        if (!allow(u.host)) throw IllegalStateException("Service unavailable (local limit)")
        val c = (u.openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000; readTimeout = 15_000; setRequestProperty("User-Agent", USER_AGENT)
        }
        if (notFoundIsAnswer && c.responseCode == 404) return "{}"
        if (c.responseCode !in 200..299) throw IllegalStateException("Service unavailable (${c.responseCode})")
        return c.inputStream.bufferedReader().use { it.readText() }
    }
    private fun enc(s: String) = URLEncoder.encode(s.trim(), "UTF-8")

    // ---- Packaged food ----
    fun foodPage(code: String) = "https://world.openfoodfacts.org/product/$code"

    /** Null = the database does not know this barcode. Only the number is sent. */
    suspend fun food(code: String): FoodBarcode.Product? = withContext(Dispatchers.IO) {
        require(FoodBarcode.code(code) == code) { "Not a barcode" }
        val o = JSONObject(get("https://world.openfoodfacts.org/api/v2/product/$code.json?fields=product_name,brands,serving_size,nutriments", notFoundIsAnswer = true))
        val p = o.optJSONObject("product") ?: return@withContext null
        val n = p.optJSONObject("nutriments")
        // Not optString: for an empty field it gives the word "null".
        fun text(key: String) = p.opt(key) as? String
        FoodBarcode.product(code, text("product_name"), text("brands"), n?.opt("energy-kcal_100g"), n?.opt("energy-kj_100g"), text("serving_size"),
            n?.opt("proteins_100g"), n?.opt("carbohydrates_100g"), n?.opt("fat_100g"))
    }

    // ---- Weather ----
    data class Place(val name: String, val lat: Double, val lon: Double)
    data class Weather(val place: String, val tempC: Int, val feelsC: Int, val code: Int, val hiC: Int, val loC: Int, val rainPct: Int) {
        val summary: String get() = FreeParse.describe(code)
    }

    suspend fun findPlace(city: String): Place? = withContext(Dispatchers.IO) {
        val o = JSONObject(get("https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=" + enc(city)))
        val r = o.optJSONArray("results")?.optJSONObject(0) ?: return@withContext null
        Place(r.optString("name") + (r.optString("admin1").takeIf { it.isNotBlank() }?.let { ", $it" } ?: ""), r.getDouble("latitude"), r.getDouble("longitude"))
    }

    suspend fun weather(p: Place): Weather = withContext(Dispatchers.IO) {
        val o = JSONObject(get("https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}" +
            "&current=temperature_2m,apparent_temperature,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1"))
        val cur = o.getJSONObject("current"); val d = o.getJSONObject("daily")
        Weather(p.name, cur.getDouble("temperature_2m").toInt(), cur.getDouble("apparent_temperature").toInt(), cur.getInt("weather_code"),
            d.getJSONArray("temperature_2m_max").getDouble(0).toInt(), d.getJSONArray("temperature_2m_min").getDouble(0).toInt(),
            d.optJSONArray("precipitation_probability_max")?.optInt(0) ?: 0)
    }



    // Saved city (on this phone only).
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("fh_free_data", Context.MODE_PRIVATE)
    fun savedPlace(c: Context): Place? = prefs(c).let { p ->
        val n = p.getString("city", null) ?: return null
        Place(n, p.getFloat("lat", 0f).toDouble(), p.getFloat("lon", 0f).toDouble())
    }
    fun savePlace(c: Context, p: Place) = prefs(c).edit().putString("city", p.name).putFloat("lat", p.lat.toFloat()).putFloat("lon", p.lon.toFloat()).apply()

    // ---- Currency (ECB reference rates, updated on working days) ----
    suspend fun convert(amount: Double, from: String, to: String): Double = withContext(Dispatchers.IO) {
        if (from.equals(to, true)) return@withContext amount
        val base = from.uppercase(); val quote = to.uppercase()
        require(Regex("[A-Z]{3}").matches(base) && Regex("[A-Z]{3}").matches(quote)) { "Unknown currency" }
        // Frankfurter v2 has no conversion endpoint: fetch the pair's rate and multiply.
        amount * JSONObject(get("https://api.frankfurter.dev/v2/rate/$base/$quote")).getDouble("rate")
    }

    // ---- Wikipedia ----
    data class Wiki(val title: String, val extract: String, val url: String)
    suspend fun wiki(q: String): Wiki? = withContext(Dispatchers.IO) {
        val s = JSONObject(get("https://en.wikipedia.org/w/api.php?action=opensearch&format=json&limit=1&search=" + enc(q)).let { "{\"a\":$it}" }).getJSONArray("a")
        val title = s.optJSONArray(1)?.optString(0)?.takeIf { it.isNotBlank() } ?: return@withContext null
        val o = JSONObject(get("https://en.wikipedia.org/api/rest_v1/page/summary/" + enc(title).replace("+", "%20")))
        Wiki(o.optString("title", title), o.optString("extract"), o.optJSONObject("content_urls")?.optJSONObject("mobile")?.optString("page")
            ?: "https://en.wikipedia.org/wiki/" + enc(title))
    }

    // ---- News headlines (Google News RSS, India English by default) ----
    suspend fun headlines(topic: String = "", max: Int = 5): List<FreeParse.Headline> = withContext(Dispatchers.IO) {
        val url = if (topic.isBlank()) "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en"
            else "https://news.google.com/rss/search?hl=en-IN&gl=IN&ceid=IN:en&q=" + enc(topic)
        FreeParse.parseRss(get(url)).take(max)
    }



    /** Answers "100 usd to inr" and "weather in Pune" from free sources; null when it is not such a question. */
    suspend fun quickAnswer(c: Context, text: String): String? {
        FreeParse.parseFx(text)?.let { f ->
            return runCatching { "%,.2f %s = **%,.2f %s**\n\nECB reference rate (Frankfurter), updated on working days.".format(f.amount, f.from, convert(f.amount, f.from, f.to), f.to) }
                .getOrElse { "I couldn't get the ${f.from}→${f.to} rate right now: ${it.message}" }
        }
        FreeParse.parseWeatherCity(text)?.let { city ->
            return runCatching {
                val p = if (city.isBlank()) savedPlace(c) ?: return "Which city? Try \"weather in Pune\", or set your city on Home." else findPlace(city) ?: return "I couldn't find $city."
                val w = weather(p)
                "**${w.place}**: ${w.tempC}°C, ${w.summary.lowercase()} (feels ${w.feelsC}°C). Today ${w.loC}–${w.hiC}°C, ${w.rainPct}% chance of rain.\n\nOpen-Meteo forecast."
            }.getOrElse { "Weather isn't available right now: ${it.message}" }
        }
        return null
    }

    fun parseFx(t: String) = FreeParse.parseFx(t)
    fun parseWeatherCity(t: String) = FreeParse.parseWeatherCity(t)
}
