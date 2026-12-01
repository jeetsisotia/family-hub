import { recordDateToMillis } from "./record-catalog.mjs";

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const decimal = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";
const dateLabel = at => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function vitalValue(record) {
  const raw = String(record.value ?? "").trim(), kind = record.kind;
  if (!raw) return null;
  if (kind === "Blood pressure") {
    const match = new RegExp(`^(${decimal})\\s*/\\s*(${decimal})(?:\\s*mm\\s*hg)?$`, "i").exec(raw);
    if (!match) return null;
    const values = [Number(match[1]), Number(match[2])];
    return values.every(Number.isFinite) ? { values, unit: "mmHg", labels: ["Systolic", "Diastolic"] } : null;
  }
  const match = new RegExp(`^(${decimal})\\s*([a-zA-Z°%/ ]*)$`).exec(raw);
  if (!match || !Number.isFinite(Number(match[1]))) return null;
  let unit = match[2].trim().toLowerCase(), expected = "";
  if (kind === "Weight (kg)") { expected = "kg"; if (unit && !["kg", "kgs"].includes(unit)) return null; }
  if (kind === "Heart rate") { expected = "bpm"; if (unit && !["bpm", "beats/min"].includes(unit)) return null; }
  if (kind === "SpO2 (%)") { expected = "%"; if (unit && unit !== "%") return null; }
  if (kind === "Sleep (hours)") { expected = "hours"; if (unit && !["h", "hr", "hrs", "hour", "hours"].includes(unit)) return null; }
  if (kind === "Temperature") {
    if (["c", "°c", "celsius"].includes(unit)) unit = "°C";
    else if (["f", "°f", "fahrenheit"].includes(unit)) unit = "°F";
    else if (unit) return null;
  }
  if (["Sugar fasting", "Sugar after food"].includes(kind)) {
    if (["mg/dl", "mg/d l"].includes(unit)) unit = "mg/dL";
    else if (unit === "mmol/l") unit = "mmol/L";
    else if (unit) return null;
  }
  return { values: [Number(match[1])], unit: expected || unit || "as entered", labels: [kind || "Reading"] };
}

export function vitalSeries(state) {
  const groups = new Map();
  for (const row of state.items || []) {
    if (row.type !== "vital" || row.isDeleted || state.space === "personal" && !row._private || state.space === "family" && row._private) continue;
    const parsed = vitalValue(row);
    let at = null; try { at = recordDateToMillis(row.dateMillis); } catch { /* Keep old text/date records visible without plotting an invented date. */ }
    const person = String(row.memberName || "Unspecified person"), kind = String(row.kind || "Other"), unit = parsed?.unit || "text readings";
    const key = JSON.stringify([person, kind, !!row._private, unit]);
    if (!groups.has(key)) groups.set(key, { key, person, kind, private: !!row._private, unit, labels: parsed?.labels || [], rows: [] });
    groups.get(key).rows.push({ ...row, at: Number.isFinite(at) && at > 0 ? at : null, values: parsed?.values || null });
  }
  return [...groups.values()].map(group => ({ ...group, rows: group.rows.sort((a, b) => (b.at || 0) - (a.at || 0)) }))
    .sort((a, b) => (b.rows[0]?.at || 0) - (a.rows[0]?.at || 0));
}

function chart(group) {
  const readings = group.rows.filter(row => row.at && row.values).slice(0, 30).reverse();
  if (!readings.length) return '<p class="small muted">No dated numeric measurements to plot. The original values are listed below.</p>';
  const all = readings.flatMap(row => row.values), min = Math.min(...all), max = Math.max(...all), padding = (max - min) * .12 || Math.max(1, Math.abs(max) * .05);
  const low = min - padding, high = max + padding, first = readings[0].at, last = readings.at(-1).at;
  const x = at => first === last ? 280 : 58 + (at - first) / (last - first) * 444;
  const y = value => 156 - (value - low) / (high - low) * 126;
  const series = readings[0].values.map((_, index) => {
    const color = index ? "#c27615" : "var(--accent)", points = readings.map(row => `${x(row.at).toFixed(2)},${y(row.values[index]).toFixed(2)}`).join(" ");
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.5"/>` + readings.map(row => `<circle cx="${x(row.at).toFixed(2)}" cy="${y(row.values[index]).toFixed(2)}" r="4" fill="${color}"><title>${esc(`${dateLabel(row.at)}: ${group.labels[index]} ${row.values[index]} ${group.unit}`)}</title></circle>`).join("");
  }).join("");
  return `<svg viewBox="0 0 560 200" role="img" aria-label="${esc(group.kind + " recorded measurements; exact values are in the table below")}" style="width:100%;height:auto;display:block;color:var(--muted)">
    <line x1="58" y1="156" x2="502" y2="156" stroke="var(--line)"/><line x1="58" y1="30" x2="502" y2="30" stroke="var(--line)"/>
    <text x="8" y="36" fill="currentColor" font-size="12">${esc(Number(high.toFixed(2)))}</text><text x="8" y="160" fill="currentColor" font-size="12">${esc(Number(low.toFixed(2)))}</text>
    ${series}<text x="58" y="190" fill="currentColor" font-size="11">${esc(dateLabel(first))}</text><text x="502" y="190" text-anchor="end" fill="currentColor" font-size="11">${esc(dateLabel(last))}</text></svg>
    <p class="small muted">${readings.length} plotted reading${readings.length === 1 ? "" : "s"}${group.labels.length === 2 ? " · Blue: systolic · Amber: diastolic" : ""} · ${esc(group.unit)}. Lines connect recorded measurements.</p>`;
}

export function mountVitalTrends(container, { getState }) {
  container.innerHTML = '<div class="card"><div class="row wrap"><div class="grow"><div class="eyebrow">Your recorded measurements</div><h3>Vital trends</h3></div><a class="btn" href="#records/vital">Manage readings</a></div><label class="small">Person &amp; measurement<select data-vital="series" aria-label="Vital trend" style="display:block;width:100%;margin:8px 0"></select></label><p data-vital="note" class="small muted"></p><div data-vital="chart"></div><div style="overflow:auto"><table class="dt" data-vital="table" style="width:100%"></table></div></div>';
  const node = name => container.querySelector(`[data-vital="${name}"]`);
  let selected = "", owner = "";
  function render() {
    const state = getState(), key = JSON.stringify([state.user?.uid, state.familyId, state.space]);
    if (owner !== key) selected = ""; owner = key;
    const groups = vitalSeries(state); if (!groups.some(group => group.key === selected)) selected = groups[0]?.key || "";
    node("series").innerHTML = groups.map(group => `<option value="${esc(group.key)}">${esc(`${group.person} · ${group.kind} · ${group.unit} · ${group.private ? "Only me" : "Family"}`)}</option>`).join("") || '<option value="">No readings yet</option>';
    node("series").value = selected; node("series").disabled = !groups.length;
    const group = groups.find(group => group.key === selected);
    node("note").textContent = group ? "Most recent 30 entries. People, spaces and explicit units stay separate. Text or undated entries are listed without inventing a number or date." : "Add a measurement with its date to start a history.";
    node("chart").innerHTML = group ? chart(group) : "";
    node("table").innerHTML = group ? '<thead><tr><th>Date</th><th>Recorded value</th><th>Notes</th></tr></thead><tbody>' + group.rows.slice(0, 30).map(row => `<tr><td>${row.at ? esc(dateLabel(row.at)) : "Not recorded"}</td><td>${esc(row.value)}</td><td style="overflow-wrap:anywhere">${esc(row.notes || "")}</td></tr>`).join("") + '</tbody>' : "";
  }
  const change = () => { selected = node("series").value; render(); };
  node("series").addEventListener("change", change);
  return { render, reset() { selected = ""; owner = ""; for (const name of ["series", "chart", "table"]) node(name).replaceChildren(); node("note").textContent = ""; }, destroy() { node("series").removeEventListener("change", change); container.replaceChildren(); } };
}
