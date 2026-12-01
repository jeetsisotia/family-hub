package com.familyhub.app.core.platform

/**
 * ALZÉRA platform rules with no Android code (tools/platform-test checks them):
 * - [PermissionEngine]: one decision for the UI, the AI, agents, automations and plugins. It mirrors the
 *   Firestore rules (which stay the real boundary) and adds approvals, children and the emergency stop.
 * - [Gateway]: approvals tied to the exact action, so a changed action needs a new approval.
 * - [Automations]: trigger matching, duplicate prevention, rate limits and loop prevention.
 * - [AiRouting]: which AI provider answers, never switching silently to one the person did not allow.
 */
object PermissionEngine {

    enum class SpaceKind { PERSONAL, FAMILY }
    data class Space(val kind: SpaceKind, val id: String, val name: String = "")

    /** Who asks: the person, or something acting for them. */
    enum class ActorKind { USER, AI, AGENT, AUTOMATION, PLUGIN }

    data class Actor(
        val uid: String,
        val kind: ActorKind = ActorKind.USER,
        val isAdmin: Boolean = false,
        val isChild: Boolean = false,
        /** Section access set by admins: none, view or edit (unset means edit), as in Permissions.kt. */
        val perms: Map<String, String> = emptyMap(),
        /** Sections a plugin declared it may use; null for non-plugins. */
        val pluginScopes: Set<String>? = null
    )

    enum class Op(val sensitive: Boolean) {
        READ(false), WRITE(false), DELETE(false),
        /** Opening another app or site with prepared details. */
        OPEN_EXTERNAL(false),
        SEND(true), SHARE(true), PAY(true), BOOK(true), SUBMIT(true), PURCHASE(true),
        /** Family settings, roles, access. */
        ADMIN(true)
    }

    enum class Approver { NONE, SELF, GUARDIAN }

    data class Decision(val allowed: Boolean, val approver: Approver, val reason: String) {
        val needsApproval get() = allowed && approver != Approver.NONE
    }

    private fun level(perms: Map<String, String>, section: String?, admin: Boolean): String =
        if (admin || section == null) "edit" else perms[section]?.takeIf { it in setOf("none", "view", "edit") } ?: "edit"

    /** Sections children may change without a guardian (everything else waits for one). */
    val CHILD_FREE_SECTIONS = setOf("tasks", "chat", "health")

    fun decide(actor: Actor, space: Space, section: String?, op: Op, emergencyStop: Boolean = false, ownerUid: String? = null): Decision {
        if (actor.uid.isBlank()) return Decision(false, Approver.NONE, "Not signed in")
        // Emergency stop pauses everything that acts for the person, and every outside action.
        if (emergencyStop && (actor.kind != ActorKind.USER && op != Op.READ || op.sensitive || op == Op.OPEN_EXTERNAL))
            return Decision(false, Approver.NONE, "Paused by the emergency stop")
        if (actor.kind == ActorKind.PLUGIN && section != null && actor.pluginScopes?.contains(section) != true)
            return Decision(false, Approver.NONE, "The plugin did not ask for $section")

        if (space.kind == SpaceKind.PERSONAL) {
            if (ownerUid != null && ownerUid != actor.uid) return Decision(false, Approver.NONE, "Personal records belong to their owner")
        } else {
            if (op == Op.ADMIN && !actor.isAdmin) return Decision(false, Approver.NONE, "Only family admins can do this")
            val lvl = level(actor.perms, section, actor.isAdmin)
            if (lvl == "none") return Decision(false, Approver.NONE, "No access to this section")
            if (op != Op.READ && op != Op.OPEN_EXTERNAL && lvl != "edit") return Decision(false, Approver.NONE, "View only")
        }
        val approver = when {
            actor.isChild && op != Op.READ && (op.sensitive || op == Op.DELETE || (op == Op.WRITE && section !in CHILD_FREE_SECTIONS) || op == Op.OPEN_EXTERNAL) -> Approver.GUARDIAN
            op.sensitive -> Approver.SELF
            actor.kind != ActorKind.USER && op != Op.READ -> Approver.SELF
            else -> Approver.NONE
        }
        return Decision(true, approver, when (approver) { Approver.GUARDIAN -> "A parent or guardian approves this"; Approver.SELF -> "You approve this first"; else -> "Allowed" })
    }

    /** Nobody approves their own restricted request; a guardian must be someone else who is an adult admin or a named guardian. */
    fun canApprove(approverUid: String, requesterUid: String, approverIsAdmin: Boolean, guardians: Set<String>, approverIsChild: Boolean): Boolean =
        approverUid.isNotBlank() && approverUid != requesterUid && !approverIsChild && (approverIsAdmin || approverUid in guardians)
}

object Gateway {
    /** What exactly will happen. An approval is for this fingerprint only. */
    data class Action(val op: PermissionEngine.Op, val section: String?, val target: String, val detail: String, val amountPaise: Long? = null)

    fun fingerprint(a: Action): String {
        val raw = listOf(a.op.name, a.section.orEmpty(), a.target.trim().lowercase(), a.detail.trim(), a.amountPaise?.toString().orEmpty()).joinToString("|")
        var h = 1125899906842597L
        raw.forEach { h = 31 * h + it.code }
        return java.lang.Long.toHexString(h)
    }

    data class Approval(val fingerprint: String, val at: Long)

    /** An approval counts only for the same action, and only for 10 minutes. */
    fun approvalValid(ap: Approval?, a: Action, now: Long, ttlMs: Long = 10 * 60_000L): Boolean =
        ap != null && ap.fingerprint == fingerprint(a) && now - ap.at in 0..ttlMs
}

object Automations {
    /** Finance uses amountInr; retain amount for native orders and legacy imports. */
    fun amountOf(record: Map<String, Any?>): Double? =
        (record["amountInr"] as? Number)?.toDouble() ?: (record["amount"] as? Number)?.toDouble()

    /** Orders have an explicit return-window source with terminal status below.
     * Generic delivery/return alerts would duplicate it or nudge a finished order. */
    fun includeGenericAlert(type: String): Boolean = type != "order"

    enum class Trigger(val label: String) {
        RECORD_SAVED("When a record is added"),
        DUE_SOON("When something is due soon"),
        OVERDUE("When a task is overdue"),
        DAILY("Every day at a time")
    }

    enum class Act(val label: String, val sensitive: Boolean) {
        NOTIFY("Notify me", false),
        CREATE_REMINDER("Create a reminder", false),
        CREATE_TASK("Create a task", false),
        ADD_TO_PLANNER("Add to my day focus", false)
    }

    data class Rule(
        val id: String,
        val name: String,
        val trigger: Trigger,
        /** Record types to watch (empty = any), for example document, subscription, policy. */
        val types: Set<String> = emptySet(),
        val withinDays: Int = 7,
        val minAmount: Double? = null,
        val keyword: String = "",
        val hour: Int = 8,
        val act: Act,
        val askFirst: Boolean = true,
        val enabled: Boolean = true
    )

    /** A record or event the engine looks at. [source] "automation" marks things automations made (never re-trigger). */
    data class Item(val id: String, val type: String, val title: String, val dueMillis: Long?, val amount: Double?, val done: Boolean, val createdAt: Long, val source: String = "")

    /** The key that makes a run happen once: per rule, item and (for dates) the due day. */
    fun runKey(r: Rule, i: Item): String = r.id + "|" + i.id + "|" + (i.dueMillis?.div(86_400_000L) ?: 0L)

    fun matches(r: Rule, i: Item, now: Long): Boolean {
        if (!r.enabled || i.source == "automation") return false
        if (r.types.isNotEmpty() && i.type !in r.types) return false
        if (r.keyword.isNotBlank() && !i.title.contains(r.keyword, ignoreCase = true)) return false
        if (r.minAmount != null && (i.amount ?: 0.0) < r.minAmount) return false
        return when (r.trigger) {
            Trigger.RECORD_SAVED -> now - i.createdAt in 0..(2 * 86_400_000L)
            Trigger.DUE_SOON -> i.dueMillis != null && !i.done && i.dueMillis >= now - 86_400_000L && i.dueMillis <= now + r.withinDays * 86_400_000L
            Trigger.OVERDUE -> i.dueMillis != null && !i.done && i.dueMillis < now - 86_400_000L / 2
            Trigger.DAILY -> false
        }
    }

    /** Runs to make now: new matches only, at most [maxPerHour] in the last hour across all rules. */
    fun plan(rules: List<Rule>, items: List<Item>, done: Set<String>, recentRuns: List<Long>, now: Long, maxPerHour: Int = 20): List<Pair<Rule, Item>> {
        val budget = (maxPerHour - recentRuns.count { now - it < 3_600_000L }).coerceAtLeast(0)
        val out = ArrayList<Pair<Rule, Item>>()
        for (r in rules) for (i in items) {
            if (out.size >= budget) return out
            if (matches(r, i, now) && runKey(r, i) !in done) out.add(r to i)
        }
        return out
    }

    /** Daily rules fire once a day after their hour. */
    fun dailyDue(r: Rule, lastRunDay: Long?, now: Long, hourNow: Int): Boolean =
        r.enabled && r.trigger == Trigger.DAILY && hourNow >= r.hour && lastRunDay != now / 86_400_000L

    val TEMPLATES: List<Rule> = listOf(
        Rule("tpl_docs", "Document expiring → reminder", Trigger.DUE_SOON, setOf("document"), 30, act = Act.CREATE_REMINDER),
        Rule("tpl_subs", "Subscription renewing → notify me", Trigger.DUE_SOON, setOf("subscription"), 3, act = Act.NOTIFY, askFirst = false),
        Rule("tpl_policy", "Insurance renewal → reminder", Trigger.DUE_SOON, setOf("policy"), 30, act = Act.CREATE_REMINDER),
        Rule("tpl_overdue", "Overdue task → nudge me", Trigger.OVERDUE, setOf("TASK"), act = Act.NOTIFY, askFirst = false),
        Rule("tpl_big", "Big expense (₹10,000+) → notify me", Trigger.RECORD_SAVED, setOf("EXPENSE"), minAmount = 10_000.0, act = Act.NOTIFY, askFirst = false),
        Rule("tpl_return", "Return window closing → task", Trigger.DUE_SOON, setOf("order"), 2, act = Act.CREATE_TASK),
        Rule("tpl_morning", "Every morning → day focus from due items", Trigger.DAILY, hour = 7, act = Act.ADD_TO_PLANNER)
    )
}

object AiRouting {
    enum class Mode { AUTO, PREFERRED, MANUAL }

    /**
     * Providers to try, in order. Manual: only the chosen one. Preferred: the chosen one, then the others the person
     * allowed for fallback. Auto: allowed providers by lowest price. Only connected providers are ever used.
     */
    val FREE_TIER_PROVIDERS = setOf("gemini", "groq", "openrouter")
    val GEMINI_MODELS = listOf("gemini-3.5-flash-lite", "gemini-3.6-flash")
    const val OPENROUTER_FREE_MODEL = "openrouter/free"
    const val GROQ_FREE_MODEL = "qwen/qwen3.8-27b"

    fun isFreeModel(provider: String, model: String): Boolean = when (provider) {
        "gemini" -> model in GEMINI_MODELS
        "groq" -> model == GROQ_FREE_MODEL
        "openrouter" -> model == OPENROUTER_FREE_MODEL
        else -> false
    }

    fun order(
        mode: Mode,
        chosen: String,
        connected: Set<String>,
        fallbackAllowed: Set<String>,
        price: Map<String, Double>,
        freeOnly: Boolean = false
    ): List<String> {
        val eligible = if (freeOnly) connected intersect FREE_TIER_PROVIDERS else connected
        val selected = if (freeOnly) chosen.takeIf { it in FREE_TIER_PROVIDERS } else chosen
        val fallbacks = if (freeOnly) fallbackAllowed intersect FREE_TIER_PROVIDERS else fallbackAllowed
        return when (mode) {
            Mode.MANUAL -> listOfNotNull(selected).filter { it in eligible }
            Mode.PREFERRED -> (listOfNotNull(selected) + fallbacks.sortedBy { price[it] ?: Double.MAX_VALUE })
                .distinct().filter { it in eligible }
            Mode.AUTO -> (fallbacks + listOfNotNull(selected)).distinct().filter { it in eligible }
                .sortedBy { price[it] ?: Double.MAX_VALUE }
        }
    }

    /** Estimated cost in US dollars from per-million-token prices the person can edit (prices change). */
    fun cost(inputTokens: Long, outputTokens: Long, inPerM: Double, outPerM: Double): Double = inputTokens / 1e6 * inPerM + outputTokens / 1e6 * outPerM

    /** Health and money details go to an AI only with the person's consent for that provider. */
    fun mayShare(section: String, consented: Set<String>, provider: String): Boolean =
        section !in setOf("health", "finance") || "$provider:$section" in consented

    /** Gemini uses the chat's Family data switch. Other providers also need their own permission. */
    fun <T : Any> requestForProvider(provider: String, consented: Set<String>, basic: T, withFamily: T?): T =
        if (withFamily != null && (provider == "gemini" || "$provider:family" in consented)) withFamily else basic
}

/** Flashcards with Leitner boxes: a card you know moves up a box and comes back later; one you miss goes back to box 1. */
object Learning {
    val INTERVAL_DAYS = listOf(0, 1, 3, 7, 14, 30)

    data class Card(val id: String, val box: Int, val nextReview: Long)

    fun review(c: Card, knew: Boolean, now: Long): Card {
        val box = if (knew) (c.box + 1).coerceAtMost(5) else 1
        return c.copy(box = box, nextReview = now + INTERVAL_DAYS[box] * 86_400_000L)
    }

    fun due(cards: List<Card>, now: Long): List<Card> = cards.filter { it.nextReview <= now }.sortedWith(compareBy({ it.box }, { it.nextReview }))
}

/** Family decisions: one vote per member, the leading option and whether it is settled. */
object Decisions {
    fun tally(options: List<String>, votes: Map<String, String>): List<Pair<String, Int>> =
        options.map { o -> o to votes.values.count { it == o } }.sortedByDescending { it.second }

    fun leader(options: List<String>, votes: Map<String, String>): String? {
        val t = tally(options, votes)
        if (t.isEmpty() || t[0].second == 0) return null
        return if (t.size > 1 && t[1].second == t[0].second) null else t[0].first
    }

    fun parseOptions(text: String): List<String> = text.split(',', '\n').map { it.trim() }.filter { it.isNotEmpty() }.distinct().take(8)
}

/**
 * The deterministic action gateway's first step: tells "remove / delete / clear old reminders" apart from questions
 * ("show my bills"), before any AI or answer code sees the text. Destructive requests are always previewed and
 * confirmed by the caller; this only says what was asked. Pure, unit tested (tools/platform-test).
 */
object ActionIntent {
    enum class Verb { DELETE, ARCHIVE, MARK_DONE }
    enum class Target { REMINDERS }
    data class Ask(
        val verb: Verb, val target: Target,
        /** Only records dated before now − this many days (null: any date, see [overdueOnly]). */
        val olderThanDays: Int?,
        /** Only records whose date has passed. */
        val overdueOnly: Boolean,
        /** Narrowing words, e.g. "bill", "credit card"; empty: all reminders. */
        val keywords: List<String>,
        val all: Boolean
    )

    private val DEL = Regex("\\b(remove|delete|clear|erase|get rid of|clean ?up|hata(o|do)?|mita(o|do)?)\\b")
    private val ARCH = Regex("\\barchive\\b")
    private val DONE = Regex("\\b(mark|set)\\b.{0,40}\\b(done|complete|completed|paid)\\b")
    private val REM = Regex("\\b(reminders?|alerts?|alarms?|nudges?)\\b")
    private val OLDER = Regex("\\b(older than|more than|over|before)\\s+(a|an|one|two|three|four|\\d+)\\s*(day|week|month|year)s?\\b")
    private val AGO = Regex("\\b(a|an|one|two|three|four|\\d+)\\s*(day|week|month|year)s?\\s+(old|ago)\\b")
    private val NUM = mapOf("a" to 1, "an" to 1, "one" to 1, "two" to 2, "three" to 3, "four" to 4)
    private val KINDS = listOf("credit card", "card", "bill", "emi", "loan", "insurance", "premium", "rent", "electricity",
        "recharge", "subscription", "medicine", "birthday", "tax", "fee", "school")

    private fun days(n: String, unit: String): Int {
        val k = NUM[n] ?: n.toIntOrNull() ?: 1
        return k * when (unit) { "week" -> 7; "month" -> 30; "year" -> 365; else -> 1 }
    }

    /**
     * Destructive wording about a bill without the word "reminder" is ambiguous:
     * never treat it as a request to delete either the bill or its reminder.
     */
    fun clarification(text: String): String? {
        val s = " " + text.lowercase().replace(Regex("\\s+"), " ").trim() + " "
        if (!DEL.containsMatchIn(s)) return null
        if (REM.containsMatchIn(s)) return null
        if (Regex("\\b(bills?|dues?|emi|loan|credit card|insurance|premium|rent|electricity|recharge|subscription)\\b").containsMatchIn(s))
            return "Do you mean remove only the reminders for these bills, or delete the actual bill records? I will not change either until you confirm. If you mean reminders, say: \"Remove bill reminders older than a week.\""
        if (Regex("\\b(all|everything|each)\\b").containsMatchIn(s))
            return "What would you like me to remove — a reminder, task, document or another record? Nothing has been changed."
        return null
    }

    fun parse(text: String): Ask? {
        val s = " " + text.lowercase().replace(Regex("\\s+"), " ").trim() + " "
        if (!REM.containsMatchIn(s)) return null
        val verb = when {
            DEL.containsMatchIn(s) -> Verb.DELETE
            ARCH.containsMatchIn(s) -> Verb.ARCHIVE
            DONE.containsMatchIn(s) -> Verb.MARK_DONE
            else -> return null
        }
        val older = OLDER.find(s)?.let { days(it.groupValues[2], it.groupValues[3]) }
            ?: AGO.find(s)?.let { days(it.groupValues[1], it.groupValues[2]) }
        val overdue = Regex("\\b(overdue|past|old|expired|missed|previous)\\b").containsMatchIn(s) || older != null
        val kw = ArrayList<String>()
        for (k in KINDS) if (Regex("\\b" + k + "s?\\b").containsMatchIn(s) && kw.none { it.contains(k) }) kw.add(k)
        return Ask(verb, Target.REMINDERS, older, overdue, kw, Regex("\\b(all|every|each)\\b").containsMatchIn(s))
    }

    data class Rem(val id: String, val title: String, val category: String, val dateMillis: Long?, val done: Boolean)

    /** The reminders the request covers. Without a date limit or "all", nothing upcoming is ever selected. */
    fun select(ask: Ask, rems: List<Rem>, now: Long): List<Rem> = rems.filter { r ->
        val d = r.dateMillis
        val dateOk = when {
            ask.olderThanDays != null -> d != null && d < now - ask.olderThanDays * 86_400_000L
            ask.overdueOnly -> d != null && d < now
            ask.all -> true
            else -> false
        }
        val text = (r.title + " " + r.category).lowercase()
        dateOk && (ask.keywords.isEmpty() || ask.keywords.any { k -> text.contains(k) || (k == "bill" && Regex("\\b(emi|card|electricity|recharge|rent|premium|insurance|due)\\b").containsMatchIn(text)) })
    }
}
