import { estimateGst, formatPaise } from "./gst-tools.mjs";

/** Local-only calculator: no storage, network, Firebase or tax slab lookup. */
export function mountGstCalculator(container) {
  if (!container) return;
  container.innerHTML = `
    <div class="card" data-gst-calculator>
      <h3>GST estimate (offline)</h3>
      <p class="small muted">Enter the applicable GST rate yourself. This calculator does not determine a product's legal GST classification or effective tax date.</p>
      <form data-gst-form class="grid two">
        <label>Amount (₹)
          <input data-gst-amount type="text" inputmode="decimal" placeholder="1000.00" value="1000.00" required aria-label="Amount in rupees">
        </label>
        <label>GST rate (%)
          <input data-gst-rate type="text" inputmode="decimal" placeholder="18" value="18" required aria-label="Applicable GST rate percent">
        </label>
        <label>Amount type
          <select data-gst-mode><option value="exclusive">Before GST</option><option value="inclusive">Including GST</option></select>
        </label>
        <label>Supply type
          <select data-gst-split><option value="intra">Within state (CGST + SGST)</option><option value="inter">Interstate (IGST)</option></select>
        </label>
        <button class="btn primary" type="submit">Calculate locally</button>
      </form>
      <p data-gst-result role="status" aria-live="polite" class="small muted">No details are uploaded or saved.</p>
      <p class="small muted">GST amount is rounded to the nearest paisa; CGST + SGST may differ by one paisa to preserve the exact total. Confirm rates and eligibility with current official tax notifications.</p>
    </div>`;
  const form = container.querySelector("[data-gst-form]");
  const result = container.querySelector("[data-gst-result]");
  const get = name => container.querySelector("[data-gst-" + name + "]");
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const calc = estimateGst({
        amount: get("amount").value,
        rate: get("rate").value,
        inclusive: get("mode").value === "inclusive",
        interstate: get("split").value === "inter"
      });
      const components = get("split").value === "inter"
        ? "IGST " + formatPaise(calc.igstPaise)
        : "CGST " + formatPaise(calc.cgstPaise) + " + SGST " + formatPaise(calc.sgstPaise);
      result.textContent = "Taxable amount " + formatPaise(calc.basePaise) +
        " · GST " + formatPaise(calc.taxPaise) + " (" + components + ")" +
        " · Total " + formatPaise(calc.totalPaise);
    } catch (error) {
      result.textContent = error.message || "Could not calculate.";
    }
  });
  return { reset() {
    form.reset();
    result.textContent = "No details are uploaded or saved.";
  } };
}
