// Agent Hub for the web app (D07, master spec part D §18–19): the same twelve groups, agent ids, search and
// favourite/recent rules as Android core/agent/AgentHub.kt. Routes are web pages ("money", "records/loan");
// a prompt starts the assistant. Planned agents (or ones only in the Android app) open nothing: no fake controls.
export const STATUS = Object.freeze({ AVAILABLE: "Available", LIMITED: "Limited", PLANNED: "Planned" });

export const GROUPS = Object.freeze([
  ["personal", "Personal", "Plan the day, reminders and habits", "🗓️"],
  ["finance", "Finance", "Spending, budgets, loans and EMIs", "💰"],
  ["career", "Career", "Jobs, profile and applications", "💼"],
  ["travel", "Travel", "Trips, flights and cabs", "✈️"],
  ["health", "Health", "Fitness, medicines and wellness", "🏋️"],
  ["family", "Family & home", "Household, shopping and approvals", "🏠"],
  ["office", "Office", "Documents, notes and meetings", "📄"],
  ["research", "Research", "Web research, search and capture", "🔎"],
  ["academy", "Academy", "Study, quizzes and tutoring", "🎓"],
  ["shopping", "Shopping", "Lists, comparisons and subscriptions", "🛒"],
  ["developer", "Developer", "Code help, optional features and design", "💻"],
  ["creative", "Creative", "Writing, photos and content", "🎨"],
].map(([id, name, blurb, icon]) => Object.freeze({ id, name, blurb, icon })));

const AI_ONLY = "Works through the assistant with your chosen free AI service.";
const ANDROID = "In the SARAH AI Android app; not on the web yet.";
const A = (id, group, name, description, keywords, extra = {}) =>
  Object.freeze({ id, group, name, description, keywords, status: STATUS.AVAILABLE, route: null, prompt: null, note: "", ...extra });
const P = (prompt) => ({ status: STATUS.LIMITED, prompt, note: AI_ONLY });
const R = (route) => ({ route });
const PLAN = (note) => ({ status: STATUS.PLANNED, note });

export const AGENTS = Object.freeze([
  A("planner", "personal", "Daily planner", "Plan today from your calendar, reminders and tasks.", "day plan schedule today agenda", R("plan")),
  A("calendar", "personal", "Calendar", "Family events, birthdays and dates.", "events dates birthday occasion", R("plan")),
  A("reminders", "personal", "Reminders", "Set and track reminders.", "remind alert due", R("records/reminder")),
  A("briefing", "personal", "Daily briefing", "What needs attention today across the family.", "brief summary today digest", R("today")),
  A("habits", "personal", "Habits", "Track daily habits and streaks.", "habit streak routine", R("records/habit")),
  A("routines", "personal", "Routines and automations", "Repeat reminders and checks on a schedule.", "automation routine trigger schedule", { ...R("records/reminder"), status: STATUS.LIMITED, note: "Repeating reminders work here and ring on your phone. Device automations run in the Android app." }),
  A("expenses", "finance", "Expenses", "Every transaction, with filters and drill-down.", "spend transactions expense upi", R("money")),
  A("categories", "finance", "Categories", "Organise spending categories.", "category recategorise other", R("records/category")),
  A("accuracy", "finance", "Check for mistakes", "Find untagged and uncategorised records.", "reconcile reconciliation duplicate untagged check accuracy review", R("insights")),
  A("budgets", "finance", "Budgets", "Monthly budgets by category.", "budget limit plan", R("money")),
  A("loans", "finance", "Loans and EMIs", "EMI status, outstanding and schedules.", "loan emi debt repayment interest", R("records/loan")),
  A("subscriptions", "finance", "Subscriptions", "Recurring bills and renewals.", "subscription netflix recurring renewal", R("records/subscription")),
  A("insurance", "finance", "Insurance", "Policies, premiums and renewals.", "insurance policy premium cover", R("records/policy")),
  A("money_insights", "finance", "Money insights", "Trends and where the money goes.", "insights trends analysis net worth reports", R("insights")),
  A("statement_import", "finance", "Statement import", "Bring in bank and card statements.", "import csv statement", R("money")),
  A("tax", "finance", "Tax information", "General tax questions answered in plain words.", "tax itr deduction 80c",
    P("Explain, in plain words, the income tax points I should check this year. Say clearly that this is general information, not tax advice.")),
  A("investments", "finance", "Portfolio research", "Track investments with live prices.", "investment stocks mutual fund sip portfolio",
    PLAN("Needs a free, reliable price source first. SARAH never invents prices.")),
  A("jobs", "career", "Jobs agent", "Plan a job search across LinkedIn, Naukri and Indeed.", "job search linkedin naukri indeed apply",
    P("Help me plan a job search. Ask my role, city and experience, then suggest search keywords for LinkedIn, Naukri and Indeed.")),
  A("career_profile", "career", "Career profile", "Your skills and experience for matching.", "resume cv profile skills", R("ai")),
  A("cover_letter", "career", "Cover letter", "Draft a cover letter for a role.", "cover letter application",
    P("Help me write a cover letter. Ask me for the role, company and my key experience first.")),
  A("resume_review", "career", "Resume review", "ATS-style review of your resume text.", "resume ats review cv",
    P("Review my resume for ATS readability and impact. I will paste the text next.")),
  A("interview", "career", "Interview practice", "Practise questions for a role.", "interview questions practice mock",
    P("Run a mock interview with me. Ask for the role first, then one question at a time.")),
  A("trip", "travel", "Trip planner", "Plan trips with dates and travellers.", "trip flight holiday itinerary dubai", R("trips")),
  A("cab", "travel", "Cab booking", "Open Uber, Ola or Rapido with pickup and drop.", "cab taxi uber ola rapido ride", R("trips")),
  A("travel_records", "travel", "Trips and tickets", "Saved trips, tickets and bookings.", "tickets bookings travel records", R("trips")),
  A("packing", "travel", "Packing list", "A packing list for your trip.", "packing luggage checklist",
    P("Make a packing checklist for my trip. Ask where, when, how long and who is travelling.")),
  A("hotels", "travel", "Hotel search", "Search hotels for your dates on Google Travel.", "hotel stay booking", R("trips")),
  A("gym", "health", "Gym coach", "Workout plans and progression.", "gym workout fitness coach strength", R("health")),
  A("workouts", "health", "Workout log", "Record workouts.", "workout exercise log", R("records/workout")),
  A("medicines", "health", "Medicine reminders", "Medicines and doses on time.", "medicine medication pill dose", R("records/medicine")),
  A("vitals", "health", "Health readings", "Weight, blood pressure and other readings.", "vitals weight bp sugar", R("records/vital")),
  A("meals", "health", "Meals and nutrition", "Plan meals.", "meal food nutrition diet", R("records/meal")),
  A("health_connect", "health", "Health Connect", "Read steps and sleep from Health Connect.", "steps sleep health connect",
    PLAN("Planned; health data stays on your device unless you choose to share it.")),
  A("family_inbox", "family", "Family inbox", "Everything that needs the family's attention.", "inbox family requests approvals", R("inbox")),
  A("shopping_list", "family", "Shopping list", "Shared shopping lists.", "shopping grocery list", R("tasks")),
  A("chores", "family", "Chores", "Who does what at home.", "chores household tasks", R("records/chore")),
  A("maintenance", "family", "Home maintenance", "Service dates and repairs.", "maintenance repair service ac", R("records/maintenance")),
  A("children", "family", "Family members", "Members, children and guardians.", "kids child school guardian family", R("family")),
  A("smart_home", "family", "Smart home", "Control supported devices.", "smart home lights devices", PLAN("Needs a supported smart-home connector.")),
  A("documents", "office", "Documents", "Your saved documents.", "documents files pdf", R("docs")),
  A("notes", "office", "Meeting notes", "Meeting minutes, downloadable as a Word document.", "notes meeting minutes docx word", R("records/meeting_note")),
  A("tools", "office", "Tools", "Calculators, converters and timers.", "calculator convert tools gst", R("tools")),
  A("email", "office", "Email", "Search your Gmail or Outlook mail for the assistant (read-only).", "email gmail outlook mail", { ...R("ai"), status: STATUS.LIMITED, note: "Gmail, read-only, on the Assistant page; Outlook is in the Android app." }),
  A("research", "research", "Research", "Research a topic and keep the sources.", "research sources compare",
    P("Research this topic with me. Ask for the topic, then separate what sources say from your own inference.")),
  A("browser", "research", "Browser agent", "Read a page safely and fill forms with approval.", "browser web page read", PLAN(ANDROID)),
  A("search", "research", "Search everything", "Search across all your SARAH records.", "search find", R("search")),
  A("study", "academy", "Study planner", "Plan study and track progress.", "study learn plan exam flashcards", R("learning")),
  A("quiz", "academy", "Quiz and flashcards", "Quiz yourself on any topic.", "quiz flashcards test",
    P("Quiz me with five questions, one at a time. Ask me the topic first.")),
  A("tutor", "academy", "Tutor", "Explain a topic step by step.", "tutor explain teach language coding",
    P("Be my tutor. Ask what I want to learn and my level, then explain step by step.")),
  A("compare", "shopping", "Product comparison", "Compare products on features you care about.", "compare product buy",
    P("Help me compare products. Ask what I'm buying and my budget. Do not state prices you cannot verify.")),
  A("saved_products", "shopping", "Saved products", "Products you're considering.", "wishlist products saved", R("products")),
  A("price_tracking", "shopping", "Price tracking", "Watch prices and alert on drops.", "price track drop alert", PLAN("Needs a free, reliable price source.")),
  A("code", "developer", "Code helper", "Write, explain and debug code.", "code programming debug kotlin javascript",
    P("Help me with code. Ask for the language and what I'm trying to do.")),
  A("app_design", "developer", "App design", "Themes and the look of SARAH.", "theme design colours appearance", R("settings")),
  A("github", "developer", "GitHub", "Your assigned issues and pull requests.", "github repo issues pull requests", PLAN("Connect it in the Android app's Connected apps; not on the web yet.")),
  A("writing", "creative", "Writing", "Drafts, captions and messages.", "write draft caption post",
    P("Help me write something. Ask what it is for and the tone.")),
  A("memories", "creative", "Memories", "Family photos and moments.", "photos album memories", R("memories")),
  A("photo_studio", "creative", "Photo studio", "Edit photos on this device.", "photo edit studio crop filter", R("studio")),
  A("image_generation", "creative", "Image generation", "Create images from a description.", "image generate picture art",
    PLAN("Needs a verified free image provider.")),
]);

export const canOpen = (a) => !!a && a.status !== STATUS.PLANNED && !!(a.route || a.prompt);
export const group = (id) => GROUPS.find((g) => g.id === id) || null;
export const agent = (id) => AGENTS.find((a) => a.id === id) || null;
const words = (t) => String(t || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Same rules as Android: every query word must start a word on the card; name matches rank first. */
export function search(query, groupId = "") {
  const pool = groupId ? AGENTS.filter((a) => a.group === groupId) : AGENTS.slice();
  const q = String(query || "").trim().toLowerCase();
  if (!q) return pool;
  const terms = q.split(/\s+/);
  const rank = (a) => {
    const name = a.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (words(a.name).some((w) => terms.some((t) => w.startsWith(t)))) return 1;
    if (words(a.keywords).some((w) => terms.includes(w))) return 2;
    return 3;
  };
  return pool
    .filter((a) => { const ws = words(`${a.name} ${a.description} ${a.keywords} ${group(a.group)?.name || ""}`); return terms.every((t) => ws.some((w) => w.startsWith(t))); })
    .map((a, i) => [a, i])
    .sort((x, y) => rank(x[0]) - rank(y[0]) || (x[0].status === STATUS.PLANNED) - (y[0].status === STATUS.PLANNED) || x[1] - y[1])
    .map(([a]) => a);
}

export function toggleFavourite(list, id) {
  const clean = [...new Set((list || []).filter((x) => agent(x)))];
  if (clean.includes(id)) return clean.filter((x) => x !== id);
  return agent(id) ? [...clean, id] : clean;
}
export function pushRecent(list, id, max = 6) {
  const clean = (list || []).filter((x) => agent(x) && x !== id);
  return [...new Set(agent(id) ? [id, ...clean] : clean)].slice(0, max);
}
export const decode = (raw) => [...new Set(String(raw || "").split(",").map((s) => s.trim()).filter((s) => agent(s)))];
export const encode = (ids) => (ids || []).join(",");
export const counts = () => Object.fromEntries(Object.values(STATUS).map((s) => [s, AGENTS.filter((a) => a.status === s).length]));

/** HTML for one card. [esc] escapes text; ids and routes come from this catalog only. */
export function cardHtml(a, esc, favourite = false) {
  const g = group(a.group);
  const action = canOpen(a) ? `<button class="btn small" type="button" data-agent-open="${a.id}">${a.route ? "Open" : "Start in the assistant"}</button>` : "";
  return `<li class="agent-card" data-agent="${a.id}"><span class="agent-icon" aria-hidden="true">${g?.icon || "✨"}</span>` +
    `<div class="agent-body"><strong>${esc(a.name)}</strong> <span class="agent-status agent-${a.status.toLowerCase()}">${esc(a.status)}</span>` +
    `<p class="small">${esc(a.description)}</p>${a.note ? `<p class="small muted">${esc(a.note)}</p>` : ""}${action}</div>` +
    `<button class="icon-btn" type="button" data-agent-fav="${a.id}" aria-pressed="${favourite}" aria-label="${favourite ? "Remove" : "Add"} ${esc(a.name)} ${favourite ? "from" : "to"} favourites">${favourite ? "★" : "☆"}</button></li>`;
}
