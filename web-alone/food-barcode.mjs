// A packaged food by its barcode, for the food diary form. Same rules and wording as Android health/FoodBarcode.kt and
// ui/health/FoodBarcodeAdd.kt. Nothing is looked up until the person taps Look up, only the barcode number is sent, and
// nothing is saved here: the form's own fields are filled in, to be checked before Save.
const HOST = "https://world.openfoodfacts.org";
export const foodPage = (code) => `${HOST}/product/${code}`;

/** Digits of any keyboard the app supports (Hindi and others) as 0-9. */
const ascii = (text) => String(text ?? "").replace(/\p{Nd}/gu, (d) => {
  let zero = d.codePointAt(0);
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && d.codePointAt(0) - zero < 9) zero--;
  return String(d.codePointAt(0) - zero);
});

/** EAN-8, UPC-A, EAN-13 or a 14 digit code with a right check digit; null otherwise. Spaces are allowed, nothing else. */
export function barcode(typed) {
  const c = ascii(typed).replace(/\s/g, "");
  if (!/^[0-9]+$/.test(c) || ![8, 12, 13, 14].includes(c.length)) return null;
  const sum = [...c.slice(0, -1)].reverse().reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(c.at(-1)) ? c : null;
}

/** A shop's own label (it has letters), such as the B08... code on fresh food: no food database knows it. Null otherwise. */
export function shopLabel(typed) {
  const c = clean(typed, 40);
  return /\p{L}/u.test(c) ? c : null;
}

const number = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  return typeof v === "string" && /^\s*[-+]?[0-9]*\.?[0-9]+\s*$/.test(v) ? Number(v) : null;
};
const clean = (s, max) => (typeof s === "string" ? s : "").replace(/\p{Cc}/gu, "").trim().slice(0, max);

/** From the database's fields. Null when it has no name: then there is nothing to show. */
export function foodProduct(code, p) {
  const name = clean(p?.product_name, 120);
  if (!name) return null;
  const brand = clean(p.brands, 80).split(",")[0].trim(), n = p.nutriments || {};
  const kj = number(n["energy-kj_100g"]), raw = number(n["energy-kcal_100g"]) ?? (kj === null ? null : kj / 4.184);
  const ok = raw !== null && raw >= 0 && raw <= 920;            // pure fat has about 900 kcal in 100 g
  const title = !brand || name.toLowerCase().includes(brand.toLowerCase()) ? name : `${name} (${brand})`;
  return { code, title, kcal100: ok ? raw : null, oddEnergy: raw !== null && !ok, serving: clean(p.serving_size, 40) };
}

/** Grams or millilitres as typed; a comma is a decimal point. Null when it is not an amount one eats at once. */
export function foodAmount(typed) {
  const a = number(ascii(typed).trim().replace(",", "."));
  return a !== null && a > 0 && a <= 5000 ? a : null;
}
export const foodKcal = (per100, amount) => Math.round((per100 * amount) / 100);
export const foodNote = (code, amount) => `${amount === null ? "" : `${amount} g or ml. `}Barcode ${code}, data from Open Food Facts.`;

/** The product, or null when the database does not know this barcode. Throws when there is no answer. */
export async function lookUpFood(code, { fetchFn = fetch, signal } = {}) {
  if (barcode(code) !== code) throw new Error("Not a barcode");
  const r = await fetchFn(`${HOST}/api/v2/product/${code}.json?fields=product_name,brands,serving_size,nutriments`,
    { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("HTTP " + r.status);
  return foodProduct(code, (await r.json())?.product);
}

/** Puts the barcode step above the fields of a new food entry. [fields] is the form's field box. */
export function mountFoodBarcode(fields, { look = lookUpFood, changed = () => {} } = {}) {
  const field = (key) => fields.querySelector(`[data-k="${key}"]`);
  const box = document.createElement("details");
  box.className = "wide food-barcode"; box.style.gridColumn = "1 / -1";
  box.innerHTML = `<summary>Add from a barcode</summary>
    <p class="small muted">Only the barcode number is sent to Open Food Facts, a free public database. Like any website it also sees your internet address.</p>
    <label>Barcode number (8 to 14 digits)<input id="foodCode" inputmode="numeric" autocomplete="off" maxlength="20"></label>
    <button class="btn" type="button" id="foodLook">Look up</button>
    <p class="small" id="foodSays" role="status"></p>
    <div id="foodFound" hidden><label>How much you ate (g or ml)<input id="foodAmount" inputmode="decimal" autocomplete="off" maxlength="8"></label>
      <p class="small muted">Volunteers enter this data. Check it against the packet. <a id="foodLink" target="_blank" rel="noopener noreferrer">Data from Open Food Facts</a></p></div>`;
  fields.prepend(box);
  const at = (id) => box.querySelector("#" + id), says = at("foodSays"), amount = at("foodAmount");
  let product = null, busy = false;
  const filled = { title: "", kcal: "", notes: "" };
  // What the person typed stays: only an empty field, or one this step filled in, is written.
  const put = (key, value) => {
    const input = field(key);
    if (input.value.trim() && input.value !== filled[key]) return;
    input.value = value; filled[key] = input.value;
  };
  const work = () => {
    const eaten = foodAmount(amount.value), wrong = amount.value.trim() !== "" && eaten === null;
    amount.setCustomValidity(wrong ? "Enter the amount as a number, up to 5000." : "");   // the form does not save with a wrong amount
    put("kcal", product.kcal100 !== null && eaten !== null ? String(foodKcal(product.kcal100, eaten)) : "");
    put("notes", foodNote(product.code, eaten)); changed();
  };
  const forget = () => {
    if (!product) return;
    product = null; amount.value = ""; amount.setCustomValidity(""); at("foodFound").hidden = true;
    for (const key of Object.keys(filled)) put(key, "");
    changed();
  };
  const go = async () => {
    if (busy) return;
    forget();
    const code = barcode(at("foodCode").value);
    const label = shopLabel(at("foodCode").value);
    if (!code && label) { says.textContent = `${label} is the shop's own label, not a product barcode, so there is nothing to look up. Fresh and loose food often has only this. Fill in the food by hand below.`; return; }
    if (!code) { says.textContent = "That is not a complete barcode number. Check the digits under the bars."; return; }
    busy = true; at("foodLook").disabled = true; says.textContent = "Looking it up…";
    try {
      const p = await look(code, { signal: AbortSignal.timeout?.(15000) });
      if (!box.isConnected) return;                               // another form was opened meanwhile
      if (!p) { says.textContent = "Open Food Facts does not know this barcode. You can fill in the food by hand."; return; }
      product = p; at("foodLink").href = foodPage(code); at("foodFound").hidden = false;
      says.textContent = `${p.title}. ${p.kcal100 !== null ? `${Math.trunc(p.kcal100)} kcal in 100 g or ml.` : p.oddEnergy ? "The database's calorie value cannot be right, so it is not used." : "No calories in the database."}${p.serving ? ` Serving on record: ${p.serving}.` : ""}`;
      put("title", p.title); work(); amount.focus();
    } catch {
      if (box.isConnected) says.textContent = "Could not reach Open Food Facts. Check the internet connection and try again, or fill in the food by hand.";
    } finally { busy = false; at("foodLook").disabled = false; }
  };
  at("foodLook").addEventListener("click", go);
  at("foodCode").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });   // Enter looks up, it does not save
  amount.addEventListener("input", work);
  amount.addEventListener("invalid", () => { box.open = true; });   // a wrong amount in a closed box would stop Save without a word
  return box;
}
