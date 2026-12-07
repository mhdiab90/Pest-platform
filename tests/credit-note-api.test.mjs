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
      movements: { M1: { id: "M1", itemCode: "ITEM-02", warehouseCode: "MAIN", quantity: -6, value: -300, stockIssueLines: [{ itemCode:"ITEM-02", warehouseCode:"MAIN", supplierAllocations: [{ sourcePurchaseInvoiceId: "PINV-1", quantity: 6, itemCode: "ITEM-02" }] }] } },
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
  await assert.rejects(() => h.invoke({ action: "submitCreditNote", sourceInvoiceId: "PINV-2", date: "2026-11-05", reason: "x", goodsReturned: true, lines: [{ lineIndex: 0, quantity: 6, amount: 300 }] }), /دون توزيع كامل/);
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


test("purchase credit without a physical return allocates the price reduction between stock and consumed cost", async () => {
  const purchase={id:"PINV-PRICE-1",type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-10-01",number:"P-PRICE-1",partyId:"VEND-1",partyName:"Supplier",taxCode:"VAT-IN-14",lines:[{kind:"stock",itemCode:"ITEM-PRICE",warehouseCode:"MAIN",quantity:10,unitPrice:50,discount:0,description:"Stock item"}],totals:{net:500,vat:70,total:570}};
  const h=harness({documents:{"PINV-PRICE-1":purchase},inventory:{balances:{MAIN:{"ITEM-PRICE":{quantity:4,value:200,averageCost:50}}},movements:{M1:{id:"M1",itemCode:"ITEM-PRICE",warehouseCode:"MAIN",quantity:-6,value:-300,supplierAllocations:[{sourcePurchaseInvoiceId:"PINV-PRICE-1",quantity:6,itemCode:"ITEM-PRICE"}]}}}});
  const submitted=await h.invoke({action:"submitCreditNote",sourceInvoiceId:"PINV-PRICE-1",date:"2026-10-05",reason:"تخفيض سعر",goodsReturned:false,lines:[{lineIndex:0,amount:100}]});
  const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"}),journal=h.read("journals/"+approved.journalId);
  const debit=code=>journal.lines.filter(line=>line.accountCode===code).reduce((sum,line)=>sum+Number(line.debit||0),0),credit=code=>journal.lines.filter(line=>line.accountCode===code).reduce((sum,line)=>sum+Number(line.credit||0),0);
  assert.equal(debit("281"),114);assert.equal(credit("1410"),14);assert.equal(credit("1300"),40);assert.equal(credit("5100"),60);
  const stock=h.read("inventory/balances/MAIN/ITEM-PRICE");assert.equal(stock.quantity,4);assert.equal(stock.value,160);
  const movement=Object.values(h.database.inventory.movements).find(row=>row.creditNoteId===submitted.id);assert.equal(movement.kind,"supplierPriceAdjustment");assert.equal(movement.quantity,0);assert.equal(movement.value,-40);
});

test("purchase credit without a physical return reverses the original expense account for service lines", async () => {
  const purchase={id:"PINV-SERVICE-1",type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-10-01",number:"P-SERVICE-1",partyId:"VEND-1",partyName:"Supplier",taxCode:"VAT-IN-14",lines:[{kind:"service",accountCode:"6200",quantity:1,unitPrice:200,discount:0,description:"Consulting"}],totals:{net:200,vat:28,total:228}};
  const h=harness({documents:{"PINV-SERVICE-1":purchase}});
  const submitted=await h.invoke({action:"submitCreditNote",sourceInvoiceId:"PINV-SERVICE-1",date:"2026-10-05",reason:"خصم خدمة",goodsReturned:false,lines:[{lineIndex:0,amount:50}]});
  const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"}),journal=h.read("journals/"+approved.journalId);
  const debit=code=>journal.lines.filter(line=>line.accountCode===code).reduce((sum,line)=>sum+Number(line.debit||0),0),credit=code=>journal.lines.filter(line=>line.accountCode===code).reduce((sum,line)=>sum+Number(line.credit||0),0);
  assert.equal(debit("281"),57);assert.equal(credit("1410"),7);assert.equal(credit("6200"),50);assert.equal(Object.values(h.database.inventory.movements).length,0);
});

test("purchase returns use weighted-average on-hand cost and actual attributed consumed cost", async () => {
  const purchase={id:"PINV-AVG-1",type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-10-01",number:"P-AVG-1",partyId:"VEND-1",partyName:"Supplier",taxCode:"VAT-IN-14",lines:[{kind:"stock",itemCode:"ITEM-AVG",warehouseCode:"MAIN",quantity:10,unitPrice:50,discount:0,description:"Weighted stock"}],totals:{net:500,vat:70,total:570}};
  const h=harness({documents:{"PINV-AVG-1":purchase},inventory:{balances:{MAIN:{"ITEM-AVG":{quantity:4,value:240,averageCost:60}}},movements:{M1:{id:"M1",itemCode:"ITEM-AVG",warehouseCode:"MAIN",quantity:-6,value:-360,supplierAllocations:[{sourcePurchaseInvoiceId:"PINV-AVG-1",quantity:6,itemCode:"ITEM-AVG"}]}}}});
  const submitted=await h.invoke({action:"submitCreditNote",sourceInvoiceId:"PINV-AVG-1",date:"2026-10-05",reason:"مرتجع مورد",goodsReturned:true,lines:[{lineIndex:0,quantity:6,amount:300}]});
  const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"}),journal=h.read("journals/"+approved.journalId);
  const credit5100=journal.lines.filter(line=>line.accountCode==="5100").reduce((sum,line)=>sum+Number(line.credit||0),0),debit5100=journal.lines.filter(line=>line.accountCode==="5100").reduce((sum,line)=>sum+Number(line.debit||0),0);
  assert.equal(journal.lines.find(line=>line.accountCode==="1300").credit,240);assert.equal(credit5100-debit5100,60);
  const stock=h.read("inventory/balances/MAIN/ITEM-AVG");assert.equal(stock.quantity,0);assert.equal(stock.value,0);
  const movement=Object.values(h.database.inventory.movements).find(row=>row.creditNoteId===submitted.id);assert.equal(movement.quantity,-4);assert.equal(movement.value,-240);
});

test("credit notes retain the source invoice VAT code and account when the source uses five percent", async () => {
  const source=salesInvoice({taxCode:"VAT-OUT-05",taxRate:5,totals:{net:100,vat:5,total:105},journalId:"SALE-JRN-5",lines:[{kind:"service",quantity:1,unitPrice:100,discount:0,description:"Service"}]});
  const h=harness({documents:{"INV-1":source},journals:{"SALE-JRN-5":{id:"SALE-JRN-5",type:"journal",status:"posted",lines:[{accountCode:"2110",taxCode:"VAT-OUT-05",taxType:"vat_output",credit:5,debit:0}]}}});
  const submitted=await h.invoke({action:"submitCreditNote",sourceInvoiceId:"INV-1",date:"2026-11-20",reason:"خصم",goodsReturned:false,lines:[{lineIndex:0,amount:50}]});
  const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"}),journal=h.read("journals/"+approved.journalId),vatLine=journal.lines.find(line=>line.taxType==="vat_output");
  assert.equal(vatLine.taxCode,"VAT-OUT-05");assert.equal(vatLine.debit,2.5);
});

test("credit note amounts cannot exceed each original invoice line net after discounts", async () => {
  const source=salesInvoice({lines:[{kind:"service",quantity:2,unitPrice:500,discount:100,description:"Discounted service"}],totals:{net:900,vat:126,total:1026},taxCode:"VAT-OUT-14"});
  const h=harness({documents:{"INV-1":source}});
  await assert.rejects(()=>h.invoke({action:"submitCreditNote",sourceInvoiceId:"INV-1",date:"2026-11-20",reason:"تخفيض",goodsReturned:false,lines:[{lineIndex:0,amount:950}]}),/بعد الخصومات/);
});


test("subsequent partial supplier returns exclude quantities already returned from the source lot", async () => {
  const purchase={id:"PINV-REPEAT-1",type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-10-01",number:"P-REPEAT-1",partyId:"VEND-1",partyName:"Supplier",taxCode:"VAT-IN-14",lines:[{kind:"stock",itemCode:"ITEM-REPEAT",warehouseCode:"MAIN",quantity:10,unitPrice:50,discount:0,description:"Repeat return item"}],totals:{net:500,vat:70,total:570}};
  const h=harness({documents:{"PINV-REPEAT-1":purchase},inventory:{balances:{MAIN:{"ITEM-REPEAT":{quantity:4,value:240,averageCost:60}}},movements:{M1:{id:"M1",itemCode:"ITEM-REPEAT",warehouseCode:"MAIN",quantity:-6,value:-360,stockIssueLines:[{itemCode:"ITEM-REPEAT",warehouseCode:"MAIN",supplierAllocations:[{sourcePurchaseInvoiceId:"PINV-REPEAT-1",quantity:6,itemCode:"ITEM-REPEAT"}]}]}}}});
  const first=await h.invoke({action:"submitCreditNote",sourceInvoiceId:"PINV-REPEAT-1",date:"2026-10-05",reason:"مرتجع أول",goodsReturned:true,lines:[{lineIndex:0,quantity:2,amount:100}]});
  await h.invoke({action:"review",id:first.id,decision:"approve"});
  const second=await h.invoke({action:"submitCreditNote",sourceInvoiceId:"PINV-REPEAT-1",date:"2026-10-06",reason:"مرتجع ثان",goodsReturned:true,lines:[{lineIndex:0,quantity:3,amount:150}]});
  const approved=await h.invoke({action:"review",id:second.id,decision:"approve"});
  assert.equal(approved.status,"posted");
  const stock=h.read("inventory/balances/MAIN/ITEM-REPEAT");assert.equal(stock.quantity,0);assert.equal(stock.value,0);
  const returns=Object.values(h.database.inventory.movements).filter(row=>row.kind==="purchaseReturn");
  assert.equal(returns.length,2);
  assert.equal(returns.reduce((sum,row)=>sum+Math.abs(Number(row.quantity||0)),0),4);
  assert.equal(returns.reduce((sum,row)=>sum+Math.abs(Number(row.value||0)),0),240);
});
