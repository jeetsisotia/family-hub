package com.familyhub.app.core.connectors

/** The pure parts of [FreeData] (no Android, no network), tested in tools/agent-test. */
object FreeParse {
    data class Headline(val title: String, val source: String, val url: String)
    fun describe(code: Int): String = when (code) {
        0 -> "Clear"; 1, 2 -> "Partly cloudy"; 3 -> "Cloudy"; 45, 48 -> "Fog"
        in 51..57 -> "Drizzle"; in 61..67 -> "Rain"; in 71..77 -> "Snow"; in 80..82 -> "Showers"; in 95..99 -> "Thunderstorm"
        else -> "Weather"
    }

    /** Small RSS reader: title, source and link of each item. Pure, tested in tools/agent-test. */
    fun parseRss(xml: String): List<Headline> = Regex("(?s)<item>(.*?)</item>").findAll(xml).mapNotNull { m ->
        val b = m.groupValues[1]
        fun tag(t: String) = Regex("(?s)<$t[^>]*>(.*?)</$t>").find(b)?.groupValues?.get(1)?.trim()
            ?.removePrefix("<![CDATA[")?.removeSuffix("]]>")?.replace("&amp;", "&")?.replace("&quot;", "\"")?.replace("&#39;", "'")?.replace("&lt;", "<")?.replace("&gt;", ">")
        val title = tag("title") ?: return@mapNotNull null
        val source = tag("source").orEmpty()
        Headline(if (source.isNotBlank()) title.removeSuffix(" - $source") else title, source, tag("link").orEmpty())
    }.toList()

    // ---- Quick answers for the AI chat (no key, no model needed) ----
    private val FX = Regex("(?i)^\\s*(?:convert\\s+)?([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*([a-z]{3})\\s+(?:to|in|into)\\s+([a-z]{3})\\s*\\??\\s*$")
    private val WEATHER1 = Regex("(?i)^(?:what'?s|what is|how'?s|how is|show|tell me)?\\s*(?:me\\s+)?(?:the\\s+)?(?:weather|temperature|mausam)(?:\\s+(?:in|at|of|for)\\s+([a-z .'-]{2,30}?))?(?:\\s+(?:today|now|tomorrow))?$")
    private val WEATHER2 = Regex("(?i)^([a-z .'-]{2,30}?)\\s+(?:weather|ka mausam|mausam)(?:\\s+(?:today|now))?$")

    data class Fx(val amount: Double, val from: String, val to: String)
    fun parseFx(t: String): Fx? = FX.find(t)?.let { Fx(it.groupValues[1].replace(",", "").toDouble(), it.groupValues[2].uppercase(), it.groupValues[3].uppercase()) }
    /** "weather", "weather in Pune", "Pune weather", "what's the weather in Goa today" → city ("" = saved city); null otherwise. */
    fun parseWeatherCity(t: String): String? {
        val q = t.trim().trimEnd('?', '.', '!').trim()
        WEATHER1.find(q)?.let { return it.groupValues[1].trim() }
        WEATHER2.find(q)?.let { return it.groupValues[1].trim().removePrefix("the ").trim() }
        return null
    }
}
