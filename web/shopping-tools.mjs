// Shopping lists: the same fields and rules as Android (ShoppingLists in Phase2Logic.kt, ShoppingModule in
// ModuleDefs.kt). Records live in families/{f}/tasks or users/{uid}/tasks with type SHOPPING. Pure functions only.
export const DEFAULT_LIST = "Main list";
export const CATEGORIES = Object.freeze(["Grocery", "Household", "Medicines", "Electronics", "Personal care", "Other"]);
export const STATES = Object.freeze({ PENDING: "pending", UNAVAILABLE: "unavailable", BOUGHT: "bought" });

export const listName = (r) => String(r?.listName ?? "").trim() || DEFAULT_LIST;
export function state(r) {
  if (r?.isCompleted === true) return STATES.BOUGHT;
  if (/^unavailable$/i.test(String(r?.status ?? "").trim())) return STATES.UNAVAILABLE;
  return STATES.PENDING;
}
/** "2", "2 kg", "1.5 L" -> 2, 2, 1.5 (units are not converted); missing -> 1. */
export function quantity(r) {
  if (typeof r?.qty === "number" && Number.isFinite(r.qty)) return Math.max(0, r.qty);
  const t = String(r?.qty ?? "").trim() || String(r?.subtitle ?? "");
  const m = /^\s*(\d+(?:\.\d+)?)/.exec(t);
  return m ? Number(m[1]) : 1;
}
const price = (r) => { const n = Number(r?.estPrice); return Number.isFinite(n) && n > 0 ? n : 0; };
/** Estimated cost of what is still to buy: price × quantity, for items with a price. */
export const estimate = (items) => items.filter((r) => state(r) === STATES.PENDING).reduce((s, r) => s + price(r) * quantity(r), 0);

/** One summary per list: most pending first, then by name. */
export function summaries(items) {
  const groups = new Map();
  for (const r of items) { const k = listName(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  return [...groups].map(([name, l]) => ({
    name, items: l, pending: l.filter((r) => state(r) === STATES.PENDING).length,
    unavailable: l.filter((r) => state(r) === STATES.UNAVAILABLE).length, bought: l.filter((r) => state(r) === STATES.BOUGHT).length,
    estimate: estimate(l),
  })).sort((a, b) => b.pending - a.pending || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

/** Validated fields from the editor (Android field names), or an error. */
export function shoppingFromForm({ title, qty, listName: list, category, estPrice, assignedToName, status, subtitle }) {
  const name = String(title ?? "").trim().slice(0, 200);
  if (!name) return { error: "Name the item." };
  const p = String(estPrice ?? "").trim();
  let priceValue = null;
  if (p) { priceValue = Number(p); if (!Number.isFinite(priceValue) || priceValue < 0 || priceValue > 10_000_000) return { error: "Enter a price in rupees, or leave it empty." }; }
  return { value: {
    title: name, qty: String(qty ?? "").trim().slice(0, 40), listName: String(list ?? "").trim().slice(0, 60),
    category: CATEGORIES.includes(category) ? category : "", estPrice: priceValue,
    assignedToName: String(assignedToName ?? "").trim().slice(0, 80), status: /^unavailable$/i.test(String(status ?? "")) ? "Unavailable" : "Pending",
    subtitle: String(subtitle ?? "").trim().slice(0, 500),
  } };
}
