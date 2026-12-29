import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  calculateEmployeePayroll,
  calculateLeaveBalance,
  normalizeAttendanceImportRows,
  resolveMonthlySalary,
  handleHrSalariesRequest
} from "../hr-salaries-api.js";

const [ui, worker, webBuild, mobileBuild, wrangler, index, hrApi] = await Promise.all([
  readFile(new URL("../hr-salaries-module.js", import.meta.url), "utf8"),
  readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8"),
  readFile(new URL("../scripts/build-web.mjs", import.meta.url), "utf8"),
  readFile(new URL("../scripts/build-mobile.mjs", import.meta.url), "utf8"),
  readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"),
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../hr-salaries-api.js", import.meta.url), "utf8")
]);

function mockContext(body, resources = {}, permissions = {}, rootData = {}) {
  const stored = structuredClone(resources);
  const root = structuredClone(rootData);
  const writes = [];
  const hasPermission = (_profile, area, action) => Boolean(permissions[area] && permissions[area][action]);
  const requirePermission = (profile, area, action) => {
    if (!hasPermission(profile, area, action)) throw new Error("Permission denied: " + area + "." + action + ".");
  };
  const readPath = (source, path) => String(path || "").split("/").filter(Boolean).reduce((node,key)=>node&&node[key]!==undefined?node[key]:null,source);
  const writePath = (source, path, value) => {
    const parts=String(path||"").split("/").filter(Boolean),key=parts.pop();let parent=source;
    for(const part of parts){if(!parent[part]||typeof parent[part]!=="object")parent[part]={};parent=parent[part];}
    if(value===null)delete parent[key];else parent[key]=structuredClone(value);
  };
  return {
    stored, root, writes,
    context: {
      body, profile: { uid: "test-user", role: "user", status: "active" }, claims: { sub: "test-user" },
      hasPermission, requirePermission,
      readResource: async name => stored[name] || {},
      writeResource: async (name,id,value) => { stored[name] ||= {};stored[name][id]=structuredClone(value);writes.push({name,id,value});return value; },
      deleteResource: async (name,id) => { if(stored[name])delete stored[name][id]; },
      patchResource: async (name,updates) => { stored[name] ||= {};Object.assign(stored[name],structuredClone(updates)); },
      readRoot: async path => readPath(root,path),
      writeRoot: async (path,value) => writePath(root,path,value),
      patchRoot: async updates => Object.entries(updates).forEach(([path,value])=>writePath(root,path,value))
    }
  };
}

test("effective salary resolution uses date-effective salary and KPI profiles across the selected calendar month", () => {
  const employee = { id: "emp-1", code: "E-1", name: "Employee One", firstSalary: 90000 };
  const profiles = [
    { id: "sal-1", employeeId: "emp-1", effectiveFrom: "2026-12-01", effectiveTo: "2026-12-15", basicSalary: 12000, kpiAmount: 1200 },
    { id: "sal-2", employeeId: "emp-1", effectiveFrom: "2026-12-16", effectiveTo: "", basicSalary: 15000, kpiAmount: 1500 }
  ];
  const resolved = resolveMonthlySalary(employee, "2026-12", profiles);
  assert.equal(resolved.basicSalary, 13548.39);
  assert.equal(resolved.basicSalaryRate, 13548.39);
  assert.equal(resolved.serviceDays, 31);
  assert.equal(resolved.kpiAmount, 1354.84);
  assert.deepEqual(resolved.profileIds, ["sal-1","sal-2"]);
  assert.notEqual(resolved.basicSalary, employee.firstSalary);
  assert.throws(() => resolveMonthlySalary({ id:"emp-2",code:"E-2",firstSalary:90000 }, "2026-12", []), /No effective basic salary/);
});

test("attendance machine import maps flexible Arabic headers and reports unmatched/invalid rows", () => {
  const result = normalizeAttendanceImportRows([
    { "رقم العامل":"E-1","اليوم":"2026-12-01","بصمة دخول":"08:10","بصمة انصراف":"16:05","البيان":"وردية إضافية" },
    { "رقم العامل":"UNKNOWN","اليوم":"2026-12-01","بصمة دخول":"08:00" },
    { "رقم العامل":"E-1","اليوم":"not-a-date","بصمة دخول":"08:00" }
  ], [{ id:"emp-1",code:"E-1",name:"Employee One" }], {
    employeeCode:"رقم العامل",date:"اليوم",checkIn:"بصمة دخول",checkOut:"بصمة انصراف",description:"البيان"
  });
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].employeeId,"emp-1");
  assert.equal(result.records[0].checkIn,"08:10");
  assert.equal(result.records[0].description,"وردية إضافية");
  assert.equal(result.unmatched.length,1);
  assert.equal(result.invalid.length,1);
});

test("actual payroll ignores informational first salary and calculates attendance deductions from salary profiles", () => {
  const row = calculateEmployeePayroll({
    period:"2026-12",
    employee:{id:"emp-1",code:"E-1",name:"Employee One",firstSalary:99999,monthlySalaries:{"2026-12":3000}},
    attendanceRules:{workingDaysPerMonth:25,shiftStart:"08:00",shiftEnd:"16:00",graceMinutes:10,earlyGraceMinutes:0},
    salaryRules:{perMinuteDeduction:0.5,perDayDeduction:0},
    attendance:[
      {date:"2026-12-01",checkIn:"08:20",checkOut:"16:00"},
      {date:"2026-12-02",status:"absent"}
    ],
    leaves:[{employeeId:"emp-1",status:"approved",type:"unpaid",paid:false,startDate:"2026-12-04",endDate:"2026-12-04",days:1}],
    lineItems:[]
  });
  assert.equal(row.basicSalary,3000);
  assert.equal(row.firstSalary,99999);
  assert.equal(row.lateMinutes,10);
  assert.equal(row.lateDeduction,5);
  assert.equal(row.absentDays,1);
  assert.equal(row.absenceDeduction,120);
  assert.equal(row.unpaidLeaveDays,1);
  assert.equal(row.unpaidLeaveDeduction,120);
  assert.equal(row.grossSalary,3000);
  assert.equal(row.totalDeductions,245);
  assert.equal(row.netSalary,2755);
});

test("leave balance adds 21 annual days each January and carries forward previous unused balances", () => {
  const employee={id:"emp-1",hireDate:"2024-01-01"};
  const leaves=[
    {employeeId:"emp-1",status:"approved",type:"annual",startDate:"2024-02-01",endDate:"2024-02-07",days:7},
    {employeeId:"emp-1",status:"approved",type:"annual",startDate:"2025-03-01",endDate:"2025-03-05",days:5},
    {employeeId:"emp-1",status:"pending",type:"annual",startDate:"2026-04-01",endDate:"2026-04-10",days:10},
    {employeeId:"emp-1",status:"approved",type:"sick_paid",startDate:"2026-05-01",endDate:"2026-05-03",days:3}
  ];
  const balance=calculateLeaveBalance(employee,leaves,2026);
  assert.equal(balance.openingBalance,30);
  assert.equal(balance.annualEntitlement,21);
  assert.equal(balance.usedDays,0);
  assert.equal(balance.closingBalance,51);
});

test("attendance import ignores duplicates within a file as well as previously saved records", async () => {
  const mock=mockContext({
    action:"importAttendance",fileName:"machine.xlsx",
    mapping:{employeeCode:"Code",date:"Date",checkIn:"In",checkOut:"Out"},
    rows:[
      {Code:"E-1",Date:"2026-12-01",In:"08:00",Out:"16:00"},
      {Code:"E-1",Date:"2026-12-01",In:"08:05",Out:"16:00"}
    ]
  },{employees:{"emp-1":{id:"emp-1",code:"E-1",name:"Employee One"}},attendance:{}},{hr_attendance:{add:true,view:true}});
  const result=await handleHrSalariesRequest(mock.context);
  assert.equal(result.batch.insertedRows,1);
  assert.equal(result.batch.duplicateRows,1);
  assert.equal(Object.keys(mock.stored.attendance).length,1);
});

test("employee creation validates employee code and one active application user can link to only one employee", async () => {
  const mock=mockContext({
    action:"save",resource:"employees",
    record:{id:"emp-2",code:"E-2",name:"Employee Two",hireDate:"2026-01-01",jobTitle:"Technician",firstSalary:8000,nationalId:"12345678901234",linkedUserUid:"user-1"}
  },{employees:{"emp-1":{id:"emp-1",code:"E-1",name:"Employee One",linkedUserUid:"user-1"}}},
  {hr_settings:{view:true,add:true,edit:true}},
  {users:{"user-1":{fullName:"Employee One",status:"active"},"user-2":{fullName:"Employee Two",status:"active"}}});
  await assert.rejects(()=>handleHrSalariesRequest(mock.context),/already linked to another employee/);
  mock.context.body.record.linkedUserUid="user-2";
  const saved=await handleHrSalariesRequest(mock.context);
  assert.equal(saved.record.linkedUserUid,"user-2");
  assert.equal(saved.record.firstSalary,8000);
  assert.equal(saved.record.jobTitle,"Technician");
  assert.equal(saved.record.nationalId,"12345678901234");
});

test("employee self-report is scoped to the linked user and does not disclose payroll-wide amounts", async () => {
  const mock=mockContext({action:"employeeReports",year:2026},{
    employees:{
      "emp-1":{id:"emp-1",code:"E-1",name:"Employee One",hireDate:"2020-01-01",linkedUserUid:"user-1"},
      "emp-2":{id:"emp-2",code:"E-2",name:"Employee Two",hireDate:"2020-01-01",linkedUserUid:"user-2"}
    },leaves:{},payrollRuns:{
      "pay_202612":{
        id:"pay_202612",period:"2026-12",periodStart:"2026-12-01",periodEnd:"2026-12-31",status:"hr_approved",
        employeeCount:2,grossTotal:90000,netTotal:80000,deductionsTotal:10000,
        rows:[
          {employeeId:"emp-1",employeeCode:"E-1",employeeName:"Employee One",grossSalary:50000,netSalary:45000},
          {employeeId:"emp-2",employeeCode:"E-2",employeeName:"Employee Two",grossSalary:40000,netSalary:35000}
        ]
      }
    }
  },{hr_reports:{view:true}},{users:{"user-1":{status:"active"}}});
  mock.context.claims.sub="user-1";
  const result=await handleHrSalariesRequest(mock.context);
  assert.equal(result.selfOnly,true);
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].employee.id,"emp-1");
  assert.equal(result.records[0].payrolls[0].rows.length,1);
  const own=result.records[0].payrolls[0];
  assert.equal(own.rows[0].employeeId,"emp-1");
  assert.equal("grossTotal" in own,false);
  assert.equal("netTotal" in own,false);
  assert.equal("deductionsTotal" in own,false);
  assert.equal("employeeCount" in own,false);
});

test("only hr_payroll_approval permission can approve payroll, and HR approval never posts a journal", async () => {
  const run={id:"pay_202612",period:"2026-12",status:"review",rows:[],netTotal:0};
  const denied=mockContext({action:"approvePayroll",id:run.id},{payrollRuns:{[run.id]:run}},{hr_payroll:{approve:true,view:true}});
  await assert.rejects(()=>handleHrSalariesRequest(denied.context),/Permission denied: hr_payroll_approval.approve/);
  const allowed=mockContext({action:"approvePayroll",id:run.id,note:"HR review complete."},{payrollRuns:{[run.id]:run}},{hr_payroll_approval:{approve:true,view:true}});
  const result=await handleHrSalariesRequest(allowed.context);
  assert.equal(result.run.status,"hr_approved");
  assert.equal(result.run.hrApprovalNote,"HR review complete.");
  assert.equal(result.run.ledgerPosted,false);
  assert.equal(allowed.writes[0].name,"payrollRuns");
  assert.equal(Object.keys(allowed.stored).some(key=>key==="financial"||key==="journals"),false);
});

test("contract end date prorates the basic salary and KPI to actual calendar service days", () => {
  const resolved=resolveMonthlySalary(
    {id:"emp-end",code:"E-END",hireDate:"2026-12-01",contractEndDate:"2026-12-15"},
    "2026-12",
    [{id:"salary-end",employeeId:"emp-end",effectiveFrom:"2026-01-01",effectiveTo:"",basicSalary:31000,kpiAmount:3100}]
  );
  assert.equal(resolved.serviceStart,"2026-12-01");
  assert.equal(resolved.serviceEnd,"2026-12-15");
  assert.equal(resolved.serviceDays,15);
  assert.equal(resolved.basicSalary,15000);
  assert.equal(resolved.basicSalaryRate,31000);
  assert.equal(resolved.kpiAmount,1500);
});

test("benefits remain separate additions and overtime/late rules calculate from basic salary only", () => {
  const row=calculateEmployeePayroll({
    period:"2026-12",
    employee:{id:"emp-benefit",code:"E-BEN",nameAr:"موظف المزايا",nameEn:"Benefit Employee",hireDate:"2026-12-01",monthlySalaries:{"2026-12":31000}},
    attendanceRules:{workingDaysPerMonth:26,shiftStart:"08:00",shiftEnd:"16:00",graceMinutes:0,earlyGraceMinutes:0},
    salaryRules:{perMinuteDeduction:0,perDayDeduction:0,overtimeMultiplier:0},
    attendance:[
      {date:"2026-12-01",checkIn:"08:30",checkOut:"17:00",approvalStatus:"approved"},
      {date:"2026-12-02",checkIn:"08:05",checkOut:"16:30",approvalStatus:"pending"}
    ],
    leaves:[],
    payrollRules:[
      {id:"late-rule",ruleName:"Late after 15 minutes",trigger:"late_minutes",action:"deduction",applicationMode:"per_occurrence",thresholdValue:15,calculationMethod:"basic_minute",multiplier:1,fixedRate:0,itemType:"lateDeductionHours",active:true},
      {id:"overtime-rule",ruleName:"Overtime 1.25",trigger:"overtime_minutes",action:"earning",applicationMode:"per_occurrence",thresholdValue:0,calculationMethod:"basic_hour",multiplier:1.25,fixedRate:0,itemType:"extraHours",active:true}
    ],
    employeeBenefits:[{id:"benefit-month",employeeId:"emp-benefit",benefitTypeId:"meal",effectiveFrom:"2026-12-01",effectiveTo:"",amount:3100,quantity:1,calculationMethod:"monthly_fixed",status:"approved"}],
    benefitTypes:{meal:{id:"meal",nameAr:"بدل وجبة",nameEn:"Meal allowance",defaultCalculationMethod:"monthly_fixed"}},
    lineItems:[]
  });
  assert.equal(row.basicSalary,31000);
  assert.equal(row.basicSalaryRate,31000);
  assert.equal(row.benefitsTotal,3100);
  assert.equal(row.benefitItems.length,1);
  assert.equal(row.benefitItems[0].amount,3100);
  assert.equal(row.overtimeMinutes,60);
  assert.equal(row.pendingAttendanceRecords,1);
  assert.equal(row.attendanceRecords,1);
  const late=row.lineItems.find(item=>item.ruleId==="late-rule");
  const overtime=row.lineItems.find(item=>item.ruleId==="overtime-rule");
  assert.equal(late.quantity,15);
  assert.equal(late.amount,37.26);
  assert.equal(overtime.amount,186.3);
  assert.equal(row.grossSalary,34286.3);
  assert.equal(row.totalDeductions,37.26);
  assert.equal(row.netSalary,34249.04);
});

test("per-occurrence and monthly-total thresholds intentionally produce different payroll results", () => {
  const common={
    period:"2026-12",
    employee:{id:"emp-rule",code:"E-RULE",hireDate:"2026-12-01",monthlySalaries:{"2026-12":31000}},
    attendanceRules:{workingDaysPerMonth:26,shiftStart:"08:00",shiftEnd:"16:00",graceMinutes:0,earlyGraceMinutes:0},
    salaryRules:{perMinuteDeduction:0,perDayDeduction:0,overtimeMultiplier:0},
    attendance:[
      {date:"2026-12-01",checkIn:"08:10",checkOut:"16:00"},
      {date:"2026-12-02",checkIn:"08:10",checkOut:"16:00"}
    ],
    leaves:[],lineItems:[]
  };
  const rule={id:"late-15",ruleName:"Deduct after 15 minutes",trigger:"late_minutes",action:"deduction",thresholdValue:15,calculationMethod:"basic_minute",multiplier:1,itemType:"lateDeductionHours",active:true};
  const perOccurrence=calculateEmployeePayroll(Object.assign({},common,{payrollRules:[Object.assign({},rule,{applicationMode:"per_occurrence"})]}));
  const monthlyTotal=calculateEmployeePayroll(Object.assign({},common,{payrollRules:[Object.assign({},rule,{applicationMode:"monthly_total"})]}));
  assert.equal(perOccurrence.lateMinutesRaw,20);
  assert.equal(perOccurrence.totalDeductions,0);
  assert.equal(monthlyTotal.totalDeductions,12.42);
});

test("a payroll rule can exempt the first late occurrence while preserving date order", () => {
  const common={
    period:"2026-12",
    employee:{id:"emp-exempt",code:"E-EX",hireDate:"2026-12-01",monthlySalaries:{"2026-12":31000}},
    attendanceRules:{workingDaysPerMonth:26,shiftStart:"08:00",shiftEnd:"16:00",graceMinutes:0,earlyGraceMinutes:0},
    salaryRules:{perMinuteDeduction:0,perDayDeduction:0,overtimeMultiplier:0},
    attendance:[
      {date:"2026-12-02",checkIn:"08:20",checkOut:"16:00"},
      {date:"2026-12-01",checkIn:"08:10",checkOut:"16:00"}
    ],
    leaves:[],lineItems:[]
  };
  const rule={id:"late-exempt-first",ruleName:"Exempt first late",trigger:"late_minutes",action:"deduction",applicationMode:"per_occurrence",exemptOccurrences:1,thresholdValue:0,calculationMethod:"basic_minute",multiplier:1,itemType:"lateDeductionHours",active:true};
  const row=calculateEmployeePayroll(Object.assign({},common,{payrollRules:[rule]}));
  const deduction=row.lineItems.find(item=>item.ruleId===rule.id);
  assert.equal(row.lateMinutesRaw,30);
  assert.equal(deduction.quantity,20);
  assert.equal(deduction.amount,49.68);
  assert.equal(row.totalDeductions,49.68);
  const single=calculateEmployeePayroll(Object.assign({},common,{attendance:common.attendance.slice(0,1),payrollRules:[rule]}));
  assert.equal(single.lineItems.some(item=>item.ruleId===rule.id),false);
  assert.equal(single.totalDeductions,0);
});

test("attendance import stays pending until the complete batch is explicitly approved", async () => {
  const imported=mockContext({
    action:"importAttendance",fileName:"machine-december.xlsx",
    mapping:{employeeCode:"Code",date:"Date",checkIn:"In",checkOut:"Out"},
    rows:[{Code:"E-1",Date:"2026-12-01",In:"08:10",Out:"16:05"}]
  },{
    employees:{"emp-1":{id:"emp-1",code:"E-1",nameAr:"موظف واحد",nameEn:"Employee One"}},
    attendance:{},attendanceImports:{}
  },{hr_attendance:{add:true}});
  const importResult=await handleHrSalariesRequest(imported.context);
  assert.equal(importResult.batch.status,"pending");
  const attendanceRow=Object.values(imported.stored.attendance)[0];
  assert.equal(attendanceRow.approvalStatus,"pending");
  const approval=mockContext({action:"approveAttendanceBatch",id:importResult.batch.id},imported.stored,{hr_attendance:{approve:true}});
  const approved=await handleHrSalariesRequest(approval.context);
  assert.equal(approved.batch.status,"approved");
  assert.equal(approved.approvedRows,1);
  assert.equal(Object.values(approval.stored.attendance)[0].approvalStatus,"approved");
});

test("empty payroll accounting mapping returns a field-specific message instead of an invalid generic identifier", async () => {
  const mock=mockContext({
    action:"savePayrollAccountingRules",
    salaryExpenseAccountCode:"",
    salaryPayableAccountCode:"2191",
    employeeAdvanceAccountCode:"1230",
    deductionsOffsetAccountCode:"2192"
  },{},{hr_settings:{edit:true}},{financial:{chartOfAccounts:{}}});
  await assert.rejects(()=>handleHrSalariesRequest(mock.context),/اختر مصروف المرتبات من دليل الحسابات أولًا/);
});

test("payroll deduction offset is automatically mapped to the salary expense account", async () => {
  const mock=mockContext({
    action:"savePayrollAccountingRules",
    salaryExpenseAccountCode:"6100",
    salaryPayableAccountCode:"2191",
    employeeAdvanceAccountCode:"1230",
    deductionsOffsetAccountCode:"2192"
  },{},{hr_settings:{edit:true}},{financial:{chartOfAccounts:{
    "6100":{code:"6100",type:"expense",nature:"debit",active:true},
    "2191":{code:"2191",type:"liability",nature:"credit",active:true},
    "1230":{code:"1230",type:"asset",nature:"debit",subledgerType:"employeeAdvance",active:true}
  }}});
  const saved=await handleHrSalariesRequest(mock.context);
  assert.equal(saved.record.deductionsOffsetAccountCode,"6100");
  assert.equal(mock.stored.payrollAccountingRules.current.deductionsOffsetAccountCode,"6100");
});

test("payroll rule output types cannot contradict earning/deduction action", async () => {
  const mock=mockContext({
    action:"save",resource:"payrollRules",
    record:{id:"rule-invalid",ruleName:"Invalid deduction mapping",trigger:"late_minutes",action:"earning",applicationMode:"per_occurrence",thresholdValue:15,calculationMethod:"basic_minute",multiplier:1,fixedRate:0,itemType:"lateDeductionHours",active:true}
  },{payrollRules:{}},{hr_settings:{add:true}});
  await assert.rejects(()=>handleHrSalariesRequest(mock.context),/لا يتوافق مع كون القاعدة/);
});

test("HR screens, isolated permissions, finance hand-off and web/mobile assets are wired", () => {
  assert.match(ui,/employeeFormOpen/);
  assert.match(ui,/linkedUserUid/);
  assert.match(ui,/firstSalary/);
  assert.match(ui,/saveSalaryProfile/);
  assert.match(ui,/bonusDays/);
  assert.match(ui,/projectBonus/);
  assert.match(ui,/adminDeductionDays/);
  assert.match(ui,/lateDeductionHours/);
  assert.match(ui,/hr-payroll-table/);
  assert.match(ui,/employeeReports/);
  assert.match(ui,/leaveBalance/);
  assert.match(ui,/Per-employee payroll line details/);
  assert.match(ui,/nameAr/);
  assert.match(ui,/contractEndDate/);
  assert.match(ui,/hr_benefits/);
  assert.match(ui,/hr_adjustments/);
  assert.match(ui,/benefitItems/);
  assert.match(ui,/applicationMode/);
  assert.match(ui,/exemptOccurrences/);
  assert.match(ui,/البيان/);
  assert.match(ui,/deductionsOffsetAccountCode:accountingRules.salaryExpenseAccountCode/);
  assert.match(ui,/PestSearchableSelect/);
  assert.match(ui,/app-collapsible/);
  assert.match(ui,/reportPeriod/);
  assert.match(index,/hr_benefits/);
  assert.match(index,/hr_adjustments/);
  assert.match(index,/PestSearchableSelect/);
  assert.match(index,/app-collapsible/);
  assert.match(index,/hr_payroll_approval/);
  assert.match(index,/hr_reports/);
  assert.match(index,/sendFinance/);
  assert.match(worker,/handleHrSalariesRequest/);
  assert.match(worker,/readRoot: path => adminDatabaseRequest/);
  assert.match(hrApi,/calculateLeaveBalance/);
  assert.match(hrApi,/finance_returned/);
  assert.match(webBuild,/"hr-salaries-module\.js"/);
  assert.match(mobileBuild,/hr-salaries-module\.js/);
  assert.match(wrangler,/"\/hr"/);
});
