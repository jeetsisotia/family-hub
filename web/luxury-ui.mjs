// SARAH AI Signature Collection: local visual preferences and home-page scroll controls.
// No access to Firebase, account data, provider credentials or private records.
const finishes = Object.freeze(["black-gold", "pearl", "champagne", "obsidian", "sapphire"]);
const KEY = "sarah_luxury_finish_v1";
const stored = (() => { try { return localStorage.getItem(KEY); } catch (_) { return null; } })();
const savedMode = (() => { try { return localStorage.getItem("fh_theme") || "auto"; } catch (_) { return "dark"; } })();
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let preferredFinish = finishes.includes(stored) ? stored : null;
let automatic = savedMode === "auto";
function finishFor(dark) {
  return dark ? (preferredFinish === "sapphire" ? "sapphire" : preferredFinish === "obsidian" ? "obsidian" : "black-gold") :
    (preferredFinish === "champagne" ? "champagne" : "pearl");
}
const initial = automatic ? finishFor(systemTheme.matches) : preferredFinish || finishFor(savedMode === "dark");

function setFinish(value, persist = true) {
  if (!finishes.includes(value)) return;
  document.documentElement.dataset.luxury = value;
  document.querySelectorAll("[data-luxury-choice]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.luxuryChoice === value));
  });
  if (persist) {
    automatic = false;
    preferredFinish = value;
    try { localStorage.setItem(KEY, value); } catch (_) { /* browsing restrictions */ }
    // Keep the existing app's automatic/light/dark controls aligned with the chosen finish.
    const mode = value === "black-gold" || value === "obsidian" || value === "sapphire" ? "dark" : "light";
    const radio = document.querySelector('input[name="theme"][value="' + mode + '"]');
    if (radio && !radio.checked) { radio.checked = true; radio.dispatchEvent(new Event("change", { bubbles: true })); }
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = value === "black-gold" ? "#090a0d" : value === "obsidian" ? "#080a10" : value === "sapphire" ? "#090f20" : value === "champagne" ? "#f8f4ec" : "#f6f7fa";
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
  automatic = radio.value === "auto";
  const dark = radio.value === "dark" || (automatic && systemTheme.matches);
  // Automatic changes brightness without replacing the user's preferred finish.
  setFinish(finishFor(dark), !automatic);
}));
systemTheme.addEventListener("change", () => {
  if (automatic) setFinish(finishFor(systemTheme.matches), false);
});
