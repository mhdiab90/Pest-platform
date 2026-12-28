const HR_RESOURCES = {
  employees: "hr_settings",
  salaryHistory: "hr_settings",
  attendanceRules: "hr_settings",
  salaryRules: "hr_settings",
  kpiRules: "hr_settings",
  attendance: "hr_attendance",
  leaves: "hr_attendance",
  attendanceImports: "hr_attendance",
  payrollRuns: "hr_payroll"
};

const HR_FIELDS = {
  employees: ["code","name","department","jobTitle","hireDate","status","phone","email","nationalId","monthlySalaries","monthlyKpiScores","fixedAllowances","fixedDeductions","notes"],
  salaryHistory: ["employeeId","employeeCode","effectiveFrom","effectiveTo","basicSalary","reason"],
  attendanceRules: ["workingDaysPerMonth","shiftStart","shiftEnd","graceMinutes","earlyGraceMinutes","calculateAbsenceFromCalendar"],
  salaryRules: ["perMinuteDeduction","perDayDeduction","overtimeMultiplier","deductPermittedLate","deductPermittedEarlyExit"],
  kpiRules: ["enabled","minimumScore","bonusPercentAt100"],
  attendance: ["employeeId","employeeCode","employeeName","date","checkIn","checkOut","status","lateWithPermission","earlyExitWithPermission","permissionNote","notes","source","importBatchId"],
  leaves: ["employeeId","employeeCode","employeeName","type","startDate","endDate","days","paid","status","reason","approvedBy","approvedAt"],
  attendanceImports: ["fileName","importedAt","importedBy","totalRows","insertedRows","duplicateRows","unmatchedRows","invalidRows","mapping"],
  payrollRuns: ["period","status","calculatedAt","calculatedBy","approvedAt","approvedBy","employeeCount","grossTotal","deductionsTotal","netTotal","rows","warnings"]
};

const HR_SCOPE_RESOURCES = {
  hr_settings: ["employees","salaryHistory","attendanceRules","salaryRules","kpiRules"],
  hr_attendance: ["attendance","leaves","attendanceImports"],
  hr_payroll: ["payrollRuns"]
};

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
export function resolveMonthlySalary(employee, period) {
  const monthly = employee && employee.monthlySalaries || {};
  const key = String(period || "");
  const month = key.slice(5, 7);
  const year = key.slice(0, 4);
  const candidates = [monthly[key], monthly[year + "-" + month], monthly[month], monthly[String(Number(month))]];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && candidate !== "") {
      const value = Number(candidate);
      return Number.isFinite(value) && value >= 0 ? value : null;
    }
  }
  const base = Number(employee && employee.basicSalary);
  return Number.isFinite(base) && base >= 0 && base > 0 ? base : null;
}
export function calculateEmployeePayroll(input) {
  const employee = input.employee || {};
  const attendance = Array.isArray(input.attendance) ? input.attendance : [];
  const leaves = Array.isArray(input.leaves) ? input.leaves : [];
  const rules = input.attendanceRules || {};
  const salaryRules = input.salaryRules || {};
  const kpiRules = input.kpiRules || {};
  const period = String(input.period || "");
  const base = resolveMonthlySalary(employee, period);
  if (base === null) throw new Error("Missing monthly basic salary for employee " + String(employee.code || employee.name || employee.id || "") + ".");
  const workingDays = hrNumber(rules.workingDaysPerMonth, "working days per month", 1, 31);
  const shiftStart = hrTimeMinutes(rules.shiftStart);
  const shiftEnd = hrTimeMinutes(rules.shiftEnd);
  if (shiftStart === null || shiftEnd === null || shiftEnd <= shiftStart) throw new Error("Attendance shift start/end rules are not configured correctly.");
  const grace = hrNumber(rules.graceMinutes == null ? 0 : rules.graceMinutes, "attendance grace minutes", 0, 720);
  const earlyGrace = hrNumber(rules.earlyGraceMinutes == null ? 0 : rules.earlyGraceMinutes, "early-exit grace minutes", 0, 720);
  const perMinute = hrNumber(salaryRules.perMinuteDeduction == null ? 0 : salaryRules.perMinuteDeduction, "late-minute deduction", 0, 1000000);
  const perDay = hrNumber(salaryRules.perDayDeduction == null ? 0 : salaryRules.perDayDeduction, "absence-day deduction", 0, 10000000);
  const overtimeMultiplier = hrNumber(salaryRules.overtimeMultiplier == null ? 0 : salaryRules.overtimeMultiplier, "overtime multiplier", 0, 10);
  const periodAttendance = attendance.filter(row => String(row.date || "").slice(0, 7) === period);
  const monthStart = Date.parse(period + "-01T00:00:00Z");
  const monthEnd = Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0);
  const approvedLeaves = leaves.filter(row => row.status === "approved" && Date.parse(String(row.startDate || "") + "T00:00:00Z") <= monthEnd && Date.parse(String(row.endDate || row.startDate || "") + "T00:00:00Z") >= monthStart);
  const coveredDates = new Set();
  approvedLeaves.forEach(leave => {
    const start = Date.parse(String(leave.startDate || "") + "T00:00:00Z");
    const end = Date.parse(String(leave.endDate || leave.startDate || "") + "T00:00:00Z");
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
    for (let date = start; date <= end && date <= start + 31 * 86400000; date += 86400000) coveredDates.add(new Date(date).toISOString().slice(0, 10));
  });
  let lateMinutes = 0, earlyExitMinutes = 0, overtimeMinutes = 0;
  const absentDates = new Set();
  periodAttendance.forEach(row => {
    if (row.status === "absent") {
      if (row.date && !coveredDates.has(row.date)) absentDates.add(row.date);
      return;
    }
    if (row.checkIn && !row.lateWithPermission) {
      const clock = hrTimeMinutes(row.checkIn);
      if (clock !== null) lateMinutes += Math.max(0, clock - shiftStart - grace);
    }
    if (row.checkOut && !row.earlyExitWithPermission) {
      const clock = hrTimeMinutes(row.checkOut);
      if (clock !== null) earlyExitMinutes += Math.max(0, shiftEnd - clock - earlyGrace);
    }
    if (row.checkOut) {
      const clock = hrTimeMinutes(row.checkOut);
      if (clock !== null) overtimeMinutes += Math.max(0, clock - shiftEnd);
    }
  });
  let paidLeaveDays = 0, unpaidLeaveDays = 0;
  approvedLeaves.forEach(leave => {
    const start = Date.parse(String(leave.startDate || "") + "T00:00:00Z");
    const end = Date.parse(String(leave.endDate || leave.startDate || "") + "T00:00:00Z");
    const overlapStart = Math.max(start, monthStart);
    const overlapEnd = Math.min(end, monthEnd);
    const daysInPeriod = Number.isFinite(overlapStart) && Number.isFinite(overlapEnd) && overlapEnd >= overlapStart
      ? Math.floor((overlapEnd - overlapStart) / 86400000) + 1 : 0;
    const totalDays = hrDateDays(leave.startDate, leave.endDate);
    const declaredDays = Number(leave.days);
    const days = Math.max(0, Math.min(daysInPeriod, Number.isFinite(declaredDays) && declaredDays > 0 && declaredDays <= totalDays ? declaredDays : daysInPeriod));
    if (leave.paid === true || leave.type === "annual" || leave.type === "sick_paid" || leave.type === "official") paidLeaveDays += days;
    else unpaidLeaveDays += days;
  });
  const dailyRate = base / workingDays;
  const hourlyRate = dailyRate / ((shiftEnd - shiftStart) / 60);
  const lateDeduction = lateMinutes * perMinute;
  const earlyExitDeduction = earlyExitMinutes * perMinute;
  const absenceDeduction = absentDates.size * (perDay > 0 ? perDay : dailyRate);
  const unpaidLeaveDeduction = unpaidLeaveDays * dailyRate;
  const overtimeAmount = overtimeMinutes / 60 * hourlyRate * overtimeMultiplier;
  const allowances = hrNumber(employee.fixedAllowances == null ? 0 : employee.fixedAllowances, "employee allowances", 0, 100000000);
  const otherDeductions = hrNumber(employee.fixedDeductions == null ? 0 : employee.fixedDeductions, "employee deductions", 0, 100000000);
  const scoreMap = employee.monthlyKpiScores || {};
  const kpiScore = hrNumber(scoreMap[period] == null ? 0 : scoreMap[period], "KPI score", 0, 100);
  const minimumScore = hrNumber(kpiRules.minimumScore == null ? 100 : kpiRules.minimumScore, "minimum KPI score", 0, 100);
  const kpiPercent = hrNumber(kpiRules.bonusPercentAt100 == null ? 0 : kpiRules.bonusPercentAt100, "KPI bonus rate", 0, 300);
  const kpiBonus = kpiRules.enabled === true && kpiScore >= minimumScore ? base * (kpiScore / 100) * (kpiPercent / 100) : 0;
  const additions = allowances + overtimeAmount + kpiBonus;
  const deductions = lateDeduction + earlyExitDeduction + absenceDeduction + unpaidLeaveDeduction + otherDeductions;
  return {
    employeeId: String(employee.id || ""),
    employeeCode: String(employee.code || ""),
    employeeName: String(employee.name || ""),
    basicSalary: base,
    allowances,
    overtimeMinutes,
    overtimeAmount,
    kpiScore,
    kpiBonus,
    lateMinutes,
    lateDeduction,
    earlyExitMinutes,
    earlyExitDeduction,
    absentDays: absentDates.size,
    absenceDeduction,
    paidLeaveDays,
    unpaidLeaveDays,
    unpaidLeaveDeduction,
    otherDeductions,
    grossSalary: base + additions,
    totalDeductions: deductions,
    netSalary: base + additions - deductions
  };
}
export function normalizeAttendanceImportRows(rows, employees, mapping) {
  const list = Array.isArray(rows) ? rows : [];
  const employeeList = Array.isArray(employees) ? employees : [];
  const columns = mapping || {};
  const byCode = new Map(employeeList.map(item => [String(item.code || "").trim().toLowerCase(), item]));
  const byName = new Map(employeeList.map(item => [String(item.name || "").trim().toLowerCase(), item]));
  const records = [], unmatched = [], invalid = [];
  list.slice(0, 5000).forEach((row, index) => {
    const get = key => columns[key] ? row[columns[key]] : "";
    const code = String(get("employeeCode") || "").trim();
    const name = String(get("employeeName") || "").trim();
    const employee = (code && byCode.get(code.toLowerCase())) || (name && byName.get(name.toLowerCase()));
    const date = String(get("date") || "").slice(0, 10);
    if (!employee) { unmatched.push({row:index + 2,employeeCode:code,employeeName:name}); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { invalid.push({row:index + 2,reason:"Invalid attendance date"}); return; }
    records.push({
      employeeId:String(employee.id || ""),
      employeeCode:String(employee.code || code),
      employeeName:String(employee.name || name),
      date,
      checkIn:String(get("checkIn") || "").trim(),
      checkOut:String(get("checkOut") || "").trim(),
      status:"present",
      source:"machine"
    });
  });
  return {records,unmatched,invalid};
}
function hrSafeObject(input, allowed) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("HR record must be an object.");
  const output = {};
  for (const key of allowed) {
    if (input[key] === undefined) continue;
    const value = input[key];
    if (key === "monthlySalaries" || key === "monthlyKpiScores" || key === "mapping" || key === "rows" || key === "warnings") {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid HR structured field: " + key + ".");
      output[key] = value;
    } else if (typeof value === "number") {
      if (!Number.isFinite(value) || value < 0) throw new Error("Invalid HR numeric field: " + key + ".");
      output[key] = value;
    } else if (typeof value === "boolean" || value === null) output[key] = value;
    else output[key] = hrText(value, 4000);
  }
  return output;
}
export async function handleHrSalariesRequest(context) {
  const {body,profile,hasPermission,requirePermission,readResource,writeResource,deleteResource,patchResource,claims} = context;
  const action = hrText(body && body.action, 40);
  const resource = hrText(body && body.resource, 40);
  const scope = HR_RESOURCES[resource];
  const check = (area, permission) => requirePermission(profile, area, permission);
  const read = async name => readResource(name) || {};
  const save = async (name,id,value) => writeResource(name,id,value);
  const now = Date.now();

  if (action === "bootstrap") {
    const output = {};
    for (const [area, names] of Object.entries(HR_SCOPE_RESOURCES)) {
      if (!hasPermission(profile, area, "view")) continue;
      for (const name of names) output[name] = await read(name);
    }
    return {success:true,resources:output};
  }
  if (action === "list") {
    if (!scope) throw new Error("Unknown HR resource.");
    check(scope,"view");
    return {success:true,resource,records:await read(resource)};
  }
  if (action === "save") {
    if (!scope) throw new Error("Unknown HR resource.");
    const incoming = body.record || {};
    const id = incoming.id ? hrId(incoming.id) : "hr_" + crypto.randomUUID().replace(/-/g,"");
    const existing = incoming.id ? await read(resource).then(value => value && value[id]) : null;
    check(scope, existing ? "edit" : "add");
    const record = hrSafeObject(incoming, HR_FIELDS[resource]);
    record.id = id;
    record.updatedAt = now;
    record.updatedBy = String(claims && claims.sub || "");
    if (!existing) {
      record.createdAt = now;
      record.createdBy = record.updatedBy;
    } else {
      record.createdAt = existing.createdAt || now;
      record.createdBy = existing.createdBy || record.updatedBy;
    }
    if (resource === "employees") {
      record.code = hrText(record.code, 80);
      record.name = hrText(record.name, 180);
      if (!record.code || !record.name) throw new Error("Employee code and name are required.");
      const duplicate = hrRows(await read(resource)).find(item => item.id !== id && String(item.code || "").toLowerCase() === record.code.toLowerCase());
      if (duplicate) throw new Error("Employee code already exists.");
      if (record.status !== "inactive") record.status = "active";
      const oldSalaries = existing && existing.monthlySalaries || {};
      const newSalaries = record.monthlySalaries || {};
      for (const monthKey of Object.keys(newSalaries)) {
        const amount = Number(newSalaries[monthKey]);
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey) || newSalaries[monthKey] === "" || !Number.isFinite(amount) || amount < 0) continue;
        if (Number(oldSalaries[monthKey]) === amount) continue;
        const historyId = "sal_" + simpleHash(id + "|" + monthKey + "|" + amount);
        await save("salaryHistory",historyId,{
          id:historyId,employeeId:id,employeeCode:record.code,
          effectiveFrom:monthKey + "-01",effectiveTo:"",
          basicSalary:amount,reason:"Monthly salary plan",
          createdAt:now,createdBy:String(claims && claims.sub || "")
        });
      }
    }
    if (resource === "attendance") {
      if (!record.employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(record.date || "")) throw new Error("Attendance employee and date are required.");
      const duplicate = hrRows(await read(resource)).find(item => item.id !== id && item.employeeId === record.employeeId && item.date === record.date);
      if (duplicate) throw new Error("An attendance record already exists for this employee and date.");
      if (!["present","absent"].includes(record.status || "present")) throw new Error("Invalid attendance status.");
      if (record.checkIn && hrTimeMinutes(record.checkIn) === null) throw new Error("Invalid check-in time.");
      if (record.checkOut && hrTimeMinutes(record.checkOut) === null) throw new Error("Invalid check-out time.");
    }
    if (resource === "attendanceRules") {
      if (hrTimeMinutes(record.shiftStart) === null || hrTimeMinutes(record.shiftEnd) === null || hrTimeMinutes(record.shiftEnd) <= hrTimeMinutes(record.shiftStart)) throw new Error("Configure a valid attendance shift.");
      hrNumber(record.workingDaysPerMonth,"working days per month",1,31);
      hrNumber(record.graceMinutes == null ? 0 : record.graceMinutes,"grace minutes",0,720);
      hrNumber(record.earlyGraceMinutes == null ? 0 : record.earlyGraceMinutes,"early grace minutes",0,720);
    }
    if (resource === "salaryRules") {
      hrNumber(record.perMinuteDeduction == null ? 0 : record.perMinuteDeduction,"per-minute deduction",0,1000000);
      hrNumber(record.perDayDeduction == null ? 0 : record.perDayDeduction,"per-day deduction",0,10000000);
      hrNumber(record.overtimeMultiplier == null ? 0 : record.overtimeMultiplier,"overtime multiplier",0,10);
    }
    if (resource === "kpiRules") {
      if (typeof record.enabled !== "boolean") throw new Error("Choose whether KPI bonuses are enabled.");
      hrNumber(record.minimumScore,"minimum KPI score",0,100);
      hrNumber(record.bonusPercentAt100,"KPI bonus percentage",0,300);
    }
    if (resource === "leaves" && record.status !== "approved") record.status = "pending";
    await save(resource,id,record);
    return {success:true,record};
  }
  if (action === "delete") {
    if (!scope) throw new Error("Unknown HR resource.");
    check(scope,"delete");
    const id = hrId(body.id);
    const current = await read(resource).then(value => value && value[id]);
    if (!current) throw new Error("HR record was not found.");
    if (resource === "payrollRuns" && current.status === "approved") throw new Error("Approved payroll runs cannot be deleted.");
    if (resource === "employees") {
      const [attendanceData,leaveData,payrollData,historyData] = await Promise.all([read("attendance"),read("leaves"),read("payrollRuns"),read("salaryHistory")]);
      const used = hrRows(attendanceData).some(item => item.employeeId === id) ||
        hrRows(leaveData).some(item => item.employeeId === id) ||
        hrRows(historyData).some(item => item.employeeId === id) ||
        hrRows(payrollData).some(run => Array.isArray(run.rows) && run.rows.some(row => row.employeeId === id));
      if (used) throw new Error("This employee has HR history. Set the employee to inactive instead of deleting the record.");
    }
    await deleteResource(resource,id);
    return {success:true,deletedId:id};
  }
  if (action === "approveLeave") {
    check("hr_attendance","approve");
    const id = hrId(body.id);
    const leave = await read("leaves").then(value => value && value[id]);
    if (!leave) throw new Error("Leave request was not found.");
    if (leave.status === "approved") return {success:true,record:leave,alreadyApproved:true};
    const updated = Object.assign({},leave,{status:"approved",approvedBy:String(claims && claims.sub || ""),approvedAt:now,updatedAt:now});
    await save("leaves",id,updated);
    return {success:true,record:updated};
  }
  if (action === "importAttendance") {
    check("hr_attendance","add");
    const employees = hrRows(await read("employees"));
    const normalized = normalizeAttendanceImportRows(body.rows,employees,body.mapping);
    const existing = await read("attendance");
    const updates = {};
    const seen = new Set();
    const existingRows = hrRows(existing);
    let duplicates = 0;
    normalized.records.forEach(row => {
      const signature = row.employeeId + "|" + row.date;
      if (seen.has(signature) || existingRows.some(item => item.employeeId === row.employeeId && item.date === row.date)) { duplicates += 1; return; }
      seen.add(signature);
      const id = "att_" + simpleHash(signature);
      if (existing && existing[id]) { duplicates += 1; return; }
      row.id = id;
      row.createdAt = now;
      row.createdBy = String(claims && claims.sub || "");
      row.importBatchId = "imp_" + simpleHash(String(body.fileName || "") + "|" + now);
      updates[id] = row;
    });
    const insertedRows = Object.keys(updates).length;
    if (insertedRows) await patchResource("attendance",updates);
    const batchId = "imp_" + simpleHash(String(body.fileName || "") + "|" + now);
    const batch = {
      id:batchId,fileName:hrText(body.fileName || "attendance-import.xlsx",180),
      importedAt:now,importedBy:String(claims && claims.sub || ""),
      totalRows:Array.isArray(body.rows) ? Math.min(body.rows.length,5000) : 0,
      insertedRows,duplicateRows:duplicates,unmatchedRows:normalized.unmatched.length,
      invalidRows:normalized.invalid.length,mapping:body.mapping || {}
    };
    await save("attendanceImports",batchId,batch);
    return {success:true,batch,unmatched:normalized.unmatched.slice(0,100),invalid:normalized.invalid.slice(0,100)};
  }
  if (action === "calculatePayroll") {
    check("hr_payroll","add");
    const period = hrText(body.period,7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error("Choose a valid payroll month.");
    const currentRuns = await read("payrollRuns");
    const existingRun = hrRows(currentRuns).find(run => run.period === period);
    if (existingRun && existingRun.status === "approved") throw new Error("This payroll period is already approved.");
    const [employeesData,attendanceData,leavesData,attendanceRuleData,salaryRuleData,kpiRuleData] = await Promise.all([
      read("employees"),read("attendance"),read("leaves"),read("attendanceRules"),read("salaryRules"),read("kpiRules")
    ]);
    const attendanceRules = attendanceRuleData && attendanceRuleData.current;
    const salaryRules = salaryRuleData && salaryRuleData.current;
    const kpiRules = kpiRuleData && kpiRuleData.current;
    if (!attendanceRules || !salaryRules || !kpiRules ||
        attendanceRules.workingDaysPerMonth === undefined || attendanceRules.workingDaysPerMonth === "" ||
        !attendanceRules.shiftStart || !attendanceRules.shiftEnd ||
        salaryRules.perMinuteDeduction === undefined || salaryRules.perMinuteDeduction === "" ||
        salaryRules.perDayDeduction === undefined || salaryRules.perDayDeduction === "" ||
        salaryRules.overtimeMultiplier === undefined || salaryRules.overtimeMultiplier === "" ||
        typeof kpiRules.enabled !== "boolean" || kpiRules.minimumScore === undefined || kpiRules.minimumScore === "" ||
        kpiRules.bonusPercentAt100 === undefined || kpiRules.bonusPercentAt100 === "") {
      throw new Error("Complete all attendance, salary and KPI rules before calculating payroll.");
    }
    const employees = hrRows(employeesData).filter(item => item.status !== "inactive");
    if (!employees.length) throw new Error("Add at least one active employee before calculating payroll.");
    const attendance = hrRows(attendanceData);
    const leaves = hrRows(leavesData);
    const rows = employees.map(employee => calculateEmployeePayroll({
      employee,period,attendance:attendance.filter(item => item.employeeId === employee.id || item.employeeCode === employee.code),
      leaves:leaves.filter(item => item.employeeId === employee.id || item.employeeCode === employee.code),
      attendanceRules,salaryRules,kpiRules
    }));
    const grossTotal = rows.reduce((sum,row)=>sum+row.grossSalary,0);
    const deductionsTotal = rows.reduce((sum,row)=>sum+row.totalDeductions,0);
    const netTotal = rows.reduce((sum,row)=>sum+row.netSalary,0);
    const id = existingRun && existingRun.id || "pay_" + period.replace("-","");
    const run = {
      id,period,status:"draft",calculatedAt:now,calculatedBy:String(claims && claims.sub || ""),
      employeeCount:rows.length,grossTotal,deductionsTotal,netTotal,rows,warnings:[]
    };
    await save("payrollRuns",id,run);
    return {success:true,run};
  }
  if (action === "submitPayroll") {
    check("hr_payroll","add");
    const id = hrId(body.id);
    const run = await read("payrollRuns").then(value => value && value[id]);
    if (!run) throw new Error("Payroll run was not found.");
    if (run.status === "approved") throw new Error("Approved payroll cannot be re-submitted.");
    if (run.status !== "draft") throw new Error("Only a draft payroll can be submitted for review.");
    const updated = Object.assign({},run,{status:"review",submittedAt:now,submittedBy:String(claims && claims.sub || "")});
    await save("payrollRuns",id,updated);
    return {success:true,run:updated};
  }
  if (action === "approvePayroll") {
    check("hr_payroll","approve");
    const id = hrId(body.id);
    const run = await read("payrollRuns").then(value => value && value[id]);
    if (!run) throw new Error("Payroll run was not found.");
    if (run.status === "approved") return {success:true,run,alreadyApproved:true};
    if (run.status !== "review") throw new Error("Only a payroll run in review can be approved.");
    const updated = Object.assign({},run,{status:"approved",approvedAt:now,approvedBy:String(claims && claims.sub || ""),ledgerPosted:false});
    await save("payrollRuns",id,updated);
    return {success:true,run:updated,ledgerPosted:false};
  }
  throw new Error("Unknown HR action.");
}
function simpleHash(value) {
  let hash = 2166136261;
  const input = String(value || "");
  for (let i=0;i<input.length;i++) { hash ^= input.charCodeAt(i); hash = Math.imul(hash,16777619); }
  return (hash >>> 0).toString(16);
}
