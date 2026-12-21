import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const moduleSource = fs.readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");
const apiSource = fs.readFileSync(new URL("../financial-api.js", import.meta.url), "utf8");
const deployedModuleSource = fs.readFileSync(new URL("../web-dist/financial-module.js", import.meta.url), "utf8");

test("the year close screen previews readiness and submits a separate review draft", () => {
  assert.match(moduleSource, /\{value:'yearClose',label:'إقفال السنة المالية'\}/);
  assert.match(moduleSource, /report==='yearClose'\?yearCloseContent\(\):null/);
  assert.match(moduleSource, /action:'previewFiscalYearClose'/);
  assert.match(moduleSource, /action:'submitFiscalYearClose'/);
  assert.match(moduleSource, /confirmedChecks:manualChecks\.map/);
  assert.match(moduleSource, /مسودة قيد الإقفال/);
  assert.match(moduleSource, /inventoryReview/);
  assert.match(moduleSource, /api\('\?resource=closedYears'\)/, "closed years and pending close requests are read back from the server");
});

test("nothing in the app posts or closes a year automatically", () => {
  const submitCalls = moduleSource.match(/submitFiscalYearClose/g) || [];
  assert.equal(submitCalls.length, 1, "the submit action exists only in the explicit button handler");
  assert.ok(!/useEffect\([^)]*submitFiscalYearClose/.test(moduleSource), "no effect submits a close");
  assert.ok(!/action:'closeFiscalYear'/.test(moduleSource), "the UI no longer calls the legacy direct-close action");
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

test("the API creates a draft and closes the year only in the explicit review approval path", () => {
  assert.match(apiSource, /if\(action==="previewFiscalYearClose"\)/);
  assert.match(apiSource, /if\(action==="submitFiscalYearClose"\|\|action==="closeFiscalYear"\)/);
  assert.match(apiSource, /status:"pending_review"/);
  assert.ok(apiSource.includes('updates["reviewQueue/"+journalId]=reviewRecord(draft)'));
  assert.match(apiSource, /if\(doc\.type==="journal"&&doc\.sourceType==="yearEndClose"\)/);
  assert.ok(apiSource.includes('updates["closedYears/"+year]'));
  assert.ok(apiSource.includes('updates["fiscalCloseRequests/"+year]=null'));
});

test("closed fiscal years show a carry-forward comparison without creating duplicate opening entries", () => {
  assert.ok(moduleSource.includes("مقارنة الأرصدة الختامية والافتتاحية"));
  assert.ok(moduleSource.includes("بوصفها أرصدة افتتاحية في 1 يناير"));
  assert.ok(moduleSource.includes("لا يُنشأ قيد افتتاحي مكرر"));
  assert.ok(moduleSource.includes("inventoryReview:false"), "changing the selected year resets the inventory confirmation too");
});
