// SARAH AI Signature Collection: local visual preferences and home-page scroll controls.
// No access to Firebase, account data, provider credentials or private records.
const finishes = Object.freeze(["pearl", "champagne", "obsidian", "sapphire"]);
const KEY = "sarah_luxury_finish_v1";
const stored = (() => { try { return localStorage.getItem(KEY); } catch (_) { return null; } })();
const initial = finishes.includes(stored) ? stored :
  ((() => { try { return localStorage.getItem("fh_theme") === "dark"; } catch (_) { return false; } })() ? "obsidian" : "pearl");

function setFinish(value, persist = true) {
  if (!finishes.includes(value)) return;
  document.documentElement.dataset.luxury = value;
  document.querySelectorAll("[data-luxury-choice]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.luxuryChoice === value));
  });
  if (persist) {
    try { localStorage.setItem(KEY, value); } catch (_) { /* browsing restrictions */ }
    // Keep the existing app's automatic/light/dark controls aligned with the chosen finish.
    const mode = value === "obsidian" || value === "sapphire" ? "dark" : "light";
    const radio = document.querySelector('input[name="theme"][value="' + mode + '"]');
    if (radio && !radio.checked) { radio.checked = true; radio.dispatchEvent(new Event("change", { bubbles: true })); }
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = value === "obsidian" ? "#080a10" : value === "sapphire" ? "#090f20" : value === "champagne" ? "#f8f4ec" : "#f6f7fa";
}

setFinish(initial, false);
document.addEventListener("click", (event) => {
  const choice = event.target.closest("[data-luxury-choice]");
  if (choice) {
    setFinish(choice.dataset.luxuryChoice);
    choice.closest("details")?.removeAttribute("open");
    return;
  }
  const scrollLink = event.target.closest("[data-scroll-home]");
  if (scrollLink) {
    const target = document.getElementById(scrollLink.dataset.scrollHome) ||
      document.querySelector('[data-scroll-section="' + scrollLink.dataset.scrollHome + '"]');
    if (target) target.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "start"
    });
  }
  document.querySelectorAll(".luxury-menu[open]").forEach((menu) => {
    if (!menu.contains(event.target)) menu.removeAttribute("open");
  });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") document.querySelectorAll(".luxury-menu[open]").forEach((menu) => menu.removeAttribute("open"));
});
// The original Appearance radio controls should stay meaningful as well.
document.querySelectorAll('input[name="theme"]').forEach((radio) => radio.addEventListener("change", () => {
  const current = document.documentElement.dataset.luxury;
  const dark = radio.value === "dark" || (radio.value === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const preferred = dark ? (current === "sapphire" ? "sapphire" : "obsidian") : (current === "champagne" ? "champagne" : "pearl");
  // When selected from the standard Appearance radios, change finish but preserve auto preference.
  setFinish(preferred, false);
  try { localStorage.setItem(KEY, preferred); } catch (_) {}
}));
