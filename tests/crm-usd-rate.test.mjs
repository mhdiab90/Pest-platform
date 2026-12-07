import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../pest-crm-module.js", import.meta.url), "utf8");

function loadConversion() {
  const start = source.indexOf("const usdRateForDate=");
  assert.ok(start > -1, "usdRateForDate is missing from the CRM module");
  const marker = ":(Number(amount)||0);";
  const end = source.indexOf(marker, start);
  assert.ok(end > -1, "toEgp is missing from the CRM module");
  const body = source.slice(start, end + marker.length);
  const factory = new Function("usdRateHistory", "usdRate", body + "\nreturn {usdRateForDate,toEgp};");
  return factory;
}

test("USD values are converted at the rate in force on the record date", () => {
  const factory = loadConversion();
  const history = {
    "2026-01-01": { rate: 50 },
    "2026-02-01": { rate: 55 },
    "2026-03-01": { rate: 58 },
  };
  const { usdRateForDate, toEgp } = factory(history, "60");

  assert.equal(usdRateForDate("2026-01-15"), 50, "January records use the January rate");
  assert.equal(usdRateForDate("2026-02-01"), 55, "a rate applies from its own day");
  assert.equal(usdRateForDate("2026-04-10"), 58, "later records use the newest rate on or before them");
  assert.equal(usdRateForDate("2025-12-20"), 60, "records older than every stored rate fall back to the current rate");
  assert.equal(toEgp(100, "USD", "2026-01-15"), 5000);
  assert.equal(toEgp(100, "EGP", "2026-01-15"), 100);
  assert.equal(toEgp(100, "usd", "2026-04-10"), 5800);
});

test("the CRM stores a rate per day and reads it back", () => {
  assert.match(
    source,
    /listen\('pestCrm\/settings\/usdRates',setUsdRateHistory/,
    "the module subscribes to the stored rate history"
  );
  assert.match(
    source,
    /db\.ref\('pestCrm\/settings\/usdRates\/'\+today\(\)\)\.set\(\{rate:rate,/,
    "saving a rate writes it under the current day"
  );
  assert.match(
    source,
    /toEgp\(o\.amount,o\.currency,o\.date\|\|o\.createdAt\)/,
    "offer totals are converted at the offer's own date"
  );
});
