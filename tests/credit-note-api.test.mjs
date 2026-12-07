import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest, DEFAULT_FINANCE_ACCOUNTS } from "../financial-api.js";

function harness(seed = {}) {
  const database = Object.assign({
    chartOfAccounts: Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map((account) => [account.code, { ...account, active: true }])),
    costCenters: {}, items: {}, warehouses: {}, inventory: { balances: {}, movements: {} },
    documents: {}, reviewQueue: {}, journals: {}, periods: {}, ledger: {}, partyLedger: {}, costLedger: {}, sourceLocks: {}, settings: {}, counters: {},
  }, seed);
  const root = { projects: {} };
  const parts = (path) => String(path || "").split("/").filter(Boolean);
  const readFrom = (source, path) => parts(path).reduce((value, key) => (value && Object.prototype.hasOwnProperty.call(value, key) ? value[key] : null), source);
  const writeTo = (source, path, value) => {
    const keys = parts(path); if (!keys.length) return;
    const last = keys.pop(); let parent = source;
    for (const key of keys) { if (!parent[key] || typeof parent[key] !== "object") parent[key] = {}; parent = parent[key]; }
    if (value === null) delete parent[last]; else parent[last] = value;
  };
  const adminRead = async (path) => readFrom(database, path);
  const adminPatch = async (updates) => { for (const [path, value] of Object.entries(updates || {})) writeTo(database, path, value); return true; };
  const adminReadRoot = async (path) => readFrom(root, path);
  const adminPatchRoot = async (updates) => { for (const [path, value] of Object.entries(updates || {})) writeTo(root, path, value); return true; };
  const adminPatchRootAt = async (path, updates) => { for (const [key, value] of Object.entries(updates || {})) writeTo(root, String(path) + "/" + key, value); return true; };
  const adminPutRoot = async (path, value) => { writeTo(root, path, value); return true; };
  const profile = { uid: "credit-admin", role: "admin", status: "active", fullName: "Credit Test" };
  const claims = { sub: profile.uid };
  const invoke = (body) => handleFinancialRequest({
    request: { method: "POST" }, url: new URL("https://example.test/finance"), body, claims, profile, env: {},
    hasPermission: () => true, requirePermission: () => true, adminRead, adminPatch, adminReadRoot, adminPatchRoot, adminPatchRootAt, adminPutRoot,
  });
  return { database, read: (path) => readFrom(database, path), invoke };
}

const salesInvoice = (overrides = {}) => Object.assign({
  id: "INV-1", type: "invoice", invoiceType: "sales", status: "posted", date: "2026-11-10", number: "S-2026-0001",
  partyId: "CUST-1", partyName: "Alpha", currency: "EGP", cogsJournalId: "COGS-1", cogsJournalNumber: "JE-C-1",
  lines: [
    { kind: "stock", itemCode: "ITEM-01", warehouseCode: "MAIN", quantity: 10, unitPrice: 100, discount: 0, description: "Widget" },
    { kind: "service", itemCode: "", warehouseCode: "", quantity: 1, unitPrice: 200, discount: 0, description: "Install" },
  ],
  cogsLines: [{ invoiceLineIndex: 0, itemCode: "ITEM-01", warehouseCode: "MAIN", quantity: 10, unitCost: 60 }],
  totals: { net: 1200, vat: 168, total: 1368 },
}, overrides);

function salesSeed(overrides = {}) {
  return Object.assign({
    documents: { "INV-1": salesInvoice() },
    inventory: { balances: { MAIN: { "ITEM-01": { quantity: 4, value: 240, averageCost: 60 } } }, movements: {} },
  }, overrides);
}

test("a goods return is queued for review, then posts revenue, VAT, customer, stock and cost of sales", async () => {
  const h = harness(salesSeed());
  const submitted = await h.invoke({ action: "submitCreditNote", sourceInvoiceId: "INV-1", date: "2026-11-20", reason: "مرتجع تالف", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 3, amount: 300 }] });
  assert.equal(submitted.status, "pending_review");
  assert.equal(submitted.number, "CN-2026-0001");
  assert.deepEqual(submitted.totals, { net: 300, vat: 42, total: 342 });
  assert.ok(h.read("reviewQueue/" + submitted.id), "the note waits in the review queue");

  const approved = await h.invoke({ action: "review", id: submitted.id, decision: "approve" });
  assert.equal(approved.status, "posted");
  const journal = h.read("journals/" + approved.journalId);
  const byCode = Object.fromEntries(journal.lines.map((line) => [line.accountCode, line]));
  assert.equal(byCode["4100"].debit, 300, "revenue is reduced");
  assert.equal(byCode["2110"].debit, 42, "output VAT is reduced");
  assert.equal(byCode["1210"].credit, 342);
  assert.equal(byCode["1210"].partyId, "CUST-1");
  assert.equal(byCode["1210"].partyType, "customer");
  assert.equal(byCode["1300"].debit, 180, "returned stock comes back at the original cost");
  assert.equal(byCode["5100"].credit, 180, "cost of sales reverses");

  const balance = h.read("inventory/balances/MAIN/ITEM-01");
  assert.equal(balance.quantity, 7);
  assert.equal(balance.value, 420);
  const movements = Object.values(h.database.inventory.movements);
  assert.equal(movements.length, 1);
  assert.equal(movements[0].kind, "saleReturn");
  assert.equal(movements[0].quantity, 3);

  assert.deepEqual(h.read("documents/INV-1/creditedLines"), { "0": { quantity: 3, amount: 300 } });
  assert.deepEqual(h.read("documents/INV-1/creditNoteIds"), [submitted.id]);
});

test("a price correction with no goods coming back posts only revenue, VAT and the customer", async () => {
  const h = harness(salesSeed());
  const submitted = await h.invoke({ action: "submitCreditNote", sourceInvoiceId: "INV-1", date: "2026-11-20", reason: "خصم سعر", goodsReturned: false, lines: [{ lineIndex: 1, amount: 50 }] });
  assert.equal(submitted.totals.total, 57);
  const approved = await h.invoke({ action: "review", id: submitted.id, decision: "approve" });
  const journal = h.read("journals/" + approved.journalId);
  assert.deepEqual(journal.lines.map((line) => line.accountCode).sort(), ["1210", "2110", "4100"]);
  assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity, 4, "stock is untouched");
  assert.equal(Object.values(h.database.inventory.movements).length, 0);
});

test("the note refuses to credit more than was invoiced, or more than remains", async () => {
  const h = harness(salesSeed());
  await assert.rejects(() => h.invoke({ action: "submitCreditNote", sourceInvoiceId: "INV-1", date: "2026-11-20", reason: "x", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 11, amount: 1100 }] }), /أكبر من الكمية المتبقية/);
  const first = await h.invoke({ action: "submitCreditNote", sourceInvoiceId: "INV-1", date: "2026-11-20", reason: "x", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 3, amount: 300 }] });
  await h.invoke({ action: "review", id: first.id, decision: "approve" });
  await assert.rejects(() => h.invoke({ action: "submitCreditNote", sourceInvoiceId: "INV-1", date: "2026-11-21", reason: "x", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 8, amount: 800 }] }), /أكبر من الكمية المتبقية/);
});

test("a goods return is refused when the source invoice has no cost of sales journal", async () => {
  const h = harness(salesSeed({ documents: { "INV-1": salesInvoice({ cogsJournalId: "", cogsLines: [] }) } }));
  await assert.rejects(() => h.invoke({ action: "submitCreditNote", sourceInvoiceId: "INV-1", date: "2026-11-20", reason: "x", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 2, amount: 200 }] }), /قيد تكلفة مبيعات/);
});

test("a purchase return splits the value between stock still on hand and cost already consumed", async () => {
  const purchase = {
    id: "PINV-1", type: "invoice", invoiceType: "purchase", status: "posted", date: "2026-10-01", number: "P-2026-0001",
    partyId: "VEND-1", partyName: "Supplier", currency: "EGP",
    lines: [{ kind: "stock", itemCode: "ITEM-02", warehouseCode: "MAIN", quantity: 10, unitPrice: 50, discount: 0, description: "Bolt" }],
    totals: { net: 500, vat: 70, total: 570 },
  };
  const h = harness({
    documents: { "PINV-1": purchase },
    inventory: {
      balances: { MAIN: { "ITEM-02": { quantity: 4, value: 200, averageCost: 50 } } },
      movements: { M1: { id: "M1", itemCode: "ITEM-02", warehouseCode: "MAIN", quantity: -6, value: -300, supplierAllocations: [{ sourcePurchaseInvoiceId: "PINV-1" }] } },
    },
  });
  const submitted = await h.invoke({ action: "submitCreditNote", sourceInvoiceId: "PINV-1", date: "2026-11-05", reason: "مرتجع مورد", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 6, amount: 300 }] });
  assert.equal(submitted.number, "CN-2026-0001");
  assert.equal(submitted.totals.total, 342);
  const approved = await h.invoke({ action: "review", id: submitted.id, decision: "approve" });
  const journal = h.read("journals/" + approved.journalId);
  const byCode = Object.fromEntries(journal.lines.map((line) => [line.accountCode, line]));
  assert.equal(byCode["281"].debit, 342);
  assert.equal(byCode["281"].partyType, "vendor");
  assert.equal(byCode["1410"].credit, 42, "input VAT reverses");
  assert.equal(byCode["1300"].credit, 200, "the four units still on hand leave stock");
  assert.equal(byCode["5100"].credit, 100, "the two units already consumed reverse cost of sales");
  const balance = h.read("inventory/balances/MAIN/ITEM-02");
  assert.equal(balance.quantity, 0);
  assert.equal(balance.value, 0);
});

test("a purchase return refuses when the consumed quantity cannot be attributed to the purchase invoice", async () => {
  const purchase = {
    id: "PINV-2", type: "invoice", invoiceType: "purchase", status: "posted", date: "2026-10-01", number: "P-2026-0002",
    partyId: "VEND-1", partyName: "Supplier", currency: "EGP",
    lines: [{ kind: "stock", itemCode: "ITEM-03", warehouseCode: "MAIN", quantity: 10, unitPrice: 50, discount: 0, description: "Nut" }],
    totals: { net: 500, vat: 70, total: 570 },
  };
  const h = harness({
    documents: { "PINV-2": purchase },
    inventory: {
      balances: { MAIN: { "ITEM-03": { quantity: 4, value: 200, averageCost: 50 } } },
      movements: { M2: { id: "M2", itemCode: "ITEM-03", warehouseCode: "MAIN", quantity: -6, value: -300, supplierAllocations: [] } },
    },
  });
  await assert.rejects(() => h.invoke({ action: "submitCreditNote", sourceInvoiceId: "PINV-2", date: "2026-11-05", reason: "x", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 6, amount: 300 }] }), /بدون ربط بمورد/);
});

test("a rejection leaves the source invoice untouched", async () => {
  const h = harness(salesSeed());
  const submitted = await h.invoke({ action: "submitCreditNote", sourceInvoiceId: "INV-1", date: "2026-11-20", reason: "x", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 1, amount: 100 }] });
  const rejected = await h.invoke({ action: "review", id: submitted.id, decision: "reject" });
  assert.equal(rejected.status, "rejected");
  assert.equal(h.read("documents/INV-1/creditedLines"), null);
  assert.equal(h.read("documents/" + submitted.id + "/journalId"), null);
  assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity, 4);
});
