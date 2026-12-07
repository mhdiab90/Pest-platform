import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");

function loadHelpers() {
  const start = source.indexOf("/* sales-register-helpers:start */");
  const end = source.indexOf("/* sales-register-helpers:end */");
  assert.ok(start > -1 && end > start, "the sales register helpers block is missing");
  const body = source.slice(start + "/* sales-register-helpers:start */".length, end);
  return new Function(body + "\nreturn {salesRegisterMonthInRange,buildSalesRegister};")();
}

const docs = [
  { id: "i1", type: "invoice", invoiceType: "sales", status: "posted", date: "2026-11-03", number: "S-2026-0002", partyId: "C1", partyName: "Alpha", totals: { net: 1000, vat: 140, total: 1140 }, paidAmount: 400, journalId: "j1", journalNumber: "JV-1" },
  { id: "i2", type: "invoice", invoiceType: "sales", status: "posted", date: "2026-10-15", number: "S-2026-0001", partyId: "C2", partyName: "Beta", lines: [{ quantity: 2, unitPrice: 500, discount: 100 }], discount: 0, taxAmount: 126, total: 1026, paidAmount: 1026 },
  { id: "i3", type: "invoice", invoiceType: "purchase", status: "posted", date: "2026-10-20", number: "P-1", totals: { net: 500, vat: 70, total: 570 } },
  { id: "i4", type: "invoice", invoiceType: "sales", status: "review", date: "2026-10-21", number: "S-2026-0009", totals: { net: 300, vat: 42, total: 342 } },
  { id: "i5", type: "invoice", invoiceType: "sales", status: "posted", date: "2026-09-30", number: "S-2026-0000", totals: { net: 100, vat: 14, total: 114 } },
];

test("the sales register lists posted sales invoices inside the period only", () => {
  const { buildSalesRegister } = loadHelpers();
  const result = buildSalesRegister(docs, "2026-10", "2026-11");
  assert.deepEqual(result.rows.map((row) => row.number), ["S-2026-0001", "S-2026-0002"], "sorted by date, purchases and other months excluded");
  assert.equal(result.pending, 1, "unposted sales invoices in the period are counted separately");
});

test("the register breaks the invoice into net, tax and other taxes", () => {
  const { buildSalesRegister } = loadHelpers();
  const result = buildSalesRegister(docs, "2026-10", "2026-11");
  const withTotals = result.rows.find((row) => row.number === "S-2026-0002");
  assert.equal(withTotals.net, 1000);
  assert.equal(withTotals.vat, 140);
  assert.equal(withTotals.otherTax, 0);
  assert.equal(withTotals.total, 1140);
  assert.equal(withTotals.paid, 400);
  assert.equal(withTotals.remaining, 740);
  assert.equal(withTotals.journalNumber, "JV-1");

  const fromLines = result.rows.find((row) => row.number === "S-2026-0001");
  assert.equal(fromLines.net, 900, "net falls back to the invoice lines when the document has no totals");
  assert.equal(fromLines.vat, 126);
  assert.equal(fromLines.otherTax, 0);
  assert.equal(fromLines.remaining, 0, "a fully paid invoice has nothing remaining");

  assert.equal(result.totals.net, 1900);
  assert.equal(result.totals.vat, 266);
  assert.equal(result.totals.total, 2166);
  assert.equal(result.totals.paid, 1426);
  assert.equal(result.totals.remaining, 740);
});

test("other taxes appear separately from VAT", () => {
  const { buildSalesRegister } = loadHelpers();
  const result = buildSalesRegister([
    { id: "x", type: "invoice", invoiceType: "sales", status: "posted", date: "2026-10-05", number: "S-X", totals: { net: 1000, vat: 140, total: 1165 } },
  ], "2026-10", "2026-10");
  assert.equal(result.rows[0].otherTax, 25);
});

test("the register is reachable from the reports tab and is read-only", () => {
  assert.match(source, /report==='salesRegister'\?salesRegisterContent\(\):null/);
  assert.match(source, /buildSalesRegister\(documents,period\.from,period\.to\)/);
});

test("credit notes on sales invoices appear in their own section with totals", () => {
  const { buildSalesRegister } = loadHelpers();
  const result = buildSalesRegister(docs.concat([
    { id: "cn1", type: "creditNote", invoiceType: "sales", status: "posted", date: "2026-11-05", number: "CN-2026-0001", partyName: "Alpha", sourceInvoiceNumber: "S-2026-0002", reason: "مرتجع", goodsReturned: true, totals: { net: 300, vat: 42, total: 342 }, journalId: "j9", journalNumber: "JV-9" },
    { id: "cn2", type: "creditNote", invoiceType: "sales", status: "pending_review", date: "2026-11-06", number: "CN-2026-0002", totals: { net: 100, vat: 14, total: 114 } },
  ]), "2026-10", "2026-11");
  assert.equal(result.creditNotes.length, 1, "only posted notes are counted");
  assert.equal(result.creditNotes[0].number, "CN-2026-0001");
  assert.equal(result.creditNotes[0].goodsReturned, true);
  assert.equal(result.creditTotals.total, 342);
  assert.equal(result.creditTotals.vat, 42);
  assert.equal(result.rows.length, 2, "credit notes do not enter the invoice rows");
});

test("a credited invoice shows the reduced open amount in the register", () => {
  const { buildSalesRegister } = loadHelpers();
  const result = buildSalesRegister([
    { id: "i1", type: "invoice", invoiceType: "sales", status: "posted", date: "2026-11-10", number: "S-1", partyName: "Alpha", totals: { net: 1200, vat: 168, total: 1368 }, creditedTotal: 342 },
  ], "2026-11", "2026-11");
  assert.equal(result.rows[0].total, 1368);
  assert.equal(result.rows[0].remaining, 1026, "remaining subtracts credited amounts");
  assert.equal(result.totals.remaining, 1026);
});
