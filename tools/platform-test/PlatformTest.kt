import com.familyhub.app.core.platform.PermissionEngine
import com.familyhub.app.core.platform.PermissionEngine.Actor
import com.familyhub.app.core.platform.PermissionEngine.ActorKind
import com.familyhub.app.core.platform.PermissionEngine.Op
import com.familyhub.app.core.platform.PermissionEngine.Space
import com.familyhub.app.core.platform.PermissionEngine.SpaceKind
import com.familyhub.app.core.platform.PermissionEngine.Approver
import com.familyhub.app.core.platform.Gateway
import com.familyhub.app.core.platform.Automations
import com.familyhub.app.core.platform.AiRouting
import com.familyhub.app.core.platform.ApprovalExecutionRules as FAR
import com.familyhub.app.core.platform.ActionIntent as A

var fails = 0
fun check(name: String, ok: Boolean) { println("CHECK $name: " + if (ok) "PASS" else "FAIL"); if (!ok) fails++ }

fun main() {
    val fam = Space(SpaceKind.FAMILY, "f1")
    val me = Space(SpaceKind.PERSONAL, "u1")
    val adult = Actor("u1")
    val viewer = Actor("u2", perms = mapOf("finance" to "view", "documents" to "none"))
    val child = Actor("c1", isChild = true)
    val admin = Actor("a1", isAdmin = true, perms = mapOf("finance" to "none"))

    // Mirrors Permissions.kt and the rules
    check("adult writes finance", PermissionEngine.decide(adult, fam, "finance", Op.WRITE).let { it.allowed && !it.needsApproval })
    check("view-only cannot write", !PermissionEngine.decide(viewer, fam, "finance", Op.WRITE).allowed)
    check("view-only can read", PermissionEngine.decide(viewer, fam, "finance", Op.READ).allowed)
    check("none cannot read", !PermissionEngine.decide(viewer, fam, "documents", Op.READ).allowed)
    check("admin ignores section limits", PermissionEngine.decide(admin, fam, "finance", Op.WRITE).allowed)
    check("only admins do admin things", !PermissionEngine.decide(adult, fam, null, Op.ADMIN).allowed && PermissionEngine.decide(admin, fam, null, Op.ADMIN).allowed)
    check("personal records only for the owner", !PermissionEngine.decide(viewer, me, "finance", Op.READ, ownerUid = "u1").allowed)
    check("owner reads own personal records", PermissionEngine.decide(adult, me, "finance", Op.READ, ownerUid = "u1").allowed)
    // Approvals
    check("paying always needs approval", PermissionEngine.decide(adult, fam, "finance", Op.PAY).approver == Approver.SELF)
    check("sending needs approval", PermissionEngine.decide(adult, me, null, Op.SEND).needsApproval)
    check("AI writes need approval", PermissionEngine.decide(adult.copy(kind = ActorKind.AI), fam, "tasks", Op.WRITE).approver == Approver.SELF)
    check("AI reads need no approval", !PermissionEngine.decide(adult.copy(kind = ActorKind.AI), fam, "tasks", Op.READ).needsApproval)
    // Children
    check("child adds a task freely", !PermissionEngine.decide(child, fam, "tasks", Op.WRITE).needsApproval)
    check("child finance write waits for a guardian", PermissionEngine.decide(child, fam, "finance", Op.WRITE).approver == Approver.GUARDIAN)
    check("child purchase waits for a guardian", PermissionEngine.decide(child, fam, "finance", Op.PURCHASE).approver == Approver.GUARDIAN)
    check("child opening an outside site waits for a guardian", PermissionEngine.decide(child, me, null, Op.OPEN_EXTERNAL).approver == Approver.GUARDIAN)
    check("child via AI still waits for a guardian", PermissionEngine.decide(child.copy(kind = ActorKind.AI), fam, "documents", Op.WRITE).approver == Approver.GUARDIAN)
    check("child cannot approve own request", !PermissionEngine.canApprove("c1", "c1", false, setOf("c1"), true))
    check("another child cannot approve", !PermissionEngine.canApprove("c2", "c1", true, emptySet(), true))
    check("admin parent can approve", PermissionEngine.canApprove("a1", "c1", true, emptySet(), false))
    check("named guardian can approve", PermissionEngine.canApprove("g1", "c1", false, setOf("g1"), false))
    check("adult who is not a guardian cannot approve", !PermissionEngine.canApprove("u9", "c1", false, setOf("g1"), false))
    // Plugins
    check("plugin limited to declared sections", !PermissionEngine.decide(adult.copy(kind = ActorKind.PLUGIN, pluginScopes = setOf("tasks")), fam, "finance", Op.READ).allowed)
    check("plugin uses a declared section", PermissionEngine.decide(adult.copy(kind = ActorKind.PLUGIN, pluginScopes = setOf("tasks")), fam, "tasks", Op.READ).allowed)
    // Emergency stop
    check("emergency stop blocks agents", !PermissionEngine.decide(adult.copy(kind = ActorKind.AGENT), fam, "tasks", Op.WRITE, emergencyStop = true).allowed)
    check("emergency stop blocks outside actions", !PermissionEngine.decide(adult, me, null, Op.OPEN_EXTERNAL, emergencyStop = true).allowed)
    check("emergency stop keeps the person's own edits", PermissionEngine.decide(adult, fam, "tasks", Op.WRITE, emergencyStop = true).allowed)
    check("emergency stop keeps reading", PermissionEngine.decide(adult.copy(kind = ActorKind.AI), fam, "tasks", Op.READ, emergencyStop = true).allowed)

    // Gateway
    val a = Gateway.Action(Op.PAY, "finance", "Ravi", "Rent", 1_500_000)
    val ap = Gateway.Approval(Gateway.fingerprint(a), 1000)
    check("approval valid for the same action", Gateway.approvalValid(ap, a, 2000))
    check("changed amount needs a new approval", !Gateway.approvalValid(ap, a.copy(amountPaise = 1_600_000), 2000))
    check("changed recipient needs a new approval", !Gateway.approvalValid(ap, a.copy(target = "Asha"), 2000))
    check("old approval expires", !Gateway.approvalValid(ap, a, 1000 + 11 * 60_000L))
    check("no approval is not valid", !Gateway.approvalValid(null, a, 2000))

    // Automations
    val day = 86_400_000L; val now = 100 * day
    val docRule = Automations.TEMPLATES.first { it.id == "tpl_docs" }
    val doc = Automations.Item("d1", "document", "Passport", now + 20 * day, null, false, now - 50 * day)
    val far = doc.copy(id = "d2", dueMillis = now + 60 * day)
    check("due-soon matches within 30 days", Automations.matches(docRule, doc, now))
    check("due-soon ignores far dates", !Automations.matches(docRule, far, now))
    check("other types ignored", !Automations.matches(docRule, doc.copy(type = "note"), now))
    check("automation-made records never re-trigger", !Automations.matches(docRule, doc.copy(source = "automation"), now))
    check("done items ignored", !Automations.matches(docRule, doc.copy(done = true), now))
    val big = Automations.TEMPLATES.first { it.id == "tpl_big" }
    check("automation reads current INR field", Automations.amountOf(mapOf("amountInr" to 25_000.0)) == 25_000.0)
    check("automation retains legacy imported amounts", Automations.amountOf(mapOf("amount" to 12_000.0)) == 12_000.0)
    check("current amount wins over a stale legacy value", Automations.amountOf(mapOf("amountInr" to 0.0, "amount" to 12_000.0)) == 0.0)
    check("current-schema expense triggers amount rule", Automations.matches(big, Automations.Item("e-current", "EXPENSE", "Laptop", null,
        Automations.amountOf(mapOf("amountInr" to 25_000.0)), false, now - 1000), now))
    check("big expense over limit", Automations.matches(big, Automations.Item("e1", "EXPENSE", "TV", null, 25_000.0, false, now - 1000), now))
    check("small expense ignored", !Automations.matches(big, Automations.Item("e2", "EXPENSE", "Tea", null, 20.0, false, now - 1000), now))
    val overdue = Automations.TEMPLATES.first { it.id == "tpl_overdue" }
    check("overdue task matches", Automations.matches(overdue, Automations.Item("t1", "TASK", "Pay fee", now - 3 * day, null, false, now - 9 * day), now))
    val p1 = Automations.plan(listOf(docRule), listOf(doc, far), emptySet(), emptyList(), now)
    check("plan picks new matches", p1.size == 1)
    check("plan never repeats a run", Automations.plan(listOf(docRule), listOf(doc), setOf(Automations.runKey(docRule, doc)), emptyList(), now).isEmpty())
    val many = (1..50).map { doc.copy(id = "x$it") }
    check("rate limit caps runs per hour", Automations.plan(listOf(docRule), many, emptySet(), List(15) { now - 1000 }, now).size == 5)
    val morning = Automations.TEMPLATES.first { it.id == "tpl_morning" }
    check("daily rule after its hour", Automations.dailyDue(morning, null, now, 8))
    check("daily rule not before its hour", !Automations.dailyDue(morning, null, now, 6))
    check("daily rule once a day", !Automations.dailyDue(morning, now / day, now, 9))
    val returns = Automations.TEMPLATES.first { it.id == "tpl_return" }
    val orderAlert = Automations.Item("al:orders:Shoes", "order", "Shoes", now + day, null, false, 0L)
    val returnWindow = Automations.Item("ord:shoes", "order", "Return Shoes", now + 2 * day,
        Automations.amountOf(mapOf("amount" to 1200.0)), false, now - day)
    val orderSources = listOf(orderAlert).filter { Automations.includeGenericAlert(it.type) } + returnWindow
    check("generic document alerts remain eligible", Automations.includeGenericAlert("document"))
    check("order delivery alert does not duplicate return source", Automations.plan(listOf(returns), orderSources, emptySet(), emptyList(), now).size == 1)
    check("native order amount remains supported", returnWindow.amount == 1200.0)
    check("returned orders no longer trigger", Automations.plan(listOf(returns), listOf(returnWindow.copy(done = true)), emptySet(), emptyList(), now).isEmpty())

    // AI routing
    val connected = setOf("gemini", "openai")
    val price = mapOf("gemini" to 0.1, "openai" to 0.6, "anthropic" to 1.0)
    check("manual uses only the chosen provider", AiRouting.order(AiRouting.Mode.MANUAL, "openai", connected, setOf("gemini"), price) == listOf("openai"))
    check("manual with an unconnected choice uses nothing", AiRouting.order(AiRouting.Mode.MANUAL, "anthropic", connected, emptySet(), price).isEmpty())
    check("preferred falls back only to allowed", AiRouting.order(AiRouting.Mode.PREFERRED, "openai", connected, emptySet(), price) == listOf("openai"))
    check("preferred then allowed fallback", AiRouting.order(AiRouting.Mode.PREFERRED, "openai", connected, setOf("gemini"), price) == listOf("openai", "gemini"))
    check("auto cheapest first, connected only", AiRouting.order(AiRouting.Mode.AUTO, "openai", connected, setOf("gemini", "anthropic"), price) == listOf("gemini", "openai"))
    check("cost estimate", kotlin.math.abs(AiRouting.cost(1_000_000, 500_000, 0.15, 0.6) - 0.45) < 1e-9)
    check("health needs consent", !AiRouting.mayShare("health", emptySet(), "openai") && AiRouting.mayShare("health", setOf("openai:health"), "openai"))
    check("tasks need no consent", AiRouting.mayShare("tasks", emptySet(), "openai"))
    check("free-only manual blocks paid OpenAI", AiRouting.order(AiRouting.Mode.MANUAL, "openai", connected, setOf("gemini"), price, freeOnly = true).isEmpty())
    check("free-only preferred filters paid primary and fallbacks", AiRouting.order(AiRouting.Mode.PREFERRED, "anthropic", setOf("anthropic", "gemini", "groq"), setOf("openai", "groq"), price, freeOnly = true) == listOf("groq"))
    check("free-only auto never selects paid providers", AiRouting.order(AiRouting.Mode.AUTO, "openai", setOf("openai", "anthropic", "gemini", "groq", "openrouter"), setOf("openai", "anthropic", "gemini", "groq", "openrouter"), price, freeOnly = true).toSet() == setOf("gemini", "groq", "openrouter"))
    val basic = "General question"
    val familyRequest = "Family summary, family memory and prior family reply"
    val familyRoute = AiRouting.order(AiRouting.Mode.PREFERRED, "gemini", setOf("gemini", "groq"), setOf("groq"), price, freeOnly = true)
    val attempts = mutableListOf<Pair<String, String>>()
    val fallbackAnswer = familyRoute.firstNotNullOfOrNull { provider ->
        val request = AiRouting.requestForProvider(provider, emptySet(), basic, familyRequest)
        attempts += provider to request
        // Simulate Gemini failing and Groq returning an answer.
        request.takeIf { provider == "groq" }
    }
    check("fallback after failure receives only the request without family context",
        attempts == listOf("gemini" to familyRequest, "groq" to basic) && fallbackAnswer == basic)
    check("an explicitly consented fallback receives family context",
        AiRouting.requestForProvider("groq", setOf("groq:family"), basic, familyRequest) == familyRequest)
    check("an unrelated provider's consent cannot authorize a fallback",
        AiRouting.requestForProvider("openrouter", setOf("groq:family"), basic, familyRequest) == basic)
    check("a chat with Family data off shares no family context even with Gemini",
        AiRouting.requestForProvider("gemini", emptySet(), basic, null) == basic)

    learningChecks()
    approvalExecutionChecks()
    // Action gateway: deletion requests are recognised, never answered as "show bills".
    val a1 = A.parse("Remove all bill reminders older than a week")
    check("gateway: delete old bill reminders understood", a1 != null && a1.verb == A.Verb.DELETE && a1.olderThanDays == 7 && "bill" in a1.keywords)
    check("gateway: ambiguous old bill removal asks what to remove", A.parse("Remove due bills older than a week") == null && A.clarification("Remove due bills older than a week") != null)
    check("gateway: explicit bill reminder deletion remains actionable", A.clarification("Remove all bill reminders older than a week") == null)
    check("gateway: vague remove all asks for target", A.clarification("remove all") != null)
    check("gateway: old credit-card bill removal is clarified", A.clarification("Remove due credit card bills older than a month") != null)
    check("gateway: insurance due removal is clarified", A.clarification("Delete all insurance dues") != null)
    check("gateway: subscription due removal is clarified", A.clarification("Clear old subscription dues") != null)
    check("gateway: ordinary bill questions are not clarified as deletion", A.clarification("Show my upcoming electricity bills") == null)
    check("gateway: explicit reminder wording bypasses clarification", A.clarification("Delete overdue insurance reminders") == null)
    check("gateway: old utility bill removal asks before any change", A.clarification("Clear overdue electricity bill") != null)
    check("gateway: subscription due removal asks before any change", A.clarification("Erase old subscription dues") != null)
    check("gateway: insurance premium removal asks before any change", A.clarification("Remove old insurance premiums") != null)
    check("gateway: a normal insurance enquiry is not destructive", A.clarification("Show my pending insurance premiums") == null)
    check("gateway: explicit card reminder removal remains actionable", A.clarification("Get rid of overdue card bill reminders") == null)
    check("gateway: questions are not actions", A.parse("Show my upcoming bills") == null && A.parse("which reminders are due today") == null)
    check("gateway: Hinglish delete", A.parse("purane reminders hatao 2 weeks old")?.let { it.verb == A.Verb.DELETE && it.olderThanDays == 14 } == true)
    check("gateway: archive and mark done", A.parse("archive overdue reminders")?.verb == A.Verb.ARCHIVE && A.parse("mark the card reminders as done")?.verb == A.Verb.MARK_DONE)
    val gd = 86_400_000L; val gn = 100 * gd
    val rems = listOf(A.Rem("1", "HDFC card bill", "", gn - 10 * gd, false), A.Rem("2", "Electricity", "Bills", gn - 3 * gd, false),
        A.Rem("3", "Call mom", "", gn - 20 * gd, false), A.Rem("4", "Card bill", "", gn + 2 * gd, false))
    check("gateway: only bill reminders older than a week", A.select(a1!!, rems, gn).map { it.id } == listOf("1"))
    check("gateway: never selects upcoming without a date limit", A.select(A.parse("delete reminders")!!, rems, gn).isEmpty())
    check("gateway: overdue reminders", A.select(A.parse("delete overdue reminders")!!, rems, gn).map { it.id } == listOf("1", "2", "3"))
    check("Gemini Flash Lite is eligible", AiRouting.isFreeModel("gemini", "gemini-3.5-flash-lite"))
    check("Gemini Pro is blocked", !AiRouting.isFreeModel("gemini", "gemini-pro-latest"))
    check("OpenRouter free route is eligible", AiRouting.isFreeModel("openrouter", "openrouter/free"))
    check("OpenRouter automatic billing route is blocked", !AiRouting.isFreeModel("openrouter", "openrouter/auto"))
    check("Groq free tier model is eligible", AiRouting.isFreeModel("groq", AiRouting.GROQ_FREE_MODEL))
    check("retired Groq model is blocked", !AiRouting.isFreeModel("groq", "llama-3.3-70b-versatile"))
    check("rolling Gemini alias is blocked", !AiRouting.isFreeModel("gemini", "gemini-flash-lite-latest"))
    check("unknown Groq model is blocked", !AiRouting.isFreeModel("groq", "unreviewed-model"))
    check("OpenAI route is blocked", !AiRouting.isFreeModel("openai", "gpt-4o-mini"))
    check("Anthropic route is blocked", !AiRouting.isFreeModel("anthropic", "claude-haiku-4-5"))
    println(if (fails == 0) "ALL PASSED" else "$fails FAILED")
    if (fails > 0) kotlin.system.exitProcess(1)
}

fun learningChecks() {
    val day = 86_400_000L
    val c = com.familyhub.app.core.platform.Learning.Card("c", 1, 0)
    val up = com.familyhub.app.core.platform.Learning.review(c, true, 10 * day)
    check("knew it moves up a box", up.box == 2 && up.nextReview == 13 * day)
    check("missed goes back to box 1", com.familyhub.app.core.platform.Learning.review(up.copy(box = 4), false, 10 * day).box == 1)
    check("box never above 5", com.familyhub.app.core.platform.Learning.review(c.copy(box = 5), true, 0).box == 5)
    check("due cards only", com.familyhub.app.core.platform.Learning.due(listOf(c, up), 11 * day).map { it.id } == listOf("c"))
    val D = com.familyhub.app.core.platform.Decisions
    check("options parsed", D.parseOptions("Goa, Manali\nGoa ,  ") == listOf("Goa", "Manali"))
    check("leader by votes", D.leader(listOf("Goa", "Manali"), mapOf("a" to "Goa", "b" to "Goa", "c" to "Manali")) == "Goa")
    check("tie has no leader", D.leader(listOf("Goa", "Manali"), mapOf("a" to "Goa", "b" to "Manali")) == null)
    check("no votes no leader", D.leader(listOf("Goa"), emptyMap()) == null)
}

fun approvalExecutionChecks() {
    val day = 86_400_000L
    val now = FAR.startOfDay(1_800_000_000_000L) + 12 * 3_600_000L
    val payload: Map<String, Any?> = mapOf("act" to "CREATE_REMINDER", "title" to "School visit", "dueMillis" to now + 4 * day,
        "key" to "run", "ruleId" to "rule", "ruleName" to "School reminder")
    val request: Map<String, Any?> = mapOf("requesterUid" to "alice", "requesterName" to "Alice", "title" to "School visit", "detail" to "Next week",
        "kind" to "automation", "payload" to payload, "status" to "approved", "createdAt" to now - day,
        "guardians" to listOf("guardian"), "decidedByUid" to "guardian", "decidedByName" to "Guardian", "decidedAt" to now - 1000)
    val reminder = FAR.parse(request)
    val output = FAR.output(reminder, "alice", now)
    check("family approval: native reminder fields and date", output.collection == "items" && output.data["type"] == "reminder" &&
        output.data["dateMillis"] == now + 3 * day && output.data["time"] == "09:00" && output.data["repeat"] == "Once" &&
        output.data["createdByUid"] == "alice" && output.data["source"] == "automation")
    check("family approval: reminder day never precedes today", FAR.output(reminder.copy(dueMillis = now - 4 * day), "alice", now).data["dateMillis"] == now)
    val task = FAR.output(reminder.copy(act = Automations.Act.CREATE_TASK), "alice", now)
    check("family approval: task fields preserve actual due date", task.collection == "tasks" && task.data["type"] == "TASK" &&
        task.data["dueDateMillis"] == now + 4 * day && task.data["isCompleted"] == false && task.data["status"] == "Pending")
    check("family approval: a task's overdue date is not silently changed", FAR.output(reminder.copy(act = Automations.Act.CREATE_TASK, dueMillis = now - day), "alice", now).data["dueDateMillis"] == now - day)
    check("family approval: missing task date uses today", FAR.output(reminder.copy(act = Automations.Act.CREATE_TASK, dueMillis = null), "alice", now).data["dueDateMillis"] == now)
    check("family approval: unsupported connector remains unexecuted", runCatching { FAR.parse(request + ("kind" to "connector")) }.isFailure)
    check("family approval: unknown automation remains unexecuted", runCatching { FAR.parse(request + ("payload" to (payload + ("act" to "PURCHASE")))) }.isFailure)
    check("family approval: future payload fields fail closed", runCatching { FAR.parse(request + ("payload" to (payload + ("url" to "https://example.com")))) }.isFailure)
    check("family approval: invalid dates fail closed", listOf<Any>(Double.NaN, now.toDouble() + 0.5, "tomorrow").all { invalid ->
        runCatching { FAR.parse(request + ("payload" to (payload + ("dueMillis" to invalid)))) }.isFailure
    })
    val notify = FAR.parse(request + ("payload" to (payload + ("act" to "NOTIFY"))))
    val focus = FAR.parse(request + ("payload" to (payload + ("act" to "ADD_TO_PLANNER"))))
    check("family approval: local actions remain supported without a cloud output", !notify.cloud && !focus.cloud && runCatching { FAR.output(notify, "alice", now) }.isFailure)
    val requester: Map<String, Any?> = mapOf("status" to "ACTIVE", "guardians" to listOf("guardian"))
    val adult: Map<String, Any?> = mapOf("status" to "ACTIVE", "child" to false, "role" to "ADULT", "isAdmin" to false)
    check("family approval: active assigned guardian", FAR.decisionAuthority("guardian", request, requester, adult, "owner"))
    check("family approval: removing guardian revokes decision authority", !FAR.decisionAuthority("guardian", request, requester + ("guardians" to emptyList<String>()), adult, "owner"))
    check("family approval: a removed requester cannot execute", !FAR.decisionAuthority("guardian", request, requester + ("status" to "LEFT"), adult, "owner"))
    check("family approval: a removed approver cannot authorise", !FAR.decisionAuthority("guardian", request, requester, adult + ("status" to "LEFT"), "owner"))
    check("family approval: CHILD role and flag each block approval", !FAR.decisionAuthority("guardian", request, requester, adult + ("role" to "CHILD"), "owner") &&
        !FAR.decisionAuthority("guardian", request, requester, adult + ("child" to true), "owner"))
    check("family approval: nobody approves their own request", !FAR.decisionAuthority("alice", request, requester, adult + ("isAdmin" to true), "alice"))
    check("family approval: active adult owner can approve", FAR.decisionAuthority("owner", request, requester, adult, "owner"))
    val signature = FAR.signature(request)
    check("family approval: status completion preserves the exact reviewed signature", signature == FAR.signature(request + ("status" to "done")))
    check("family approval: changed title or deciding adult invalidates signature", signature != FAR.signature(request + ("payload" to (payload + ("title" to "Different action")))) &&
        signature != FAR.signature(request + ("decidedByUid" to "other")))
    check("family approval: map order does not change signature", signature == FAR.signature(request.entries.reversed().associate { it.toPair() }))
    check("family approval: deterministic output is family-specific and unambiguous", FAR.outputId("a", "b_c") != FAR.outputId("a_b", "c") && FAR.outputId("f", "r") == FAR.outputId("f", "r"))
    check("family approval: a local retry skips an already executed action", FAR.requiresLocalRun(signature, null) && !FAR.requiresLocalRun(signature, signature))
    check("family approval: changed local action cannot reuse a completion marker", runCatching { FAR.requiresLocalRun(signature, "different") }.isFailure)
    check("family approval: local markers isolate accounts and families", FAR.localMarker("alice", "f", "r") != FAR.localMarker("bob", "f", "r") &&
        FAR.localMarker("alice", "f", "r") != FAR.localMarker("alice", "other", "r"))
    check("day focus: account-specific keys resist Java hash collisions", "Aa".hashCode() == "BB".hashCode() && FAR.focusKey("Aa", now) != FAR.focusKey("BB", now))
    check("day focus: legacy unowned draft is never selected", FAR.focusKey("alice", now) != "focus_$now" && runCatching { FAR.focusKey("", now) }.isFailure)
    check("family approval: invalid paths are rejected", !FAR.validId("../request") && !FAR.validId("__reserved__") && FAR.validId("request-id"))
}
