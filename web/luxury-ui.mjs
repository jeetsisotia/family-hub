// SARAH AI: a single fixed black-and-gold shell, with page-specific colours
// managed by sarah-experience-v2. No stored finish, system appearance override,
// or user-facing theme selection. Existing scroll navigation is retained.
document.documentElement.dataset.luxury = "black-gold";
document.documentElement.dataset.theme = "dark";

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
