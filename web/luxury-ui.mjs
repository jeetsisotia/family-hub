// SARAH AI appearance: Follow phone (default), Light or Dark, chosen in Settings and kept in this browser
// (owner, 4 Dec 2026). Page accents stay fixed (sarah-experience-v2); appearance-light.css adapts them.
const APPEARANCE_KEY = "sarah:appearance";
const darkMedia = matchMedia("(prefers-color-scheme: dark)");
function storedAppearance() {
  try { const v = localStorage.getItem(APPEARANCE_KEY); return v === "light" || v === "dark" ? v : "system"; }
  catch { return "system"; }
}
export function appearanceIsDark(choice = storedAppearance()) {
  return choice === "dark" || (choice === "system" && darkMedia.matches);
}
export function chromeColor(page) {
  if (!appearanceIsDark()) return "#f8f4ec";
  return ["money", "records", "insights", "ai", "settings"].includes(page) ? "#141822" : "#090a0d";
}
export function applyAppearance(choice = storedAppearance()) {
  const dark = appearanceIsDark(choice);
  const root = document.documentElement;
  root.dataset.appearance = choice;
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.luxury = dark ? "black-gold" : "champagne";
  root.style.colorScheme = dark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = chromeColor(document.body?.dataset.sarahPage || "home");
  for (const button of document.querySelectorAll("[data-appearance-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.appearanceChoice === choice));
  }
}
export function setAppearance(choice) {
  const value = choice === "light" || choice === "dark" ? choice : "system";
  try { if (value === "system") localStorage.removeItem(APPEARANCE_KEY); else localStorage.setItem(APPEARANCE_KEY, value); } catch {}
  applyAppearance(value);
}
darkMedia.addEventListener?.("change", () => applyAppearance());
window.addEventListener("storage", (event) => { if (event.key === APPEARANCE_KEY) applyAppearance(); });
applyAppearance();
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-appearance-choice]");
  if (button) setAppearance(button.dataset.appearanceChoice);
});

document.addEventListener("click", (event) => {
  const scrollLink = event.target.closest("[data-scroll-home]");
  if (!scrollLink) return;
  const target = document.getElementById(scrollLink.dataset.scrollHome) ||
    document.querySelector('[data-scroll-section="' + scrollLink.dataset.scrollHome + '"]');
  if (target) target.scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    block: "start"
  });
});
