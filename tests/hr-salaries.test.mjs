import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  calculateEmployeePayroll,
  normalizeAttendanceImportRows,
  resolveMonthlySalary,
  handleHrSalariesRequest
} from "../hr-salaries-api.js";

const [ui, moduleSource, worker, webBuild, mobileBuild, wrangler] = await Promise.all([
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../hr-salaries-module.js", import.meta.url), "utf8"),
  readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8"),
  readFile(new URL("../scripts/build-web.mjs", import.meta.url), "utf8"),
  readFile(new URL("../scripts/build-mobile.mjs", import.meta.url), "utf8"),
  readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8")
]);

function mockContext(body, resources, permissions = {}) {
  const stored = structuredClone(resources || {});
  const writes = [];
  const hasPermission = (_profile, area, action) => Boolean(permissions[area] && permissions[area][action]);
  const requirePermission = (profile, area, action) => {
    if (!hasPermission(profile, area, action)) throw new Error("Permission denied: " + area + "." + action + ".");
  };
  return {
    context: {
      body, profile: { uid: "test-user", role: "user" }, claims: { sub: "test-user" },
      hasPermission, requirePermission,
      readResource: async name => stored[name] || {},
      writeResource: async (name, id, value) => { stored[name] ||= {}; stored[name][id] = structuredClone(value); writes.push({name,id,value}); return value; },
      deleteResource: async (name, id) => { if (stored[name]) delete stored[name][id]; },
      patchResource: async (name, updates) => { stored[name] ||= {}; Object.assign(stored[name], structuredClone(updates)); }
    },
    stored,
    writes
  };
}

test("monthly salary resolution uses the employee's effective month value", () => {
  assert.equal(resolveMonthlySalary({ monthlySalaries: { "2026-01": 12000, "2026-02": 12500 } }, "2026-02"), 12500);
  assert.equal(resolveMonthlySalary({ monthlySalaries: {} }, "2026-02"), null);
});

test("attendance import maps different source headers to employee master data and reports unmatched rows", () => {
  const result = normalizeAttendanceImportRows([
    { "رقم العامل": "E-1", "اليوم": "2026-12-01", "بصمة دخول": "08:10", "بصمة انصراف": "16:05" },
    { "رقم العامل": "UNKNOWN", "اليوم": "2026-12-01", "بصمة دخول": "08:00" },
    { "رقم العامل": "E-1", "اليوم": "not-a-date", "بصمة دخول": "08:00" }
  ], [{ id: "emp-1", code: "E-1", name: "Employee One" }], {
    employeeCode: "رقم العامل", date: "اليوم", checkIn: "بصمة دخول", checkOut: "بصمة انصراف"
  });
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].employeeId, "emp-1");
  assert.equal(result.records[0].checkIn, "08:10");
  assert.equal(result.unmatched.length, 1);
  assert.equal(result.invalid.length, 1);
});

test("payroll calculates unpermitted late, approved permission, overtime, absence, unpaid leave and KPI separately", () => {
  const row = calculateEmployeePayroll({
    period: "2026-12",
    employee: {
      id: "emp-1", code: "E-1", name: "Employee One",
      monthlySalaries: { "2026-12": 3000 },
      monthlyKpiScores: { "2026-12": 100 },
      fixedAllowances: 100, fixedDeductions: 25
    },
    attendanceRules: { workingDaysPerMonth: 25, shiftStart: "08:00", shiftEnd: "16:00", graceMinutes: 10, earlyGraceMinutes: 0 },
    salaryRules: { perMinuteDeduction: 0.5, perDayDeduction: 0, overtimeMultiplier: 1.5 },
    kpiRules: { enabled: true, minimumScore: 80, bonusPercentAt100: 10 },
    attendance: [
      { date: "2026-12-01", checkIn: "08:20", checkOut: "17:00" },
      { date: "2026-12-02", status: "absent" },
      { date: "2026-12-03", checkIn: "09:00", lateWithPermission: true }
    ],
    leaves: [{ status: "approved", type: "unpaid", paid: false, startDate: "2026-12-04", endDate: "2026-12-04", days: 1 }]
  });
  assert.equal(row.lateMinutes, 10);
  assert.equal(row.lateDeduction, 5);
  assert.equal(row.overtimeMinutes, 60);
  assert.equal(row.absentDays, 1);
  assert.equal(row.paidLeaveDays, 0);
  assert.equal(row.unpaidLeaveDays, 1);
  assert.equal(row.kpiBonus, 300);
  assert.equal(row.grossSalary, 3422.5);
  assert.equal(row.totalDeductions, 270);
  assert.equal(row.netSalary, 3152.5);
});

test("attendance import does not create duplicate employee/date records, including duplicates inside one file", async () => {
  const mock = mockContext({
    action: "importAttendance",
    fileName: "machine.xlsx",
    mapping: { employeeCode: "Code", date: "Date", checkIn: "In", checkOut: "Out" },
    rows: [
      { Code: "E-1", Date: "2026-12-01", In: "08:00", Out: "16:00" },
      { Code: "E-1", Date: "2026-12-01", In: "08:05", Out: "16:00" }
    ]
  }, { employees: { "emp-1": { id: "emp-1", code: "E-1", name: "Employee One" } }, attendance: {} }, {
    hr_attendance: { add: true, view: true }
  });
  const result = await handleHrSalariesRequest(mock.context);
  assert.equal(result.batch.insertedRows, 1);
  assert.equal(result.batch.duplicateRows, 1);
  assert.equal(Object.keys(mock.stored.attendance).length, 1);
});

test("HR permissions are enforced per module and read bootstrap omits inaccessible scopes", async () => {
  const denied = mockContext({ action: "save", resource: "employees", record: { code: "A", name: "A" } }, {}, {});
  await assert.rejects(() => handleHrSalariesRequest(denied.context), /Permission denied: hr_settings.add/);
  const partial = mockContext({ action: "bootstrap" }, {}, { hr_attendance: { view: true } });
  const result = await handleHrSalariesRequest(partial.context);
  assert.deepEqual(Object.keys(result.resources).sort(), ["attendance", "attendanceImports", "leaves"]);
});

test("payroll approval requires the approval permission and never posts a financial journal", async () => {
  const mock = mockContext({ action: "approvePayroll", id: "pay-202612" }, {
    payrollRuns: { "pay-202612": { id: "pay-202612", period: "2026-12", status: "review", rows: [], netTotal: 0 } }
  }, { hr_payroll: { approve: true, view: true } });
  const result = await handleHrSalariesRequest(mock.context);
  assert.equal(result.run.status, "approved");
  assert.equal(result.run.ledgerPosted, false);
  assert.equal(mock.writes[0].name, "payrollRuns");
  assert.equal(Object.keys(mock.stored).some(key => key === "financial" || key === "journals"), false);
});

test("HR screens, permissions, separate API endpoint and web/mobile assets are wired", () => {
  assert.match(ui, /id:'hr_attendance'/);
  assert.match(ui, /id:'hr_payroll'/);
  assert.match(ui, /id:'hr_settings'/);
  assert.match(ui, /HrSalariesModuleSlot/);
  assert.match(ui, /workerBase=\{PUSH_WORKER_BASE\}/);
  assert.match(moduleSource, /window\.PEST_HR_SALARIES_MODULE/);
  assert.match(moduleSource, /importAttendance/);
  assert.match(moduleSource, /monthlySalaries/);
  assert.match(moduleSource, /approvePayroll/);
  assert.doesNotMatch(moduleSource, /db\.ref\(/);
  assert.match(worker, /handleHrSalariesRequest/);
  assert.match(worker, /url\.pathname === "\/hr"/);
  assert.match(worker, /adminDatabaseRequest\("hr\//);
  assert.match(webBuild, /"hr-salaries-module\.js"/);
  assert.match(mobileBuild, /hr-salaries-module\.js/);
  assert.match(wrangler, /"\/hr"/);
});
