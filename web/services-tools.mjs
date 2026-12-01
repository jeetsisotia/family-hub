/** Website handoffs from native ui/browser/ServicesScreen.kt and AgentScreens.kt.
 * These are destinations, not authenticated connectors. No network or storage. */
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const group = (title, entries) => Object.freeze({ id: slug(title), title, services: Object.freeze(entries.map(([name, url]) => Object.freeze({ id: slug(name), name, url }))) });
export const SERVICE_GROUPS = Object.freeze([
  group("AI assistants (sign in with your account)", [
    ["ChatGPT", "https://chatgpt.com"], ["Claude", "https://claude.ai"], ["Gemini", "https://gemini.google.com"],
    ["Perplexity", "https://www.perplexity.ai"], ["Copilot", "https://copilot.microsoft.com"]
  ]),
  group("Rides", [["Uber", "https://m.uber.com"], ["Ola", "https://book.olacabs.com"], ["Rapido", "https://www.rapido.bike"], ["Google Maps", "https://maps.google.com"]]),
  group("Social and messages", [
    ["WhatsApp", "https://web.whatsapp.com"], ["WhatsApp Business", "https://web.whatsapp.com"], ["Instagram", "https://www.instagram.com"],
    ["Facebook", "https://m.facebook.com"], ["Telegram", "https://web.telegram.org"], ["X", "https://x.com"], ["Snapchat", "https://www.snapchat.com"], ["LinkedIn", "https://www.linkedin.com"]
  ]),
  group("Google", [["Gmail", "https://mail.google.com"], ["YouTube", "https://m.youtube.com"], ["Drive", "https://drive.google.com"], ["Calendar", "https://calendar.google.com"], ["Translate", "https://translate.google.com"]]),
  group("Shopping", [
    ["Amazon.in", "https://www.amazon.in"], ["Flipkart", "https://www.flipkart.com"], ["Myntra", "https://www.myntra.com"], ["Ajio", "https://www.ajio.com"],
    ["Blinkit", "https://blinkit.com"], ["Zepto", "https://www.zeptonow.com"], ["BigBasket", "https://www.bigbasket.com"]
  ]),
  group("Food", [["Swiggy", "https://www.swiggy.com"], ["Zomato", "https://www.zomato.com"]]),
  group("Travel", [["IRCTC trains", "https://www.irctc.co.in"], ["MakeMyTrip", "https://www.makemytrip.com"], ["Google Flights", "https://www.google.com/travel/flights"], ["Google Hotels", "https://www.google.com/travel/hotels"], ["redBus", "https://www.redbus.in"]]),
  group("Bills and payments", [["Paytm", "https://paytm.com"], ["PhonePe", "https://www.phonepe.com"], ["Google Pay", "https://pay.google.com"], ["Bharat BillPay", "https://www.bharat-connect.com"]]),
  group("Government", [
    ["DigiLocker", "https://www.digilocker.gov.in"], ["UMANG", "https://web.umang.gov.in"], ["Income Tax e-filing", "https://www.incometax.gov.in"],
    ["Passport Seva", "https://www.passportindia.gov.in"], ["Parivahan (vehicle, licence)", "https://parivahan.gov.in"], ["EPFO", "https://www.epfindia.gov.in"], ["mAadhaar / UIDAI", "https://uidai.gov.in"]
  ]),
  group("Banking and insurance", [["SBI", "https://www.onlinesbi.sbi"], ["HDFC Bank", "https://www.hdfcbank.com"], ["ICICI Bank", "https://www.icicibank.com"], ["Axis Bank", "https://www.axisbank.com"], ["LIC", "https://licindia.in"], ["Policybazaar", "https://www.policybazaar.com"]]),
  group("Jobs", [["LinkedIn Jobs", "https://www.linkedin.com/jobs"], ["Naukri", "https://www.naukri.com"], ["Indeed", "https://in.indeed.com"]])
]);
export const SERVICE_COUNT = SERVICE_GROUPS.reduce((count, entry) => count + entry.services.length, 0);
export function serviceGroups(query = "", category = "") {
  const search = String(query).trim().toLowerCase();
  return SERVICE_GROUPS.filter((entry) => !category || entry.id === category).map((entry) => ({ ...entry,
    services: entry.services.filter((service) => !search || entry.title.toLowerCase().includes(search) || service.name.toLowerCase().includes(search) || service.url.toLowerCase().includes(search))
  })).filter((entry) => entry.services.length);
}
function field(value, label, required = true, max = 200) {
  if (typeof value !== "string") { if (!required && value === undefined) return ""; throw new Error(`Enter ${label}.`); }
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new Error(`Use a single line for ${label}.`);
  const clean = value.trim().replace(/\s+/g, " ");
  if (required && !clean || clean.length > max) throw new Error(`Enter ${label} using ${required ? "1" : "0"}–${max} characters.`);
  return clean;
}
function flightDate(value) {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Choose a valid departure date.");
  const [year, month, day] = value.split("-").map(Number), date = new Date(0);
  date.setUTCFullYear(year, month - 1, day); date.setUTCHours(12, 0, 0, 0);
  if (year < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) throw new Error("Choose a valid departure date.");
  return value;
}

/** Only explicitly supplied form values enter the fixed website's query string. */
export function buildServiceHandoff(kind, fields) {
  const allowed = { maps: ["destination"], flights: ["origin", "destination", "date"], jobs: ["keywords", "location"] };
  if (!Object.hasOwn(allowed, kind) || !fields || typeof fields !== "object" || Array.isArray(fields) || Object.keys(fields).some((key) => !allowed[kind].includes(key))) throw new Error("Choose a supported website form and its fields.");
  if (kind === "maps") {
    const destination = field(fields.destination, "a destination"), url = new URL("https://www.google.com/maps/dir/");
    url.searchParams.set("api", "1"); url.searchParams.set("destination", destination);
    return { title: "Open Google Maps", url: url.href, summary: `Directions to ${destination}` };
  }
  if (kind === "flights") {
    const origin = field(fields.origin, "an origin", false), destination = field(fields.destination, "a destination"), date = flightDate(fields.date);
    const query = `Flights ${origin ? `from ${origin} ` : ""}to ${destination}${date ? ` ${date}` : ""}`, url = new URL("https://www.google.com/travel/flights");
    url.searchParams.set("q", query);
    return { title: "Open Google Flights", url: url.href, summary: query };
  }
  const keywords = field(fields.keywords, "job keywords"), location = field(fields.location, "a location", false), url = new URL("https://www.linkedin.com/jobs/search/");
  url.searchParams.set("keywords", keywords); if (location) url.searchParams.set("location", location);
  return { title: "Open LinkedIn Jobs", url: url.href, summary: `${keywords}${location ? ` · ${location}` : ""}` };
}
