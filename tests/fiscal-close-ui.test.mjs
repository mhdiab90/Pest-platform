import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const moduleSource = fs.readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");
const apiSource = fs.readFileSync(new URL("../financial-api.js", import.meta.url), "utf8");
const deployedModuleSource = fs.readFileSync(new URL("../web-dist/financial-module.js", import.meta.url), "utf8");

test("the year close screen is reachable and calls the close action explicitly", () => {
  assert.match(moduleSource, /\{value:'yearClose',label:'إقفال السنة المالية'\}/);
  assert.match(moduleSource, /report==='yearClose'\?yearCloseContent\(\):null/);
  assert.match(moduleSource, /api\('','POST',\{action:'closeFiscalYear',year:year,retainedEarningsCode:closeRetainedCode\}\)/);
  assert.match(moduleSource, /window\.confirm\('سيتم إنشاء قيد إقفال واحد للسنة '/, "the close asks before it runs");
  assert.match(moduleSource, /api\('\?resource=closedYears'\)/, "closed years are read back from the server");
});

test("nothing in the app closes a year on its own", () => {
  const autoCalls = moduleSource.match(/closeFiscalYear/g) || [];
  assert.equal(autoCalls.length, 1, "closeFiscalYear appears only in the explicit button handler");
  assert.ok(!/useEffect\([^)]*closeFiscalYear/.test(moduleSource), "no effect closes a year");
});

test("the server refuses a closed year at every posting entry point", () => {
  assert.match(apiSource, /const assertYearOpen=async dateValue=>/);
  const guards = apiSource.match(/await assertYearOpen\(/g) || [];
  const recordGuards = apiSource.match(/await assertFinancialRecordYearOpen\(/g) || [];
  assert.ok(guards.length >= 15, "direct posting and date-specific routes are guarded");
  assert.ok(recordGuards.length >= 8, "journal maintenance and approval routes also guard the underlying stock movement date");
  assert.match(apiSource, /const assertFinancialRecordYearOpen=async record=>/);
  assert.match(apiSource, /await assertFinancialRecordYearOpen\(next\)/, "reviewed inventory journals check their effective date");
  assert.match(apiSource, /await assertFinancialRecordYearOpen\(doc\)/, "review approval checks the source movement date");
  assert.match(apiSource, /await assertFinancialRecordYearOpen\(firstTarget\)/, "journal unpost and delete check the effective stock movement date");
  assert.match(apiSource, /await assertYearOpen\(reversalDate\)/, "journal reversal dates are guarded");
});


test("the retained earnings selector excludes capital and is synchronized to the deployed web module", () => {
  const retainedFilter = /String\(account\.code\)!==\x273100\x27[\s\S]*?أرباح\|ارباح\|retained/;
  assert.match(moduleSource, retainedFilter);
  assert.match(deployedModuleSource, retainedFilter);
  assert.ok(deployedModuleSource.includes("لا يوجد حساب أرباح مرحلة مستقل"), "the deployed web module contains the retained earnings guidance");
});
