// Primary destinations share the same labels on Android and the PWA.
export const PRIMARY_TABS = Object.freeze({ home: "Home", apps: "Explore", ai: "SARAH", settings: "You" });

const records = (...types) => types.map(type => `records/${type}`);

export const APP_DIRECTORY = [
  ["Money", ["money", "insights", ...records("subscription", "loan", "settle", "goal", "challenge", "card", "policy", "account", "debit_card", "category")]],
  ["Health", ["health", ...records("health", "medicine", "food", "vital", "workout")]],
  ["Life", ["today", "plan", "tasks", "notes", ...records("reminder", "habit", "note")]],
  ["Family", ["chat", "family", "inbox", "decisions", ...records("emergency", "notice", "birthday", "school", "staff")]],
  ["Home & Living", ["products", ...records("property", "maintenance", "meal", "chore", "pet", "order")]],
  ["Travel & Vehicles", ["trips", "records/vehicle", "outdoor", ...records("place")]],
  ["Work & Learning", ["docs", "learning", ...records("document", "vault", "meeting_note", "project", "knowledge", "flashcard")]],
  ["Studio & Tools", ["studio", "tools", "ai", "search", "memories", "settings"]]
];

export function primaryTabFor(route) {
  if (Object.hasOwn(PRIMARY_TABS, route)) return route;
  if (route === "chat") return null;
  if (route === "today") return "home";
  if (route === "search") return "ai";
  return "apps";
}

// Use familiar web and Android names in both entry points.
export const appSearchNames = {
  ai:"assistant ask sarah", chat:"messages family chat calls", plan:"calendar planner reminders",
  trips:"travel trips", outdoor:"gps walking running route location", studio:"photo image editing video video editor movie editing studio", products:"wishlist saved products", docs:"documents renewals",
  tasks:"tasks shopping", tools:"utilities everyday tools", money:"finance money",
  notes:"private notes", learning:"learn flashcards study"
};

// Local recommendations from authorized Home data, with no network requests.
export function smartDockHasDueGoal(items, now) {
  const day = 86_400_000;
  return items.some(item => item._private === true && item.type === "project" && item.planKind === "Goal" &&
    !item.isDeleted && item.status !== "Done" && Number.isFinite(item.dueMillis) && item.dueMillis > 0 && item.dueMillis >= now - 30 * day && item.dueMillis <= now + 7 * day);
}
export function smartDockCards(hour, hasDue, family, pinned, dismissed = [], hasGoalDue = false) {
  const agenda = hour >= 5 && hour <= 11 ? "Start of the day" : hour >= 17 ? "Review today's plans" : "Today's plan";
  const cards = [];
  if (!family && hasGoalDue) cards.push({ id: "goals", title: "Review goals", reason: "A goal deadline is near or overdue", route: "records/project" });
  if (hasDue) cards.push({ id: "reminders", title: "Review reminders", reason: "Something is due soon", route: "records/reminder" });
  cards.push({ id: "calendar", title: "Open calendar", reason: agenda, route: "plan" });
  if (!family) cards.push({ id: "health", title: "Open Health", reason: "Review your daily activity", route: "health" });
  cards.push({ id: "finance", title: "Open Money", reason: "Review transactions in this space", route: "money" });
  cards.push({ id: "assistant", title: "Ask SARAH", reason: "Get help with a question", route: "ai" });
  return cards.filter(card => !dismissed.includes(card.id))
    .sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned));
}

export const HOME_WIDGETS = Object.freeze({ calendar: "Today", home_hub: "Quick access", smart_dock: "Smart Dock", finance: "Money", assistant: "SARAH" });

export function homeLayout(order, hidden) {
  const known = Object.keys(HOME_WIDGETS);
  const saved = Array.isArray(order) ? order.filter(id => Object.hasOwn(HOME_WIDGETS, id)) : [];
  return [...new Set([...saved, ...known])].map(id => ({ id, hidden: Array.isArray(hidden) && hidden.includes(id) }));
}
