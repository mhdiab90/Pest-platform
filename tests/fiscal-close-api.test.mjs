import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest, DEFAULT_FINANCE_ACCOUNTS } from "../financial-api.js";

function harness(seed = {}) {
  const database = Object.assign({
    chartOfAccounts: Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map((account) => [account.code, { ...account, active: true }])),
    costCenters: {}, items: {}, warehouses: {}, inventory: { balances: {}, movements: {} },
    documents: {}, reviewQueue: {}, journals: {}, periods: {}, ledger: {}, partyLedger: {}, costLedger: {}, sourceLocks: {}, settings: {},
  }, seed);
  database.chartOfAccounts["3300"] = { code:"3300", name:"أرباح مرحلة", type:"equity", nature:"credit", parentCode:"3", active:true };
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
  const profile = { uid: "close-admin", role: "admin", status: "active", fullName: "Close Test" };
  const claims = { sub: profile.uid };
  const invoke = (body) => handleFinancialRequest({
    request: { method: "POST" }, url: new URL("https://example.test/finance"), body, claims, profile, env: {},
    hasPermission: () => true, requirePermission: () => true, adminRead, adminPatch, adminReadRoot, adminPatchRoot, adminPatchRootAt, adminPutRoot,
  });
  return { database, root, read: (path) => readFrom(database, path), invoke };
}

const postedJournal = (id, date, lines) => ({ id, number: "JE-" + id, type: "journal", date, status: "posted", currency: "EGP", lines, postedAt: 1 });

const manualCloseChecks=["bankReconciliation","taxReview","fixedAssetReview","custodyReview","inventoryReview"];
async function closeYear(h, year, retainedEarningsCode="3300") {
  const submission=await h.invoke({action:"submitFiscalYearClose",year,retainedEarningsCode,confirmedChecks:manualCloseChecks});
  assert.equal(submission.status,"pending_review");
  assert.equal(h.read("closedYears/"+year),null,"submitting a close draft must not lock the year");
  assert.equal(h.read("journals/"+submission.id),null,"submitting a close draft must not post a journal");
  const result=await h.invoke({action:"review",id:submission.id,decision:"approve"});
  return {...result,journalId:result.journalId||submission.id,journalNumber:result.journalNumber||submission.number,documentId:submission.id};
}

function seededYear(year = "2025") {
  const revenue = postedJournal("J1", year + "-01-15", [
    { accountCode: "1210", debit: 10000, credit: 0, partyType:"customer", partyId:"CLOSE-CUSTOMER-1" },
    { accountCode: "4100", debit: 0, credit: 10000 },
  ]);
  const expense = postedJournal("J2", year + "-01-20", [
    { accountCode: "6100", debit: 4000, credit: 0 },
    { accountCode: "1110", debit: 0, credit: 4000 },
  ]);
  const periods = {
    [year + "-01"]: { entries: { J1: revenue, J2: expense } },
    [year + "-12"]: { entries: {} },
  };
  return { journals: { J1: revenue, J2: expense }, periods, documents: { J1: revenue, J2: expense } };
}

test("closing a year posts one closing journal that zeroes revenue and expense into retained earnings", async () => {
  const h = harness(seededYear());
  const result = await closeYear(h,"2025","3300");
  assert.equal(result.success, true);
  assert.equal(result.netIncome, 6000);
  assert.equal(result.revenueTotal, 10000);
  assert.equal(result.expenseTotal, 4000);

  const closing = h.read("journals/" + result.journalId);
  assert.ok(closing, "the closing journal is stored as a posted journal");
  assert.equal(closing.status, "posted");
  assert.equal(closing.sourceType, "yearEndClose");
  assert.equal(closing.date, "2025-12-31");

  const byCode = Object.fromEntries(closing.lines.map((line) => [line.accountCode, line]));
  assert.equal(byCode["4100"].debit, 10000, "revenue is debited away");
  assert.equal(byCode["6100"].credit, 4000, "expense is credited away");
  assert.equal(byCode["3300"].credit, 6000, "net profit goes to retained earnings");
  const debit = closing.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const credit = closing.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  assert.equal(debit, credit, "the closing journal balances");

  assert.ok(h.read("ledger/4100/2025-12/" + result.journalId + "_1"), "the closing lines reach the ledger");
  const lock = h.read("closedYears/2025");
  assert.equal(lock.journalId, result.journalId);
  assert.equal(lock.netIncome, 6000);
  assert.equal(lock.retainedEarningsCode, "3300");
});

test("a loss is debited to retained earnings", async () => {
  const loss=postedJournal("L1","2025-03-05",[
    {accountCode:"6100",debit:9000,credit:0},
    {accountCode:"4100",debit:0,credit:3000},
    {accountCode:"1110",debit:0,credit:6000}
  ]);
  const h = harness({journals:{L1:loss},documents:{L1:loss},periods:{"2025-03":{entries:{L1:loss}}}});
  const result = await closeYear(h,"2025","3300");
  assert.equal(result.netIncome, -6000);
  const closing = h.read("journals/" + result.journalId);
  const retained = closing.lines.find((line) => line.accountCode === "3300");
  assert.equal(retained.debit, 6000);
  assert.equal(retained.credit, 0);
});

test("a year with an unposted document refuses to close and writes nothing", async () => {
  const seed = seededYear();
  seed.documents = Object.assign({}, seed.documents, { "INV-9": { id: "INV-9", type: "invoice", number: "S-2025-0099", date: "2025-05-02", status: "pending_review" } });
  const h = harness(seed);
  await assert.rejects(() => closeYear(h,"2025","3300"), /غير مرحّل/);
  assert.equal(h.read("closedYears/2025"), null);
});

test("the same year cannot be closed twice", async () => {
  const h = harness(seededYear());
  await closeYear(h,"2025","3300");
  await assert.rejects(() => closeYear(h,"2025","3300"), /مقفلة بالفعل/);
});

test("after the close, new entries dated in that year are refused", async () => {
  const h = harness(seededYear());
  await closeYear(h,"2025","3300");
  await assert.rejects(() => h.invoke({
    action: "submitJournal", date: "2025-06-01", description: "Late entry",
    lines: [{ accountCode: "1110", debit: 100, credit: 0 }, { accountCode: "4100", debit: 0, credit: 100 }],
  }), /مقفلة/);
  const nextYear = await h.invoke({
    action: "submitJournal", date: "2027-01-05", description: "Next year entry",
    lines: [{ accountCode: "1110", debit: 100, credit: 0 }, { accountCode: "4100", debit: 0, credit: 100 }],
  });
  assert.equal(nextYear.success, true, "the following year stays open");
});

test("the retained earnings account must be a postable equity account", async () => {
  const h = harness(seededYear());
  await assert.rejects(() => closeYear(h,"2025","1110"), /حقوق الملكية/);
  await assert.rejects(() => closeYear(h,"2025","3"), /حقوق الملكية/);
  await assert.rejects(() => closeYear(h,"2025","3201"), /حساب الأرباح المحتجزة/);
  await assert.rejects(() => closeYear(h,"2025","1210"), /حقوق الملكية/);
  assert.equal(h.read("closedYears/2025"), null);
});


test("the current financial year cannot be closed before its final day", async () => {
  const year=String(new Date().getFullYear());
  const h=harness(seededYear("2025"));
  await assert.rejects(() => closeYear(h,year,"3300"), /قبل انتهاء يوم 31 ديسمبر/);
  assert.equal(h.read("closedYears/"+year), null);
});

test("capital and opening balances account 3100 cannot be used as retained earnings", async () => {
  const h=harness(seededYear("2025"));
  await assert.rejects(() => closeYear(h,"2025","3100"), /رأس المال 3100/);
  assert.equal(h.read("closedYears/2025"), null);
});


test("a pending inventory adjustment with an older effective movement date blocks closing that year", async () => {
  const seed=seededYear("2025");
  seed.documents["MOV-OLD-DATE"]={id:"MOV-OLD-DATE",type:"journal",number:"JE-MOV-OLD",status:"pending_review",date:"2026-12-07",inventoryMovementChange:{afterMovement:{date:"2025-12-31"}}};
  const h=harness(seed);
  await assert.rejects(()=>closeYear(h,"2025","3300"),/غير مرحّل/);
  assert.equal(h.read("closedYears/2025"),null);
});

test("review approval refuses an inventory adjustment that changes a closed fiscal year", async () => {
  const h=harness({
    documents:{"MOV-CLOSED":{id:"MOV-CLOSED",type:"journal",number:"JE-MOV-CLOSED",status:"pending_review",date:"2026-12-07",inventoryMovementChange:{afterMovement:{date:"2025-12-31"}}}},
    reviewQueue:{"MOV-CLOSED":{id:"MOV-CLOSED"}},
    closedYears:{"2025":{year:"2025",journalId:"CLOSE-2025",journalNumber:"JE-CLOSE-2025"}}
  });
  await assert.rejects(()=>h.invoke({action:"review",id:"MOV-CLOSED",decision:"approve"}),/السنة المالية 2025 مقفلة/);
  assert.equal(h.read("documents/MOV-CLOSED/status"),"pending_review");
});


test("previewing a fiscal year is read-only and reports blockers", async () => {
  const seed=seededYear();
  seed.documents["INV-PENDING"]={id:"INV-PENDING",type:"invoice",date:"2025-06-15",status:"pending_review"};
  const h=harness(seed);
  const before=JSON.stringify(h.database);
  const preview=await h.invoke({action:"previewFiscalYearClose",year:"2025",retainedEarningsCode:"3300"});
  assert.equal(preview.ready,false);
  assert.ok(preview.blockers.some(item=>item.key==="unpostedDocuments"));
  assert.equal(JSON.stringify(h.database),before,"preview must not mutate financial data");
});

test("submitting a fiscal close creates a review draft without ledger, posted journal, or year lock", async () => {
  const h=harness(seededYear());
  const submission=await h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:manualCloseChecks});
  assert.equal(submission.status,"pending_review");
  assert.equal(h.read("documents/"+submission.id+"/status"),"pending_review");
  assert.ok(h.read("reviewQueue/"+submission.id));
  assert.equal(h.read("journals/"+submission.id),null);
  assert.equal(h.read("closedYears/2025"),null);
  assert.equal(h.read("ledger/4100/2025-12/"+submission.id+"_1"),null);
});

test("fiscal close submission requires all manual review confirmations", async () => {
  const h=harness(seededYear());
  await assert.rejects(()=>h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:["bankReconciliation"]}),/تأكيد فحوص المراجعة/);
  assert.equal(h.read("closedYears/2025"),null);
});

test("fiscal close approval refuses changed annual postings after the draft was submitted", async () => {
  const h=harness(seededYear());
  const submission=await h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:manualCloseChecks});
  const extra=postedJournal("J3","2025-12-20",[
    {accountCode:"6100",debit:100,credit:0},
    {accountCode:"1110",debit:0,credit:100}
  ]);
  h.database.journals.J3=extra;
  h.database.periods["2025-12"].entries.J3=extra;
  await assert.rejects(()=>h.invoke({action:"review",id:submission.id,decision:"approve"}),/تغيرت أرصدة الإيرادات أو المصروفات|تغيرت القيود المرحلة خلال السنة/);
  assert.equal(h.read("closedYears/2025"),null);
  assert.equal(h.read("journals/"+submission.id),null);
});

test("returning a fiscal close draft clears the pending request without locking the year", async () => {
  const h=harness(seededYear());
  const first=await h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:manualCloseChecks});
  await h.invoke({action:"review",id:first.id,decision:"return",reason:"استكمال مراجعة التسويات."});
  assert.equal(h.read("fiscalCloseRequests/2025"),null);
  assert.equal(h.read("closedYears/2025"),null);
  assert.equal(h.read("journals/"+first.id),null);
  const second=await h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:manualCloseChecks});
  assert.equal(second.status,"pending_review");
});

test("a fiscal close draft cannot be edited, cancelled, deleted, unposted, or reversed through ordinary journal actions", async () => {
  const h=harness(seededYear());
  const draft=await h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:manualCloseChecks});
  await assert.rejects(()=>h.invoke({action:"updateReviewJournal",id:draft.id,lines:[]}),/لا تُعدّل يدويًا/);
  await assert.rejects(()=>h.invoke({action:"cancelJournal",id:draft.id}),/إجراء الإرجاع أو الرفض/);
  await assert.rejects(()=>h.invoke({action:"deleteJournal",id:draft.id}),/إجراء الإرجاع أو الرفض/);
  assert.equal(h.read("closedYears/2025"),null);
});

test("fiscal close drafts cannot be approved as duplicates", async () => {
  const h=harness(seededYear());
  const submission=await h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:manualCloseChecks});
  await assert.rejects(()=>h.invoke({action:"review",id:submission.id,decision:"approveDuplicate"}),/لا يقبل اعتماد التكرار|ليس تكرارًا محتملاً/);
  assert.equal(h.read("closedYears/2025"),null);
  assert.equal(h.read("journals/"+submission.id),null);
  assert.equal(h.read("documents/"+submission.id+"/status"),"pending_review");
});

test("fiscal close approval rejects a draft with a changed year-end date", async () => {
  const h=harness(seededYear());
  const submission=await h.invoke({action:"submitFiscalYearClose",year:"2025",retainedEarningsCode:"3300",confirmedChecks:manualCloseChecks});
  h.database.documents[submission.id].date="2025-12-30";
  await assert.rejects(()=>h.invoke({action:"review",id:submission.id,decision:"approve"}),/مرجع أو تاريخ مسودة إقفال السنة غير مطابق/);
  assert.equal(h.read("closedYears/2025"),null);
  assert.equal(h.read("journals/"+submission.id),null);
});
