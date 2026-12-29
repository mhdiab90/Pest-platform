import test from "node:test";
import assert from "node:assert/strict";
import { calculateEmployeePayroll, calculateLeaveBalance, resolveMonthlySalary, handleHrSalariesRequest } from "../hr-salaries-api.js";
import { handleFinancialRequest } from "../financial-api.js";
import { readFile } from "node:fs/promises";

const [ui, mainUi, worker, hrApi] = await Promise.all([
  readFile(new URL("../hr-salaries-module.js", import.meta.url), "utf8"),
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8"),
  readFile(new URL("../hr-salaries-api.js", import.meta.url), "utf8")
]);

function getPath(root, path) {
  return String(path || "").split("/").filter(Boolean).reduce((node, key) => node && node[key] !== undefined ? node[key] : null, root);
}
function setPath(root, path, value) {
  const parts = String(path || "").split("/").filter(Boolean);
  const key = parts.pop();
  let parent = root;
  for (const part of parts) {
    if (!parent[part] || typeof parent[part] !== "object") parent[part] = {};
    parent = parent[part];
  }
  if (value === null) delete parent[key];
  else parent[key] = structuredClone(value);
}
function hrMock(body, resources = {}, permissions = {}, rootData = {}) {
  const store = structuredClone(resources);
  const root = structuredClone(rootData);
  const writes = [];
  const hasPermission = (_profile, area, action) => Boolean(permissions[area] && permissions[area][action]);
  const requirePermission = (_profile, area, action) => {
    if (!hasPermission(null, area, action)) throw new Error("Permission denied: " + area + "." + action + ".");
  };
  return {
    store, root, writes,
    context: {
      body, profile: { uid: "hr-user", role: "user", status: "active" }, claims: { sub: "hr-user" },
      hasPermission, requirePermission,
      readResource: async name => store[name] || {},
      writeResource: async (name, id, value) => { store[name] ||= {}; store[name][id] = structuredClone(value); writes.push({ name, id, value }); return value; },
      deleteResource: async (name, id) => { if (store[name]) delete store[name][id]; },
      patchResource: async (name, updates) => { store[name] ||= {}; Object.assign(store[name], structuredClone(updates)); },
      readRoot: async path => getPath(root, path),
      writeRoot: async (path, value) => setPath(root, path, value),
      patchRoot: async updates => Object.entries(updates).forEach(([path, value]) => setPath(root, path, value))
    }
  };
}

function financialMock(database, body, permissions = () => true) {
  const adminRead = async path => getPath(database.financial || {}, path);
  const adminPatch = async updates => Object.entries(updates).forEach(([path, value]) => setPath(database.financial, path, value));
  const adminReadRoot = async path => getPath(database, path);
  const adminPutRoot = async (path, value) => setPath(database, path, value);
  const adminPatchRoot = async updates => Object.entries(updates).forEach(([path, value]) => setPath(database, path, value));
  const adminPatchRootAt = async (path, updates) => Object.entries(updates).forEach(([key, value]) => setPath(database, path + "/" + key, value));
  return handleFinancialRequest({
    request: { method: "POST" },
    url: new URL("https://example.test/finance"),
    body,
    claims: { sub: "finance-reviewer" },
    profile: { uid: "finance-reviewer", role: "admin", status: "active", fullName: "Finance Reviewer" },
    env: {},
    hasPermission: permissions,
    requirePermission: (_profile, area, action) => { if (!permissions(_profile, area, action)) throw new Error("Permission denied: " + area + "." + action + "."); },
    adminRead, adminReadQuery: async () => ({}), adminPatch, adminReadRoot, adminPutRoot, adminPatchRoot, adminPatchRootAt
  });
}

function payrollDatabase() {
  return {
    hr: {
      payrollRuns: {
        "pay_202612": {
          id: "pay_202612", period: "2026-12", periodStart: "2026-12-01", periodEnd: "2026-12-31",
          status: "hr_approved", employeeCount: 2, grossTotal: 13000, deductionsTotal: 1300, netTotal: 11700,
          rows: [
            { employeeId: "emp-1", employeeCode: "E-1", employeeName: "Employee One", grossSalary: 10000, totalDeductions: 1000, netSalary: 9000, lineItems: [{ id: "a1", type: "advance", description: "Monthly advance", quantity: 1, amount: 500 }] },
            { employeeId: "emp-2", employeeCode: "E-2", employeeName: "Employee Two", grossSalary: 3000, totalDeductions: 300, netSalary: 2700, lineItems: [{ id: "d1", type: "otherDeduction", description: "Other deduction", quantity: 1, amount: 300 }] }
          ],
          approvalHistory: [{ action: "hr_approved", at: 100, by: "hr-approver" }]
        }
      },
      employees: {
        "emp-1": { id: "emp-1", code: "E-1", name: "Employee One", linkedUserUid: "user-1" },
        "emp-2": { id: "emp-2", code: "E-2", name: "Employee Two", linkedUserUid: "user-2" }
      },
      payrollAccountingRules: {
        current: {
          salaryExpenseAccountCode: "6100",
          salaryPayableAccountCode: "2191",
          employeeAdvanceAccountCode: "1230",
          deductionsOffsetAccountCode: "2192"
        }
      },
      leaves: {},
      salaryHistory: {}
    },
    financial: {
      chartOfAccounts: {
        "6100": { code: "6100", name: "Salary expense", type: "expense", nature: "debit", active: true },
        "2191": { code: "2191", name: "Salaries payable", type: "liability", nature: "credit", active: true },
        "1230": { code: "1230", name: "Employee advances", type: "asset", nature: "debit", subledgerType: "employeeAdvance", active: true },
        "2192": { code: "2192", name: "Other payroll deductions", type: "liability", nature: "credit", active: true }
      },
      employeeAdvances: { "ADV-E1": { code: "ADV-E1", name: "Employee One advance", employeeUid: "user-1", active: true } },
      documents: {}, reviewQueue: {}, journals: {}, ledger: {}, periods: {}
    },
    users: {}
  };
}

test("effective salary profiles determine the full calendar-month payroll; first salary is informational only", () => {
  const employee = { id: "emp-1", code: "E-1", name: "Employee One", firstSalary: 9000, hireDate: "2020-01-01" };
  const profiles = [
    { id: "sal-1", employeeId: "emp-1", effectiveFrom: "2026-12-01", effectiveTo: "2026-12-15", basicSalary: 30000, kpiAmount: 3000 },
    { id: "sal-2", employeeId: "emp-1", effectiveFrom: "2026-12-16", effectiveTo: "", basicSalary: 31000, kpiAmount: 3100 }
  ];
  const salary = resolveMonthlySalary(employee, "2026-12", profiles);
  assert.equal(salary.basicSalary, 30516.13);
  assert.equal(salary.kpiAmount, 3051.61);
  assert.deepEqual(salary.profileIds, ["sal-1", "sal-2"]);
  assert.notEqual(salary.basicSalary, employee.firstSalary);
  assert.throws(() => resolveMonthlySalary({ id: "emp-2", code: "E-2", firstSalary: 40000 }, "2026-12", []), /No effective basic salary/);
});

test("saving a new salary profile closes the previous salary and KPI on the preceding day", async () => {
  const mock = hrMock({
    action: "saveSalaryProfile", employeeId: "emp-1", effectiveFrom: "2026-04-01", basicSalary: 42000, kpiAmount: 3500, reason: "Annual adjustment"
  }, {
    employees: { "emp-1": { id: "emp-1", code: "E-1", name: "Employee One", status: "active" } },
    salaryHistory: { "sal-old": { id: "sal-old", employeeId: "emp-1", effectiveFrom: "2026-01-01", effectiveTo: "", basicSalary: 40000, kpiAmount: 3000, status: "approved" } },
    payrollRuns: {}
  }, { hr_settings: { view: true, add: true, edit: true } });
  const result = await handleHrSalariesRequest(mock.context);
  assert.equal(result.record.effectiveFrom, "2026-04-01");
  assert.equal(result.record.effectiveTo, "");
  assert.equal(result.record.basicSalary, 42000);
  assert.equal(result.record.kpiAmount, 3500);
  assert.equal(mock.store.salaryHistory["sal-old"].effectiveTo, "2026-03-31");
  assert.equal(mock.store.salaryHistory[result.record.id].status, "approved");
});

test("first salary is excluded; detailed perks, bonuses, project bonus, overtime, deductions and advances roll into net salary", () => {
  const employee = {
    id: "emp-1", code: "E-1", name: "Employee One", firstSalary: 99999,
    monthlySalaries: { "2026-12": 3000 }, monthlyKpiScores: {}
  };
  const row = calculateEmployeePayroll({
    employee, period: "2026-12", salaryHistory: [],
    attendanceRules: { workingDaysPerMonth: 25, shiftStart: "08:00", shiftEnd: "16:00", graceMinutes: 10, earlyGraceMinutes: 0 },
    salaryRules: { perMinuteDeduction: 0.5, perDayDeduction: 0 },
    attendance: [
      { date: "2026-12-01", checkIn: "08:20", checkOut: "16:00" },
      { date: "2026-12-02", status: "absent" }
    ],
    leaves: [{ employeeId: "emp-1", status: "approved", type: "unpaid", paid: false, startDate: "2026-12-04", endDate: "2026-12-04", days: 1 }],
    lineItems: [
      { id: "1", type: "perk", description: "Perk", quantity: 1, amount: 100 },
      { id: "2", type: "bonusDays", description: "Bonus days", quantity: 2, amount: 100 },
      { id: "3", type: "bonusHours", description: "Bonus hours", quantity: 2, amount: 40 },
      { id: "4", type: "projectBonus", description: "Project bonus", quantity: 1, amount: 200 },
      { id: "5", type: "extraDays", description: "Overtime days", quantity: 1, amount: 60 },
      { id: "6", type: "extraHours", description: "Overtime hours", quantity: 2, amount: 40 },
      { id: "7", type: "adminDeductionDays", description: "Administrative days", quantity: 1, amount: 30 },
      { id: "8", type: "adminDeductionHours", description: "Administrative hours", quantity: 2, amount: 10 },
      { id: "9", type: "lateDeductionDays", description: "Late days", quantity: 1, amount: 20 },
      { id: "10", type: "lateDeductionHours", description: "Late hours", quantity: 1, amount: 5 },
      { id: "11", type: "advance", description: "Advance", quantity: 1, amount: 50 },
      { id: "12", type: "otherDeduction", description: "Other", quantity: 1, amount: 25 }
    ]
  });
  assert.equal(row.basicSalary, 3000);
  assert.equal(row.kpiAmount, 0);
  assert.equal(row.firstSalary, 99999);
  assert.equal(row.totalSalary, 3100);
  assert.equal(row.grossSalary, 3540);
  assert.equal(row.totalDeductions, 385);
  assert.equal(row.netSalary, 3155);
  assert.equal(row.bonusDays, 100);
  assert.equal(row.bonusHours, 40);
  assert.equal(row.projectBonus, 200);
  assert.equal(row.extraDays, 60);
  assert.equal(row.extraHours, 40);
  assert.equal(row.adminDeductionDays, 30);
  assert.equal(row.adminDeductionHours, 10);
  assert.equal(row.lateDeductionDays, 20);
  assert.equal(row.lateDeductionHours, 5);
  assert.equal(row.advances, 50);
  assert.equal(row.otherDeductions, 25);
});

test("leave balances grant 21 annual days each January and carry unused entitlement forward", () => {
  const employee = { id: "emp-1", hireDate: "2024-01-01" };
  const leaves = [
    { employeeId: "emp-1", status: "approved", type: "annual", startDate: "2024-02-01", endDate: "2024-02-07", days: 7 },
    { employeeId: "emp-1", status: "approved", type: "annual", startDate: "2025-03-01", endDate: "2025-03-05", days: 5 },
    { employeeId: "emp-1", status: "pending", type: "annual", startDate: "2026-04-01", endDate: "2026-04-10", days: 10 },
    { employeeId: "emp-1", status: "approved", type: "sick_paid", startDate: "2026-05-01", endDate: "2026-05-03", days: 3 }
  ];
  const result = calculateLeaveBalance(employee, leaves, 2026);
  assert.equal(result.openingBalance, 30);
  assert.equal(result.annualEntitlement, 21);
  assert.equal(result.usedDays, 0);
  assert.equal(result.closingBalance, 51);
});

test("employee creation opens a profile linked to one active application user and rejects duplicate links", async () => {
  const permissions = { hr_settings: { view: true, add: true, edit: true } };
  const mock = hrMock({
    action: "save", resource: "employees",
    record: { id: "emp-2", code: "E-2", name: "Employee Two", hireDate: "2026-01-01", jobTitle: "Technician", firstSalary: 8000, nationalId: "12345678901234", linkedUserUid: "user-1" }
  }, { employees: { "emp-1": { id: "emp-1", code: "E-1", name: "Employee One", linkedUserUid: "user-1" } } }, permissions,
  { users: { "user-1": { uid: "user-1", fullName: "Employee One", status: "active" }, "user-2": { uid: "user-2", fullName: "Employee Two", status: "active" } } });
  await assert.rejects(() => handleHrSalariesRequest(mock.context), /already linked to another employee/);
  mock.context.body.record.linkedUserUid = "user-2";
  const saved = await handleHrSalariesRequest(mock.context);
  assert.equal(saved.record.linkedUserUid, "user-2");
  assert.equal(saved.record.firstSalary, 8000);
  assert.equal(saved.record.jobTitle, "Technician");
  assert.equal(saved.record.nationalId, "12345678901234");
});

test("personal employee reports return only that employee's payslip and never expose payroll-wide totals", async () => {
  const mock = hrMock({ action: "employeeReports", year: 2026 }, {
    employees: {
      "emp-1": { id: "emp-1", code: "E-1", name: "Employee One", hireDate: "2020-01-01", linkedUserUid: "user-1" },
      "emp-2": { id: "emp-2", code: "E-2", name: "Employee Two", hireDate: "2020-01-01", linkedUserUid: "user-2" }
    },
    leaves: {},
    payrollRuns: {
      "pay_202612": {
        id: "pay_202612", period: "2026-12", periodStart: "2026-12-01", periodEnd: "2026-12-31",
        status: "hr_approved", employeeCount: 2, grossTotal: 90000, netTotal: 80000, deductionsTotal: 10000,
        rows: [
          { employeeId: "emp-1", employeeCode: "E-1", employeeName: "Employee One", grossSalary: 50000, netSalary: 45000 },
          { employeeId: "emp-2", employeeCode: "E-2", employeeName: "Employee Two", grossSalary: 40000, netSalary: 35000 }
        ]
      }
    }
  }, { hr_reports: { view: true } }, { users: { "user-1": { status: "active" } } });
  mock.context.claims.sub = "user-1";
  const result = await handleHrSalariesRequest(mock.context);
  assert.equal(result.selfOnly, true);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].employee.id, "emp-1");
  assert.equal(result.records[0].payrolls.length, 1);
  const payslip = result.records[0].payrolls[0];
  assert.equal(payslip.rows.length, 1);
  assert.equal(payslip.rows[0].employeeId, "emp-1");
  assert.equal("grossTotal" in payslip, false);
  assert.equal("netTotal" in payslip, false);
  assert.equal("deductionsTotal" in payslip, false);
  assert.equal("employeeCount" in payslip, false);
});

test("HR payroll workflow supports draft, reviewer return with notes, resubmission and HR approval", async () => {
  const run = {
    id: "pay_202612", period: "2026-12", periodStart: "2026-12-01", periodEnd: "2026-12-31",
    status: "draft", employeeCount: 1, grossTotal: 10000, deductionsTotal: 1000, netTotal: 9000,
    rows: [{ employeeId: "emp-1", employeeCode: "E-1", employeeName: "Employee One", basicSalary: 10000, kpiAmount: 0, grossSalary: 10000, totalDeductions: 1000, netSalary: 9000, lineItems: [] }]
  };
  const permissions = {
    hr_payroll: { view: true, add: true, edit: true },
    hr_payroll_approval: { view: true, approve: true }
  };
  const submit = hrMock({ action: "submitPayroll", id: run.id }, { payrollRuns: { [run.id]: run } }, permissions);
  const sent = await handleHrSalariesRequest(submit.context);
  assert.equal(sent.run.status, "review");

  const returned = hrMock({ action: "returnPayroll", id: run.id, note: "راجع خصم التأخير في الموظف E-1." }, { payrollRuns: { [run.id]: sent.run } }, permissions);
  const returnedRun = await handleHrSalariesRequest(returned.context);
  assert.equal(returnedRun.run.status, "returned");
  assert.equal(returnedRun.run.reviewNote, "راجع خصم التأخير في الموظف E-1.");

  const revised = hrMock({ action: "savePayrollDraft", id: run.id, rows: [{ employeeId: "emp-1", lineItems: [{ id: "li1", type: "otherDeduction", description: "Corrected deduction", quantity: 1, amount: 500 }] }] }, { payrollRuns: { [run.id]: returnedRun.run } }, permissions);
  const draft = await handleHrSalariesRequest(revised.context);
  assert.equal(draft.run.status, "draft");
  assert.equal(draft.run.rows[0].netSalary, 9500);

  const resubmit = hrMock({ action: "submitPayroll", id: run.id }, { payrollRuns: { [run.id]: draft.run } }, permissions);
  const awaiting = await handleHrSalariesRequest(resubmit.context);
  assert.equal(awaiting.run.status, "review");

  const approve = hrMock({ action: "approvePayroll", id: run.id, note: "تمت المراجعة." }, { payrollRuns: { [run.id]: awaiting.run } }, permissions);
  const approved = await handleHrSalariesRequest(approve.context);
  assert.equal(approved.run.status, "hr_approved");
  assert.equal(approved.run.hrApprovalNote, "تمت المراجعة.");
  assert.equal(approved.run.ledgerPosted, false);
});

test("HR employee reports, effective salaries, grouped payroll columns and the five HR screens are wired", () => {
  assert.match(ui, /employeeFormOpen/);
  assert.match(ui, /linkedUserUid/);
  assert.match(ui, /firstSalary/);
  assert.match(ui, /saveSalaryProfile/);
  assert.match(ui, /bonusDays/);
  assert.match(ui, /bonusHours/);
  assert.match(ui, /projectBonus/);
  assert.match(ui, /adminDeductionDays/);
  assert.match(ui, /lateDeductionHours/);
  assert.match(ui, /hr-payroll-table/);
  assert.match(ui, /employeeReports/);
  assert.match(ui, /leaveBalance/);
  assert.match(mainUi, /hr_payroll_approval/);
  assert.match(mainUi, /hr_reports/);
  assert.match(mainUi, /sendFinance/);
  assert.match(worker, /handleHrSalariesRequest/);
  assert.match(worker, /readRoot: path => adminDatabaseRequest/);
  assert.match(hrApi, /calculateLeaveBalance/);
  assert.match(hrApi, /status:"hr_approved"/);
  assert.match(hrApi, /finance_returned/);
  assert.match(hrApi, /No employee profile is linked to this login/);
});

test("HR payroll journal credits other deductions back to salary expense and keeps net payable accurate", async () => {
  const db = payrollDatabase();
  const before = await financialMock(db, { action: "submitHrPayrollJournal", payrollRunId: "pay_202612" });
  assert.equal(before.status, "pending_review");
  assert.equal(before.balance.difference, 0);
  assert.equal(db.hr.payrollRuns.pay_202612.status, "finance_pending");
  assert.equal(db.financial.documents[before.id].status, "pending_review");
  assert.ok(db.financial.reviewQueue[before.id]);
  assert.equal(db.financial.journals[before.id], undefined);
  assert.equal(db.financial.ledger["6100"], undefined);
  const lines = db.financial.documents[before.id].lines;
  assert.deepEqual(lines.map(x => [x.accountCode, x.debit, x.credit]), [
    ["6100", 13000, 0], ["2191", 0, 11700], ["1230", 0, 500], ["6100", 0, 800]
  ]);
  assert.equal(lines.some(x => x.accountCode === "2192"), false, "legacy separate offset mapping is ignored");
  const approval = await financialMock(db, { action: "review", id: before.id, decision: "approve", reason: "Approved test payroll journal" });
  assert.equal(approval.status, "posted");
  assert.equal(db.financial.journals[before.id].status, "posted");
  assert.equal(db.hr.payrollRuns.pay_202612.status, "financial_posted");
  assert.equal(db.hr.payrollRuns.pay_202612.financialJournalId, before.id);
  assert.ok(db.financial.ledger["6100"], "the approved journal reaches the general ledger");
});

test("financial return sends the payroll back to finance_returned and a corrected resubmission creates a new journal", async () => {
  const db = payrollDatabase();
  const first = await financialMock(db, { action: "submitHrPayrollJournal", payrollRunId: "pay_202612" });
  const returned = await financialMock(db, { action: "review", id: first.id, decision: "return", reason: "راجع حساب الخصومات." });
  assert.equal(returned.status, "needs_correction");
  assert.equal(db.hr.payrollRuns.pay_202612.status, "finance_returned");
  assert.equal(db.hr.payrollRuns.pay_202612.financialReviewReason, "راجع حساب الخصومات.");
  assert.equal(db.financial.journals[first.id], undefined);
  const second = await financialMock(db, { action: "submitHrPayrollJournal", payrollRunId: "pay_202612" });
  assert.notEqual(second.id, first.id);
  assert.equal(db.hr.payrollRuns.pay_202612.status, "finance_pending");
  assert.equal(db.financial.documents[first.id].status, "needs_correction");
  assert.equal(db.financial.documents[second.id].status, "pending_review");
});
