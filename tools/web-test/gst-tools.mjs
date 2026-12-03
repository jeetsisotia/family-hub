import assert from "node:assert/strict";
import { amountToPaise, percentBasisPoints, estimateGst, formatPaise } from "../../web/gst-tools.mjs";

assert.equal(amountToPaise("1,234.50"), 123450n);
assert.equal(amountToPaise("0.01"), 1n);
assert.equal(percentBasisPoints("18"), 1800n);
assert.equal(percentBasisPoints("18.25"), 1825n);
assert.deepEqual(estimateGst({ amount:"1000.00",rate:"18" }),{
  basePaise:100000,taxPaise:18000,totalPaise:118000,cgstPaise:9000,sgstPaise:9000,igstPaise:0
});
assert.deepEqual(estimateGst({ amount:"1180",rate:"18",inclusive:true }),{
  basePaise:100000,taxPaise:18000,totalPaise:118000,cgstPaise:9000,sgstPaise:9000,igstPaise:0
});
assert.deepEqual(estimateGst({ amount:"1180",rate:"18",inclusive:true,interstate:true }),{
  basePaise:100000,taxPaise:18000,totalPaise:118000,cgstPaise:0,sgstPaise:0,igstPaise:18000
});
assert.deepEqual(estimateGst({ amount:"0.01",rate:"50" }),{
  basePaise:1,taxPaise:1,totalPaise:2,cgstPaise:0,sgstPaise:1,igstPaise:0
});
assert.equal(estimateGst({ amount:"12.50",rate:"0",inclusive:true }).taxPaise,0);
assert.throws(()=>amountToPaise("-1"),/Enter an amount/);
assert.throws(()=>amountToPaise("1.005"),/Enter an amount/);
assert.throws(()=>amountToPaise("9999999999"),/supported range/);
assert.throws(()=>percentBasisPoints("101"),/between 0 and 100/);
assert.throws(()=>percentBasisPoints("18.125"),/percentage/);
assert.ok(formatPaise(118000).includes("1,180"));
console.log("ALL PASSED: offline paise-safe GST inclusive/exclusive, split, input and rounding.");
