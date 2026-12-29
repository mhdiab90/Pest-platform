import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  calculateEmployeePayroll,
  calculateLeaveBalance,
  interpretPayrollRuleDescription,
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

test("plain-language payroll rules are interpreted with explicit, reviewable settings", () => {
  const late = interpretPayrollRuleDescription("أول تأخير لا يحسب خلال الشهر، وبعد 15 دقيقة يخصم من المرتب الأساسي");
  assert.equal(late.understood, true);
  assert.equal(late.rule.trigger, "late_minutes");
  assert.equal(late.rule.action, "deduction");
  assert.equal(late.rule.exemptOccurrences, 1);
  assert.equal(late.rule.thresholdValue, 15);
  assert.equal(late.rule.calculationMethod, "basic_minute");
  assert.match(late.summary, /إعفاء أول 1 مرة/);
  assert.match(late.summary, /بعد 15 دقيقة/);

  const overtime = interpretPayrollRuleDescription("الوقت الإضافي يحسب بمعامل 1.25 من أجر الساعة الأساسي");
  assert.equal(overtime.understood, true);
  assert.equal(overtime.rule.trigger, "overtime_minutes");
  assert.equal(overtime.rule.action, "earning");
  assert.equal(overtime.rule.calculationMethod, "basic_hour");
  assert.equal(overtime.rule.multiplier, 1.25);

  const unclear = interpretPayrollRuleDescription("مكافأة خاصة حسب تقدير المدير");
  assert.equal(unclear.understood, false);
  assert.ok(unclear.reason);
});

test("payroll rule save requires a current, reviewed interpretation and retains the user's description", async () => {
  const text = "أول تأخير لا يحسب خلال الشهر، وبعد 15 دقيقة يخصم من المرتب الأساسي";
  const interpretation = interpretPayrollRuleDescription(text);
  const mock = mockContext({
    action: "save",
    resource: "payrollRules",
    record: {
      id: "rule-plain-language",
      ruleName: "استثناء أول تأخير",
      ruleText: text,
      interpretationSummary: interpretation.summary,
      interpretationVersion: interpretation.interpreterVersion,
      interpretationStatus: "understood",
      interpretationMethod: interpretation.interpretationMethod,
      ...interpretation.rule,
      description: "استثناء أول مرة"
    }
  }, { payrollRules: {} }, { hr_settings: { add: true } });
  const saved = await handleHrSalariesRequest(mock.context);
  assert.equal(saved.record.exemptOccurrences, 1);
  assert.equal(saved.record.thresholdValue, 15);
  assert.equal(saved.record.ruleText, text);
  assert.equal(saved.record.interpretationStatus, "understood");

  const unreviewed = mockContext({
    action: "save",
    resource: "payrollRules",
    record: { ruleName: "قاعدة غير مراجعة", ruleText: text, ...interpretation.rule }
  }, { payrollRules: {} }, { hr_settings: { add: true } });
  await assert.rejects(() => handleHrSalariesRequest(unreviewed.context), /راجع تفسير القاعدة/);
});

test("HR rule interpretation uses Workers AI when the binding is available and validates its schema", async () => {
  let seenModel = "";
  let seenPrompt = "";
  const mock = mockContext({ action: "interpretPayrollRule", text: "أول تأخير لا يحسب بعد 15 دقيقة" }, {}, { hr_settings: { add: true } });
  mock.context.ai = {
    run: async (model, payload) => {
      seenModel = model;
      seenPrompt = JSON.stringify(payload.messages);
      return {
        response: JSON.stringify({
          understood: true,
          summary: "خصم التأخير بعد 15 دقيقة مع إعفاء أول مرة خلال الشهر.",
          rule: {
            trigger: "late_minutes", action: "deduction", applicationMode: "per_occurrence",
            exemptOccurrences: 1, thresholdValue: 15, maximumValue: null,
            calculationMethod: "basic_minute", multiplier: 1, fixedRate: 0,
            itemType: "lateDeductionHours"
          }
        })
      };
    }
  };
  const result = await handleHrSalariesRequest(mock.context);
  assert.equal(seenModel, "@cf/zai-org/glm-4.7-flash");
  assert.equal(result.interpretationMethod, "workers_ai");
  assert.equal(result.rule.exemptOccurrences, 1);
  assert.equal(result.rule.thresholdValue, 15);
  assert.match(seenPrompt, /ruleDescription/);
  assert.doesNotMatch(seenPrompt, /employeeId|nationalId|monthlySalaries|linkedUserUid/i);
});

test("HR settings bootstrap returns saved named payroll rules to the rules screen", async () => {
  const mock = mockContext({ action: "bootstrap" }, {
    employees: { "emp-1": { id: "emp-1", code: "E-1", nameAr: "موظف واحد" } },
    payrollRules: {
      "rule-1": { id: "rule-1", ruleName: "إعفاء أول تأخير", trigger: "late_minutes", exemptOccurrences: 1, active: true }
    },
    salaryHistory: {}, attendanceRules: { current: {} }, salaryRules: { current: {} },
    kpiRules: {}, payrollAccountingRules: { current: {} }
  }, { hr_settings: { view: true } });
  const result = await handleHrSalariesRequest(mock.context);
  assert.equal(result.resources.payrollRules["rule-1"].ruleName, "إعفاء أول تأخير");
  assert.equal(result.resources.payrollRules["rule-1"].exemptOccurrences, 1);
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


test("HR movement-screen bootstrap supplies a restricted employee lookup without HR master-data permission", async () => {
  const mock=mockContext({action:"bootstrap"},{
    employees:{
      "emp-1":{id:"emp-1",code:"E-1",nameAr:"موظف واحد",nameEn:"Employee One",department:"Production",jobTitle:"Operator",status:"active",hireDate:"2026-01-01",contractEndDate:"",nationalId:"SECRET",linkedUserUid:"uid-1",firstSalary:99999,notes:"Private"}
    },
    benefitTypes:{},employeeBenefits:{},payrollAdjustmentTypes:{},payrollAdjustments:{}
  },{hr_benefits:{view:true},hr_adjustments:{view:true}});
  const result=await handleHrSalariesRequest(mock.context);
  const employee=result.resources.employees["emp-1"];
  assert.equal(employee.code,"E-1");
  assert.equal(employee.nameAr,"موظف واحد");
  assert.equal(employee.department,"Production");
  assert.equal(employee.status,"active");
  assert.equal("nationalId" in employee,false);
  assert.equal("linkedUserUid" in employee,false);
  assert.equal("firstSalary" in employee,false);
  assert.equal("notes" in employee,false);
  assert.ok("payrollAdjustmentTypes" in result.resources);
  assert.ok("payrollAdjustments" in result.resources);
});

test("payroll adjustment catalog requires a valid addition or deduction mapping", async () => {
  const mock=mockContext({
    action:"save",resource:"payrollAdjustmentTypes",
    record:{id:"effect-late",code:"LATE-01",nameAr:"خصم تأخير",nameEn:"Late deduction",direction:"deduction",itemType:"otherDeduction",description:"تأخير وغياب",status:"active"}
  },{payrollAdjustmentTypes:{}},{hr_adjustments:{add:true}});
  const saved=await handleHrSalariesRequest(mock.context);
  assert.equal(saved.record.direction,"deduction");
  assert.equal(saved.record.itemType,"otherDeduction");
  assert.equal(mock.stored.payrollAdjustmentTypes["effect-late"].nameAr,"خصم تأخير");
  const invalid=mockContext({
    action:"save",resource:"payrollAdjustmentTypes",
    record:{code:"BAD-01",nameAr:"نوع غير صحيح",direction:"deduction",itemType:"extraHours"}
  },{payrollAdjustmentTypes:{}},{hr_adjustments:{add:true}});
  await assert.rejects(()=>handleHrSalariesRequest(invalid.context),/لا يتوافق مع كون المؤثر إضافة أو خصمًا/);
});

test("payroll adjustment movement derives its payroll period from the actual movement date and catalog type", async () => {
  const mock=mockContext({
    action:"save",resource:"payrollAdjustments",
    record:{id:"move-1",employeeId:"emp-1",date:"2026-12-18",typeId:"effect-late",type:"otherDeduction",description:"جزاء تأخير",quantity:1,amount:250,reference:"HR-18"}
  },{
    employees:{"emp-1":{id:"emp-1",code:"E-1",nameAr:"موظف واحد",status:"active"}},
    payrollAdjustmentTypes:{"effect-late":{id:"effect-late",code:"LATE-01",nameAr:"خصم تأخير",direction:"deduction",itemType:"otherDeduction",status:"active"}},
    payrollAdjustments:{},payrollRuns:{}
  },{hr_adjustments:{add:true,edit:true}});
  const saved=await handleHrSalariesRequest(mock.context);
  assert.equal(saved.record.date,"2026-12-18");
  assert.equal(saved.record.period,"2026-12");
  assert.equal(saved.record.typeName,"خصم تأخير");
  assert.equal(saved.record.direction,"deduction");
  assert.equal(mock.stored.payrollAdjustments["move-1"].period,"2026-12");
});

test("employee benefit report computes the actual monthly amount using the payroll benefit engine", async () => {
  const mock=mockContext({action:"employeeBenefitsReport",period:"2026-12"},{
    employees:{"emp-1":{id:"emp-1",code:"E-1",nameAr:"موظف واحد",nameEn:"Employee One",department:"Production",hireDate:"2026-01-01",status:"active"}},
    salaryHistory:{"sal-1":{id:"sal-1",employeeId:"emp-1",effectiveFrom:"2026-01-01",effectiveTo:"",basicSalary:31000,kpiAmount:0}},
    benefitTypes:{"transport":{id:"transport",nameAr:"بدل انتقالات",nameEn:"Transport allowance",defaultCalculationMethod:"monthly_fixed"}},
    employeeBenefits:{"benefit-1":{id:"benefit-1",employeeId:"emp-1",benefitTypeId:"transport",amount:3000,quantity:1,calculationMethod:"monthly_fixed",effectiveFrom:"2026-12-16",effectiveTo:"",status:"approved"}}
  },{hr_benefits:{view:true}});
  const result=await handleHrSalariesRequest(mock.context);
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].benefitCount,1);
  assert.equal(result.records[0].benefitItems[0].nameAr,"بدل انتقالات");
  assert.equal(result.records[0].benefitsTotal,1548.39);
});

test("coded payroll adjustment labels are retained as distinct details in the payroll line", () => {
  const row=calculateEmployeePayroll({
    period:"2026-12",
    employee:{id:"emp-coded",code:"E-CODED",hireDate:"2026-01-01"},
    salaryHistory:[{id:"salary-coded",employeeId:"emp-coded",effectiveFrom:"2026-01-01",effectiveTo:"",basicSalary:30000,kpiAmount:0}],
    attendanceRules:{workingDaysPerMonth:26,shiftStart:"08:00",shiftEnd:"16:00",graceMinutes:0,earlyGraceMinutes:0},
    salaryRules:{perMinuteDeduction:0,perDayDeduction:0,overtimeMultiplier:0},
    lineItems:[{id:"adjustment-coded",type:"otherDeduction",typeId:"effect-coded",typeName:"جزاء تأخير",description:"البيان التفصيلي",quantity:1,amount:175,source:"adjustment"}]
  });
  assert.equal(row.lineItems[0].typeName,"جزاء تأخير");
  assert.equal(row.lineItems[0].description,"البيان التفصيلي");
  assert.equal(row.otherDeductions,175);
  assert.equal(row.netSalary,29825);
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
  assert.match(ui,/employeeBenefitsReport/);
  assert.match(ui,/1. Benefit types and options/);
  assert.match(ui,/2. Assign benefits to employees/);
  assert.match(ui,/3. Monthly benefit report by employee/);
  assert.match(ui,/1. تكويد اختيارات إضافات وخصومات المرتبات/);
  assert.match(ui,/2. تسجيل حركة مؤرخة للموظف/);
  assert.match(ui,/3. تقرير مؤثرات المرتبات لكل موظف خلال الشهر/);
  assert.match(ui,/monthlyEmployeeRows/);
  assert.match(ui,/const allRuns=runs.slice\(\)/);
  assert.match(ui,/Default overtime hourly multiplier/);
  assert.match(hrApi,/canUseEmployeeLookup/);
  assert.ok(hrApi.includes('hr_settings: ["employees","salaryHistory","attendanceRules","salaryRules","kpiRules","payrollRules","payrollAccountingRules"]'));
  assert.match(hrApi,/interpretPayrollRuleDescription/);
  assert.match(hrApi,/payrollAdjustmentTypes/);
  assert.match(ui,/PestSearchableSelect/);
  assert.match(ui,/HR_ADD_CHOICE/);
  assert.match(ui,/hr-data-status/);
  assert.match(ui,/understandPayrollRule/);
  assert.match(ui,/interpretPayrollRule/);
  assert.match(ui,/workers_ai/);
  assert.match(ui,/ruleInterpretation/);
  assert.match(ui,/hr-employee-table/);
  assert.match(ui,/app-collapsible/);
  assert.match(ui,/reportPeriod/);
  assert.match(index,/hr_benefits/);
  assert.match(index,/hr_adjustments/);
  assert.match(index,/PestSearchableSelect/);
  assert.match(index,/app-collapsible/);
  assert.match(index,/hr_payroll_approval/);
  assert.match(index,/hr_reports/);
  assert.match(index,/\[\x27hr_attendance\x27,\x27hr_payroll\x27,\x27hr_payroll_approval\x27,\x27hr_benefits\x27,\x27hr_adjustments\x27,\x27hr_settings\x27,\x27hr_reports\x27\]\.includes\(tab\)/);
  assert.match(index,/sendFinance/);
  assert.match(worker,/handleHrSalariesRequest/);
  assert.match(worker,/readRoot: path => adminDatabaseRequest/);
  assert.match(hrApi,/calculateLeaveBalance/);
  assert.match(hrApi,/finance_returned/);
  assert.match(webBuild,/"hr-salaries-module\.js"/);
  assert.match(mobileBuild,/hr-salaries-module\.js/);
  assert.match(wrangler,/"\/hr"/);
});


test("HR benefits and payroll adjustments bootstrap includes catalogues, records and a restricted employee lookup", async () => {
  const mock=mockContext({action:"bootstrap"},{
    employees:{"emp-1":{id:"emp-1",code:"E-1",nameAr:"موظف واحد",nameEn:"Employee One",nationalId:"12345678901234",firstSalary:90000,notes:"Private notes",status:"active"}},
    benefitTypes:{"benefit-1":{id:"benefit-1",code:"PHONE",nameAr:"بدل هاتف",status:"active"}},
    employeeBenefits:{"assignment-1":{id:"assignment-1",employeeId:"emp-1",benefitTypeId:"benefit-1",amount:500}},
    payrollAdjustmentTypes:{"effect-1":{id:"effect-1",code:"PENALTY",nameAr:"جزاء",direction:"deduction"}},
    payrollAdjustments:{"movement-1":{id:"movement-1",employeeId:"emp-1",date:"2026-12-12",amount:200}}
  },{
    hr_benefits:{view:true},hr_adjustments:{view:true}
  });
  const result=await handleHrSalariesRequest(mock.context);
  assert.equal(result.resources.benefitTypes["benefit-1"].nameAr,"بدل هاتف");
  assert.equal(result.resources.employeeBenefits["assignment-1"].amount,500);
  assert.equal(result.resources.payrollAdjustmentTypes["effect-1"].nameAr,"جزاء");
  assert.equal(result.resources.payrollAdjustments["movement-1"].amount,200);
  assert.equal(result.resources.employees["emp-1"].nameAr,"موظف واحد");
  assert.equal("nationalId" in result.resources.employees["emp-1"],false);
  assert.equal("firstSalary" in result.resources.employees["emp-1"],false);
  assert.equal("notes" in result.resources.employees["emp-1"],false);
});

test("payroll viewers with report access receive the complete permitted employee report without requiring viewOthers", async () => {
  const mock=mockContext({action:"employeeReports",year:2026},{
    employees:{
      "emp-1":{id:"emp-1",code:"E-1",nameAr:"موظف أول",hireDate:"2020-01-01",linkedUserUid:"user-1"},
      "emp-2":{id:"emp-2",code:"E-2",nameAr:"موظف ثان",hireDate:"2020-01-01",linkedUserUid:"user-2"}
    },
    leaves:{},
    payrollRuns:{
      "pay-1":{id:"pay-1",period:"2026-12",status:"hr_approved",grossTotal:1000,netTotal:900,rows:[{employeeId:"emp-1",grossSalary:500,netSalary:450},{employeeId:"emp-2",grossSalary:500,netSalary:450}]}
    }
  },{hr_reports:{view:true},hr_payroll:{view:true}});
  const result=await handleHrSalariesRequest(mock.context);
  assert.equal(result.selfOnly,false);
  assert.equal(result.records.length,2);
  assert.equal(result.records[0].payrolls[0].rows.length,1);
  assert.equal(result.records[1].payrolls[0].rows.length,1);
});

test("HR screens show data-load indicators, reload actions, flexible employee table and add-choice controls", () => {
  assert.match(ui,/بيانات شاشة المزايا/);
  assert.match(ui,/بيانات شاشة إضافات وخصومات المرتبات/);
  assert.match(ui,/حالة تحميل التقارير/);
  assert.match(ui,/refreshCurrentScreen/);
  assert.match(ui,/\["hr_payroll_approval","hr_benefits","hr_adjustments"\]\.includes\(screen\)/);
  assert.match(ui,/employeeId:employeeId\|\|""/);
  assert.match(ui,/canSeeOthersReports/);
  assert.match(ui,/HR_ADD_CHOICE/);
  assert.match(ui,/اختر أو أضف وظيفة جديدة/);
  assert.match(ui,/اختر أو أضف قسمًا جديدًا/);
  assert.match(ui,/hr-statement-cell/);
  assert.match(ui,/hr-employee-table/);
});


test("bootstrap normalizes asynchronous Firebase null nodes so HR screens receive stable empty resource maps", async () => {
  const mock=mockContext({action:"bootstrap"},{},{
    hr_payroll_approval:{view:true},
    hr_benefits:{view:true},
    hr_adjustments:{view:true}
  });
  mock.context.readResource=async()=>null;
  const result=await handleHrSalariesRequest(mock.context);
  assert.deepEqual(result.resources.payrollRuns,{});
  assert.deepEqual(result.resources.benefitTypes,{});
  assert.deepEqual(result.resources.employeeBenefits,{});
  assert.deepEqual(result.resources.payrollAdjustmentTypes,{});
  assert.deepEqual(result.resources.payrollAdjustments,{});
  assert.deepEqual(result.resources.employees,{});
});

test("saving an employee benefit with missing Firebase nodes returns a business validation error, not a runtime error", async () => {
  const mock=mockContext({action:"save",resource:"employeeBenefits",record:{
    employeeId:"missing-employee",benefitTypeId:"missing-benefit",effectiveFrom:"2026-12-01",amount:500
  }},{},{hr_benefits:{add:true}});
  mock.context.readResource=async()=>null;
  await assert.rejects(()=>handleHrSalariesRequest(mock.context),/اختر موظفًا وميزة نشطة أولًا/);
});

test("employee reports accept the selected employee filter and allow the all-employees view", async () => {
  const mock=mockContext({action:"employeeReports",year:2026,employeeId:"emp-2"},{
    employees:{
      "emp-1":{id:"emp-1",code:"E-1",nameAr:"موظف أول",hireDate:"2020-01-01"},
      "emp-2":{id:"emp-2",code:"E-2",nameAr:"موظف ثان",hireDate:"2020-01-01"}
    },leaves:{},payrollRuns:{}
  },{hr_reports:{view:true},hr_payroll:{view:true}});
  const result=await handleHrSalariesRequest(mock.context);
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].employee.id,"emp-2");
});
