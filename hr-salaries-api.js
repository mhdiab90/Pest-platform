const HR_RESOURCES = {
  employees: "hr_settings",
  salaryHistory: "hr_settings",
  attendanceRules: "hr_settings",
  salaryRules: "hr_settings",
  kpiRules: "hr_settings",
  payrollAccountingRules: "hr_settings",
  attendance: "hr_attendance",
  leaves: "hr_attendance",
  attendanceImports: "hr_attendance",
  payrollRuns: "hr_payroll"
};
const HR_SCOPE_RESOURCES = {
  hr_settings: ["employees","salaryHistory","attendanceRules","salaryRules","kpiRules","payrollAccountingRules"],
  hr_attendance: ["attendance","leaves","attendanceImports"],
  hr_payroll: ["payrollRuns"],
  hr_payroll_approval: ["payrollRuns"]
};
const PAYROLL_ITEM_TYPES = new Set([
  "perk","bonusDays","bonusHours","projectBonus","extraDays","extraHours",
  "adminDeductionDays","adminDeductionHours","lateDeductionDays","lateDeductionHours",
  "advance","otherDeduction"
]);
const HR_FIELDS = {
  employees: ["code","name","department","jobTitle","hireDate","status","phone","email","nationalId","firstSalary","linkedUserUid","notes"],
  attendanceRules: ["workingDaysPerMonth","shiftStart","shiftEnd","graceMinutes","earlyGraceMinutes"],
  salaryRules: ["perMinuteDeduction","perDayDeduction","overtimeMultiplier","deductPermittedLate","deductPermittedEarlyExit"],
  kpiRules: ["enabled","minimumScore","bonusPercentAt100"],
  payrollAccountingRules: ["salaryExpenseAccountCode","salaryPayableAccountCode","employeeAdvanceAccountCode","deductionsOffsetAccountCode"],
  attendance: ["employeeId","employeeCode","employeeName","date","checkIn","checkOut","status","lateWithPermission","earlyExitWithPermission","permissionNote","notes","source","importBatchId"],
  leaves: ["employeeId","employeeCode","employeeName","type","startDate","endDate","days","paid","status","reason","approvedBy","approvedAt"],
  attendanceImports: ["fileName","importedAt","importedBy","totalRows","insertedRows","duplicateRows","unmatchedRows","invalidRows","mapping"]
};
const HR_LOCKED_PAYROLL_STATES = new Set(["review","hr_approved","finance_pending","finance_returned","finance_rejected","financial_posted"]);
const HR_VISIBLE_PAYROLL_STATES = new Set(["hr_approved","finance_pending","finance_returned","finance_rejected","financial_posted"]);

function hrText(value, max = 240) {
  const result = String(value == null ? "" : value).trim();
  if (result.length > max) throw new Error("HR text field is too long.");
  return result;
}
function hrId(value) {
  const result = String(value == null ? "" : value).trim();
  if (!result || result.length > 120 || /[.#$\[\]\/]/.test(result)) throw new Error("Invalid HR record identifier.");
  return result;
}
function hrNumber(value, label, min = 0, max = 1000000000) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new Error("Invalid " + label + ".");
  return number;
}
function hrRows(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.keys(value).map(id => Object.assign({id}, value[id] || {}));
}
function hrTimeMinutes(value) {
  const match = String(value || "").match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function hrDateDays(start, end) {
  const a = Date.parse(String(start || "") + "T00:00:00Z");
  const b = Date.parse(String(end || start || "") + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86400000) + 1;
}
function hrPeriodBounds(period) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(period || ""))) throw new Error("Choose a valid payroll month.");
  const year = Number(period.slice(0,4)), month = Number(period.slice(5,7));
  return {
    start: period + "-01",
    end: new Date(Date.UTC(year,month,0)).toISOString().slice(0,10),
    days: new Date(Date.UTC(year,month,0)).getUTCDate()
  };
}
function hrMonthOverlapDays(from, to, start, end) {
  const a = Date.parse(String(from || "") + "T00:00:00Z");
  const b = Date.parse(String(to || end || "") + "T00:00:00Z");
  const c = Date.parse(String(start || "") + "T00:00:00Z");
  const d = Date.parse(String(end || "") + "T00:00:00Z");
  if (![a,b,c,d].every(Number.isFinite)) return 0;
  const lo = Math.max(a,c), hi = Math.min(b,d);
  return hi < lo ? 0 : Math.floor((hi-lo)/86400000)+1;
}
function hrSafeObject(input, allowed) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("HR record must be an object.");
  const output = {};
  for (const key of allowed) {
    if (input[key] === undefined) continue;
    const value = input[key];
    if (value && typeof value === "object" && !Array.isArray(value)) throw new Error("Structured HR fields must be saved by their dedicated action.");
    if (Array.isArray(value)) throw new Error("Array HR fields must be saved by their dedicated action.");
    if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) throw new Error("Invalid HR numeric field: " + key + ".");
    if (typeof value === "boolean" || value === null || typeof value === "number") output[key] = value;
    else output[key] = hrText(value, 4000);
  }
  return output;
}
function simpleHash(value) {
  let hash = 2166136261;
  const input = String(value || "");
  for (let i=0;i<input.length;i++) { hash ^= input.charCodeAt(i); hash = Math.imul(hash,16777619); }
  return (hash >>> 0).toString(16);
}
function salaryProfilesForEmployee(employeeId, histories) {
  return (histories || []).filter(row => row.employeeId === employeeId && row.status !== "cancelled")
    .slice().sort((a,b)=>String(a.effectiveFrom||"").localeCompare(String(b.effectiveFrom||"")) || Number(a.createdAt||0)-Number(b.createdAt||0));
}
export function resolveMonthlySalary(employee, period, salaryHistory = []) {
  const bounds = hrPeriodBounds(period);
  const profiles = salaryProfilesForEmployee(String(employee && employee.id || ""), salaryHistory);
  if (profiles.length) {
    let basic = 0, kpi = 0, covered = 0;
    for (let day=1; day<=bounds.days; day++) {
      const date = bounds.start.slice(0,8) + String(day).padStart(2,"0");
      const profile = profiles.filter(item => String(item.effectiveFrom||"") <= date && (!item.effectiveTo || String(item.effectiveTo) >= date)).slice(-1)[0];
      if (!profile) continue;
      basic += Number(profile.basicSalary||0) / bounds.days;
      kpi += Number(profile.kpiAmount||0) / bounds.days;
      covered += 1;
    }
    if (covered !== bounds.days) throw new Error("The approved basic salary/KPI history does not cover the whole payroll month for employee " + String(employee.code||employee.name||employee.id||"") + ".");
    return {basicSalary:Math.round(basic*100)/100,kpiAmount:Math.round(kpi*100)/100,profileIds:[...new Set(profiles.filter(item=>String(item.effectiveFrom||"")<=bounds.end&&(!item.effectiveTo||String(item.effectiveTo)>=bounds.start)).map(item=>item.id))]};
  }
  const monthly = employee && employee.monthlySalaries || {};
  const legacyBasic = monthly[period] ?? employee.basicSalary;
  if (legacyBasic !== undefined && legacyBasic !== null && legacyBasic !== "") {
    return {basicSalary:hrNumber(legacyBasic,"legacy basic salary"),kpiAmount:hrNumber(employee.monthlyKpiScores && employee.monthlyKpiScores[period] || 0,"legacy KPI"),profileIds:[]};
  }
  throw new Error("No effective basic salary/KPI profile covers payroll period " + period + " for employee " + String(employee.code||employee.name||employee.id||"") + ".");
}
function normalizePayrollItems(items) {
  if (!Array.isArray(items)) return [];
  return items.slice(0,150).map((item,index) => {
    if (!item || typeof item !== "object" || !PAYROLL_ITEM_TYPES.has(String(item.type||""))) throw new Error("Invalid payroll earning/deduction line " + (index+1) + ".");
    return {
      id:hrId(item.id || "pli_" + simpleHash(String(index)+"|"+String(item.description||""))),
      type:String(item.type),
      description:hrText(item.description || "",180),
      quantity:hrNumber(item.quantity == null ? 0 : item.quantity,"payroll quantity",0,1000000),
      amount:Math.round(hrNumber(item.amount == null ? 0 : item.amount,"payroll line amount",0,1000000000)*100)/100
    };
  });
}
export function calculateLeaveBalance(employee, leaves, year) {
  const selectedYear = Number(year);
  if (!Number.isInteger(selectedYear) || selectedYear < 1900 || selectedYear > 2200) throw new Error("Invalid leave balance year.");
  const hiredYear = Number(String(employee && employee.hireDate || (selectedYear+"-01-01")).slice(0,4)) || selectedYear;
  let carry = 0;
  const history = [];
  for (let currentYear=hiredYear; currentYear<=selectedYear; currentYear++) {
    const annualUsed = (leaves || []).filter(item => item.employeeId === employee.id && item.status === "approved" && item.type === "annual")
      .reduce((sum,item)=>sum + hrNumber(item.days == null ? hrDateDays(item.startDate,item.endDate) : item.days,"approved annual leave days",0,366) *
        (hrMonthOverlapDays(item.startDate,item.endDate,currentYear+"-01-01",currentYear+"-12-31") /
         Math.max(1,hrDateDays(item.startDate,item.endDate))),0);
    const opening = carry;
    const entitlement = 21;
    const used = Math.round(annualUsed*100)/100;
    const closing = Math.round((opening + entitlement - used)*100)/100;
    history.push({year:currentYear,openingBalance:opening,annualEntitlement:entitlement,usedDays:used,closingBalance:closing});
    carry = closing;
  }
  return history[history.length-1] || {year:selectedYear,openingBalance:0,annualEntitlement:21,usedDays:0,closingBalance:21};
}
function payrollItemSummary(items) {
  const totals = {
    perks:0,bonusDays:0,bonusHours:0,projectBonus:0,extraDays:0,extraHours:0,
    adminDeductionDays:0,adminDeductionHours:0,lateDeductionDays:0,lateDeductionHours:0,
    advances:0,otherDeductions:0
  };
  const keys = {
    perk:"perks",bonusDays:"bonusDays",bonusHours:"bonusHours",projectBonus:"projectBonus",
    extraDays:"extraDays",extraHours:"extraHours",adminDeductionDays:"adminDeductionDays",
    adminDeductionHours:"adminDeductionHours",lateDeductionDays:"lateDeductionDays",
    lateDeductionHours:"lateDeductionHours",advance:"advances",otherDeduction:"otherDeductions"
  };
  (items||[]).forEach(item=>{const key=keys[item.type];if(key)totals[key]=Math.round((totals[key]+Number(item.amount||0))*100)/100;});
  return totals;
}
function finalizePayrollRow(row, lineItems) {
  const items = normalizePayrollItems(lineItems);
  const parts = payrollItemSummary(items);
  const salaryTotal = Math.round((Number(row.basicSalary||0)+Number(row.kpiAmount||0))*100)/100;
  const totalSalary = Math.round((salaryTotal+parts.perks)*100)/100;
  const bonusTotal = parts.bonusDays+parts.bonusHours+parts.projectBonus;
  const overtimeTotal = parts.extraDays+parts.extraHours;
  const manualDeductions = parts.adminDeductionDays+parts.adminDeductionHours+parts.lateDeductionDays+parts.lateDeductionHours+parts.advances+parts.otherDeductions;
  const automaticAdmin = Number(row.absenceDeduction||0)+Number(row.unpaidLeaveDeduction||0);
  const automaticLate = Number(row.lateDeduction||0)+Number(row.earlyExitDeduction||0);
  const grossSalary = Math.round((totalSalary+bonusTotal+overtimeTotal)*100)/100;
  const totalDeductions = Math.round((manualDeductions+automaticAdmin+automaticLate)*100)/100;
  const netSalary = Math.round((grossSalary-totalDeductions)*100)/100;
  if (netSalary < -0.01) throw new Error("Payroll net salary cannot be negative for employee " + String(row.employeeCode||row.employeeName||"") + ".");
  return Object.assign({},row,parts,{lineItems:items,salaryTotal,totalSalary,bonusTotal,overtimeTotal,manualDeductions,automaticAdmin,automaticLate,grossSalary,totalDeductions,netSalary:Math.max(0,netSalary)});
}
export function calculateEmployeePayroll(input) {
  const employee = input.employee || {};
  const attendance = Array.isArray(input.attendance) ? input.attendance : [];
  const leaves = Array.isArray(input.leaves) ? input.leaves : [];
  const rules = input.attendanceRules || {};
  const salaryRules = input.salaryRules || {};
  const period = String(input.period || "");
  const bounds = hrPeriodBounds(period);
  const salary = resolveMonthlySalary(employee,period,input.salaryHistory||[]);
  const workingDays = hrNumber(rules.workingDaysPerMonth,"working days per month",1,31);
  const shiftStart = hrTimeMinutes(rules.shiftStart), shiftEnd = hrTimeMinutes(rules.shiftEnd);
  if (shiftStart === null || shiftEnd === null || shiftEnd <= shiftStart) throw new Error("Attendance shift start/end rules are not configured correctly.");
  const grace = hrNumber(rules.graceMinutes == null ? 0 : rules.graceMinutes,"attendance grace minutes",0,720);
  const earlyGrace = hrNumber(rules.earlyGraceMinutes == null ? 0 : rules.earlyGraceMinutes,"early-exit grace minutes",0,720);
  const perMinute = hrNumber(salaryRules.perMinuteDeduction == null ? 0 : salaryRules.perMinuteDeduction,"late-minute deduction",0,1000000);
  const perDay = hrNumber(salaryRules.perDayDeduction == null ? 0 : salaryRules.perDayDeduction,"absence-day deduction",0,10000000);
  const periodAttendance = attendance.filter(row => String(row.date||"") >= bounds.start && String(row.date||"") <= bounds.end);
  const approvedLeaves = leaves.filter(row => row.status==="approved" && String(row.startDate||"") <= bounds.end && String(row.endDate||row.startDate||"") >= bounds.start);
  const coveredDates = new Set();
  approvedLeaves.forEach(leave=>{
    const start=Date.parse(String(leave.startDate||"")+"T00:00:00Z"),end=Date.parse(String(leave.endDate||leave.startDate||"")+"T00:00:00Z");
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return;
    for(let value=start;value<=end&&value<=start+370*86400000;value+=86400000)coveredDates.add(new Date(value).toISOString().slice(0,10));
  });
  let lateMinutes=0,earlyExitMinutes=0,overtimeMinutes=0;
  const absentDates=new Set();
  periodAttendance.forEach(row=>{
    if(row.status==="absent"){if(row.date&&!coveredDates.has(row.date))absentDates.add(row.date);return;}
    if(row.checkIn&&!row.lateWithPermission){const clock=hrTimeMinutes(row.checkIn);if(clock!==null)lateMinutes+=Math.max(0,clock-shiftStart-grace);}
    if(row.checkOut&&!row.earlyExitWithPermission){const clock=hrTimeMinutes(row.checkOut);if(clock!==null)earlyExitMinutes+=Math.max(0,shiftEnd-clock-earlyGrace);}
    if(row.checkOut){const clock=hrTimeMinutes(row.checkOut);if(clock!==null)overtimeMinutes+=Math.max(0,clock-shiftEnd);}
  });
  let paidLeaveDays=0,unpaidLeaveDays=0;
  approvedLeaves.forEach(leave=>{
    const days=hrNumber(leave.days==null?hrDateDays(leave.startDate,leave.endDate):leave.days,"leave days",0,366);
    const overlap=hrMonthOverlapDays(leave.startDate,leave.endDate,bounds.start,bounds.end);
    const total= Math.max(1,hrDateDays(leave.startDate,leave.endDate));
    const inMonth=Math.min(days,days*overlap/total);
    if(leave.type==="annual"||leave.type==="sick_paid"||leave.type==="official"||leave.paid===true)paidLeaveDays+=inMonth;
    else unpaidLeaveDays+=inMonth;
  });
  const dailyRate=salary.basicSalary/workingDays;
  const hourlyRate=dailyRate/((shiftEnd-shiftStart)/60);
  const lateDeduction=lateMinutes*perMinute;
  const earlyExitDeduction=earlyExitMinutes*perMinute;
  const absenceDeduction=absentDates.size*(perDay>0?perDay:dailyRate);
  const unpaidLeaveDeduction=unpaidLeaveDays*dailyRate;
  const row={
    employeeId:String(employee.id||""),employeeCode:String(employee.code||""),employeeName:String(employee.name||""),
    jobTitle:String(employee.jobTitle||""),hireDate:String(employee.hireDate||""),firstSalary:hrNumber(employee.firstSalary||0,"first salary",0,100000000),
    salaryProfileIds:salary.profileIds,basicSalary:salary.basicSalary,kpiAmount:salary.kpiAmount,
    lateMinutes,lateHours:Math.round((lateMinutes/60)*100)/100,lateDeduction:Math.round(lateDeduction*100)/100,
    earlyExitMinutes,earlyExitDeduction:Math.round(earlyExitDeduction*100)/100,
    absentDays:absentDates.size,absenceDeduction:Math.round(absenceDeduction*100)/100,
    paidLeaveDays:Math.round(paidLeaveDays*100)/100,unpaidLeaveDays:Math.round(unpaidLeaveDays*100)/100,
    unpaidLeaveDeduction:Math.round(unpaidLeaveDeduction*100)/100,
    overtimeMinutes,attendanceRecords:periodAttendance.length
  };
  return finalizePayrollRow(row,input.lineItems||[]);
}
export function normalizeAttendanceImportRows(rows, employees, mapping) {
  const list=Array.isArray(rows)?rows:[], employeeList=Array.isArray(employees)?employees:[], columns=mapping||{};
  const byCode=new Map(employeeList.map(item=>[String(item.code||"").trim().toLowerCase(),item]));
  const byName=new Map(employeeList.map(item=>[String(item.name||"").trim().toLowerCase(),item]));
  const records=[],unmatched=[],invalid=[];
  list.slice(0,5000).forEach((row,index)=>{
    const get=key=>columns[key]?row[columns[key]]:"";
    const code=String(get("employeeCode")||"").trim(),name=String(get("employeeName")||"").trim();
    const employee=(code&&byCode.get(code.toLowerCase()))||(name&&byName.get(name.toLowerCase()));
    const date=String(get("date")||"").slice(0,10);
    if(!employee){unmatched.push({row:index+2,employeeCode:code,employeeName:name});return;}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+"T00:00:00Z"))){invalid.push({row:index+2,reason:"Invalid attendance date"});return;}
    records.push({employeeId:String(employee.id||""),employeeCode:String(employee.code||code),employeeName:String(employee.name||name),date,checkIn:String(get("checkIn")||"").trim(),checkOut:String(get("checkOut")||"").trim(),status:"present",source:"machine"});
  });
  return {records,unmatched,invalid};
}
export async function handleHrSalariesRequest(context) {
  const {body,profile,hasPermission,requirePermission,readResource,writeResource,deleteResource,patchResource,readRoot,writeRoot,patchRoot,claims} = context;
  const action=hrText(body&&body.action,48),resource=hrText(body&&body.resource,48),scope=HR_RESOURCES[resource];
  const check=(area,permission)=>requirePermission(profile,area,permission);
  const read=async name=>readResource(name)||{};
  const save=async(name,id,value)=>writeResource(name,id,value);
  const rootRead=async path=>readRoot?readRoot(path):null;
  const now=Date.now(),uid=String(claims&&claims.sub||"");
  const canSeePayrollOthers=hasPermission(profile,"hr_reports","viewOthers");
  const makeLinkedUsers=async()=>{
    const source=(await rootRead("users"))||{};
    return Object.entries(source).map(([key,user])=>({uid:key,fullName:String(user&&user.fullName||""),username:String(user&&user.username||""),email:String(user&&user.email||""),status:String(user&&user.status||"")}))
      .filter(user=>user.uid&&user.status!=="inactive");
  };
  const payrollSummary=rows=>{
    const employeeCount=rows.length;
    const grossTotal=Math.round(rows.reduce((sum,row)=>sum+Number(row.grossSalary||0),0)*100)/100;
    const deductionsTotal=Math.round(rows.reduce((sum,row)=>sum+Number(row.totalDeductions||0),0)*100)/100;
    const netTotal=Math.round(rows.reduce((sum,row)=>sum+Number(row.netSalary||0),0)*100)/100;
    return {employeeCount,grossTotal,deductionsTotal,netTotal};
  };
  const saveRun=async run=>save("payrollRuns",run.id,run);

  if(action==="bootstrap"){
    const output={};
    for(const [area,names] of Object.entries(HR_SCOPE_RESOURCES)){
      if(!hasPermission(profile,area,"view"))continue;
      for(const name of names)output[name]=await read(name);
    }
    if(hasPermission(profile,"hr_settings","view")){
      output.linkedUsers=await makeLinkedUsers();
      output.chartOfAccounts=(await rootRead("financial/chartOfAccounts"))||{};
    }
    return {success:true,resources:output};
  }
  if(action==="save"){
    if(!scope)throw new Error("Unknown HR resource.");
    const incoming=body.record||{};
    const id=incoming.id?hrId(incoming.id):"hr_"+crypto.randomUUID().replace(/-/g,"");
    const existing=incoming.id?await read(resource).then(value=>value&&value[id]):null;
    check(scope,existing?"edit":"add");
    const record=hrSafeObject(incoming,HR_FIELDS[resource]||[]);
    record.id=id;record.updatedAt=now;record.updatedBy=uid;
    if(!existing){record.createdAt=now;record.createdBy=uid;}
    else{record.createdAt=existing.createdAt||now;record.createdBy=existing.createdBy||uid;}
    if(resource==="employees"){
      record.code=hrText(record.code,80);record.name=hrText(record.name,180);
      if(!record.code||!record.name)throw new Error("Employee code and name are required.");
      const employees=hrRows(await read("employees"));
      if(employees.some(item=>item.id!==id&&String(item.code||"").toLowerCase()===record.code.toLowerCase()))throw new Error("Employee code already exists.");
      if(record.linkedUserUid){
        record.linkedUserUid=hrId(record.linkedUserUid);
        const linked=await rootRead("users/"+record.linkedUserUid);
        if(!linked||linked.status==="inactive")throw new Error("The selected linked user is not active.");
        if(employees.some(item=>item.id!==id&&item.linkedUserUid===record.linkedUserUid))throw new Error("This application user is already linked to another employee.");
      }else record.linkedUserUid="";
      record.status=record.status==="inactive"?"inactive":"active";
      if(record.hireDate&&!/^\d{4}-\d{2}-\d{2}$/.test(record.hireDate))throw new Error("Invalid employee hire date.");
      record.firstSalary=hrNumber(record.firstSalary||0,"first salary",0,100000000);
    }
    if(resource==="attendance"){
      if(!record.employeeId||!record.date||!Number.isFinite(Date.parse(record.date+"T00:00:00Z")))throw new Error("Attendance employee and date are required.");
      const duplicate=hrRows(await read(resource)).find(item=>item.id!==id&&item.employeeId===record.employeeId&&item.date===record.date);
      if(duplicate)throw new Error("An attendance record already exists for this employee and date.");
      if(!["present","absent"].includes(record.status||"present"))throw new Error("Invalid attendance status.");
      if(record.checkIn&&hrTimeMinutes(record.checkIn)===null)throw new Error("Invalid check-in time.");
      if(record.checkOut&&hrTimeMinutes(record.checkOut)===null)throw new Error("Invalid check-out time.");
    }
    if(resource==="attendanceRules"){
      if(hrTimeMinutes(record.shiftStart)===null||hrTimeMinutes(record.shiftEnd)===null||hrTimeMinutes(record.shiftEnd)<=hrTimeMinutes(record.shiftStart))throw new Error("Configure a valid attendance shift.");
      hrNumber(record.workingDaysPerMonth,"working days per month",1,31);
      hrNumber(record.graceMinutes==null?0:record.graceMinutes,"grace minutes",0,720);
      hrNumber(record.earlyGraceMinutes==null?0:record.earlyGraceMinutes,"early grace minutes",0,720);
    }
    if(resource==="salaryRules"){
      hrNumber(record.perMinuteDeduction==null?0:record.perMinuteDeduction,"per-minute deduction",0,1000000);
      hrNumber(record.perDayDeduction==null?0:record.perDayDeduction,"per-day deduction",0,10000000);
      hrNumber(record.overtimeMultiplier==null?0:record.overtimeMultiplier,"overtime multiplier",0,10);
    }
    if(resource==="kpiRules"){
      if(typeof record.enabled!=="boolean")throw new Error("Choose whether KPI bonuses are enabled.");
      hrNumber(record.minimumScore,"minimum KPI score",0,100);
      hrNumber(record.bonusPercentAt100,"KPI bonus percentage",0,300);
    }
    if(resource==="leaves"){
      if(!record.employeeId||!record.startDate||!record.endDate||!hrDateDays(record.startDate,record.endDate))throw new Error("Choose a valid employee and leave date range.");
      if(record.status!=="approved")record.status="pending";
      if(record.type!=="annual")record.paid=!!record.paid;
      record.days=hrNumber(record.days||hrDateDays(record.startDate,record.endDate),"leave days",0.5,366);
    }
    await save(resource,id,record);
    return {success:true,record};
  }
  if(action==="saveSalaryProfile"){
    if (!hasPermission(profile,"hr_settings","add") && !hasPermission(profile,"hr_settings","edit")) throw new Error("Permission denied: hr_settings.add.");
    const employeeId=hrId(body.employeeId),effectiveFrom=hrText(body.effectiveFrom,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)||!Number.isFinite(Date.parse(effectiveFrom+"T00:00:00Z")))throw new Error("Choose a valid salary effective date.");
    const employee=(await read("employees"))[employeeId];
    if(!employee)throw new Error("Employee was not found.");
    const basicSalary=hrNumber(body.basicSalary,"basic salary",0,100000000),kpiAmount=hrNumber(body.kpiAmount||0,"KPI amount",0,100000000);
    const profiles=salaryProfilesForEmployee(employeeId,hrRows(await read("salaryHistory")));
    if(profiles.some(item=>item.effectiveFrom===effectiveFrom))throw new Error("A salary profile already exists for this effective date.");
    const latest=profiles[profiles.length-1];
    if(latest&&effectiveFrom<=String(latest.effectiveFrom||""))throw new Error("Salary changes must be entered in effective-date order.");
    const allRuns=hrRows(await read("payrollRuns"));
    if(allRuns.some(run=>HR_LOCKED_PAYROLL_STATES.has(run.status)&&String(run.periodEnd||hrPeriodBounds(run.period).end)>=effectiveFrom)){
      throw new Error("A payroll month overlapping this salary change is already in review or approved. Do not rewrite approved payroll history.");
    }
    if(latest){
      const closed=Object.assign({},latest,{effectiveTo:new Date(Date.parse(effectiveFrom+"T00:00:00Z")-86400000).toISOString().slice(0,10),updatedAt:now,updatedBy:uid});
      await save("salaryHistory",latest.id,closed);
    }
    const id="sal_"+simpleHash(employeeId+"|"+effectiveFrom);
    const record={id,employeeId,employeeCode:employee.code,employeeName:employee.name,effectiveFrom,effectiveTo:"",basicSalary,kpiAmount,status:"approved",reason:hrText(body.reason||"Salary revision",500),createdAt:now,createdBy:uid,approvedAt:now,approvedBy:uid};
    await save("salaryHistory",id,record);
    return {success:true,record,previousProfileClosed:Boolean(latest)};
  }
  if(action==="savePayrollAccountingRules"){
    check("hr_settings","edit");
    const accountCodes={
      salaryExpenseAccountCode:hrId(body.salaryExpenseAccountCode),
      salaryPayableAccountCode:hrId(body.salaryPayableAccountCode),
      employeeAdvanceAccountCode:hrId(body.employeeAdvanceAccountCode||"1230"),
      deductionsOffsetAccountCode:hrId(body.deductionsOffsetAccountCode)
    };
    const chart=(await rootRead("financial/chartOfAccounts"))||{};
    const expense=chart[accountCodes.salaryExpenseAccountCode],payable=chart[accountCodes.salaryPayableAccountCode],
      advances=chart[accountCodes.employeeAdvanceAccountCode],offset=chart[accountCodes.deductionsOffsetAccountCode];
    if(!expense||expense.isGroup||expense.active===false||expense.type!=="expense")throw new Error("Choose an active posting expense account for salaries.");
    if(!payable||payable.isGroup||payable.active===false||payable.type!=="liability")throw new Error("Choose an active liability account for net salaries payable.");
    if(!advances||advances.isGroup||advances.active===false||advances.subledgerType!=="employeeAdvance")throw new Error("Choose the employee-advance control account with employeeAdvance analytical type.");
    if(!offset||offset.isGroup||offset.active===false||offset.nature!=="credit"||offset.subledgerType)throw new Error("Choose an active credit-nature account without an analytical subledger for other payroll deductions.");
    const record=Object.assign({id:"current",updatedAt:now,updatedBy:uid},accountCodes);
    await save("payrollAccountingRules","current",record);
    return {success:true,record};
  }
  if(action==="delete"){
    if(!scope)throw new Error("Unknown HR resource.");
    check(scope,"delete");
    const id=hrId(body.id),current=await read(resource).then(value=>value&&value[id]);
    if(!current)throw new Error("HR record was not found.");
    if(resource==="payrollRuns"&&HR_VISIBLE_PAYROLL_STATES.has(current.status))throw new Error("An approved payroll run cannot be deleted.");
    if(resource==="employees"){
      const [attendanceData,leaveData,payrollData,historyData]=await Promise.all([read("attendance"),read("leaves"),read("payrollRuns"),read("salaryHistory")]);
      const used=hrRows(attendanceData).some(item=>item.employeeId===id)||hrRows(leaveData).some(item=>item.employeeId===id)||hrRows(historyData).some(item=>item.employeeId===id)||hrRows(payrollData).some(run=>Array.isArray(run.rows)&&run.rows.some(row=>row.employeeId===id));
      if(used)throw new Error("This employee has HR history. Set the employee to inactive instead of deleting the record.");
    }
    await deleteResource(resource,id);
    return {success:true,deletedId:id};
  }
  if(action==="approveLeave"){
    check("hr_attendance","approve");
    const id=hrId(body.id),leave=await read("leaves").then(value=>value&&value[id]);
    if(!leave)throw new Error("Leave request was not found.");
    if(leave.status==="approved")return {success:true,record:leave,alreadyApproved:true};
    const updated=Object.assign({},leave,{status:"approved",approvedBy:uid,approvedAt:now,updatedAt:now});
    await save("leaves",id,updated);
    return {success:true,record:updated};
  }
  if(action==="importAttendance"){
    check("hr_attendance","add");
    const employees=hrRows(await read("employees")),normalized=normalizeAttendanceImportRows(body.rows,employees,body.mapping),existing=await read("attendance");
    const updates={},seen=new Set(),existingRows=hrRows(existing);let duplicates=0;
    normalized.records.forEach(row=>{
      const signature=row.employeeId+"|"+row.date;
      if(seen.has(signature)||existingRows.some(item=>item.employeeId===row.employeeId&&item.date===row.date)){duplicates+=1;return;}
      seen.add(signature);const id="att_"+simpleHash(signature);
      if(existing&&existing[id]){duplicates+=1;return;}
      row.id=id;row.createdAt=now;row.createdBy=uid;row.importBatchId="imp_"+simpleHash(String(body.fileName||"")+"|"+now);updates[id]=row;
    });
    const insertedRows=Object.keys(updates).length;
    if(insertedRows)await patchResource("attendance",updates);
    const batchId="imp_"+simpleHash(String(body.fileName||"")+"|"+now);
    const batch={id:batchId,fileName:hrText(body.fileName||"attendance-import.xlsx",180),importedAt:now,importedBy:uid,totalRows:Array.isArray(body.rows)?Math.min(body.rows.length,5000):0,insertedRows,duplicateRows:duplicates,unmatchedRows:normalized.unmatched.length,invalidRows:normalized.invalid.length,mapping:body.mapping||{}};
    await save("attendanceImports",batchId,batch);
    return {success:true,batch,unmatched:normalized.unmatched.slice(0,100),invalid:normalized.invalid.slice(0,100)};
  }
  if(action==="calculatePayroll"){
    check("hr_payroll","add");
    const period=hrText(body.period,7),bounds=hrPeriodBounds(period);
    const existingRun=hrRows(await read("payrollRuns")).find(run=>run.period===period);
    if(existingRun&&HR_VISIBLE_PAYROLL_STATES.has(existingRun.status))throw new Error("This payroll period is already approved.");
    const [employeesData,attendanceData,leavesData,historyData,attendanceRuleData,salaryRuleData]=await Promise.all([
      read("employees"),read("attendance"),read("leaves"),read("salaryHistory"),read("attendanceRules"),read("salaryRules")
    ]);
    const attendanceRules=attendanceRuleData&&attendanceRuleData.current,salaryRules=salaryRuleData&&salaryRuleData.current;
    if(!attendanceRules||!salaryRules)throw new Error("Complete attendance and salary deduction rules before calculating payroll.");
    const employees=hrRows(employeesData).filter(item=>item.status!=="inactive");
    if(!employees.length)throw new Error("Add at least one active employee before calculating payroll.");
    const attendance=hrRows(attendanceData),leaves=hrRows(leavesData),history=hrRows(historyData);
    const existingRows=new Map((existingRun&&existingRun.rows||[]).map(row=>[row.employeeId,row]));
    const rows=employees.map(employee=>{
      const previous=existingRows.get(employee.id)||{};
      return calculateEmployeePayroll({
        employee,period,salaryHistory:history.filter(item=>item.employeeId===employee.id),
        attendance:attendance.filter(item=>item.employeeId===employee.id||item.employeeCode===employee.code),
        leaves:leaves.filter(item=>item.employeeId===employee.id||item.employeeCode===employee.code),
        attendanceRules,salaryRules,lineItems:previous.lineItems||[]
      });
    });
    const totals=(rows=>({employeeCount:rows.length,grossTotal:Math.round(rows.reduce((sum,row)=>sum+Number(row.grossSalary||0),0)*100)/100,deductionsTotal:Math.round(rows.reduce((sum,row)=>sum+Number(row.totalDeductions||0),0)*100)/100,netTotal:Math.round(rows.reduce((sum,row)=>sum+Number(row.netSalary||0),0)*100)/100}))(rows);
    const id=existingRun&&existingRun.id||"pay_"+period.replace("-","");
    const run=Object.assign({},existingRun||{},{
      id,period,periodStart:bounds.start,periodEnd:bounds.end,status:"draft",calculatedAt:now,calculatedBy:uid,
      rows,...totals,warnings:[],draftSavedAt:now,draftSavedBy:uid
    });
    await saveRun(run);
    return {success:true,run};
  }
  if(action==="savePayrollDraft"){
    if(!hasPermission(profile,"hr_payroll","edit")&&!hasPermission(profile,"hr_payroll","add"))throw new Error("Permission denied: hr_payroll.edit.");
    const id=hrId(body.id),run=await read("payrollRuns").then(value=>value&&value[id]);
    if(!run)throw new Error("Payroll run was not found.");
    if(!["draft","returned"].includes(run.status))throw new Error("Only a draft or returned payroll can be edited.");
    const submitted=Array.isArray(body.rows)?body.rows:[];
    const byId=new Map((run.rows||[]).map(row=>[row.employeeId,row]));
    const rows=submitted.map(item=>{
      const existing=byId.get(hrId(item.employeeId));
      if(!existing)throw new Error("Payroll row employee does not belong to this period.");
      return finalizePayrollRow(existing,item.lineItems||[]);
    });
    if(rows.length!==byId.size)throw new Error("Payroll must include every employee in the period.");
    const totals=payrollSummary(rows);
    const updated=Object.assign({},run,{rows,...totals,status:"draft",draftSavedAt:now,draftSavedBy:uid,reviewNote:"",returnedAt:run.returnedAt||null});
    await saveRun(updated);
    return {success:true,run:updated};
  }
  if(action==="submitPayroll"){
    if(!hasPermission(profile,"hr_payroll","add")&&!hasPermission(profile,"hr_payroll","edit"))throw new Error("Permission denied: hr_payroll.add.");
    const id=hrId(body.id),run=await read("payrollRuns").then(value=>value&&value[id]);
    if(!run)throw new Error("Payroll run was not found.");
    if(!["draft","returned"].includes(run.status))throw new Error("Only a draft or returned payroll can be submitted for HR approval.");
    if(!Array.isArray(run.rows)||!run.rows.length)throw new Error("Payroll has no employee rows.");
    const updated=Object.assign({},run,{status:"review",submittedAt:now,submittedBy:uid,reviewNote:"",approvalHistory:[...(run.approvalHistory||[]),{action:"submitted",at:now,by:uid}]});
    await saveRun(updated);
    return {success:true,run:updated};
  }
  if(action==="returnPayroll"){
    check("hr_payroll_approval","approve");
    const id=hrId(body.id),run=await read("payrollRuns").then(value=>value&&value[id]);
    if(!run||run.status!=="review")throw new Error("Only a payroll run awaiting HR approval can be returned.");
    const note=hrText(body.note,2000);
    if(!note)throw new Error("Enter the reviewer's correction notes before returning payroll.");
    const updated=Object.assign({},run,{status:"returned",reviewNote:note,returnedAt:now,returnedBy:uid,approvalHistory:[...(run.approvalHistory||[]),{action:"returned",at:now,by:uid,note}]});
    await saveRun(updated);
    return {success:true,run:updated};
  }
  if(action==="approvePayroll"){
    check("hr_payroll_approval","approve");
    const id=hrId(body.id),run=await read("payrollRuns").then(value=>value&&value[id]);
    if(!run)throw new Error("Payroll run was not found.");
    if(run.status==="hr_approved")return {success:true,run,alreadyApproved:true};
    if(run.status!=="review")throw new Error("Only a payroll run in HR review can be approved.");
    const approvalNote=hrText(body.note||"",2000);
    const updated=Object.assign({},run,{status:"hr_approved",hrApprovedAt:now,hrApprovedBy:uid,hrApprovalNote:approvalNote,ledgerPosted:false,reviewNote:"",approvalHistory:[...(run.approvalHistory||[]),{action:"hr_approved",at:now,by:uid,note:approvalNote}]});
    await saveRun(updated);
    return {success:true,run:updated,ledgerPosted:false};
  }
  if(action==="employeeReports"){
    check("hr_reports","view");
    const [employeesData,leavesData,payrollData]=await Promise.all([read("employees"),read("leaves"),read("payrollRuns")]);
    const employees=hrRows(employeesData),leaves=hrRows(leavesData),runs=hrRows(payrollData).filter(run=>HR_VISIBLE_PAYROLL_STATES.has(run.status));
    let selected=employees;
    if(!canSeePayrollOthers){
      const own=employees.filter(employee=>String(employee.linkedUserUid||"")===uid);
      if(own.length!==1)throw new Error(own.length?"More than one employee is linked to this login. Contact HR.":"No employee profile is linked to this login.");
      selected=own;
    }else if(body.employeeId){
      const employeeId=hrId(body.employeeId);
      selected=employees.filter(employee=>employee.id===employeeId);
    }
    const records=selected.map(employee=>({
      employee:{id:employee.id,code:employee.code,name:employee.name,jobTitle:employee.jobTitle,hireDate:employee.hireDate,firstSalary:employee.firstSalary},
      payrolls:runs.map(run=>{
        const ownRows=(run.rows||[]).filter(row=>row.employeeId===employee.id);
        if(!ownRows.length)return null;
        if(canSeePayrollOthers)return Object.assign({},run,{rows:ownRows});
        return {
          id:run.id,period:run.period,periodStart:run.periodStart,periodEnd:run.periodEnd,status:run.status,
          hrApprovedAt:run.hrApprovedAt||0,financialStatus:run.financialStatus||"",
          financialPostedAt:run.financialPostedAt||0,rows:ownRows
        };
      }).filter(Boolean),
      leaves:leaves.filter(leave=>leave.employeeId===employee.id),
      leaveBalance:calculateLeaveBalance(employee,leaves,Number(body.year)||new Date(now).getFullYear())
    }));
    return {success:true,records,year:Number(body.year)||new Date(now).getFullYear(),selfOnly:!canSeePayrollOthers};
  }
  throw new Error("Unknown HR action.");
}
