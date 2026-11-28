package com.familyhub.app.core.agent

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
        SAVE_RECORD("Save to ALZÉRA", false),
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

    data class Step(val kind: StepKind, val title: String, val detail: String = "", val state: StepState = StepState.WAITING, val note: String = "")

    data class Task(
        val id: String,
        val title: String,
        val workflow: String,
        val steps: List<Step>,
        val state: TaskState = TaskState.DRAFT,
        val createdAt: Long = 0L,
        val updatedAt: Long = 0L,
        val result: String = ""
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
        val i = t.current
        val s = t.steps.getOrNull(i) ?: return t
        if (s.state != StepState.NEEDS_APPROVAL) return t
        return t.copy(steps = t.steps.toMutableList().also { it[i] = s.copy(state = StepState.RUNNING) }, state = TaskState.RUNNING, updatedAt = now)
    }

    /** The current step finished. A confirmation step only finishes with the person's own words about the service. */
    fun complete(t: Task, note: String = "", now: Long = 0L): Task {
        val i = t.current
        val s = t.steps.getOrNull(i) ?: return t
        if (s.state != StepState.RUNNING) return t
        val steps = t.steps.toMutableList().also { it[i] = s.copy(state = StepState.DONE, note = note) }
        val done = steps.all { it.state == StepState.DONE || it.state == StepState.SKIPPED }
        return t.copy(steps = steps, state = if (done) TaskState.DONE else TaskState.RUNNING, updatedAt = now,
            result = if (done) note.ifBlank { t.result } else t.result)
    }

    fun fail(t: Task, why: String, now: Long = 0L): Task {
        val i = t.current
        val s = t.steps.getOrNull(i) ?: return t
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
    fun resume(t: Task, now: Long = 0L) = if (t.state == TaskState.PAUSED) t.copy(state = TaskState.RUNNING, updatedAt = now) else t
    fun cancel(t: Task, now: Long = 0L) = if (t.state == TaskState.DONE) t else t.copy(state = TaskState.CANCELLED, updatedAt = now)

    /** Words that only count as a booking or application result when the person says the service showed them. */
    fun claimsSuccess(text: String): Boolean =
        Regex("(?i)\\b(booked|confirmed|applied|submitted|order placed|paid|ride (is )?on the way)\\b").containsMatchIn(text)

    // ---------- Cab booking ----------

    data class Cab(val pickup: String, val drop: String, val service: String)

    fun cabProblems(c: Cab): List<String> = buildList {
        if (c.drop.isBlank()) add("Where to?")
        if (c.service.lowercase() !in setOf("uber", "ola", "rapido")) add("Pick Uber, Ola or Rapido")
        if (c.pickup.isNotBlank() && c.pickup.trim().equals(c.drop.trim(), ignoreCase = true)) add("Pickup and drop are the same")
    }

    fun cabSteps(c: Cab): List<Step> = listOf(
        Step(StepKind.PREPARE, "Check pickup and drop", (c.pickup.ifBlank { "Current location" }) + " → " + c.drop),
        Step(StepKind.OPEN_PAGE, "Open ${c.service.replaceFirstChar { it.uppercase() }} with the drop filled in", "Uses the app if installed, else its website"),
        Step(StepKind.BOOK, "You compare the fare and tap Book in ${c.service.replaceFirstChar { it.uppercase() }}", "Family Hub never taps Book or pays"),
        Step(StepKind.CONFIRM_RESULT, "Tell Family Hub what the app showed", "Only then is the ride marked booked")
    )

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
        Step(StepKind.PREPARE, "Match your profile to ${j.role} at ${j.company}", "Uses only what is in your career profile"),
        Step(StepKind.PREPARE, "Draft a cover note for you to edit", "Nothing is invented: gaps are marked [add]"),
        Step(StepKind.OPEN_PAGE, "Open the job page", j.url.ifBlank { "LinkedIn job search" }),
        Step(StepKind.SUBMIT_APPLICATION, "You review and tap Apply or Submit on the site", "Family Hub never submits for you"),
        Step(StepKind.CONFIRM_RESULT, "Tell Family Hub whether the site confirmed it", "Only then is it marked Applied")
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

    fun tripProblems(t: Trip): List<String> = buildList {
        if (t.destination.isBlank()) add("Where to?")
        if (t.endMillis < t.startMillis) add("The trip ends before it starts")
        if ((t.budget ?: 0.0) < 0) add("Budget can't be negative")
        if (t.people < 1) add("At least one traveller")
    }

    /** Each step names the agent that owns it, so the task centre shows who does what. */
    fun tripSteps(t: Trip): List<Step> = listOf(
        Step(StepKind.PREPARE, "Travel agent: plan ${t.destination}", "${t.people} traveller(s)"),
        Step(StepKind.SAVE_RECORD, "Calendar agent: add the trip to the family calendar", "trip"),
        Step(StepKind.SAVE_RECORD, "Finance agent: set a reminder for the trip budget", if (t.budget != null) "budget" else "skip"),
        Step(StepKind.SAVE_RECORD, "Document agent: add a packing and documents checklist", "checklist"),
        Step(StepKind.OPEN_PAGE, "Travel agent: compare flights and trains", "flights"),
        Step(StepKind.BOOK, "You compare prices and book on the site", "ALZÉRA never books or pays"),
        Step(StepKind.CONFIRM_RESULT, "Tell ALZÉRA what was booked", "Only then is the trip marked booked")
    )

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
            u.contains("/login") || u.contains("signin") || u.contains("sign-in") || p.contains("enter your password") -> "Please sign in yourself. Family Hub never types passwords."
            u.contains("checkout") || u.contains("/payment") || p.contains("pay now") || p.contains("place order") -> "This is a payment page. You choose and tap Pay yourself."
            else -> null
        }
    }
}
