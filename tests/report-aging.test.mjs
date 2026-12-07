import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");

function loadHelpers() {
  const start = source.indexOf("/* aging-helpers:start */");
  const end = source.indexOf("/* aging-helpers:end */");
  assert.ok(start > -1 && end > start, "the aging helpers block is missing");
  const body = source.slice(start + "/* aging-helpers:start */".length, end);
  return new Function(body + "\nreturn {AGING_BUCKETS,agingDays,agingBucketKey,buildAgingRows};")();
}

test("aging buckets follow the age of the invoice", () => {
  const { agingDays, agingBucketKey, AGING_BUCKETS } = loadHelpers();
  assert.equal(agingDays("2026-11-07", "2026-12-07"), 30);
  assert.equal(agingBucketKey(0), "d0");
  assert.equal(agingBucketKey(30), "d0");
  assert.equal(agingBucketKey(31), "d30");
  assert.equal(agingBucketKey(60), "d30");
  assert.equal(agingBucketKey(61), "d60");
  assert.equal(agingBucketKey(91), "d90");
  assert.equal(agingBucketKey(180), "d90");
  assert.equal(agingBucketKey(181), "d180");
  assert.equal(agingBucketKey(-5), "d0", "a future dated invoice is not overdue");
  assert.equal(AGING_BUCKETS.length, 5);
});

test("aging rows group open items per customer and total each bucket", () => {
  const { buildAgingRows } = loadHelpers();
  const items = [
    { partyId: "C1", partyName: "Alpha", date: "2026-12-01", remaining: 1000 },
    { partyId: "C1", partyName: "Alpha", date: "2026-10-01", remaining: 500 },
    { partyId: "C2", partyName: "Beta", date: "2026-01-01", remaining: 250.5 },
    { partyId: "C3", partyName: "Settled", date: "2026-11-01", remaining: 0 },
  ];
  const result = buildAgingRows(items, "2026-12-07");
  assert.equal(result.rows.length, 2, "a fully settled invoice creates no row");
  const alpha = result.rows.find((row) => row.partyId === "C1");
  assert.equal(alpha.cells.d0, 1000);
  assert.equal(alpha.cells.d60, 500);
  assert.equal(alpha.total, 1500);
  assert.equal(alpha.count, 2);
  assert.equal(alpha.oldest, "2026-10-01");
  assert.equal(result.rows[0].partyId, "C1", "the largest balance comes first");
  assert.equal(result.totals.d0, 1000);
  assert.equal(result.totals.d60, 500);
  assert.equal(result.totals.d180, 250.5);
  assert.equal(result.openTotal, 1750.5);
  assert.equal(result.invoiceCount, 3);
  assert.equal(result.openTotal, Object.values(result.totals).reduce((sum, value) => sum + value, 0), "bucket totals add up to the open total");
});

test("the aging report reads open items from the invoice subledger", () => {
  assert.match(source, /partyInvoiceOptions\('customer',partyId\)\.forEach/, "open invoices come from the shared party subledger");
  assert.match(source, /report==='aging'\?customerAgingContent\(\):null/, "the report is reachable from the reports tab");
  assert.match(source, /slice\(0,4\)==='1210'/, "the reconciliation reads the customer control account");
});
