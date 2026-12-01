import { SERVICE_GROUPS, SERVICE_COUNT, serviceGroups, buildServiceHandoff } from "./services-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const contextFor = (state) => JSON.stringify([state.user?.uid || "", state.familyId || "", state.space || "all"]);
const fields = { maps: ["destination"], flights: ["origin", "destination", "date"], jobs: ["keywords", "location"] };

/** Static links and user-entered handoffs only. No website control, fetch, saved data or credentials. */
export function mountServicesPanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope"].every((key) => typeof adapter?.[key] === "function")) throw new Error("Website shortcuts require account and view adapters.");
  container.dataset.servicesPanel = "";
  container.innerHTML = `
    <style>
      [data-services-panel] .services-search { display:flex; align-items:end; flex-wrap:wrap; gap:12px; }
      [data-services-panel] .services-search label { display:grid; gap:5px; flex:1 1 12rem; }
      [data-services-panel] .services-search input,[data-services-panel] .services-search select { width:100%; min-width:0; }
      [data-services-panel] .service-links { list-style:none; padding:0; margin:8px 0 0; }
      [data-services-panel] .service-links li+li { border-top:1px solid var(--line); }
      [data-services-panel] .service-link { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 0; color:inherit; text-decoration:none; border-radius:8px; }
      [data-services-panel] .service-link:hover { color:var(--accent); }
      [data-services-panel] .service-link:focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
      [data-services-panel] .service-link small { display:block; font-size:.75rem; overflow-wrap:anywhere; }
      [data-services-panel] .services-form { display:grid; gap:10px; }
      [data-services-panel] .services-form label { display:grid; gap:5px; }
      [data-services-panel] .services-form input { width:100%; min-width:0; }
      [data-services-panel] .service-handoff { margin-top:12px; padding-top:12px; border-top:1px solid var(--line); overflow-wrap:anywhere; }
      [data-services-panel] .service-handoff:empty { display:none; }
    </style>
    <div class="card"><div class="eyebrow">Direct browser handoff</div><h3>Open websites</h3>
      <p class="small muted">Choose a service to open in a new tab. You sign in and complete any booking, payment or application on that website.</p>
      <div class="services-search"><label>Find a website<input data-service="search" type="search" maxlength="200" autocomplete="off" placeholder="Search by name or category"></label>
        <label>Category<select data-service="category"><option value="">All categories</option>${SERVICE_GROUPS.map((entry) => `<option value="${entry.id}">${esc(entry.title)}</option>`).join("")}</select></label>
        <button class="btn" type="button" data-service="clear">Clear search</button></div>
      <p class="small muted" data-service="count"></p><p class="small muted" data-service="status" role="status" aria-live="polite"></p>
    </div>
    <div class="grid two" data-service="catalog"></div>
    <div class="card"><div class="eyebrow">Prepare a website search</div><h3>Choose what to send</h3><p class="small muted">Enter the details below, review the prepared link, then open it. Only those fields are included. Preparing a link stays in this page.</p></div>
    <div class="grid two">
      <article class="card"><h3>Directions</h3><form class="services-form" data-service="mapsForm" autocomplete="off">
        <label>Destination<input data-service="maps-destination" maxlength="200" required placeholder="Place or address"></label>
        <button class="btn" type="submit">Prepare Maps link</button></form><div class="service-handoff" data-service="mapsResult" aria-live="polite"></div></article>
      <article class="card"><h3>Flights</h3><form class="services-form" data-service="flightsForm" autocomplete="off">
        <label>From (optional)<input data-service="flights-origin" maxlength="200" placeholder="City or airport"></label>
        <label>To<input data-service="flights-destination" maxlength="200" required placeholder="City or airport"></label>
        <label>Departure date (optional)<input data-service="flights-date" type="date"></label>
        <button class="btn" type="submit">Prepare flight search</button></form><div class="service-handoff" data-service="flightsResult" aria-live="polite"></div></article>
      <article class="card"><h3>Jobs</h3><form class="services-form" data-service="jobsForm" autocomplete="off">
        <label>Role or keywords<input data-service="jobs-keywords" maxlength="200" required placeholder="Role, skills or company"></label>
        <label>Location (optional)<input data-service="jobs-location" maxlength="200" placeholder="City or region"></label>
        <button class="btn" type="submit">Prepare job search</button></form><div class="service-handoff" data-service="jobsResult" aria-live="polite"></div></article>
    </div>`;
  const $ = (name) => container.querySelector(`[data-service="${name}"]`), events = [], prepared = new Map();
  let renderedContext = "", renderedScope = null, destroyed = false;
  const on = (node, event, handler) => { node.addEventListener(event, handler); events.push(() => node.removeEventListener(event, handler)); };
  function clearPrepared(kind) { prepared.delete(kind); $(kind + "Result").replaceChildren(); }
  function reset() {
    renderedContext = ""; renderedScope = null; prepared.clear();
    $("search").value = ""; $("category").value = ""; $("catalog").replaceChildren(); $("count").textContent = ""; $("status").textContent = "";
    for (const [kind, names] of Object.entries(fields)) { for (const name of names) $(`${kind}-${name}`).value = ""; clearPrepared(kind); }
  }
  function assertView() {
    const state = adapter.getState();
    if (destroyed || !renderedContext || contextFor(state) !== renderedContext) throw new Error("Account or space changed. Review the website link again.");
    if (state.user?.uid) { if (!renderedScope) throw new Error("The account is changing. Reopen this view before continuing."); adapter.assertScope(renderedScope); }
    return renderedScope;
  }
  function render() {
    if (destroyed) return;
    const state = adapter.getState(), next = contextFor(state);
    let changed = renderedContext && renderedContext !== next;
    if (!changed && renderedScope) { try { adapter.assertScope(renderedScope); } catch { changed = true; } }
    if (changed) reset();
    renderedContext = next; renderedScope = state.user?.uid ? adapter.captureScope() : null;
    const groups = serviceGroups($("search").value, $("category").value), count = groups.reduce((total, entry) => total + entry.services.length, 0);
    $("count").textContent = `${count} of ${SERVICE_COUNT} website links. Each opens in a new tab.`;
    $("catalog").innerHTML = groups.map((entry) => `<article class="card"><h4>${esc(entry.title)}</h4><ul class="service-links">${entry.services.map((service) => `<li><a class="service-link" href="${esc(service.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-service-link="${service.id}" aria-label="Open ${esc(service.name)} in a new tab"><span><b>${esc(service.name)}</b><small class="muted">${esc(service.url.replace(/^https:\/\//, ""))}</small></span><span aria-hidden="true">↗</span></a></li>`).join("")}</ul></article>`).join("") || '<div class="card muted">No websites match this search. Try a name or another category.</div>';
  }
  function stale(error) { reset(); render(); $("status").textContent = error.message || "Review this website link again."; }
  for (const [kind, names] of Object.entries(fields)) {
    for (const name of names) on($(`${kind}-${name}`), "input", () => clearPrepared(kind));
    on($(kind + "Form"), "submit", (event) => {
      event.preventDefault();
      try {
        const scope = assertView(), values = Object.fromEntries(names.map((name) => [name, $(`${kind}-${name}`).value]));
        const handoff = buildServiceHandoff(kind, values); prepared.set(kind, { ...handoff, scope, context: renderedContext });
        $(kind + "Result").innerHTML = `<p class="small">${esc(handoff.summary)}</p><p class="small muted">${esc(new URL(handoff.url).hostname)} · The entered fields will be included when you open this link.</p><a class="btn primary" href="${esc(handoff.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-service-handoff="${kind}">${esc(handoff.title)} <span aria-hidden="true">↗</span></a>`;
        $("status").textContent = "Link prepared. Review it, then open the website when ready.";
      } catch (error) { clearPrepared(kind); try { assertView(); $(kind + "Result").textContent = error.message; } catch { stale(error); } }
    });
  }
  on(container, "click", (event) => {
    const link = event.target.closest("[data-service-link],[data-service-handoff]"); if (!link || !container.contains(link)) return;
    try {
      assertView();
      if (link.dataset.serviceHandoff) {
        const draft = prepared.get(link.dataset.serviceHandoff);
        if (!draft || draft.context !== renderedContext) throw new Error("Prepare and review this website link again.");
        if (draft.scope) adapter.assertScope(draft.scope);
      }
    } catch (error) { event.preventDefault(); stale(error); }
  });
  on($("search"), "input", render); on($("category"), "change", render);
  on($("clear"), "click", () => { $("search").value = ""; $("category").value = ""; render(); });
  render();
  return { render, reset, destroy() { destroyed = true; reset(); events.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.servicesPanel; } };
}
