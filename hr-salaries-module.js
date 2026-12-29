(function(){
"use strict";
const h=React.createElement;
const today=()=>new Date().toISOString().slice(0,10);
const currentPeriod=()=>new Date().toISOString().slice(0,7);
const rows=v=>v&&typeof v==="object"?Object.keys(v).map(id=>Object.assign({id},v[id]||{})):[];
const n=v=>Number.isFinite(Number(v))?Number(v):0;
const fmt=v=>new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}).format(n(v))+" EGP";
const dayFmt=v=>new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(n(v))+" يوم";
const trFmt=(ar,en,rtl)=>rtl===false?en:ar;
const lineTypes=[
 ["perk","مزايا / Perk"],["bonusDays","مكافأة أيام / Bonus days"],["bonusHours","مكافأة ساعات / Bonus hours"],["projectBonus","مكافأة مشروعات / Project bonus"],
 ["extraDays","إضافي أيام / Overtime days"],["extraHours","إضافي ساعات / Overtime hours"],
 ["adminDeductionDays","خصم إداري أيام / Admin deduction days"],["adminDeductionHours","خصم إداري ساعات / Admin deduction hours"],
 ["lateDeductionDays","خصم تأخير أيام / Late deduction days"],["lateDeductionHours","خصم تأخير ساعات / Late deduction hours"],
 ["advance","سلفة / Advance"],["otherDeduction","خصومات أخرى / Other deductions"],["otherAddition","إضافة أخرى / Other addition"],["incentive","حافز / Incentive"],["kpiBonus","مكافأة KPI / KPI bonus"]
];
const typeLabel=key=>(lineTypes.find(x=>x[0]===key)||[key,key])[1];
const ruleTriggers=[
 ["late_minutes","التأخير بالدقائق / Late minutes"],["early_exit_minutes","الانصراف المبكر بالدقائق / Early-exit minutes"],
 ["overtime_minutes","الإضافي بالدقائق / Overtime minutes"],["absence_days","أيام الغياب / Absence days"],["unpaid_leave_days","أيام الإجازة بدون أجر / Unpaid leave days"]
];
const ruleMethods=[
 ["basic_minute","من المرتب الأساسي لكل دقيقة / Basic per minute"],["basic_hour","من المرتب الأساسي لكل ساعة / Basic per hour"],
 ["basic_day","من المرتب الأساسي لكل يوم / Basic per day"],["fixed_unit","مبلغ ثابت لكل وحدة / Fixed per unit"],
 ["fixed_monthly","مبلغ ثابت عند تحقق الشرط / Fixed amount"],["basic_percent","نسبة من المرتب الأساسي / % of basic salary"]
];
const benefitMethods=[
 ["monthly_fixed","مبلغ شهري ثابت / Monthly fixed"],["daily_fixed","قيمة يومية / Daily rate"],
 ["percent_basic","نسبة من الأساسي (ميزة فقط) / % of basic"],["quantity_rate","الكمية × قيمة الوحدة / Quantity × unit"],
 ["one_time","مرة واحدة / One-time"]
];
const styles=".hr-root{max-width:1600px;margin:0 auto;display:grid;gap:12px;color:#172033;font-size:13px}.hr-titlebar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:linear-gradient(110deg,#102b4e,#16466b);color:white;padding:14px 18px;border-radius:12px}.hr-titlebar h2{font-size:19px;font-weight:900;margin:0}.hr-titlebar p{margin:3px 0 0;color:#d6e5f3;font-size:11px}.hr-tabs,.hr-inline,.hr-actions{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.hr-tabs .hr-tab{border:1px solid #d4dfeb;background:#fff;color:#42526a;padding:8px 12px;border-radius:8px;font-weight:800}.hr-tabs .active{background:#eaf3ff;border-color:#2b66a0;color:#154d7a}.hr-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px}.hr-card{background:#fff;border:1px solid #dbe3ec;border-radius:10px;padding:12px;min-width:0}.hr-metric-label{font-size:11px;color:#64748b}.hr-metric-value{font-size:20px;font-weight:900;color:#102f52;margin-top:4px}.hr-section-title{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-weight:900;font-size:14px;margin-bottom:8px;color:#163c60}.hr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:9px}.hr-field{display:flex;min-width:0;flex-direction:column;gap:4px;font-size:11px;font-weight:800;color:#46566b}.hr-field input,.hr-field select,.hr-field textarea{width:100%;min-width:0;border:1px solid #ccd7e3;border-radius:7px;padding:7px 8px;background:#fff;color:#172033;font-size:12px;min-height:32px}.hr-field textarea{min-height:70px}.hr-btn{border:1px solid #cbd7e3;background:#fff;color:#334155;border-radius:7px;padding:7px 11px;font-size:11px;font-weight:800;cursor:pointer}.hr-btn.primary{background:#15588a;color:#fff;border-color:#15588a}.hr-btn.success{background:#147d61;color:#fff;border-color:#147d61}.hr-btn.danger{color:#a52828;border-color:#f0c9c9;background:#fff8f8}.hr-btn:disabled{opacity:.45;cursor:not-allowed}.hr-notice{padding:9px 11px;border-radius:8px;background:#edf5ff;border:1px solid #cbdff2;color:#16466e;font-size:12px}.hr-notice.error{background:#fff4f2;border-color:#f2cbc5;color:#922f25}.hr-notice.success{background:#edf9f3;border-color:#c1e5d1;color:#17633f}.hr-table-wrap{overflow:auto;border:1px solid #dce4ec;border-radius:9px;background:white}.hr-table-wrap table{width:100%;border-collapse:collapse;min-width:650px;font-size:11px}.hr-table-wrap th{background:#eaf0f6;color:#263c52;text-align:center;white-space:nowrap;padding:8px 7px;font-weight:900;border:1px solid #d1dce6}.hr-table-wrap td{border:1px solid #e0e7ed;padding:7px 8px;white-space:nowrap;text-align:center}.hr-months{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.hr-muted{color:#64748b;font-size:11px}.hr-pill{font-size:10px;font-weight:900;border-radius:30px;padding:4px 8px;background:#edf2f7;color:#475569}.hr-pill.approved{background:#e1f5e9;color:#17633f}.hr-pill.review{background:#fff3d8;color:#8b5a00}.hr-rule-note{background:#f6f8fb;border:1px dashed #bfcedd;border-radius:8px;padding:9px;font-size:11px;color:#53657b}.hr-import-map{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}.hr-preview{max-height:220px;overflow:auto}.hr-payroll-table{min-width:1720px!important}.hr-payroll-table thead tr:first-child th{background:#36c956;color:#071f10;font-size:12px}.hr-payroll-table thead tr:nth-child(2) th{background:#5bd56e;color:#071f10}.hr-payroll-table tbody tr:nth-child(odd){background:#83df91}.hr-payroll-table tbody tr:nth-child(even){background:#eef9ef}.hr-payroll-table tbody tr.hr-total-row td{background:#68d77b;font-weight:900;border-top:2px solid #1f7d39}.hr-payroll-table .hr-neg{color:#c52222;font-weight:800}.hr-payroll-table .hr-emp{text-align:start;min-width:180px}.hr-subpanel{background:#f8fbfd;border:1px solid #dce7ee;border-radius:9px;padding:10px;display:grid;gap:9px}.hr-subtitle{font-size:12px;font-weight:900;color:#27516f}.hr-item-row{display:grid;grid-template-columns:1.3fr 1.6fr .6fr .8fr auto;gap:6px;align-items:end;border-bottom:1px solid #e6edf2;padding-bottom:7px}.hr-status{font-weight:900}.hr-report{max-width:950px;margin-inline:auto}.hr-report-head{background:#eaf2f8;border:1px solid #d0dce6;border-radius:10px;padding:13px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.hr-report-breakdown{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}.hr-report-breakdown>div{background:#f7fafc;border:1px solid #e0e7ee;border-radius:8px;padding:9px}.hr-report-breakdown strong{display:block;color:#143f60;font-size:14px;margin-top:4px}.hr-root{min-width:0;width:100%}.hr-full-row{grid-column:1/-1;min-width:0}.hr-full-row .hr-field{width:100%}.hr-root .hr-table-wrap td{white-space:normal;overflow-wrap:anywhere}.hr-employee-table{width:100%!important;min-width:0!important;table-layout:fixed}.hr-employee-table th,.hr-employee-table td{white-space:normal!important;overflow-wrap:anywhere}.hr-employee-table td.hr-statement-cell{min-width:150px;max-width:250px;text-align:start;line-height:1.45}.hr-employee-table td:last-child .hr-actions{display:flex;flex-direction:row;flex-wrap:wrap;justify-content:center;gap:5px}.hr-data-status{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 11px;border:1px solid #cfdae5;border-radius:8px;background:#f7fafc;color:#38536d;font-size:11px}.hr-data-status strong{color:#163c60}.hr-data-metrics{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.hr-rule-interpretation{border:1px solid #b8d4ea;background:#f0f7fd;border-radius:8px;padding:10px;display:grid;gap:6px;font-size:12px;color:#234b6b}.hr-rule-interpretation.error{border-color:#efc4bd;background:#fff5f3;color:#8b3029}.hr-total-net{background:#143e61;color:white;padding:14px;border-radius:9px;display:flex;justify-content:space-between;align-items:center;font-weight:900}.hr-total-net strong{font-size:22px}.hr-detail{background:#f3f9f4;border:1px solid #cfe8d3;border-radius:8px;padding:9px}@media(max-width:650px){.hr-months{grid-template-columns:repeat(2,minmax(0,1fr))}.hr-titlebar h2{font-size:17px}.hr-table-wrap table{min-width:590px}.hr-item-row{grid-template-columns:1fr 1fr}.hr-root{font-size:12px}}";
const button=(label,action,kind,disabled)=>h("button",{type:"button",onClick:action,disabled:!!disabled,className:"hr-btn "+(kind||"")},label);
const field=(label,value,onChange,opts={})=>h("label",{className:"hr-field"},h("span",null,label),h("input",{type:opts.type||"text",value:value==null?"":value,onChange:e=>onChange(e.target.value),placeholder:opts.placeholder||"",min:opts.min,max:opts.max,step:opts.step,required:!!opts.required,disabled:!!opts.disabled,dir:"auto"}));
const HR_ADD_CHOICE="__hr_add_custom_choice__";
const choiceOptions=(options,value,allowCustom)=>{const list=(options||[]).slice();if(allowCustom&&value&&!list.some(x=>String(x[0])===String(value)))list.push([value,value]);if(allowCustom)list.push([HR_ADD_CHOICE,"＋ إضافة اختيار جديد / Add a new option"]);return list;};
const resolveChoice=(value,onChange)=>{if(value!==HR_ADD_CHOICE){onChange(value);return;}const label=window.prompt("اكتب اسم الاختيار الجديد / Enter the new option name");if(label&&label.trim())onChange(label.trim());};
const select=(label,value,onChange,options,disabled=false,allowCustom=false)=>h("label",{className:"hr-field"},h("span",null,label),h("select",{value:value==null?"":value,disabled:!!disabled,onChange:e=>resolveChoice(e.target.value,onChange)},choiceOptions(options,value,allowCustom).map((x,i)=>h("option",{key:i,value:x[0]},x[1]))));
const textArea=(label,value,onChange)=>h("label",{className:"hr-field"},h("span",null,label),h("textarea",{value:value||"",onChange:e=>onChange(e.target.value),dir:"auto"}));
const table=(headers,body)=>{const employeeMaster=(headers||[]).some(x=>x==="الاسم العربي"||x==="Arabic name");return h("div",{className:"hr-table-wrap"+(employeeMaster?" hr-employee-table-wrap":"")},h("table",{className:employeeMaster?"hr-employee-table":""},h("thead",null,h("tr",null,headers.map((x,i)=>h("th",{key:i},x)))),h("tbody",null,body)));};
function HrSalariesModule(props){
 const can=typeof props.can==="function"?props.can:()=>false;
 const allowed=["hr_attendance","hr_payroll","hr_payroll_approval","hr_settings","hr_benefits","hr_adjustments","hr_reports"].filter(x=>can(x,"view"));
 const [screen,setScreen]=React.useState(props.section||allowed[0]||"hr_attendance");
 const [data,setData]=React.useState({});
 const [busy,setBusy]=React.useState(false);
 const [message,setMessage]=React.useState("");
 const [tone,setTone]=React.useState("");
 const [screenDataError,setScreenDataError]=React.useState("");
 const [period,setPeriod]=React.useState(currentPeriod());
 const [reportYear,setReportYear]=React.useState(String(new Date().getFullYear()));
 const [reportPeriod,setReportPeriod]=React.useState(currentPeriod());
 const [reports,setReports]=React.useState([]);
 const [reportEmployeeId,setReportEmployeeId]=React.useState("");
 const [benefitReportPeriod,setBenefitReportPeriod]=React.useState(currentPeriod());
 const [benefitsReport,setBenefitsReport]=React.useState([]);
 const [adjustmentReportPeriod,setAdjustmentReportPeriod]=React.useState(currentPeriod());
 const [employeeFormOpen,setEmployeeFormOpen]=React.useState(false);
 const [employeeEditingId,setEmployeeEditingId]=React.useState("");
 const [employeeForm,setEmployeeForm]=React.useState({code:"",nameAr:"",nameEn:"",department:"",jobTitle:"",hireDate:"",contractEndDate:"",contractEndReason:"",status:"active",nationalId:"",firstSalary:0,linkedUserUid:"",notes:""});
 const [salaryForm,setSalaryForm]=React.useState({employeeId:"",effectiveFrom:today(),basicSalary:"",kpiAmount:0,reason:""});
 const [attForm,setAttForm]=React.useState({employeeId:"",date:today(),checkIn:"",checkOut:"",status:"present",description:"",lateWithPermission:false,earlyExitWithPermission:false,permissionNote:""});
 const [attEditingId,setAttEditingId]=React.useState("");
 const [leaveForm,setLeaveForm]=React.useState({employeeId:"",type:"annual",startDate:today(),endDate:today(),days:1,paid:true,description:""});
 const [leaveEditingId,setLeaveEditingId]=React.useState("");
 const [file,setFile]=React.useState(null),[fileRows,setFileRows]=React.useState([]),[headers,setHeaders]=React.useState([]);
 const [mapping,setMapping]=React.useState({employeeCode:"",employeeName:"",date:"",checkIn:"",checkOut:""});
 const [search,setSearch]=React.useState(""),[employeeSearch,setEmployeeSearch]=React.useState(""),[leaveFilter,setLeaveFilter]=React.useState("all");
 const [attRules,setAttRules]=React.useState({workingDaysPerMonth:"",shiftStart:"",shiftEnd:"",graceMinutes:0,earlyGraceMinutes:0});
 const [payRules,setPayRules]=React.useState({perMinuteDeduction:"",perDayDeduction:"",overtimeMultiplier:1});
 const [payrollRows,setPayrollRows]=React.useState([]),[detailEmployeeId,setDetailEmployeeId]=React.useState("");
 const [reviewNote,setReviewNote]=React.useState("");
 const [selectedApprovalRunId,setSelectedApprovalRunId]=React.useState("");
 const [accountingRules,setAccountingRules]=React.useState({salaryExpenseAccountCode:"",salaryPayableAccountCode:"",employeeAdvanceAccountCode:"1230",deductionsOffsetAccountCode:""});
 const [ruleEditingId,setRuleEditingId]=React.useState("");
 const [ruleInterpretation,setRuleInterpretation]=React.useState(null);
 const [ruleForm,setRuleForm]=React.useState({ruleName:"",ruleText:"",interpretationSummary:"",interpretationVersion:"",interpretationStatus:"",interpretationMethod:"",trigger:"late_minutes",action:"deduction",applicationMode:"per_occurrence",exemptOccurrences:0,thresholdValue:15,maximumValue:"",calculationMethod:"basic_minute",multiplier:1,fixedRate:0,itemType:"lateDeductionHours",active:true,description:""});
 const [benefitTypeEditingId,setBenefitTypeEditingId]=React.useState("");
 const [benefitAssignmentEditingId,setBenefitAssignmentEditingId]=React.useState("");
 const [adjustmentTypeEditingId,setAdjustmentTypeEditingId]=React.useState("");
 const [adjustmentEditingId,setAdjustmentEditingId]=React.useState("");
 const [benefitTypeForm,setBenefitTypeForm]=React.useState({code:"",nameAr:"",nameEn:"",description:"",defaultCalculationMethod:"monthly_fixed",defaultAmount:0,unit:"EGP",status:"active"});
 const [benefitForm,setBenefitForm]=React.useState({employeeId:"",benefitTypeId:"",amount:0,quantity:1,calculationMethod:"monthly_fixed",effectiveFrom:today(),effectiveTo:"",notes:""});
 const [adjustmentTypeForm,setAdjustmentTypeForm]=React.useState({code:"",nameAr:"",nameEn:"",direction:"deduction",itemType:"otherDeduction",description:"",status:"active"});
 const [adjustmentForm,setAdjustmentForm]=React.useState({employeeId:"",date:today(),typeId:"",description:"",quantity:1,amount:0,reference:"",notes:""});
 const base=String(props.workerBase||"https://pest-platform.ai-mhdiab90.workers.dev").replace(/\/+$/,"");
 const tr=(ar,en)=>props.rtl===false?en:ar;
 const displayEmployeeName=employee=>props.rtl===false?(employee&&employee.nameEn||employee&&employee.employeeNameEn||employee&&employee.name||employee&&employee.employeeName):(employee&&employee.nameAr||employee&&employee.employeeNameAr||employee&&employee.name||employee&&employee.employeeName);
 const searchSelect=(label,value,onChange,options,placeholder,allowCustom=false)=>h("label",{className:"hr-field"},h("span",null,label),typeof PestSearchableSelect==="function"?h(PestSearchableSelect,{value:value||"",onChange:e=>resolveChoice(e.target.value,onChange),placeholder:placeholder||tr("ابحث بالاسم أو الكود...","Search by name or code...")},[h("option",{key:"",value:""},tr("اختر من القائمة","Choose from list")),...choiceOptions(options,value,allowCustom).map((item,i)=>h("option",{key:i,value:item[0]},item[1]))]):select(label,value,onChange,[["",tr("اختر من القائمة","Choose from list")],...options],false,allowCustom));
 const notify=(v,t)=>{setMessage(v||"");setTone(t||"");};
 const employees=rows(data.employees),attendance=rows(data.attendance),leaves=rows(data.leaves),runs=rows(data.payrollRuns),history=rows(data.salaryHistory),linkedUsers=Array.isArray(data.linkedUsers)?data.linkedUsers:[];
 const payrollRules=rows(data.payrollRules),benefitTypes=rows(data.benefitTypes),employeeBenefits=rows(data.employeeBenefits),payrollAdjustmentTypes=rows(data.payrollAdjustmentTypes),payrollAdjustments=rows(data.payrollAdjustments),attendanceImports=rows(data.attendanceImports);
 const currentRun=runs.find(x=>x.period===period)||null;
 const employeeOptions=employees.filter(x=>x.status!=="inactive").map(x=>[x.id,String(x.code||"")+" — "+String(x.nameAr||x.name||x.nameEn||"")+" / "+String(x.nameEn||"")]);
 const departmentOptions=[...new Set(employees.map(x=>String(x.department||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b)).map(x=>[x,x]);
 const jobTitleOptions=[...new Set(employees.map(x=>String(x.jobTitle||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b)).map(x=>[x,x]);
 const benefitUnitOptions=[...new Set(benefitTypes.map(x=>String(x.unit||"").trim()).filter(Boolean))].sort().map(x=>[x,x]);
 const benefitTypeOptions=benefitTypes.filter(x=>x.status!=="inactive").map(x=>[x.id,String(x.code||"")+" — "+String(props.rtl===false?x.nameEn||x.nameAr:x.nameAr||x.nameEn||"")]);
 const payrollAdjustmentTypeOptions=payrollAdjustmentTypes.filter(x=>x.status!=="inactive").map(x=>[x.id,String(x.code||"")+" — "+String(props.rtl===false?x.nameEn||x.nameAr:x.nameAr||x.nameEn||"")]);
 const chartOptions=rows(data.chartOfAccounts).filter(x=>x.active!==false&&!x.isGroup&&!x.isComputed);
 const chartMap=data.chartOfAccounts||{};
 const dataStatus=(title,metrics,refreshAction)=>h(React.Fragment,null,h("div",{className:"hr-data-status"},h("div",null,h("strong",null,title),h("div",{className:"hr-data-metrics"},metrics.map((item,i)=>h("span",{key:i},item[0]+": "+item[1])))),button(tr("إعادة تحميل البيانات","Reload data"),refreshAction||refresh,"",busy)),screenDataError?h("div",{className:"hr-notice error"},tr("تعذر تحميل بعض البيانات: ","Unable to load some data: ")+screenDataError):null);
 const statusText=value=>({draft:tr("مسودة","Draft"),review:tr("بانتظار اعتماد المرتبات","Awaiting payroll approval"),returned:tr("معاد للتعديل","Returned for correction"),hr_approved:tr("معتمد من HR","HR approved"),finance_pending:tr("قيد المراجعة المالية","In financial review"),finance_returned:tr("معاد من المراجعة المالية","Returned from financial review"),finance_rejected:tr("مرفوض ماليًا","Rejected by finance"),financial_posted:tr("معتمد ومرحّل ماليًا","Financially approved and posted"),pending:tr("معلق","Pending"),approved:tr("معتمد","Approved"),annual:tr("سنوية","Annual"),sick_paid:tr("مرضية مدفوعة","Paid sick"),sick_unpaid:tr("مرضية بدون أجر","Unpaid sick"),unpaid:tr("بدون أجر","Unpaid"),official:tr("رسمية","Official"),present:tr("حضور","Present"),absent:tr("غياب","Absent")})[value]||value||"—";
 const payrollRowsForView=payrollRows.length?payrollRows:(currentRun&&currentRun.rows||[]);
 async function request(path,payload){
  const auth=window.PEST_FIREBASE_AUTH||(window.firebase&&window.firebase.auth&&window.firebase.auth());
  const user=auth&&auth.currentUser;if(!user)throw new Error(tr("جلسة الدخول غير موجودة. سجّل الدخول مرة أخرى.","Your sign-in session is missing. Sign in again."));
  const send=async refresh=>{const token=await user.getIdToken(!!refresh);return fetch(base+path,{method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify(payload)});};
  let response=await send(false);if(response.status===401)response=await send(true);
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||("Request failed ("+response.status+")."));
  return result;
 }
 async function refresh(){
  setBusy(true);
  try{
   const result=await request("/hr",{action:"bootstrap"}),r=result.resources||{};
   setData(r);setScreenDataError("");
   if(r.attendanceRules&&r.attendanceRules.current)setAttRules(o=>Object.assign({},o,r.attendanceRules.current));
   if(r.salaryRules&&r.salaryRules.current)setPayRules(o=>Object.assign({},o,r.salaryRules.current));
   if(r.payrollAccountingRules&&r.payrollAccountingRules.current)setAccountingRules(o=>Object.assign({},o,r.payrollAccountingRules.current,{deductionsOffsetAccountCode:r.payrollAccountingRules.current.salaryExpenseAccountCode||""}));
  }catch(error){setScreenDataError(error.message);notify(error.message,"error");}finally{setBusy(false);}
 }
 async function refreshCurrentScreen(){await refresh();if(screen==="hr_reports")await loadReports(reportEmployeeId);if(screen==="hr_benefits")await loadBenefitsReport();}
 React.useEffect(()=>{void refresh();},[props.currentUser&&props.currentUser.uid]);
 React.useEffect(()=>{if(props.section&&props.section!==screen)setScreen(props.section);},[props.section]);
 React.useEffect(()=>{const run=runs.find(x=>x.period===period);setPayrollRows(run&&Array.isArray(run.rows)?run.rows:[]);setDetailEmployeeId("");setReviewNote(run&&run.reviewNote||"");},[period,data.payrollRuns]);
 React.useEffect(()=>{if(screen==="hr_reports"&&can("hr_reports","view"))void loadReports();},[screen,reportYear,props.currentUser&&props.currentUser.uid]);
 React.useEffect(()=>{if(["hr_payroll_approval","hr_benefits","hr_adjustments"].includes(screen))void refresh();},[screen,props.currentUser&&props.currentUser.uid]);
 React.useEffect(()=>{if(screen==="hr_benefits"&&can("hr_benefits","view"))void loadBenefitsReport();},[screen,benefitReportPeriod,props.currentUser&&props.currentUser.uid,data.employeeBenefits,data.benefitTypes]);
 async function loadReports(employeeId){
  try{
   const result=await request("/hr",{action:"employeeReports",year:Number(reportYear),employeeId:employeeId||""});
   setReports(result.records||[]);setScreenDataError("");
   if(result.records&&result.records.length===1&&!can("hr_reports","viewOthers"))setReportEmployeeId(result.records[0].employee.id);
  }catch(error){setScreenDataError(error.message);notify(error.message,"error");setReports([]);}
 }
 async function loadBenefitsReport(){
  try{const result=await request("/hr",{action:"employeeBenefitsReport",period:benefitReportPeriod});setBenefitsReport(result.records||[]);setScreenDataError("");}
  catch(error){setScreenDataError(error.message);notify(error.message,"error");setBenefitsReport([]);}
 }
 async function perform(payload,success){
  setBusy(true);notify("");
  try{const result=await request("/hr",payload);if(success)notify(success,"success");await refresh();return result;}
  catch(error){notify(error.message,"error");return null;}finally{setBusy(false);}
 }
 const updateEmployee=(key,value)=>setEmployeeForm(old=>Object.assign({},old,{[key]:value}));
 function startEmployee(item){
  setEmployeeEditingId(item&&item.id||"");setEmployeeFormOpen(true);
  setEmployeeForm(item?Object.assign({},item,{nameAr:item.nameAr||item.name||"",nameEn:item.nameEn||"",contractEndDate:item.contractEndDate||"",contractEndReason:item.contractEndReason||""}):{code:"",nameAr:"",nameEn:"",department:"",jobTitle:"",hireDate:"",contractEndDate:"",contractEndReason:"",status:"active",nationalId:"",firstSalary:0,linkedUserUid:"",notes:""});
 }
 async function saveEmployee(event){
  event.preventDefault();
  const record=Object.assign({},employeeForm,{id:employeeEditingId||undefined,firstSalary:n(employeeForm.firstSalary)});
  const result=await perform({action:"save",resource:"employees",record},tr("تم حفظ بيانات الموظف.","Employee saved."));
  if(result){setEmployeeEditingId("");setEmployeeFormOpen(false);setEmployeeForm({code:"",nameAr:"",nameEn:"",department:"",jobTitle:"",hireDate:"",contractEndDate:"",contractEndReason:"",status:"active",nationalId:"",firstSalary:0,linkedUserUid:"",notes:""});}
 }
 async function understandPayrollRule(){
  const text=String(ruleForm.ruleText||"").trim();
  if(!text){notify(tr("اكتب وصف القاعدة أولًا.","Enter the rule description first."),"error");return;}
  setBusy(true);setRuleInterpretation(null);notify("");
  try{
   const result=await request("/hr",{action:"interpretPayrollRule",text});
   if(!result.understood){setRuleInterpretation(result);notify(result.reason||tr("لم أستطع فهم القاعدة.","The rule could not be interpreted."),"error");return;}
   setRuleForm(old=>Object.assign({},old,result.rule,{ruleText:text,interpretationSummary:result.summary,interpretationVersion:result.interpreterVersion,interpretationStatus:"understood",interpretationMethod:result.interpretationMethod||"pattern"}));
   setRuleInterpretation(result);
   notify(tr("تم فهم القاعدة. راجع التفسير ثم احفظها لتطبيقها.","Rule understood. Review the interpretation, then save it to apply."),"success");
  }catch(error){setRuleInterpretation({understood:false,reason:error.message});notify(error.message,"error");}
  finally{setBusy(false);}
 }
 async function savePayrollRule(event){
  event.preventDefault();
  if(String(ruleForm.ruleText||"").trim()&&ruleForm.interpretationStatus!=="understood"){notify(tr("اضغط «فهم القاعدة» وراجع التفسير قبل الحفظ.","Click Understand Rule and review its interpretation before saving."),"error");return;}
  const record=Object.assign({},ruleForm,{id:ruleEditingId||undefined,exemptOccurrences:n(ruleForm.exemptOccurrences),thresholdValue:n(ruleForm.thresholdValue),maximumValue:ruleForm.maximumValue===""?null:n(ruleForm.maximumValue),multiplier:n(ruleForm.multiplier),fixedRate:n(ruleForm.fixedRate),active:!!ruleForm.active});
  const result=await perform({action:"save",resource:"payrollRules",record},tr("تم حفظ قاعدة المرتبات.","Payroll rule saved."));
  if(result){setRuleEditingId("");setRuleInterpretation(null);setRuleForm({ruleName:"",ruleText:"",interpretationSummary:"",interpretationVersion:"",interpretationStatus:"",interpretationMethod:"",trigger:"late_minutes",action:"deduction",applicationMode:"per_occurrence",exemptOccurrences:0,thresholdValue:15,maximumValue:"",calculationMethod:"basic_minute",multiplier:1,fixedRate:0,itemType:"lateDeductionHours",active:true,description:""});}
 }
 function editPayrollRule(item){
  setRuleEditingId(item.id);setRuleInterpretation(item.interpretationSummary?{understood:true,summary:item.interpretationSummary,interpretationMethod:item.interpretationMethod||"pattern"}:null);
  setRuleForm(Object.assign({ruleName:"",ruleText:"",interpretationSummary:"",interpretationVersion:"",interpretationStatus:"",interpretationMethod:"",trigger:"late_minutes",action:"deduction",applicationMode:"per_occurrence",exemptOccurrences:0,thresholdValue:0,maximumValue:"",calculationMethod:"basic_minute",multiplier:1,fixedRate:0,itemType:"lateDeductionHours",active:true,description:""},item,{maximumValue:item.maximumValue==null?"":item.maximumValue}));
 }
 async function saveBenefitType(event){
  event.preventDefault();
  const result=await perform({action:"save",resource:"benefitTypes",record:Object.assign({},benefitTypeForm,{id:benefitTypeEditingId||undefined,defaultAmount:n(benefitTypeForm.defaultAmount)})},tr("تم حفظ نوع الميزة.","Benefit type saved."));
  if(result){setBenefitTypeEditingId("");setBenefitTypeForm({code:"",nameAr:"",nameEn:"",description:"",defaultCalculationMethod:"monthly_fixed",defaultAmount:0,unit:"EGP",status:"active"});}
 }
 async function saveEmployeeBenefit(event){
  event.preventDefault();
  const result=await perform({action:"save",resource:"employeeBenefits",record:Object.assign({},benefitForm,{id:benefitAssignmentEditingId||undefined,amount:n(benefitForm.amount),quantity:n(benefitForm.quantity),status:"approved"})},tr(benefitAssignmentEditingId?"تم تعديل الميزة للموظف.":"تم ربط الميزة بالموظف.",benefitAssignmentEditingId?"Employee benefit updated.":"Benefit assigned to employee."));
  if(result){setBenefitAssignmentEditingId("");setBenefitForm({employeeId:"",benefitTypeId:"",amount:0,quantity:1,calculationMethod:"monthly_fixed",effectiveFrom:today(),effectiveTo:"",notes:""});}
 }
 function startBenefitAssignmentEdit(item){setBenefitAssignmentEditingId(item.id);setBenefitForm({employeeId:item.employeeId||"",benefitTypeId:item.benefitTypeId||"",amount:item.amount||0,quantity:item.quantity==null?1:item.quantity,calculationMethod:item.calculationMethod||"monthly_fixed",effectiveFrom:item.effectiveFrom||today(),effectiveTo:item.effectiveTo||"",notes:item.notes||""});}
 async function saveAdjustmentType(event){
  event.preventDefault();
  const result=await perform({action:"save",resource:"payrollAdjustmentTypes",record:Object.assign({},adjustmentTypeForm,{id:adjustmentTypeEditingId||undefined})},tr(adjustmentTypeEditingId?"تم تعديل مؤثر المرتبات.":"تم تكويد مؤثر المرتبات.",adjustmentTypeEditingId?"Payroll item updated.":"Payroll item coded."));
  if(result){setAdjustmentTypeEditingId("");setAdjustmentTypeForm({code:"",nameAr:"",nameEn:"",direction:"deduction",itemType:"otherDeduction",description:"",status:"active"});}
 }
 function startAdjustmentTypeEdit(item){setAdjustmentTypeEditingId(item.id);setAdjustmentTypeForm(Object.assign({code:"",nameAr:"",nameEn:"",direction:"deduction",itemType:"otherDeduction",description:"",status:"active"},item));}
 async function savePayrollAdjustment(event){
  event.preventDefault();
  const choice=payrollAdjustmentTypes.find(item=>item.id===adjustmentForm.typeId&&item.status!=="inactive");
  if(!choice){notify(tr("كوّد نوع المؤثر أولًا ثم اختره من القائمة.","Create an active payroll effect type first, then select it."),"error");return;}
  const record=Object.assign({},adjustmentForm,{id:adjustmentEditingId||undefined,period:String(adjustmentForm.date||"").slice(0,7),type:choice.itemType,typeId:choice.id,typeName:choice.nameAr||choice.nameEn||choice.code,quantity:n(adjustmentForm.quantity),amount:n(adjustmentForm.amount),status:"approved"});
  const result=await perform({action:"save",resource:"payrollAdjustments",record},tr(adjustmentEditingId?"تم تعديل حركة المرتبات.":"تم تسجيل حركة المرتبات.",adjustmentEditingId?"Payroll movement updated.":"Payroll movement recorded."));
  if(result){setAdjustmentEditingId("");setAdjustmentForm({employeeId:"",date:today(),typeId:"",description:"",quantity:1,amount:0,reference:"",notes:""});}
 }
 function startAdjustmentEdit(item){setAdjustmentEditingId(item.id);setAdjustmentForm({employeeId:item.employeeId||"",date:item.date||String(item.period||currentPeriod())+"-01",typeId:item.typeId||"",description:item.description||"",quantity:item.quantity==null?1:item.quantity,amount:item.amount||0,reference:item.reference||"",notes:item.notes||""});}
 async function saveSalaryProfile(event){
  event.preventDefault();
  const result=await perform({action:"saveSalaryProfile",employeeId:salaryForm.employeeId,effectiveFrom:salaryForm.effectiveFrom,basicSalary:n(salaryForm.basicSalary),kpiAmount:n(salaryForm.kpiAmount),reason:salaryForm.reason},tr("تم حفظ المرتب وKPI، وإغلاق فترة المرتب السابق تلقائيًا.","Salary and KPI saved; the previous profile was closed automatically."));
  if(result)setSalaryForm({employeeId:"",effectiveFrom:today(),basicSalary:"",kpiAmount:0,reason:""});
 }
 async function saveAttendance(event){
  event.preventDefault();const employee=employees.find(x=>x.id===attForm.employeeId);
  if(!employee){notify(tr("اختر الموظف أولًا.","Select an employee."),"error");return;}
  const record=Object.assign({},attForm,{id:attEditingId||undefined,employeeCode:employee.code,employeeName:employee.name,source:"manual"});
  const result=await perform({action:"save",resource:"attendance",record},tr("تم حفظ حركة الحضور والانصراف.","Attendance saved."));
  if(result){setAttEditingId("");setAttForm({employeeId:"",date:today(),checkIn:"",checkOut:"",status:"present",description:"",lateWithPermission:false,earlyExitWithPermission:false,permissionNote:""});}
 }
 function startAttendanceEdit(item){setAttEditingId(item.id);setAttForm({employeeId:item.employeeId||"",date:item.date||today(),checkIn:item.checkIn||"",checkOut:item.checkOut||"",status:item.status||"present",description:item.description||item.notes||"",lateWithPermission:!!item.lateWithPermission,earlyExitWithPermission:!!item.earlyExitWithPermission,permissionNote:item.permissionNote||""});}
 async function saveLeave(event){
  event.preventDefault();const employee=employees.find(x=>x.id===leaveForm.employeeId);
  if(!employee){notify(tr("اختر الموظف.","Select an employee."),"error");return;}
  const record=Object.assign({},leaveForm,{id:leaveEditingId||undefined,employeeCode:employee.code,employeeName:employee.name,description:leaveForm.description||"",reason:leaveForm.description||"",paid:!!leaveForm.paid,status:"pending"});
  const result=await perform({action:"save",resource:"leaves",record},tr("تم تسجيل طلب الإجازة للمراجعة.","Leave request submitted for approval."));
  if(result){setLeaveEditingId("");setLeaveForm({employeeId:"",type:"annual",startDate:today(),endDate:today(),days:1,paid:true,description:""});}
 }
 function startLeaveEdit(item){setLeaveEditingId(item.id);setLeaveForm({employeeId:item.employeeId||"",type:item.type||"annual",startDate:item.startDate||today(),endDate:item.endDate||item.startDate||today(),days:item.days||1,paid:!!item.paid,description:item.description||item.reason||""});}
 function inferMapping(headersList){
  const aliases={employeeCode:["employee code","emp code","code","رقم الموظف","كود الموظف","كود العامل","رقم العامل","الرقم الوظيفي"],employeeName:["employee name","name","اسم الموظف","اسم العامل","الاسم"],date:["date","attendance date","work date","التاريخ","تاريخ الحضور","اليوم"],checkIn:["check in","in time","check-in","time in","وقت الحضور","دخول","بصمة دخول","الحضور"],checkOut:["check out","out time","check-out","time out","وقت الانصراف","خروج","بصمة انصراف","الانصراف"],description:["description","statement","notes","reason","البيان","الوصف","ملاحظات"]};
  const norm=v=>String(v||"").toLowerCase().replace(/[\s_\-./\\]+/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي");
  const result={};Object.keys(aliases).forEach(k=>result[k]=headersList.find(x=>aliases[k].some(a=>norm(a)===norm(x)))||"");return result;
 }
 async function parseFile(f){
  setFile(f);setFileRows([]);setHeaders([]);notify("");
  try{
   if(!window.XLSX)throw new Error(tr("مكتبة Excel غير متاحة. أعد تحميل التطبيق.","Excel reader is unavailable. Reload the app."));
   const workbook=window.XLSX.read(await f.arrayBuffer(),{type:"array",cellDates:true}),sheet=workbook.Sheets[workbook.SheetNames[0]];
   if(!sheet)throw new Error(tr("الملف لا يحتوي على ورقة بيانات.","No worksheet found."));
   const matrix=window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:false});
   if(!matrix.length||!matrix[0].length)throw new Error(tr("لا توجد عناوين أعمدة في الصف الأول.","No column headers found."));
   const cols=matrix[0].map((v,i)=>String(v||("Column "+(i+1))).trim());
   const parsed=matrix.slice(1).filter(r=>r.some(v=>String(v||"").trim())).map(r=>Object.fromEntries(cols.map((c,i)=>[c,r[i]===undefined?"":r[i]])));
   setHeaders(cols);setFileRows(parsed);setMapping(inferMapping(cols));notify(tr("تمت قراءة الملف. راجع ربط الأعمدة والمعاينة قبل الاستيراد.","File read. Review column mapping and preview."),"success");
  }catch(error){notify(error.message,"error");}
 }
 function normalizeDate(value){
  const raw=String(value||"").trim();if(/^\d{4}-\d{2}-\d{2}/.test(raw))return raw.slice(0,10);
  if(/^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(raw)){const p=raw.split(/[/-]/);return p[2]+"-"+String(p[1]).padStart(2,"0")+"-"+String(p[0]).padStart(2,"0");}
  return raw;
 }
 async function importFile(){
  if(!mapping.date||(!mapping.employeeCode&&!mapping.employeeName)){notify(tr("حدد عمود التاريخ وكود الموظف أو اسمه.","Map the date and employee code or name columns."),"error");return;}
  const source=fileRows.map(r=>Object.assign({},r,{[mapping.date]:normalizeDate(r[mapping.date])}));
  const result=await perform({action:"importAttendance",fileName:file&&file.name,rows:source,mapping},tr("اكتمل استيراد الحضور. تم استبعاد التكرارات.","Attendance imported; duplicates skipped."));
  if(result){notify(tr("تم الاستيراد: ","Imported: ")+result.batch.insertedRows+tr(" سجل، تكرارات: "," rows, duplicates: ")+result.batch.duplicateRows+tr("، غير مطابق: ","; unmatched: ")+result.batch.unmatchedRows+tr("، غير صالح: ","; invalid: ")+result.batch.invalidRows,"success");setFile(null);setHeaders([]);setFileRows([]);}
 }
 const runForPeriod=runs.find(x=>x.period===period)||currentRun;
 function displayRow(row){
  const totals={perks:0,bonusDays:0,bonusHours:0,projectBonus:0,extraDays:0,extraHours:0,adminDeductionDays:0,adminDeductionHours:0,lateDeductionDays:0,lateDeductionHours:0,advances:0,otherDeductions:0,otherAdditions:0,incentives:0,kpiBonuses:0};
  const map={perk:"perks",bonusDays:"bonusDays",bonusHours:"bonusHours",projectBonus:"projectBonus",extraDays:"extraDays",extraHours:"extraHours",adminDeductionDays:"adminDeductionDays",adminDeductionHours:"adminDeductionHours",lateDeductionDays:"lateDeductionDays",lateDeductionHours:"lateDeductionHours",advance:"advances",otherDeduction:"otherDeductions",otherAddition:"otherAdditions",incentive:"incentives",kpiBonus:"kpiBonuses"};
  (row.lineItems||[]).forEach(item=>{const key=map[item.type];if(key)totals[key]+=n(item.amount);});
  const benefitsTotal=n(row.benefitsTotal)||((row.benefitItems||[]).reduce((sum,item)=>sum+n(item.amount),0));
  const automaticAdmin=n(row.absenceDeduction)+n(row.unpaidLeaveDeduction);
  const automaticLate=n(row.lateDeduction)+n(row.earlyExitDeduction);
  const gross=n(row.basicSalary)+n(row.kpiAmount)+benefitsTotal+totals.perks+totals.bonusDays+totals.bonusHours+totals.projectBonus+totals.extraDays+totals.extraHours+totals.otherAdditions+totals.incentives+totals.kpiBonuses;
  const deductions=automaticAdmin+automaticLate+Object.entries(totals).filter(([key])=>["adminDeductionDays","adminDeductionHours","lateDeductionDays","lateDeductionHours","advances","otherDeductions"].includes(key)).reduce((sum,[,v])=>sum+v,0);
  return Object.assign({},row,totals,{
    benefitsTotal,
    adminDeductionDays:totals.adminDeductionDays+automaticAdmin,
    lateDeductionHours:totals.lateDeductionHours+automaticLate,
    grossSalary:gross,totalDeductions:deductions,netSalary:gross-deductions,
    totalSalary:n(row.basicSalary)+n(row.kpiAmount)+totals.perks+benefitsTotal,
    automaticAdmin,automaticLate
  });
 }
 function payrollTotals(source){
  const view=source.map(displayRow);
  return {gross:view.reduce((s,x)=>s+x.grossSalary,0),deductions:view.reduce((s,x)=>s+x.totalDeductions,0),net:view.reduce((s,x)=>s+x.netSalary,0),basic:view.reduce((s,x)=>s+n(x.basicSalary),0),kpi:view.reduce((s,x)=>s+n(x.kpiAmount),0),benefits:view.reduce((s,x)=>s+n(x.benefitsTotal),0),perk:view.reduce((s,x)=>s+x.perks,0),totalSalary:view.reduce((s,x)=>s+x.totalSalary,0),otherAdditions:view.reduce((s,x)=>s+x.otherAdditions+x.incentives+x.kpiBonuses,0)};
 }
 const payrollHeaders=()=>h("thead",null,
  h("tr",null,h("th",{rowSpan:2},"Code"),h("th",{rowSpan:2},tr("اسم الموظف","Name")),h("th",{colSpan:3},tr("أساس المرتب","Salary basis")),h("th",{rowSpan:2},tr("المزايا","Benefits")),h("th",{rowSpan:2},tr("الإجمالي قبل الخصم","Gross total")),h("th",{rowSpan:2},tr("إضافات أخرى","Other additions")),h("th",{colSpan:4},tr("المكافآت والحوافز","Bonuses & incentives")),h("th",{colSpan:2},tr("الإضافي","Overtime")),h("th",{colSpan:4},tr("الخصومات الإدارية والتأخير","Admin & late deductions")),h("th",{rowSpan:2},tr("السلف","Advance")),h("th",{rowSpan:2},tr("خصومات أخرى","Other deductions")),h("th",{rowSpan:2},tr("الصافي","Net salary")),h("th",{rowSpan:2},tr("تفاصيل","Details"))),
  h("tr",null,...[tr("أساسي","Basic"),"KPI",tr("أساسي + KPI","Basic + KPI"),tr("أيام","Days"),tr("ساعات","Hours"),tr("مشروعات","Projects"),tr("حوافز","Incentives / KPI"),tr("أيام","Days"),tr("ساعات","Hours"),tr("إداري أيام","Admin days"),tr("إداري ساعات","Admin hours"),tr("تأخير أيام","Late days"),tr("تأخير/مبكر ساعات","Late/early hours")].map((x,i)=>h("th",{key:i},x)))
 );
 const payrollTable=source=>{
  const view=source.map(displayRow),total=payrollTotals(source),parts=totalView(source);
  const cell=(v)=>h("td",null,n(v)>0?fmt(v):"—");
  return h("div",{className:"hr-table-wrap"},h("table",{className:"hr-payroll-table",dir:"rtl"},payrollHeaders(),
   h("tbody",null,...view.map(row=>h("tr",{key:row.employeeId},
    h("td",null,row.employeeCode),h("td",{className:"hr-emp"},displayEmployeeName(row)),
    cell(row.basicSalary),cell(row.kpiAmount),cell(n(row.basicSalary)+n(row.kpiAmount)),cell(row.benefitsTotal),cell(row.grossSalary),cell(row.perks+row.otherAdditions),
    cell(row.bonusDays),cell(row.bonusHours),cell(row.projectBonus),cell(row.incentives+row.kpiBonuses),cell(row.extraDays),cell(row.extraHours),
    cell(row.adminDeductionDays),cell(row.adminDeductionHours),cell(row.lateDeductionDays),cell(row.lateDeductionHours),
    cell(row.advances),cell(row.otherDeductions),h("td",{style:{fontWeight:900}},fmt(row.netSalary)),
    h("td",null,button(tr("فتح التفاصيل","Details"),()=>setDetailEmployeeId(detailEmployeeId===row.employeeId?"":row.employeeId)))
   )),
   h("tr",{className:"hr-total-row"},h("td",{colSpan:2},tr("الإجمالي","Total")),cell(total.basic),cell(total.kpi),cell(total.basic+total.kpi),cell(total.benefits),cell(total.gross),cell(total.perk+total.otherAdditions),
     cell(parts.bonusDays),cell(parts.bonusHours),cell(parts.projectBonus),cell(parts.incentives+parts.kpiBonuses),cell(parts.extraDays),cell(parts.extraHours),
     cell(parts.adminDeductionDays),cell(parts.adminDeductionHours),cell(parts.lateDeductionDays),cell(parts.lateDeductionHours),
     cell(parts.advances),cell(parts.otherDeductions),h("td",null,fmt(total.net)),h("td",null,"—"))
   )
  ));
 };
 function totalView(source){return source.map(displayRow).reduce((t,x)=>{["bonusDays","bonusHours","projectBonus","extraDays","extraHours","adminDeductionDays","adminDeductionHours","lateDeductionDays","lateDeductionHours","advances","otherDeductions","otherAdditions","incentives","kpiBonuses"].forEach(k=>t[k]=(t[k]||0)+n(x[k]));return t;},{});}
 const savePayrollDraft=async()=>{
  if(!runForPeriod)return null;
  return await perform({action:"savePayrollDraft",id:runForPeriod.id,rows:payrollRowsForView.map(row=>({employeeId:row.employeeId,lineItems:row.lineItems||[]}))},tr("تم حفظ مسودة المرتبات.","Payroll draft saved."));
 };
 const submitPayroll=async()=>{
  if(!runForPeriod)return;
  setBusy(true);notify("");
  try{
   let saved=await request("/hr",{action:"savePayrollDraft",id:runForPeriod.id,rows:payrollRowsForView.map(row=>({employeeId:row.employeeId,lineItems:row.lineItems||[]}))});
   const submitted=await request("/hr",{action:"submitPayroll",id:runForPeriod.id});
   notify(tr("تم حفظ وإرسال المرتبات لاعتماد HR.","Payroll saved and submitted for HR approval."),"success");
   await refresh();setPayrollRows(submitted.run&&submitted.run.rows||saved.run&&saved.run.rows||[]);
  }catch(error){notify(error.message,"error");}finally{setBusy(false);}
 };
 const submitFinance=async()=>{
  if(!runForPeriod)return;
  if(!window.confirm(tr("سيتم إنشاء قيد يومية من المرتبات المعتمدة وإرساله إلى قائمة المراجعة المالية. لن يُرحّل أي مبلغ قبل اعتماد القيد ماليًا. هل تتابع؟","A journal will be created from this HR-approved payroll and sent to financial review. Nothing posts until the financial reviewer approves it. Continue?")))return;
  setBusy(true);notify("");
  try{const result=await request("/finance",{action:"submitHrPayrollJournal",payrollRunId:runForPeriod.id});notify(tr("تم إرسال قيد المرتبات للمراجعة المالية. رقم المستند: ","Payroll journal submitted to financial review. Document: ")+result.id,"success");await refresh();}
  catch(error){notify(error.message,"error");}finally{setBusy(false);}
 };
 const addLineItem=(employeeId)=>{
  const row=payrollRowsForView.find(x=>x.employeeId===employeeId);if(!row)return;
  const item={id:"li_"+Math.random().toString(36).slice(2,10),type:"bonusDays",description:"",quantity:0,amount:0};
  setPayrollRows(old=>old.map(x=>x.employeeId===employeeId?Object.assign({},x,{lineItems:[...(x.lineItems||[]),item]}):x));
 };
 const updateLineItem=(employeeId,lineId,key,value)=>{
  setPayrollRows(old=>old.map(row=>row.employeeId!==employeeId?row:Object.assign({},row,{lineItems:(row.lineItems||[]).map(item=>item.id!==lineId?item:Object.assign({},item,{[key]:key==="quantity"||key==="amount"?n(value):value}))})));
 };
 const removeLineItem=(employeeId,lineId)=>{
  setPayrollRows(old=>old.map(row=>row.employeeId!==employeeId?row:Object.assign({},row,{lineItems:(row.lineItems||[]).filter(item=>item.id!==lineId)})));
 };
 const attendanceView=()=>{
  const matched=attendance.filter(x=>!search||[x.employeeCode,x.employeeName,x.date,x.status,x.description,x.notes,x.permissionNote].join(" ").toLowerCase().includes(search.toLowerCase())).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const leaveRows=leaves.filter(x=>leaveFilter==="all"||x.status===leaveFilter).slice().sort((a,b)=>String(b.startDate).localeCompare(String(a.startDate)));
  return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
   h("div",{className:"hr-metrics"},[
    [tr("إجمالي الموظفين","Active employees"),employees.filter(x=>x.status!=="inactive").length],
    [tr("حضور اليوم","Present today"),attendance.filter(x=>x.date===today()&&x.status!=="absent").length],
    [tr("غياب مسجل اليوم","Recorded absences"),attendance.filter(x=>x.date===today()&&x.status==="absent").length],
    [tr("طلبات إجازة معلقة","Pending leaves"),leaves.filter(x=>x.status==="pending").length]
   ].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},x[0]),h("div",{className:"hr-metric-value"},x[1])))),
   can("hr_attendance","add")&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("تسجيل الحضور والانصراف والتأخير والغياب","Attendance, lateness, departure and absence")),
    h("form",{className:"hr-grid",onSubmit:saveAttendance},
     searchSelect(tr("الموظف","Employee"),attForm.employeeId,v=>setAttForm(o=>Object.assign({},o,{employeeId:v})),employeeOptions),
     field(tr("التاريخ","Date"),attForm.date,v=>setAttForm(o=>Object.assign({},o,{date:v})),{type:"date"}),
     select(tr("الحالة","Status"),attForm.status,v=>setAttForm(o=>Object.assign({},o,{status:v})),[["present",tr("حضور","Present")],["absent",tr("غياب","Absent")]]),
     field(tr("وقت الحضور","Check-in"),attForm.checkIn,v=>setAttForm(o=>Object.assign({},o,{checkIn:v})),{type:"time"}),
     field(tr("وقت الانصراف","Check-out"),attForm.checkOut,v=>setAttForm(o=>Object.assign({},o,{checkOut:v})),{type:"time"}),
     h("label",{className:"hr-field"},h("span",null,tr("تأخير بإذن","Late with permission")),h("input",{type:"checkbox",checked:!!attForm.lateWithPermission,onChange:e=>setAttForm(o=>Object.assign({},o,{lateWithPermission:e.target.checked}))})),
     h("label",{className:"hr-field"},h("span",null,tr("انصراف مبكر بإذن","Early exit with permission")),h("input",{type:"checkbox",checked:!!attForm.earlyExitWithPermission,onChange:e=>setAttForm(o=>Object.assign({},o,{earlyExitWithPermission:e.target.checked}))})),
     field(tr("البيان","Description"),attForm.description,v=>setAttForm(o=>Object.assign({},o,{description:v}))),
     field(tr("بيان الإذن","Permission note"),attForm.permissionNote,v=>setAttForm(o=>Object.assign({},o,{permissionNote:v}))),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy},attEditingId?tr("حفظ التعديل","Save changes"):tr("حفظ الحركة","Save attendance")),attEditingId?button(tr("إلغاء","Cancel"),()=>{setAttEditingId("");setAttForm({employeeId:"",date:today(),checkIn:"",checkOut:"",status:"present",description:"",lateWithPermission:false,earlyExitWithPermission:false,permissionNote:""});}):null)
    )
   ),
   can("hr_attendance","add")&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("استيراد ملف ماكينة البصمة","Import attendance machine file")),h("div",{className:"hr-rule-note"},tr("يدعم Excel وCSV مع مطابقة مرنة للأعمدة حسب عناوينها أو اختيارها يدويًا. يعرض معاينة قبل الاستيراد ويستبعد السجلات المكررة.","Excel/CSV import with flexible column mapping, preview and duplicate protection.")),
    h("div",{className:"hr-inline",style:{marginTop:"8px"}},h("input",{type:"file",accept:".xlsx,.xls,.csv",onChange:e=>{const f=e.target.files&&e.target.files[0];if(f)void parseFile(f);e.target.value="";}}),file&&h("span",{className:"hr-muted"},file.name)),
    headers.length>0&&h(React.Fragment,null,
     h("div",{className:"hr-import-map",style:{marginTop:"9px"}},[["employeeCode","كود الموظف"],["employeeName","اسم الموظف"],["date","التاريخ"],["checkIn","دخول"],["checkOut","انصراف"],["description","البيان"]].map(x=>select(tr(x[1],x[1]),mapping[x[0]],v=>setMapping(o=>Object.assign({},o,{[x[0]]:v})),[["","—"],...headers.map(y=>[y,y])]))),
     h("div",{className:"hr-preview"},table(["#",...headers],fileRows.slice(0,8).map((r,i)=>h("tr",{key:i},h("td",null,i+1),...headers.map((head,j)=>h("td",{key:j},String(r[head]??"")))))),
     h("div",{className:"hr-inline"},h("span",{className:"hr-muted"},tr("عدد الصفوف: ","Rows: ")+fileRows.length),button(tr("تأكيد الاستيراد","Import rows"),()=>void importFile(),"primary",busy||!fileRows.length))
    )
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("دفعات ملفات البصمة واعتمادها","Attendance import batches and approval")),
    h("div",{className:"hr-rule-note"},tr("أي ملف بصمة جديد يُحفظ كدفعة معلقة ولا يدخل في حساب المرتبات حتى تعتمد الدفعة. يمكن اعتماد كل دفعة بعد مراجعة السجلات والتكرارات.","Every new machine file is saved as pending and excluded from payroll until the batch is approved. Review rows and duplicates before approving.")),
    table(["الملف","تاريخ الرفع","صفوف الملف","تم إضافتها","تكرارات","غير مطابقة","غير صالحة","الحالة","الإجراء"].map(x=>tr(x,x)),attendanceImports.slice().sort((a,b)=>n(b.importedAt)-n(a.importedAt)).map(batch=>h("tr",{key:batch.id},h("td",null,batch.fileName),h("td",null,batch.importedAt?new Date(batch.importedAt).toLocaleString():"—"),h("td",null,batch.totalRows),h("td",null,batch.insertedRows),h("td",null,batch.duplicateRows),h("td",null,batch.unmatchedRows),h("td",null,batch.invalidRows),h("td",null,statusText(batch.status)),h("td",null,batch.status==="pending"&&can("hr_attendance","approve")?button(tr("اعتماد الدفعة","Approve batch"),()=>{if(confirm(tr("اعتماد سجلات هذه الدفعة لتدخل في حساب المرتبات؟","Approve this batch so its attendance records can affect payroll?")))void perform({action:"approveAttendanceBatch",id:batch.id},tr("تم اعتماد دفعة البصمة. أعد احتساب مسودة المرتبات لتطبيقها.","Attendance batch approved. Recalculate payroll to apply it."));},"success"):h("span",{className:"hr-muted"},batch.approvedAt?tr("معتمدة","Approved"):"—")))))
   ),
   can("hr_attendance","add")&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("الإجازات والأذون","Leaves and permissions")),
    h("div",{className:"hr-rule-note"},tr("الرصيد السنوي 21 يومًا يضاف في أول يناير، والرصيد غير المستخدم يرحّل للسنة التالية. تُخصم الإجازات السنوية المعتمدة فقط من رصيد السنوي.","Annual leave accrues 21 days on January 1; unused balance carries forward. Only approved annual leave consumes this balance.")),
    h("form",{className:"hr-grid",onSubmit:saveLeave},
     searchSelect(tr("الموظف","Employee"),leaveForm.employeeId,v=>setLeaveForm(o=>Object.assign({},o,{employeeId:v})),employeeOptions),
     select(tr("النوع","Type"),leaveForm.type,v=>setLeaveForm(o=>Object.assign({},o,{type:v,paid:["annual","sick_paid","official"].includes(v)})),[["annual",tr("سنوية","Annual")],["sick_paid",tr("مرضية مدفوعة","Paid sick")],["sick_unpaid",tr("مرضية بدون أجر","Unpaid sick")],["unpaid",tr("بدون أجر","Unpaid")],["official",tr("رسمية","Official")]]),
     field(tr("من","From"),leaveForm.startDate,v=>setLeaveForm(o=>Object.assign({},o,{startDate:v})),{type:"date"}),
     field(tr("إلى","To"),leaveForm.endDate,v=>setLeaveForm(o=>Object.assign({},o,{endDate:v})),{type:"date"}),
     field(tr("الأيام","Days"),leaveForm.days,v=>setLeaveForm(o=>Object.assign({},o,{days:v})),{type:"number",min:.5,step:.5}),
     field(tr("البيان / سبب الإجازة","Statement / leave reason"),leaveForm.description,v=>setLeaveForm(o=>Object.assign({},o,{description:v}))),
     h("label",{className:"hr-inline"},h("input",{type:"checkbox",checked:!!leaveForm.paid,onChange:e=>setLeaveForm(o=>Object.assign({},o,{paid:e.target.checked}))}),tr("مدفوعة الأجر","Paid")),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_attendance","add")&&!leaveEditingId)||(!can("hr_attendance","edit")&&!!leaveEditingId)},leaveEditingId?tr("حفظ تعديل الطلب","Save leave changes"):tr("تسجيل الطلب","Submit request")),leaveEditingId?button(tr("إلغاء","Cancel"),()=>{setLeaveEditingId("");setLeaveForm({employeeId:"",type:"annual",startDate:today(),endDate:today(),days:1,paid:true,description:""});}):null)
    )
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("سجل الحضور","Attendance register")),field(tr("بحث","Search"),search,setSearch),
    table(["الموظف","التاريخ","دخول","انصراف","الحالة","البيان","إذن تأخير","إذن مبكر","الإجراء"].map(x=>tr(x,x)),matched.slice(0,140).map(row=>h("tr",{key:row.id},h("td",null,(row.employeeCode||"")+" — "+(row.employeeName||"")),h("td",null,row.date),h("td",null,row.checkIn||"—"),h("td",null,row.checkOut||"—"),h("td",null,statusText(row.status)+" · "+statusText(row.approvalStatus||"approved")),h("td",null,row.description||row.notes||"—"),h("td",null,row.lateWithPermission?"✓":"—"),h("td",null,row.earlyExitWithPermission?"✓":"—"),h("td",null,h("div",{className:"hr-actions"},row.approvalStatus==="pending"&&can("hr_attendance","approve")?button(tr("اعتماد","Approve"),()=>void perform({action:"approveAttendance",id:row.id},tr("تم اعتماد الحضور وسيؤثر في المرتب عند إعادة الاحتساب.","Attendance approved; it will affect payroll when recalculated.")),"success"):null,can("hr_attendance","edit")?button(tr("تعديل","Edit"),()=>startAttendanceEdit(row)):null,can("hr_attendance","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف الحركة؟","Delete attendance?")))void perform({action:"delete",resource:"attendance",id:row.id},tr("تم الحذف.","Deleted."));},"danger"):null))))),
    h("div",{className:"hr-section-title"},tr("طلبات الإجازات","Leave requests")),
    select(tr("الحالة","Status"),leaveFilter,v=>setLeaveFilter(v),[["all",tr("الكل","All")],["pending",tr("معلقة","Pending")],["approved",tr("معتمدة","Approved")],["rejected",tr("مرفوضة","Rejected")]]),
    table(["الموظف","النوع","من","إلى","أيام","الأجر","البيان","الحالة","الإجراء"].map(x=>tr(x,x)),leaveRows.map(row=>h("tr",{key:row.id},h("td",null,(row.employeeCode||"")+" — "+(row.employeeName||"")),h("td",null,statusText(row.type)),h("td",null,row.startDate),h("td",null,row.endDate),h("td",null,row.days),h("td",null,row.paid?tr("مدفوعة","Paid"):tr("غير مدفوعة","Unpaid")),h("td",null,row.description||row.reason||"—"),h("td",null,statusText(row.status)),h("td",null,h("div",{className:"hr-actions"},row.status==="pending"&&can("hr_attendance","edit")?button(tr("تعديل","Edit"),()=>startLeaveEdit(row)):null,row.status==="pending"&&can("hr_attendance","approve")?button(tr("اعتماد","Approve"),()=>void perform({action:"approveLeave",id:row.id},tr("تم اعتماد الإجازة.","Leave approved.")),"success"):null,can("hr_attendance","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف الطلب؟","Delete request?")))void perform({action:"delete",resource:"leaves",id:row.id},tr("تم الحذف.","Deleted."));},"danger"):null)))))))
  );
 };
 const payrollView=()=>{
  const run=runForPeriod,viewRows=payrollRowsForView,totals=payrollTotals(viewRows);
  const selected=viewRows.find(x=>x.employeeId===detailEmployeeId);
  const editAllowed=run&&["draft","returned"].includes(run.status)&&(can("hr_payroll","edit")||can("hr_payroll","add"));
  return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("كشف المرتبات الفعلية","Actual monthly payroll")),h("div",{className:"hr-inline"},field(tr("شهر المرتب","Payroll month"),period,setPeriod,{type:"month"}),button(tr("احتساب / تحديث المسودة","Calculate / refresh draft"),()=>void perform({action:"calculatePayroll",period},tr("تم احتساب المسودة باستخدام المرتب الساري خلال الشهر الميلادي المحدد.","Draft calculated using the salary profiles effective during the selected calendar month.")),"primary",busy||!can("hr_payroll","add")),button(tr("تحديث","Refresh"),refresh,"",busy))),
   run&&h(React.Fragment,null,
    h("div",{className:"hr-metrics"},[[tr("المرتب الأساسي","Basic salary"),totals.basic],[tr("إجمالي المزايا المستقلة","Separate benefits"),totals.benefits],[tr("الإجمالي قبل الخصومات","Gross payroll"),totals.gross],[tr("إجمالي الخصومات","Deductions"),totals.deductions],[tr("صافي المرتبات","Net payroll"),totals.net],[tr("عدد الموظفين","Employees"),viewRows.length]].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},x[0]),h("div",{className:"hr-metric-value"},i===5?x[1]:fmt(x[1]))))),
    h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},h("span",null,tr("كشف المرتبات التفصيلي","Detailed salary statement")),h("span",{className:"hr-pill "+(run.status==="hr_approved"||run.status==="financial_posted"?"approved":run.status==="review"||run.status==="finance_pending"?"review":"")},statusText(run.status))),
     h("div",{className:"hr-rule-note"},tr("الفترة من ","Period from ")+run.periodStart+tr(" إلى "," to ")+run.periodEnd+tr(". المرتب الأول للعرض فقط. الأساسي هو أساس حساب النسب والخصومات والإضافي، وKPI والمزايا تُضاف كبنود مستقلة. الموظف المنضم أو المنتهي تعاقده خلال الشهر يُحتسب له الأساسي عن أيام خدمته فقط.",". First salary is display-only. Basic salary is the sole base for percentages, deductions and overtime; KPI and benefits are separate additions. Employees hired or terminated during the month are prorated to service days.")),
      run.warnings&&run.warnings.length?h("div",{className:"hr-notice"},run.warnings.map((w,i)=>h("div",{key:i},w))):null,
     payrollTable(viewRows),
     selected&&h("div",{className:"hr-subpanel",style:{marginTop:"10px"}},h("div",{className:"hr-section-title"},tr("تفاصيل المكافآت والإضافي والخصومات — ","Bonus, overtime and deduction details — ")+displayEmployeeName(selected)),
      h("div",{className:"hr-muted"},tr("أضف أكثر من بند لكل نوع مع وصف وكمية وقيمة. تُجمع البنود تلقائيًا في الأعمدة الرئيسية. المزايا المفصلة أدناه لا تدخل في أساس أي معادلة.","Add multiple lines per category with description, quantity and amount. Benefits listed below are excluded from all calculation bases.")),
      h("div",{className:"hr-detail"},h("div",{className:"hr-subtitle"},tr("مزايا الموظف — إضافة مستقلة","Employee benefits — separate additions")),table(["الميزة","طريقة الحساب","الأيام","القيمة"].map(x=>tr(x,x)),(selected.benefitItems||[]).map(item=>h("tr",{key:item.id},h("td",null,props.rtl===false?item.nameEn:item.nameAr),h("td",null,(benefitMethods.find(x=>x[0]===item.method)||[item.method,item.method])[1]),h("td",null,item.eligibleDays),h("td",null,fmt(item.amount))))),
      (selected.lineItems||[]).map(item=>h("div",{className:"hr-item-row",key:item.id},
       select(tr("النوع","Type"),item.type,value=>updateLineItem(selected.employeeId,item.id,"type",value),lineTypes,!editAllowed),
       field(tr("البيان","Description"),item.description,value=>updateLineItem(selected.employeeId,item.id,"description",value),{disabled:!editAllowed}),
       field(tr("الكمية","Quantity"),item.quantity,value=>updateLineItem(selected.employeeId,item.id,"quantity",value),{type:"number",min:0,step:.01,disabled:!editAllowed}),
       field(tr("القيمة","Amount"),item.amount,value=>updateLineItem(selected.employeeId,item.id,"amount",value),{type:"number",min:0,step:.01,disabled:!editAllowed}),
       button(tr("حذف","Remove"),()=>removeLineItem(selected.employeeId,item.id),"danger",!editAllowed)
      )),
      h("div",{className:"hr-inline"},button(tr("إضافة بند","Add line"),()=>addLineItem(selected.employeeId),"primary",!editAllowed),h("span",{className:"hr-muted"},tr("الخصم التلقائي الناتج عن الحضور والتأخير: ","Automatic attendance deductions: ")+fmt(n(selected.absenceDeduction)+n(selected.unpaidLeaveDeduction)+n(selected.lateDeduction)+n(selected.earlyExitDeduction))))
     ),
     h("div",{className:"hr-inline",style:{marginTop:"10px"}},
      ["draft","returned"].includes(run.status)&&(can("hr_payroll","edit")||can("hr_payroll","add"))?button(tr("حفظ مسودة","Save draft"),savePayrollDraft,"",busy):null,
      ["draft","returned"].includes(run.status)&&can("hr_payroll","add")?button(tr("حفظ وإرسال للاعتماد","Save & submit for approval"),submitPayroll,"primary",busy):null,
      ["hr_approved","finance_returned"].includes(run.status)&&can("hr_payroll","sendFinance")?button(run.status==="finance_returned"?tr("إعادة إرسال القيد بعد التصحيح","Resubmit corrected journal"):tr("إرسال للمراجعة المالية كقيد يومية","Send to financial review as journal"),submitFinance,"success",busy):null,
      run.status==="finance_returned"&&run.financialReviewReason&&h("div",{className:"hr-notice error"},run.financialReviewReason),
      run.status==="finance_pending"&&h("span",{className:"hr-pill review"},tr("القيد في قائمة المراجعة المالية","Journal is in financial review")),
      run.status==="financial_posted"&&h("span",{className:"hr-pill approved"},tr("تم اعتماد القيد ماليًا وترحيله","Financial journal posted"))
     )
    ),
    h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("سجل كشوف المرتبات","Payroll history")),table(["الشهر","عدد الموظفين","الإجمالي","الخصومات","الصافي","الحالة"].map(x=>tr(x,x)),runs.slice().sort((a,b)=>String(b.period).localeCompare(String(a.period))).map(item=>h("tr",{key:item.id},h("td",null,item.period),h("td",null,item.employeeCount),h("td",null,fmt(item.grossTotal)),h("td",null,fmt(item.deductionsTotal)),h("td",null,fmt(item.netTotal)),h("td",null,statusText(item.status)))))
   ),
   !run&&h("section",{className:"hr-card hr-muted"},tr("لا يوجد كشف لهذا الشهر. أكمل بيانات الموظفين والمرتبات الأساسية والقواعد ثم اضغط احتساب.","No payroll exists for this month. Complete employee salary profiles and rules, then calculate."))
  )));
 };
 const approvalView=()=>{
  const allRuns=runs.slice().sort((a,b)=>String(b.period||"").localeCompare(String(a.period||"")));
  const pending=allRuns.filter(run=>run.status==="review");
  const selected=allRuns.find(run=>run.id===selectedApprovalRunId)||pending[0]||allRuns[0]||null;
  const canReview=selected&&selected.status==="review"&&can("hr_payroll_approval","approve");
  return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("اعتماد المرتبات والمكافآت","Payroll and bonus approval")),
    h("div",{className:"hr-rule-note"},tr("تعرض هذه الشاشة جميع كشوف المرتبات وحالاتها، وليس الكشوف المنتظرة فقط. يظهر زر الاعتماد أو الإرجاع عندما تكون حالة الكشف بانتظار اعتماد HR. اعتماد HR لا ينشئ قيدًا ماليًا؛ الإرسال للمراجعة المالية مرحلة منفصلة.","This screen lists all payroll runs and statuses, not only pending ones. Approve/return actions appear only for payrolls awaiting HR approval. HR approval does not create a financial journal; finance submission is separate.")),
    h("div",{className:"hr-metrics"},[
     [tr("كشوف بانتظار الاعتماد","Awaiting HR approval"),pending.length],
     [tr("إجمالي الكشوف","All payroll runs"),allRuns.length],
     [tr("آخر شهر محسوب","Latest payroll month"),allRuns[0]&&allRuns[0].period||"—"]
    ].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},x[0]),h("div",{className:"hr-metric-value"},x[1])))),
    table(["الشهر","عدد الموظفين","الإجمالي","الخصومات","الصافي","الحالة","فتح الكشف"].map(x=>tr(x,x)),allRuns.map(item=>h("tr",{key:item.id},
     h("td",null,item.period),h("td",null,item.employeeCount),h("td",null,fmt(item.grossTotal)),h("td",null,fmt(item.deductionsTotal)),h("td",null,fmt(item.netTotal)),h("td",null,statusText(item.status)),
     h("td",null,button(item.status==="review"?tr("مراجعة واعتماد","Review & approve"):tr("عرض التفاصيل","View details"),()=>{setSelectedApprovalRunId(item.id);setReviewNote(item.reviewNote||"");}))
    ))),
    !allRuns.length&&h("div",{className:"hr-muted"},tr("لا توجد كشوف مرتبات حتى الآن. احسب مسودة من شاشة المرتبات الفعلية ثم أرسلها للاعتماد لتظهر هنا.","No payroll runs yet. Calculate a draft from Actual Payroll and submit it for approval to make it appear here."))
   ),
   selected&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("تفاصيل كشف شهر ","Payroll details for ")+selected.period,h("span",{className:"hr-pill "+(selected.status==="hr_approved"||selected.status==="financial_posted"?"approved":selected.status==="review"||selected.status==="finance_pending"?"review":"")},statusText(selected.status))),
    payrollTable(selected.rows||[]),
    h("div",{className:"hr-subpanel"},h("div",{className:"hr-subtitle"},tr("تفاصيل بنود كل موظف","Per-employee payroll line details")),
     (selected.rows||[]).map(row=>h("div",{key:row.employeeId},h("div",{className:"hr-subtitle"},(row.employeeCode||"")+" — "+row.employeeName),table(["النوع","البيان","الكمية","القيمة"].map(x=>tr(x,x)),(row.lineItems||[]).map(item=>h("tr",{key:item.id},h("td",null,item.typeName||typeLabel(item.type)),h("td",null,item.description||"—"),h("td",null,item.quantity),h("td",null,fmt(item.amount)))))))),
    selected.reviewNote&&h("div",{className:"hr-notice"},tr("ملاحظات سابقة: ","Previous review notes: ")+selected.reviewNote),
    canReview&&textArea(tr("ملاحظات المراجع / أسباب الإرجاع","Reviewer notes / return reasons"),reviewNote,setReviewNote),
    canReview&&h("div",{className:"hr-inline",style:{marginTop:"9px"}},
     button(tr("حفظ وإرجاع لمسؤول المرتبات","Save & return to payroll preparer"),()=>void perform({action:"returnPayroll",id:selected.id,note:reviewNote},tr("تم حفظ الملاحظات وإرجاع الكشف لمسؤول المرتبات.","Notes saved and payroll returned to preparer.")),"",busy),
     button(tr("اعتماد المرتبات والمكافآت","Approve payroll and bonuses"),()=>{if(confirm(tr("تأكيد اعتماد المرتبات إداريًا؟ لن يتم إنشاء قيد مالي في هذه المرحلة.","Confirm HR approval? No financial journal is created at this stage.")))void perform({action:"approvePayroll",id:selected.id,note:reviewNote},tr("تم اعتماد المرتبات من HR.","Payroll approved by HR."));},"success",busy)
    ),
    selected.status!=="review"&&h("div",{className:"hr-notice"},tr("هذا الكشف ليس بانتظار اعتماد HR حاليًا. الحالة: ","This payroll is not awaiting HR approval. Current status: ")+statusText(selected.status))
   )
  );
 };
  const benefitsView=()=>{
  const typeMap=Object.fromEntries(benefitTypes.map(item=>[item.id,item]));
  const assigned=employeeBenefits.slice().sort((a,b)=>String(b.effectiveFrom||"").localeCompare(String(a.effectiveFrom||"")));
  const reportTotal=benefitsReport.reduce((sum,item)=>sum+n(item.benefitsTotal),0);
  const beneficiaries=benefitsReport.filter(item=>n(item.benefitsTotal)>0).length;
  const benefitDetailRows=benefitsReport.flatMap(person=>(person.benefitItems||[]).map(item=>h("tr",{key:person.employee.id+"-"+item.id},
   h("td",null,person.employee.code),h("td",null,props.rtl===false?person.employee.nameEn||person.employee.nameAr:person.employee.nameAr||person.employee.nameEn),
   h("td",null,props.rtl===false?item.nameEn||item.nameAr:item.nameAr||item.nameEn),
   h("td",null,(benefitMethods.find(x=>x[0]===item.method)||[item.method,item.method])[1]),
   h("td",null,item.eligibleDays),h("td",null,fmt(item.amount))
  )));
  return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
   dataStatus(tr("بيانات شاشة المزايا","Benefits screen data"),[[tr("الموظفون","Employees"),employees.length],[tr("أنواع المزايا","Benefit options"),benefitTypes.length],[tr("تخصيصات الموظفين","Employee assignments"),employeeBenefits.length],[tr("سجلات التقرير","Report employees"),benefitsReport.length]],refreshCurrentScreen),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("1. تكويد خيارات وأنواع المزايا","1. Benefit types and options")),
    h("div",{className:"hr-rule-note"},tr("عرّف كل ميزة مرة واحدة مثل بدل الهاتف أو الانتقالات أو الوجبة. هذه بيانات ثابتة للاختيار منها عند تخصيص الميزة للموظف، ولا تُصرف إلا بعد تخصيصها.","Create each benefit once (phone, transport, meals, etc.). These are reusable options; a benefit is paid only after it is assigned to an employee.")),
    h("form",{className:"hr-grid",onSubmit:saveBenefitType},
     field(tr("كود الميزة","Benefit code"),benefitTypeForm.code,v=>setBenefitTypeForm(o=>Object.assign({},o,{code:v})),{required:true}),
     field(tr("اسم الميزة بالعربية","Arabic benefit name"),benefitTypeForm.nameAr,v=>setBenefitTypeForm(o=>Object.assign({},o,{nameAr:v})),{required:true}),
     field(tr("اسم الميزة بالإنجليزية","English benefit name"),benefitTypeForm.nameEn,v=>setBenefitTypeForm(o=>Object.assign({},o,{nameEn:v}))),
     searchSelect(tr("طريقة الحساب الافتراضية","Default calculation method"),benefitTypeForm.defaultCalculationMethod,v=>setBenefitTypeForm(o=>Object.assign({},o,{defaultCalculationMethod:v})),benefitMethods),
     field(tr("القيمة الافتراضية","Default value"),benefitTypeForm.defaultAmount,v=>setBenefitTypeForm(o=>Object.assign({},o,{defaultAmount:v})),{type:"number",min:0,step:.01}),
     searchSelect(tr("وحدة القياس","Unit"),benefitTypeForm.unit,v=>setBenefitTypeForm(o=>Object.assign({},o,{unit:v})),benefitUnitOptions,tr("اختر أو أضف وحدة جديدة","Choose or add a unit"),true),
     field(tr("البيان والتفاصيل","Description and details"),benefitTypeForm.description,v=>setBenefitTypeForm(o=>Object.assign({},o,{description:v}))),
     select(tr("الحالة","Status"),benefitTypeForm.status,v=>setBenefitTypeForm(o=>Object.assign({},o,{status:v})),[["active",tr("نشطة","Active")],["inactive",tr("غير نشطة","Inactive")]]),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_benefits","add")&&!can("hr_benefits","edit"))},benefitTypeEditingId?tr("حفظ تعديل نوع الميزة","Save benefit type"):tr("إضافة نوع ميزة","Add benefit type")),benefitTypeEditingId?button(tr("إلغاء","Cancel"),()=>{setBenefitTypeEditingId("");setBenefitTypeForm({code:"",nameAr:"",nameEn:"",description:"",defaultCalculationMethod:"monthly_fixed",defaultAmount:0,unit:"EGP",status:"active"});}):null)
    ),
    table(["الكود","الميزة بالعربية","الميزة بالإنجليزية","التفاصيل","طريقة الحساب","القيمة الافتراضية","الحالة","إجراء"].map(x=>tr(x,x)),benefitTypes.map(item=>h("tr",{key:item.id},
     h("td",null,item.code),h("td",null,item.nameAr||"—"),h("td",null,item.nameEn||"—"),h("td",null,item.description||"—"),
     h("td",null,(benefitMethods.find(x=>x[0]===item.defaultCalculationMethod)||[item.defaultCalculationMethod,item.defaultCalculationMethod])[1]),
     h("td",null,fmt(item.defaultAmount)),h("td",null,statusText(item.status)),
     h("td",null,can("hr_benefits","edit")?button(tr("تعديل","Edit"),()=>{setBenefitTypeEditingId(item.id);setBenefitTypeForm(Object.assign({code:"",nameAr:"",nameEn:"",description:"",defaultCalculationMethod:"monthly_fixed",defaultAmount:0,unit:"EGP",status:"active"},item));}):"—")
    )))
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("2. تخصيص المزايا للموظفين","2. Assign benefits to employees")),
    h("div",{className:"hr-rule-note"},tr("اختر الميزة والموظف وحدد القيمة وطريقة الحساب وفترة السريان. تُضاف القيمة المحسوبة تلقائيًا إلى كشف المرتب خلال فترة الاستحقاق، ولا تدخل في أساس حساب الخصومات أو الإضافي أو النسب. التعديل لا يغيّر كشوفًا دخلت المراجعة أو الاعتماد.","Select an employee and benefit, then set its amount, calculation method and effective dates. The calculated benefit is added to payroll during its effective period and never enters the base for deductions, overtime or percentages. Locked payroll periods cannot be changed.")),
    h("form",{className:"hr-grid",onSubmit:saveEmployeeBenefit,style:{marginTop:"9px"}},
     searchSelect(tr("الموظف","Employee"),benefitForm.employeeId,v=>setBenefitForm(o=>Object.assign({},o,{employeeId:v})),employeeOptions),
     searchSelect(tr("نوع الميزة","Benefit type"),benefitForm.benefitTypeId,v=>{const type=typeMap[v];setBenefitForm(o=>Object.assign({},o,{benefitTypeId:v,amount:type?type.defaultAmount||0:o.amount,calculationMethod:type?type.defaultCalculationMethod||"monthly_fixed":o.calculationMethod}));},benefitTypeOptions),
     searchSelect(tr("طريقة الحساب","Calculation method"),benefitForm.calculationMethod,v=>setBenefitForm(o=>Object.assign({},o,{calculationMethod:v})),benefitMethods),
     field(tr("القيمة / النسبة / سعر الوحدة","Value / percent / unit rate"),benefitForm.amount,v=>setBenefitForm(o=>Object.assign({},o,{amount:v})),{type:"number",min:0,step:.01}),
     field(tr("الكمية","Quantity"),benefitForm.quantity,v=>setBenefitForm(o=>Object.assign({},o,{quantity:v})),{type:"number",min:0,step:.01}),
     field(tr("بداية السريان","Effective from"),benefitForm.effectiveFrom,v=>setBenefitForm(o=>Object.assign({},o,{effectiveFrom:v})),{type:"date"}),
     field(tr("نهاية السريان (اختياري)","Effective to (optional)"),benefitForm.effectiveTo,v=>setBenefitForm(o=>Object.assign({},o,{effectiveTo:v})),{type:"date"}),
     field(tr("البيان","Statement"),benefitForm.notes,v=>setBenefitForm(o=>Object.assign({},o,{notes:v}))),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_benefits","add")&&!can("hr_benefits","edit"))},benefitAssignmentEditingId?tr("حفظ تعديل الميزة","Save benefit assignment"):tr("إضافة الميزة للموظف","Assign benefit")),benefitAssignmentEditingId?button(tr("إلغاء","Cancel"),()=>{setBenefitAssignmentEditingId("");setBenefitForm({employeeId:"",benefitTypeId:"",amount:0,quantity:1,calculationMethod:"monthly_fixed",effectiveFrom:today(),effectiveTo:"",notes:""});}):null)
    ),
    table(["كود الموظف","الموظف","الميزة","القيمة / النسبة","الكمية","طريقة الحساب","من","إلى","البيان","الحالة","إجراءات"].map(x=>tr(x,x)),assigned.map(item=>{
     const type=typeMap[item.benefitTypeId]||{};
     return h("tr",{key:item.id},h("td",null,item.employeeCode),h("td",null,item.employeeName||"—"),
      h("td",null,props.rtl===false?type.nameEn||type.nameAr:type.nameAr||type.nameEn),h("td",null,fmt(item.amount)),h("td",null,item.quantity),
      h("td",null,(benefitMethods.find(x=>x[0]===item.calculationMethod)||[item.calculationMethod,item.calculationMethod])[1]),
      h("td",null,item.effectiveFrom),h("td",null,item.effectiveTo||tr("مفتوحة","Open")),h("td",null,item.notes||"—"),h("td",null,statusText(item.status)),
      h("td",null,h("div",{className:"hr-actions"},can("hr_benefits","edit")?button(tr("تعديل","Edit"),()=>startBenefitAssignmentEdit(item)):null,can("hr_benefits","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف تخصيص الميزة؟","Delete benefit assignment?")))void perform({action:"delete",resource:"employeeBenefits",id:item.id},tr("تم حذف تخصيص الميزة.","Benefit assignment deleted."));},"danger"):null))
     );
    }))
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("3. تقرير مزايا كل موظف وإجماليها في كشف الشهر","3. Monthly benefit report by employee")),
    h("div",{className:"hr-inline"},field(tr("شهر التقرير","Report month"),benefitReportPeriod,setBenefitReportPeriod,{type:"month"}),button(tr("تحديث التقرير","Refresh report"),loadBenefitsReport,"",busy)),
    h("div",{className:"hr-rule-note"},tr("التقرير يستخدم نفس طريقة الحساب والفترة وأيام الخدمة المستخدمة في احتساب المرتب، لذلك يعرض القيمة التي ستدخل فعليًا في كشف الشهر، وليس فقط القيمة الاسمية المسجلة في التخصيص.","This report uses the same benefit calculation and service-period rules as payroll, so it shows the amount that will actually enter the selected month's payroll, not only the nominal assigned value.")),
    h("div",{className:"hr-metrics"},[
     [tr("عدد الموظفين","Employees"),benefitsReport.length],
     [tr("الموظفون المستفيدون","Employees receiving benefits"),beneficiaries],
     [tr("إجمالي المزايا للشهر","Total monthly benefits"),fmt(reportTotal)]
    ].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},x[0]),h("div",{className:"hr-metric-value"},x[1])))),
    table(["كود الموظف","اسم الموظف","القسم","المزايا المستحقة","عدد المزايا","إجمالي المزايا للشهر"].map(x=>tr(x,x)),benefitsReport.map(person=>h("tr",{key:person.employee.id},
     h("td",null,person.employee.code),h("td",null,props.rtl===false?person.employee.nameEn||person.employee.nameAr:person.employee.nameAr||person.employee.nameEn),
     h("td",null,person.employee.department||"—"),h("td",null,(person.benefitItems||[]).map(item=>props.rtl===false?item.nameEn||item.nameAr:item.nameAr||item.nameEn).join("، ")||tr("لا توجد مزايا","No benefits")),
     h("td",null,person.benefitCount),h("td",null,fmt(person.benefitsTotal))
    ))),
    table(["كود الموظف","الموظف","الميزة","طريقة الحساب","أيام الاستحقاق","قيمة الشهر"].map(x=>tr(x,x)),benefitDetailRows),
    !benefitDetailRows.length&&h("div",{className:"hr-muted"},tr("لا توجد مزايا مستحقة في الشهر المحدد. راجع تاريخ بداية ونهاية التخصيص وحالة الميزة.","No benefits are due in the selected month. Check assignment dates and benefit status."))
   )
  );
 };
 const adjustmentsView=()=>{
  const filtered=payrollAdjustments.filter(item=>String(item.period||"")===adjustmentReportPeriod||String(item.date||"").slice(0,7)===adjustmentReportPeriod).slice().sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||String(a.employeeName||"").localeCompare(String(b.employeeName||"")));
  const additionTypes=new Set(["perk","bonusDays","bonusHours","projectBonus","extraDays","extraHours","otherAddition","incentive","kpiBonus"]);
  const isAddition=item=>item.direction==="addition"||(!item.direction&&additionTypes.has(item.type));
  const totalAdd=filtered.filter(isAddition).reduce((sum,item)=>sum+n(item.amount),0);
  const totalDed=filtered.filter(item=>!isAddition(item)).reduce((sum,item)=>sum+n(item.amount),0);
  const grouped=Object.values(filtered.reduce((acc,item)=>{
   const key=item.employeeId||item.employeeCode||"";
   if(!acc[key])acc[key]={employeeId:key,employeeCode:item.employeeCode||"",employeeName:item.employeeName||"",count:0,additions:0,deductions:0};
   acc[key].count+=1;
   if(isAddition(item))acc[key].additions+=n(item.amount);else acc[key].deductions+=n(item.amount);
   return acc;
  },{}));
  const selectedRun=runs.find(run=>run.period===adjustmentReportPeriod);
  const locked=selectedRun&&["review","hr_approved","finance_pending","finance_returned","finance_rejected","financial_posted"].includes(selectedRun.status);
  const directionOptions=[["deduction",tr("خصم","Deduction")],["addition",tr("إضافة","Addition")]];
  const effectOptions=lineTypes.filter(item=>adjustmentTypeForm.direction==="addition"?["perk","bonusDays","bonusHours","projectBonus","extraDays","extraHours","otherAddition","incentive","kpiBonus"].includes(item[0]):["adminDeductionDays","adminDeductionHours","lateDeductionDays","lateDeductionHours","advance","otherDeduction"].includes(item[0]));
  const displayEffect=item=>item.typeName||payrollAdjustmentTypes.find(type=>type.id===item.typeId)?.nameAr||typeLabel(item.type);
  return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
   dataStatus(tr("بيانات شاشة إضافات وخصومات المرتبات","Payroll effects screen data"),[[tr("الموظفون","Employees"),employees.length],[tr("الاختيارات المكوّدة","Coded options"),payrollAdjustmentTypes.length],[tr("حركات الشهر","Monthly movements"),filtered.length],[tr("الموظفون المتأثرون","Affected employees"),grouped.length]],refreshCurrentScreen),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("1. تكويد اختيارات إضافات وخصومات المرتبات","1. Code payroll additions and deductions")),
    h("div",{className:"hr-rule-note"},tr("كوّد كل بند مرة واحدة، مثل خصم تأخير أو خصم جزاء أو حافز أو بدل. اختر هل هو إضافة أم خصم، ثم اربطه بتصنيف كشف المرتبات حتى يدخل في العمود الصحيح.","Create each payroll item once (late deduction, penalty, incentive, allowance, etc.). Choose addition or deduction and map it to the payroll statement category.")),
    h("form",{className:"hr-grid",onSubmit:saveAdjustmentType},
     field(tr("كود المؤثر","Effect code"),adjustmentTypeForm.code,v=>setAdjustmentTypeForm(o=>Object.assign({},o,{code:v})),{required:true}),
     field(tr("اسم المؤثر بالعربية","Arabic effect name"),adjustmentTypeForm.nameAr,v=>setAdjustmentTypeForm(o=>Object.assign({},o,{nameAr:v})),{required:true}),
     field(tr("اسم المؤثر بالإنجليزية","English effect name"),adjustmentTypeForm.nameEn,v=>setAdjustmentTypeForm(o=>Object.assign({},o,{nameEn:v}))),
     select(tr("نوع المؤثر","Direction"),adjustmentTypeForm.direction,v=>setAdjustmentTypeForm(o=>Object.assign({},o,{direction:v,itemType:v==="addition"?"otherAddition":"otherDeduction"})),directionOptions),
     searchSelect(tr("تصنيف كشف المرتبات","Payroll statement category"),adjustmentTypeForm.itemType,v=>setAdjustmentTypeForm(o=>Object.assign({},o,{itemType:v})),effectOptions),
     field(tr("البيان والتفاصيل","Description and details"),adjustmentTypeForm.description,v=>setAdjustmentTypeForm(o=>Object.assign({},o,{description:v}))),
     select(tr("الحالة","Status"),adjustmentTypeForm.status,v=>setAdjustmentTypeForm(o=>Object.assign({},o,{status:v})),[["active",tr("نشط","Active")],["inactive",tr("غير نشط","Inactive")]]),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_adjustments","add")&&!can("hr_adjustments","edit"))},adjustmentTypeEditingId?tr("حفظ تعديل المؤثر","Save effect changes"):tr("إضافة اختيار جديد","Add payroll effect")),adjustmentTypeEditingId?button(tr("إلغاء","Cancel"),()=>{setAdjustmentTypeEditingId("");setAdjustmentTypeForm({code:"",nameAr:"",nameEn:"",direction:"deduction",itemType:"otherDeduction",description:"",status:"active"});}):null)
    ),
    table(["الكود","المؤثر","النوع","تصنيف كشف المرتبات","البيان","الحالة","إجراء"].map(x=>tr(x,x)),payrollAdjustmentTypes.map(item=>h("tr",{key:item.id},
     h("td",null,item.code),h("td",null,props.rtl===false?item.nameEn||item.nameAr:item.nameAr||item.nameEn),
     h("td",null,item.direction==="addition"?tr("إضافة","Addition"):tr("خصم","Deduction")),h("td",null,typeLabel(item.itemType)),h("td",null,item.description||"—"),h("td",null,statusText(item.status)),
     h("td",null,can("hr_adjustments","edit")?button(tr("تعديل","Edit"),()=>startAdjustmentTypeEdit(item)):"—")
    )))
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("2. تسجيل حركة مؤرخة للموظف","2. Record a dated employee payroll movement")),
    h("div",{className:"hr-rule-note"},tr("اختر المؤثر المكوّد والموظف، ثم أدخل تاريخ الحركة. الشهر الذي ستظهر فيه الحركة في كشف المرتبات يُستخرج تلقائيًا من التاريخ. لا يمكن تعديل حركة في شهر دخل المراجعة أو الاعتماد.","Select a coded item and employee, then enter the movement date. The payroll month is derived from this date automatically. Movements cannot be changed after the payroll month enters review or approval.")),
    h("form",{className:"hr-grid",onSubmit:savePayrollAdjustment,style:{marginTop:"9px"}},
     field(tr("تاريخ الحركة","Movement date"),adjustmentForm.date,v=>setAdjustmentForm(o=>Object.assign({},o,{date:v})),{type:"date",required:true}),
     searchSelect(tr("المؤثر المكوّد","Coded payroll item"),adjustmentForm.typeId,v=>setAdjustmentForm(o=>Object.assign({},o,{typeId:v})),payrollAdjustmentTypeOptions),
     searchSelect(tr("الموظف","Employee"),adjustmentForm.employeeId,v=>setAdjustmentForm(o=>Object.assign({},o,{employeeId:v})),employeeOptions),
     field(tr("البيان / السبب","Statement / reason"),adjustmentForm.description,v=>setAdjustmentForm(o=>Object.assign({},o,{description:v}))),
     field(tr("الكمية","Quantity"),adjustmentForm.quantity,v=>setAdjustmentForm(o=>Object.assign({},o,{quantity:v})),{type:"number",min:0,step:.01}),
     field(tr("القيمة","Amount"),adjustmentForm.amount,v=>setAdjustmentForm(o=>Object.assign({},o,{amount:v})),{type:"number",min:0,step:.01,required:true}),
     field(tr("رقم مرجعي","Reference"),adjustmentForm.reference,v=>setAdjustmentForm(o=>Object.assign({},o,{reference:v}))),
     field(tr("ملاحظات","Notes"),adjustmentForm.notes,v=>setAdjustmentForm(o=>Object.assign({},o,{notes:v}))),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_adjustments","add")&&!can("hr_adjustments","edit"))},adjustmentEditingId?tr("حفظ تعديل الحركة","Save movement"):tr("تسجيل الحركة","Record movement")),adjustmentEditingId?button(tr("إلغاء","Cancel"),()=>{setAdjustmentEditingId("");setAdjustmentForm({employeeId:"",date:today(),typeId:"",description:"",quantity:1,amount:0,reference:"",notes:""});}):null)
    )
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("3. تقرير مؤثرات المرتبات لكل موظف خلال الشهر","3. Monthly payroll effects by employee")),
    h("div",{className:"hr-inline"},field(tr("شهر التقرير","Report month"),adjustmentReportPeriod,setAdjustmentReportPeriod,{type:"month"})),
    h("div",{className:"hr-metrics"},[
     [tr("عدد الحركات","Movements"),filtered.length],[tr("إجمالي الإضافات","Total additions"),fmt(totalAdd)],
     [tr("إجمالي الخصومات","Total deductions"),fmt(totalDed)],[tr("صافي التأثير","Net impact"),fmt(totalAdd-totalDed)]
    ].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},x[0]),h("div",{className:"hr-metric-value"},x[1])))),
    table(["كود الموظف","الموظف","عدد الحركات","إجمالي الإضافات","إجمالي الخصومات","صافي التأثير"].map(x=>tr(x,x)),grouped.map(item=>h("tr",{key:item.employeeId},
     h("td",null,item.employeeCode),h("td",null,item.employeeName),h("td",null,item.count),h("td",null,fmt(item.additions)),h("td",null,fmt(item.deductions)),h("td",{style:{fontWeight:900}},fmt(item.additions-item.deductions))
    ))),
    table(["التاريخ","كود الموظف","الموظف","المؤثر","النوع","البيان","الكمية","القيمة","إجراء"].map(x=>tr(x,x)),filtered.map(item=>h("tr",{key:item.id},
     h("td",null,item.date||item.period),h("td",null,item.employeeCode),h("td",null,item.employeeName),h("td",null,displayEffect(item)),
     h("td",null,isAddition(item)?tr("إضافة","Addition"):tr("خصم","Deduction")),h("td",null,item.description||"—"),h("td",null,item.quantity),h("td",null,fmt(item.amount)),
     h("td",null,h("div",{className:"hr-actions"},can("hr_adjustments","edit")?button(tr("تعديل","Edit"),()=>startAdjustmentEdit(item),"",busy||!!locked):null,can("hr_adjustments","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف حركة المرتبات؟","Delete payroll movement?")))void perform({action:"delete",resource:"payrollAdjustments",id:item.id},tr("تم حذف الحركة.","Movement deleted."));},"danger",busy||!!locked):null))
    ))),
    !filtered.length&&h("div",{className:"hr-muted"},tr("لا توجد حركات مؤثرة مسجلة لهذا الشهر. أضف حركة بتاريخ داخل الشهر المحدد.","No payroll movements are recorded for this month. Add a movement dated within the selected month.")),
    h("div",{className:"hr-rule-note"},tr("بعد تسجيل الحركات، أعد احتساب مسودة المرتبات للشهر نفسه لإدخالها في الكشف. لا تُعدل كشوفًا دخلت المراجعة أو الاعتماد.","After recording movements, recalculate the payroll draft for the same month to include them. Payroll periods already in review or approval remain locked."))
   )
  );
 };
  const settingsView=()=>{
  const visibleEmployees=employees.filter(x=>!employeeSearch||[x.code,x.nameAr,x.nameEn,x.name,x.department,x.jobTitle,x.nationalId,x.contractEndDate].join(" ").toLowerCase().includes(employeeSearch.toLowerCase()));
  const employeeProfiles=history.slice().sort((a,b)=>String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)));
  const postingOptions=chartOptions.map(x=>[x.id||x.code,String(x.code||x.id)+" — "+String(x.name||"")]);
  return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
   dataStatus(tr("بيانات الموارد البشرية والقواعد","HR master data and rules"),[[tr("الموظفون","Employees"),employees.length],[tr("قواعد المرتبات المحفوظة","Saved payroll rules"),payrollRules.length],[tr("تغييرات المرتب","Salary profiles"),history.length]],refreshCurrentScreen),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("البيانات الأساسية للموظفين","Employee master data"),can("hr_settings","add")?button(tr("إضافة موظف","Add employee"),()=>startEmployee(null),"primary"):null),
    employeeFormOpen&&h("form",{className:"hr-subpanel",onSubmit:saveEmployee},
     h("div",{className:"hr-section-title"},employeeEditingId?tr("تعديل بيانات الموظف","Edit employee"):tr("إضافة موظف جديد","Add employee")),
     h("div",{className:"hr-grid"},
      field(tr("كود الموظف","Employee code"),employeeForm.code,v=>updateEmployee("code",v),{required:true}),
      field(tr("الاسم بالعربية","Arabic name"),employeeForm.nameAr,v=>updateEmployee("nameAr",v),{required:true}),
      field(tr("الاسم بالإنجليزية","English name"),employeeForm.nameEn,v=>updateEmployee("nameEn",v)),
      field(tr("تاريخ التعيين","Hire date"),employeeForm.hireDate,v=>updateEmployee("hireDate",v),{type:"date"}),
      field(tr("تاريخ انتهاء التعاقد","Contract end date"),employeeForm.contractEndDate,v=>updateEmployee("contractEndDate",v),{type:"date"}),
      field(tr("سبب انتهاء التعاقد","Contract end reason"),employeeForm.contractEndReason,v=>updateEmployee("contractEndReason",v)),
      searchSelect(tr("الوظيفة","Job title"),employeeForm.jobTitle,v=>updateEmployee("jobTitle",v),jobTitleOptions,tr("اختر أو أضف وظيفة جديدة","Choose or add a job title"),true),
      searchSelect(tr("القسم","Department"),employeeForm.department,v=>updateEmployee("department",v),departmentOptions,tr("اختر أو أضف قسمًا جديدًا","Choose or add a department"),true),
      field(tr("أول راتب — بيانات فقط","First salary — informational only"),employeeForm.firstSalary,v=>updateEmployee("firstSalary",v),{type:"number",min:0,step:.01}),
      field(tr("الرقم القومي","National ID"),employeeForm.nationalId,v=>updateEmployee("nationalId",v)),
      searchSelect(tr("حساب المستخدم المرتبط","Linked application user"),employeeForm.linkedUserUid,v=>updateEmployee("linkedUserUid",v),linkedUsers.map(user=>[user.uid,(user.fullName||user.username||user.email||user.uid)+" — "+user.uid])),
      select(tr("الحالة","Status"),employeeForm.status,v=>updateEmployee("status",v),[["active",tr("نشط","Active")],["inactive",tr("غير نشط","Inactive")]]),
      h("div",{className:"hr-full-row"},textArea(tr("البيان / ملاحظات","Statement / notes"),employeeForm.notes,v=>updateEmployee("notes",v)))
     ),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!employeeEditingId&&!can("hr_settings","add"))||(!!employeeEditingId&&!can("hr_settings","edit"))},tr("حفظ بيانات الموظف","Save employee")),button(tr("إلغاء","Cancel"),()=>{setEmployeeFormOpen(false);setEmployeeEditingId("");}))
    ),
    field(tr("بحث","Search"),employeeSearch,setEmployeeSearch),
    table(["الكود","الاسم العربي","الاسم الإنجليزي","الوظيفة","التعيين","نهاية التعاقد","أول راتب","المستخدم المرتبط","البيان","الحالة","إجراءات"].map(x=>tr(x,x)),visibleEmployees.map(employee=>h("tr",{key:employee.id},h("td",null,employee.code),h("td",null,employee.nameAr||employee.name||"—"),h("td",null,employee.nameEn||"—"),h("td",null,employee.jobTitle||"—"),h("td",null,employee.hireDate||"—"),h("td",null,employee.contractEndDate||"—"),h("td",null,fmt(employee.firstSalary)),h("td",null,employee.linkedUserUid||"—"),h("td",{className:"hr-statement-cell"},employee.notes||"—"),h("td",null,statusText(employee.status)),h("td",null,h("div",{className:"hr-actions"},can("hr_settings","edit")?button(tr("تعديل","Edit"),()=>startEmployee(employee)):null,can("hr_settings","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف الموظف؟ لن تُحذف السجلات التاريخية.","Delete employee? Historical records will remain protected.")))void perform({action:"delete",resource:"employees",id:employee.id},tr("تم حذف الموظف.","Employee deleted."));},"danger"):null)))))
   ),
   (can("hr_settings","add")||can("hr_settings","edit"))&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("المرتبات الأساسية وKPI — بفترات سريان","Basic salary and KPI — effective-dated history")),
    h("div",{className:"hr-rule-note"},tr("كل تغيير ينشئ سجلًا جديدًا بتاريخ بداية، ويغلق السجل السابق تلقائيًا في اليوم السابق. المرتب الأول في بيانات الموظف لا يدخل في حساب المرتبات.","Each change creates a new effective-dated record and automatically closes the previous one the day before. The employee's first salary is not used in payroll calculations.")),
    h("form",{className:"hr-grid",onSubmit:saveSalaryProfile,style:{marginTop:"9px"}},
     searchSelect(tr("الموظف","Employee"),salaryForm.employeeId,v=>setSalaryForm(o=>Object.assign({},o,{employeeId:v})),employeeOptions),
     field(tr("تاريخ بداية السريان","Effective from"),salaryForm.effectiveFrom,v=>setSalaryForm(o=>Object.assign({},o,{effectiveFrom:v})),{type:"date"}),
     field(tr("المرتب الأساسي","Basic salary"),salaryForm.basicSalary,v=>setSalaryForm(o=>Object.assign({},o,{basicSalary:v})),{type:"number",min:0,step:.01,required:true}),
     field(tr("قيمة KPI الشهرية","Monthly KPI amount"),salaryForm.kpiAmount,v=>setSalaryForm(o=>Object.assign({},o,{kpiAmount:v})),{type:"number",min:0,step:.01}),
     field(tr("البيان / سبب التغيير","Statement / change reason"),salaryForm.reason,v=>setSalaryForm(o=>Object.assign({},o,{reason:v}))),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_settings","add")&&!can("hr_settings","edit"))},tr("حفظ تغيير المرتب","Save salary change")))
    ),
    table(["الموظف","بداية السريان","نهاية السريان","أساسي","KPI","البيان"].map(x=>tr(x,x)),employeeProfiles.map(item=>h("tr",{key:item.id},h("td",null,(item.employeeCode||"")+" — "+(item.employeeName||"")),h("td",null,item.effectiveFrom),h("td",null,item.effectiveTo||tr("ساري حاليًا","Current")),h("td",null,fmt(item.basicSalary)),h("td",null,fmt(item.kpiAmount)),h("td",null,item.reason||"—"))))
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("قواعد الحضور والانصراف والخصومات التلقائية","Attendance and automatic deduction rules")),
    h("div",{className:"hr-rule-note"},tr("هذه إعدادات عامة للدوام: أيام العمل، بداية ونهاية الوردية، وفترة السماح. خصم الدقيقة/اليوم ومعامل الإضافي هي الحسابات الافتراضية عندما لا توجد قاعدة مسماة للمؤثر نفسه. إذا عرّفت قاعدة تأخير في القسم التالي فإنها تحل محل خصم التأخير الافتراضي حتى لا يتكرر الخصم.","These are the global shift settings: workdays, shift start/end and grace periods. Per-minute/day deduction and overtime multiplier are default calculations used only when no named rule exists for that trigger. A named late rule replaces the default late deduction to prevent double charging.")),
    h("div",{className:"hr-grid"},
     field(tr("أيام العمل الشهرية","Working days per month"),attRules.workingDaysPerMonth,v=>setAttRules(o=>Object.assign({},o,{workingDaysPerMonth:v})),{type:"number",min:1,max:31}),
     field(tr("بداية الوردية","Shift start"),attRules.shiftStart,v=>setAttRules(o=>Object.assign({},o,{shiftStart:v})),{type:"time"}),
     field(tr("نهاية الوردية","Shift end"),attRules.shiftEnd,v=>setAttRules(o=>Object.assign({},o,{shiftEnd:v})),{type:"time"}),
     field(tr("سماح التأخير بالدقائق","Late grace minutes"),attRules.graceMinutes,v=>setAttRules(o=>Object.assign({},o,{graceMinutes:v})),{type:"number",min:0}),
     field(tr("سماح الانصراف المبكر","Early exit grace minutes"),attRules.earlyGraceMinutes,v=>setAttRules(o=>Object.assign({},o,{earlyGraceMinutes:v})),{type:"number",min:0}),
     field(tr("خصم الدقيقة","Per-minute deduction"),payRules.perMinuteDeduction,v=>setPayRules(o=>Object.assign({},o,{perMinuteDeduction:v})),{type:"number",min:0,step:.01}),
     field(tr("خصم يوم الغياب","Absence deduction per day"),payRules.perDayDeduction,v=>setPayRules(o=>Object.assign({},o,{perDayDeduction:v})),{type:"number",min:0,step:.01}),
     field(tr("مضاعف أجر الساعة الإضافية (افتراضي)","Default overtime hourly multiplier"),payRules.overtimeMultiplier,v=>setPayRules(o=>Object.assign({},o,{overtimeMultiplier:v})),{type:"number",min:0,step:.01})
    ),
    h("div",{className:"hr-inline",style:{marginTop:"9px"}},button(tr("حفظ قواعد الحضور والخصم","Save attendance rules"),async()=>{const a=await perform({action:"save",resource:"attendanceRules",record:Object.assign({id:"current"},attRules,{workingDaysPerMonth:n(attRules.workingDaysPerMonth),graceMinutes:n(attRules.graceMinutes),earlyGraceMinutes:n(attRules.earlyGraceMinutes)})},tr("تم حفظ قواعد الحضور.","Attendance rules saved."));if(a)await perform({action:"save",resource:"salaryRules",record:Object.assign({id:"current"},payRules,{perMinuteDeduction:n(payRules.perMinuteDeduction),perDayDeduction:n(payRules.perDayDeduction),overtimeMultiplier:n(payRules.overtimeMultiplier)})},tr("تم حفظ قواعد الخصم.","Deduction rules saved."));},"primary",busy||(!can("hr_settings","edit")&&!can("hr_settings","add"))))
   ),
   (can("hr_settings","add")||can("hr_settings","edit"))&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("قواعد حساب المرتبات المتعددة","Multiple payroll calculation rules")),
    h("div",{className:"hr-rule-note"},tr("هذا القسم للقواعد التفصيلية المسماة لكل مؤثر. اكتب وصف القاعدة بلغة بسيطة، ثم اطلب من البرنامج فهمها وعرض تفسيره. لا تُحفظ القاعدة من الوصف إلا بعد نجاح الفهم ومراجعة التفسير. القاعدة المسماة تحل محل الحساب الافتراضي لنفس المؤثر. الأساس هو المرتب الأساسي فقط؛ المزايا وKPI لا تدخل في النسب أو الخصومات أو الإضافي.", "Define a named rule for each trigger. Describe it in plain language, ask the system to interpret it, and review the explanation. A natural-language rule cannot be saved until it has been interpreted successfully. Named rules replace the default for the same trigger. Basic salary alone is the calculation base.")),
    h("form",{className:"hr-subpanel",onSubmit:savePayrollRule},
     h("div",{className:"hr-subtitle"},ruleEditingId?tr("تعديل قاعدة","Edit rule"):tr("إضافة قاعدة جديدة","Add a new rule")),
     h("div",{className:"hr-grid"},
      h("div",{className:"hr-full-row"},textArea(tr("اشرح القاعدة بطريقتك","Describe the rule in plain language"),ruleForm.ruleText,v=>{setRuleForm(o=>Object.assign({},o,{ruleText:v,interpretationSummary:"",interpretationVersion:"",interpretationStatus:"",interpretationMethod:""}));setRuleInterpretation(null);})),
      h("div",{className:"hr-inline hr-full-row"},button(tr("فهم القاعدة وعرض التفسير","Understand rule and show explanation"),()=>void understandPayrollRule(),"primary",busy),h("span",{className:"hr-muted"},tr("مثال: أول مرة تأخير لا تحسب خلال الشهر، وبعد 15 دقيقة يخصم من المرتب الأساسي. أو: الوقت الإضافي يحسب بمعامل 1.25 من أجر الساعة الأساسي.","Example: Ignore the first late arrival in the month, then deduct after 15 minutes from basic salary. Or: overtime is paid at 1.25 × the basic hourly rate."))),
      ruleInterpretation&&h("div",{className:"hr-full-row hr-rule-interpretation"+(ruleInterpretation.understood?"":" error")},h("strong",null,ruleInterpretation.understood?tr("تفسير البرنامج للقاعدة — راجعه قبل الحفظ","System interpretation — review before saving"):tr("لم يتم فهم القاعدة","Rule not understood")),h("div",null,ruleInterpretation.summary||ruleInterpretation.reason||"—"),ruleInterpretation.understood&&h("div",{className:"hr-muted"},(ruleInterpretation.interpretationMethod==="workers_ai"?tr("تم الفهم باستخدام Workers AI. ","Interpreted using Workers AI. "):tr("تم الفهم باستخدام قواعد تفسير محددة. ","Interpreted using supported rule patterns. "))+tr("تم ملء حقول المؤثر وطريقة الحساب والاستثناء والحدود من الوصف. يمكنك مراجعتها وتعديلها يدويًا قبل الحفظ.","The trigger, calculation, exemptions and limits were filled from the description. Review or adjust them manually before saving.")))
     ),
     h("div",{className:"hr-grid"},
      field(tr("اسم القاعدة","Rule name"),ruleForm.ruleName,v=>setRuleForm(o=>Object.assign({},o,{ruleName:v})),{required:true}),
      searchSelect(tr("المؤثر","Trigger"),ruleForm.trigger,v=>setRuleForm(o=>Object.assign({},o,{trigger:v})),ruleTriggers),
      select(tr("النتيجة","Effect"),ruleForm.action,v=>setRuleForm(o=>Object.assign({},o,{action:v,itemType:v==="earning"?"extraHours":"lateDeductionHours"})),[["deduction",tr("خصم","Deduction")],["earning",tr("إضافة / مكافأة","Addition / Bonus")]]),
      field(tr("يبدأ التطبيق بعد","Apply after"),ruleForm.thresholdValue,v=>setRuleForm(o=>Object.assign({},o,{thresholdValue:v})),{type:"number",min:0,step:.01}),
      field(tr("استثناء أول عدد مرات بالشهر","Exempt initial occurrences per month"),ruleForm.exemptOccurrences,v=>setRuleForm(o=>Object.assign({},o,{exemptOccurrences:v})),{type:"number",min:0,max:31,step:1}),
      field(tr("حد أقصى للتطبيق (اختياري)","Maximum limit (optional)"),ruleForm.maximumValue,v=>setRuleForm(o=>Object.assign({},o,{maximumValue:v})),{type:"number",min:0,step:.01}),
      searchSelect(tr("تطبيق الشرط على","Apply threshold to"),ruleForm.applicationMode,v=>setRuleForm(o=>Object.assign({},o,{applicationMode:v})),[["per_occurrence",tr("كل حركة منفردة","Each occurrence")],["monthly_total",tr("إجمالي الشهر","Monthly total")]]),
      searchSelect(tr("طريقة الحساب","Calculation method"),ruleForm.calculationMethod,v=>setRuleForm(o=>Object.assign({},o,{calculationMethod:v})),ruleMethods),
      field(tr("المعامل / المضاعف","Multiplier"),ruleForm.multiplier,v=>setRuleForm(o=>Object.assign({},o,{multiplier:v})),{type:"number",min:0,step:.01}),
      field(tr("القيمة الثابتة / النسبة","Fixed rate / percent"),ruleForm.fixedRate,v=>setRuleForm(o=>Object.assign({},o,{fixedRate:v})),{type:"number",min:0,step:.01}),
      searchSelect(tr("عمود النتيجة في كشف المرتب","Payroll result column"),ruleForm.itemType,v=>setRuleForm(o=>Object.assign({},o,{itemType:v})),lineTypes),
      searchSelect(tr("القسم (اختياري)","Department (optional)"),ruleForm.department,v=>setRuleForm(o=>Object.assign({},o,{department:v})),departmentOptions,tr("اختر أو أضف قسمًا","Choose or add a department"),true),
      searchSelect(tr("موظف محدد (اختياري)","Specific employee (optional)"),ruleForm.employeeId||"",v=>setRuleForm(o=>Object.assign({},o,{employeeId:v})),employeeOptions),
      field(tr("البيان","Description"),ruleForm.description,v=>setRuleForm(o=>Object.assign({},o,{description:v})))
     ),
     h("div",{className:"hr-rule-note"},tr("مثال: اكتب 1 لإعفاء أول مرة تأخير في الشهر؛ يبدأ تطبيق الخصم من المرة الثانية. تُرتب الحركات حسب التاريخ.","Example: enter 1 to exempt the first late event each month; deductions start with the second event. Events are ordered by date.")),
     h("label",{className:"hr-inline"},h("input",{type:"checkbox",checked:!!ruleForm.active,onChange:e=>setRuleForm(o=>Object.assign({},o,{active:e.target.checked}))}),tr("القاعدة مفعّلة","Rule active")),
     h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_settings","add")&&!can("hr_settings","edit"))||(!!String(ruleForm.ruleText||"").trim()&&ruleForm.interpretationStatus!=="understood")},ruleEditingId?tr("حفظ التعديل","Save changes"):tr("حفظ القاعدة","Save rule")),ruleEditingId?button(tr("إلغاء التعديل","Cancel edit"),()=>{setRuleEditingId("");setRuleInterpretation(null);setRuleForm({ruleName:"",ruleText:"",interpretationSummary:"",interpretationVersion:"",interpretationStatus:"",interpretationMethod:"",trigger:"late_minutes",action:"deduction",applicationMode:"per_occurrence",exemptOccurrences:0,thresholdValue:15,maximumValue:"",calculationMethod:"basic_minute",multiplier:1,fixedRate:0,itemType:"lateDeductionHours",active:true,description:""});}):null)
    ),
    table(["اسم القاعدة","الوصف المكتوب","المؤثر","الاستثناء","الشرط","طريقة الحساب","تفسير البرنامج","الحالة","إجراءات"].map(x=>tr(x,x)),payrollRules.slice().sort((a,b)=>Number(b.updatedAt||b.createdAt||0)-Number(a.updatedAt||a.createdAt||0)).map(rule=>h("tr",{key:rule.id},h("td",null,rule.ruleName),h("td",null,rule.ruleText||rule.description||"—"),h("td",null,(ruleTriggers.find(x=>x[0]===rule.trigger)||[rule.trigger,rule.trigger])[1]),h("td",null,n(rule.exemptOccurrences)),h("td",null,tr("بعد ","After ")+n(rule.thresholdValue)+(rule.maximumValue==null?"":tr(" حتى "," to ")+rule.maximumValue)),h("td",null,(ruleMethods.find(x=>x[0]===rule.calculationMethod)||[rule.calculationMethod,rule.calculationMethod])[1]+" × "+n(rule.multiplier||1)),h("td",null,rule.interpretationSummary||rule.description||"—"),h("td",null,rule.active===false?tr("غير مفعلة","Inactive"):tr("مفعلة","Active")),h("td",null,h("div",{className:"hr-actions"},button(tr("تعديل","Edit"),()=>editPayrollRule(rule)),can("hr_settings","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف القاعدة؟","Delete rule?")))void perform({action:"delete",resource:"payrollRules",id:rule.id},tr("تم حذف القاعدة.","Rule deleted."));},"danger"):null)))))
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("ربط المرتبات بالحسابات المالية","Payroll accounting account mapping")),
    h("div",{className:"hr-rule-note"},tr("اختيار الحسابات هنا يحدد قيد المرتبات. يتم إنشاء القيد بعد اعتماد HR فقط، ثم يدخل المراجعة المالية. لا يُفترض أي كود حساب تلقائيًا عدا حساب السلف التحليلي 1230.","These mappings determine the payroll journal. The journal is created only after HR approval and then enters financial review. No salary expense/liability account is assumed.")),
    h("div",{className:"hr-grid",style:{marginTop:"9px"}},
     select(tr("مصروف المرتبات","Salary expense account"),accountingRules.salaryExpenseAccountCode,v=>setAccountingRules(o=>Object.assign({},o,{salaryExpenseAccountCode:v,deductionsOffsetAccountCode:v})),[["","—"],...postingOptions.filter(([code])=>chartMap[code]&&chartMap[code].type==="expense")]),
     select(tr("مرتبات مستحقة الدفع","Net salaries payable"),accountingRules.salaryPayableAccountCode,v=>setAccountingRules(o=>Object.assign({},o,{salaryPayableAccountCode:v})),[["","—"],...postingOptions.filter(([code])=>chartMap[code]&&chartMap[code].type==="liability")]),
     select(tr("حساب سلف العاملين","Employee advances control account"),accountingRules.employeeAdvanceAccountCode,v=>setAccountingRules(o=>Object.assign({},o,{employeeAdvanceAccountCode:v})),[["","—"],...postingOptions.filter(([code])=>chartMap[code]&&chartMap[code].subledgerType==="employeeAdvance")]),
     h("div",{className:"hr-rule-note"},tr("مقابل الخصومات الإدارية والتأخير والخصومات الأخرى هو نفس حساب مصروف المرتبات المختار أعلاه؛ فتُخصم هذه البنود من إجمالي مصروف المرتبات. خصومات السلف تبقى على حساب السلف التحليلي.","The offset for administrative, lateness and other deductions uses the same salary expense account selected above, reducing total salary expense. Advance deductions remain in the employee-advance subledger."))
    ),
    button(tr("حفظ ربط الحسابات","Save accounting mappings"),()=>void perform({action:"savePayrollAccountingRules",...accountingRules,deductionsOffsetAccountCode:accountingRules.salaryExpenseAccountCode},tr("تم حفظ ربط الحسابات المحاسبية للمرتبات.","Payroll accounting mappings saved.")),"primary",busy||!can("hr_settings","edit"))
   )
  );
 };
 const reportsView=()=>{
  const canSeeOthersReports=can("hr_reports","viewOthers")||can("hr_payroll","view")||can("hr_settings","view")||can("hr_payroll_approval","view");
  const record=reports.find(x=>x.employee.id===reportEmployeeId)||reports[0]||null;
  const opts=canSeeOthersReports?reports.map(x=>[x.employee.id,x.employee.code+" — "+String(props.rtl===false?x.employee.nameEn||x.employee.name:x.employee.nameAr||x.employee.name)]):[];
  const monthlyEmployeeRows=reports.map(person=>{
    const run=(person.payrolls||[]).find(item=>item.period===reportPeriod);
    const row=run&&run.rows&&run.rows[0]||null;
    return {employee:person.employee,run:run||null,row,view:row?displayRow(row):null};
  });
  const monthlyRows=monthlyEmployeeRows.filter(item=>item.view);
  const monthlyTotals=monthlyRows.reduce((sum,item)=>{
    sum.gross+=item.view.grossSalary;sum.deductions+=item.view.totalDeductions;sum.net+=item.view.netSalary;
    sum.basic+=n(item.view.basicSalary);sum.benefits+=n(item.view.benefitsTotal);
    sum.bonus+=n(item.view.bonusDays)+n(item.view.bonusHours)+n(item.view.projectBonus)+n(item.view.incentives)+n(item.view.kpiBonuses);
    sum.overtime+=n(item.view.extraDays)+n(item.view.extraHours);
    sum.advances+=n(item.view.advances);
    return sum;
  },{gross:0,deductions:0,net:0,basic:0,benefits:0,bonus:0,overtime:0,advances:0});
  const changeReportPeriod=value=>{setReportPeriod(value);if(value&&value.length>=4)setReportYear(value.slice(0,4));};
  return h("div",{className:"hr-root hr-report",dir:props.rtl===false?"ltr":"rtl"},
   dataStatus(tr("حالة تحميل التقارير","Report data status"),[[tr("ملفات الموظفين","Employee profiles"),reports.length],[tr("كشوف الشهر","Monthly payroll rows"),monthlyRows.length],[tr("الموظف المحدد","Selected employee"),record?record.employee.code:"—"]],refreshCurrentScreen),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("تقارير المرتبات والإجازات","Salary and leave reports")),
    h("div",{className:"hr-grid"},
     field(tr("السنة","Year"),reportYear,v=>{setReportYear(v);setReportPeriod(String(v)+"-"+String(reportPeriod.slice(5,7)||"01"));},{type:"number",min:2000,max:2200}),
     field(tr("شهر التقرير","Report month"),reportPeriod,changeReportPeriod,{type:"month"}),
     canSeeOthersReports?searchSelect(tr("الموظف","Employee"),reportEmployeeId,v=>{setReportEmployeeId(v);void loadReports(v);},[[ "",tr("كل الموظفين","All employees")],...opts]):null,
     h("div",{className:"hr-inline"},button(tr("تحديث التقارير","Refresh reports"),()=>void loadReports(reportEmployeeId),"primary",busy))
    )
   ),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("ملخص المرتبات الشهري — جميع الموظفين المسموح بعرضهم","Monthly payroll summary — employees within your permissions")),
    h("div",{className:"hr-metrics"},[
     [tr("عدد الموظفين","Employees"),monthlyEmployeeRows.length],
     [tr("إجمالي الأساسي","Basic salaries"),fmt(monthlyTotals.basic)],
     [tr("إجمالي المزايا","Benefits"),fmt(monthlyTotals.benefits)],
     [tr("المكافآت والحوافز","Bonuses & incentives"),fmt(monthlyTotals.bonus)],
     [tr("الإضافي","Overtime"),fmt(monthlyTotals.overtime)],
     [tr("الخصومات","Deductions"),fmt(monthlyTotals.deductions)],
     [tr("السلف","Advances"),fmt(monthlyTotals.advances)],
     [tr("صافي المستحق","Net payable"),fmt(monthlyTotals.net)]
    ].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},x[0]),h("div",{className:"hr-metric-value"},x[1])))),
    table(["الكود","الموظف","أيام الخدمة","الأساسي","المزايا","المكافآت/KPI","الإضافي","خصومات إدارية وتأخير","السلف","خصومات أخرى","الإجمالي","الصافي","حالة الاعتماد"].map(x=>tr(x,x)),monthlyEmployeeRows.map(item=>{
     const view=item.view,row=item.row;
     return h("tr",{key:item.employee.id},
      h("td",null,item.employee.code),h("td",null,displayEmployeeName(item.employee)),
      h("td",null,row?row.serviceDays||"—":"—"),h("td",null,view?fmt(view.basicSalary):"—"),h("td",null,view?fmt(view.benefitsTotal):"—"),
      h("td",null,view?fmt(view.bonusDays+view.bonusHours+view.projectBonus+view.incentives+view.kpiBonuses):"—"),
      h("td",null,view?fmt(view.extraDays+view.extraHours):"—"),h("td",null,view?fmt(view.adminDeductionDays+view.adminDeductionHours+view.lateDeductionDays+view.lateDeductionHours+view.automaticAdmin+view.automaticLate):"—"),
      h("td",null,view?fmt(view.advances):"—"),h("td",null,view?fmt(view.otherDeductions):"—"),h("td",null,view?fmt(view.grossSalary):"—"),
      h("td",{style:{fontWeight:900}},view?fmt(view.netSalary):"—"),h("td",null,item.run?statusText(item.run.status):tr("لم يعتمد بعد","Not yet approved"))
     );
    })),
    !reports.length&&h("div",{className:"hr-muted"},tr("لا توجد ملفات موظفين يمكن عرضها بهذه الصلاحية.","No employee profiles are available under this permission.")),
    reports.length&&!monthlyRows.length&&h("div",{className:"hr-muted"},tr("الموظفون ظاهرون، لكن لا توجد كشوف مرتبات معتمدة في هذا الشهر حتى الآن.","Employees are listed, but there are no HR-approved payroll statements for this month yet."))
   ),
   record&&h(React.Fragment,null,
    h("div",{className:"hr-report-head"},h("div",null,h("div",{className:"hr-section-title"},displayEmployeeName(record.employee)),h("div",{className:"hr-muted"},tr("كود الموظف: ","Employee code: ")+record.employee.code+" · "+tr("الوظيفة: ","Job: ")+(record.employee.jobTitle||"—")),h("div",{className:"hr-muted"},tr("تاريخ التعيين: ","Hire date: ")+(record.employee.hireDate||"—")+" · "+tr("انتهاء التعاقد: ","Contract end: ")+(record.employee.contractEndDate||"—")),record.employee.notes?h("div",{className:"hr-muted"},tr("البيان: ","Statement: ")+record.employee.notes):null,h("div",{className:"hr-muted"},tr("أول راتب (للعرض فقط): ","First salary (display only): ")+fmt(record.employee.firstSalary))),h("div",null,h("span",{className:"hr-pill approved"},tr("تقرير شخصي / موظف محدد","Employee report")))),
    h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("رصيد الإجازات السنوية","Annual leave balance "+reportYear)),
     h("div",{className:"hr-metrics"},[
      [tr("رصيد مرحّل","Carry forward"),record.leaveBalance.openingBalance],
      [tr("استحقاق السنة","Annual grant"),record.leaveBalance.annualEntitlement],
      [tr("إجازات سنوية مستخدمة","Annual leave used"),record.leaveBalance.usedDays],
      [tr("الرصيد المتبقي","Remaining balance"),record.leaveBalance.closingBalance]
     ].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},x[0]),h("div",{className:"hr-metric-value"},dayFmt(x[1])))),
     table(["التاريخ","النوع","الأيام","البيان","الحالة"].map(x=>tr(x,x)),record.leaves.filter(x=>String(x.startDate||"").slice(0,4)===String(reportYear)||String(x.endDate||"").slice(0,4)===String(reportYear)).map(leave=>h("tr",{key:leave.id},h("td",null,leave.startDate+" — "+leave.endDate),h("td",null,statusText(leave.type)),h("td",null,dayFmt(leave.days)),h("td",null,leave.reason||"—"),h("td",null,statusText(leave.status)))))
    ),
    record.payrolls.slice().sort((a,b)=>String(b.period).localeCompare(String(a.period))).map(run=>{
     const row=run.rows[0],view=displayRow(row);
     return h("section",{className:"hr-card",key:run.id},
      h("div",{className:"hr-section-title"},tr("بيان مرتب شهر ","Salary statement ")+run.period,h("span",{className:"hr-pill approved"},statusText(run.status))),
      h("div",{className:"hr-report-breakdown"},[
       [tr("المرتب الأساسي","Basic salary"),view.basicSalary],[tr("KPI","KPI"),view.kpiAmount],[tr("مزايا مستقلة","Separate benefits"),view.benefitsTotal],[tr("إضافات أخرى","Other additions"),view.perks+view.otherAdditions],[tr("إجمالي الراتب","Gross salary"),view.grossSalary],
       [tr("مكافآت أيام","Bonus days"),view.bonusDays],[tr("مكافآت ساعات","Bonus hours"),view.bonusHours],[tr("مكافآت مشروعات","Project bonuses"),view.projectBonus],[tr("حوافز وKPI إضافي","Incentives & KPI bonuses"),view.incentives+view.kpiBonuses],
       [tr("إضافي أيام","Overtime days"),view.extraDays],[tr("إضافي ساعات","Overtime hours"),view.extraHours],
       [tr("خصم إداري أيام","Admin deduction days"),view.adminDeductionDays],[tr("خصم إداري ساعات","Admin deduction hours"),view.adminDeductionHours],
       [tr("خصم تأخير أيام","Late deduction days"),view.lateDeductionDays],[tr("خصم تأخير / انصراف مبكر ساعات","Late / early exit hours"),view.lateDeductionHours],
       [tr("خصم غياب وإجازة بدون أجر","Absence / unpaid leave deductions"),view.automaticAdmin],[tr("سلف","Advances"),view.advances],[tr("خصومات أخرى","Other deductions"),view.otherDeductions]
      ].map((x,i)=>h("div",{key:i},h("span",{className:"hr-muted"},x[0]),h("strong",null,fmt(x[1]))))),
      h("div",{className:"hr-subpanel",style:{marginTop:"10px"}},h("div",{className:"hr-subtitle"},tr("تفاصيل المزايا المستقلة","Separate benefit lines")),
       table(["الميزة","طريقة الحساب","أيام الاستحقاق","القيمة"].map(x=>tr(x,x)),(row.benefitItems||[]).map(item=>h("tr",{key:item.id},h("td",null,props.rtl===false?item.nameEn:item.nameAr),h("td",null,(benefitMethods.find(x=>x[0]===item.method)||[item.method,item.method])[1]),h("td",null,item.eligibleDays),h("td",null,fmt(item.amount)))))
      ),
      h("div",{className:"hr-subpanel",style:{marginTop:"10px"}},h("div",{className:"hr-subtitle"},tr("كل تفاصيل الإضافات والخصومات","All earning and deduction details")),
       table(["النوع","البيان","الكمية","القيمة"].map(x=>tr(x,x)),(row.lineItems||[]).map(item=>h("tr",{key:item.id},h("td",null,item.typeName||typeLabel(item.type)),h("td",null,item.description||"—"),h("td",null,item.quantity),h("td",null,fmt(item.amount))))),
       h("div",{className:"hr-report-breakdown"},[
        [tr("أيام الخدمة","Service days"),row.serviceDays||0],[tr("أيام الغياب","Absence days"),row.absentDays||0],[tr("خصم الغياب","Absence deduction"),row.absenceDeduction||0],
        [tr("إجازة بدون أجر (أيام)","Unpaid leave days"),row.unpaidLeaveDays||0],[tr("خصم الإجازة بدون أجر","Unpaid leave deduction"),row.unpaidLeaveDeduction||0],
        [tr("تأخير (ساعات)","Late hours"),row.lateHours||0],[tr("خصم التأخير","Late deduction"),row.lateDeduction||0],
        [tr("خصم الانصراف المبكر","Early-exit deduction"),row.earlyExitDeduction||0]
       ].map((x,i)=>h("div",{key:i},h("span",{className:"hr-muted"},x[0]),h("strong",null,[2,4,6,7].includes(i)?fmt(x[1]):String(x[1]))))
      )),
      h("div",{className:"hr-total-net",style:{marginTop:"10px"}},h("span",null,tr("صافي المرتب","Net salary")),h("strong",null,fmt(view.netSalary)))
     );
    })
   ),
   !record&&h("div",{className:"hr-card hr-muted"},tr("لا توجد بيانات تقرير متاحة لهذا المستخدم أو السنة المحددة.","No report data is available for this user or selected year."))
   ));
 };
 const tabs=[
  ["hr_attendance","الحضور والإجازات","Attendance & Leave"],
  ["hr_payroll","المرتبات الفعلية","Actual Payroll"],
  ["hr_payroll_approval","اعتماد المرتبات والمكافآت","Payroll Approval"],
  ["hr_benefits","المزايا","Benefits"],
  ["hr_adjustments","إضافات وخصومات المرتبات","Payroll Adjustments"],
  ["hr_settings","البيانات الأساسية والقواعد","Master Data & Rules"],
  ["hr_reports","تقارير المرتبات والإجازات","Salary & Leave Reports"]
 ].filter(item=>can(item[0],"view"));
 function makeHrSectionsCollapsible(node){
  if(!React.isValidElement(node))return node;
  const children=React.Children.map(node.props.children,child=>makeHrSectionsCollapsible(child));
  const cloned=React.cloneElement(node,undefined,children);
  if(node.type==="section"&&String(node.props.className||"").split(/\s+/).includes("hr-card")){
   const list=React.Children.toArray(children),heading=list[0];
   if(heading&&React.isValidElement(heading)&&String(heading.props.className||"").includes("hr-section-title")){
    return h("details",{className:"app-collapsible hr-collapsible",open:true},
      h("summary",null,h("span",{className:"hr-collapsible-title"},heading.props.children)),
      h("div",{className:"app-collapsible-body"},...list.slice(1)));
   }
  }
  return cloned;
 }
 const rawBody=screen==="hr_payroll"?payrollView():screen==="hr_payroll_approval"?approvalView():screen==="hr_benefits"?benefitsView():screen==="hr_adjustments"?adjustmentsView():screen==="hr_settings"?settingsView():screen==="hr_reports"?reportsView():attendanceView();
 const body=makeHrSectionsCollapsible(rawBody);
 return h("div",{className:"hr-module-shell",dir:props.rtl===false?"ltr":"rtl"},
  h("style",null,styles),
  h("div",{className:"hr-titlebar"},h("div",null,h("h2",null,"HR and Salaries"),h("p",null,tr("الحضور والإجازات والمرتبات والمكافآت واعتماد HR والتقارير الشخصية","Attendance, leave, payroll, HR approval and employee reports"))),h("div",{className:"hr-inline"},h("span",{className:"hr-pill"},tr("21 يوم إجازة سنوية + ترحيل الرصيد","21 annual leave days + carry-forward")),button(tr("تحديث","Refresh"),refresh,"",busy))),
  h("div",{className:"hr-tabs"},tabs.map(item=>h("button",{type:"button",key:item[0],className:"hr-tab "+(screen===item[0]?"active":""),onClick:()=>{setScreen(item[0]);if(props.onScreenChange)props.onScreenChange(item[0]);}},props.rtl===false?item[2]:item[1]))),
  message&&h("div",{className:"hr-notice "+tone},message),busy&&h("div",{className:"hr-muted"},tr("جارٍ التنفيذ...","Processing...")),
  allowed.length?body:h("div",{className:"hr-card"},tr("لا توجد صلاحية لعرض وحدة الموارد البشرية والمرتبات. راجع مدير النظام.","No HR permissions are assigned. Contact the administrator."))
 );
}
window.PEST_HR_SALARIES_MODULE=HrSalariesModule;
})();