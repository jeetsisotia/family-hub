// Cab booking links for the web (parity with the Android Cab agent). Pure functions, no network:
// the browser opens the chosen service's own page; SARAH sends nothing anywhere else.
const MAX = 200;

export function cleanPlace(text) {
  return String(text ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX);
}

export const CAB_SERVICES = Object.freeze([
  Object.freeze({ id: "uber", name: "Uber", prefill: true }),
  Object.freeze({ id: "ola", name: "Ola", prefill: false }),
  Object.freeze({ id: "rapido", name: "Rapido", prefill: false }),
]);

/** Returns { url, prefilled } for a service and an optional drop address, or null for an unknown service. */
export function cabLink(service, drop) {
  const place = cleanPlace(drop);
  if (service === "uber") {
    const q = new URLSearchParams({ action: "setPickup", pickup: "my_location" });
    if (place) q.set("dropoff[formatted_address]", place);
    return { url: `https://m.uber.com/ul/?${q}`, prefilled: Boolean(place) };
  }
  if (service === "ola") return { url: "https://www.olacabs.com/", prefilled: false };
  if (service === "rapido") return { url: "https://www.rapido.bike/", prefilled: false };
  return null;
}

/** Google Maps directions to the drop address from the current location; null when nothing was typed. */
export function mapsLink(drop) {
  const place = cleanPlace(drop);
  if (!place) return null;
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: place })}`;
}
