package com.familyhub.app.core.agent

/**
 * Turns "book cab to office", "plan a trip to Goa", "apply for Android jobs" or "find the cheapest flight to Delhi"
 * into the right agent, instead of the AI replying that it can't. No Android code (tools/agent-test checks it).
 * Every agent still stops before booking, paying, submitting or sending.
 */
object AgentIntents {
    enum class Kind { CAB, TRIP, JOB, WEB, AI_APP, NONE }
    data class Intent(val kind: Kind, val service: String = "", val target: String = "", val goal: String = "")

    private val CAB = Regex("(?i)\\b(cab|taxi|uber|ola|rapido|auto ?rickshaw|bike taxi|ride|gaadi|गाड़ी|कैब|टैक्सी)")
    private val CAB_VERB = Regex("(?i)\\b(book|get|call|need|order|take|find|karo|kar do|bulao|chahiye|mangao)\\b|\\bto\\b|\\b(ke liye|tak)\\b|बुक|बुलाओ|चाहिए")
    private val TRIP = Regex("(?i)\\b(plan|organi[sz]e)\\b.*\\b(trip|holiday|vacation|tour)\\b|\\b(trip|holiday|vacation)\\b.*\\b(to|in)\\b")
    private val JOB = Regex("(?i)\\b(apply|applying|application|find|search|look(ing)? for)\\b.*\\bjobs?\\b|\\bjobs?\\b.*\\b(linkedin|naukri|indeed)\\b")
    private val WEB_VERB = Regex("(?i)^\\s*(please\\s+)?(find|search( for)?|look up|compare|check (the )?price|order|buy|book|reserve|fill|apply|track|recharge|pay (my )?(bill|electricity)|download|get me|show me the cheapest|cheapest)\\b")
    private val WEB_NOUN = Regex("(?i)\\b(flight|flights|train|trains|hotel|hotels|bus|movie|tickets?|price|prices|deal|deals|amazon|flipkart|myntra|swiggy|zomato|form|recharge|bill|order|restaurant|table|appointment|website|online)\\b")
    private val AI_APP = Regex("(?i)\\b(open|use|ask)\\b\\s+(chatgpt|chat gpt|claude|gemini|perplexity|copilot)\\b")

    fun classify(text: String): Intent {
        val t = text.trim()
        if (t.isBlank()) return Intent(Kind.NONE)
        AI_APP.find(t)?.let { m -> return Intent(Kind.AI_APP, service = m.groupValues[2].lowercase().replace(" ", ""), goal = t.substring(m.range.last + 1).trim()) }
        if (CAB.containsMatchIn(t) && CAB_VERB.containsMatchIn(t)) {
            val service = Regex("(?i)\\b(uber|ola|rapido)\\b").find(t)?.value?.lowercase() ?: "uber"
            return Intent(Kind.CAB, service = service, target = dropOf(t))
        }
        if (TRIP.containsMatchIn(t)) return Intent(Kind.TRIP, target = Regex("(?i)\\b(?:to|in)\\s+([A-Za-z][A-Za-z .'-]{1,40})").find(t)?.groupValues?.get(1)?.trim()?.trimEnd('.', '!', '?').orEmpty(), goal = t)
        if (JOB.containsMatchIn(t)) return Intent(Kind.JOB, goal = t)
        if (WEB_VERB.containsMatchIn(t) && WEB_NOUN.containsMatchIn(t)) return Intent(Kind.WEB, goal = t)
        return Intent(Kind.NONE)
    }

    /** "book cab to office from home" → "office". "uber to the airport" → "airport". */
    fun dropOf(t: String): String {
        // Hinglish: "office ke liye cab book karo", "airport tak taxi bulao".
        Regex("(?i)\\b([a-z][a-z ]{1,30}?)\\s+(?:ke liye|tak|jana hai|jaana hai)\\b").find(t)?.let { h ->
            val w = h.groupValues[1].trim().split(' ').last { it.isNotBlank() }
            if (w.lowercase() !in setOf("cab", "taxi", "uber", "ola", "rapido", "auto")) return w
        }
        val m = Regex("(?i)\\bto\\s+(?:the\\s+|my\\s+)?(.+?)(?:\\s+from\\b.*|\\s+at\\s+\\d.*|\\s+(?:now|today|tomorrow|tonight)\\b.*|[.!?]*$)").find(t)
        return m?.groupValues?.get(1)?.trim()?.trimEnd('.', '!', '?').orEmpty()
    }

    /** Picks a saved place whose name or kind matches what was said ("office" → the place called Office or kind Work). */
    fun matchPlace(said: String, places: List<Triple<String, String, String>>): String? {
        if (said.isBlank()) return null
        val s = said.lowercase()
        val kindFor = mapOf("office" to "work", "work" to "work", "home" to "home", "school" to "school")
        return places.firstOrNull { it.first.equals(said, true) }?.third
            ?: places.firstOrNull { it.first.lowercase().contains(s) || s.contains(it.first.lowercase()) }?.third
            ?: kindFor[s]?.let { k -> places.firstOrNull { it.second.equals(k, true) }?.third }
    }

    /** Web addresses for asking your own ChatGPT, Claude or Gemini account (you sign in inside ALZÉRA's browser). */
    fun aiAppUrl(service: String, q: String): String {
        val e = java.net.URLEncoder.encode(q, "UTF-8")
        return when (service) {
            "chatgpt" -> "https://chatgpt.com/" + if (q.isNotBlank()) "?q=$e" else ""
            "claude" -> "https://claude.ai/new" + if (q.isNotBlank()) "?q=$e" else ""
            "perplexity" -> "https://www.perplexity.ai/search?q=$e"
            "copilot" -> "https://copilot.microsoft.com/"
            else -> "https://gemini.google.com/app"
        }
    }
}
