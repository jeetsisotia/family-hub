// The same cases as tools/health-test/FoodBarcodeTest.kt, for web/food-barcode.mjs.
import assert from "node:assert/strict";
import { barcode, shopLabel, foodAmount, foodKcal, foodNote, foodProduct, lookUpFood } from "../../web/food-barcode.mjs";

assert.equal(barcode(" 8 901058 000290 "), "8901058000290"); assert.equal(barcode("96385074"), "96385074"); assert.equal(barcode("036000291452"), "036000291452");
assert.equal(barcode("३०१७६२०४२२००३"), "3017620422003", "Hindi digits");
for (const bad of ["", "1234", "3017620422004", "301762042200A", "3017620422003/../x", "301762-0422003", "000000000000000", null]) assert.equal(barcode(bad), null, `not a barcode: ${bad}`);

const p = (product_name, kcal, kj, brands = "Brand, Other") => foodProduct("96385074", { product_name, brands, serving_size: "30 g", nutriments: { "energy-kcal_100g": kcal, "energy-kj_100g": kj } });
assert.deepEqual(p("Biscuits", 450), { code: "96385074", title: "Biscuits (Brand)", kcal100: 450, oddEnergy: false, serving: "30 g" });
assert.equal(p("Brand Biscuits", "450.5").kcal100, 450.5); assert.equal(p("Brand Biscuits", 1).title, "Brand Biscuits");
assert.ok(Math.abs(p("Juice", undefined, 180).kcal100 - 43.02) < 0.01); assert.equal(p("Water", 0).kcal100, 0);
assert.deepEqual([p("Odd", 4500).kcal100, p("Odd", 4500).oddEnergy, p("Odd", -1).kcal100, p("None").kcal100, p("None").oddEnergy], [null, true, null, null, false]);
for (const none of ["  ", null, undefined, 5]) assert.equal(p(none, 100), null); assert.equal(foodProduct("96385074", undefined), null);
assert.equal(p("A\nB" + "x".repeat(300), 1, 1, null).title.length, 120);

assert.equal(foodAmount("30"), 30); assert.equal(foodAmount(" 12,5 "), 12.5); assert.equal(foodAmount("२००"), 200);
for (const bad of ["", "0", "-5", "abc", "30g", "999999", "NaN", "Infinity"]) assert.equal(foodAmount(bad), null, `not an amount: ${bad}`);
assert.equal(foodKcal(539, 30), 162); assert.equal(foodKcal(0, 250), 0);
assert.equal(foodNote("96385074", null), "Barcode 96385074, data from Open Food Facts."); assert.equal(foodNote("96385074", 12.5), "12.5 g or ml. Barcode 96385074, data from Open Food Facts.");

let calls = 0; const answer = (status, body) => async (url, options) => { calls++; assert.equal(new URL(url).pathname, "/api/v2/product/96385074.json"); assert.equal(options.credentials, "omit"); assert.equal(options.referrerPolicy, "no-referrer"); return { status, ok: status === 200, json: async () => body }; };
assert.equal((await lookUpFood("96385074", { fetchFn: answer(200, { product: { product_name: "Tea" } }) })).title, "Tea");
assert.equal(await lookUpFood("96385074", { fetchFn: answer(404) }), null);
await assert.rejects(lookUpFood("96385074", { fetchFn: answer(500) }));
await assert.rejects(lookUpFood("96385075/../x", { fetchFn: answer(200) })); assert.equal(calls, 3, "a number that is not a barcode is never sent");
assert.equal(shopLabel("B08VTCXVQY"), "B08VTCXVQY"); assert.equal(shopLabel("3017620422003"), null); assert.equal(shopLabel("१२३"), null); assert.equal(shopLabel(" "), null);
console.log("food-barcode: passed");
