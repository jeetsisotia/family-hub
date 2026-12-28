package com.familyhub.app.core.agent

import java.security.MessageDigest

/**
 * Plain rules for the assistant's agent: which steps need the person's approval, how a task moves from step to
 * step, and how job applications are tracked without duplicates. No Android code, so tools/agent-test runs it.
 *
 * The agent never presses a final Book, Pay, Apply, Send or Share button by itself in any mode: those steps always
 * end with the person tapping the service's own button. A task is only "Done" when the person confirms the
 * service showed its own confirmation.
 */
object AgentLogic {

    enum class Mode(val label: String, val about: String) {
        ASSIST("Assist", "Prepares and explains. You do every step yourself."),
        APPROVAL("Approval", "Prepares each step and waits for your Approve before opening or filling anything."),
        TRUSTED("Trusted automation", "Opens pages and fills non-sensitive fields without asking. Bookings, purchases, payments, applications, messages and sharing still wait for you.")
    }

    /** Kinds of step. The sensitive ones always need the person, whatever the mode. */
    enum class StepKind(val label: String, val sensitive: Boolean) {
        PREPARE("Prepare details", false),
        /** Save a record in ALZÉRA (trip, reminder, note). Waits in Assist and Approval modes. */
        SAVE_RECORD("Save to SARAH AI", false),
        OPEN_PAGE("Open a page", false),
        READ_PAGE("Read the page you are on", false),
        FILL_FORM("Fill in a form", false),
        BOOK("Book", true),
        PURCHASE("Buy", true),
        PAY("Pay", true),
        SUBMIT_APPLICATION("Submit an application", true),
        SEND_MESSAGE("Send a message", true),
        SHARE("Share", true),
        CONFIRM_RESULT("Confirm the result", true)
    }

    enum class StepState { WAITING, NEEDS_APPROVAL, APPROVED, RUNNING, DONE, SKIPPED, FAILED }
    enum class TaskState { DRAFT, RUNNING, PAUSED, NEEDS_YOU, DONE, CANCELLED, FAILED }

    data class Step(val kind: StepKind, val title: String, val detail: String = "", val state: StepState = StepState.WAITING, val note: String = "", val agentId: String = "assistant")

    data class Task(
        val id: String,
        val title: String,
        val workflow: String,
        val steps: List<Step>,
        val state: TaskState = TaskState.DRAFT,
        val createdAt: Long = 0L,
        val updatedAt: Long = 0L,
        val result: String = "",
        /** Why the task cannot go on until something outside it changes (an app missing, a permission refused). */
        val blocked: String = ""
    ) {
        val current: Int get() = steps.indexOfFirst { it.state !in setOf(StepState.DONE, StepState.SKIPPED) }
        val currentStep: Step? get() = steps.getOrNull(current)
        val progress: Float get() = if (steps.isEmpty()) 0f else steps.count { it.state == StepState.DONE || it.state == StepState.SKIPPED } / steps.size.toFloat()
    }

    /** Whether this step must wait for the person. Sensitive steps always do; in Assist the person does everything. */
    fun needsApproval(kind: StepKind, mode: Mode): Boolean = when {
        kind.sensitive -> true
        mode == Mode.TRUSTED -> false
        else -> true
    }

    /** Moves to the next step: marks it as needing approval, or running when it may go ahead. */
    fun advance(t: Task, mode: Mode, now: Long = 0L): Task {
        if (t.state in setOf(TaskState.PAUSED, TaskState.CANCELLED, TaskState.DONE, TaskState.FAILED)) return t
        val i = t.current
        if (i < 0) return t.copy(state = TaskState.DONE, updatedAt = now)
        val s = t.steps[i]
        if (s.state == StepState.NEEDS_APPROVAL || s.state == StepState.RUNNING) return t
        val next = if (s.state == StepState.APPROVED || !needsApproval(s.kind, mode)) StepState.RUNNING else StepState.NEEDS_APPROVAL
        return t.copy(
            steps = t.steps.toMutableList().also { it[i] = s.copy(state = next) },
            state = if (next == StepState.NEEDS_APPROVAL) TaskState.NEEDS_YOU else TaskState.RUNNING,
            updatedAt = now
        )
    }

    fun approve(t: Task, now: Long = 0L): Task {
        if (t.state != TaskState.NEEDS_YOU) return t
        val i = t.current
        val s = t.steps.getOrNull(i) ?: return t
        if (s.state != StepState.NEEDS_APPROVAL) return t
        return t.copy(steps = t.steps.toMutableList().also { it[i] = s.copy(state = StepState.RUNNING) }, state = TaskState.RUNNING, updatedAt = now)
    }

    /** The current step finished. A confirmation step only finishes with the person's own words about the service. */
    fun complete(t: Task, note: String = "", now: Long = 0L): Task {
        if (t.state != TaskState.RUNNING) return t
        val i = t.current
        val s = t.steps.getOrNull(i) ?: return t
        if (s.state != StepState.RUNNING) return t
        val steps = t.steps.toMutableList().also { it[i] = s.copy(state = StepState.DONE, note = note) }
        val done = steps.all { it.state == StepState.DONE || it.state == StepState.SKIPPED }
        return t.copy(steps = steps, state = if (done) TaskState.DONE else TaskState.RUNNING, updatedAt = now,
            result = if (done) note.ifBlank { t.result } else t.result)
    }

    fun fail(t: Task, why: String, now: Long = 0L): Task {
        if (t.state != TaskState.RUNNING) return t
        val i = t.current
        val s = t.steps.getOrNull(i) ?: return t
        if (s.state != StepState.RUNNING) return t
        return t.copy(steps = t.steps.toMutableList().also { it[i] = s.copy(state = StepState.FAILED, note = why) },
            state = TaskState.FAILED, updatedAt = now, result = why)
    }

    /** A failed step can be tried again. */
    fun retry(t: Task, now: Long = 0L): Task {
        if (t.state != TaskState.FAILED) return t
        val i = t.steps.indexOfFirst { it.state == StepState.FAILED }
        if (i < 0) return t
        return t.copy(steps = t.steps.toMutableList().also { it[i] = it[i].copy(state = StepState.WAITING, note = "") },
            state = TaskState.RUNNING, updatedAt = now, result = "")
    }

    fun pause(t: Task, now: Long = 0L) = if (t.state in setOf(TaskState.RUNNING, TaskState.NEEDS_YOU, TaskState.DRAFT)) t.copy(state = TaskState.PAUSED, updatedAt = now) else t
    fun resume(t: Task, now: Long = 0L): Task {
        if (t.state != TaskState.PAUSED) return t
        // Pausing does not grant approval. Restore the task state required to show its approval card.
        val state = if (t.currentStep?.state == StepState.NEEDS_APPROVAL) TaskState.NEEDS_YOU else TaskState.RUNNING
        return t.copy(state = state, blocked = "", updatedAt = now)
    }
    fun cancel(t: Task, now: Long = 0L) = if (t.state == TaskState.DONE) t else t.copy(state = TaskState.CANCELLED, updatedAt = now)

    /** The ten task-centre statuses from the master spec (§D.21), derived from the stored state; nothing is invented. */
    enum class TaskStatus(val label: String) {
        DRAFT("Draft"), AWAITING_INFO("Awaiting information"), QUEUED("Queued"), RUNNING("Running"),
        AWAITING_APPROVAL("Awaiting approval"), PAUSED("Paused"), COMPLETED("Completed"), FAILED("Failed"),
        CANCELLED("Cancelled"), BLOCKED("Blocked")
    }

    fun status(t: Task): TaskStatus {
        val s = t.currentStep
        return when (t.state) {
            TaskState.DRAFT -> TaskStatus.DRAFT
            TaskState.DONE -> TaskStatus.COMPLETED
            TaskState.CANCELLED -> TaskStatus.CANCELLED
            TaskState.FAILED -> TaskStatus.FAILED
            TaskState.PAUSED -> if (t.blocked.isNotBlank()) TaskStatus.BLOCKED else TaskStatus.PAUSED
            TaskState.NEEDS_YOU -> if (s?.state == StepState.NEEDS_APPROVAL) TaskStatus.AWAITING_APPROVAL else TaskStatus.AWAITING_INFO
            TaskState.RUNNING -> when {
                s == null -> TaskStatus.RUNNING
                s.state == StepState.WAITING || s.state == StepState.APPROVED -> TaskStatus.QUEUED
                // A booking, payment or application happens in the other service: SARAH waits for the person to say how it went.
                s.state == StepState.RUNNING && s.kind.sensitive -> TaskStatus.AWAITING_INFO
                else -> TaskStatus.RUNNING
            }
        }
    }

    /** Stops a task until [why] is fixed. Only an open task can be blocked; resuming clears the reason. */
    fun block(t: Task, why: String, now: Long = 0L): Task =
        if (t.state in setOf(TaskState.DONE, TaskState.CANCELLED) || why.isBlank()) t
        else t.copy(state = TaskState.PAUSED, blocked = why.trim().take(200), updatedAt = now)

    /** Statuses that still need something: shown first in the task centre. */
    val OPEN_STATUSES = setOf(TaskStatus.DRAFT, TaskStatus.AWAITING_INFO, TaskStatus.QUEUED, TaskStatus.RUNNING,
        TaskStatus.AWAITING_APPROVAL, TaskStatus.PAUSED, TaskStatus.FAILED, TaskStatus.BLOCKED)

    fun counts(tasks: List<Task>): Map<TaskStatus, Int> = tasks.groupingBy { status(it) }.eachCount()

    /** Words that only count as a booking or application result when the person says the service showed them. */
    fun claimsSuccess(text: String): Boolean =
        Regex("(?i)\\b(booked|confirmed|applied|submitted|order placed|paid|ride (is )?on the way)\\b").containsMatchIn(text)



    /**
     * Pure account/migration policy shared by the encrypted agent store and its regression tests.
     * The returned key is a one-way identifier; raw account IDs are not used as in-memory map keys or migration markers.
     */
    object AgentStorePolicy {
        fun accountKey(uid: String): String? {
            if (uid.isBlank()) return null
            val digest = MessageDigest.getInstance("SHA-256").digest(uid.toByteArray(Charsets.UTF_8))
            return digest.joinToString("") { "%02x".format(it) }
        }

        fun schemaSupported(version: Int, currentVersion: Int): Boolean =
            version in 0..currentVersion
    }

    // ---------- Agent registry and dependency-aware orchestration ----------

    data class AgentDescriptor(val id: String, val name: String, val capabilities: Set<String>)

    object AgentRegistry {
        val all = listOf(
            AgentDescriptor("travel", "Travel agent", setOf("itinerary", "transport-search", "trip-planning")),
            AgentDescriptor("calendar", "Calendar agent", setOf("events", "dates", "reminders")),
            AgentDescriptor("finance", "Finance agent", setOf("budget", "expense-reminders")),
            AgentDescriptor("documents", "Document agent", setOf("checklists", "document-search")),
            AgentDescriptor("browser", "Browser agent", setOf("read-page", "safe-form-fill")),
            AgentDescriptor("cab", "Cab agent", setOf("ride-deep-links", "pickup-drop")),
            AgentDescriptor("jobs", "Jobs agent", setOf("job-search", "profile-match", "cover-note"))
        )
        fun get(id: String): AgentDescriptor? = all.firstOrNull { it.id == id }
    }

    object Orchestrator {
        data class Node(
            val id: String,
            val agentId: String,
            val title: String,
            val kind: StepKind,
            val detail: String = "",
            val dependsOn: Set<String> = emptySet()
        )
        data class Plan(val title: String, val workflow: String, val nodes: List<Node>)

        /** Returns all structural problems; invalid plans must never be executed. */
        fun validate(plan: Plan): List<String> {
            val errors = ArrayList<String>()
            if (plan.title.isBlank()) errors.add("Plan title is required")
            if (plan.workflow.isBlank()) errors.add("Workflow id is required")
            val ids = plan.nodes.map { it.id }
            if (ids.any { it.isBlank() }) errors.add("Every step needs an id")
            if (ids.distinct().size != ids.size) errors.add("Step ids must be unique")
            val known = ids.toSet()
            plan.nodes.forEach { n ->
                if (AgentRegistry.get(n.agentId) == null) errors.add("Unknown agent: ${n.agentId}")
                n.dependsOn.filter { it !in known }.forEach { errors.add("Missing dependency: $it") }
                if (n.id in n.dependsOn) errors.add("A step cannot depend on itself: ${n.id}")
            }
            if (errors.isNotEmpty()) return errors.distinct()
            val byId = plan.nodes.associateBy { it.id }
            val visiting = HashSet<String>()
            val visited = HashSet<String>()
            fun visit(id: String): Boolean {
                if (id in visiting) return false
                if (id in visited) return true
                visiting.add(id)
                for (dep in byId.getValue(id).dependsOn) if (!visit(dep)) return false
                visiting.remove(id); visited.add(id)
                return true
            }
            if (ids.any { !visit(it) }) errors.add("Plan contains a dependency cycle")
            return errors
        }

        /** Stable topological ordering keeps the authored order when dependencies allow it. */
        fun ordered(plan: Plan): List<Node> {
            require(validate(plan).isEmpty()) { validate(plan).joinToString("; ") }
            val remaining = plan.nodes.toMutableList()
            val done = HashSet<String>()
            val out = ArrayList<Node>()
            while (remaining.isNotEmpty()) {
                val next = remaining.firstOrNull { done.containsAll(it.dependsOn) }
                    ?: error("Plan contains a dependency cycle")
                remaining.remove(next); out.add(next); done.add(next.id)
            }
            return out
        }

        /** A node is ready only when every dependency is explicitly completed. */
        fun ready(plan: Plan, completed: Set<String>): List<Node> {
            if (validate(plan).isNotEmpty()) return emptyList()
            return plan.nodes.filter { it.id !in completed && completed.containsAll(it.dependsOn) }
        }

        fun toTask(plan: Plan, id: String, now: Long = 0L): Task {
            val steps = ordered(plan).map { n -> Step(n.kind, n.title, n.detail, agentId = n.agentId) }
            return Task(id, plan.title, plan.workflow, steps, TaskState.DRAFT, now, now)
        }
    }

    // ---------- Cab booking ----------

    data class Cab(val pickup: String, val drop: String, val service: String)

    fun cabProblems(c: Cab): List<String> = buildList {
        if (c.drop.isBlank()) add("Where to?")
        if (c.service.lowercase() !in setOf("uber", "ola", "rapido")) add("Pick Uber, Ola or Rapido")
        if (c.pickup.isNotBlank() && c.pickup.trim().equals(c.drop.trim(), ignoreCase = true)) add("Pickup and drop are the same")
    }

    fun cabSteps(c: Cab): List<Step> = listOf(
        Step(StepKind.PREPARE, "Check pickup and drop", (c.pickup.ifBlank { "Current location" }) + " → " + c.drop, agentId = "cab"),
        Step(StepKind.OPEN_PAGE, "Open ${c.service.replaceFirstChar { it.uppercase() }} with the drop filled in", "Uses the app if installed, else its website", agentId = "cab"),
        Step(StepKind.BOOK, "You compare the fare and tap Book in ${c.service.replaceFirstChar { it.uppercase() }}", "SARAH AI never taps Book or pays", agentId = "cab"),
        Step(StepKind.CONFIRM_RESULT, "Tell SARAH AI what the app showed", "Only then is the ride marked booked", agentId = "cab")
    )

    // ---------- Job search on the official sites ----------

    /** A job site, its search link, and the Android app that can open it (D05). */
    /**
     * A job site, its Android app, and whether it opens inside SARAH AI's browser ([embeds]). UAT of build 244: job
     * searches open in SARAH AI's own browser by default, so the search and the agent stay one Back away. LinkedIn
     * refuses embedded browsers (it showed a blank page, D05), so it alone goes to the LinkedIn app or the phone's
     * browser, with that reason shown. Nothing here gets around a site's sign-in or limits.
     */
    data class JobSite(val id: String, val label: String, val pkg: String, val embeds: Boolean = true)

    val JOB_SITES = listOf(
        JobSite("linkedin", "LinkedIn", "com.linkedin.android", embeds = false),
        JobSite("naukri", "Naukri", "naukriApp.appModules.login"),
        JobSite("indeed", "Indeed", "com.indeed.android.jobsearch"),
        JobSite("glassdoor", "Glassdoor", "com.glassdoor.app"),
        JobSite("foundit", "foundit", "com.monsterindia.seeker.views"),
        JobSite("google", "Google Jobs", "")
    )

    private fun enc(s: String) = java.net.URLEncoder.encode(s.trim(), "UTF-8")
    private fun slug(s: String) = s.trim().lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-')

    /** The search page for [keywords] in [location] on a site, or null when there is nothing to search for. */
    fun jobSearchUrl(site: String, keywords: String, location: String): String? {
        val k = keywords.trim(); val l = location.trim()
        if (k.isBlank()) return null
        return when (site) {
            "linkedin" -> "https://www.linkedin.com/jobs/search/?keywords=${enc(k)}" + (if (l.isNotBlank()) "&location=${enc(l)}" else "")
            "naukri" -> "https://www.naukri.com/${slug(k)}-jobs" + (if (l.isNotBlank()) "-in-${slug(l)}" else "")
            "indeed" -> "https://in.indeed.com/jobs?q=${enc(k)}" + (if (l.isNotBlank()) "&l=${enc(l)}" else "")
            "glassdoor" -> "https://www.glassdoor.co.in/Job/jobs.htm?sc.keyword=${enc(k)}" + (if (l.isNotBlank()) "&locKeyword=${enc(l)}" else "")
            "foundit" -> "https://www.foundit.in/srp/results?query=${enc(k)}" + (if (l.isNotBlank()) "&locations=${enc(l)}" else "")
            "google" -> "https://www.google.com/search?q=${enc(k + " jobs" + if (l.isNotBlank()) " in $l" else "")}&ibp=htl;jobs"
            else -> null
        }
    }

    // ---------- Job applications ----------

    data class Job(val company: String, val role: String, val url: String = "", val status: String = "Saved", val appliedAt: Long = 0L)

    val JOB_STATUSES = listOf("Saved", "Preparing", "Ready for review", "Applied", "Interview", "Offer", "Rejected", "Withdrawn")

    /** The same job, by its link or by company and role, ignoring case, spaces and tracking parameters. */
    fun jobKey(j: Job): String {
        val u = j.url.trim().lowercase().substringBefore('?').substringBefore('#').trimEnd('/')
        val id = Regex("linkedin\\.com/jobs/view/(\\d+)").find(u)?.groupValues?.get(1)
        if (id != null) return "li:$id"
        if (u.isNotBlank()) return "url:" + u.removePrefix("https://").removePrefix("http://").removePrefix("www.")
        return "cr:" + norm(j.company) + "|" + norm(j.role)
    }

    private fun norm(s: String) = s.lowercase().replace(Regex("[^a-z0-9]+"), " ").trim()

    fun applicationTitle(j: Job) = "Apply: ${j.role} at ${j.company}"

    /** The application task already prepared for this job and still open, so Prepare application opens it instead of making a second one. */
    fun openApplication(j: Job, tasks: List<Task>): Task? = tasks.firstOrNull {
        it.workflow == "job" && it.title == applicationTitle(j) && it.state !in setOf(TaskState.DONE, TaskState.CANCELLED, TaskState.FAILED)
    }

    /** Checks an edited job: company and role are needed, and it must not become a copy of another tracked job. Null when fine. */
    fun editProblem(edited: Job, original: Job, all: List<Job>): String? = when {
        edited.company.isBlank() || edited.role.isBlank() -> "Company and role are needed."
        isDuplicate(edited, all.filter { it != original }) -> "You are already tracking this job."
        else -> null
    }

    fun isDuplicate(j: Job, existing: List<Job>): Boolean {
        val k = jobKey(j)
        val cr = "cr:" + norm(j.company) + "|" + norm(j.role)
        return existing.any { jobKey(it) == k || ("cr:" + norm(it.company) + "|" + norm(it.role)) == cr }
    }

    /** What is still missing from the career profile before an application can be prepared. */
    fun profileGaps(fields: Map<String, String>): List<String> =
        listOf("name" to "Full name", "email" to "Email", "phone" to "Phone", "headline" to "Headline", "experience" to "Work experience", "skills" to "Skills")
            .filter { fields[it.first].isNullOrBlank() }.map { it.second }

    fun jobSteps(j: Job): List<Step> = listOf(
        Step(StepKind.PREPARE, "Match your profile to ${j.role} at ${j.company}", "Uses only what is in your career profile", agentId = "jobs"),
        Step(StepKind.PREPARE, "Draft a cover note for you to edit", "Nothing is invented: gaps are marked [add]", agentId = "jobs"),
        Step(StepKind.OPEN_PAGE, "Open the job page", j.url.ifBlank { "LinkedIn job search" }, agentId = "jobs"),
        Step(StepKind.SUBMIT_APPLICATION, "You review and tap Apply or Submit on the site", "SARAH AI never submits for you", agentId = "jobs"),
        Step(StepKind.CONFIRM_RESULT, "Tell SARAH AI whether the site confirmed it", "Only then is it marked Applied", agentId = "jobs")
    )

    /** A cover note from the profile alone. Anything not in the profile is left as [add …] for the person to fill. */
    fun coverNote(p: Map<String, String>, j: Job): String {
        fun v(k: String, what: String) = p[k]?.trim().takeUnless { it.isNullOrBlank() } ?: "[add $what]"
        return buildString {
            append("Dear ${j.company} hiring team,\n\n")
            append("I would like to apply for the ${j.role} role. ")
            append("I am ${v("headline", "your headline")}.\n\n")
            append("Experience: ${v("experience", "your experience")}\n")
            append("Skills: ${v("skills", "your skills")}\n")
            p["education"]?.takeIf { it.isNotBlank() }?.let { append("Education: $it\n") }
            append("\nI would welcome the chance to talk about how I can help.\n\n")
            append("Regards,\n${v("name", "your name")}\n${v("email", "email")} · ${v("phone", "phone")}")
        }
    }

    // ---------- Trip planner: several agents on one task ----------

    data class Trip(val destination: String, val startMillis: Long, val endMillis: Long, val budget: Double?, val people: Int)

    /**
     * The flight search sent to Google Flights. Every trip field the person entered goes in: from, to, departure,
     * return and the number of travellers (D06, owner recording 5 Dec 2026: only the departure date was sent, so
     * Google chose a 4-day return and 1 adult). Dates are written with the year so they are never re-guessed.
     */
    fun flightQuery(from: String, dest: String, startMillis: Long, endMillis: Long?, people: Int?, zone: java.util.TimeZone = java.util.TimeZone.getDefault()): String {
        val df = java.text.SimpleDateFormat("d MMM yyyy", java.util.Locale.US).apply { timeZone = zone }
        return buildString {
            append("Flights")
            if (from.isNotBlank()) append(" from ").append(from.trim())
            append(" to ").append(dest.trim())
            append(" on ").append(df.format(java.util.Date(startMillis)))
            if (endMillis != null && endMillis > startMillis) append(" returning ").append(df.format(java.util.Date(endMillis)))
            else append(" one way")
            if (people != null && people > 0) append(" for ").append(people).append(if (people == 1) " adult" else " adults")
        }
    }

    /** Plain summary shown before the search opens, so the person can compare it with what the site shows. */
    fun tripSummary(from: String, dest: String, startMillis: Long, endMillis: Long?, people: Int?, zone: java.util.TimeZone = java.util.TimeZone.getDefault()): String {
        val df = java.text.SimpleDateFormat("d MMM yyyy", java.util.Locale.US).apply { timeZone = zone }
        val route = (if (from.isNotBlank()) from.trim() + " → " else "") + dest.trim()
        val dates = df.format(java.util.Date(startMillis)) + (if (endMillis != null && endMillis > startMillis) " – " + df.format(java.util.Date(endMillis)) else " (one way)")
        return "$route · $dates" + (if (people != null && people > 0) " · $people traveller" + (if (people == 1) "" else "s") else "")
    }

    fun tripProblems(t: Trip): List<String> = buildList {
        if (t.destination.isBlank()) add("Where to?")
        if (t.endMillis < t.startMillis) add("The trip ends before it starts")
        if ((t.budget ?: 0.0) < 0) add("Budget can't be negative")
        if (t.people < 1) add("At least one traveller")
    }

    /**
     * The trip workflow in the order a person plans a trip (D06, UAT of build 244): understand and confirm the trip,
     * compare flights, book on the site yourself, say what was booked, and only then add it to the calendar with a
     * payment reminder and the packing list, in one step and one approval. Nothing booking-related is saved while the
     * trip is only being planned (the recording asked to add the trip to the calendar and a budget reminder first).
     */
    fun tripSteps(t: Trip): List<Step> = Orchestrator.toTask(
        Orchestrator.Plan("Plan ${t.destination}", "trip", listOf(
            Orchestrator.Node("research", "travel", "Travel agent: check the trip details for ${t.destination}", StepKind.PREPARE, "${t.people} traveller(s)"),
            Orchestrator.Node("compare", "travel", "Travel agent: compare flights", StepKind.OPEN_PAGE, "flights", setOf("research")),
            Orchestrator.Node("book", "travel", "You compare prices and book on the site", StepKind.BOOK, "SARAH AI never books or pays", setOf("compare")),
            Orchestrator.Node("confirm", "travel", "Tell SARAH AI what was booked", StepKind.CONFIRM_RESULT, "Only then is the trip marked booked", setOf("book")),
            Orchestrator.Node("after", "calendar", "After booking: calendar, payment reminder and packing list", StepKind.SAVE_RECORD,
                if (t.budget != null) "after_booking" else "after_booking_no_budget", setOf("confirm"))
        )),
        "trip-${t.startMillis}"
    ).steps

    /** Places in India the trip planner knows (so a trip there is not suggested as international). */
    private val INDIA = setOf(
        "india", "delhi", "new delhi", "mumbai", "bombay", "bengaluru", "bangalore", "chennai", "kolkata", "hyderabad", "pune", "ahmedabad",
        "jaipur", "goa", "kochi", "cochin", "kerala", "gurugram", "gurgaon", "noida", "chandigarh", "lucknow", "varanasi", "agra", "udaipur",
        "jodhpur", "shimla", "manali", "leh", "ladakh", "srinagar", "kashmir", "rishikesh", "haridwar", "dehradun", "mussoorie", "nainital",
        "amritsar", "mysuru", "mysore", "ooty", "coorg", "pondicherry", "puducherry", "andaman", "port blair", "darjeeling", "gangtok", "shillong",
        "guwahati", "bhubaneswar", "puri", "indore", "bhopal", "nagpur", "surat", "vadodara", "visakhapatnam", "vizag", "tirupati", "madurai",
        "coimbatore", "trivandrum", "thiruvananthapuram", "munnar", "alleppey", "hampi", "khajuraho", "rameswaram", "kanyakumari", "lonavala"
    )

    /** Common destinations outside India (countries and cities) people plan from India. */
    private val ABROAD = setOf(
        "dubai", "abu dhabi", "uae", "sharjah", "singapore", "bangkok", "phuket", "pattaya", "thailand", "bali", "indonesia", "maldives", "male",
        "sri lanka", "colombo", "nepal", "kathmandu", "bhutan", "thimphu", "malaysia", "kuala lumpur", "vietnam", "hanoi", "ho chi minh",
        "london", "uk", "england", "paris", "france", "switzerland", "zurich", "europe", "italy", "rome", "germany", "amsterdam", "spain",
        "usa", "new york", "san francisco", "los angeles", "canada", "toronto", "australia", "sydney", "melbourne", "new zealand",
        "japan", "tokyo", "korea", "seoul", "hong kong", "china", "doha", "qatar", "oman", "muscat", "saudi", "riyadh", "jeddah",
        "mauritius", "seychelles", "egypt", "turkey", "istanbul", "baku", "azerbaijan", "georgia", "tbilisi", "almaty", "kazakhstan"
    )

    /**
     * Whether a trip looks international, from where it starts and where it goes: true or false when the planner
     * knows the place, null when it can't tell (then the person's own choice stands). Always correctable by hand.
     */
    fun suggestInternational(from: String, dest: String): Boolean? {
        fun norm(s: String) = s.trim().lowercase().replace(Regex("[^a-z ]"), " ").replace(Regex("\\s+"), " ").trim()
        val d = norm(dest); val f = norm(from)
        if (d.isEmpty()) return null
        fun known(set: Set<String>, x: String) = x.isNotEmpty() && (x in set || set.any { p -> x == p || x.startsWith("$p ") || x.endsWith(" $p") })
        val dAbroad = known(ABROAD, d); val dIndia = known(INDIA, d)
        val fAbroad = known(ABROAD, f); val fIndia = known(INDIA, f) || f.isEmpty()
        return when {
            dAbroad && (fIndia || f.isEmpty()) -> true
            dIndia && fAbroad -> true
            dIndia && fIndia -> false
            dAbroad && fAbroad -> null
            else -> null
        }
    }

    /** A checklist from the trip, without inventing anything about the person. */
    fun tripChecklist(t: Trip, international: Boolean): List<String> = buildList {
        add("ID for every traveller (Aadhaar, PAN or driving licence)")
        if (international) { add("Passports valid 6+ months"); add("Visa if needed"); add("Travel insurance"); add("Forex card or cash") }
        add("Tickets and hotel confirmations (save them in Documents)")
        add("Medicines for ${t.people} people, for the days away")
        add("Chargers and power bank")
        add("Home: lock up, pause deliveries, tell a neighbour")
    }

    // ---------- Browser agent ----------

    /** Fields the agent must never fill or read out: passwords, OTPs, card and bank details, IDs. */
    fun isSecretField(nameOrLabel: String, inputType: String = ""): Boolean {
        val t = inputType.lowercase()
        if (t == "password") return true
        val n = nameOrLabel.lowercase()
        return listOf("password", "passwd", "otp", "one time", "one-time", "cvv", "cvc", "card number", "cardnumber", "cc-number",
            "pin", "aadhaar", "aadhar", "pan number", "ssn", "account number", "ifsc", "upi pin", "security code", "verification code", "captcha")
            .any { n.contains(it) }
    }

    /** Pages where the agent stops and hands over: sign-in, CAPTCHA, OTP and payment pages. */
    fun handOver(url: String, pageText: String): String? {
        val u = url.lowercase(); val p = pageText.lowercase()
        return when {
            p.contains("captcha") || p.contains("i'm not a robot") || p.contains("verify you are human") -> "This page wants a human check. Please do it yourself."
            p.contains("one time password") || p.contains("enter otp") || p.contains("verification code") -> "This page asks for a code. Please type it yourself."
            u.contains("/login") || u.contains("signin") || u.contains("sign-in") || p.contains("enter your password") -> "Please sign in yourself. SARAH AI never types passwords."
            u.contains("checkout") || u.contains("/payment") || p.contains("pay now") || p.contains("place order") -> "This is a payment page. You choose and tap Pay yourself."
            else -> null
        }
    }
}
