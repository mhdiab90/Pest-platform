(function(){
"use strict";
const h=React.createElement;
const months=Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0"));
const today=()=>new Date().toISOString().slice(0,10);
const currentPeriod=()=>new Date().toISOString().slice(0,7);
const rows=v=>v&&typeof v==="object"?Object.keys(v).map(id=>Object.assign({id},v[id]||{})):[];
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const fmt=v=>new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}).format(num(v))+" EGP";
const norm=v=>String(v||"").toLowerCase().replace(/[\s_\-./\\]+/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي");
const styleText=".hr-root{max-width:1550px;margin:0 auto;display:grid;gap:12px;color:#172033;font-size:13px}.hr-titlebar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:linear-gradient(110deg,#102b4e,#16466b);color:white;padding:14px 18px;border-radius:12px}.hr-titlebar h2{font-size:19px;font-weight:900;margin:0}.hr-titlebar p{margin:3px 0 0;color:#d6e5f3;font-size:11px}.hr-tabs,.hr-inline,.hr-actions{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.hr-tabs .hr-tab{border:1px solid #d4dfeb;background:#fff;color:#42526a;padding:8px 13px;border-radius:8px;font-weight:800}.hr-tabs .active{background:#eaf3ff;border-color:#2b66a0;color:#154d7a}.hr-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px}.hr-card{background:#fff;border:1px solid #dbe3ec;border-radius:10px;padding:12px;min-width:0}.hr-metric-label{font-size:11px;color:#64748b}.hr-metric-value{font-size:20px;font-weight:900;color:#102f52;margin-top:4px}.hr-section-title{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-weight:900;font-size:14px;margin-bottom:8px;color:#163c60}.hr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:9px}.hr-field{display:flex;min-width:0;flex-direction:column;gap:4px;font-size:11px;font-weight:800;color:#46566b}.hr-field input,.hr-field select{width:100%;min-width:0;border:1px solid #ccd7e3;border-radius:7px;padding:7px 8px;background:#fff;color:#172033;font-size:12px;min-height:32px}.hr-btn{border:1px solid #cbd7e3;background:#fff;color:#334155;border-radius:7px;padding:7px 11px;font-size:11px;font-weight:800;cursor:pointer}.hr-btn.primary{background:#15588a;color:#fff;border-color:#15588a}.hr-btn.success{background:#147d61;color:#fff;border-color:#147d61}.hr-btn.danger{color:#a52828;border-color:#f0c9c9;background:#fff8f8}.hr-btn:disabled{opacity:.45;cursor:not-allowed}.hr-notice{padding:9px 11px;border-radius:8px;background:#edf5ff;border:1px solid #cbdff2;color:#16466e;font-size:12px}.hr-notice.error{background:#fff4f2;border-color:#f2cbc5;color:#922f25}.hr-notice.success{background:#edf9f3;border-color:#c1e5d1;color:#17633f}.hr-table-wrap{overflow:auto;border:1px solid #dce4ec;border-radius:9px;background:white}.hr-table-wrap table{width:100%;border-collapse:collapse;min-width:650px;font-size:11px}.hr-table-wrap th{background:#eaf0f6;color:#33475e;text-align:start;white-space:nowrap;padding:8px;font-weight:900}.hr-table-wrap td{border-top:1px solid #edf1f5;padding:7px 8px;white-space:nowrap}.hr-months{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.hr-muted{color:#64748b;font-size:11px}.hr-pill{font-size:10px;font-weight:900;border-radius:30px;padding:4px 8px;background:#edf2f7;color:#475569}.hr-pill.approved{background:#e1f5e9;color:#17633f}.hr-pill.review{background:#fff3d8;color:#8b5a00}.hr-rule-note{background:#f6f8fb;border:1px dashed #bfcedd;border-radius:8px;padding:9px;font-size:11px;color:#53657b}.hr-import-map{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}.hr-preview{max-height:220px;overflow:auto}@media(max-width:650px){.hr-months{grid-template-columns:repeat(2,minmax(0,1fr))}.hr-titlebar h2{font-size:17px}.hr-table-wrap table{min-width:590px}}";
const button=(label,action,kind,disabled)=>h("button",{type:"button",onClick:action,disabled:!!disabled,className:"hr-btn "+(kind||"")},label);
const field=(label,value,onChange,opts={})=>h("label",{className:"hr-field"},h("span",null,label),h("input",{type:opts.type||"text",value:value==null?"":value,onChange:e=>onChange(e.target.value),placeholder:opts.placeholder||"",min:opts.min,max:opts.max,step:opts.step,required:!!opts.required,dir:"auto"}));
const select=(label,value,onChange,options)=>h("label",{className:"hr-field"},h("span",null,label),h("select",{value:value==null?"":value,onChange:e=>onChange(e.target.value)},options.map((x,i)=>h("option",{key:i,value:x[0]},x[1]))));
const table=(headers,body)=>h("div",{className:"hr-table-wrap"},h("table",null,h("thead",null,h("tr",null,headers.map((x,i)=>h("th",{key:i},x)))),h("tbody",null,body)));
function HrSalariesModule(props){
const can=typeof props.can==="function"?props.can:()=>false;
const allowed=["hr_attendance","hr_payroll","hr_settings"].filter(x=>can(x,"view"));
const [screen,setScreen]=React.useState(props.section||allowed[0]||"hr_attendance");
const [data,setData]=React.useState({});
const [busy,setBusy]=React.useState(false);
const [message,setMessage]=React.useState("");
const [tone,setTone]=React.useState("");
const [period,setPeriod]=React.useState(currentPeriod());
const [year,setYear]=React.useState(String(new Date().getFullYear()));
const [editingId,setEditingId]=React.useState("");
const [employeeForm,setEmployeeForm]=React.useState({code:"",name:"",department:"",jobTitle:"",hireDate:"",status:"active",monthlySalaries:{},monthlyKpiScores:{},fixedAllowances:0,fixedDeductions:0,notes:""});
const [attForm,setAttForm]=React.useState({employeeId:"",date:today(),checkIn:"",checkOut:"",status:"present",lateWithPermission:false,earlyExitWithPermission:false,permissionNote:""});
const [attEditingId,setAttEditingId]=React.useState("");
const [leaveForm,setLeaveForm]=React.useState({employeeId:"",type:"annual",startDate:today(),endDate:today(),days:1,paid:true,reason:""});
const [leaveEditingId,setLeaveEditingId]=React.useState("");
const [file,setFile]=React.useState(null);
const [fileRows,setFileRows]=React.useState([]);
const [headers,setHeaders]=React.useState([]);
const [mapping,setMapping]=React.useState({employeeCode:"",employeeName:"",date:"",checkIn:"",checkOut:""});
const [search,setSearch]=React.useState("");
const [employeeSearch,setEmployeeSearch]=React.useState("");
const [leaveFilter,setLeaveFilter]=React.useState("all");
const [attRules,setAttRules]=React.useState({workingDaysPerMonth:"",shiftStart:"",shiftEnd:"",graceMinutes:0,earlyGraceMinutes:0});
const [payRules,setPayRules]=React.useState({perMinuteDeduction:"",perDayDeduction:"",overtimeMultiplier:""});
const [kpiRules,setKpiRules]=React.useState({enabled:false,minimumScore:"",bonusPercentAt100:""});
const base=String(props.workerBase||"https://pest-platform.ai-mhdiab90.workers.dev").replace(/\/+$/,"");
const tr=(ar,en)=>props.rtl===false?en:ar;
const notify=(v,t)=>{setMessage(v||"");setTone(t||"");};
const employees=rows(data.employees),attendance=rows(data.attendance),leaves=rows(data.leaves),runs=rows(data.payrollRuns);
const employeeOptions=employees.filter(x=>x.status!=="inactive").map(x=>[x.id,String(x.code||"")+" — "+String(x.name||"")]);
async function call(payload){
 const auth=window.PEST_FIREBASE_AUTH||(window.firebase&&window.firebase.auth&&window.firebase.auth());
 const user=auth&&auth.currentUser;
 if(!user)throw new Error(tr("جلسة الدخول غير موجودة، سجّل الدخول مرة أخرى.","Your sign-in session has expired."));
 const send=async refresh=>{const token=await user.getIdToken(!!refresh);return fetch(base+"/hr",{method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify(payload)});};
 let response=await send(false);if(response.status===401)response=await send(true);
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||("HR API error "+response.status));
 return result;
}
async function refresh(){
 setBusy(true);
 try{
  const result=await call({action:"bootstrap"});const r=result.resources||{};setData(r);
  if(r.attendanceRules&&r.attendanceRules.current)setAttRules(o=>Object.assign({},o,r.attendanceRules.current));
  if(r.salaryRules&&r.salaryRules.current)setPayRules(o=>Object.assign({},o,r.salaryRules.current));
  if(r.kpiRules&&r.kpiRules.current)setKpiRules(o=>Object.assign({},o,r.kpiRules.current));
 }catch(e){notify(e.message,"error");}finally{setBusy(false);}
}
React.useEffect(()=>{void refresh();},[props.currentUser&&props.currentUser.uid]);
React.useEffect(()=>{if(props.section&&props.section!==screen)setScreen(props.section);},[props.section]);
async function perform(payload,success){
 setBusy(true);notify("");
 try{const result=await call(payload);if(success)notify(success,"success");await refresh();return result;}
 catch(e){notify(e.message,"error");return null;}finally{setBusy(false);}
}
function updateEmployee(k,v){setEmployeeForm(o=>Object.assign({},o,{[k]:v}));}
function startEmployee(item){
 setEditingId(item&&item.id||"");
 setEmployeeForm(item?Object.assign({},item):{code:"",name:"",department:"",jobTitle:"",hireDate:"",status:"active",monthlySalaries:{},monthlyKpiScores:{},fixedAllowances:0,fixedDeductions:0,notes:""});
}
async function saveEmployee(e){
 e.preventDefault();
 const salaries=Object.assign({},employeeForm.monthlySalaries||{}),scores=Object.assign({},employeeForm.monthlyKpiScores||{});
 months.forEach(m=>{const key=year+"-"+m;if(salaries[key]===undefined)salaries[key]="";if(scores[key]===undefined)scores[key]=0;});
 const record=Object.assign({},employeeForm,{id:editingId||undefined,monthlySalaries:salaries,monthlyKpiScores:scores,fixedAllowances:num(employeeForm.fixedAllowances),fixedDeductions:num(employeeForm.fixedDeductions)});
 const result=await perform({action:"save",resource:"employees",record},tr("تم حفظ الموظف وبيانات المرتبات الشهرية.","Employee and monthly salary data saved."));
 if(result){setEditingId("");startEmployee(null);}
}
async function saveRule(resource,record,label){
 await perform({action:"save",resource,record:Object.assign({id:"current"},record)},label);
}
function infer(headersList){
 const aliases={employeeCode:["employee code","emp code","code","رقم الموظف","كود الموظف","كود العامل","رقم العامل","الرقم الوظيفي"],employeeName:["employee name","name","اسم الموظف","اسم العامل","الاسم"],date:["date","attendance date","work date","التاريخ","تاريخ الحضور","اليوم"],checkIn:["check in","in time","check-in","time in","وقت الحضور","دخول","بصمة دخول","الحضور"],checkOut:["check out","out time","check-out","time out","وقت الانصراف","خروج","بصمة انصراف","الانصراف"]};
 const result={};Object.keys(aliases).forEach(k=>result[k]=headersList.find(x=>aliases[k].some(a=>norm(a)===norm(x)))||"");return result;
}
async function parseFile(f){
 setFile(f);setFileRows([]);setHeaders([]);notify("");
 try{
  if(!window.XLSX)throw new Error(tr("مكتبة Excel غير متاحة. أعد تحميل التطبيق.","Excel reader is unavailable. Reload the app."));
  const workbook=window.XLSX.read(await f.arrayBuffer(),{type:"array",cellDates:true});
  const sheet=workbook.Sheets[workbook.SheetNames[0]];
  if(!sheet)throw new Error(tr("الملف لا يحتوي على ورقة بيانات.","No worksheet found in file."));
  const matrix=window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:false});
  if(!matrix.length||!matrix[0].length)throw new Error(tr("لا توجد عناوين أعمدة في الصف الأول.","No column headers in the first row."));
  const cols=matrix[0].map((v,i)=>String(v||("Column "+(i+1))).trim());
  const parsed=matrix.slice(1).filter(r=>r.some(v=>String(v||"").trim())).map(r=>Object.fromEntries(cols.map((c,i)=>[c,r[i]===undefined?"":r[i]])));
  setHeaders(cols);setFileRows(parsed);setMapping(infer(cols));notify(tr("تمت قراءة الملف. راجع ربط الأعمدة والمعاينة قبل الاستيراد.","File read. Confirm column mapping and preview before import."),"success");
 }catch(e){notify(e.message,"error");}
}
function dateValue(v){
 if(v instanceof Date&&Number.isFinite(v.getTime()))return v.toISOString().slice(0,10);
 const s=String(v||"").trim();if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
 if(/^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(s)){const p=s.split(/[/-]/);return p[2]+"-"+String(p[1]).padStart(2,"0")+"-"+String(p[0]).padStart(2,"0");}
 if(typeof v==="number"&&window.XLSX){const d=window.XLSX.SSF.parse_date_code(v);if(d)return d.y+"-"+String(d.m).padStart(2,"0")+"-"+String(d.d).padStart(2,"0");}
 return s;
}
async function importFile(){
 if(!mapping.date||(!mapping.employeeCode&&!mapping.employeeName)){notify(tr("حدد عمود التاريخ وكود الموظف أو اسمه.","Map the date and employee code or name columns."),"error");return;}
 const source=fileRows.map(r=>Object.assign({},r,{[mapping.date]:dateValue(r[mapping.date])}));
 const result=await perform({action:"importAttendance",fileName:file&&file.name,rows:source,mapping},tr("اكتمل استيراد الحضور. تم استبعاد التكرارات.","Attendance import completed; duplicates were skipped."));
 if(result){notify(tr("تم الاستيراد: ","Imported: ")+result.batch.insertedRows+tr(" سجل، تكرارات: "," rows; duplicates: ")+result.batch.duplicateRows+tr("، غير مطابق: ","; unmatched: ")+result.batch.unmatchedRows+tr("، غير صالح: ","; invalid: ")+result.batch.invalidRows,"success");setFile(null);setHeaders([]);setFileRows([]);}
}
async function saveAttendance(e){
 e.preventDefault();const emp=employees.find(x=>x.id===attForm.employeeId);if(!emp){notify(tr("اختر الموظف.","Select an employee."),"error");return;}
 const record=Object.assign({},attForm,{id:attEditingId||undefined,employeeCode:emp.code,employeeName:emp.name,source:"manual"});
 const result=await perform({action:"save",resource:"attendance",record},tr("تم حفظ الحركة.","Attendance saved."));
 if(result){setAttEditingId("");setAttForm({employeeId:"",date:today(),checkIn:"",checkOut:"",status:"present",lateWithPermission:false,earlyExitWithPermission:false,permissionNote:""});}
}
function startAttendanceEdit(item){
 setAttEditingId(item.id);
 setAttForm({employeeId:item.employeeId||"",date:item.date||today(),checkIn:item.checkIn||"",checkOut:item.checkOut||"",status:item.status||"present",lateWithPermission:!!item.lateWithPermission,earlyExitWithPermission:!!item.earlyExitWithPermission,permissionNote:item.permissionNote||""});
}
async function saveLeave(e){
 e.preventDefault();const emp=employees.find(x=>x.id===leaveForm.employeeId);if(!emp){notify(tr("اختر الموظف.","Select an employee."),"error");return;}
 const record=Object.assign({},leaveForm,{id:leaveEditingId||undefined,employeeCode:emp.code,employeeName:emp.name,paid:!!leaveForm.paid,status:"pending"});
 const result=await perform({action:"save",resource:"leaves",record},tr("تم تسجيل طلب الإجازة للمراجعة.","Leave request saved for review."));
 if(result){setLeaveEditingId("");setLeaveForm({employeeId:"",type:"annual",startDate:today(),endDate:today(),days:1,paid:true,reason:""});}
}
function startLeaveEdit(item){
 setLeaveEditingId(item.id);
 setLeaveForm({employeeId:item.employeeId||"",type:item.type||"annual",startDate:item.startDate||today(),endDate:item.endDate||item.startDate||today(),days:item.days||1,paid:!!item.paid,reason:item.reason||""});
}
function status(v){return ({draft:tr("مسودة","Draft"),review:tr("قيد المراجعة","In review"),approved:tr("معتمد","Approved"),pending:tr("معلق","Pending"),annual:tr("سنوية","Annual"),sick_paid:tr("مرضية مدفوعة","Paid sick"),sick_unpaid:tr("مرضية بدون أجر","Unpaid sick"),unpaid:tr("بدون أجر","Unpaid"),official:tr("رسمية","Official"),present:tr("حضور","Present"),absent:tr("غياب","Absent")})[v]||v||"—";}
const tabs=[["hr_attendance","الحضور والإجازات والانصراف","Attendance & Leave"],["hr_payroll","المرتبات الفعلية","Actual Payroll"],["hr_settings","البيانات الأساسية وقواعد المرتبات","Master Data & Rules"]].filter(x=>can(x[0],"view"));
const run=runs.find(x=>x.period===period);
const attendanceView=()=>{
 const matches=attendance.filter(x=>!search||[x.employeeCode,x.employeeName,x.date,x.status].join(" ").toLowerCase().includes(search.toLowerCase())).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 const leaveRows=leaves.filter(x=>leaveFilter==="all"||x.status===leaveFilter).sort((a,b)=>String(b.startDate).localeCompare(String(a.startDate)));
 return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
  h("div",{className:"hr-metrics"},[
   ["إجمالي الموظفين","Active employees",employees.filter(x=>x.status!=="inactive").length],
   ["حضور اليوم","Present today",attendance.filter(x=>x.date===today()&&x.status!=="absent").length],
   ["غياب مسجل اليوم","Recorded absences",attendance.filter(x=>x.date===today()&&x.status==="absent").length],
   ["طلبات إجازة معلقة","Pending leave requests",leaves.filter(x=>x.status==="pending").length]
  ].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},tr(x[0],x[1])),h("div",{className:"hr-metric-value"},x[2])))),
  can("hr_attendance","add")&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("تسجيل الحضور والانصراف والتأخير والغياب","Attendance, lateness, early exit and absence")),
   h("form",{className:"hr-grid",onSubmit:saveAttendance},
    select(tr("الموظف","Employee"),attForm.employeeId,v=>setAttForm(o=>Object.assign({},o,{employeeId:v})),[["",tr("اختر الموظف","Select employee")],...employeeOptions]),
    field(tr("التاريخ","Date"),attForm.date,v=>setAttForm(o=>Object.assign({},o,{date:v})),{type:"date"}),
    select(tr("الحالة","Status"),attForm.status,v=>setAttForm(o=>Object.assign({},o,{status:v})),[["present",tr("حضور","Present")],["absent",tr("غياب","Absent")]]),
    field(tr("وقت الحضور","Check-in"),attForm.checkIn,v=>setAttForm(o=>Object.assign({},o,{checkIn:v})),{type:"time"}),
    field(tr("وقت الانصراف","Check-out"),attForm.checkOut,v=>setAttForm(o=>Object.assign({},o,{checkOut:v})),{type:"time"}),
    h("label",{className:"hr-field"},h("span",null,tr("تأخير بإذن","Late with permission")),h("input",{type:"checkbox",checked:!!attForm.lateWithPermission,onChange:e=>setAttForm(o=>Object.assign({},o,{lateWithPermission:e.target.checked}))})),
    h("label",{className:"hr-field"},h("span",null,tr("انصراف مبكر بإذن","Early exit with permission")),h("input",{type:"checkbox",checked:!!attForm.earlyExitWithPermission,onChange:e=>setAttForm(o=>Object.assign({},o,{earlyExitWithPermission:e.target.checked}))})),
    field(tr("بيان الإذن","Permission note"),attForm.permissionNote,v=>setAttForm(o=>Object.assign({},o,{permissionNote:v}))),
    h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_attendance","add")&&!attEditingId)||(!can("hr_attendance","edit")&&!!attEditingId)},attEditingId?tr("حفظ التعديل","Save changes"):tr("حفظ الحركة","Save attendance")),attEditingId?button(tr("إلغاء التعديل","Cancel edit"),()=>{setAttEditingId("");setAttForm({employeeId:"",date:today(),checkIn:"",checkOut:"",status:"present",lateWithPermission:false,earlyExitWithPermission:false,permissionNote:""});}):null)
   )
  ),
  can("hr_attendance","add")&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("استيراد ملف ماكينة البصمة","Import attendance-machine file")),h("div",{className:"hr-rule-note"},tr("يدعم Excel وCSV مع اختيار يدوي لعناوين الأعمدة؛ لا يشترط ترتيب ثابت. يعرض معاينة قبل الاستيراد، ويطابق الموظف بالكود أو الاسم ويتجاهل التكرار.","Excel/CSV with flexible manual column mapping, preview, employee matching by code or name, and duplicate skipping.")),
   h("div",{className:"hr-inline",style:{marginTop:"8px"}},h("input",{type:"file",accept:".xlsx,.xls,.csv",onChange:e=>{const f=e.target.files&&e.target.files[0];if(f)void parseFile(f);e.target.value="";}}),file&&h("span",{className:"hr-muted"},file.name)),
   headers.length>0&&h(React.Fragment,null,
    h("div",{className:"hr-import-map",style:{marginTop:"9px"}},[["employeeCode","كود الموظف"],["employeeName","اسم الموظف"],["date","التاريخ"],["checkIn","دخول"],["checkOut","انصراف"]].map(x=>select(tr(x[1],({employeeCode:"Employee code",employeeName:"Employee name",date:"Date",checkIn:"Check-in",checkOut:"Check-out"})[x[0]]),mapping[x[0]],v=>setMapping(o=>Object.assign({},o,{[x[0]]:v})),[["","—"],...headers.map(y=>[y,y])]))),
    h("div",{className:"hr-preview"},table(["#",...headers],fileRows.slice(0,8).map((r,i)=>h("tr",{key:i},h("td",null,i+1),...headers.map((head,j)=>h("td",{key:j},String(r[head]??"")))))),
    h("div",{className:"hr-inline"},h("span",{className:"hr-muted"},tr("عدد الصفوف: ","Rows: ")+fileRows.length),button(tr("تأكيد الاستيراد","Import rows"),()=>void importFile(),"primary",busy||!fileRows.length))
   )
  ),
  can("hr_attendance","add")&&h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("الإجازات والأذون","Leaves and permissions")),
   h("form",{className:"hr-grid",onSubmit:saveLeave},
    select(tr("الموظف","Employee"),leaveForm.employeeId,v=>setLeaveForm(o=>Object.assign({},o,{employeeId:v})),[["",tr("اختر الموظف","Select employee")],...employeeOptions]),
    select(tr("النوع","Type"),leaveForm.type,v=>setLeaveForm(o=>Object.assign({},o,{type:v,paid:["annual","sick_paid","official"].includes(v)})),[["annual",tr("سنوية","Annual")],["sick_paid",tr("مرضية مدفوعة","Paid sick")],["sick_unpaid",tr("مرضية بدون أجر","Unpaid sick")],["unpaid",tr("بدون أجر","Unpaid")],["official",tr("رسمية","Official")]]),
    field(tr("من","From"),leaveForm.startDate,v=>setLeaveForm(o=>Object.assign({},o,{startDate:v})),{type:"date"}),
    field(tr("إلى","To"),leaveForm.endDate,v=>setLeaveForm(o=>Object.assign({},o,{endDate:v})),{type:"date"}),
    field(tr("الأيام","Days"),leaveForm.days,v=>setLeaveForm(o=>Object.assign({},o,{days:v})),{type:"number",min:0,step:.5}),
    field(tr("السبب","Reason"),leaveForm.reason,v=>setLeaveForm(o=>Object.assign({},o,{reason:v}))),
    h("label",{className:"hr-inline"},h("input",{type:"checkbox",checked:!!leaveForm.paid,onChange:e=>setLeaveForm(o=>Object.assign({},o,{paid:e.target.checked}))}),tr("مدفوعة الأجر","Paid")),
    h("div",{className:"hr-inline"},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_attendance","add")&&!leaveEditingId)||(!can("hr_attendance","edit")&&!!leaveEditingId)},leaveEditingId?tr("حفظ تعديل الطلب","Save leave changes"):tr("تسجيل الطلب","Submit request")),leaveEditingId?button(tr("إلغاء","Cancel"),()=>{setLeaveEditingId("");setLeaveForm({employeeId:"",type:"annual",startDate:today(),endDate:today(),days:1,paid:true,reason:""});}):null)
   )
  ),
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("سجل الحضور","Attendance register")),h("div",{className:"hr-rule-note"},tr("يُحتسب التأخير والانصراف المبكر وفق القواعد المحفوظة. لا يُسجل الغياب تلقائيًا لمجرد غياب بصمة؛ سجله صراحة أو استورده من تقرير الماكينة حتى لا يُخصم بسبب نقص الملف.","Late and early departure use saved rules. Missing punches are not automatically treated as absence; record absence explicitly or import it from the machine report to avoid incorrect deductions.")),field(tr("بحث","Search"),search,setSearch),
   table(["الموظف","التاريخ","دخول","انصراف","الحالة","إذن تأخير","إذن مبكر","إجراء"].map(x=>tr(x,({الموظف:"Employee",التاريخ:"Date",دخول:"In",انصراف:"Out",الحالة:"Status","إذن تأخير":"Late permission","إذن مبكر":"Early permission",إجراء:"Action"})[x]||x)),matches.slice(0,120).map(r=>h("tr",{key:r.id},h("td",null,(r.employeeCode||"")+" — "+(r.employeeName||"")),h("td",null,r.date),h("td",null,r.checkIn||"—"),h("td",null,r.checkOut||"—"),h("td",null,status(r.status)),h("td",null,r.lateWithPermission?"✓":"—"),h("td",null,r.earlyExitWithPermission?"✓":"—"),h("td",null,h("div",{className:"hr-actions"},can("hr_attendance","edit")?button(tr("تعديل","Edit"),()=>startAttendanceEdit(r)):null,can("hr_attendance","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف الحركة؟","Delete this record?")))void perform({action:"delete",resource:"attendance",id:r.id},tr("تم الحذف.","Deleted."));},"danger"):null))))),
   h("div",{className:"hr-section-title"},tr("طلبات الإجازات","Leave requests")),
   select(tr("الحالة","Status"),leaveFilter,v=>setLeaveFilter(v),[["all",tr("الكل","All")],["pending",tr("معلقة","Pending")],["approved",tr("معتمدة","Approved")],["rejected",tr("مرفوضة","Rejected")]]),
   table(["الموظف","النوع","من","إلى","أيام","الأجر","الحالة","الإجراء"].map(x=>tr(x,({الموظف:"Employee",النوع:"Type",من:"From",إلى:"To",أيام:"Days",الأجر:"Paid",الحالة:"Status",الإجراء:"Action"})[x]||x)),leaveRows.map(r=>h("tr",{key:r.id},h("td",null,(r.employeeCode||"")+" — "+(r.employeeName||"")),h("td",null,status(r.type)),h("td",null,r.startDate),h("td",null,r.endDate),h("td",null,r.days),h("td",null,r.paid?tr("مدفوعة","Yes"):tr("غير مدفوعة","No")),h("td",null,status(r.status)),h("td",null,h("div",{className:"hr-actions"},r.status==="pending"&&can("hr_attendance","edit")?button(tr("تعديل","Edit"),()=>startLeaveEdit(r)):null,r.status==="pending"&&can("hr_attendance","approve")?button(tr("اعتماد","Approve"),()=>void perform({action:"approveLeave",id:r.id},tr("تم الاعتماد.","Approved.")),"success"):null,can("hr_attendance","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف الطلب؟","Delete request?")))void perform({action:"delete",resource:"leaves",id:r.id},tr("تم الحذف.","Deleted."));},"danger"):null))))))
 ));
};
const payrollView=()=>{
 const run=runs.find(x=>x.period===period);
 return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("احتساب المرتبات الفعلية","Calculate actual payroll")),h("div",{className:"hr-inline"},field(tr("شهر المرتب","Payroll month"),period,setPeriod,{type:"month"}),button(tr("احتساب المسودة","Calculate draft"),()=>void perform({action:"calculatePayroll",period},tr("تم احتساب كشف المرتبات كمسودة.","Payroll calculated as a draft.")),"primary",busy||!can("hr_payroll","add")),button(tr("تحديث","Refresh"),refresh,"",busy))),
  run&&h(React.Fragment,null,
   h("div",{className:"hr-metrics"},[["إجمالي المرتبات","Gross",run.grossTotal],["إجمالي الخصومات","Deductions",run.deductionsTotal],["صافي المرتبات","Net payroll",run.netTotal],["الموظفون","Employees",run.employeeCount]].map((x,i)=>h("div",{className:"hr-card",key:i},h("div",{className:"hr-metric-label"},tr(x[0],x[1])),h("div",{className:"hr-metric-value"},i===3?x[2]:fmt(x[2]))))),
   h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("كشف المرتبات التفصيلي","Payroll details"),h("span",{className:"hr-pill "+run.status},status(run.status))),
    table(["الكود","الموظف","أساسي","بدلات","إضافي","KPI","تأخير","انصراف مبكر","غياب","إجازة بدون أجر","خصومات أخرى","الصافي"].map(x=>tr(x,({الكود:"Code",الموظف:"Employee",أساسي:"Basic",بدلات:"Allowances",إضافي:"Overtime",KPI:"KPI",تأخير:"Late","انصراف مبكر":"Early exit",غياب:"Absence","إجازة بدون أجر":"Unpaid leave","خصومات أخرى":"Other deductions",الصافي:"Net"})[x]||x)),(run.rows||[]).map(r=>h("tr",{key:r.employeeId},h("td",null,r.employeeCode),h("td",null,r.employeeName),h("td",null,fmt(r.basicSalary)),h("td",null,fmt(r.allowances)),h("td",null,fmt(r.overtimeAmount)),h("td",null,fmt(r.kpiBonus)),h("td",null,fmt(r.lateDeduction)),h("td",null,fmt(r.earlyExitDeduction)),h("td",null,fmt(r.absenceDeduction)),h("td",null,fmt(r.unpaidLeaveDeduction)),h("td",null,fmt(r.otherDeductions)),h("td",{style:{fontWeight:900}},fmt(r.netSalary))))),
    h("div",{className:"hr-inline",style:{marginTop:"8px"}},run.status==="draft"&&can("hr_payroll","add")?button(tr("إرسال للمراجعة","Submit for review"),()=>void perform({action:"submitPayroll",id:run.id},tr("تم إرسال الكشف للمراجعة.","Submitted for review.")),"primary",busy):null,run.status==="review"&&can("hr_payroll","approve")?button(tr("اعتماد المرتبات","Approve payroll"),()=>{if(confirm(tr("اعتماد الكشف؟ لن يتم إنشاء قيد مالي.","Approve payroll? No journal will be created.")))void perform({action:"approvePayroll",id:run.id},tr("تم اعتماد المرتبات دون ترحيل مالي.","Payroll approved without accounting posting."));},"success",busy):null,h("span",{className:"hr-muted"},tr("الاعتماد لا ينشئ قيدًا ولا يرحّل للأستاذ العام.","Approval does not post to the general ledger.")))
   )
  ),
  !run&&h("section",{className:"hr-card hr-muted"},tr("لا يوجد كشف لهذا الشهر. أكمل البيانات والقواعد ثم احتسب المرتبات.","No payroll for this month yet. Complete employee data and rules, then calculate.")),
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("تاريخ كشوف المرتبات","Payroll history")),table(["الشهر","عدد الموظفين","الإجمالي","الخصومات","الصافي","الحالة"].map(x=>tr(x,({الشهر:"Month","عدد الموظفين":"Employees",الإجمالي:"Gross",الخصومات:"Deductions",الصافي:"Net",الحالة:"Status"})[x]||x)),runs.slice().sort((a,b)=>String(b.period).localeCompare(String(a.period))).map(r=>h("tr",{key:r.id},h("td",null,r.period),h("td",null,r.employeeCount),h("td",null,fmt(r.grossTotal)),h("td",null,fmt(r.deductionsTotal)),h("td",null,fmt(r.netTotal)),h("td",null,status(r.status)))))
 ));
};
const settingsView=()=>{
 const visible=employees.filter(x=>!employeeSearch||[x.code,x.name,x.department,x.jobTitle].join(" ").toLowerCase().includes(employeeSearch.toLowerCase()));
 const salaries=employeeForm.monthlySalaries||{},scores=employeeForm.monthlyKpiScores||{};
 return h("div",{className:"hr-root",dir:props.rtl===false?"ltr":"rtl"},
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("البيانات الأساسية للموظفين","Employee master data"),can("hr_settings","add")?button(tr("إضافة موظف","Add employee"),()=>startEmployee(null),"primary"):null)),
  (editingId||employeeForm.name||employeeForm.code)&&h("form",{className:"hr-card",onSubmit:saveEmployee},
   h("div",{className:"hr-section-title"},tr("بيانات الموظف والراتب الأساسي","Employee and basic salary")),
   h("div",{className:"hr-grid"},
    field(tr("كود الموظف","Employee code"),employeeForm.code,v=>updateEmployee("code",v),{required:true}),
    field(tr("اسم الموظف","Employee name"),employeeForm.name,v=>updateEmployee("name",v),{required:true}),
    field(tr("القسم","Department"),employeeForm.department,v=>updateEmployee("department",v)),
    field(tr("الوظيفة","Job title"),employeeForm.jobTitle,v=>updateEmployee("jobTitle",v)),
    field(tr("تاريخ التعيين","Hire date"),employeeForm.hireDate,v=>updateEmployee("hireDate",v),{type:"date"}),
    select(tr("الحالة","Status"),employeeForm.status,v=>updateEmployee("status",v),[["active",tr("نشط","Active")],["inactive",tr("غير نشط","Inactive")]]),
    field(tr("بدلات ثابتة","Fixed allowances"),employeeForm.fixedAllowances,v=>updateEmployee("fixedAllowances",v),{type:"number",min:0,step:.01}),
    field(tr("خصومات ثابتة","Fixed deductions"),employeeForm.fixedDeductions,v=>updateEmployee("fixedDeductions",v),{type:"number",min:0,step:.01})
   ),
   h("div",{className:"hr-inline",style:{marginTop:"10px"}},field(tr("سنة المرتبات","Salary year"),year,setYear,{type:"number",min:2000,max:2100}),h("b",null,tr("المرتب الأساسي لكل شهر","Basic salary per month"))),
   h("div",{className:"hr-months"},months.map(m=>{const k=year+"-"+m;return field(tr("شهر ","Month ")+m,salaries[k]??"",v=>setEmployeeForm(o=>Object.assign({},o,{monthlySalaries:Object.assign({},o.monthlySalaries||{},{[k]:v})})),{type:"number",min:0,step:.01});})),
   h("div",{className:"hr-section-title",style:{marginTop:"10px"}},tr("درجة KPI لكل شهر (من 100)","Monthly KPI score (out of 100)")),
   h("div",{className:"hr-months"},months.map(m=>{const k=year+"-"+m;return field(tr("KPI شهر ","KPI month ")+m,scores[k]??0,v=>setEmployeeForm(o=>Object.assign({},o,{monthlyKpiScores:Object.assign({},o.monthlyKpiScores||{},{[k]:v})})),{type:"number",min:0,max:100});})),
   field(tr("ملاحظات","Notes"),employeeForm.notes,v=>updateEmployee("notes",v)),
   h("div",{className:"hr-inline",style:{marginTop:"10px"}},h("button",{type:"submit",className:"hr-btn primary",disabled:busy||(!can("hr_settings","add")&&!editingId)||(!can("hr_settings","edit")&&!!editingId)},tr("حفظ بيانات الموظف","Save employee")),button(tr("إلغاء","Cancel"),()=>{setEditingId("");startEmployee(null);}))
  ),
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("قائمة الموظفين","Employees")),field(tr("بحث","Search"),employeeSearch,setEmployeeSearch),table(["الكود","الاسم","القسم","الوظيفة","الحالة","الإجراءات"].map(x=>tr(x,({الكود:"Code",الاسم:"Name",القسم:"Department",الوظيفة:"Job title",الحالة:"Status",الإجراءات:"Actions"})[x]||x)),visible.map(e=>h("tr",{key:e.id},h("td",null,e.code),h("td",null,e.name),h("td",null,e.department||"—"),h("td",null,e.jobTitle||"—"),h("td",null,e.status==="inactive"?tr("غير نشط","Inactive"):tr("نشط","Active")),h("td",null,h("div",{className:"hr-actions"},can("hr_settings","edit")?button(tr("تعديل","Edit"),()=>startEmployee(e)):null,can("hr_settings","delete")?button(tr("حذف","Delete"),()=>{if(confirm(tr("حذف الموظف؟ ستظل كشوف المرتبات التاريخية محفوظة.","Delete employee? Historical payroll runs remain.")))void perform({action:"delete",resource:"employees",id:e.id},tr("تم حذف الموظف.","Employee deleted."));},"danger"):null))))),
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("قواعد الحضور والانصراف","Attendance and departure rules")),h("div",{className:"hr-rule-note"},tr("لا تفترض المنظومة وقت الوردية أو فترة السماح؛ أدخل قواعد شركتك. الحركات ذات الإذن لا تخصم إذا تم تسجيل الإذن المعتمد.","Shift hours and grace periods are not assumed. Enter your company's rules. Authorized late/early-exit records are excluded from deductions.")),
   h("div",{className:"hr-grid",style:{marginTop:"8px"}},
    field(tr("أيام العمل الشهرية","Working days per month"),attRules.workingDaysPerMonth,v=>setAttRules(o=>Object.assign({},o,{workingDaysPerMonth:v})),{type:"number",min:1,max:31}),
    field(tr("بداية الوردية","Shift start"),attRules.shiftStart,v=>setAttRules(o=>Object.assign({},o,{shiftStart:v})),{type:"time"}),
    field(tr("نهاية الوردية","Shift end"),attRules.shiftEnd,v=>setAttRules(o=>Object.assign({},o,{shiftEnd:v})),{type:"time"}),
    field(tr("سماح التأخير بالدقائق","Late grace minutes"),attRules.graceMinutes,v=>setAttRules(o=>Object.assign({},o,{graceMinutes:v})),{type:"number",min:0}),
    field(tr("سماح الانصراف المبكر","Early-exit grace minutes"),attRules.earlyGraceMinutes,v=>setAttRules(o=>Object.assign({},o,{earlyGraceMinutes:v})),{type:"number",min:0})
   ),button(tr("حفظ قواعد الحضور","Save attendance rules"),()=>void saveRule("attendanceRules",{workingDaysPerMonth:num(attRules.workingDaysPerMonth),shiftStart:attRules.shiftStart,shiftEnd:attRules.shiftEnd,graceMinutes:num(attRules.graceMinutes),earlyGraceMinutes:num(attRules.earlyGraceMinutes),calculateAbsenceFromCalendar:false},tr("تم حفظ قواعد الحضور.","Attendance rules saved.")),"primary",busy||(!can("hr_settings","add")&&!can("hr_settings","edit")))
  ),
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("قواعد المرتبات والخصومات","Salary and deduction rules")),
   h("div",{className:"hr-grid"},
    field(tr("خصم الدقيقة","Deduction per minute"),payRules.perMinuteDeduction,v=>setPayRules(o=>Object.assign({},o,{perMinuteDeduction:v})),{type:"number",min:0,step:.01}),
    field(tr("خصم يوم الغياب (0 = أجر اليوم)","Absence deduction/day (0 = daily rate)"),payRules.perDayDeduction,v=>setPayRules(o=>Object.assign({},o,{perDayDeduction:v})),{type:"number",min:0,step:.01}),
    field(tr("معامل الوقت الإضافي","Overtime multiplier"),payRules.overtimeMultiplier,v=>setPayRules(o=>Object.assign({},o,{overtimeMultiplier:v})),{type:"number",min:0,step:.1})
   ),button(tr("حفظ قواعد المرتبات","Save salary rules"),()=>void saveRule("salaryRules",{perMinuteDeduction:num(payRules.perMinuteDeduction),perDayDeduction:num(payRules.perDayDeduction),overtimeMultiplier:num(payRules.overtimeMultiplier)},tr("تم حفظ قواعد المرتبات.","Salary rules saved.")),"primary",busy||(!can("hr_settings","add")&&!can("hr_settings","edit")))
  ),
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("قواعد KPI","KPI rules")),
   h("div",{className:"hr-grid"},
    h("label",{className:"hr-inline"},h("input",{type:"checkbox",checked:!!kpiRules.enabled,onChange:e=>setKpiRules(o=>Object.assign({},o,{enabled:e.target.checked}))}),tr("تفعيل حافز KPI","Enable KPI bonus")),
    field(tr("الحد الأدنى للتقييم","Minimum score"),kpiRules.minimumScore,v=>setKpiRules(o=>Object.assign({},o,{minimumScore:v})),{type:"number",min:0,max:100}),
    field(tr("نسبة الحافز من الأساسي عند 100%","Bonus % of basic at 100%"),kpiRules.bonusPercentAt100,v=>setKpiRules(o=>Object.assign({},o,{bonusPercentAt100:v})),{type:"number",min:0,max:300,step:.1})
   ),button(tr("حفظ قواعد KPI","Save KPI rules"),()=>void saveRule("kpiRules",{enabled:!!kpiRules.enabled,minimumScore:num(kpiRules.minimumScore),bonusPercentAt100:num(kpiRules.bonusPercentAt100)},tr("تم حفظ قواعد KPI.","KPI rules saved.")),"primary",busy||(!can("hr_settings","add")&&!can("hr_settings","edit")))
  ),
  h("section",{className:"hr-card"},h("div",{className:"hr-section-title"},tr("سجل تغييرات المرتبات","Salary change history")),table(["كود الموظف","تاريخ السريان","المرتب","السبب"].map(x=>tr(x,({"كود الموظف":"Employee code","تاريخ السريان":"Effective from",المرتب:"Salary",السبب:"Reason"})[x]||x)),rows(data.salaryHistory).sort((a,b)=>String(b.effectiveFrom).localeCompare(String(a.effectiveFrom))).map(x=>h("tr",{key:x.id},h("td",null,x.employeeCode||x.employeeId),h("td",null,x.effectiveFrom),h("td",null,fmt(x.basicSalary)),h("td",null,x.reason||"—"))))
  )
 ));
};
const body=screen==="hr_payroll"?payrollView():screen==="hr_settings"?settingsView():attendanceView();
return h("div",{className:"hr-module-shell",dir:props.rtl===false?"ltr":"rtl"},
 h("style",null,styleText),
 h("div",{className:"hr-titlebar"},h("div",null,h("h2",null,"HR and Salaries"),h("p",null,tr("إدارة الموارد البشرية والحضور والمرتبات ومؤشرات الأداء","Employee records, attendance, payroll and KPI management"))),h("div",{className:"hr-inline"},h("span",{className:"hr-pill"},tr("بيانات مستقلة وصلاحيات منفصلة","Isolated data · scoped permissions")),button(tr("تحديث","Refresh"),refresh,"",busy))),
 h("div",{className:"hr-tabs"},tabs.map(x=>h("button",{type:"button",key:x[0],className:"hr-tab "+(screen===x[0]?"active":""),onClick:()=>{setScreen(x[0]);if(props.onScreenChange)props.onScreenChange(x[0]);}},props.rtl===false?x[2]:x[1]))),
 message&&h("div",{className:"hr-notice "+tone},message),busy&&h("div",{className:"hr-muted"},tr("جارٍ التنفيذ...","Processing...")),
 allowed.length?body:h("div",{className:"hr-card"},tr("لا توجد صلاحيات لعرض وحدة الموارد البشرية والمرتبات. راجع مدير النظام.","No HR permissions are assigned. Contact the administrator."))
);
}
window.PEST_HR_SALARIES_MODULE=HrSalariesModule;
})();