package com.familyhub.app.core.agent

import java.util.Locale

/**
 * Agent Hub catalog (D07, master spec part D §18–19): every specialist SARAH has, in twelve groups, each with an
 * honest status. An agent either opens a working screen ([route]) or starts the assistant with a ready prompt
 * ([prompt]); planned agents do neither, so there are no fake controls. Plain Kotlin, unit tested.
 */
object AgentHub {
    enum class Status(val label: String) {
        AVAILABLE("Available"),
        LIMITED("Limited"),
        SETUP_REQUIRED("Setup required"),
        PLANNED("Planned")
    }

    data class Group(val id: String, val name: String, val blurb: String)

    data class Agent(
        val id: String,
        val group: String,
        val name: String,
        val description: String,
        val keywords: String = "",
        val status: Status = Status.AVAILABLE,
        val route: String? = null,
        val prompt: String? = null,
        /** Why the agent is limited, needs setup or is planned. Shown on the card. */
        val note: String = ""
    ) {
        val canOpen: Boolean get() = status != Status.PLANNED && (route != null || prompt != null)
    }

    val GROUPS = listOf(
        Group("personal", "Personal", "Plan the day, reminders and habits"),
        Group("finance", "Finance", "Spending, budgets, loans and EMIs"),
        Group("career", "Career", "Jobs, profile and applications"),
        Group("travel", "Travel", "Trips, flights and cabs"),
        Group("health", "Health", "Fitness, medicines and wellness"),
        Group("family", "Family & home", "Household, shopping and approvals"),
        Group("office", "Office", "Documents, notes and meetings"),
        Group("research", "Research", "Web research, search and capture"),
        Group("academy", "Academy", "Study, quizzes and tutoring"),
        Group("shopping", "Shopping", "Lists, comparisons and subscriptions"),
        Group("developer", "Developer", "Code help, optional features and design"),
        Group("creative", "Creative", "Writing, photos and content")
    )

    private const val AI_ONLY = "Works through the assistant with your chosen free AI service."

    val AGENTS: List<Agent> = listOf(
        // Personal
        Agent("planner", "personal", "Daily planner", "Plan today from your calendar, reminders and tasks.", "day plan schedule today agenda", route = "planner"),
        Agent("calendar", "personal", "Calendar", "Family events, birthdays and dates.", "events dates birthday occasion", route = "calendar"),
        Agent("reminders", "personal", "Reminders", "Set and track reminders.", "remind alert due", route = "reminders"),
        Agent("briefing", "personal", "Weekly briefing", "What is coming up this week across the family.", "brief summary week digest", route = "weekly_brief"),
        Agent("habits", "personal", "Habits", "Track daily habits and streaks.", "habit streak routine", route = "habits"),
        Agent("routines", "personal", "Routines and automations", "Repeat reminders and checks on a schedule.", "automation routine trigger schedule", Status.LIMITED, route = "automations",
            note = "Runs while the app is open or on device schedules; not guaranteed 24/7."),
        // Finance
        Agent("expenses", "finance", "Expenses", "Every transaction, with filters and drill-down.", "spend transactions expense upi", route = "transactions"),
        Agent("categories", "finance", "Categories", "Organise and re-file spending categories.", "category recategorise other", route = "categories"),
        Agent("accuracy", "finance", "Check for mistakes", "Find untagged, uncategorised and duplicate records.", "reconcile reconciliation duplicate untagged check accuracy review", route = "accuracy"),
        Agent("budgets", "finance", "Budgets", "Monthly budgets by category.", "budget limit plan", route = "budget_planner"),
        Agent("loans", "finance", "Loans and EMIs", "EMI status, outstanding and schedules.", "loan emi debt repayment interest", route = "loans_home"),
        Agent("subscriptions", "finance", "Subscriptions", "Recurring bills and renewals.", "subscription netflix recurring renewal", route = "subscriptions"),
        Agent("insurance", "finance", "Insurance", "Policies, premiums and renewals.", "insurance policy premium cover", route = "policies"),
        Agent("money_insights", "finance", "Money insights", "Trends and where the money goes.", "insights trends analysis net worth", route = "money_intel"),
        Agent("reports", "finance", "Reports", "Monthly and yearly money reports.", "report statement summary", route = "reports"),
        Agent("statement_import", "finance", "Statement import", "Bring in bank and card statements.", "import csv xlsx statement sms", route = "statement_import"),
        Agent("tax", "finance", "Tax information", "General tax questions answered in plain words.", "tax itr deduction 80c", Status.LIMITED,
            prompt = "Explain, in plain words, the income tax points I should check this year. Say clearly that this is general information, not tax advice.", note = AI_ONLY),
        Agent("investments", "finance", "Portfolio research", "Track investments with live prices.", "investment stocks mutual fund sip portfolio", Status.PLANNED,
            note = "Needs a free, reliable price source first. SARAH never invents prices."),
        // Career
        Agent("jobs", "career", "Jobs agent", "Search LinkedIn, Naukri, Indeed and more with your keywords.", "job search linkedin naukri indeed apply", route = "agent_jobs"),
        Agent("career_profile", "career", "Career profile", "Your skills and experience for matching.", "resume cv profile skills", route = "career_profile"),
        Agent("cover_letter", "career", "Cover letter", "Draft a cover letter for a role.", "cover letter application", Status.LIMITED,
            prompt = "Help me write a cover letter. Ask me for the role, company and my key experience first.", note = AI_ONLY),
        Agent("resume_review", "career", "Resume review", "ATS-style review of your resume text.", "resume ats review cv", Status.LIMITED,
            prompt = "Review my resume for ATS readability and impact. I will paste the text next.", note = AI_ONLY),
        Agent("interview", "career", "Interview practice", "Practise questions for a role.", "interview questions practice mock", Status.LIMITED,
            prompt = "Run a mock interview with me. Ask for the role first, then one question at a time.", note = AI_ONLY),
        // Travel
        Agent("trip", "travel", "Trip planner", "Plan a trip and search flights with dates and travellers.", "trip flight holiday itinerary dubai", route = "agent_trip"),
        Agent("cab", "travel", "Cab booking", "Open Uber, Ola or Rapido with pickup and drop.", "cab taxi uber ola rapido ride", route = "agent_cab"),
        Agent("travel_records", "travel", "Trips and tickets", "Saved trips, tickets and bookings.", "tickets bookings travel records", route = "travel"),
        Agent("packing", "travel", "Packing list", "A packing list for your trip.", "packing luggage checklist", Status.LIMITED,
            prompt = "Make a packing checklist for my trip. Ask where, when, how long and who is travelling.", note = AI_ONLY),
        Agent("hotels", "travel", "Hotel search", "Compare hotels with live prices.", "hotel stay booking", Status.PLANNED, note = "Needs a free travel connector."),
        // Health
        Agent("gym", "health", "Gym coach", "Workout plans and progression.", "gym workout fitness coach strength", route = "gym"),
        Agent("workouts", "health", "Workout log", "Record workouts.", "workout exercise log", route = "workouts"),
        Agent("medicines", "health", "Medicine reminders", "Medicines and doses on time.", "medicine medication pill dose", route = "medicines"),
        Agent("vitals", "health", "Health readings", "Weight, blood pressure and other readings.", "vitals weight bp sugar", route = "vitals"),
        Agent("meals", "health", "Meals and nutrition", "Plan meals.", "meal food nutrition diet", route = "meals"),
        Agent("health_connect", "health", "Health Connect", "Read steps and sleep from Health Connect.", "steps sleep health connect", Status.PLANNED,
            note = "Planned; health data stays on your device unless you choose to share it."),
        // Family & home
        Agent("family_inbox", "family", "Family inbox", "Everything that needs the family's attention.", "inbox family requests", route = "family_inbox"),
        Agent("shopping_list", "family", "Shopping list", "Shared shopping lists.", "shopping grocery list", route = "shopping"),
        Agent("chores", "family", "Chores", "Who does what at home.", "chores household tasks", route = "chores"),
        Agent("maintenance", "family", "Home maintenance", "Service dates and repairs.", "maintenance repair service ac", route = "maintenance"),
        Agent("children", "family", "Children", "Children and guardians.", "kids child school guardian", route = "children"),
        Agent("approvals", "family", "Approvals", "Requests waiting for a yes or no.", "approval request permission", route = "approvals"),
        Agent("smart_home", "family", "Smart home", "Control supported devices.", "smart home lights devices", Status.PLANNED, note = "Needs a supported smart-home connector."),
        // Office
        Agent("documents", "office", "Documents", "Your saved documents.", "documents files pdf", route = "documents"),
        Agent("notes", "office", "Notes and meetings", "Notes and meeting minutes.", "notes meeting minutes", route = "notes"),
        Agent("tools", "office", "Tools", "Calculator, converters and file tools.", "calculator convert tools", route = "tools"),
        Agent("email", "office", "Email", "Search your Gmail or Outlook mail for the assistant (read-only).", "email gmail outlook mail",
            Status.SETUP_REQUIRED, route = "connectors", note = "Connect Gmail or Microsoft 365 in Connected apps. Read-only; SARAH never sends mail."),
        // Research
        Agent("research", "research", "Research", "Research a topic and keep the sources.", "research sources compare", route = "research"),
        Agent("browser", "research", "Browser agent", "Read a page safely and fill forms with approval.", "browser web page read", route = "browser"),
        Agent("search", "research", "Search everything", "Search across all your SARAH records.", "search find", route = "search"),
        Agent("capture", "research", "Capture inbox", "Save links and snippets to sort later.", "capture save link", route = "capture_inbox"),
        // Academy
        Agent("study", "academy", "Study planner", "Plan study and track progress.", "study learn plan exam", route = "study"),
        Agent("quiz", "academy", "Quiz and flashcards", "Quiz yourself on any topic.", "quiz flashcards test", Status.LIMITED,
            prompt = "Quiz me with five questions, one at a time. Ask me the topic first.", note = AI_ONLY),
        Agent("tutor", "academy", "Tutor", "Explain a topic step by step.", "tutor explain teach language coding", Status.LIMITED,
            prompt = "Be my tutor. Ask what I want to learn and my level, then explain step by step.", note = AI_ONLY),
        // Shopping
        Agent("compare", "shopping", "Product comparison", "Compare products on features you care about.", "compare product buy", Status.LIMITED,
            prompt = "Help me compare products. Ask what I'm buying and my budget. Do not state prices you cannot verify.", note = AI_ONLY),
        Agent("price_tracking", "shopping", "Price tracking", "Watch prices and alert on drops.", "price track drop alert", Status.PLANNED, note = "Needs a free, reliable price source."),
        // Developer
        Agent("code", "developer", "Code helper", "Write, explain and debug code.", "code programming debug kotlin javascript", Status.LIMITED,
            prompt = "Help me with code. Ask for the language and what I'm trying to do.", note = AI_ONLY),
        Agent("plugins", "developer", "Optional features", "Turn extra features on or off.", "plugin extension", route = "plugins"),
        Agent("app_design", "developer", "App design", "Themes and the look of SARAH.", "theme design colours", route = "app_design"),
        Agent("github", "developer", "GitHub", "Your assigned issues and pull requests; search them.", "github repo issues pull requests",
            Status.SETUP_REQUIRED, route = "connectors", note = "Add your GitHub token in Connected apps (kept encrypted on this phone)."),
        // Creative
        Agent("writing", "creative", "Writing", "Drafts, captions and messages.", "write draft caption post", Status.LIMITED,
            prompt = "Help me write something. Ask what it is for and the tone.", note = AI_ONLY),
        Agent("memories", "creative", "Memories", "Family photos and moments.", "photos album memories", route = "memories"),
        Agent("image_generation", "creative", "Image generation", "Create images from a description.", "image generate picture art", Status.PLANNED,
            note = "Needs a verified free image provider.")
    )

    fun group(id: String): Group? = GROUPS.firstOrNull { it.id == id }
    fun agent(id: String): Agent? = AGENTS.firstOrNull { it.id == id }
    fun inGroup(groupId: String): List<Agent> = AGENTS.filter { it.group == groupId }

    /**
     * Agents matching every word of [query] (name, description, keywords or group), best first: name starts with
     * the query, then name contains it, then other matches; working agents before planned ones.
     */
    fun search(query: String, groupId: String? = null): List<Agent> {
        val pool = if (groupId.isNullOrBlank()) AGENTS else inGroup(groupId)
        val q = query.trim().lowercase(Locale.ROOT)
        if (q.isEmpty()) return pool
        val terms = q.split(Regex("\\s+"))
        fun words(t: String) = t.lowercase(Locale.ROOT).split(Regex("[^\\p{L}\\p{N}]+")).filter { it.isNotEmpty() }
        fun allWords(a: Agent) = words(a.name + " " + a.description + " " + a.keywords + " " + (group(a.group)?.name ?: ""))
        fun rank(a: Agent): Int {
            val name = a.name.lowercase(Locale.ROOT)
            return when {
                name.startsWith(q) -> 0
                words(a.name).any { w -> terms.any { w.startsWith(it) } } -> 1
                words(a.keywords).any { w -> w in terms } -> 2
                else -> 3
            }
        }
        // Each word must start a word somewhere on the card, so "emi" finds EMIs but not "premium".
        return pool.filter { a -> val ws = allWords(a); terms.all { t -> ws.any { it.startsWith(t) } } }
            .sortedWith(compareBy<Agent>({ rank(it) }, { if (it.status == Status.PLANNED) 1 else 0 }))
    }

    /** Toggle [id] in favourites, keeping the order the user chose. Unknown ids are dropped. */
    fun toggleFavourite(favourites: List<String>, id: String): List<String> {
        val clean = favourites.filter { agent(it) != null }.distinct()
        return if (id in clean) clean - id else if (agent(id) != null) clean + id else clean
    }

    /** Most recent first, no repeats, at most [max]; unknown ids are dropped. */
    fun pushRecent(recent: List<String>, id: String, max: Int = 6): List<String> {
        if (agent(id) == null) return recent.filter { agent(it) != null }.distinct().take(max)
        return (listOf(id) + recent.filter { it != id && agent(it) != null }).distinct().take(max)
    }

    /** Stored lists are kept as comma-separated ids. */
    fun decode(raw: String?): List<String> = raw.orEmpty().split(',').map { it.trim() }.filter { it.isNotEmpty() && agent(it) != null }.distinct()
    fun encode(ids: List<String>): String = ids.joinToString(",")

    fun counts(): Map<Status, Int> = Status.values().associateWith { s -> AGENTS.count { it.status == s } }
}
