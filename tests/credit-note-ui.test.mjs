import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");

test("the credit note screen is reachable and submits through the review queue", () => {
  assert.match(source, /\{value:'creditNotes',label:'الإشعارات الدائنة والمرتجعات'\}/);
  assert.match(source, /report==='creditNotes'\?creditNoteContent\(\):null/);
  assert.match(source, /api\('','POST',\{action:'submitCreditNote'/);
  assert.match(source, /لن يظهر أثره في القوائم إلا بعد الاعتماد/, "the screen says nothing posts before approval");
});

test("credited amounts reduce what the subledger still shows as open", () => {
  assert.match(source, /_remaining:Math\.max\(0,total-paid-n\(doc\.creditedTotal\|\|0\)-allocated\)/, "open amounts subtract credit notes");
});

test("the sales register carries a credit notes section", () => {
  assert.match(source, /doc\.type==='creditNote'&&doc\.invoiceType==='sales'&&doc\.status==='posted'/);
  assert.match(source, /creditTotals/, "credit note totals are summarised");
});

test("returned stock is labelled in the inventory movement log", () => {
  assert.match(source, /item\.kind==="saleReturn"\?"مرتجع مبيعات"/);
});

test("the reports tab loads documents for the credit-note, register and aging reports", () => {
  assert.match(source, /if\(tab!=='reports'&&tab!=='invoices'\)return;/, "the reports and invoices tabs fetch the documents they need");
  assert.match(source, /\['aging','salesRegister','creditNotes'\]\.includes\(report\)/);
  assert.match(source, /api\(.\?resource=documents.\)/, "documents are fetched for these reports");
});

test("credit note row inputs sit under column headers without repeating the label", () => {
  assert.doesNotMatch(source, /field\('الكمية المرتجعة'/);
  assert.doesNotMatch(source, /field\('قيمة الإشعار'/);
});
