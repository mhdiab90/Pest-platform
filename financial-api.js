
const COMPANY_TAX_REGISTRATION_NUMBER = "589845268";
function normalizeTaxRegistrationNumber(value) {
  return String(value || "").replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))).replace(/[^0-9]/g, "");
}
function extractEtaParty(block) {
  const source = String(block || "");
  const nameMatch = source.match(/Taxpayer\s+Name\s*:\s*([\s\S]*?)(?=\s+Registration\s+Number\s*:)/i);
  const taxMatch = source.match(/Registration\s+Number\s*:\s*#?\s*([0-9]{6,15})/i);
  const cleanName = value => String(value || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  return { name: cleanName(nameMatch && nameMatch[1]), taxNumber: normalizeTaxRegistrationNumber(taxMatch && taxMatch[1]) };
}
function extractEtaInvoiceParties(value) {
  const source = String(value || ""), issuerMarker = /Issuer\s*\(\s*From\s*\)/i.exec(source), recipientMarker = /Recipients?\s*\(\s*To\s*\)/i.exec(source);
  if (!issuerMarker || !recipientMarker || recipientMarker.index <= issuerMarker.index) return {};
  const recipientRest = source.slice(recipientMarker.index + recipientMarker[0].length), itemMarker = /Code\s+Name/i.exec(recipientRest);
  const issuer = extractEtaParty(source.slice(issuerMarker.index + issuerMarker[0].length, recipientMarker.index));
  const recipient = extractEtaParty(itemMarker ? recipientRest.slice(0, itemMarker.index) : recipientRest);
  return { issuerName: issuer.name, issuerTaxNumber: issuer.taxNumber, recipientName: recipient.name, recipientTaxNumber: recipient.taxNumber };
}

function extractInternalInvoiceNumber(value) {
  const source = String(value || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  const valueMatch = /\bInternal\s*id\s*[:：]\s*([0-9\u0660-\u0669\u06F0-\u06F9]+)/i.exec(source);
  return valueMatch ? normalizeTaxRegistrationNumber(valueMatch[1]).slice(0,120) : "";
}

const DEFAULT_VAT_CODES = [
 {code:"VAT-IN-14",name:"ضريبة قيمة مضافة مدخلات — السعر العام 14%",taxType:"vat_input",rate:14,effectiveFrom:"2017-07-01",etaTaxType:"T1"},
 {code:"VAT-OUT-14",name:"ضريبة قيمة مضافة مخرجات — السعر العام 14%",taxType:"vat_output",rate:14,effectiveFrom:"2017-07-01",etaTaxType:"T1"},
 {code:"VAT-IN-05",name:"ضريبة مدخلات — سعر خاص 5% (للحالات القانونية فقط)",taxType:"vat_input",rate:5,effectiveFrom:"2026-07-29",etaTaxType:"T1"},
 {code:"VAT-OUT-05",name:"ضريبة مخرجات — سعر خاص 5% (للحالات القانونية فقط)",taxType:"vat_output",rate:5,effectiveFrom:"2026-07-29",etaTaxType:"T1"},
 {code:"VAT-IN-00",name:"ضريبة مدخلات — صفرية 0%",taxType:"vat_input",rate:0,effectiveFrom:"2017-07-01",etaTaxType:"T1"},
 {code:"VAT-OUT-00",name:"ضريبة مخرجات — صفرية 0%",taxType:"vat_output",rate:0,effectiveFrom:"2017-07-01",etaTaxType:"T1"}
];

const DEFAULT_STAFF_ACCOUNTS = [
 {code:"1220",name:"العهد لدى العاملين",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"employeeCustody"},
 {code:"1230",name:"السلف لدى العاملين",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"employeeAdvance"}
];
const DEFAULT_PARTY_ADVANCE_ACCOUNTS = [
 {code:"1240",name:"دفعات مقدمة للموردين",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"vendor"},
 {code:"2130",name:"دفعات مقدمة من العملاء",type:"liability",nature:"credit",parentCode:"21",isControl:true,subledgerType:"customer"}
];
const DEFAULT_BANK_ACCOUNT_CODE = "BDE-EGP";
const DEFAULT_BANK_ACCOUNTS = [
 {code:"BDE-EGP",name:"بنك تنمية الصادرات المصري — جنيه مصري",accountCode:"1120",currency:"EGP",isDefault:true,active:true},
 {code:"BDE-USD",name:"بنك تنمية الصادرات المصري — دولار أمريكي",accountCode:"1120",currency:"USD",isDefault:false,active:true}
];
const DEFAULT_CHEQUE_ACCOUNTS = [
 {code:"1130",name:"شيكات واردة تحت التحصيل",type:"asset",nature:"debit",parentCode:"11"},
 {code:"2140",name:"شيكات صادرة لم تقدم للبنك",type:"liability",nature:"credit",parentCode:"21"}
];
const isRefundableThirdPartyDepositAccount = account => {
 const normalized=String(account&&account.name||"").normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/[ةه]/g,"ه").replace(/ى/g,"ي").replace(/[^ء-ي]/g,"");
 return normalized.includes("تاميناتمسترده")&&normalized.includes("الغير");
};
const PARTNER_CURRENT_ACCOUNT_CONFIG = [
 {username:"haitham Ibrahim mahmoud",partnerName:"م/ هيثم إبراهيم",code:"3201",name:"جاري شريك م/ هيثم إبراهيم"},
 {username:"Thabetrabea",email:"thabetrabea@gmail.com",partnerName:"أ/ ثابت ربيع",code:"3202",name:"جاري شريك أ/ ثابت ربيع"}
];
const DEFAULT_PARTNER_CURRENT_ACCOUNTS = [
 {code:"32",name:"جاري الشركاء",type:"equity",nature:"credit",isGroup:true,parentCode:"3"},
 {code:"3201",name:"جاري شريك م/ هيثم إبراهيم",type:"equity",nature:"credit",parentCode:"32",isControl:true,subledgerType:"partnerCurrentAccount"},
 {code:"3202",name:"جاري شريك أ/ ثابت ربيع",type:"equity",nature:"credit",parentCode:"32",isControl:true,subledgerType:"partnerCurrentAccount"}
];

const DEFAULT_EQUITY_ACCOUNTS = [
 {code:"31",name:"رأس المال",type:"equity",nature:"credit",isGroup:true,parentCode:"3"},
 {code:"3100",name:"رأس المال المصدر والمدفوع",type:"equity",nature:"credit",parentCode:"31"},
 {code:"33",name:"الأرباح المرحلة",type:"equity",nature:"credit",isGroup:true,parentCode:"3"},
 {code:"3300",name:"الأرباح المرحلة",type:"equity",nature:"credit",parentCode:"33",isRetainedEarnings:true},
 {code:"34",name:"أرباح العام الحالي",type:"equity",nature:"credit",isGroup:true,parentCode:"3"},
 {code:"3400",name:"صافي أرباح العام",type:"equity",nature:"credit",parentCode:"34",isComputed:true,isSystem:true},
 {code:"39",name:"تسويات الأرصدة الافتتاحية والمخزنية",type:"equity",nature:"credit",isGroup:true,parentCode:"3"},
 {code:"3900",name:"حساب موازنة الأرصدة الافتتاحية وتسويات المخزون",type:"equity",nature:"credit",parentCode:"39"}
];

const DEFAULT_OTHER_CREDITORS_ACCOUNTS = [
 {code:"219",name:"الدائنون وأرصدة دائنة أخرى",type:"liability",nature:"credit",isGroup:true,parentCode:"21"},
 {code:"2191",name:"مصروفات مستحقة",type:"liability",nature:"credit",parentCode:"219"},
 {code:"2192",name:"ضريبة كسب العمل",type:"liability",nature:"credit",parentCode:"219"},
 {code:"2193",name:"المساهمة التكافلية للشهداء",type:"liability",nature:"credit",parentCode:"219"},
 {code:"2194",name:"المساهمة التكافلية للتأمين الصحي الشامل",type:"liability",nature:"credit",parentCode:"219"},
 {code:"2195",name:"ضريبة الدخل",type:"liability",nature:"credit",parentCode:"219"},
 {code:"2196",name:"أتعاب مراقب الحسابات",type:"liability",nature:"credit",parentCode:"219"}
];

const DEFAULT_EXPENSE_ACCOUNTS = [
 {code:"65",name:"مصروفات الصيانة والإصلاحات",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"6501",name:"صيانة وإصلاح الآلات والمعدات",type:"expense",nature:"debit",parentCode:"65",statementGroup:"operating"},
 {code:"6502",name:"صيانة المباني والمنشآت",type:"expense",nature:"debit",parentCode:"65",statementGroup:"operating"},
 {code:"6503",name:"صيانة الكهرباء والسباكة والتكييف",type:"expense",nature:"debit",parentCode:"65",statementGroup:"operating"},
 {code:"6504",name:"قطع غيار ومستلزمات صيانة مستهلكة",type:"expense",nature:"debit",parentCode:"65",statementGroup:"operating"},
 {code:"6505",name:"مقاولات وخدمات صيانة خارجية",type:"expense",nature:"debit",parentCode:"65",statementGroup:"operating"},
 {code:"66",name:"مصروفات التدريب والتطوير",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"6601",name:"دورات تدريبية وتأهيل العاملين",type:"expense",nature:"debit",parentCode:"66",statementGroup:"administrative"},
 {code:"6602",name:"مؤتمرات وندوات وورش عمل",type:"expense",nature:"debit",parentCode:"66",statementGroup:"administrative"},
 {code:"6603",name:"كتب ومراجع ومواد تعليمية",type:"expense",nature:"debit",parentCode:"66",statementGroup:"administrative"},
 {code:"67",name:"مصروفات النظافة والصحة العامة",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"6701",name:"مواد ومستلزمات النظافة",type:"expense",nature:"debit",parentCode:"67",statementGroup:"operating"},
 {code:"6702",name:"خدمات وعقود النظافة",type:"expense",nature:"debit",parentCode:"67",statementGroup:"operating"},
 {code:"6703",name:"مكافحة الحشرات والتطهير والتعقيم",type:"expense",nature:"debit",parentCode:"67",statementGroup:"operating"},
 {code:"6704",name:"جمع المخلفات والتخلص الآمن منها",type:"expense",nature:"debit",parentCode:"67",statementGroup:"operating"},
 {code:"68",name:"مصروفات البوفيه والضيافة",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"6801",name:"مشتريات البوفيه والأغذية",type:"expense",nature:"debit",parentCode:"68",statementGroup:"administrative"},
 {code:"6802",name:"مشروبات وقهوة وشاي ومياه",type:"expense",nature:"debit",parentCode:"68",statementGroup:"administrative"},
 {code:"6803",name:"ضيافة واستقبال الزوار والعملاء",type:"expense",nature:"debit",parentCode:"68",statementGroup:"administrative"},
 {code:"6804",name:"تموين الاجتماعات والفعاليات",type:"expense",nature:"debit",parentCode:"68",statementGroup:"administrative"},
 {code:"69",name:"مصروفات الأدوات والمستلزمات المكتبية",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"6901",name:"أدوات كتابية وقرطاسية",type:"expense",nature:"debit",parentCode:"69",statementGroup:"administrative"},
 {code:"6902",name:"طباعة وتصوير ومستندات",type:"expense",nature:"debit",parentCode:"69",statementGroup:"administrative"},
 {code:"6903",name:"أحبار وتونر ومستلزمات الطابعات",type:"expense",nature:"debit",parentCode:"69",statementGroup:"administrative"},
 {code:"6904",name:"أدوات ومستلزمات مكتبية صغيرة",type:"expense",nature:"debit",parentCode:"69",statementGroup:"administrative"},
 {code:"70",name:"مصروفات المرافق والطاقة",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7001",name:"استهلاك الكهرباء",type:"expense",nature:"debit",parentCode:"70",statementGroup:"operating"},
 {code:"7002",name:"استهلاك المياه",type:"expense",nature:"debit",parentCode:"70",statementGroup:"operating"},
 {code:"7003",name:"الغاز والوقود التشغيلي",type:"expense",nature:"debit",parentCode:"70",statementGroup:"operating"},
 {code:"71",name:"مصروفات الاتصالات وتقنية المعلومات",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7101",name:"إنترنت وخدمات نقل البيانات",type:"expense",nature:"debit",parentCode:"71",statementGroup:"administrative"},
 {code:"7102",name:"هواتف واتصالات محمولة وثابتة",type:"expense",nature:"debit",parentCode:"71",statementGroup:"administrative"},
 {code:"7103",name:"اشتراكات البرامج والتراخيص السحابية",type:"expense",nature:"debit",parentCode:"71",statementGroup:"administrative"},
 {code:"7104",name:"صيانة ودعم أجهزة الحاسب والشبكات",type:"expense",nature:"debit",parentCode:"71",statementGroup:"administrative"},
 {code:"72",name:"المصروفات المهنية والاستشارية",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7201",name:"استشارات إدارية وفنية وهندسية",type:"expense",nature:"debit",parentCode:"72",statementGroup:"administrative"},
 {code:"7202",name:"مراجعة ومحاسبة واستشارات ضريبية",type:"expense",nature:"debit",parentCode:"72",statementGroup:"administrative"},
 {code:"7203",name:"خدمات قانونية ومحاماة",type:"expense",nature:"debit",parentCode:"72",statementGroup:"administrative"},
 {code:"7204",name:"رسوم حكومية وتراخيص وتجديدات",type:"expense",nature:"debit",parentCode:"72",statementGroup:"administrative"},
 {code:"73",name:"مصروفات الانتقالات والسفر والإقامة",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7301",name:"انتقالات العاملين ومأموريات داخلية",type:"expense",nature:"debit",parentCode:"73",statementGroup:"administrative"},
 {code:"7302",name:"سفر وانتقالات عمل خارجية",type:"expense",nature:"debit",parentCode:"73",statementGroup:"administrative"},
 {code:"7303",name:"إقامة وانتقالات سفر",type:"expense",nature:"debit",parentCode:"73",statementGroup:"administrative"},
 {code:"74",name:"مصروفات السلامة والصحة المهنية والبيئة",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7401",name:"ملابس ومهمات الوقاية الشخصية",type:"expense",nature:"debit",parentCode:"74",statementGroup:"operating"},
 {code:"7402",name:"مستلزمات السلامة والإطفاء المستهلكة",type:"expense",nature:"debit",parentCode:"74",statementGroup:"operating"},
 {code:"7403",name:"فحوصات وخدمات الصحة المهنية",type:"expense",nature:"debit",parentCode:"74",statementGroup:"administrative"},
 {code:"7404",name:"خدمات حماية البيئة والقياسات البيئية",type:"expense",nature:"debit",parentCode:"74",statementGroup:"operating"},
 {code:"75",name:"مصروفات المعامل والجودة والاختبارات",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7501",name:"كيماويات وخامات ومستهلكات المعامل",type:"expense",nature:"debit",parentCode:"75",statementGroup:"operating"},
 {code:"7502",name:"اختبارات وتحاليل ومعايرة خارجية",type:"expense",nature:"debit",parentCode:"75",statementGroup:"operating"},
 {code:"7503",name:"اعتمادات وشهادات الجودة والمواصفات",type:"expense",nature:"debit",parentCode:"75",statementGroup:"operating"},
 {code:"76",name:"مصروفات العاملين والرعاية الاجتماعية",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7601",name:"رعاية وأنشطة اجتماعية للعاملين",type:"expense",nature:"debit",parentCode:"76",statementGroup:"administrative"},
 {code:"7602",name:"وجبات ومياه للعاملين",type:"expense",nature:"debit",parentCode:"76",statementGroup:"administrative"},
 {code:"7603",name:"رعاية طبية ومستلزمات إسعافات أولية",type:"expense",nature:"debit",parentCode:"76",statementGroup:"administrative"},
 {code:"77",name:"مصروفات التأمين والاشتراكات",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7701",name:"أقساط التأمين على الممتلكات والمسؤولية",type:"expense",nature:"debit",parentCode:"77",statementGroup:"administrative"},
 {code:"7702",name:"اشتراكات ورسوم عضوية مهنية",type:"expense",nature:"debit",parentCode:"77",statementGroup:"administrative"},
 {code:"78",name:"مصروفات الدعاية والتسويق",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7801",name:"دعاية وإعلان وتسويق",type:"expense",nature:"debit",parentCode:"78",statementGroup:"administrative"},
 {code:"7802",name:"معارض ومطبوعات ومواد ترويجية",type:"expense",nature:"debit",parentCode:"78",statementGroup:"administrative"}
];

const DEFAULT_BALANCE_ADJUSTMENT_ACCOUNTS = [
 {code:"43",name:"مكاسب وفروق تسويات الأرصدة",type:"revenue",nature:"credit",isGroup:true,parentCode:"4"},
 {code:"4301",name:"مكاسب تسوية أرصدة الموردين والعملاء",type:"revenue",nature:"credit",parentCode:"43",statementGroup:"finance"},
 {code:"4302",name:"فروق تقريب دائنة",type:"revenue",nature:"credit",parentCode:"43",statementGroup:"finance"},
 {code:"79",name:"مصروفات تسوية الأرصدة وفروق التقريب",type:"expense",nature:"debit",isGroup:true,parentCode:"6"},
 {code:"7901",name:"مصروفات تسوية أرصدة الموردين والعملاء",type:"expense",nature:"debit",parentCode:"79",statementGroup:"administrative"},
 {code:"7902",name:"فروق تقريب مدينة",type:"expense",nature:"debit",parentCode:"79",statementGroup:"administrative"}
];
export const DEFAULT_FINANCE_ACCOUNTS = [
{code:"1",name:"الأصول",type:"asset",nature:"debit",isGroup:true},
{code:"11",name:"الأصول المتداولة",type:"asset",nature:"debit",isGroup:true,parentCode:"1"},
{code:"1110",name:"الخزينة",type:"asset",nature:"debit",parentCode:"11",isControl:true},
{code:"1120",name:"البنوك",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"bankAccount"},
{code:"1210",name:"العملاء",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"customer"},
{code:"1220",name:"العهد لدى العاملين",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"employeeCustody"},
{code:"1230",name:"السلف لدى العاملين",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"employeeAdvance"},
{code:"1240",name:"دفعات مقدمة للموردين",type:"asset",nature:"debit",parentCode:"11",isControl:true,subledgerType:"vendor"},
{code:"1300",name:"المخزون",type:"asset",nature:"debit",parentCode:"11",isControl:true},
{code:"1410",name:"ضريبة القيمة المضافة - مدخلات",type:"asset",nature:"debit",parentCode:"11"},
{code:"2",name:"الالتزامات",type:"liability",nature:"credit",isGroup:true},
{code:"21",name:"الالتزامات المتداولة",type:"liability",nature:"credit",isGroup:true,parentCode:"2"},
{code:"281",name:"الموردون",type:"liability",nature:"credit",parentCode:"21",isControl:true,subledgerType:"vendor"},
{code:"2110",name:"ضريبة القيمة المضافة - مخرجات",type:"liability",nature:"credit",parentCode:"21"},
{code:"2130",name:"دفعات مقدمة من العملاء",type:"liability",nature:"credit",parentCode:"21",isControl:true,subledgerType:"customer"},
{code:"2120",name:"ضريبة الخصم والإضافة",type:"liability",nature:"credit",parentCode:"21"},
...DEFAULT_OTHER_CREDITORS_ACCOUNTS,
{code:"3",name:"حقوق الملكية",type:"equity",nature:"credit",isGroup:true},
...DEFAULT_EQUITY_ACCOUNTS,
{code:"4",name:"الإيرادات",type:"revenue",nature:"credit",isGroup:true},
{code:"4100",name:"إيرادات المبيعات",type:"revenue",nature:"credit",parentCode:"4"},
{code:"4200",name:"إيرادات الخدمات",type:"revenue",nature:"credit",parentCode:"4"},
{code:"5",name:"تكلفة المبيعات",type:"expense",nature:"debit",isGroup:true},
{code:"5100",name:"تكلفة البضاعة المباعة",type:"expense",nature:"debit",parentCode:"5",statementGroup:"cogs"},
{code:"6",name:"المصروفات",type:"expense",nature:"debit",isGroup:true},
{code:"6100",name:"مصروفات تشغيلية عامة",type:"expense",nature:"debit",parentCode:"6",statementGroup:"operating"},
{code:"6200",name:"مصروفات إدارية وعمومية",type:"expense",nature:"debit",parentCode:"6",statementGroup:"administrative"},
{code:"6300",name:"مصروفات نقل وشحن",type:"expense",nature:"debit",parentCode:"6",statementGroup:"operating"},
{code:"6400",name:"عمولات ومصاريف بنكية",type:"expense",nature:"debit",parentCode:"6",statementGroup:"finance"},
...DEFAULT_EXPENSE_ACCOUNTS
];
const txt=(v,n=2000)=>{const s=String(v==null?"":v).trim();if(s.length>n){const frames=String(new Error().stack||"").split("\n").slice(2,5).map(frame=>frame.trim().replace(/\s+/g," ")).join(" <- ");throw new Error("A financial field is too long (length "+s.length+", limit "+n+"). Field validator: "+frames);}return s;};
const id=v=>{const s=txt(v,120);if(!s||/[.#$\/\[\]]/.test(s))throw new Error("Invalid financial identifier.");return s;};
const masterCodeId=(value,kind)=>{const raw=txt(value,120);if(kind==="employeeAdvances"||kind==="employeeCustodies"){const normalized=raw.replace(/[.#$\/\[\]]/g,"-").replace(/-+/g,"-").replace(/^-+|-+$/g,"");if(!normalized)throw new Error("كود السلفة أو العهدة مطلوب، وتأكد من إدخال رمز صالح.");return id(normalized);}return id(raw);};
const num=v=>{const n=Number(v);if(!Number.isFinite(n)||n<0||n>1e15)throw new Error("Invalid amount.");return Math.round(n*10000)/10000;};
const rnd=v=>Math.round((Number(v)||0)*100)/100;
const month=d=>String(d||"").slice(0,7);
const date=v=>{const s=String(v||"");if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s+"T00:00:00Z")))throw new Error("A valid transaction date is required.");return s;};
const uid=p=>(p||"FIN")+"_"+crypto.randomUUID().replace(/-/g,"");
const journalNumberFor=(dateValue,journalId)=>{const period=String(dateValue||"").slice(0,7).replace("-","");const token=String(journalId||uid("JRN")).replace(/[^A-Za-z0-9]/g,"").toUpperCase();return "JE-"+(period||"UNDATED")+"-"+token.slice(-32).padStart(32,"0");};
const balance=lines=>{const debit=rnd((lines||[]).reduce((s,x)=>s+Number(x.debit||0),0)),credit=rnd((lines||[]).reduce((s,x)=>s+Number(x.credit||0),0));return {debit,credit,difference:rnd(debit-credit)};};
const reviewRecord=doc=>{
 const lines=Array.isArray(doc.lines)?doc.lines:[];
 const lineDebit=lines.reduce((sum,line)=>sum+Number(line&&line.debit||0),0);
 const amount=Number(doc.totalValue||doc.stockIssueTotal||doc.total||doc.amount||(doc.balance&&doc.balance.debit)||lineDebit||0);
 return {
  id:doc.id,documentId:doc.id,type:doc.type,invoiceType:doc.invoiceType||"",movementType:doc.movementType||"",
  title:doc.title||doc.documentNumber||doc.number||doc.id,number:doc.documentNumber||doc.number||"",date:doc.date||"",description:doc.description||"",
  reference:doc.reference||"",currency:doc.currency||"EGP",partyName:doc.partyName||"",projectCode:doc.projectCode||"",
  projectName:doc.projectName||"",sourceType:doc.sourceType||"",analyticParties:Array.from(new Set(lines.map(line=>line&&(line.partyName||line.analyticPartyName||line.partyId)).filter(Boolean))),
  lineCount:lines.length,total:Number.isFinite(amount)?amount:0,status:doc.status,createdAt:doc.createdAt,createdBy:doc.createdBy,
  createdByName:doc.createdByName||"",attachmentUploadStatus:doc.attachmentUploadStatus||"",attachmentFileName:doc.attachmentFileName||"",
  attachmentUploadError:doc.attachmentUploadError||"",errors:doc.errors||[],warnings:doc.warnings||[]
 };
};
function journalUpdates(j){
 if(!j.type)j.type="journal";
 if(!j.number)j.number=journalNumberFor(j.date,j.id);
 const u={},m=month(j.date);u["journals/"+j.id]=j;u["periods/"+m+"/entries/"+j.id]=j;
 (j.lines||[]).forEach((l,i)=>{const row={journalId:j.id,journalNumber:j.number,lineNo:i+1,date:j.date,description:l.description||j.description||"",accountCode:l.accountCode,debit:Number(l.debit||0),credit:Number(l.credit||0),currency:l.currency||j.currency||"EGP",costCenterId:l.costCenterId||"",projectCode:l.projectCode||"",partyType:l.partyType||"",partyId:l.partyId||"",partyName:l.partyName||l.analyticPartyName||"",linkedInvoiceId:l.linkedInvoiceId||"",linkedInvoiceNumber:l.linkedInvoiceNumber||"",linkedInvoiceSourceType:l.linkedInvoiceSourceType||"",sourceType:j.sourceType||"manual",sourceId:j.sourceId||"",reference:l.dueReference||l.reference||j.reference||"",dueReference:l.dueReference||"",checkNumber:l.checkNumber||j.checkNumber||"",linkedChequeJournalId:l.linkedChequeJournalId||"",linkedChequeJournalNumber:l.linkedChequeJournalNumber||"",linkedChequeAccountCode:l.linkedChequeAccountCode||"",linkedChequeLineNo:l.linkedChequeLineNo||"",dueDate:l.dueDate||"",invoiceNumber:j.invoiceNumber||"",documentNumber:j.documentNumber||"",taxCode:l.taxCode||"",taxType:l.taxType||"",sourceLineNo:l.sourceLineNo||"",sourceAccountCode:l.sourceAccountCode||"",sourceAccountName:l.sourceAccountName||"",sourceAnalyticCode:l.sourceAnalyticCode||"",sourceAnalyticName:l.sourceAnalyticName||"",sourceAdditionalDescription:l.sourceAdditionalDescription||"",sourceEndorsement:l.sourceEndorsement||"",sourceProjectOrChequeRef:l.sourceProjectOrChequeRef||"",sourceInvoiceNumber:l.sourceInvoiceNumber||"",sourceDateOriginal:l.sourceDateOriginal||"",stockIssueId:l.stockIssueId||"",supplierId:l.supplierId||"",supplierName:l.supplierName||"",sourcePurchaseInvoiceId:l.sourcePurchaseInvoiceId||"",sourcePurchaseInvoiceNumber:l.sourcePurchaseInvoiceNumber||"",stockLotAllocations:Array.isArray(l.stockLotAllocations)?l.stockLotAllocations:[]};u["ledger/"+l.accountCode+"/"+m+"/"+j.id+"_"+(i+1)]=row;if(l.partyType&&l.partyId)u["partyLedger/"+l.partyType+"/"+l.partyId+"/"+m+"/"+j.id+"_"+(i+1)]=row;if(l.costCenterId)u["costLedger/"+l.costCenterId+"/"+m+"/"+j.id+"_"+(i+1)]=row;});
 if(j.sourceType&&j.sourceId)u["sourceLocks/"+j.sourceType+"_"+j.sourceId]={journalId:j.id,postedAt:Number(j.postedAt||j.approvedAt||j.createdAt||Date.now())};return u;
}

export function buildFinancialDueCollections(journals,chart,asOfDate,actions){
 const candidates=[],groupBalances=new Map(),directClearings=new Map(),actionRecords=actions&&typeof actions==="object"?actions:{};
 const validDate=value=>{const text=String(value||"");if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return false;const parsed=new Date(text+"T00:00:00Z");return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===text;};
 Object.entries(journals||{}).forEach(([key,journal])=>{
  if(!journal||journal.status!=="posted"||!Array.isArray(journal.lines))return;
  journal.lines.forEach((line,index)=>{
   if(!line||typeof line!=="object")return;
   const accountCode=String(line.accountCode||""),account=(chart||{})[accountCode]||{};
   if(!accountCode||account.isGroup)return;
   const nature=account.nature==="credit"||(!account.nature&&["liability","equity","revenue"].includes(account.type))?"credit":"debit";
   const partyType=String(line.partyType||account.subledgerType||(isRefundableThirdPartyDepositAccount(account)?"securityDepositParty":"")).trim();
   const partyId=String(line.partyId||"").trim(),checkNumber=String(line.checkNumber||journal.checkNumber||"").trim();
   const reference=String(line.dueReference||line.reference||journal.reference||"").trim();
   const journalId=String(journal.id||key),lineNo=index+1,chequeAccount=accountCode==="1130"||accountCode==="2140";
   const groupKey=partyType&&partyId
    ?"party|"+accountCode+"|"+partyType+"|"+partyId
    :chequeAccount
     ?"check|"+accountCode+"|"+(checkNumber||reference||("journal:"+journalId+":"+lineNo))
     :"account|"+accountCode+"|"+(reference||("journal:"+journalId+":"+lineNo));
   const debit=Math.max(0,Number(line.debit)||0),credit=Math.max(0,Number(line.credit)||0);
   const normalMovement=nature==="credit"?credit-debit:debit-credit;
   const dueCollectionSourceKey=String(line.dueCollectionSourceKey||"").trim();
   if(dueCollectionSourceKey){
    const clearAmount=nature==="credit"?debit:credit;
    if(clearAmount>0.005)directClearings.set(dueCollectionSourceKey,(directClearings.get(dueCollectionSourceKey)||0)+clearAmount);
    return;
   }
   groupBalances.set(groupKey,(groupBalances.get(groupKey)||0)+normalMovement);
   const dueCollectionKey="DUE_"+journalId+"_"+lineNo,action=actionRecords[dueCollectionKey]&&typeof actionRecords[dueCollectionKey]==="object"?actionRecords[dueCollectionKey]:{};
   if((action.deletedAt||action.status==="deleted")&&!action.deletedBecauseJournalId)return;
   const dueDate=String(action.dueDate!==undefined?action.dueDate:line.dueDate||"").trim(),amount=nature==="credit"?credit:debit;
   if(validDate(dueDate)&&amount>0.005)candidates.push({
    groupKey,dueCollectionKey,settlementStatus:String(action.status||"open"),settlementJournalId:String(action.status==="deleted"&&action.deletedBecauseJournalId?"":action.settlementJournalId||""),settlementReviewReason:String(action.settlementReviewReason||""),
    dueDate,amount,accountCode,accountName:String(account.name||accountCode),lastSettlementStatus:String(action.lastSettlementStatus||""),lastSettlementJournalId:String(action.lastSettlementJournalId||action.deletedBecauseJournalId||""),deletedSettlementJournalId:String(action.deletedSettlementJournalId||action.deletedBecauseJournalId||""),deletedBecauseJournalId:String(action.deletedBecauseJournalId||""),
    direction:nature==="credit"?"payable":"receivable",
    kind:accountCode==="1130"?"incomingCheque":accountCode==="2140"?"outgoingCheque":nature==="credit"?"payable":"receivable",
    partyType,partyId,partyName:String(line.partyName||line.analyticPartyName||""),
    checkNumber:String(action.checkNumber!==undefined?action.checkNumber:checkNumber),reference:String(action.reference!==undefined?action.reference:reference),description:String(action.description!==undefined?action.description:line.description||journal.description||""),
    journalId,journalNumber:String(journal.number||journal.journalNumber||journalId),
    journalDate:String(journal.date||""),lineNo,currency:String(line.currency||journal.currency||"EGP")
   });
  });
 });
 candidates.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.journalDate.localeCompare(b.journalDate)||a.journalId.localeCompare(b.journalId)||a.lineNo-b.lineNo);
 const candidatesByGroup=new Map();
 candidates.forEach(item=>{
  if(!candidatesByGroup.has(item.groupKey))candidatesByGroup.set(item.groupKey,[]);
  candidatesByGroup.get(item.groupKey).push(item);
 });
 const result=[];
 candidatesByGroup.forEach((groupItems,groupKey)=>{
  const totalDue=groupItems.reduce((sum,item)=>sum+item.amount,0);
  const openBalance=Math.max(0,groupBalances.get(groupKey)||0);
  let cleared=Math.max(0,totalDue-openBalance);
  groupItems.forEach(item=>{
   const amount=Math.max(0,item.amount),clearedFromItem=Math.min(amount,cleared);
   cleared=Math.max(0,cleared-clearedFromItem);
   const directlyCleared=Math.min(Math.max(0,amount-clearedFromItem),Math.max(0,directClearings.get(item.dueCollectionKey)||0));
   const outstanding=Math.max(0,amount-clearedFromItem-directlyCleared),isCompleted=item.settlementStatus==="completed";
   if(outstanding<=0.005&&!isCompleted)return;
   const {groupKey:ignored,...row}=item;
   result.push({...row,completed:isCompleted,amount:Math.round(amount*100)/100,remainingAmount:Math.round(Math.max(0,outstanding)*100)/100});
  });
 });
 return result.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.journalDate.localeCompare(b.journalDate)||a.journalId.localeCompare(b.journalId)||a.lineNo-b.lineNo);
}

function journalMaintenanceUpdates(previous,next){
 const updates=journalUpdates(next),newPaths=new Set(Object.keys(updates)),oldMonth=month(previous.date),newMonth=month(next.date);
 if(oldMonth!==newMonth)updates["periods/"+oldMonth+"/entries/"+previous.id]=null;
 (previous.lines||[]).forEach((line,index)=>{
  const suffix=previous.id+"_"+(index+1),paths=[];
  if(line.accountCode)paths.push("ledger/"+line.accountCode+"/"+oldMonth+"/"+suffix);
  if(line.partyType&&line.partyId)paths.push("partyLedger/"+line.partyType+"/"+line.partyId+"/"+oldMonth+"/"+suffix);
  if(line.costCenterId)paths.push("costLedger/"+line.costCenterId+"/"+oldMonth+"/"+suffix);
  for(const path of paths)if(!newPaths.has(path))updates[path]=null;
 });
 return updates;
}

function inventoryPurchaseTrace(movements,documents,journals,balances){
 const grouped=new Map(),issueAllocations={};
 Object.entries(movements||{}).forEach(([key,movement])=>{
  if(!movement||movement.cancelledByJournalDeletion||movement.cancelledByJournalUnpost||movement.reversedByJournalId)return;
  const itemCode=String(movement.itemCode||""),warehouseCode=String(movement.warehouseCode||"default");if(!itemCode)return;
  const groupKey=warehouseCode+"|"+itemCode;if(!grouped.has(groupKey))grouped.set(groupKey,[]);grouped.get(groupKey).push({key,movement});
 });
 const remainingLots={};
 for(const [groupKey,records] of grouped){
  const [warehouseCode,itemCode]=groupKey.split("|");
  records.sort((a,b)=>String(a.movement.date||"").localeCompare(String(b.movement.date||""))||Number(a.movement.createdAt||0)-Number(b.movement.createdAt||0)||String(a.key).localeCompare(String(b.key)));
  const stock=balances&&balances[warehouseCode]&&balances[warehouseCode][itemCode]||{};
  const netQuantity=records.reduce((sum,row)=>sum+Number(row.movement.quantity||0),0),openingQuantity=Math.max(0,Number(stock.quantity||0)-netQuantity),lots=[];
  if(openingQuantity>0.0005)lots.push({remainingQuantity:openingQuantity,unitCost:Number(stock.averageCost||0),supplierId:"",supplierName:"رصيد افتتاحي / مصدر غير محدد",sourcePurchaseInvoiceId:"",sourcePurchaseInvoiceNumber:"",sourcePurchaseJournalId:"",sourcePurchaseJournalNumber:"",purchaseDate:"",description:"رصيد سابق لا توجد له حركة شراء مرتبطة",traceStatus:"unlinked"});
  const consume=(requestedQuantity,preferredInvoiceId)=>{
   const requested=Math.max(0,Number(requestedQuantity)||0),allocations=[];
   const selected=(preferredInvoiceId?lots.filter(lot=>String(lot.sourcePurchaseInvoiceId||"")===String(preferredInvoiceId)):lots).filter(lot=>Math.max(0,Number(lot.remainingQuantity||0))>0.0005);
   const availableTotal=selected.reduce((sum,lot)=>sum+Math.max(0,Number(lot.remainingQuantity||0)),0),target=Math.min(requested,availableTotal);
   let allocated=0;
   selected.forEach((lot,index)=>{
    const available=Math.max(0,Number(lot.remainingQuantity||0));
    const take=index===selected.length-1?Math.max(0,target-allocated):Math.min(available,target*(available/Math.max(availableTotal,0.0005)));
    if(take<=0.0005)return;
    lot.remainingQuantity=Math.max(0,available-take);allocations.push({...lot,quantity:take});allocated+=take;
   });
   const untraced=requested-allocated;
   if(untraced>0.0005)allocations.push({quantity:untraced,unitCost:0,supplierId:"",supplierName:"مصدر غير محدد",sourcePurchaseInvoiceId:"",sourcePurchaseInvoiceNumber:"",sourcePurchaseJournalId:"",sourcePurchaseJournalNumber:"",purchaseDate:"",description:"لا توجد حركة شراء تاريخية كافية لإثبات المصدر",traceStatus:"unlinked"});
   return allocations;
  };
  for(const {movement} of records){
   const quantity=Number(movement.quantity||0);
   if(quantity>0.0005){
    const sourceInvoiceId=String(movement.sourcePurchaseInvoiceId||movement.invoiceId||""),purchase=sourceInvoiceId?(documents||{})[sourceInvoiceId]||{}:{};
    const isPurchase=String(movement.kind||"")==="purchase"&&Boolean(sourceInvoiceId),purchaseJournalId=String(purchase.journalId||movement.invoiceJournalId||movement.journalId||""),purchaseJournal=purchaseJournalId?(journals||{})[purchaseJournalId]||{}:{};
    lots.push({remainingQuantity:quantity,unitCost:Number(movement.unitCost||0),supplierId:String(movement.supplierId||purchase.partyId||""),supplierName:String(movement.supplierName||purchase.partyName||""),sourcePurchaseInvoiceId:isPurchase?sourceInvoiceId:"",sourcePurchaseInvoiceNumber:isPurchase?String(movement.sourcePurchaseInvoiceNumber||purchase.number||""):"",sourcePurchaseJournalId:isPurchase?purchaseJournalId:"",sourcePurchaseJournalNumber:isPurchase?String(purchaseJournal.number||purchaseJournal.journalNumber||purchase.journalNumber||movement.sourcePurchaseJournalNumber||""):"",purchaseDate:String(movement.date||purchase.date||""),description:String(movement.description||""),traceStatus:isPurchase?"linked":"unlinked"});
   }else if(quantity< -0.0005){
    const issueId=String(movement.stockIssueId||""),isPurchaseReturn=String(movement.kind||"")==="purchaseReturn";
    const explicit=!issueId&&!isPurchaseReturn?(Array.isArray(movement.supplierAllocations)?movement.supplierAllocations:Array.isArray(movement.stockLotAllocations)?movement.stockLotAllocations:[]):[];
    let allocated=[];
    if(explicit.length){
     explicit.forEach(source=>{const qty=Number(source&&source.quantity||0);if(qty>0)allocated.push(...consume(qty,String(source.sourcePurchaseInvoiceId||"")));});
     const explicitQty=explicit.reduce((sum,source)=>sum+Number(source&&source.quantity||0),0);
     if(Math.abs(quantity)>explicitQty+0.0005)allocated.push(...consume(Math.abs(quantity)-explicitQty,""));
    }else allocated=consume(Math.abs(quantity),isPurchaseReturn?String(movement.sourceInvoiceId||""):"");
    if(issueId){const traceKey=issueId+"|"+groupKey;if(!issueAllocations[traceKey])issueAllocations[traceKey]=[];issueAllocations[traceKey].push(...allocated);}
   }
  }
  remainingLots[groupKey]=lots.filter(lot=>Number(lot.remainingQuantity||0)>0.0005);
 }
 return {remainingLots,issueAllocations};
}
function allocateInventoryPurchaseLots(lots,quantity,value){
 const requestedQuantity=Math.max(0,Number(quantity)||0),requestedValue=Math.max(0,Number(value)||0),allocations=[];
 const availableLots=(Array.isArray(lots)?lots:[]).filter(lot=>Math.max(0,Number(lot&&lot.remainingQuantity||0))>0.0005);
 const availableTotal=availableLots.reduce((sum,lot)=>sum+Math.max(0,Number(lot.remainingQuantity||0)),0),target=Math.min(requestedQuantity,availableTotal);
 const targetValue=requestedQuantity>0?rnd(requestedValue*(target/requestedQuantity)):0;
 let allocatedQuantity=0,allocatedValue=0;
 availableLots.forEach((lot,index)=>{
  const available=Math.max(0,Number(lot.remainingQuantity||0));
  const allocated=index===availableLots.length-1?Math.max(0,target-allocatedQuantity):Math.min(available,target*(available/Math.max(availableTotal,0.0005)));
  if(allocated<=0.0005)return;
  const cost=index===availableLots.length-1?Math.max(0,rnd(targetValue-allocatedValue)):rnd(targetValue*(allocated/Math.max(target,0.0005)));
  lot.remainingQuantity=Math.max(0,available-allocated);
  allocations.push({supplierId:String(lot.supplierId||""),supplierName:String(lot.supplierName||""),sourcePurchaseInvoiceId:String(lot.sourcePurchaseInvoiceId||""),sourcePurchaseInvoiceNumber:String(lot.sourcePurchaseInvoiceNumber||""),sourcePurchaseJournalId:String(lot.sourcePurchaseJournalId||""),sourcePurchaseJournalNumber:String(lot.sourcePurchaseJournalNumber||""),purchaseDate:String(lot.purchaseDate||""),quantity:allocated,unitCost:Number(lot.unitCost||0),cost,description:String(lot.description||""),traceStatus:String(lot.traceStatus||"unlinked")});
  allocatedQuantity+=allocated;allocatedValue+=cost;
 });
 const remainingQuantity=Math.max(0,requestedQuantity-allocatedQuantity),remainingValue=Math.max(0,rnd(requestedValue-allocatedValue));
 if(remainingQuantity>0.0005)allocations.push({supplierId:"",supplierName:"رصيد بدون فاتورة شراء مرتبطة",sourcePurchaseInvoiceId:"",sourcePurchaseInvoiceNumber:"",sourcePurchaseJournalId:"",sourcePurchaseJournalNumber:"",purchaseDate:"",quantity:remainingQuantity,unitCost:requestedQuantity?requestedValue/requestedQuantity:0,cost:remainingValue,description:"لم تتوفر حركة شراء تاريخية كافية لربط هذه الكمية بمورد أو فاتورة",traceStatus:"unlinked"});
 return allocations;
}

async function resolveSalesJournalCogsLink(journal,adminRead){
 if(!journal||String(journal.type||"")!=="journal")return "";
 const direct=String(journal.relatedCogsJournalId||journal.cogsJournalId||"").trim();
 if(direct)return direct;
 const invoiceId=String(journal.sourceId||"").trim(),sourceType=String(journal.sourceType||"");
 if(invoiceId&&(sourceType==="invoice"||sourceType==="")){
  const invoice=await adminRead("documents/"+invoiceId),linked=String(invoice&&invoice.cogsJournalId||"").trim();
  if(linked)return linked;
 }
 return "";
}

function containsMasterReference(value,fields,code,parentKey="") {
 const target=String(code);
 if(Array.isArray(value)){
  if(fields.has(parentKey)&&value.some(item=>String(item||"")===target))return true;
  return value.some(item=>containsMasterReference(item,fields,target,parentKey));
 }
 if(!value||typeof value!=="object")return false;
 return Object.entries(value).some(([key,child])=>{
  if(fields.has(key)){
   if(Array.isArray(child)&&child.some(item=>String(item||"")===target))return true;
   if(child!==null&&typeof child!=="object"&&String(child)===target)return true;
  }
  return child&&typeof child==="object"&&containsMasterReference(child,fields,target,key);
 });
}
const hasStoredRecords=value=>!!value&&typeof value==="object"&&Object.keys(value).length>0;
async function findMasterReferences(ctx,kind,code,partyType="") {
 const {adminRead,adminReadRoot}=ctx;
 const references=[];
 const [documents,journals]=await Promise.all([
  adminRead("documents").catch(()=>({})),
  adminRead("journals").catch(()=>({}))
 ]);
 const docs=documents||{},entries=journals||{};
 const check=(source,fields,label)=>{
  if(containsMasterReference(source,new Set(fields),code))references.push(label);
 };
 if(kind==="chartOfAccounts"){
  const [ledger,bankAccounts]=await Promise.all([adminRead("ledger/"+code),adminRead("bankAccounts")]);
  if(hasStoredRecords(ledger))references.push("حركات دفتر الأستاذ");
  check(entries,["accountCode"],"قيود اليومية");
  check(docs,["accountCode","incomeAccountCode","offsetAccountCode","cashAccountCode","accountingAccountCode"],"المستندات المالية");
  check(bankAccounts||{},["accountCode"],"حسابات البنوك المرتبطة");
  check(await adminRead("chartOfAccounts")||{},["parentCode"],"الحسابات الفرعية");
 }else if(kind==="costCenters"){
  const ledger=await adminRead("costLedger/"+code);
  if(hasStoredRecords(ledger))references.push("حركات مراكز التكلفة");
  check(entries,["costCenterId"],"قيود اليومية");
  check(docs,["costCenterId"],"المستندات المالية");
 }else if(kind==="items"){
  const balances=(await adminRead("inventory/balances"))||{},movements=(await adminRead("inventory/movements"))||{};
  const hasBalance=Object.values(balances).some(warehouseRows=>warehouseRows&&typeof warehouseRows==="object"&&warehouseRows[code]&&Number(warehouseRows[code].quantity||0)!==0);
  if(hasBalance)references.push("رصيد الصنف في المخازن");
  check(movements,["itemCode"],"حركات المخزون");
  check(docs,["itemCode"],"فواتير وحركات الأصناف");
 }else if(kind==="itemGroups"){
  check(await adminRead("items")||{},["groupCode"],"الأصناف المرتبطة بالمجموعة");
 }else if(kind==="warehouses"){
  check(await adminRead("items")||{},["warehouseCode"],"الأصناف المرتبطة بالمخزن");
  const balances=(await adminRead("inventory/balances"))||{},movements=(await adminRead("inventory/movements"))||{};
  if(hasStoredRecords(balances[code]))references.push("أرصدة المخزن");
  check(movements,["warehouseCode"],"حركات المخزون");
 }else if(kind==="bankAccounts"){
  check(await adminRead("bankImports")||{},["bankAccountCode","accountCode"],"كشوف وحركات البنوك");
  check(docs,["bankAccountCode"],"المستندات المالية");
  check(entries,["bankAccountCode","accountCode"],"قيود اليومية");
  check(await adminRead("cashMovements")||{},["bankAccountCode"],"حركات النقدية والبنوك");
 }else if(kind==="taxCodes"){
  check(docs,["taxCode"],"الفواتير والمستندات الضريبية");
  check(entries,["taxCode"],"قيود اليومية الضريبية");
 }else if(kind==="parties"){
  const type=partyType==="vendor"?"vendor":"customer";
  const partyLedger=await adminRead("partyLedger/"+type+"/"+code);
  if(hasStoredRecords(partyLedger))references.push("كشف حساب الطرف");
  check(docs,["partyId","partyCode"],"الفواتير والمستندات المالية");
  check(entries,["partyId","partyCode"],"قيود اليومية");
  check(await adminRead("cashMovements")||{},["partyId","partyCode"],"حركات النقدية");
  const projects=adminReadRoot?(await adminReadRoot("projects").catch(()=>({})))||{}:{};
  const projectFields=type==="vendor"?["vendorCodes","partyCode"]:["clientCodes","clientCode","partyCode"];
  if(containsMasterReference(projects,new Set(projectFields),code))references.push("المشروعات وأحداثها");
 }else if(kind==="financingParties"){
  const partyLedger=await adminRead("partyLedger/financingParty/"+code);
  if(hasStoredRecords(partyLedger))references.push("دفتر الأستاذ المساعد لجهات التمويل");
  check(entries,["partyId"],"قيود التمويل");
 }else if(kind==="securityDepositParties"){
  const partyLedger=await adminRead("partyLedger/securityDepositParty/"+code);
  if(hasStoredRecords(partyLedger))references.push("دفتر الأستاذ المساعد للتأمينات المستردة");
  const hasJournalReference=Object.values(entries).some(journal=>journal&&Array.isArray(journal.lines)&&journal.lines.some(line=>String(line.partyType||"")==="securityDepositParty"&&String(line.partyId||"")===String(code)));
  const hasPendingDocumentReference=Object.values(docs).some(document=>document&&document.type==="journal"&&Array.isArray(document.lines)&&document.lines.some(line=>String(line.partyType||"")==="securityDepositParty"&&String(line.partyId||"")===String(code)));
  if((hasJournalReference||hasPendingDocumentReference)&&!references.length)references.push("قيود اليومية والمسودات المرتبطة بجهة التأمينات المستردة");
 }else if(kind==="employeeAdvances"||kind==="employeeCustodies"){
  const employee=await adminRead(kind+"/"+code),employeeUid=String(employee&&employee.employeeUid||""),analyticPartyId=employeeUid||code;
  const subledgerType=kind==="employeeAdvances"?"employeeAdvance":"employeeCustody";
  const ledger=await adminRead("partyLedger/"+subledgerType+"/"+id(analyticPartyId));
  if(hasStoredRecords(ledger))references.push(kind==="employeeAdvances"?"حركات ودفتر الأستاذ المساعد للسلف":"حركات ودفتر الأستاذ المساعد للعهد");
  const hasJournalReference=Object.values(entries).some(journal=>journal&&Array.isArray(journal.lines)&&journal.lines.some(line=>String(line.partyType||"")===subledgerType&&(String(line.partyId||"")===analyticPartyId||(employeeUid&&String(line.partyId||"")===employeeUid))));
  if(hasJournalReference&&!references.length)references.push("قيود اليومية المرتبطة بالكود التحليلي");
  if(employeeUid&&kind==="employeeAdvances"&&hasStoredRecords(await adminRead("employeeAdvanceRecords/"+employeeUid)))references.push("سجل حركات السلف");
  if(employeeUid&&kind==="employeeCustodies"&&adminReadRoot&&hasStoredRecords(await adminReadRoot("cashCustodies/"+employeeUid)))references.push("سجل العهد الشخصية");
 }else{
  throw new Error("Unsupported master-data type.");
 }
 return references;
}
async function financingPartyRegistryErrors(lines,adminRead){
 const errors=[];
 for(const [index,line] of (Array.isArray(lines)?lines:[]).entries()){
  const code=String(line&&line.accountCode||""),partyType=String(line&&line.partyType||"");
  if(code!=="2150"&&partyType!=="financingParty")continue;
  const rawPartyId=String(line&&line.partyId||"").trim();
  if(!rawPartyId)continue;
  const partyId=id(rawPartyId);
  const financier=await adminRead("financingParties/"+partyId);
  if(financier&&financier.active!==false)continue;
  const registeredParty=await adminRead("parties/"+partyId);
  const vendor=registeredParty&&registeredParty.partyType==="vendor";
  errors.push("السطر "+(index+1)+": "+(vendor?"الكود "+partyId+" مسجل كمورد وليس جهة تمويل.":"جهة التمويل "+partyId+" غير مسجلة في دليل جهات التمويل.")+" أضف الممول من دليل جهات التمويل ثم اختره في الطرف التحليلي؛ لا تستخدم كود المورد.");
 }
 return errors;
}
async function securityDepositPartyRegistryErrors(lines,chart,adminRead){
 const errors=[];
 for(const [index,line] of (Array.isArray(lines)?lines:[]).entries()){
  const account=(chart||{})[String(line&&line.accountCode||"")];
  const partyType=String(account&&(account.subledgerType||(isRefundableThirdPartyDepositAccount(account)?"securityDepositParty":""))||line&&line.partyType||"");
  if(partyType!=="securityDepositParty")continue;
  const rawPartyId=String(line&&line.partyId||"").trim();
  if(!rawPartyId)continue;
  const partyId=id(rawPartyId),party=await adminRead("securityDepositParties/"+partyId);
  if(!party||party.active===false)errors.push("السطر "+(index+1)+": جهة التأمينات المستردة "+partyId+" غير مسجلة أو موقوفة. أضف الجهة من دليل جهات التأمينات المستردة ثم اخترها في الطرف التحليلي.");
 }
 return errors;
}
function validateStockIssueApprovalFields(doc,chart){
 if(!doc||!doc.stockIssueChange)return;
 const ensure=(value,max,label)=>{
  const length=String(value==null?"":value).trim().length;
  if(length>max)throw new Error("لا يمكن اعتماد إذن الصرف: "+label+" أطول من الحد المسموح ("+length+" من "+max+" حرفًا). افتح القيد وصحح الحقل المحدد ثم أعد الاعتماد.");
 };
 const change=doc.stockIssueChange;
 ensure(doc.id,120,"معرف القيد");
 ensure(change.projectCode,120,"كود المشروع");
 ensure(change.sourceSalesJournalId,120,"مرجع قيد المبيعات المرتبط");
 (Array.isArray(doc.lines)?doc.lines:[]).forEach((line,index)=>{
  const lineNo=index+1,accountCode=String(line&&line.accountCode||""),account=(chart||{})[accountCode];
  ensure(line&&line.linkedInvoiceId,120,"مرجع الفاتورة المرتبطة في السطر "+lineNo);
  ensure(accountCode,32,"كود الحساب في السطر "+lineNo);
  ensure(line&&line.partyId,120,"كود الطرف التحليلي في السطر "+lineNo);
  const requiredSubledgerType=account&&(account.subledgerType||(isRefundableThirdPartyDepositAccount(account)?"securityDepositParty":accountCode==="2150"?"financingParty":""));
  if(requiredSubledgerType&&!String(line&&line.partyId||"").trim())ensure(account&&account.name,120,"اسم الحساب في السطر "+lineNo);
 });
}
function validateJournal(j,chart,centers){
 const errors=[],lines=Array.isArray(j.lines)?j.lines:[];if(lines.length<2)errors.push("القيد يجب أن يحتوي على سطرين على الأقل");
 lines.forEach((l,i)=>{const rawCode=String(l&&l.accountCode!=null?l.accountCode:"").trim(),a=chart[rawCode];if(rawCode.length>32)errors.push("السطر "+(i+1)+": كود الحساب أطول من 32 حرفًا");if(!a)errors.push("السطر "+(i+1)+": الحساب غير موجود");else if(a.isComputed===true)errors.push("السطر "+(i+1)+": هذا حساب محسوب تلقائيًا ولا يقبل قيودًا يدوية.");else if(a.isGroup||a.active===false)errors.push("السطر "+(i+1)+": الحساب غير قابل للترحيل");if(a&&rawCode==="1120"&&!String(l.partyId||"").trim()){l.partyType="bankAccount";l.partyId=DEFAULT_BANK_ACCOUNT_CODE;l.partyName="بنك تنمية الصادرات المصري — جنيه مصري";}const d=Number(l.debit||0),c=Number(l.credit||0);if(!Number.isFinite(d)||!Number.isFinite(c)||d<0||c<0||((d>0)===(c>0)))errors.push("السطر "+(i+1)+": أدخل مدين أو دائن فقط");if(l.costCenterId&&!centers[l.costCenterId])errors.push("السطر "+(i+1)+": مركز التكلفة غير موجود");const requiredSubledgerType=a&&(a.subledgerType||(isRefundableThirdPartyDepositAccount(a)?"securityDepositParty":String(l.accountCode)==="2150"?"financingParty":""));if(requiredSubledgerType&&!String(l.partyId||"").trim()){const analyticLabel={customer:"العميل",vendor:"المورد",employeeCustody:"الموظف صاحب العهدة",employeeAdvance:"الموظف صاحب السلفة",partnerCurrentAccount:"الشريك",financingParty:"جهة التمويل أو الدائن",securityDepositParty:"جهة التأمينات المستردة",bankAccount:"البنك"}[requiredSubledgerType]||"الطرف التحليلي";errors.push("السطر "+(i+1)+": يجب اختيار الطرف التحليلي ("+analyticLabel+") للحساب "+String(a.code||l.accountCode||"").trim().slice(0,32)+" — "+String(a.name||"").trim().slice(0,120)+".");}});
 const b=balance(lines);if(Math.abs(b.difference)>0.01)errors.push("القيد غير متوازن. الفرق: "+b.difference);return {errors,balance:b};
}

function inventoryMovementIsActive(movement){
 return Boolean(movement&&typeof movement==="object"&&!movement.cancelledByJournalDeletion&&!movement.cancelledByJournalUnpost&&!movement.reversedByJournalId&&!movement.cancelledAt&&!movement.deletedAt);
}
function inventoryMovementEntries(allMovements,warehouseCode,itemCode){
 return Object.entries(allMovements||{}).filter(([,movement])=>movement&&typeof movement==="object"&&String(movement.warehouseCode||"default")===String(warehouseCode)&&String(movement.itemCode||"")===String(itemCode))
 .sort((a,b)=>String(a[1].date||"").localeCompare(String(b[1].date||""))||Number(a[1].createdAt||0)-Number(b[1].createdAt||0)||String(a[0]).localeCompare(String(b[0])));
}
function inventoryMovementSignature(entries){
 const raw=JSON.stringify((entries||[]).map(([key,movement])=>[key,movement]));let hash=2166136261;
 for(let index=0;index<raw.length;index++){hash^=raw.charCodeAt(index);hash=Math.imul(hash,16777619);}
 return (hash>>>0).toString(16);
}
function replayInventoryMovements(allMovements,warehouseCode,itemCode,change){
 let entries=inventoryMovementEntries(allMovements,warehouseCode,itemCode);
 const signature=inventoryMovementSignature(entries);
 if(change&&(change.mode==="deleteMovement"||change.mode==="reverseMovement"))entries=entries.filter(([key])=>String(key)!==String(change.movementId));
 else if(change&&change.mode==="editMovement"){
  if(!entries.some(([key])=>String(key)===String(change.movementId)))throw new Error("حركة المخزون المطلوب تعديلها لم تعد موجودة.");
  entries=entries.map(([key,movement])=>String(key)===String(change.movementId)?[key,change.afterMovement]:[key,movement]);
 }else if(change&&change.mode==="setBalance"&&change.afterMovement){
  if(entries.some(([key])=>String(key)===String(change.movementId)))throw new Error("رقم حركة التسوية مستخدم بالفعل.");
  entries=entries.concat([[String(change.movementId),change.afterMovement]]);
 }
 entries=entries.filter(([,movement])=>inventoryMovementIsActive(movement)).sort((a,b)=>String(a[1].date||"").localeCompare(String(b[1].date||""))||Number(a[1].createdAt||0)-Number(b[1].createdAt||0)||String(a[0]).localeCompare(String(b[0])));
 let quantity=0,value=0;
 for(const [movementId,movement] of entries){
  const movementQuantity=Number(movement.quantity||0),movementValue=Number(movement.value||0);
  if(!Number.isFinite(movementQuantity)||!Number.isFinite(movementValue))throw new Error("توجد حركة مخزون بقيمة أو كمية غير صالحة للصنف "+itemCode+".");
  quantity=rnd(quantity+movementQuantity);value=rnd(value+movementValue);
  if(quantity< -0.005)throw new Error("التعديل سيؤدي إلى رصيد كمية سالب للصنف "+itemCode+" في المخزن "+warehouseCode+" عند تاريخ "+(movement.date||"غير محدد")+". راجع الحركات اللاحقة أولًا.");
  if(value< -0.01)throw new Error("التعديل سيؤدي إلى قيمة مخزون سالبة للصنف "+itemCode+" في المخزن "+warehouseCode+".");
  const isPermittedRoundingResidual=Boolean(change&&change.allowZeroQuantityRoundingResidual===true&&value>0.01&&value<=0.02+0.000001);
  if(quantity<=0.005&&value>0.01&&!isPermittedRoundingResidual)throw new Error("كمية الصنف "+itemCode+" ستصبح صفرًا مع بقاء قيمة مخزون غير موزعة. راجع تسوية القيمة.");
 }
 return {entries,signature,balance:{quantity:rnd(Math.max(0,quantity)),value:rnd(Math.max(0,value)),averageCost:quantity>0.005?rnd(value/quantity):0}};
}
function inventorySubledgerTotal(balances){
 let value=0,quantity=0;
 Object.values(balances||{}).forEach(rows=>Object.values(rows||{}).forEach(stock=>{value+=Number(stock&&stock.value||0);quantity+=Number(stock&&stock.quantity||0);}));
 return {value:rnd(value),quantity:rnd(quantity)};
}
function inventoryLedgerControlValue(journals){
 let value=0;
 Object.values(journals||{}).forEach(journal=>{if(journal&&journal.status==="posted")(journal.lines||[]).forEach(line=>{if(String(line.accountCode)==="1300")value+=Number(line.debit||0)-Number(line.credit||0);});});
 return rnd(value);
}

function isRepairableUnpostedStockIssueRecord(record){
 return Boolean(record&&String(record.sourceType||"")==="stockIssue"&&record.status==="pending_review"&&Number(record.unpostedAt||0)>0&&record.stockIssueChange&&Array.isArray(record.stockIssueChange.lines)&&record.stockIssueChange.lines.length>0);
}

function inventoryMovementDeactivationTimestamp(movement){
 return Math.max(Number(movement&&movement.unpostedAt||0),Number(movement&&movement.reversedAt||0),Number(movement&&movement.cancelledAt||0),Number(movement&&movement.deletedAt||0));
}

function stockIssueSnapshotCancelledSourceMovements(allMovements,journalId,warehouseCode,itemCode,snapshotAt,issueDate){
 return Object.entries(allMovements||{}).filter(([movementKey,movement])=>{
  if(!movement||typeof movement!=="object"||inventoryMovementIsActive(movement))return false;
  if(String(movement.warehouseCode||"default")!==String(warehouseCode)||String(movement.itemCode||"")!==String(itemCode))return false;
  if(String(movement.stockIssueId||"")===String(journalId))return false;
  if(String(movement.journalId||"")===String(journalId))return false;
  const createdAt=Number(movement.createdAt||0),deactivatedAt=inventoryMovementDeactivationTimestamp(movement);
  if(!createdAt||createdAt>snapshotAt||!deactivatedAt||deactivatedAt<=snapshotAt)return false;
  if(!movement.date||String(movement.date)>String(issueDate||""))return false;
  return true;
 });
}

function stockSnapshotStateMatches(currentQuantity,currentValue,expectedQuantity,expectedValue){
 return Math.abs(Number(currentQuantity||0)-Number(expectedQuantity||0))<=0.005&&Math.abs(Number(currentValue||0)-Number(expectedValue||0))<=0.01;
}

function stockSnapshotExpectedStateMatches(currentQuantity,currentValue,baseQuantity,baseValue,issueQuantity,issueValue){
 const oneQuantity=rnd(baseQuantity+issueQuantity),oneValue=rnd(baseValue+issueValue);
 const doubleQuantity=rnd(baseQuantity+(2*issueQuantity)),doubleValue=rnd(baseValue+(2*issueValue));
 const oneEndingRoundingResidual=Math.abs(oneQuantity)<=0.005&&oneValue>0.01&&oneValue<=0.02+0.000001;
 const expectedDoubleValue=oneEndingRoundingResidual?rnd(doubleValue-oneValue):doubleValue;
 return stockSnapshotStateMatches(currentQuantity,currentValue,baseQuantity,baseValue)||
  stockSnapshotStateMatches(currentQuantity,currentValue,oneQuantity,oneValue)||
  stockSnapshotStateMatches(currentQuantity,currentValue,doubleQuantity,expectedDoubleValue);
}


function inventoryAdjustmentReversalPlan(original,reversal,allMovements,balances){
 const originalId=String(original&&original.id||""),reversalId=String(reversal&&reversal.id||"");
 if(!originalId||!reversalId||!original||original.status!=="posted")throw new Error("القيد الأصلي غير موجود أو غير مرحّل.");
 if(String(reversal.reversalOf||"")!==originalId)throw new Error("القيد المحدد ليس قيدًا عكسيًا للقيد الأصلي.");
 if(original.reversalJournalId&&String(original.reversalJournalId)!==reversalId)throw new Error("رابط القيد العكسي في القيد الأصلي لا يطابق القيد المحدد.");
 const change=original.inventoryMovementChange||{};
 if(change.mode!=="setBalance"||!change.afterMovement)throw new Error("القيد الأصلي لا يحتوي على حركة تسوية مخزنية قابلة للعكس تلقائيًا.");
 const movementId=String(change.movementId||"");
 const movement=movementId&&(allMovements||{})[movementId];
 if(!movement||!inventoryMovementIsActive(movement))throw new Error("حركة التسوية غير موجودة أو سبق عكسها/إلغاؤها.");
 const warehouseCode=String(change.warehouseCode||"default"),itemCode=String(change.itemCode||"");
 if(!itemCode||String(movement.itemCode||"")!==itemCode||String(movement.warehouseCode||"default")!==warehouseCode)throw new Error("حركة التسوية لا تطابق الصنف والمخزن المسجلين في القيد الأصلي.");
 const expected=change.afterMovement;
 // The original journal's immutable movementId plus its saved afterMovement snapshot
 // are the authoritative link. Older movements can have stale direct journalId fields.
 if(String(expected.id||"")!==movementId)throw new Error("معرّف الحركة المحفوظ داخل القيد الأصلي لا يطابق حركة المخزون الحالية.");
 if(String(expected.itemCode||"")!==itemCode||String(expected.warehouseCode||"default")!==warehouseCode)throw new Error("لقطة الحركة المحفوظة في القيد الأصلي لا تطابق الصنف والمخزن الحاليين.");
 if(Math.abs(Number(movement.quantity||0)-Number(expected.quantity||0))>0.005||Math.abs(Number(movement.value||0)-Number(expected.value||0))>0.01)throw new Error("بيانات الحركة الحالية تختلف عن الحركة المحفوظة في القيد الأصلي.");
 const inventoryNet=rows=>rnd((rows||[]).filter(line=>String(line.accountCode||"")==="1300").reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0));
 const originalNet=inventoryNet(original.lines),reversalNet=inventoryNet(reversal.lines);
 if(Math.abs(originalNet-Number(movement.value||0))>0.01)throw new Error("أثر القيد الأصلي على 1300 لا يساوي قيمة حركة التسوية.");
 if(Math.abs(originalNet+reversalNet)>0.01)throw new Error("القيد العكسي لا يعادل أثر القيد الأصلي على 1300.");
 const current=replayInventoryMovements(allMovements,warehouseCode,itemCode);
 const stored=(balances&&balances[warehouseCode]&&balances[warehouseCode][itemCode])||{quantity:0,value:0,averageCost:0};
 if(Math.abs(Number(stored.quantity||0)-current.balance.quantity)>0.005||Math.abs(Number(stored.value||0)-current.balance.value)>0.01)throw new Error("رصيد الصنف المحفوظ لا يطابق مجموع الحركات النشطة؛ يجب معالجة الفرق أولًا.");
 const restored=replayInventoryMovements(allMovements,warehouseCode,itemCode,{mode:"reverseMovement",movementId});
 const stockDelta=rnd(restored.balance.value-Number(stored.value||0));
 if(Math.abs(stockDelta-reversalNet)>0.01)throw new Error("أثر استبعاد حركة المخزون لا يساوي صافي القيد العكسي على 1300.");
 return {movementId,warehouseCode,itemCode,movement,currentBalance:stored,restoredBalance:restored.balance,stockDelta,originalNet,reversalNet};
}

function relinkInventoryAdjustmentMovement(movement,originalJournalId){
 const originalId=String(originalJournalId||"");
 const previous=Array.isArray(movement&&movement.legacyJournalReferences)?movement.legacyJournalReferences.slice():[];
 [movement&&movement.journalId,movement&&movement.inventoryAdjustmentJournalId,movement&&movement.adjustmentJournalId].forEach(value=>{
  const key=String(value||"").trim();
  if(key&&key!==originalId&&!previous.includes(key))previous.push(key);
 });
 return {
  ...movement,
  journalId:originalId,
  inventoryAdjustmentJournalId:originalId,
  adjustmentJournalId:originalId,
  ...(previous.length?{legacyJournalReferences:previous}:{})
 };
}

function buildReversedInventoryAdjustmentRepairReport(balances,movements,journals,documents){
 const result=[],seen=new Set(),journalLookup=Object.assign({},documents||{},journals||{});
 const movementRows=Object.entries(movements||{});
 const journalRows=Object.entries(journalLookup);
 movementRows.forEach(([movementKey,movement])=>{
  if(!movement||typeof movement!=="object"||!inventoryMovementIsActive(movement))return;
  const movementId=String(movement.id||movementKey);
  if(!movementId||seen.has(movementId))return;
  // Prefer the journal that explicitly owns this exact adjustment movement. Older
  // records can retain a different journalId on the movement after a correction.
  const movementOwner=journalRows.find(([key,record])=>
   record&&record.inventoryMovementChange&&String(record.inventoryMovementChange.movementId||"")===movementId
  );
  const linkedJournalId=String(movement.inventoryAdjustmentJournalId||movement.adjustmentJournalId||movement.journalId||"");
  const originalJournalId=movementOwner?String(movementOwner[0]):linkedJournalId;
  const original=movementOwner&&movementOwner[1]||journalLookup[originalJournalId]||null;
  const looksLikeAdjustment=Boolean(movement.manualAdjustment||String(movement.kind||"")==="adjustment"||movement.inventoryAdjustmentJournalId||movement.adjustmentJournalId||movementOwner);
  if(!looksLikeAdjustment)return;
  if(!original){
   // Keep a visible diagnostic row instead of silently hiding an adjustment whose
   // journal link is missing or cannot be resolved. No repair action is enabled.
   seen.add(movementId);
   result.push({movementId,itemCode:String(movement.itemCode||""),warehouseCode:String(movement.warehouseCode||"default"),
    quantity:rnd(Number(movement.quantity||0)),value:rnd(Number(movement.value||0)),originalJournalId:linkedJournalId,
    originalJournalNumber:linkedJournalId||"غير مرتبط",reversalJournalId:"",reversalJournalNumber:"",
    original1300Net:null,reversal1300Net:null,canRepair:false,
    reason:linkedJournalId?"تعذر العثور على القيد الأصلي المرتبط بحركة التسوية؛ راجع رقم القيد وروابط الحركة.":"حركة التسوية لا تحتوي على رقم القيد الأصلي؛ يلزم استكمال الربط يدويًا قبل أي إصلاح.",
    stockDelta:null});
   return;
  }
  const actualOriginalId=String(original.id||originalJournalId||"");
  const reversalLinkId=String(original.reversalJournalId||original.reversedByJournalId||"");
  let reversalJournalId=reversalLinkId,reversal=reversalJournalId?journalLookup[reversalJournalId]||null:null;
  // Recover a missing pointer from the reverse journal's own reversalOf field.
  if(!reversal){
   const reversalEntry=journalRows.find(([key,record])=>record&&String(record.reversalOf||"")===actualOriginalId);
   if(reversalEntry){reversalJournalId=String(reversalEntry[0]);reversal=reversalEntry[1];}
  }
  if(!reversalJournalId&&!reversal)return;
  seen.add(movementId);
  let plan=null,reason="";
  if(original.status!=="posted")reason="القيد الأصلي ليس مرحّلًا؛ لا يمكن تنفيذ المزامنة.";
  else if(!original.inventoryMovementChange)reason="القيد الأصلي لا يحتوي على مرجع حركة التسوية المحفوظ؛ يلزم فحص الربط قبل الإصلاح.";
  else if(!reversal)reason="تم تسجيل طلب عكس للقيد الأصلي، لكن تعذر العثور على القيد العكسي.";
  else if(reversal.status!=="posted")reason="القيد العكسي لم يتم ترحيله بعد؛ لا تظهر المزامنة قبل اكتمال الاعتماد.";
  else if(String(reversal.reversalOf||"")!==actualOriginalId)reason="مرجع القيد العكسي لا يطابق القيد الأصلي.";
  else{
   try{plan=inventoryAdjustmentReversalPlan(original,reversal,movements,balances);}
   catch(error){reason=String(error&&error.message||"تعذر التحقق من ارتباط القيد والحركة.");}
  }
  const originalLines=Array.isArray(original.lines)?original.lines:[];
  const reversalLines=Array.isArray(reversal&&reversal.lines)?reversal.lines:[];
  result.push({
   movementId,itemCode:String(movement.itemCode||""),warehouseCode:String(movement.warehouseCode||"default"),
   quantity:rnd(Number(movement.quantity||0)),value:rnd(Number(movement.value||0)),
   originalJournalId:actualOriginalId,originalJournalNumber:String(original.number||original.journalNumber||actualOriginalId),
   reversalJournalId,reversalJournalNumber:String(reversal&& (reversal.number||reversal.journalNumber)||reversalJournalId||""),
   original1300Net:plan?plan.originalNet:rnd(originalLines.filter(line=>String(line.accountCode||"")==="1300").reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0)),
   reversal1300Net:plan?plan.reversalNet:reversal?rnd(reversalLines.filter(line=>String(line.accountCode||"")==="1300").reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0)):null,
   canRepair:Boolean(plan),reason,stockDelta:plan?plan.stockDelta:null
  });
 });
 return result.slice(0,100);
}

function buildInventoryReconciliationReport(balances,movements,journals,documents){
 const groups=new Map(),activeMovementRows=[];
 const ensureGroup=(warehouseCode,itemCode)=>{
  const warehouse=String(warehouseCode||"default"),item=String(itemCode||"");
  const key=warehouse+"|"+item;
  if(!groups.has(key))groups.set(key,{warehouseCode:warehouse,itemCode:item,stored:null,movements:[],inactiveMovements:[]});
  return groups.get(key);
 };
 Object.entries(balances||{}).forEach(([warehouseCode,warehouseRows])=>{
  Object.entries(warehouseRows||{}).forEach(([itemCode,stock])=>{
   if(!stock||typeof stock!=="object")return;
   ensureGroup(warehouseCode,itemCode).stored=stock;
  });
 });
 const adjustmentJournalByMovement=new Map();
 const collectAdjustmentJournals=source=>Object.entries(source||{}).forEach(([key,record])=>{
  const reference=String(record&&record.reference||""),prefix="INV-ADJ-";
  if(record&&record.type==="journal"&&reference.startsWith(prefix)){
   const movementId=reference.slice(prefix.length),journalId=String(record.id||key);
   if(movementId&&journalId)adjustmentJournalByMovement.set(movementId,journalId);
  }
 });
 collectAdjustmentJournals(journals);collectAdjustmentJournals(documents);
 const movementJournalTotals=new Map();
 Object.entries(movements||{}).forEach(([movementKey,movement])=>{
  if(!movement||typeof movement!=="object"||!String(movement.itemCode||""))return;
  const row={key:String(movementKey),...movement};
  const group=ensureGroup(row.warehouseCode,row.itemCode);
  if(!inventoryMovementIsActive(movement)){
   group.inactiveMovements.push(row);
   return;
  }
  group.movements.push(row);activeMovementRows.push(row);
  const invoice=row.invoiceId?documents&&documents[String(row.invoiceId)]:null;
  const linkedJournalId=String(row.inventoryAdjustmentJournalId||row.adjustmentJournalId||row.costOfGoodsSoldJournalId||row.journalId||invoice&&(invoice.journalId||invoice.cogsJournalId)||row.stockIssueId||adjustmentJournalByMovement.get(String(row.id||movementKey))||"");
  if(linkedJournalId){
   const linked=movementJournalTotals.get(linkedJournalId)||{journalId:linkedJournalId,value:0,quantity:0,movementCount:0,movementIds:[],itemCodes:new Set()};
   linked.value=rnd(linked.value+Number(row.value||0));
   linked.quantity=rnd(linked.quantity+Number(row.quantity||0));
   linked.movementCount+=1;
   if(linked.movementIds.length<20)linked.movementIds.push(String(movementKey));
   linked.itemCodes.add(String(row.itemCode||""));
   movementJournalTotals.set(linkedJournalId,linked);
  }
 });
 let movementQuantity=0,movementValue=0,negativeItemCount=0,storedMovementMismatchCount=0;
 const itemRows=[];
 for(const group of groups.values()){
  const rows=group.movements.slice().sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||Number(a.createdAt||0)-Number(b.createdAt||0)||String(a.key).localeCompare(String(b.key)));
  let qty=0,value=0,firstNegative=null;
  rows.forEach(row=>{
   qty=rnd(qty+Number(row.quantity||0));value=rnd(value+Number(row.value||0));
   if(!firstNegative&&(qty< -0.005||value< -0.01))firstNegative={date:String(row.date||""),movementId:String(row.id||row.key),quantity:qty,value};
  });
  movementQuantity=rnd(movementQuantity+qty);movementValue=rnd(movementValue+value);
  const stored=group.stored||{},storedQuantity=Number(stored.quantity||0),storedValue=Number(stored.value||0);
  const inactiveRows=group.inactiveMovements.slice().sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||Number(a.createdAt||0)-Number(b.createdAt||0)||String(a.key).localeCompare(String(b.key)));
  const inactiveMovementQuantity=rnd(inactiveRows.reduce((sum,row)=>sum+Number(row.quantity||0),0));
  const inactiveMovementValue=rnd(inactiveRows.reduce((sum,row)=>sum+Number(row.value||0),0));
  const inactiveMovementDetails=inactiveRows.slice(0,20).map(row=>{
   const invoiceId=String(row.invoiceId||"");
   const invoice=invoiceId&&documents&&documents[invoiceId]&&documents[invoiceId].type==="invoice"?documents[invoiceId]:null;
   const movementJournalId=String(row.journalId||row.invoiceJournalId||row.inventoryAdjustmentJournalId||row.adjustmentJournalId||row.costOfGoodsSoldJournalId||row.stockIssueId||"");
   const unpostJournalId=String(row.unpostJournalId||"");
   const journalIds=[movementJournalId,unpostJournalId].filter((value,index,array)=>value&&array.indexOf(value)===index);
   const journalRecords=journalIds.map(journalId=>({
    id:journalId,
    record:(journals&&journals[journalId]&&typeof journals[journalId]==="object"?journals[journalId]:null)||
     (documents&&documents[journalId]&&typeof documents[journalId]==="object"&&
      (documents[journalId].type==="journal"||Array.isArray(documents[journalId].lines))?documents[journalId]:null)
   }));
   const movementJournal=journalRecords.find(entry=>entry.id===movementJournalId&&entry.record)||null;
   const unpostJournal=journalRecords.find(entry=>entry.id===unpostJournalId&&entry.record)||null;
   const currentInvoiceJournalId=String(invoice&&(invoice.journalId||invoice.accountingJournalId)||"");
   const currentInvoiceJournalRecord=currentInvoiceJournalId&&(
    (journals&&journals[currentInvoiceJournalId])||
    (documents&&documents[currentInvoiceJournalId]&&(documents[currentInvoiceJournalId].type==="journal"||Array.isArray(documents[currentInvoiceJournalId].lines))?documents[currentInvoiceJournalId]:null)
   )||null;
   const cancellationReason=row.cancelledByJournalUnpost?"فك ترحيل قيد":row.cancelledByJournalDeletion?"حذف قيد":row.reversedByJournalId?"عكس بقيد":row.cancelledAt?"إلغاء مسجل":row.deletedAt?"حذف مسجل":"غير نشط";
   return {
    movementId:String(row.id||row.key),date:String(row.date||""),kind:String(row.kind||""),
    direction:Number(row.quantity||0)>0?"إضافة / وارد":Number(row.quantity||0)<0?"صرف / صادر":"تسوية كمية صفرية",
    quantity:rnd(Number(row.quantity||0)),value:rnd(Number(row.value||0)),cancellationReason,
    movementJournalId,unpostJournalId,
    linkedJournalId:movementJournalId||unpostJournalId,
    linkedJournalNumber:String(movementJournal&&
     (movementJournal.record.number||movementJournal.record.journalNumber)||movementJournalId||""),
    linkedJournalStatus:String(movementJournal&&movementJournal.record.status||
     (row.cancelledByJournalUnpost?"غير موجود بعد فك الترحيل":row.cancelledByJournalDeletion?"غير موجود بعد حذف القيد":"غير معروف")),
    linkedJournalSourceType:String(movementJournal&&movementJournal.record.sourceType||""),
    linkedJournalRecordFound:Boolean(movementJournal&&movementJournal.record),
    unpostJournalStatus:String(unpostJournal&&unpostJournal.record.status||
     (unpostJournalId?"غير موجود":"—")),
    linkedInvoiceId:invoiceId,
    linkedInvoiceNumber:String(invoice&&(invoice.number||invoice.invoiceNumber)||invoiceId||""),
    linkedInvoiceStatus:String(invoice&&invoice.status||"غير مرتبط / غير موجود"),
    currentInvoiceJournalId,
    currentInvoiceJournalNumber:String(currentInvoiceJournalRecord&&
     (currentInvoiceJournalRecord.number||currentInvoiceJournalRecord.journalNumber)||
     invoice&&(invoice.journalNumber||invoice.journalNo)||currentInvoiceJournalId||""),
    sameAsCurrentInvoiceJournal:Boolean(movementJournalId&&currentInvoiceJournalId&&movementJournalId===currentInvoiceJournalId)
   };
  });
  const quantityDifference=rnd(storedQuantity-qty),valueDifference=rnd(storedValue-value),issues=[];
  if(storedQuantity< -0.005||storedValue< -0.01){issues.push("negative_stored_balance");negativeItemCount+=1;}
  if(firstNegative)issues.push("chronological_movement_became_negative");
  if(Math.abs(quantityDifference)>0.005||Math.abs(valueDifference)>0.01){
   issues.push(rows.length?"stored_balance_differs_from_active_movements":"stored_balance_has_no_active_movement");
   storedMovementMismatchCount+=1;
  }
  if(!rows.length&&!group.stored)continue;
  itemRows.push({
   warehouseCode:group.warehouseCode,itemCode:group.itemCode,
   storedQuantity:rnd(storedQuantity),storedValue:rnd(storedValue),averageCost:Number(stored.averageCost||0),
   movementQuantity:rnd(qty),movementValue:rnd(value),quantityDifference,valueDifference,
   activeMovementCount:rows.length,firstNegative,issues,
   inactiveMovementCount:inactiveRows.length,inactiveMovementQuantity,inactiveMovementValue,
   inactiveUnpostMovementCount:inactiveRows.filter(row=>Boolean(row.cancelledByJournalUnpost)).length,
   inactiveUnpostMovementValue:rnd(inactiveRows.filter(row=>Boolean(row.cancelledByJournalUnpost)).reduce((sum,row)=>sum+Number(row.value||0),0)),
   inactiveMovementDetails
  });
 }
 const journalChecks=[];
 let journalMismatchCount=0,unpostedJournalCount=0;
 for(const row of movementJournalTotals.values()){
  const journalId=row.journalId,postedRecord=journals&&journals[journalId],documentRecord=documents&&documents[journalId];
  const repairableRecord=[documentRecord,postedRecord].find(isRepairableUnpostedStockIssueRecord)||null;
  const record=repairableRecord||(postedRecord&&postedRecord.status==="posted"?postedRecord:documentRecord||postedRecord||null);
  const journalNet=record&&Array.isArray(record.lines)?rnd(record.lines.filter(line=>String(line.accountCode||"")==="1300").reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0)):0;
  const issues=[];
  if(!record)issues.push("linked_journal_missing");
  else if(record.status!=="posted")issues.push("movement_linked_to_unposted_journal");
  if(record&&record.status==="posted"&&Math.abs(journalNet-row.value)>0.01)issues.push("movement_value_differs_from_account_1300");
  if(issues.includes("movement_linked_to_unposted_journal"))unpostedJournalCount+=1;
  if(issues.some(issue=>issue!=="movement_linked_to_unposted_journal"))journalMismatchCount+=1;
  journalChecks.push({
   journalId,journalNumber:String(record&&(record.number||record.journalNumber)||journalId),
   sourceType:String(record&&record.sourceType||""),status:String(record&&record.status||"missing"),
   canRepairUnpostedStockIssue:isRepairableUnpostedStockIssueRecord(record),
   movementValue:rnd(row.value),journal1300Net:rnd(journalNet),difference:rnd(row.value-journalNet),
   movementCount:row.movementCount,itemCodes:Array.from(row.itemCodes),issues
  });
 }
 const manualUnlinkedMovements=activeMovementRows.filter(row=>!row.inventoryAdjustmentJournalId&&!row.adjustmentJournalId&&!row.costOfGoodsSoldJournalId&&!row.journalId&&!row.stockIssueId&&!(row.invoiceId&&documents&&documents[String(row.invoiceId)]&&documents[String(row.invoiceId)].journalId)&&!adjustmentJournalByMovement.has(String(row.id||row.key)));
 const storedTotal=inventorySubledgerTotal(balances||{}),ledgerTotal=inventoryLedgerControlValue(journals||{});
 const issues=[];
 if(negativeItemCount)issues.push({code:"negative_item_balances",count:negativeItemCount,label:"توجد أرصدة مخزنية سالبة."});
 if(storedMovementMismatchCount)issues.push({code:"stored_movement_mismatch",count:storedMovementMismatchCount,label:"أرصدة الشاشة لا تطابق صافي الحركات النشطة."});
 if(journalMismatchCount)issues.push({code:"movement_journal_mismatch",count:journalMismatchCount,label:"توجد حركات مخزون لا تطابق صافي حساب 1300 أو لا ترتبط بقيد صحيح."});
 if(unpostedJournalCount)issues.push({code:"unposted_movement_journal",count:unpostedJournalCount,label:"توجد حركات مخزون مرتبطة بقيود غير مرحّلة."});
 if(Math.abs(storedTotal.value-ledgerTotal)>0.01)issues.push({code:"inventory_control_mismatch",count:1,label:"إجمالي قيمة المخزون لا يطابق رصيد حساب 1300."});
 itemRows.sort((a,b)=>Math.abs(b.valueDifference)-Math.abs(a.valueDifference)||Math.abs(b.quantityDifference)-Math.abs(a.quantityDifference));
 journalChecks.sort((a,b)=>Math.abs(b.difference)-Math.abs(a.difference));
 return {
  generatedAt:Date.now(),controlAccountCode:"1300",
  totals:{
   storedQuantity:storedTotal.quantity,storedValue:storedTotal.value,
   activeMovementQuantity:rnd(movementQuantity),activeMovementValue:rnd(movementValue),
   account1300Net:ledgerTotal,
   storedMinusMovements:rnd(storedTotal.value-movementValue),
   storedMinusAccount1300:rnd(storedTotal.value-ledgerTotal),
   movementsMinusAccount1300:rnd(movementValue-ledgerTotal)
  },
  counts:{itemRows:itemRows.length,negativeItemCount,storedMovementMismatchCount,journalMismatchCount,unpostedJournalCount,unlinkedMovementCount:manualUnlinkedMovements.length,activeMovementCount:activeMovementRows.length},
  items:itemRows.slice(0,500),journalChecks:journalChecks.slice(0,300),
  unlinkedMovements:manualUnlinkedMovements.slice(0,100).map(row=>({id:String(row.id||row.key),itemCode:String(row.itemCode||""),warehouseCode:String(row.warehouseCode||"default"),date:String(row.date||""),quantity:Number(row.quantity||0),value:Number(row.value||0)})),
  stockSnapshotRepairs:buildUnpostedStockSnapshotRepairReport(balances||{},movements||{},documents||{}),
  inventoryAdjustmentReversalRepairs:buildReversedInventoryAdjustmentRepairReport(balances||{},movements||{},journals||{},documents||{}),
  issues
 };
}

function buildUnpostedStockSnapshotRepairReport(balances,movements,documents){
 const candidates=[];
 Object.entries(documents||{}).forEach(([journalId,record])=>{
  if(!isRepairableUnpostedStockIssueRecord(record))return;
  const snapshotAt=Number(record.createdAt||0),change=record.stockIssueChange||{},snapshots=change.stockSnapshots||{};
  if(!snapshotAt||!Array.isArray(change.lines)||!change.lines.length)return;
  const groups=new Map();
  change.lines.forEach(line=>{
   const warehouse=String(line.warehouseCode||"default"),item=String(line.itemCode||"");
   if(!item)return;
   const key=warehouse+"|"+item,group=groups.get(key)||{warehouseCode:warehouse,itemCode:item,quantity:0,value:0};
   group.quantity+=Number(line.quantity||0);group.value+=Number(line.value||line.cost||0);groups.set(key,group);
  });
  const itemRows=[];
  for(const [key,group] of groups){
   const snapshot=snapshots[key];if(!snapshot)continue;
   const sourceMovements=stockIssueSnapshotCancelledSourceMovements(movements,journalId,group.warehouseCode,group.itemCode,snapshotAt,record.date);
   if(!sourceMovements.length)continue;
   const issueMovements=Object.entries(movements||{}).filter(([movementKey,movement])=>
    movement&&typeof movement==="object"&&
    String(movement.warehouseCode||"default")===group.warehouseCode&&
    String(movement.itemCode||"")===group.itemCode&&
    (String(movement.stockIssueId||"")===journalId||String(movement.journalId||"")===journalId)
   );
   const issueQuantity=rnd(issueMovements.reduce((sum,row)=>sum+Number(row[1].quantity||0),0));
   const issueValue=rnd(issueMovements.reduce((sum,row)=>sum+Number(row[1].value||0),0));
   if(!issueMovements.length||issueMovements.some(([,movement])=>inventoryMovementIsActive(movement)))continue;
   const sourceQuantity=rnd(sourceMovements.reduce((sum,row)=>sum+Number(row[1].quantity||0),0));
   const sourceValue=rnd(sourceMovements.reduce((sum,row)=>sum+Number(row[1].value||0),0));
   const snapshotQuantity=rnd(Number(snapshot.quantity||0)),snapshotValue=rnd(Number(snapshot.value||0));
   const targetQuantity=rnd(snapshotQuantity-sourceQuantity),targetValue=rnd(snapshotValue-sourceValue);
   const current=(balances&&balances[group.warehouseCode]&&balances[group.warehouseCode][group.itemCode])||{quantity:0,value:0};
   const currentMatchesTarget=stockSnapshotStateMatches(current.quantity,current.value,targetQuantity,targetValue);
   const recognizedCurrent=stockSnapshotExpectedStateMatches(current.quantity,current.value,snapshotQuantity,snapshotValue,issueQuantity,issueValue)||
    stockSnapshotExpectedStateMatches(current.quantity,current.value,targetQuantity,targetValue,issueQuantity,issueValue);
   const laterActive=Object.entries(movements||{}).some(([movementKey,movement])=>
    inventoryMovementIsActive(movement)&&
    String(movement.warehouseCode||"default")===group.warehouseCode&&
    String(movement.itemCode||"")===group.itemCode&&
    !issueMovements.some(([issueKey])=>String(issueKey)===String(movementKey))&&
    Number(movement.createdAt||0)>snapshotAt
   );
   const canRepair=targetQuantity>=-0.005&&targetValue>=-0.01&&!laterActive&&(currentMatchesTarget||recognizedCurrent);
   itemRows.push({
    itemCode:group.itemCode,warehouseCode:group.warehouseCode,
    currentQuantity:rnd(Number(current.quantity||0)),currentValue:rnd(Number(current.value||0)),
    snapshotQuantity,snapshotValue,targetQuantity:rnd(Math.max(0,targetQuantity)),targetValue:rnd(Math.max(0,targetValue)),
    cancelledSourceMovementCount:sourceMovements.length,
    cancelledSourceQuantity:sourceQuantity,cancelledSourceValue:sourceValue,
    movementIds:sourceMovements.slice(0,20).map(([movementKey,movement])=>String(movement.id||movementKey)),
    issueMovementQuantity:issueQuantity,issueMovementValue:issueValue,
    alreadyCorrected:currentMatchesTarget,hasLaterActiveMovement:laterActive,canRepair
   });
  }
  if(!itemRows.length)return;
  candidates.push({
   journalId:String(record.id||journalId),journalNumber:String(record.number||record.journalNumber||journalId),
   status:String(record.status||""),snapshotAt,issueDate:String(record.date||""),
   itemCount:itemRows.length,canRepair:itemRows.every(row=>row.canRepair),
   alreadyCorrected:itemRows.every(row=>row.alreadyCorrected),
   cancelledSourceMovementCount:itemRows.reduce((sum,row)=>sum+row.cancelledSourceMovementCount,0),
   cancelledSourceValue:rnd(itemRows.reduce((sum,row)=>sum+row.cancelledSourceValue,0)),
   items:itemRows
  });
 });
 return candidates.sort((a,b)=>Math.abs(b.cancelledSourceValue)-Math.abs(a.cancelledSourceValue));
}

function normalizeJournalAnalyticLines(lines,chart){
 return (Array.isArray(lines)?lines:[]).map(line=>{
  const account=chart[txt(line&&line.accountCode||"",32)];
  const analyticType=account&&(account.subledgerType||(isRefundableThirdPartyDepositAccount(account)?"securityDepositParty":String(line.accountCode)==="2150"?"financingParty":String(line.partyType||"")));
  if(analyticType==="bankAccount"&&!String(line.partyId||"").trim())return {...line,partyType:analyticType,partyId:DEFAULT_BANK_ACCOUNT_CODE,partyName:"بنك تنمية الصادرات المصري — جنيه مصري"};
  return analyticType?{...line,partyType:analyticType}:{...line};
 });
}
function invoiceLineAmounts(inv){
 const rows=(inv.lines||[]).map(function(line){return {line,base:rnd(num(line.quantity)*num(line.unitPrice)-num(line.discount||0))};});
 const subtotal=rnd(rows.reduce(function(sum,row){return sum+row.base;},0));
 const discount=rnd(num(inv.discount||0));
 if(discount>subtotal+0.01)throw new Error("خصم الفاتورة أكبر من صافي البنود.");
 let remaining=discount;
 return rows.map(function(row,index){
  const share=index===rows.length-1?remaining:(subtotal>0?rnd(discount*row.base/subtotal):0);
  remaining=rnd(remaining-share);
  return {line:row.line,amount:rnd(Math.max(0,row.base-share))};
 });
}
function normalizeInvoiceOtherTaxes(rows){
 if(!Array.isArray(rows))return [];
 return rows.slice(0,20).filter(row=>row&&typeof row==="object"&&!Array.isArray(row)).map(row=>({
  description:txt(row.description||"",180),
  taxCode:txt(row.taxCode||"",80),
  rate:row.rate===""||row.rate===null||row.rate===undefined?"":num(row.rate||0),
  amount:row.amount===""||row.amount===null||row.amount===undefined?"":num(row.amount||0),
  accountCode:txt(row.accountCode||"",32)
 }));
}
function invoiceTotals(inv){
 const net=rnd(invoiceLineAmounts(inv).reduce(function(sum,row){return sum+row.amount;},0));
 const hasFixedVat=inv.taxAmount!==undefined&&inv.taxAmount!==null&&String(inv.taxAmount).trim()!=="";
 const vat=rnd(hasFixedVat?num(inv.taxAmount):net*num(inv.taxRate||0)/100);
 const otherTax=rnd(normalizeInvoiceOtherTaxes(inv.otherTaxes).reduce((sum,row)=>{
  const hasFixed=row.amount!==""&&row.amount!==null&&row.amount!==undefined;
  return sum+(hasFixed?num(row.amount):net*num(row.rate||0)/100);
 },0));
 const tax=rnd(vat+otherTax);
 return {net,vat,otherTax,tax,total:rnd(net+tax)};
}
function invoiceJournalOverrideRow(inv,key){
 const overrides=inv&&inv.journalLineOverrides;
 if(!overrides||typeof overrides!=="object"||Array.isArray(overrides))return null;
 const row=overrides[key];
 return row&&typeof row==="object"&&!Array.isArray(row)?row:null;
}
function isDirectSalesCogsAccount(accountCode,chart){
 const code=String(accountCode||"").trim(),account=code&&chart?chart[code]:null;
 if(!account||account.isGroup||account.active===false)return false;
 const rawName=String(account.name||"");
 const arabicName=rawName.normalize("NFKD").replace(/[\\u064B-\\u065F\\u0670\\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/[ةه]/g,"ه").replace(/ى/g,"ي").replace(/[^ء-ي]/g,"");
 const latinName=rawName.toLowerCase().replace(/[^a-z0-9]/g,"");
 const isCogs=code==="5100"||String(account.statementGroup||"")==="cogs"||arabicName.includes("تكلفةالبضاعةالمباعة")||latinName.includes("costofgoodssold");
 const accountType=String(account.type||"").trim().toLowerCase();
 return isCogs&&!["asset","liability","equity","revenue","income"].includes(accountType);
}
function normalizeInvoiceStockExpenseLines(inv,chart){
 if(!inv||!Array.isArray(inv.lines))return false;
 let changed=false;
 const directSalesCogsIndexes=new Set();
 inv.lines=inv.lines.map((line,index)=>{
  if(!line||line.kind!=="stock")return line;
  const override=invoiceJournalOverrideRow(inv,"invoiceLine:"+index);
  const selectedCode=String(override&&override.accountCode||"").trim();
  const selectedAccount=selectedCode&&chart?chart[selectedCode]:null;
  if(inv.invoiceType==="purchase"&&selectedAccount&&selectedAccount.type==="expense"){
   changed=true;
   return {...line,kind:"service",accountCode:selectedCode};
  }
  if(inv.invoiceType==="sales"&&isDirectSalesCogsAccount(selectedCode,chart)){
   changed=true;
   directSalesCogsIndexes.add(index);
   return {...line,kind:"service",incomeAccountCode:selectedCode,directCostOfSales:true};
  }
  return line;
 });
 if(directSalesCogsIndexes.size&&Array.isArray(inv.cogsLines)){
  const retained=inv.cogsLines.filter(row=>!row||!directSalesCogsIndexes.has(Number(row.invoiceLineIndex)));
  if(retained.length)inv.cogsLines=retained;
  else delete inv.cogsLines;
 }
 return changed;
}
function invoiceJournalOverrideErrors(inv,chart,centers){
 const errors=[],overrides=inv&&inv.journalLineOverrides;
 if(overrides===undefined||overrides===null)return errors;
 if(typeof overrides!=="object"||Array.isArray(overrides)){
  errors.push("بيانات تعديل المقترح المحاسبي غير صحيحة.");
  return errors;
 }
 const purchase=inv.invoiceType==="purchase",allowed=new Set(["party"]);
 (inv.lines||[]).forEach((line,index)=>allowed.add("invoiceLine:"+index));
 const hasVat=invoiceTotals(inv).vat>0;
 // The UI may retain an earlier primaryVat override after the VAT amount is changed to zero.
 // Keep the key recognized, but ignore its stale settings when no VAT journal line will be generated.
 allowed.add("primaryVat");
 normalizeInvoiceOtherTaxes(inv.otherTaxes).forEach((tax,index)=>allowed.add("otherTax:"+index));
 Object.keys(overrides).forEach(key=>{
  if(!allowed.has(key))errors.push("سطر غير معروف في تعديلات القيد المقترح: "+key);
  const row=overrides[key];
  if(!row||typeof row!=="object"||Array.isArray(row)){
   errors.push("بيانات تعديل السطر "+key+" غير صحيحة.");
   return;
  }
  if(key==="primaryVat"&&!hasVat)return;
  Object.keys(row).forEach(field=>{
   if(!["accountCode","description","costCenterId","debit","credit","deleted","partyType","partyId"].includes(field))errors.push("حقل غير مسموح في تعديل السطر "+key+": "+field);
  });
  if(row.deleted!==undefined&&typeof row.deleted!=="boolean")errors.push("حالة حذف السطر "+key+" غير صحيحة.");
  if(row.description!==undefined&&String(row.description).length>250)errors.push("بيان السطر "+key+" أطول من الحد المسموح.");
  if(row.costCenterId!==undefined&&String(row.costCenterId||"").trim()){const center=centers[String(row.costCenterId).trim()];if(!center||center.active===false)errors.push("مركز التكلفة المحدد في السطر "+key+" غير موجود أو غير نشط.");}
  if(row.partyId!==undefined&&String(row.partyId).length>120)errors.push("كود الطرف التحليلي في السطر "+key+" أطول من الحد المسموح.");
  if(row.partyType!==undefined&&String(row.partyType).length>80)errors.push("نوع الطرف التحليلي في السطر "+key+" غير صحيح.");
  for(const amountField of ["debit","credit"])if(row[amountField]!==undefined&&(!Number.isFinite(Number(row[amountField]))||Number(row[amountField])<0||Number(row[amountField])>1e15))errors.push("قيمة "+amountField+" غير صحيحة في السطر "+key+".");
  if(row.debit!==undefined&&row.credit!==undefined&&Number(row.debit)>0&&Number(row.credit)>0)errors.push("لا يجوز أن يحتوي السطر "+key+" على مدين ودائن معًا.");
  if(row.deleted===true)return;
  const otherTaxIndex=key.startsWith("otherTax:")?Number(key.slice("otherTax:".length)):-1,sourceOtherTax=otherTaxIndex>=0?normalizeInvoiceOtherTaxes(inv.otherTaxes)[otherTaxIndex]:null;
  const selectedAccountCode=row.accountCode!==undefined?String(row.accountCode).trim():String(sourceOtherTax&&sourceOtherTax.accountCode||"").trim();
  if(!selectedAccountCode)return;
  const code=txt(selectedAccountCode,32),account=chart[code];
  if(!account||account.isGroup||account.active===false){
   errors.push("الحساب المحدد في السطر "+key+" غير موجود أو غير قابل للترحيل.");
   return;
  }
  if(key==="party"){
   const expectedSubledger=purchase?"vendor":"customer";
   if(account.subledgerType!==expectedSubledger)errors.push("حساب الطرف في القيد يجب أن يكون حساب مراقبة تحليليًا من نوع "+(purchase?"مورد":"عميل")+".");
   if(row.partyId!==undefined&&String(row.partyId)!==String(inv.partyId||""))errors.push("الطرف التحليلي في سطر مراقبة الفاتورة يجب أن يطابق المورد أو العميل المحدد في بيانات الفاتورة.");
  }else if(row.partyType!==undefined||row.partyId!==undefined){
   const required=account.subledgerType||(code==="2120"?(purchase?"vendor":"customer"):"");
   if(required&&row.partyType!==undefined&&String(row.partyType)!==required)errors.push("نوع الطرف التحليلي في السطر "+key+" لا يتوافق مع الحساب المختار.");
   if(required&&row.partyType!==undefined&&!String(row.partyId||"").trim())errors.push("اختر الطرف التحليلي المطلوب في السطر "+key+".");
   if(!required&&row.partyType!==undefined&&String(row.partyType||"").trim())errors.push("الحساب المختار في السطر "+key+" لا يقبل نوع الطرف التحليلي المحدد.");
  }
 });
 return [...new Set(errors)];
}
function applyInvoiceJournalOverride(inv,key,line){
 const row=invoiceJournalOverrideRow(inv,key);
 if(!row)return line;
 if(row.deleted===true)return null;
 const next={...line};
 if(row.accountCode!==undefined&&String(row.accountCode).trim())next.accountCode=txt(row.accountCode,32);
 if(row.description!==undefined)next.description=txt(row.description,250);
 if(row.costCenterId!==undefined)next.costCenterId=txt(row.costCenterId||"",80);
 if(row.debit!==undefined)next.debit=rnd(num(row.debit));
 if(row.credit!==undefined)next.credit=rnd(num(row.credit));
 if(row.partyType!==undefined)next.partyType=txt(row.partyType,80);
 if(row.partyId!==undefined){const partyId=String(row.partyId||"").trim();next.partyId=partyId?id(partyId):"";}
 return next;
}
function invoiceReviewErrors(inv,taxCodes,chart,items,warehouses={}){
 const errors=[],lines=Array.isArray(inv.lines)?inv.lines:[],rawDate=String(inv.date||"");
 if(inv.dueDate){try{date(inv.dueDate);}catch(_){errors.push("تاريخ الاستحقاق غير صحيح.");}}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)||!Number.isFinite(Date.parse(rawDate+"T00:00:00Z")))errors.push("تاريخ الفاتورة مطلوب أو غير صحيح.");
 if(!txt(inv.number,120))errors.push("رقم الفاتورة مطلوب.");
 if(!txt(inv.partyId,120))errors.push("يجب تحديد العميل أو المورد.");
 if(inv.currency!=="EGP")errors.push("يجب اختيار الجنيه المصري قبل اعتماد الفاتورة.");
 if(!lines.length)errors.push("يجب إضافة بند واحد على الأقل.");
 lines.forEach((line,index)=>{
  if(!txt(line.description,250))errors.push("وصف البند "+(index+1)+" مطلوب.");
  if(!(Number(line.quantity)>0))errors.push("الكمية غير صحيحة في البند "+(index+1)+".");
  if(!["stock","service"].includes(line.kind))errors.push("حدد طبيعة البند "+(index+1)+".");
  else if(line.kind==="stock"){
   if(!line.itemCode||!items[line.itemCode]||items[line.itemCode].active===false)errors.push("حدد صنفًا مخزنيًا نشطًا للبند "+(index+1)+".");
   const warehouseCode=id(line.warehouseCode||"default"),warehouse=warehouseCode==="default"?{active:true}:warehouses[warehouseCode];
   if(!warehouse||warehouse.active===false)errors.push("كود المخزن "+warehouseCode+" غير موجود أو غير نشط في دليل المخازن للبند "+(index+1)+".");
  }
  else{const expected=inv.invoiceType==="purchase"?"expense":"revenue",override=invoiceJournalOverrideRow(inv,"invoiceLine:"+index),code=String(override&&override.accountCode|| (inv.invoiceType==="purchase"?(line.accountCode||""):(line.incomeAccountCode||""))),account=chart[code];if(!account||account.isGroup||account.active===false)errors.push("حدد حسابًا مرحّلًا ونشطًا للبند "+(index+1)+".");}
 });
 const rate=Number(inv.taxRate||0),expectedTaxType=inv.invoiceType==="purchase"?"vat_input":"vat_output";
 const selectedVatCode=String(inv.taxCode||""),selectedVat=taxCodes[selectedVatCode];
 if(!selectedVat||selectedVat.active===false||selectedVat.taxType!==expectedTaxType)errors.push("كود ضريبة القيمة المضافة المحدد غير موجود أو غير نشط أو لا يطابق نوع الفاتورة.");
 else if(selectedVat.effectiveFrom&&rawDate&&rawDate<String(selectedVat.effectiveFrom))errors.push("كود ضريبة القيمة المضافة المحدد غير سارٍ بتاريخ الفاتورة.");
 else if(Math.abs(rate-Number(selectedVat.rate||0))>0.01)errors.push("نسبة ضريبة القيمة المضافة لا تطابق الكود المختار.");
 normalizeInvoiceOtherTaxes(inv.otherTaxes).forEach((tax,index)=>{
  const override=invoiceJournalOverrideRow(inv,"otherTax:"+index);
  if(override&&override.deleted===true)return;
  const effective=Object.assign({},tax,override||{});
  const hasData=!!(effective.description||effective.accountCode||Number(effective.rate||0)||Number(effective.amount||0));
  if(!hasData)return;
  if(!effective.description)errors.push("وصف الضريبة أو الرسم الإضافي رقم "+(index+1)+" مطلوب.");
  if(!(Number(effective.rate||0)>=0)||!(effective.amount===""||Number(effective.amount)>=0))errors.push("قيمة الضريبة الإضافية رقم "+(index+1)+" غير صحيحة.");
  const taxAccount=chart[effective.accountCode],configuredTax=effective.taxCode?taxCodes[effective.taxCode]:null;
  if(!effective.accountCode||!taxAccount||taxAccount.isGroup||taxAccount.active===false)errors.push("اختر حسابًا مرحّلًا ونشطًا للضريبة أو الرسم الإضافي رقم "+(index+1)+".");
  if(effective.taxCode&&!configuredTax)errors.push("كود الضريبة الإضافية "+effective.taxCode+" غير موجود في دليل الأكواد الضريبية.");
 });
 try{invoiceTotals(inv);}catch(error){errors.push(String(error.message||error));}
 return [...new Set(errors)];
}
async function sha(v){const a=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(a)).map(x=>x.toString(16).padStart(2,"0")).join("");}
function normalizeBankCodingText(value){return String(value||"").normalize("NFKD").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,"").toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g," ").replace(/\s+/g," ").trim();}

function normalizeChequeNumber(value){
 const arabicDigits="٠١٢٣٤٥٦٧٨٩",persianDigits="۰۱۲۳۴۵۶۷۸۹";
 return String(value||"")
  .replace(/[٠-٩]/g,char=>String(arabicDigits.indexOf(char)))
  .replace(/[۰-۹]/g,char=>String(persianDigits.indexOf(char)))
  .normalize("NFKC")
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,"")
  .toUpperCase()
  .replace(/[^A-Z0-9\u0600-\u06ff]/g,"");
}
function extractChequeNumberFromText(value){
 const text=String(value||"");
 const match=text.match(/(?:\b(?:cheque|check|chq|chk)\s*(?:no\.?|number|#)\s*[:#-]?\s*([A-Z0-9٠-٩۰-۹-]{2,})|\b(?:شيك|صك)\s*(?:رقم|#)\s*[:#-]?\s*([A-Z0-9٠-٩۰-۹-]{2,}))/i);
 return match?String(match[1]||match[2]||"").trim():"";
}
function buildChequeMatchRegister(journals,documents,excludedDocumentId,chart){
 const register=new Map(),accounts=chart&&typeof chart==="object"?chart:{};
 const accountDirection=accountCode=>{
  const account=accounts[String(accountCode||"")]||{},nature=String(account.nature||"").trim().toLowerCase(),type=String(account.type||"").trim().toLowerCase();
  if(nature==="credit"||nature==="دائن")return "out";
  if(nature==="debit"||nature==="مدين")return "in";
  if(["liability","equity","revenue"].includes(type))return "out";
  if(["asset","expense"].includes(type))return "in";
  // Backward compatibility for older cheque entries whose account metadata is incomplete.
  if(String(accountCode)==="2140")return "out";
  if(String(accountCode)==="1130")return "in";
  return "";
 };
 const groupFor=(accountCode,direction,normalizedCheckNumber,checkNumber)=>{
  const key=accountCode+"|"+normalizedCheckNumber;
  if(!register.has(key)){
   const account=accounts[String(accountCode)]||{};
   register.set(key,{key,accountCode,direction,accountName:String(account.name||accountCode),normalizedCheckNumber,checkNumber,openAmount:0,pendingReserved:0,reservedAmount:0,origins:new Map()});
  }
  return register.get(key);
 };
 Object.entries(journals||{}).forEach(([journalKey,journal])=>{
  if(!journal||journal.status!=="posted"||!Array.isArray(journal.lines))return;
  journal.lines.forEach((line,index)=>{
   if(!line||typeof line!=="object")return;
   const accountCode=String(line.accountCode||""),direction=accountDirection(accountCode);
   if(!direction)return;
   const rawCheck=String(line.checkNumber||journal.checkNumber||"").trim(),normalized=normalizeChequeNumber(rawCheck);
   if(!normalized)return;
   const debit=Math.max(0,Number(line.debit)||0),credit=Math.max(0,Number(line.credit)||0);
   const signed=direction==="out"?credit-debit:debit-credit;
   if(Math.abs(signed)<0.005)return;
   const group=groupFor(accountCode,direction,normalized,rawCheck);
   group.openAmount=Number((group.openAmount+signed).toFixed(2));
   if(signed<=0)return;
   const journalId=String(journal.id||journalKey),sourceLineNo=index+1;
   let origin=group.origins.get(journalId);
   if(!origin){
    origin={sourceJournalId:journalId,sourceJournalNumber:String(journal.number||journal.journalNumber||journalId),sourceJournalDate:String(journal.date||""),sourceLineNo,sourceLineNumbers:[],partyAccountCode:"",partyType:"",partyId:"",partyName:"",sourceAmount:0};
    group.origins.set(journalId,origin);
   }
   origin.sourceAmount=Number((origin.sourceAmount+signed).toFixed(2));
   origin.sourceLineNumbers.push(sourceLineNo);
   const oppositeSide=direction==="out"?"debit":"credit";
   const counterparts=(journal.lines||[]).map((candidate,candidateIndex)=>({candidate,candidateIndex}))
    .filter(({candidate,candidateIndex})=>candidateIndex!==index&&candidate&&
     String(candidate.accountCode||"")!=="1120"&&String(candidate.accountCode||"")!==accountCode&&
     Number(candidate[oppositeSide]||0)>0.005)
    .sort((left,right)=>{
     const leftDiff=Math.abs(Number(left.candidate[oppositeSide]||0)-signed),rightDiff=Math.abs(Number(right.candidate[oppositeSide]||0)-signed);
     if(leftDiff!==rightDiff)return leftDiff-rightDiff;
     return (left.candidate.partyId?0:1)-(right.candidate.partyId?0:1);
    });
   const counterpart=counterparts[0]&&counterparts[0].candidate;
   if(counterpart){
    origin.partyAccountCode=String(counterpart.accountCode||"");
    origin.partyType=String(counterpart.partyType||"");
    origin.partyId=String(counterpart.partyId||"");
    origin.partyName=String(counterpart.partyName||counterpart.analyticPartyName||"");
   }
  });
 });
 Object.values(documents||{}).forEach(document=>{
  if(!document||String(document.id||"")===String(excludedDocumentId||""))return;
  if(!["draft","pending_review","duplicate_review","needs_correction","returned_to_creator"].includes(String(document.status||"")))return;
  const matches=Array.isArray(document.chequeSettlements)?document.chequeSettlements:
   [document.chequeMatch&&document.chequeMatch.status==="matched"?document.chequeMatch:
    document.chequeSettlement&&document.chequeSettlement.status==="matched"?document.chequeSettlement:null].filter(Boolean);
  matches.forEach(match=>{
   if(!match||match.status!=="matched")return;
   const direction=String(match.direction||"").trim(),accountCode=String(match.accountCode||"").trim();
   const normalized=normalizeChequeNumber(match.normalizedCheckNumber||match.checkNumber||document.checkNumber);
   if(!normalized||!["in","out"].includes(direction)||accountDirection(accountCode)!==direction)return;
   const group=register.get(accountCode+"|"+normalized);
   if(!group||group.direction!==direction)return;
   const amount=Number(match.amount||document.amount||0);
   if(amount>0)group.pendingReserved=Number((group.pendingReserved+amount).toFixed(2));
  });
 });
 return register;
}
function findOutstandingCheque(register,checkNumber,direction,amount){
 const normalized=normalizeChequeNumber(checkNumber),targetDirection=String(direction||"");
 if(!normalized)return {status:"not_provided",checkNumber:String(checkNumber||""),direction:targetDirection};
 if(!["in","out"].includes(targetDirection))return {status:"direction_unknown",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized};
 const groups=[...(register&&register.values?register.values():[])].filter(group=>group.normalizedCheckNumber===normalized&&group.direction===targetDirection);
 if(!groups.length)return {status:"not_found",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection};
 const openGroups=groups.filter(group=>Number(group.openAmount||0)>0.005);
 if(!openGroups.length){
  const group=groups[0];
  return {status:"already_settled",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,accountCode:group.accountCode,accountName:group.accountName,openAmount:0};
 }
 const candidates=openGroups.map(group=>Object.assign({},group,{availableAmount:Number((Number(group.openAmount||0)-Number(group.pendingReserved||0)-Number(group.reservedAmount||0)).toFixed(2))}));
 const available=candidates.filter(group=>group.availableAmount>0.005);
 if(!available.length){
  const group=candidates[0];
  return {status:"pending_review",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,accountCode:group.accountCode,accountName:group.accountName,openAmount:Number(group.openAmount||0),pendingReserved:Number(group.pendingReserved||0)};
 }
 const requestedAmount=Number(amount||0);
 if(requestedAmount<=0.005)return {status:"amount_required",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,accountCode:available[0].accountCode,accountName:available[0].accountName,openAmount:available[0].availableAmount};
 const exact=available.filter(group=>Math.abs(group.availableAmount-requestedAmount)<=0.01);
 let group=null;
 if(exact.length===1)group=exact[0];
 else if(available.length===1&&requestedAmount<=available[0].availableAmount+0.01)group=available[0];
 else if(available.length===1&&requestedAmount>available[0].availableAmount+0.01){
  return {status:"amount_mismatch",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,accountCode:available[0].accountCode,accountName:available[0].accountName,openAmount:available[0].availableAmount,requestedAmount};
 }else if(exact.length>1||available.length>1){
  return {status:"ambiguous",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,openAmount:available.reduce((sum,item)=>sum+item.availableAmount,0),originCount:available.length,accountCandidates:available.map(item=>({accountCode:item.accountCode,accountName:item.accountName,openAmount:item.availableAmount}))};
 }else{
  return {status:"amount_mismatch",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,accountCode:openGroups[0].accountCode,accountName:openGroups[0].accountName,openAmount:openGroups[0].openAmount,requestedAmount};
 }
 const origins=[...group.origins.values()].filter(origin=>Number(origin.sourceAmount||0)>0.005);
 if(origins.length!==1)return {status:"ambiguous",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,accountCode:group.accountCode,accountName:group.accountName,openAmount:group.availableAmount,originCount:origins.length};
 const origin=origins[0];
 return {status:"matched",checkNumber:String(checkNumber||""),normalizedCheckNumber:normalized,direction:targetDirection,accountCode:group.accountCode,accountName:group.accountName,amount:Number(requestedAmount.toFixed(2)),openAmount:group.availableAmount,
  sourceJournalId:origin.sourceJournalId,sourceJournalNumber:origin.sourceJournalNumber,sourceJournalDate:origin.sourceJournalDate,
  sourceLineNo:origin.sourceLineNo,sourceLineNumbers:origin.sourceLineNumbers,
  partyAccountCode:origin.partyAccountCode,partyType:origin.partyType,partyId:origin.partyId,partyName:origin.partyName};
}
function reserveChequeMatch(register,match){
 if(!register||!match||match.status!=="matched")return;
 const key=String(match.accountCode||"")+"|"+String(match.normalizedCheckNumber||normalizeChequeNumber(match.checkNumber));
 const group=register.get(key);
 if(group)group.reservedAmount=Number((Number(group.reservedAmount||0)+Number(match.amount||0)).toFixed(2));
}
function chequeMatchMessage(match){
 if(!match)return "";
 const number=String(match.checkNumber||"");
 const source=match.sourceJournalNumber?"القيد "+match.sourceJournalNumber:"";
 const party=match.partyName?" — الطرف: "+match.partyName:"";
 if(match.status==="matched")return "تم التعرف على الشيك رقم "+number+" في "+source+party+". سيتم استخدام نفس حساب الشيك في القيد الأصلي: "+String(match.accountCode||"")+" — "+String(match.accountName||"")+"، مع ربط القيدين.";
 if(match.status==="matched_requires_review")return "تم العثور على الشيك رقم "+number+" في "+source+"، لكن تعذر تحديد سطر الطرف المقابل آليًا. راجع طرف القيد قبل الاعتماد.";
 if(match.status==="already_settled")return "الشيك رقم "+number+" موجود لكنه مغلق بالفعل في حركة سابقة؛ راجع القيود المرتبطة قبل تسجيل حركة جديدة.";
 if(match.status==="pending_review")return "الشيك رقم "+number+" مرتبط بحركة تحصيل/سداد أخرى بانتظار الاعتماد؛ لن يتم إنشاء ربط مكرر.";
 if(match.status==="ambiguous")return "رقم الشيك "+number+" مرتبط بأكثر من قيد إصدار مفتوح؛ لم يتم اختيار قيد تلقائيًا لتجنب الربط الخاطئ.";
 if(match.status==="amount_mismatch")return "تم العثور على الشيك رقم "+number+"، لكن المبلغ المدخل يتجاوز الرصيد المفتوح للشيك ("+Number(match.openAmount||0).toFixed(2)+"). لم يتم إغلاقه.";
 if(match.status==="not_found")return "لم يتم العثور على شيك مفتوح برقم "+number+". سيتم التعامل مع الحركة كتوجيه بنكي عادي.";
 return "تعذر تحديد مطابقة الشيك رقم "+number+" تلقائيًا؛ راجع الحركة يدويًا.";
}

function nestRtdbPatchObject(updates) {
 const result={};
 Object.entries(updates||{}).forEach(([rawPath,value])=>{
  const parts=String(rawPath||"").split("/").filter(Boolean);
  if(!parts.length)return;
  let cursor=result;
  parts.forEach((part,index)=>{
   if(index===parts.length-1){cursor[part]=value;return;}
   if(!cursor[part]||typeof cursor[part]!=="object"||Array.isArray(cursor[part]))cursor[part]={};
   cursor=cursor[part];
  });
 });
 return result;
}

async function persistFinancialReviewUpdates(financialUpdates,sourceRootUpdate,secondaryRootUpdate,adminPatch,adminPatchRoot,adminPatchRootAt) {
 const externalPatches=[sourceRootUpdate,secondaryRootUpdate].flatMap(patch=>Array.isArray(patch)?patch:[patch]).filter(Boolean);
 if(externalPatches.length&&adminPatchRoot){
  const rootUpdates={};
  Object.entries(financialUpdates||{}).forEach(([path,value])=>{rootUpdates["financial/"+path]=value;});
  externalPatches.forEach(patch=>{
   Object.entries(patch.value||{}).forEach(([path,value])=>{rootUpdates[patch.path+"/"+path]=value;});
  });
  await adminPatchRoot(rootUpdates);
  return;
 }
 await adminPatch(financialUpdates||{});
 for(const patch of externalPatches){
  if(!adminPatchRootAt)throw new Error("تعذر تحديث سجل المصدر الخارجي؛ راجع مسؤول النظام قبل اعتماد القيد.");
  await adminPatchRootAt(patch.path,nestRtdbPatchObject(patch.value));
 }
}

export async function handleFinancialRequest(ctx){
 const {request,url,body,claims,profile,env,hasPermission,requirePermission,adminRead,adminReadQuery,adminPatch,adminReadRoot,adminPutRoot,adminPatchRoot,adminPatchRootAt}=ctx;
 const patchExternalBranch=async(path,updates)=>{
  if(!adminPatchRootAt)throw new Error("خدمة حفظ المهام والإشعارات بمساراتها المستقلة غير متاحة.");
  if(updates&&Object.keys(updates).length)await adminPatchRootAt(path,updates);
 };
 const removeExternalBranch=async(path,keys)=>{
  if(!adminPatchRootAt)throw new Error("خدمة التراجع عن تحديث المهمة غير متاحة.");
  const updates={};(keys||[]).forEach(key=>{updates[key]=null;});
  if(Object.keys(updates).length)await adminPatchRootAt(path,updates);
 };
 const resolveInvoiceFingerprintDuplicate=async(fingerprint,currentDocumentId="")=>{
  const key=String(fingerprint||"").trim();
  if(!key)return {documentId:"",stale:false};
  const record=await adminRead("documentFingerprints/"+id(key));
  if(!record)return {documentId:"",stale:false};
  const linkedId=id(record.documentId||"");
  if(!linkedId)return {documentId:"",stale:true};
  if(linkedId===String(currentDocumentId||""))return {documentId:"",stale:false};
  const linked=await adminRead("documents/"+linkedId),status=String(linked&&linked.status||"").toLowerCase();
  const terminal=["cancelled","canceled","deleted","rejected"];
  const active=Boolean(linked&&linked.type==="invoice"&&!terminal.includes(status)&&(!linked.fingerprint||String(linked.fingerprint)===key));
  return active?{documentId:linkedId,stale:false}:{documentId:"",stale:true};
 };
 const buildFinancialReviewNotifications=async(documentId,title,description,createdAt)=>{
  const users=adminReadRoot?(await adminReadRoot("users"))||{}:{},updates={},pushNotifications=[];
  Object.entries(users).forEach(([recipientUid,user])=>{
   if(!user||recipientUid===claims.sub||!["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase())||!hasPermission(user,"financial_review","view")||(!hasPermission(user,"financial_review","approve")&&!hasPermission(user,"financial_review","edit")))return;
   const notificationId=uid("FIN-REV"),notification={id:notificationId,type:"financialReviewRequired",recipientUid,documentId,invoiceId:documentId,senderUid:claims.sub,senderName:txt(profile.fullName||profile.username||profile.email,120),title,description,createdAt,read:false};
   updates["cashCustodyNotifications/"+recipientUid+"/"+notificationId]=notification;
   pushNotifications.push({recipientUid,eventType:"financialReviewRequired",eventId:documentId,dispatchPrefix:"finance:review:"+documentId+":"+createdAt,content:{title,body:description}});
  });
  return {updates,pushNotifications};
 };
 const readAnalyticPartyLedger=async(partyType,partyId)=>{
  const normalizedPartyId=txt(partyId,120);
  if(!normalizedPartyId)throw new Error("يجب تحديد كود العميل أو المورد لعرض كشف الحساب.");
  const stored=(await adminRead("partyLedger/"+partyType+"/"+id(normalizedPartyId)))||{};
  const byLine=new Map();
  Object.entries(stored).forEach(([monthKey,periodRows])=>{
   Object.entries(periodRows||{}).forEach(([entryKey,row])=>{
    if(!row||typeof row!=="object")return;
    const identity=row.journalId&&row.lineNo
     ?String(row.journalId)+"_"+String(row.lineNo)
     :"legacy|"+monthKey+"|"+entryKey;
    byLine.set(identity,{monthKey,key:entryKey,row});
   });
  });
  const [sourceJournals,documents,chart]=await Promise.all([
   adminRead("journals"),adminRead("documents"),adminRead("chartOfAccounts")
  ]);
  Object.entries(sourceJournals||{}).forEach(([journalKey,journal])=>{
   if(!journal||typeof journal!=="object"||journal.status!=="posted"||!/^\d{4}-\d{2}-\d{2}$/.test(String(journal.date||"")))return;
   const journalId=String(journal.id||journalKey);
   const sourceDocument=(documents||{})[String(journal.sourceId||"")];
   const documentPartyType=sourceDocument&&sourceDocument.type==="invoice"
    ?(sourceDocument.invoiceType==="purchase"?"vendor":sourceDocument.invoiceType==="sales"?"customer":"")
    :sourceDocument&&sourceDocument.type==="cash"
     ?({customer_receipt:"customer",supplier_payment:"vendor"}[sourceDocument.movementType]||"")
     :"";
   (Array.isArray(journal.lines)?journal.lines:[]).forEach((line,index)=>{
    const account=(chart||{})[String(line.accountCode||"")];
    const resolvedType=String(account&&(account.subledgerType||(isRefundableThirdPartyDepositAccount(account)?"securityDepositParty":""))||line.partyType||documentPartyType||"");
    const sourcePartyId=sourceDocument&&(sourceDocument.partyId||sourceDocument.partyCode||sourceDocument.customerId||sourceDocument.vendorId||sourceDocument.employeeUid||"");
    const canUseDocumentParty=resolvedType===documentPartyType||["employeeCustody","employeeAdvance"].includes(resolvedType);
    const linePartyId=String(line.partyId||"").trim(),documentPartyId=String(canUseDocumentParty?sourcePartyId:"").trim();
    // Source-linked documents are authoritative when an older journal line has a stale analytic ID.
    const resolvedId=documentPartyId===normalizedPartyId?documentPartyId:linePartyId;
    if(resolvedType!==partyType||resolvedId!==normalizedPartyId)return;
    const suffix=journalId+"_"+(index+1);
    const row={
     journalId,journalNumber:journal.number||journalNumberFor(journal.date,journalId),lineNo:index+1,
     date:journal.date,description:line.description||journal.description||"",
     accountCode:line.accountCode,accountName:(chart||{})[String(line.accountCode||"")]&&((chart||{})[String(line.accountCode||"")].name)||"",debit:Number(line.debit||0),credit:Number(line.credit||0),
     currency:line.currency||journal.currency||"EGP",costCenterId:line.costCenterId||"",
     projectCode:line.projectCode||"",partyType:resolvedType,partyId:resolvedId,
     sourceType:journal.sourceType||"manual",sourceId:journal.sourceId||"",
     reference:journal.reference||"",taxCode:line.taxCode||"",taxType:line.taxType||""
    };
    byLine.set(suffix,{monthKey:month(journal.date),key:suffix,row});
   });
  });
  const result={};
  byLine.forEach(({monthKey,key,row})=>{
   if(!result[monthKey])result[monthKey]={};
   result[monthKey][key]=row;
  });
  return result;
 };

 const LEGACY_JOURNAL_INVOICE_PREFIX="LEGACY-JOURNAL-";
 const readPostedJournalMap=async()=>{
  const [rootJournals,periods]=await Promise.all([adminRead("journals"),adminRead("periods")]);
  const map=new Map();
  Object.entries(rootJournals||{}).forEach(([key,journal])=>{if(journal&&typeof journal==="object"&&journal.status==="posted"){const journalId=String(journal.id||key);map.set(journalId,{...journal,id:journalId});}});
  Object.entries(periods||{}).forEach(([periodKey,periodRecord])=>Object.entries(periodRecord&&periodRecord.entries||{}).forEach(([key,journal])=>{
   if(!journal||typeof journal!=="object"||journal.status!=="posted")return;const journalId=String(journal.id||key);if(!map.has(journalId))map.set(journalId,{...journal,id:journalId});
  }));
  return map;
 };
 const settlementAllocationAmount=async(records,invoiceId,partyType,partyId)=>{
  const journals=await readPostedJournalMap();
  return Object.values(records||{}).filter(record=>{
   if(!record||record.status!=="allocated"||String(record.invoiceId||"")!==String(invoiceId||"")||String(record.partyType||"")!==String(partyType||"")||String(record.partyId||"")!==String(partyId||""))return false;
   const paymentJournal=journals.get(String(record.paymentJournalId||""));
   return Boolean(paymentJournal&&paymentJournal.status==="posted"&&!paymentJournal.reversedByJournalId&&!paymentJournal.revisedByJournalId&&!paymentJournal.reversalJournalId&&!paymentJournal.pendingRevisionId);
  }).reduce((sum,record)=>sum+num(record.amount||0),0);
 };
 const resolveOpenInvoiceLink=async(linkedInvoiceId,partyType,partyId)=>{
  const linkId=id(linkedInvoiceId),normalizedPartyId=id(partyId),expectedInvoiceType=partyType==="customer"?"sales":partyType==="vendor"?"purchase":"";
  if(!expectedInvoiceType)throw new Error("نوع الطرف غير صالح لربط الفاتورة.");
  if(linkId.startsWith(LEGACY_JOURNAL_INVOICE_PREFIX)){
   const sourceJournalId=id(linkId.slice(LEGACY_JOURNAL_INVOICE_PREFIX.length)),journals=await readPostedJournalMap(),source=journals.get(sourceJournalId);
   if(!source||source.status!=="posted"||source.reversedByJournalId||source.revisedByJournalId)throw new Error("القيد الأصلي للفاتورة القديمة غير مرحّل أو تم عكسه/تعديله.");
   const controlCode=partyType==="customer"?"1210":"281",sourceLines=(Array.isArray(source.lines)?source.lines:[]).filter(line=>String(line&&line.accountCode||"")===controlCode&&String(line&&line.partyId||"")===normalizedPartyId);
   const invoiceTotal=rnd(sourceLines.reduce((sum,line)=>sum+(partyType==="customer"?Number(line.debit||0)-Number(line.credit||0):Number(line.credit||0)-Number(line.debit||0)),0));
   if(invoiceTotal<=0.009)throw new Error("القيد المحدد لا يحتوي على رصيد فاتورة مفتوح للطرف والحساب التحليلي المختارين.");
   let alreadyApplied=0;
   journals.forEach(journal=>{if(!journal||String(journal.id||"")===sourceJournalId||journal.reversedByJournalId||journal.revisedByJournalId||journal.reversalJournalId||journal.pendingRevisionId||["journalReversal","journalRevision"].includes(String(journal.sourceType||"")))return;(Array.isArray(journal.lines)?journal.lines:[]).forEach(line=>{
    if(String(line.linkedInvoiceId||"")!==linkId||String(line.accountCode||"")!==controlCode||String(line.partyId||"")!==normalizedPartyId)return;
    alreadyApplied+=partyType==="customer"?Number(line.credit||0)-Number(line.debit||0):Number(line.debit||0)-Number(line.credit||0);
   });});
   const extraAllocations=await settlementAllocationAmount((await adminRead("settlementAllocations"))||{},linkId,partyType,normalizedPartyId);
   alreadyApplied+=extraAllocations;
   const invoiceLine=sourceLines.find(line=>line.sourceInvoiceNumber||line.invoiceNumber||line.documentNumber)||sourceLines[0]||{};
   const sourceInvoiceNumber=String(invoiceLine.sourceInvoiceNumber||invoiceLine.invoiceNumber||invoiceLine.documentNumber||source.invoiceNumber||source.documentNumber||source.sourceJournalNumber||source.reference||source.number||sourceJournalId),outstanding=rnd(Math.max(0,invoiceTotal-alreadyApplied));
   return {id:linkId,sourceType:"legacyJournal",sourceJournalId,partyType,partyId:normalizedPartyId,invoiceType:expectedInvoiceType,number:sourceInvoiceNumber,date:source.date||"",total:invoiceTotal,paidAmount:rnd(Math.min(invoiceTotal,alreadyApplied)),outstanding,sourceJournal:source};
  }
  const linked=await adminRead("documents/"+linkId);
  if(!linked||linked.type!=="invoice"||linked.status!=="posted")throw new Error("اختر فاتورة معتمدة ومرحّلة غير ملغاة.");
  if(linked.invoiceType!==expectedInvoiceType||String(linked.partyId||"")!==normalizedPartyId)throw new Error("الفاتورة المحددة لا تخص الطرف ونوع الحركة المختارين.");
  const invoiceTotal=num(linked.total||linked.totals&&linked.totals.total||invoiceTotals(linked).total||0),paid=num(linked.paidAmount||0)+num(linked.creditedTotal||0),extraAllocated=await settlementAllocationAmount((await adminRead("settlementAllocations"))||{},linkId,partyType,normalizedPartyId),outstanding=rnd(Math.max(0,invoiceTotal-paid-extraAllocated));
  return {id:linkId,sourceType:"invoiceDocument",documentId:linkId,partyType,partyId:normalizedPartyId,invoiceType:expectedInvoiceType,number:String(linked.number||linked.id),date:linked.date||"",total:invoiceTotal,paidAmount:paid,outstanding,document:linked};
 };

 const financeAreaForMaster=kind=>({
  parties:"masters",financingParties:"masters",securityDepositParties:"masters",employeeAdvances:"masters",employeeCustodies:"masters",chartOfAccounts:"accounts",costCenters:"centers",
  items:"inventory",itemGroups:"inventory",warehouses:"inventory",
  bankAccounts:"bank",taxCodes:"tax"
 })[kind]||"masters";
 const requireFinanceArea=(area,action)=>requirePermission(profile,"financial_"+area,action);
 const hasFinanceArea=(area,action)=>hasPermission(profile,"financial_"+area,action);
 const requireFinanceMaster=(kind,action)=>{
  if(["parties","financingParties","securityDepositParties","employeeAdvances","employeeCustodies"].includes(kind)&&hasPermission(profile,"master",action))return true;
  return requireFinanceArea(financeAreaForMaster(kind),action);
 };
 const documentPermissionArea=document=>document&&document.type==="creditNote"?"invoices":document&&document.sourceType==="stockIssue"?"inventory":
  document&&document.type==="invoice"?"invoices":document&&document.type==="journal"?"journal":
  document&&document.type==="cash"?"cash":document&&document.type==="stockIssue"?"inventory":
  document&&document.type==="bankLine"?"bank":"reports";
 const closedYearCache=new Map();
 const closedYearRecord=async year=>{
  const key=String(year||"").slice(0,4);
  if(!/^[0-9]{4}$/.test(key))return null;
  if(!closedYearCache.has(key))closedYearCache.set(key,await adminRead("closedYears/"+key));
  return closedYearCache.get(key);
 };
 const assertYearOpen=async dateValue=>{
  const year=String(dateValue||"").slice(0,4);
  if(!/^[0-9]{4}$/.test(year))return;
  const lock=await closedYearRecord(year);
  if(lock&&lock.journalId)throw new Error("السنة المالية "+year+" مقفلة بقيد الإقفال "+String(lock.journalNumber||lock.journalId)+". لا يمكن إضافة أو ترحيل حركة بتاريخ "+String(dateValue)+".");
 };
 
 const financialRecordEffectiveDate=record=>{
  const change=record&&record.inventoryMovementChange||null,movement=change&&(change.afterMovement||change.beforeMovement)||null;
  return String(movement&&movement.date||record&&record.date||"");
 };
 const assertFinancialRecordYearOpen=async record=>{
  if(!record||typeof record!=="object")return;
  await assertYearOpen(record.date);
  const effectiveDate=financialRecordEffectiveDate(record);
  if(effectiveDate&&effectiveDate!==String(record.date||""))await assertYearOpen(effectiveDate);
 };
 const submitCashCustodyJournalRecord=async(ownerUid,transactionId)=>{
  ownerUid=id(ownerUid);transactionId=id(transactionId);
  if(ownerUid!==claims.sub&&!hasPermission(profile,"cashCustody","viewOthers"))throw new Error("ليس لديك صلاحية ربط قيود عهدة مستخدم آخر.");
  const transaction=adminReadRoot?await adminReadRoot("cashCustodies/"+ownerUid+"/transactions/"+transactionId):null;
  if(!transaction)throw new Error("حركة العهدة غير موجودة.");
  if(transaction.pairRole==="counterparty")return {success:true,skipped:true,reason:"counterparty"};
  if(transaction.status==="cancelled"||transaction.status==="rejected")return {success:true,skipped:true,reason:"cancelled"};
  if(String(transaction.currency||"EGP").toUpperCase()!=="EGP")throw new Error("لا يمكن إرسال حركة العهدة للمراجعة المحاسبية بعملة أجنبية قبل تفعيل أسعار الصرف وإعادة التقييم.");
  const linkPath="cashCustodyJournalLinks/"+ownerUid+"/"+transactionId;
  const linkedId=await adminRead(linkPath),existingId=transaction.financialDocumentId||linkedId||"";
  let existingDraft=null;
  if(existingId){
   existingDraft=await adminRead("documents/"+id(existingId));
   if(existingDraft&&existingDraft.status==="posted")return {success:true,id:existingDraft.id,status:"posted",alreadyPosted:true};
   if(existingDraft&&existingDraft.status==="cancelled")throw new Error("قيد العهدة السابق ملغي. سجّل حركة تسوية جديدة بدل إعادة استخدام نفس الحركة.");
   if(existingDraft&&!["pending_review","needs_correction"].includes(existingDraft.status))throw new Error("حالة قيد العهدة لا تسمح بالتحديث. راجع النظام المالي.");
  }
  const amount=num(transaction.amount||0),movement=txt(transaction.type||"",40),dateValue=date(transaction.date||"");
  await assertYearOpen(dateValue);
  if(amount<=0)throw new Error("مبلغ حركة العهدة غير صحيح.");
  const incoming=["receipt","topup","refund","opening_balance","adjustment_in","transfer_in"].includes(movement);
  const owner=adminReadRoot?await adminReadRoot("users/"+ownerUid):null;
  const employeeName=txt(owner&& (owner.fullName||owner.username||owner.email)||transaction.createdByName||ownerUid,120);
  const projectCode=txt(transaction.projectCode||"",120),lines=[];
  const costCenterId=projectCode;
  if(movement==="opening_balance"){
   lines.push({accountCode:"1220",debit:amount,credit:0,description:transaction.description||"رصيد عهدة افتتاحي",partyType:"employeeCustody",partyId:ownerUid,costCenterId,projectCode});
   lines.push({accountCode:"3900",debit:0,credit:amount,description:"رصيد عهدة افتتاحي — حساب موازنة الأرصدة الافتتاحية",costCenterId,projectCode});
  }else if(incoming){
   lines.push({accountCode:"1220",debit:amount,credit:0,description:transaction.description||"حركة عهدة واردة",partyType:"employeeCustody",partyId:ownerUid,costCenterId,projectCode});
   lines.push({accountCode:movement==="refund"?"6100":"1110",debit:0,credit:amount,description:transaction.description||"حركة عهدة واردة",costCenterId,projectCode});
  }else if(movement==="return"||movement==="transfer_out"){
   lines.push({accountCode:"1110",debit:amount,credit:0,description:transaction.description||"رد عهدة إلى الشركة",costCenterId,projectCode});
   lines.push({accountCode:"1220",debit:0,credit:amount,description:transaction.description||"رد عهدة إلى الشركة",partyType:"employeeCustody",partyId:ownerUid,costCenterId,projectCode});
  }else{
   lines.push({accountCode:"6100",debit:amount,credit:0,description:transaction.description||"مصروف من العهدة",costCenterId,projectCode});
   lines.push({accountCode:"1220",debit:0,credit:amount,description:transaction.description||"مصروف من العهدة",partyType:"employeeCustody",partyId:ownerUid,costCenterId,projectCode});
  }
  const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
  const rootUpdates={};
  if(projectCode&&!centers[projectCode]){
   const project=adminReadRoot?await adminReadRoot("projects/"+projectCode):null;
   if(project){
    const center={code:projectCode,name:txt(project.name||project.projectName||projectCode,180),projectCode,isProjectCenter:true,active:true,createdAt:now,createdBy:claims.sub};
    centers[projectCode]=center;rootUpdates["financial/costCenters/"+projectCode]=center;
   }
  }
  const journalId=existingDraft?existingDraft.id:(existingId||uid("CUST-JRN")),journal={
   ...(existingDraft||{}),id:journalId,number:existingDraft&&existingDraft.number||journalNumberFor(dateValue,journalId),type:"journal",sourceType:"cashCustody",sourceId:ownerUid+"--"+transactionId,ownerUid,custodyTransactionId:transactionId,
   projectCode,date:dateValue,description:"قيد عهدة شخصية — "+txt(transaction.description||movement,300)+" — "+employeeName,
   reference:txt(transaction.reference||transactionId,120),currency:"EGP",lines,status:"pending_review",
   createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120)
  };
  const validation=validateJournal(journal,chart,centers);
  journal.balance=validation.balance;journal.errors=validation.errors;journal.status="pending_review";journal.title="حركة عهدة بانتظار المراجعة — "+employeeName;
  rootUpdates["financial/documents/"+journalId]=journal;
  rootUpdates["financial/reviewQueue/"+journalId]=reviewRecord(journal);
  rootUpdates["financial/cashCustodyJournalLinks/"+ownerUid+"/"+transactionId]=journalId;
  rootUpdates["financial/audit/"+uid("AUD")]={action:"submit_cash_custody_journal",documentId:journalId,ownerUid,transactionId,uid:claims.sub,createdAt:now};
  rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialDocumentId"]=journalId;
  rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialReviewStatus"]="pending_review";
  rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialReviewError"]=null;
  rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/status"]="pending";
  const mirrorOwner=transaction.linkedOwnerUid?id(transaction.linkedOwnerUid):"",mirrorId=transaction.linkedTransactionId?id(transaction.linkedTransactionId):"";
  if(mirrorOwner&&mirrorId){
   rootUpdates["cashCustodies/"+mirrorOwner+"/transactions/"+mirrorId+"/financialDocumentId"]=journalId;
   rootUpdates["cashCustodies/"+mirrorOwner+"/transactions/"+mirrorId+"/financialReviewStatus"]="pending_review";
   rootUpdates["cashCustodies/"+mirrorOwner+"/transactions/"+mirrorId+"/financialReviewError"]=null;
   rootUpdates["cashCustodies/"+mirrorOwner+"/transactions/"+mirrorId+"/status"]="pending";
  }
  if(transaction.linkedProjectEventId&&projectCode){
   const eventPath="projects/"+projectCode+"/events/"+id(transaction.linkedProjectEventId);
   rootUpdates[eventPath+"/accountingImpact"]=true;
   rootUpdates[eventPath+"/accountingStatus"]="pending_review";
   rootUpdates[eventPath+"/accountingDocumentId"]=journalId;
   rootUpdates[eventPath+"/accountingJournalId"]=journalId;
  }
  if(transaction.projectEventReversal&&projectCode){
   const reversalEvent=transaction.projectEventReversal;
   rootUpdates["projects/"+projectCode+"/events/"+id(reversalEvent.id)]=Object.assign({},reversalEvent,{accountingStatus:"pending_review",accountingImpact:true,accountingDocumentId:journalId,accountingJournalId:journalId});
   if(reversalEvent.reversesEventId)rootUpdates["projects/"+projectCode+"/events/"+id(reversalEvent.reversesEventId)+"/reversalEventId"]=id(reversalEvent.id);
   rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/linkedProjectEventId"]=id(reversalEvent.id);
   rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/projectEventReversal"]=null;
  }
  if(!adminPatchRoot)throw new Error("خدمة حفظ قيد العهدة غير متاحة.");
  const notificationBatch=await buildFinancialReviewNotifications(journalId,"حركة عهدة بانتظار المراجعة",employeeName+" — "+txt(transaction.description||movement,200)+" — "+amount.toFixed(2)+" EGP",now);
  Object.assign(rootUpdates,notificationBatch.updates);
  await adminPatchRoot(rootUpdates);
  return {success:true,id:journalId,status:"pending_review",errors:journal.errors,existing:Boolean(existingDraft),pushNotifications:notificationBatch.pushNotifications};
 };
 if(!profile||!["active","نشط","مفعل","enabled"].includes(String(profile.status||"").toLowerCase()))throw new Error("This user account is not active.");
 if(request.method==="GET"){
  const res=txt(url.searchParams.get("resource")||"bootstrap",40);
  if(res==="bootstrap"){
   if(!hasPermission(profile,"financial","view")&&!hasPermission(profile,"master","view")&&!hasPermission(profile,"financial_masters","view"))requirePermission(profile,"financial","view");
   let chart=(await adminRead("chartOfAccounts"))||{};
   if(!Object.keys(chart).length){
    if(profile.role!=="admin")throw new Error("يجب على مدير النظام تهيئة دليل الحسابات أولاً.");
    const u={};DEFAULT_FINANCE_ACCOUNTS.forEach(a=>u["chartOfAccounts/"+a.code]={...a,active:true,createdAt:Date.now(),createdBy:claims.sub});u["settings/baseCurrency"]="EGP";u["settings/seedVersion"]=1;await adminPatch(u);chart=Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map(a=>[a.code,{...a,active:true}]));
   }
   // Idempotent migration: add only missing expense groups/accounts without overwriting existing account data.
   if(profile.role==="admin"){
    const migrated={};
    const updates={};
    for(const account of [...DEFAULT_PARTNER_CURRENT_ACCOUNTS,...DEFAULT_EQUITY_ACCOUNTS,...DEFAULT_OTHER_CREDITORS_ACCOUNTS,{code:'1300',name:'المخزون',type:'asset',nature:'debit',parentCode:'11',isControl:true},{code:'2150',name:'تمويل وقروض من الشركاء والغير',type:'liability',nature:'credit',parentCode:'21',isControl:true,isGroup:false,subledgerType:'financingParty'},...DEFAULT_EXPENSE_ACCOUNTS,...DEFAULT_BALANCE_ADJUSTMENT_ACCOUNTS,...DEFAULT_STAFF_ACCOUNTS,...DEFAULT_PARTY_ADVANCE_ACCOUNTS,...DEFAULT_CHEQUE_ACCOUNTS]){
     if(chart[account.code])continue;
     const parent=account.parentCode?(chart[account.parentCode]||migrated[account.parentCode]):null;
     if(account.parentCode&&(!parent||!parent.isGroup))continue;
     const saved={...account,active:true,createdAt:Date.now(),createdBy:claims.sub};
     migrated[account.code]=saved;
     chart[account.code]=saved;
     updates["chartOfAccounts/"+account.code]=saved;
    }
    // Preserve all old balances and journal references while moving the capital account under its new group.
    if(chart["3100"]&&(String(chart["3100"].name||"")!=="رأس المال المصدر والمدفوع"||String(chart["3100"].parentCode||"")!=="31")){
     updates["chartOfAccounts/3100/name"]="رأس المال المصدر والمدفوع";
     updates["chartOfAccounts/3100/parentCode"]="31";
     chart["3100"]={...chart["3100"],name:"رأس المال المصدر والمدفوع",parentCode:"31"};
    }
    if(chart["2120"]&&String(chart["2120"].name||"")!=="ضريبة الخصم والإضافة"){
     updates["chartOfAccounts/2120/name"]="ضريبة الخصم والإضافة";
     chart["2120"]={...chart["2120"],name:"ضريبة الخصم والإضافة"};
    }
    // Upgrade only the control/subledger metadata of an existing 2150 account.
    // Preserve its current name, type, nature, parent and all historical balances.
    if(chart["1120"]&&(
      chart["1120"].subledgerType!=="bankAccount"||chart["1120"].isControl!==true||chart["1120"].isGroup===true
    )){
     updates["chartOfAccounts/1120/subledgerType"]="bankAccount";
     updates["chartOfAccounts/1120/isControl"]=true;
     updates["chartOfAccounts/1120/isGroup"]=false;
     chart["1120"]={...chart["1120"],subledgerType:"bankAccount",isControl:true,isGroup:false};
    }
    const existingBankAccounts=(await adminRead("bankAccounts"))||{};
    for(const bank of DEFAULT_BANK_ACCOUNTS){
     const existing=existingBankAccounts[bank.code]||{},savedBank={
      ...bank,...existing,code:bank.code,name:existing.name||bank.name,accountCode:"1120",
      currency:bank.currency,isDefault:bank.isDefault,active:existing.active!==false,
      createdAt:existing.createdAt||Date.now(),createdBy:existing.createdBy||claims.sub,
      updatedAt:Date.now(),updatedBy:claims.sub
     };
     if(!existing||String(existing.accountCode||"")!=="1120"||String(existing.currency||"").toUpperCase()!==bank.currency||Boolean(existing.isDefault)!==Boolean(bank.isDefault)||!existing.code){
      updates["bankAccounts/"+bank.code]=savedBank;
     }
    }
    if(chart["2150"]&&(
      chart["2150"].subledgerType!=="financingParty"||
      chart["2150"].isControl!==true||
      chart["2150"].isGroup===true
    )){
     updates["chartOfAccounts/2150/subledgerType"]="financingParty";
     updates["chartOfAccounts/2150/isControl"]=true;
     updates["chartOfAccounts/2150/isGroup"]=false;
     chart["2150"]={...chart["2150"],subledgerType:"financingParty",isControl:true,isGroup:false};
    }
    for(const [accountCode,account] of Object.entries(chart)){
     if(!account||account.isGroup||account.active===false||(account.subledgerType&&account.subledgerType!=="securityDepositParty")||!isRefundableThirdPartyDepositAccount(account))continue;
     if(account.subledgerType!=="securityDepositParty"||account.isControl!==true){
      updates["chartOfAccounts/"+accountCode+"/subledgerType"]="securityDepositParty";
      updates["chartOfAccounts/"+accountCode+"/isControl"]=true;
      chart[accountCode]={...account,subledgerType:"securityDepositParty",isControl:true};
     }
    }
    if(Object.keys(updates).length)await adminPatch(updates);
   }
   if(profile.role==="admin"){
    const defaultWarehouse=(await adminRead("warehouses/default"))||null;
    if(!defaultWarehouse||defaultWarehouse.active===false){
     await adminPatch({"warehouses/default":{...(defaultWarehouse||{}),code:"default",name:txt(defaultWarehouse&&defaultWarehouse.name||"المخزن الافتراضي",180),active:true,isSystem:true,createdAt:defaultWarehouse&&defaultWarehouse.createdAt||Date.now(),createdBy:defaultWarehouse&&defaultWarehouse.createdBy||claims.sub}});
    }
    const balanceAdjustmentDefaults={roundingThreshold:1,partyThreshold:10,roundingDebitAccountCode:"7902",roundingCreditAccountCode:"4302",supplierDebitOffsetAccount:"7901",supplierCreditOffsetAccount:"4301",customerDebitOffsetAccount:"7901",customerCreditOffsetAccount:"4301"};
    if(!(await adminRead("settings/accountReviewSmallBalances")))await adminPatch({"settings/accountReviewSmallBalances":{...balanceAdjustmentDefaults,createdAt:Date.now(),createdBy:claims.sub}});
    const currentTaxCodes=(await adminRead("taxCodes"))||{},taxUpdates={};
    for(const taxCode of DEFAULT_VAT_CODES){if(!currentTaxCodes[taxCode.code])taxUpdates["taxCodes/"+taxCode.code]={...taxCode,active:true,createdAt:Date.now(),createdBy:claims.sub};}
    if(Object.keys(taxUpdates).length)await adminPatch(taxUpdates);
    const accountingStartMonth=await adminRead("settings/accountingStartMonth");
    if(!accountingStartMonth){
     const postedJournals=Object.values((await adminRead("journals"))||{}).filter(j=>j&&j.status==="posted"&&/^\d{4}-\d{2}-\d{2}$/.test(String(j.date||"")));
     // Older installations may hold posted entries only in periods/{YYYY-MM}/entries.
     // Include those periods when initializing the accounting start month.
     const existingPeriodTree=(await adminRead("periods"))||{};
     const legacyPeriodMonths=Object.entries(existingPeriodTree).flatMap(([monthKey,period])=>{
      if(!/^\d{4}-\d{2}$/.test(monthKey)||!period||typeof period!=="object")return [];
      return Object.values(period.entries||{}).some(entry=>entry&&entry.status==="posted")?[monthKey]:[];
     });
     const earliestMonth=[...postedJournals.map(j=>String(j.date).slice(0,7)),...legacyPeriodMonths].sort()[0]||new Date().toISOString().slice(0,7);
     await adminPatch({"settings/accountingStartMonth":earliestMonth});
    }
   }
   const out={chartOfAccounts:chart};for(const k of ["costCenters","items","itemGroups","warehouses","bankAccounts","taxCodes","employeeAdvances","employeeCustodies","settings"])out[k]=(await adminRead(k))||{};
   out.securityDepositParties=(await adminRead("securityDepositParties"))||{};
   // Every project is also a cost center, using the exact project code. Create only missing
   // project-linked centers; never overwrite a manually maintained center with the same code.
   const projectCostCenterUpdates={},projectDirectory=adminReadRoot?(await adminReadRoot("projects"))||{}:{};
   for(const [projectCode,projectRecord] of Object.entries(projectDirectory)){
    if(!projectRecord||typeof projectRecord!=="object")continue;
    const code=id(projectRecord.code||projectCode);
    const projectName=txt(projectRecord.name||projectRecord.projectName||code,180),existingCenter=out.costCenters[code];
    if(!existingCenter){
     const center={code,name:projectName,projectCode:code,isProjectCenter:true,active:true,createdAt:Date.now(),createdBy:claims.sub};
     projectCostCenterUpdates["costCenters/"+code]=center;out.costCenters[code]=center;
    }else if(existingCenter.isProjectCenter===true&&(existingCenter.name!==projectName||existingCenter.projectCode!==code)){
     const center={...existingCenter,code,name:projectName,projectCode:code,updatedAt:Date.now(),updatedBy:claims.sub};
     projectCostCenterUpdates["costCenters/"+code]=center;out.costCenters[code]=center;
    }
   }
   if(Object.keys(projectCostCenterUpdates).length)await adminPatch(projectCostCenterUpdates);
   out.financingParties=(await adminRead("financingParties"))||{};
   const parties=(await adminRead("parties"))||{};
   const crmClients=adminReadRoot?(await adminReadRoot("clients"))||{}:{};
   const crmVendors=adminReadRoot?(await adminReadRoot("vendors"))||{}:{};
   Object.entries(crmClients).forEach(([code,party])=>{if(party&&typeof party==="object")parties[code]={...party,code:party.code||code,partyType:"customer"};});
   Object.entries(crmVendors).forEach(([code,party])=>{if(party&&typeof party==="object")parties[code]={...party,code:party.code||code,partyType:"vendor"};});
   out.parties=parties;
   out.settlementAllocations=hasFinanceArea("partyStatements","view")?(await adminRead("settlementAllocations"))||{}:{};
   out.inventory={balances:(await adminRead("inventory/balances"))||{}};
   return out;
  }
  if(res==="document"){
   const docId=id(url.searchParams.get("id"));
   const savedDocument=await adminRead("documents/"+docId);
   const postedJournal=savedDocument?null:await adminRead("journals/"+docId);
   const item=savedDocument||(postedJournal&&typeof postedJournal==="object"?{...postedJournal,id:postedJournal.id||docId,type:"journal"}:null);
   if(!item)throw new Error("المستند المطلوب غير موجود أو تم نقله من قائمة المراجعة.");
   const activeAssignment=item.status==="assigned"&&item.assignedTo===claims.sub&&item.assignmentId&&await adminRead("assignments/"+claims.sub+"/"+id(item.assignmentId));
   const statementJournalAccess=item.type==="journal"&&(
    hasFinanceArea("partyStatements","view")||hasFinanceArea("reports","view")||hasPermission(profile,"statement","view")
   );
   if(!hasFinanceArea("review","view")&&!hasFinanceArea(documentPermissionArea(item),"view")&&!(item.sourceType==="stockIssue"&&hasFinanceArea("inventory","view"))&&!activeAssignment&&!statementJournalAccess)throw new Error("ليس لديك صلاحية عرض هذا المستند.");
   let sourceDetails=null;
   if(item.type==="journal"&&item.sourceType==="cashCustody"&&item.sourceId&&adminReadRoot){
    const separator=String(item.sourceId).indexOf("--");
    if(separator>0){
     const ownerUid=id(item.sourceId.slice(0,separator)),transactionId=id(item.sourceId.slice(separator+2));
     const transaction=await adminReadRoot("cashCustodies/"+ownerUid+"/transactions/"+transactionId);
     const owner=await adminReadRoot("users/"+ownerUid);
     const projectCode=String(transaction&&transaction.projectCode||item.projectCode||"");
     const project=projectCode?await adminReadRoot("projects/"+id(projectCode)):null;
     if(transaction)sourceDetails={
      kind:"cashCustody",employeeUid:ownerUid,
      employeeName:txt(owner&&(owner.fullName||owner.username||owner.email)||transaction.createdByName||ownerUid,120),
      bookScope:transaction.bookScope==="company"?"company":"personal",
      movementType:txt(transaction.type||"",40),date:txt(transaction.date||item.date||"",20),
      amount:Number(transaction.amount||0),currency:txt(transaction.currency||"EGP",12),
      description:txt(transaction.description||"",1000),reference:txt(transaction.reference||"",160),
      projectCode,projectName:txt(project&&(project.name||project.projectName)||projectCode,180),
      status:txt(transaction.status||"",40),createdByName:txt(transaction.createdByName||"",120),
      counterpartyType:txt(transaction.counterpartyType||"",40),
      counterpartyCode:txt(transaction.counterpartyCode||"",120),
      counterpartyName:txt(transaction.counterpartyName||transaction.counterparty||"",180)
     };
    }
   }

   if(item.type==="journal"&&item.sourceType==="stockIssue"){
    const [allDocuments,allMovements,allBalances,allJournals,allParties]=await Promise.all([adminRead("documents"),adminRead("inventory/movements"),adminRead("inventory/balances"),adminRead("journals"),adminRead("parties")]);
    const vendors=adminReadRoot?(await adminReadRoot("vendors"))||{}:{},docs=allDocuments||{},movementRows=allMovements||{},journals=allJournals||{};
    const trace=inventoryPurchaseTrace(movementRows,docs,journals,allBalances||{}),rawLines=Array.isArray(item.stockIssueChange&&item.stockIssueChange.lines)?item.stockIssueChange.lines:[];
    const sourceLines=rawLines.length?rawLines:(item.lines||[]).filter(line=>line&&line.itemCode&&String(line.accountCode)==="5100"&&Number(line.debit||0)>0).map(line=>({itemCode:line.itemCode,itemName:line.itemName||line.description,warehouseCode:line.warehouseCode||"default",quantity:line.quantity,unitCost:line.unitCost,value:line.debit,description:line.description}));
    const groupedLines=new Map();
    sourceLines.forEach(line=>{const warehouseCode=String(line.warehouseCode||"default"),itemCode=String(line.itemCode||"");if(!itemCode)return;const key=warehouseCode+"|"+itemCode,entry=groupedLines.get(key)||{itemCode,itemName:String(line.itemName||line.description||itemCode),warehouseCode,quantity:0,value:0,description:String(line.description||""),storedAllocations:[]};entry.quantity+=Number(line.quantity||0);entry.value+=Number(line.value||line.cost||0);if(Array.isArray(line.supplierAllocations))entry.storedAllocations.push(...line.supplierAllocations);groupedLines.set(key,entry);});
    const lineAllocations=Array.from(groupedLines.entries()).map(([groupKey,line])=>{
     const traced=trace.issueAllocations[String(item.id)+"|"+groupKey]||[];
     const hasIssueMovement=Object.values(movementRows).some(movement=>movement&&String(movement.stockIssueId||"")===String(item.id)&&String(movement.itemCode||"")===line.itemCode&&String(movement.warehouseCode||"default")===line.warehouseCode&&!movement.cancelledByJournalDeletion&&!movement.cancelledByJournalUnpost&&!movement.reversedByJournalId);
     let allocations=traced.length?traced:(!hasIssueMovement&&item.status!=="posted"?line.storedAllocations:[]);
     let allocatedTraceValue=0;
     allocations=allocations.map((source,index)=>{const purchaseId=String(source.sourcePurchaseInvoiceId||""),purchase=docs[purchaseId]||{},supplierId=String(source.supplierId||purchase.partyId||""),supplier=vendors[supplierId]||(allParties||{})[supplierId]||{},purchaseJournalId=String(source.sourcePurchaseJournalId||purchase.journalId||""),purchaseJournal=journals[purchaseJournalId]||docs[purchaseJournalId]||{},last=index===allocations.length-1,sourceCost=last?Math.max(0,rnd(Number(line.value||0)-allocatedTraceValue)):rnd(Number(line.quantity||0)>0?Number(line.value||0)*(Number(source.quantity||0)/Number(line.quantity||1)):0);allocatedTraceValue+=sourceCost;return {...source,cost:source.cost===undefined?sourceCost:Number(source.cost||0),supplierId,supplierName:String(source.supplierName||purchase.partyName||supplier.name||supplier.vendorName||supplier.partyName||""),supplierTaxRegistrationNumber:String(supplier.taxRegistrationNumber||supplier.taxNumber||supplier.registrationNumber||purchase.partyTaxRegistrationNumber||""),supplierPhone:String(supplier.phone||supplier.mobile||supplier.telephone||""),supplierEmail:String(supplier.email||""),supplierAddress:String(supplier.address||supplier.fullAddress||supplier.addressText||""),sourcePurchaseInvoiceId:purchaseId,sourcePurchaseInvoiceNumber:String(source.sourcePurchaseInvoiceNumber||purchase.number||""),purchaseDate:String(source.purchaseDate||purchase.date||""),sourcePurchaseJournalId:purchaseJournalId,sourcePurchaseJournalNumber:String(source.sourcePurchaseJournalNumber||purchaseJournal.number||purchaseJournal.journalNumber||""),traceStatus:String(source.traceStatus||(purchaseId?"linked":"unlinked"))};});
     if(!allocations.length)allocations=[{quantity:line.quantity,unitCost:line.unitCost,cost:line.value,supplierId:"",supplierName:"مصدر غير محدد من حركات المخزون",sourcePurchaseInvoiceId:"",sourcePurchaseInvoiceNumber:"",sourcePurchaseJournalId:"",sourcePurchaseJournalNumber:"",traceStatus:"unlinked",description:"لا توجد حركة شراء تاريخية مرتبطة يمكن الاعتماد عليها"}];
     return {...line,quantity:Number(line.quantity||0),value:Number(line.value||0),unitCost:Number(line.quantity||0)>0?Number(line.value||0)/Number(line.quantity||0):Number(line.unitCost||0),stockLotAllocations:allocations};
    });
    const projectCode=String(item.stockIssueChange&&item.stockIssueChange.projectCode||item.projectCode||""),project=projectCode&&adminReadRoot?await adminReadRoot("projects/"+id(projectCode)):null,sourceSalesJournalId=String(item.stockIssueChange&&item.stockIssueChange.sourceSalesJournalId||""),sourceSalesJournal=sourceSalesJournalId?(journals[sourceSalesJournalId]||docs[sourceSalesJournalId]||{}):{};
    sourceDetails={kind:"stockIssue",scope:String(item.stockIssueChange&&item.stockIssueChange.scope||""),projectCode,projectName:String(item.stockIssueChange&&item.stockIssueChange.projectName||project&&(project.name||project.projectName)||projectCode||""),issueNumber:String(item.number||item.journalNumber||item.id),issueDate:String(item.date||""),sourceSalesJournalId,sourceSalesJournalNumber:String(sourceSalesJournal.number||""),lineAllocations,traceNote:"تم تحديد مصدر الكميات من حركات الشراء والصرف الفعلية. أي كمية لا تتوفر لها فاتورة شراء موثقة تظهر كمصدر غير محدد ولا تُنسب إلى مورد بالتخمين."};
   }

   if(item.type==="journal"&&["salesInvoiceCogs","salesInvoiceCogsReversal"].includes(String(item.sourceType||""))&&item.sourceId){
    const invoice=await adminRead("documents/"+id(item.sourceId)),projectCode=String(invoice&&invoice.projectCode||item.projectCode||""),project=projectCode&&adminReadRoot?await adminReadRoot("projects/"+id(projectCode)):null;
    sourceDetails={
     kind:"salesInvoiceCogs",invoiceId:id(item.sourceId),invoiceNumber:txt(invoice&&invoice.number||item.reference||"",120),
     invoiceDate:txt(invoice&&invoice.date||"",10),customerId:txt(invoice&&invoice.partyId||"",120),customerName:txt(invoice&&invoice.partyName||"",180),
     projectCode,projectName:txt(project&&(project.name||project.projectName)||projectCode,180),
     salesJournalId:txt(invoice&&invoice.journalId||item.relatedJournalId||"",120),salesJournalNumber:txt(invoice&&invoice.journalNumber||"",120),
     reversalJournalId:txt(invoice&&invoice.cogsReversalJournalId||"",120),
     lineAllocations:(item.lines||[]).filter(line=>line&&line.accountCode==="5100"&&line.itemCode).map(line=>({
      itemCode:txt(line.itemCode||"",120),description:txt(line.description||"",250),quantity:Number(line.quantity||0),unitCost:Number(line.unitCost||0),cost:Number(line.debit||0),
      supplierId:txt(line.supplierId||"",120),supplierName:txt(line.supplierName||"",180),
      sourcePurchaseInvoiceId:txt(line.sourcePurchaseInvoiceId||"",120),sourcePurchaseInvoiceNumber:txt(line.sourcePurchaseInvoiceNumber||"",120),
      sourcePurchaseJournalId:txt(line.stockLotAllocations&&line.stockLotAllocations[0]&&line.stockLotAllocations[0].sourcePurchaseJournalId||"",120),
      stockLotAllocations:Array.isArray(line.stockLotAllocations)?line.stockLotAllocations:[]
     }))
    };
   }
   return {item,sourceDetails};
  }
  if(res==="review"){
   requireFinanceArea("review","view");
   const queue=(await adminRead("reviewQueue"))||{},documents=(await adminRead("documents"))||{},items={},updates={};
   Object.entries(queue).forEach(([key,record])=>{
    if(!record||typeof record!=="object")return;
    const document=documents[key]||{},isJournal=document.type==="journal"||record.type==="journal";
    const lines=Array.isArray(document.lines)?document.lines:[];
    const lineDebit=lines.reduce((sum,line)=>sum+Number(line&&line.debit||0),0);
    const amount=Number(document.total||document.amount||(document.balance&&document.balance.debit)||record.total||record.amount||lineDebit||0);
    const number=isJournal?(document.number||record.number||journalNumberFor(document.date||record.date,document.id||record.id||key)):(document.number||record.number||"");
    const title=isJournal&&(!record.title||record.title===key||record.title===record.id)?"قيد رقم "+number:(document.title||record.title||number||key);
    items[key]={
     ...record,
     id:document.id||record.id||key,documentId:document.id||record.documentId||key,
     type:document.type||record.type,invoiceType:document.invoiceType||record.invoiceType||"",
     movementType:document.movementType||record.movementType||"",
     number,title,date:document.date||record.date||"",
     description:document.description||record.description||"",
     reference:document.reference||record.reference||"",
     currency:document.currency||record.currency||"EGP",
     partyName:document.partyName||record.partyName||"",
     projectCode:document.projectCode||record.projectCode||"",
     projectName:document.projectName||record.projectName||"",
     analyticParties:Array.from(new Set(lines.map(line=>line&&(line.partyName||line.analyticPartyName||line.partyId)).filter(Boolean))),
     lineCount:lines.length||Number(record.lineCount||0),
     sourceType:document.sourceType||record.sourceType||"",
     total:Number.isFinite(amount)?amount:0,
     createdAt:document.createdAt||record.createdAt||0,
     createdBy:document.createdBy||record.createdBy||"",
     createdByName:document.createdByName||record.createdByName||"",
     status:document.status||record.status,
     errors:Array.isArray(document.errors)?document.errors:(record.errors||[]),
     warnings:Array.isArray(document.warnings)?document.warnings:(record.warnings||[]),
     duplicateOf:document.duplicateOf||record.duplicateOf||"",
     attachmentUploadStatus:document.attachmentUploadStatus||record.attachmentUploadStatus||"",
     attachmentFileName:document.attachmentFileName||record.attachmentFileName||"",
     attachmentUploadError:document.attachmentUploadError||record.attachmentUploadError||""
    };
    if(isJournal&&document.type==="journal"&&!document.number)updates["documents/"+key+"/number"]=number;
    if(isJournal&&record.number!==number)updates["reviewQueue/"+key+"/number"]=number;
    if(isJournal&&record.title!==title)updates["reviewQueue/"+key+"/title"]=title;
   });
   if(Object.keys(updates).length)await adminPatch(updates);
   return {items};
  }
  if(res==="journals"){
    if(!hasFinanceArea("journal","view")&&!hasFinanceArea("reports","view")&&!hasFinanceArea("partyStatements","view"))throw new Error("ليس لديك صلاحية عرض القيود المرحلة للمراجعة.");
    const source=(await adminRead("journals"))||{},documents=(await adminRead("documents"))||{},items={},updates={};
    Object.entries(source).forEach(([key,value])=>{
     if(!value||typeof value!=="object")return;
     const journalId=String(value.id||key),number=value.number||journalNumberFor(value.date,journalId),journal=value.number?value:{...value,number};
     items[key]=journal;
     if(!value.number){
      updates["journals/"+key+"/number"]=number;
      if(journal.status==="posted"&&/^\d{4}-\d{2}-\d{2}$/.test(String(journal.date||""))){
       const journalMonth=month(journal.date);
       updates["periods/"+journalMonth+"/entries/"+journalId]=journal;
       (journal.lines||[]).forEach((line,index)=>{
        const suffix=journalId+"_"+(index+1);
        if(line.accountCode)updates["ledger/"+line.accountCode+"/"+journalMonth+"/"+suffix+"/journalNumber"]=number;
        if(line.partyType&&line.partyId)updates["partyLedger/"+line.partyType+"/"+line.partyId+"/"+journalMonth+"/"+suffix+"/journalNumber"]=number;
        if(line.costCenterId)updates["costLedger/"+line.costCenterId+"/"+journalMonth+"/"+suffix+"/journalNumber"]=number;
       });
      }
      if(documents[journalId])updates["documents/"+journalId+"/number"]=number;
      if(journal.sourceId&&documents[journal.sourceId])updates["documents/"+journal.sourceId+"/journalNumber"]=number;
     }
    });
    Object.entries(documents).forEach(([key,value])=>{
     if(!value||value.type!=="journal"||value.number)return;
     const linked=items[String(value.journalId||key)],number=linked&&linked.number||journalNumberFor(value.date,value.id||key);
     updates["documents/"+key+"/number"]=number;
     updates["reviewQueue/"+key+"/number"]=number;
    });
    if(Object.keys(updates).length)await adminPatch(updates);
    return {items};
   }
  if(res==="cashStatement"){
   requireFinanceArea("cash","view");
   const accountCode=id(url.searchParams.get("accountCode")||"1110"),chart=(await adminRead("chartOfAccounts"))||{},account=chart[accountCode];
   if(!account||account.active===false||account.isGroup||account.type!=="asset"||!(account.isCash===true||accountCode==="1110"||/خزين|نقدية|cash/i.test(String(account.name||""))))throw new Error("اختر حساب خزينة نشطًا لعرض كشف حركاته.");
   const [accountLedger,journals,documents,periods,partyDirectory,clientDirectory,vendorDirectory]=await Promise.all([
    adminRead("ledger/"+accountCode),adminRead("journals"),adminRead("documents"),adminRead("periods"),
    adminRead("parties"),adminReadRoot?adminReadRoot("clients"):null,adminReadRoot?adminReadRoot("vendors"):null
   ]);
   const journalMap=journals||{},documentMap=documents||{},itemsByJournal=new Map(),postedJournalMap=new Map();
   Object.entries(journalMap).forEach(([key,journal])=>{if(journal&&journal.status==="posted"){const journalId=String(journal.id||key);postedJournalMap.set(journalId,{...journal,id:journalId});}});
   Object.entries(periods||{}).forEach(([periodKey,periodRecord])=>Object.entries(periodRecord&&periodRecord.entries||{}).forEach(([key,journal])=>{
    if(!journal||journal.status!=="posted")return;const journalId=String(journal.id||key);if(!postedJournalMap.has(journalId))postedJournalMap.set(journalId,{...journal,id:journalId});
   }));
   Object.entries(accountLedger||{}).forEach(([monthKey,periodRows])=>Object.entries(periodRows||{}).forEach(([lineKey,line])=>{
    if(!line||!line.journalId)return;
    const journalId=String(line.journalId),journal=journalMap[journalId]||null;
    if(journal&&journal.status!=="posted")return;
    const sourceId=String(line.sourceId||journal&&journal.sourceId||""),sourceDoc=sourceId&&documentMap[sourceId]||documentMap[journalId]||null;
    const doc=sourceDoc||{id:journalId,type:"journal",date:line.date||journal&&journal.date||"",documentNumber:line.journalNumber||journal&&journal.number||journalId,reference:line.reference||journal&&journal.reference||"",description:line.description||journal&&journal.description||"قيد يومية",movementType:"journal",status:"posted",partyName:"",employeeName:"",linkedInvoiceNumber:""};
    const current=itemsByJournal.get(journalId)||{doc,journalId,journal:journal||null,debit:0,credit:0,pending:false,direction:"out"};
    current.debit+=Number(line.debit||0);current.credit+=Number(line.credit||0);
    if(!current.journal)current.journal=journal;
    if(!current.doc||current.doc.type==="journal"&&sourceDoc)current.doc=doc;
    current.direction=current.debit>=current.credit?"in":"out";
    itemsByJournal.set(journalId,current);
   }));
   const partyLabel=(type,partyId,line)=>{
    if(line&&(line.partyName||line.analyticPartyName))return String(line.partyName||line.analyticPartyName);
    const directory=(partyDirectory||{})[partyId]||(type==="customer"?(clientDirectory||{})[partyId]:(vendorDirectory||{})[partyId])||{};
    return String(directory.name||directory.customerName||directory.supplierName||directory.vendorName||directory.companyName||partyId||"");
   };
   postedJournalMap.forEach((journal,journalId)=>{
    const lines=Array.isArray(journal.lines)?journal.lines:[],cashLines=lines.filter(line=>String(line.accountCode||"")===accountCode);
    if(!cashLines.length)return;
    const sourceId=String(journal.sourceId||""),sourceDoc=sourceId&&documentMap[sourceId]||documentMap[journalId]||null;
    const analyticLines=lines.filter(line=>String(line.accountCode||"")!==accountCode&&line.partyId&&line.partyType);
    const analyticByKey=new Map();
    analyticLines.forEach(line=>{const key=String(line.partyType)+"|"+String(line.partyId);if(!analyticByKey.has(key))analyticByKey.set(key,{type:String(line.partyType),id:String(line.partyId),name:partyLabel(String(line.partyType),String(line.partyId),line)});});
    const analyticParties=Array.from(analyticByKey.values());
    const analyticPartyName=analyticParties.map(item=>item.name).filter(Boolean).join("، ");
    const analyticPartyType=analyticParties.map(item=>item.type).filter(Boolean).join("، ");
    const analyticPartyId=analyticParties.map(item=>item.id).filter(Boolean).join("، ");
    const doc=sourceDoc?{...sourceDoc,analyticPartyName:sourceDoc.analyticPartyName||analyticPartyName,analyticPartyType:sourceDoc.analyticPartyType||analyticPartyType,analyticPartyId:sourceDoc.analyticPartyId||analyticPartyId}:{id:journalId,type:"journal",date:journal.date||"",documentNumber:journal.number||journal.journalNumber||journalId,reference:journal.reference||"",description:journal.description||"قيد يومية",movementType:"journal",status:"posted",partyName:"",employeeName:"",linkedInvoiceNumber:"",analyticPartyName,analyticPartyType,analyticPartyId};
    const debit=rnd(cashLines.reduce((sum,line)=>sum+Number(line.debit||0),0)),credit=rnd(cashLines.reduce((sum,line)=>sum+Number(line.credit||0),0));
    const existing=itemsByJournal.get(journalId);
    if(existing){existing.doc=doc;existing.journal=journal;existing.debit=debit;existing.credit=credit;existing.pending=false;existing.direction=debit>=credit?"in":"out";}
    else itemsByJournal.set(journalId,{doc,journalId,journal,debit,credit,pending:false,direction:debit>=credit?"in":"out"});
   });
   const cashIncoming=["customer_receipt","supplier_refund","other_receipt","vat_refund","bank_to_cash","employee_custody_return","employee_advance_recovery"];
   const cashPendingStatuses=["pending_review","duplicate_review","needs_correction","draft","assigned"];
   Object.entries(documentMap).forEach(([documentId,doc])=>{
    if(!doc||doc.type!=="cash"||String(doc.cashAccountCode||"1110")!==accountCode)return;
    const status=String(doc.status||""),pending=cashPendingStatuses.includes(status);
    if(!pending&&status!=="posted")return;
    const linkedJournal=doc.journalId&&journalMap[String(doc.journalId)]||Object.values(journalMap).find(journal=>journal&&journal.sourceType==="cash"&&String(journal.sourceId||"")===String(documentId))||null;
    const journalId=String(doc.journalId||linkedJournal&&linkedJournal.id||""),key=journalId||String(documentId);
    const existing=itemsByJournal.get(key);
    if(existing){existing.doc=doc;existing.journal=linkedJournal||existing.journal;existing.journalId=journalId;existing.pending=false;return;}
    const incoming=cashIncoming.includes(doc.movementType)||(doc.movementType==="other"&&doc.cashDirection==="in"),amount=Number(doc.amount||0),lines=Array.isArray(linkedJournal&&linkedJournal.lines)?linkedJournal.lines:Array.isArray(doc.journalLines)?doc.journalLines:[];
    let debit=lines.filter(line=>String(line.accountCode||"")===accountCode).reduce((sum,line)=>sum+Number(line.debit||0),0);
    let credit=lines.filter(line=>String(line.accountCode||"")===accountCode).reduce((sum,line)=>sum+Number(line.credit||0),0);
    if(!debit&&!credit){if(incoming)debit=amount;else credit=amount;}
    itemsByJournal.set(key,{doc,journalId,journal:linkedJournal,debit,credit,pending,direction:debit>=credit?"in":"out"});
   });
   const items=Array.from(itemsByJournal.values()).sort((left,right)=>String(left.doc.date||"").localeCompare(String(right.doc.date||""))||Number(left.doc.createdAt||0)-Number(right.doc.createdAt||0)||String(left.journalId||left.doc.id).localeCompare(String(right.journalId||right.doc.id)));
   return {accountCode,accountName:account.name,items};
  }
  if(res==="document"){
   if(hasFinanceArea("review","view"))requireFinanceArea("review","view");
   else if(hasFinanceArea("journal","view"))requireFinanceArea("journal","view");
   else if(hasFinanceArea("inventory","view"))requireFinanceArea("inventory","view");
   else requireFinanceArea("invoices","view");
   const sourceId=txt(url.searchParams.get("id")||"",120);
   if(!sourceId)throw new Error("معرّف المستند الأصلي غير محدد.");
   const original=(await adminRead("documents/"+id(sourceId)))||null;
   if(!original||!["invoice","stockIssue"].includes(String(original.type||"")))throw new Error("المستند الأصلي المرتبط غير موجود أو لم يعد متاحًا.");
   return {item:original};
  }
  if(res==="documents"){
   const allowed=["invoices","journal","cash","bank","inventory"].filter(area=>hasFinanceArea(area,"view"));
   if(hasFinanceArea("reports","view")||hasFinanceArea("review","view")||hasFinanceArea("partyStatements","view"))allowed.push("invoices","journal","cash","bank","inventory");
   if(!allowed.length)throw new Error("ليس لديك صلاحية عرض مستندات الوحدة المالية.");
   const source=(await adminRead("documents"))||{},items={};
   Object.entries(source).forEach(([key,document])=>{if(allowed.includes(documentPermissionArea(document)))items[key]=document;});
   return {items};
  }
  if(res==="inventory"){if(!hasFinanceArea("inventory","view")&&!hasFinanceArea("review","view")&&!hasFinanceArea("journal","view"))throw new Error("ليس لديك صلاحية عرض أرصدة المخزون.");return {items:(await adminRead("inventory"))||{}};}
  if(res==="inventoryReconciliation"){
   if(!hasFinanceArea("inventory","view")&&!hasFinanceArea("reports","view")&&!hasFinanceArea("journal","view"))throw new Error("ليس لديك صلاحية مطابقة أرصدة المخزون.");
   const [balances,movements,journals,documents]=await Promise.all([
    adminRead("inventory/balances"),adminRead("inventory/movements"),adminRead("journals"),adminRead("documents")
   ]);
   return {report:buildInventoryReconciliationReport(balances||{},movements||{},journals||{},documents||{})};
  }
  if(res==="projects"){requireFinanceArea("inventory","view");return {items:adminReadRoot?(await adminReadRoot("projects"))||{}:{}};}
  if(res==="tax"){requireFinanceArea("tax","view");return {items:(await adminRead("tax"))||{}};}
  if(res==="audit"){requireFinanceArea("reports","view");return {items:(await adminRead("audit"))||{}};}
  if(["bank","bankImport","bankImports","bankStatement","bankStatements"].includes(res)){
   requireFinanceArea("bank","view");
   const imports=(await adminRead("bankImports"))||{},documents=(await adminRead("documents"))||{};
   const lines=Object.values(documents).filter(document=>document&&document.type==="bankLine"&&document.importId);
   return {items:imports,accounts:(await adminRead("bankAccounts"))||{},lines};
  }
  if(res==="openingBalancesDraft"){
   requireFinanceArea("journal","view");
   const ownerUid=String(claims.sub||"").trim(),ownerKey=ownerUid.replace(/[^A-Za-z0-9_-]/g,"");
   const draft=ownerKey?(await adminRead("openingBalancesDrafts/"+ownerKey))||null:null;
   return {draft:draft&&String(draft.ownerUid||"")===ownerUid?draft:null};
  }
  if(res==="dueCollections"){
   requireFinanceArea("accounts","view");
   const [journals,chart,actions]=await Promise.all([adminRead("journals"),adminRead("chartOfAccounts"),adminRead("dueCollectionActions")]);
   const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
   return {items:buildFinancialDueCollections(journals||{},chart||{},today,actions||{})};
  }
  if(res==="settlements"){requireFinanceArea("partyStatements","view");return {items:(await adminRead("settlementAllocations"))||{}};}
  if(res==="accountReviews"){requireFinanceArea("reports","view");return {items:(await adminRead("accountReviewDecisions"))||{}};}
  if(res==="accountReviewSettings"){
   requireFinanceArea("reports","view");
   const chart=(await adminRead("chartOfAccounts"))||{};
   const configured=(await adminRead("settings/accountReviewSmallBalances"))||{roundingThreshold:1,partyThreshold:10,roundingDebitAccountCode:"7902",roundingCreditAccountCode:"4302",supplierDebitOffsetAccount:"7901",supplierCreditOffsetAccount:"4301",customerDebitOffsetAccount:"7901",customerCreditOffsetAccount:"4301"};
   const validOffset=(code,type)=>{
    const account=chart[String(code||"")];
    return Boolean(account&&!account.isGroup&&account.active!==false&&!account.isControl&&!account.subledgerType&&account.type===type);
   };
   const item={
    ...configured,
    roundingDebitAccountCode:validOffset(configured.roundingDebitAccountCode,"expense")?String(configured.roundingDebitAccountCode):"",
    roundingCreditAccountCode:validOffset(configured.roundingCreditAccountCode,"revenue")?String(configured.roundingCreditAccountCode):"",
    supplierDebitOffsetAccount:validOffset(configured.supplierDebitOffsetAccount,"expense")?String(configured.supplierDebitOffsetAccount):"",
    supplierCreditOffsetAccount:validOffset(configured.supplierCreditOffsetAccount,"revenue")?String(configured.supplierCreditOffsetAccount):"",
    customerDebitOffsetAccount:validOffset(configured.customerDebitOffsetAccount,"expense")?String(configured.customerDebitOffsetAccount):"",
    customerCreditOffsetAccount:validOffset(configured.customerCreditOffsetAccount,"revenue")?String(configured.customerCreditOffsetAccount):""
   };
   return {item};
  }
  if(res==="accountReviewFindingDecisions"){requireFinanceArea("reports","view");return {items:(await adminRead("accountReviewFindingDecisions"))||{}};}
  if(res==="periods"){if(!hasFinanceArea("reports","view")&&!hasFinanceArea("overview","view")&&!hasFinanceArea("centers","view")&&!hasFinanceArea("tax","view")&&!hasFinanceArea("partyStatements","view"))throw new Error("ليس لديك صلاحية عرض التقارير المالية.");
   const from=txt(url.searchParams.get("from")||new Date().toISOString().slice(0,7),7),to=txt(url.searchParams.get("to")||from,7);
   if(!/^\d{4}-\d{2}$/.test(from)||!/^\d{4}-\d{2}$/.test(to))throw new Error("Invalid financial period.");
   const configuredStart=String(await adminRead("settings/accountingStartMonth")||"");
   const sourceJournals=(await adminRead("journals"))||{};
   const postedJournalMonths=Object.entries(sourceJournals).filter(([key,value])=>{
    const valueDate=String(value&&value.date||"");
    return value&&typeof value==="object"&&value.status==="posted"&&valueDate.length===10&&valueDate[4]==="-"&&valueDate[7]==="-"&&Number.isFinite(Date.parse(valueDate+"T00:00:00Z"));
   }).map(([key,value])=>month(value.date));
   const earliestPostedMonth=postedJournalMonths.filter(value=>value<=to).sort()[0]||"";
   const configuredMonth=configuredStart.length===7&&configuredStart[4]==="-"?configuredStart:"";
   const balanceFrom=[configuredMonth,earliestPostedMonth,from].filter(Boolean).sort()[0]||from;
   if(!/^\d{4}-\d{2}$/.test(balanceFrom))throw new Error("تاريخ بداية الدفاتر المحاسبية غير مضبوط. راجع إعدادات النظام المالي.");
   const startDate=new Date(balanceFrom+"-01T00:00:00Z"),fromDate=new Date(from+"-01T00:00:00Z"),toDate=new Date(to+"-01T00:00:00Z");
   const diff=(toDate.getUTCFullYear()-startDate.getUTCFullYear())*12+toDate.getUTCMonth()-startDate.getUTCMonth();
   const periodDiff=(toDate.getUTCFullYear()-fromDate.getUTCFullYear())*12+toDate.getUTCMonth()-fromDate.getUTCMonth();
   if(diff<0||periodDiff<0||diff>120||periodDiff>24)throw new Error("مدى التقرير غير صحيح. الحد الأقصى 24 شهرًا لحركة الفترة و120 شهرًا للأرصدة التراكمية.");

   // journals is the authoritative posting record. Period, GL, party and cost-center
   // trees are derived indexes and may be incomplete for older posted entries.
   const canonicalByMonth=new Map();
   Object.entries(sourceJournals).forEach(([key,value])=>{
    if(!value||typeof value!=="object"||value.status!=="posted"||!/^\d{4}-\d{2}-\d{2}$/.test(String(value.date||"")))return;
    const journalId=String(value.id||key),monthKey=month(value.date);
    if(monthKey<balanceFrom||monthKey>to)return;
    const number=value.number||journalNumberFor(value.date,journalId);
    if(!canonicalByMonth.has(monthKey))canonicalByMonth.set(monthKey,new Map());
    canonicalByMonth.get(monthKey).set(journalId,{key:journalId,journal:{...value,id:journalId,number}});
   });

   const months=[],entries={},balanceEntries={},repairUpdates={};
   for(let i=0;i<=diff;i++){
    const d=new Date(Date.UTC(startDate.getUTCFullYear(),startDate.getUTCMonth()+i,1)),m=d.toISOString().slice(0,7);
    const stored=(await adminRead("periods/"+m+"/entries"))||{},merged=new Map();
    Object.entries(stored).forEach(([key,value])=>{
     const entryPath="periods/"+m+"/entries/"+key;
     if(!value||typeof value!=="object"||value.status!=="posted"||!/^\d{4}-\d{2}-\d{2}$/.test(String(value.date||"")))return;
     const journalId=String(value.id||key);
     if(month(value.date)!==m){repairUpdates[entryPath]=null;return;}
     const previous=merged.get(journalId);
     if(previous&&previous.key!==key)repairUpdates["periods/"+m+"/entries/"+previous.key]=null;
     const number=value.number||journalNumberFor(value.date,journalId);
     merged.set(journalId,{key,journal:{...value,id:journalId,number}});
    });
    (canonicalByMonth.get(m)||new Map()).forEach((entry,journalId)=>{
     const previous=merged.get(journalId);
     merged.set(journalId,{key:previous&&previous.key||journalId,journal:entry.journal});
    });

    const monthly={};
    merged.forEach(({key,journal},journalId)=>{
     // Preserve the old entry key in the response for compatibility, but store a
     // single canonical journal ID in Firebase to prevent duplicates on later reads.
     monthly[key||journalId]=journal;
     if(key&&key!==journalId)repairUpdates["periods/"+m+"/entries/"+key]=null;
     // Rebuild the journal, GL, party, cost-center, period and source-lock indexes
     // idempotently from the posted journal record.
     Object.assign(repairUpdates,journalUpdates(journal));
    });
    if(m>=from&&m<=to){months.push(m);entries[m]=monthly;}
    balanceEntries[m]=monthly;
   }
   if(Object.keys(repairUpdates).length)await adminPatch(repairUpdates);
   return {months,entries,balanceEntries,accountingStartMonth:balanceFrom};
  }
  if(res==="partnerCurrentAccounts"){
   requireFinanceArea("partyStatements","view");
   const userDirectory=adminReadRoot?(await adminReadRoot("users"))||{}:{};
   const results=[];
   for(const config of PARTNER_CURRENT_ACCOUNT_CONFIG){
    const normalize=value=>String(value||"").trim().toLowerCase().replace(/\s+/g," ");
    const target=normalize(config.username),targetEmail=normalize(config.email);
    const matched=Object.entries(userDirectory).find(([uidValue,user])=>{
     if(!user||typeof user!=="object")return false;
     if(targetEmail)return normalize(user.email)===targetEmail;
     const candidates=[user.username,user.fullName,String(user.email||"").split("@")[0]];
     return candidates.some(value=>normalize(value)===target);
    });
    const partnerUid=matched?matched[0]:"";
    if(profile.role!=="admin"&&partnerUid!==claims.sub)continue;
    const partnerProfile=matched?matched[1]:null;
    const ledger=partnerUid?await readAnalyticPartyLedger("partnerCurrentAccount",partnerUid):{};
    const custodyRows=partnerUid&&adminReadRoot?(await adminReadRoot("cashCustodies/"+id(partnerUid)+"/transactions"))||{}:{};
    const transactions=Object.entries(custodyRows).filter(([,item])=>item&&String(item.bookScope||"personal")==="personal"&&item.pairRole!=="counterparty"&&item.partnerCurrentAccountTransfer&&item.partnerCurrentAccountTransfer.active===true).map(([transactionId,item])=>({id:item.id||transactionId,...item})).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||Number(b.createdAt||0)-Number(a.createdAt||0));
    const entries=[];
    Object.values(ledger).forEach(periodRows=>Object.values(periodRows||{}).forEach(entry=>{if(entry)entries.push(entry);}));
    entries.sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||String(a.journalId||"").localeCompare(String(b.journalId||"")));
    results.push({uid:partnerUid,username:partnerProfile&&partnerProfile.username||config.username,partnerName:config.partnerName,accountCode:config.code,accountName:config.name,linked:Boolean(partnerUid),active:partnerProfile&&["active","نشط","مفعل","enabled"].includes(String(partnerProfile.status||"").toLowerCase()),transactions,entries});
   }
   return {items:results};
  }
  if(res==="party"){
   if(!hasFinanceArea("partyStatements","view")&&!hasPermission(profile,"statement","view")&&!hasFinanceArea("reports","view"))throw new Error("ليس لديك صلاحية عرض كشوف حسابات العملاء والموردين.");
   const requested=txt(url.searchParams.get("type")||"customer",32);
   const allowed=["customer","vendor","employeeCustody","employeeAdvance","partnerCurrentAccount","financingParty","securityDepositParty"];
   if(!allowed.includes(requested))throw new Error("Invalid analytic party type.");
   const partyId=id(url.searchParams.get("id"));
   return {entries:await readAnalyticPartyLedger(requested,partyId)};
  }
  if(res==="assignments"){
   requireFinanceArea("assignments","view");
   const assigned=(await adminRead("assignments/"+claims.sub))||{};
   const sent=(await adminRead("sentAssignments/"+claims.sub))||{};
   const toInvoiceSummary=invoice=>invoice?{...invoice,lines:Array.isArray(invoice.lines)?invoice.lines.map(line=>({...line})):[],attachments:invoice.attachments||{}}:null;
   const output=[];
   for(const [assignmentId,record] of Object.entries(assigned)){
    if(!record||record.assigneeUid!==claims.sub||record.status!=="open")continue;
    const invoice=await adminRead("documents/"+id(record.invoiceId));
    if(!invoice||invoice.type!=="invoice"||invoice.assignedTo!==claims.sub||invoice.status!=="assigned")continue;
    output.push({...record,id:assignmentId,invoice:toInvoiceSummary(invoice)});
   }
   const sentOutput=[];
   for(const [assignmentId,record] of Object.entries(sent)){
    if(!record||record.deletedAt)continue;
    const invoice=await adminRead("documents/"+id(record.invoiceId));
    if(!invoice||invoice.type!=="invoice")continue;
    sentOutput.push({...record,id:assignmentId,invoice:toInvoiceSummary(invoice)});
   }
   sentOutput.sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
   return {items:output,sentItems:sentOutput};
  }
  if(res==="closedYears"){
   const closed=(await adminRead("closedYears"))||{};
   const years=Object.keys(closed).filter(key=>closed[key]&&closed[key].journalId).map(key=>({year:String(key),closedAt:Number(closed[key].closedAt||0),journalId:String(closed[key].journalId||""),journalNumber:String(closed[key].journalNumber||""),retainedEarningsCode:String(closed[key].retainedEarningsCode||""),netIncome:Number(closed[key].netIncome||0)})).sort((a,b)=>a.year.localeCompare(b.year));
   return {years:years};
  }
  throw new Error("Unknown financial data resource: "+res+".");
 }
 if(request.method!=="POST")throw new Error("Method not allowed.");const action=txt(body.action,80),now=Date.now();
 const dueCollectionToday=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const loadDueCollectionRow=async collectionKey=>{
  const [journals,chart,actions]=await Promise.all([adminRead("journals"),adminRead("chartOfAccounts"),adminRead("dueCollectionActions")]);
  const key=id(collectionKey),items=buildFinancialDueCollections(journals||{},chart||{},dueCollectionToday(),actions||{});
  const item=items.find(row=>row.dueCollectionKey===key);
  if(!item)throw new Error("بند الاستحقاق لم يعد مفتوحًا أو تم حذفه/تسويته بالفعل.");
  return {key,item,journals:journals||{},chart:chart||{},actions:actions||{}};
 };
 if(action==="updateDueCollection"){
  requireFinanceArea("accounts","edit");
  const {key,item,actions}=await loadDueCollectionRow(body.dueCollectionKey||"");
  const previous=actions[key]&&typeof actions[key]==="object"?actions[key]:{};
  if(previous.settlementJournalId||["pending_review","needs_correction","completed"].includes(String(previous.status||"")))throw new Error("لا يمكن تعديل بند له قيد تحصيل/سداد قائم؛ افتح القيد المرتبط أو انتظر نتيجة المراجعة.");
  const dueDate=date(body.dueDate);
  const description=txt(body.description===undefined?item.description:body.description,250);
  const reference=txt(body.reference===undefined?item.reference:body.reference,120);
  const checkNumber=txt(body.checkNumber===undefined?item.checkNumber:body.checkNumber,120);
  if(!description)throw new Error("اكتب بيان الاستحقاق.");
  const next={...previous,id:key,journalId:item.journalId,lineNo:item.lineNo,status:"open",dueDate,description,reference,checkNumber,updatedAt:now,updatedBy:claims.sub};
  const updates={};updates["dueCollectionActions/"+key]=next;
  updates["audit/"+uid("AUD")]={action:"update_due_collection",dueCollectionKey:key,journalId:item.journalId,lineNo:item.lineNo,dueDate,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,item:{...item,dueDate,description,reference,checkNumber}};
 }
 if(action==="deleteDueCollection"){
  requireFinanceArea("accounts","edit");
  const {key,item,actions}=await loadDueCollectionRow(body.dueCollectionKey||"");
  const previous=actions[key]&&typeof actions[key]==="object"?actions[key]:{};
  if(previous.settlementJournalId||["pending_review","needs_correction","completed"].includes(String(previous.status||"")))throw new Error("لا يمكن حذف بند له قيد تحصيل/سداد قائم؛ راجع القيد المرتبط أولًا.");
  const next={...previous,id:key,journalId:item.journalId,lineNo:item.lineNo,status:"deleted",deletedAt:now,deletedBy:claims.sub,deletedBecauseJournalId:"",deletedSettlementJournalId:"",updatedAt:now,updatedBy:claims.sub};
  const updates={};updates["dueCollectionActions/"+key]=next;
  updates["audit/"+uid("AUD")]={action:"delete_due_collection",dueCollectionKey:key,journalId:item.journalId,lineNo:item.lineNo,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,deleted:true,dueCollectionKey:key};
 }
 if(action==="settleDueCollection"){
  requireFinanceArea("accounts","edit");
  requireFinanceArea("journal","add");
  const collectionKey=id(body.dueCollectionKey||"");
  const savedAction=(await adminRead("dueCollectionActions/"+collectionKey))||{};
  const existingAction=savedAction.status==="deleted"&&savedAction.deletedBecauseJournalId
   ?{...savedAction,settlementJournalId:"",lastSettlementJournalId:String(savedAction.lastSettlementJournalId||savedAction.deletedBecauseJournalId),lastSettlementStatus:"deleted"}
   :savedAction;
  if(existingAction.settlementJournalId){
   const linkedId=id(existingAction.settlementJournalId),linked=(await adminRead("documents/"+linkedId))||(await adminRead("journals/"+linkedId));
   if(!linked)throw new Error("تم تسجيل رقم قيد لبند الاستحقاق لكن القيد غير موجود؛ أوقف الإجراء وراجع سجل النظام لمنع التكرار.");
   if(linked.status==="posted"){
    if(existingAction.status!=="completed")await adminPatch({["dueCollectionActions/"+collectionKey]:{...existingAction,status:"completed",completedAt:now,completedBy:claims.sub}});
    return {success:true,created:false,alreadyExists:true,completed:true,id:linkedId,number:linked.number,status:"posted"};
   }
   if(["pending_review","needs_correction"].includes(String(linked.status||""))){
    return {success:true,created:false,alreadyExists:true,completed:false,id:linkedId,number:linked.number,status:linked.status};
   }
   if(linked.status!=="rejected")throw new Error("يوجد قيد مرتبط بحالة "+String(linked.status||"غير معروفة")+"؛ لا يمكن إنشاء قيد آخر قبل معالجة القيد الحالي.");
  }
  const {key,item,journals,chart,actions}=await loadDueCollectionRow(collectionKey);
  if(item.settlementStatus==="pending_review"||item.settlementStatus==="needs_correction")throw new Error("يوجد قيد تحصيل/سداد لهذا البند بالفعل. افتحه من قائمة المراجعة ولا تنشئ قيدًا آخر.");
  if(item.currency!=="EGP")throw new Error("التحصيل والسداد الآلي من هذه الشاشة متاحان حاليًا للجنيه المصري فقط.");
  const cashAccount=chart["1110"];
  if(!cashAccount||cashAccount.isGroup||cashAccount.active===false||cashAccount.type!=="asset")throw new Error("حساب الخزينة 1110 غير موجود أو غير نشط أو غير قابل للترحيل.");
  const sourceJournal=journals[item.journalId];
  if(!sourceJournal||sourceJournal.status!=="posted"||!Array.isArray(sourceJournal.lines))throw new Error("القيد الأصلي للاستحقاق لم يعد مرحّلًا.");
  const sourceLine=sourceJournal.lines[Number(item.lineNo)-1];
  if(!sourceLine||String(sourceLine.accountCode||"")!==String(item.accountCode||""))throw new Error("تعذر مطابقة سطر الاستحقاق مع القيد الأصلي؛ حدّث القائمة وحاول مرة أخرى.");
  const amount=rnd(Number(item.remainingAmount||0));
  if(amount<=0.009)throw new Error("لا يوجد مبلغ متبقٍ للتحصيل أو السداد على هذا البند.");
  const settlementDate=date(body.date||dueCollectionToday());
  await assertYearOpen(settlementDate);
  const description=txt((item.direction==="receivable"?"تحصيل استحقاق — ":"سداد استحقاق — ")+String(item.description||item.reference||item.journalNumber||""),500);
  const accountLine={
   accountCode:item.accountCode,description:description,
   debit:item.direction==="payable"?amount:0,credit:item.direction==="receivable"?amount:0,
   ...(item.partyType?{partyType:item.partyType}:{}),...(item.partyId?{partyId:item.partyId}:{}),...(item.partyName?{partyName:item.partyName}:{}),
   checkNumber:String(item.checkNumber||""),dueReference:String(item.reference||""),reference:String(item.reference||""),
   dueCollectionSourceKey:key,dueCollectionSourceJournalId:item.journalId,dueCollectionSourceLineNo:Number(item.lineNo)
  };
  const cashLine={accountCode:"1110",description,debit:item.direction==="receivable"?amount:0,credit:item.direction==="payable"?amount:0};
  const settlementAttempt=Math.max(1,Number(existingAction.settlementAttempts||0)+1),journalId=id("DUESET_"+collectionKey+"_R"+settlementAttempt),journalDate=settlementDate;
  const existingRetryDocument=(await adminRead("documents/"+journalId))||(await adminRead("journals/"+journalId));
  if(existingRetryDocument){
   if(existingRetryDocument.type!=="journal"||existingRetryDocument.sourceType!=="dueCollectionSettlement"||String(existingRetryDocument.dueCollectionKey||"")!==collectionKey)throw new Error("معرّف قيد التحصيل/السداد موجود لمستند آخر؛ أوقف الإجراء وراجع سجل النظام.");
   const recoveredAction={...existingAction,id:collectionKey,journalId:item.journalId,lineNo:item.lineNo,status:existingRetryDocument.status==="posted"?"completed":"pending_review",settlementJournalId:journalId,settlementAmount:amount,settlementAttempts:settlementAttempt,updatedAt:now,updatedBy:claims.sub};
   await adminPatch({["dueCollectionActions/"+collectionKey]:recoveredAction});
   return {success:true,created:false,alreadyExists:true,completed:existingRetryDocument.status==="posted",id:journalId,number:existingRetryDocument.number,status:existingRetryDocument.status};
  }
  const journal={
   id:journalId,number:journalNumberFor(journalDate,journalId),type:"journal",sourceType:"dueCollectionSettlement",
   date:journalDate,description,reference:"DUE-"+String(item.journalNumber||item.journalId)+"-"+String(item.lineNo),
   currency:"EGP",dueCollectionKey:key,dueCollectionSource:{journalId:item.journalId,lineNo:Number(item.lineNo),direction:item.direction,accountCode:item.accountCode,partyType:item.partyType||"",partyId:item.partyId||"",amount},
   lines:item.direction==="receivable"?[cashLine,accountLine]:[accountLine,cashLine],
   status:"pending_review",createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120)
  };
  const centers=(await adminRead("costCenters"))||{},validation=validateJournal(journal,chart,centers);
  validation.errors.push(...await financingPartyRegistryErrors(journal.lines,adminRead));
  validation.errors.push(...await securityDepositPartyRegistryErrors(journal.lines,chart,adminRead));
  if(validation.errors.length)throw new Error("تعذر إنشاء قيد التحصيل/السداد: "+validation.errors.join("؛ "));
  journal.balance=validation.balance;journal.errors=[];
  const previous=actions[key]&&typeof actions[key]==="object"?actions[key]:existingAction;
  const nextAction={...previous,id:key,journalId:item.journalId,lineNo:item.lineNo,status:"pending_review",settlementJournalId:journalId,settlementAmount:amount,settlementAttempts:settlementAttempt,settlementCreatedAt:now,settlementCreatedBy:claims.sub,updatedAt:now,updatedBy:claims.sub};
  const updates={};updates["documents/"+journalId]=journal;updates["reviewQueue/"+journalId]=reviewRecord(journal);
  updates["dueCollectionActions/"+key]=nextAction;
  updates["audit/"+uid("AUD")]={action:"create_due_collection_settlement",dueCollectionKey:key,sourceJournalId:item.journalId,sourceLineNo:item.lineNo,settlementJournalId:journalId,direction:item.direction,amount,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,created:true,id:journalId,number:journal.number,status:"pending_review",amount,direction:item.direction};
 }
 if(action==="allocateSettlement"){
  requireFinanceArea("partyStatements","edit");
  const partyType=txt(body.partyType||"",20),partyId=id(body.partyId||""),invoiceId=txt(body.invoiceId||"",180),paymentId=txt(body.paymentId||"",200),amount=rnd(num(body.amount));
  if(!["customer","vendor"].includes(partyType)||!partyId||!invoiceId||!paymentId)throw new Error("حدد الطرف والفاتورة والسداد المطلوب تسويتهما.");
  if(amount<=0.009)throw new Error("أدخل مبلغ تسوية أكبر من صفر.");
  const invoiceInfo=await resolveOpenInvoiceLink(invoiceId,partyType,partyId);
  if(invoiceInfo.outstanding<=0.009)throw new Error("الفاتورة مسددة بالكامل أو لا يوجد بها رصيد مفتوح.");
  if(amount>invoiceInfo.outstanding+0.01)throw new Error("مبلغ التسوية أكبر من المتبقي على الفاتورة: "+invoiceInfo.outstanding.toFixed(2));
  const manualPrefix="JOURNAL-",manualJournalId=paymentId.startsWith(manualPrefix)?id(paymentId.slice(manualPrefix.length)):"";
  const paymentDoc=manualJournalId?null:await adminRead("documents/"+id(paymentId));
  if(!manualJournalId&&(!paymentDoc||!["cash","bankLine"].includes(String(paymentDoc.type||""))||paymentDoc.status!=="posted"))throw new Error("السداد المحدد ليس سند خزينة أو حركة بنك مرحلة.");
  const journalMap=await readPostedJournalMap(),linkedJournalId=String(paymentDoc&&paymentDoc.journalId||manualJournalId||"");
  const journal=linkedJournalId?journalMap.get(linkedJournalId):Array.from(journalMap.values()).find(item=>item&&item.sourceType==="cash"&&String(item.sourceId||"")===String(paymentDoc&&paymentDoc.id||""));
  if(!journal||journal.status!=="posted"||journal.reversedByJournalId||journal.revisedByJournalId)throw new Error("القيد المرتبط بالسداد غير مرحّل أو تم عكسه/تعديله.");
  if(paymentDoc&&paymentDoc.journalId&&String(paymentDoc.journalId)!==String(journal.id))throw new Error("رابط قيد السداد غير متطابق مع دفتر الأستاذ.");
  const expectedAccount=partyType==="customer"?"1210":"281",expectedMovement=partyType==="customer"?"customer_receipt":"supplier_payment";
  if(paymentDoc){
   if(paymentDoc.type==="cash"&&String(paymentDoc.movementType||"")!==expectedMovement)throw new Error("نوع سند الخزينة لا يطابق تحصيل العميل أو سداد المورد.");
   if(paymentDoc.type==="bankLine"&&(String(paymentDoc.partyType||"")!==partyType||String(paymentDoc.direction||"")!==(partyType==="customer"?"in":"out")))throw new Error("حركة البنك لا تطابق نوع الطرف واتجاه التحصيل أو السداد.");
   if(String(paymentDoc.partyId||"")!==partyId)throw new Error("السداد مسجل على طرف تحليلي مختلف. افتح القيد وصحح الطرف قبل إجراء المطابقة.");
   if(paymentDoc.linkedInvoiceId)throw new Error("هذا السداد مرتبط بالفعل بفاتورة أخرى. راجع الارتباط الحالي قبل توزيع أي مبلغ إضافي.");
  }else if(journal.sourceType&&!["manual","legacyImport"].includes(String(journal.sourceType)))throw new Error("يمكن مطابقة القيد اليدوي أو قيد الأرشيف المستقل فقط إذا كان قيدًا غير مرتبط بمصدر آخر.");
  const chart=(await adminRead("chartOfAccounts"))||{},lines=Array.isArray(journal.lines)?journal.lines:[];
  const positiveControlAmount=line=>partyType==="customer"?num(line.credit)-num(line.debit):num(line.debit)-num(line.credit);
  const matchingLines=lines.filter(line=>String(line.accountCode||"")===expectedAccount&&String(line.partyId||"")===partyId&&(!line.partyType||String(line.partyType)===partyType));
  if(!matchingLines.length)throw new Error("قيد السداد لا يحتوي على حساب "+expectedAccount+" للطرف التحليلي المحدد. افتح القيد للتصحيح بدل ربط مبلغ غير مطابق.");
  const unlinkedControlAmount=rnd(Math.max(0,matchingLines.filter(line=>!line.linkedInvoiceId).reduce((sum,line)=>sum+positiveControlAmount(line),0)));
  if(unlinkedControlAmount<=0.009)throw new Error("لا يوجد مبلغ سداد غير مربوط بفاتورة في هذا القيد.");
  if(!paymentDoc){
   const hasCashOrBank=lines.some(line=>{
    if(String(line.accountCode||"")===expectedAccount)return false;
    const account=chart[String(line.accountCode||"")];
    return Boolean(account&&account.type==="asset"&&(account.isCash===true||account.isBank===true||["1110","1120"].includes(String(account.code||line.accountCode||""))||/خزين|نقدية|بنك|cash|bank/i.test(String(account.name||""))));
   });
   if(!hasCashOrBank)throw new Error("القيد اليدوي لا يحتوي على حساب خزينة أو بنك مقابل؛ لا يمكن اعتباره سدادًا قابلًا للمطابقة.");
  }
  const allocations=(await adminRead("settlementAllocations"))||{};
  const paymentAllocated=Object.values(allocations).filter(item=>item&&item.status==="allocated"&&String(item.paymentId||"")===paymentId&&String(item.partyType||"")===partyType&&String(item.partyId||"")===partyId).reduce((sum,item)=>sum+num(item.amount||0),0);
  const paymentAvailable=rnd(Math.max(0,unlinkedControlAmount-paymentAllocated));
  if(amount>paymentAvailable+0.01)throw new Error("مبلغ التسوية أكبر من الجزء غير الموزع من السداد. المتاح: "+paymentAvailable.toFixed(2));
  const allocationId=uid("SET"),record={
   id:allocationId,partyType,partyId,invoiceId,invoiceSourceType:invoiceInfo.sourceType||"invoiceDocument",
   invoiceNumber:String(invoiceInfo.number||invoiceId),paymentId,paymentDocumentId:paymentDoc&&String(paymentDoc.id||"")||"",
   paymentDocumentType:paymentDoc&&String(paymentDoc.type||"")||"journal",paymentJournalId:String(journal.id),
   paymentJournalNumber:String(journal.number||journal.journalNumber||journal.id),paymentNumber:String(paymentDoc&&(paymentDoc.documentNumber||paymentDoc.number||paymentDoc.reference)||journal.number||journal.id),
   amount,currency:String(paymentDoc&&paymentDoc.currency||journal.currency||"EGP"),date:String(paymentDoc&&paymentDoc.date||journal.date||""),
   status:"allocated",createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email||claims.sub,120),
   note:txt(body.note||"",500)
  };
  await adminPatch({
   ["settlementAllocations/"+allocationId]:record,
   ["audit/"+uid("AUD")]:{action:"allocate_party_settlement",allocationId,partyType,partyId,invoiceId,paymentId,paymentJournalId:String(journal.id),amount,uid:claims.sub,createdAt:now}
  });
  return {success:true,item:record,invoiceOutstanding:rnd(invoiceInfo.outstanding-amount),paymentAvailable:rnd(paymentAvailable-amount)};
 }
 if(action==="reverseSettlementAllocation"){
  requireFinanceArea("partyStatements","edit");
  const allocationId=id(body.id||""),record=await adminRead("settlementAllocations/"+allocationId);
  if(!record||record.status!=="allocated")throw new Error("المطابقة غير موجودة أو سبق فكها.");
  const reversed={...record,status:"reversed",reversedAt:now,reversedBy:claims.sub,reversalReason:txt(body.reason||"",500)};
  await adminPatch({
   ["settlementAllocations/"+allocationId]:reversed,
   ["audit/"+uid("AUD")]:{action:"reverse_party_settlement",allocationId,partyType:record.partyType,partyId:record.partyId,invoiceId:record.invoiceId,paymentId:record.paymentId,amount:record.amount,uid:claims.sub,createdAt:now,reason:reversed.reversalReason}
  });
  return {success:true,item:reversed};
 }
 if(action==="listEmployeeAdvanceRecords"){
  const employeeUid=id(body.employeeUid||claims.sub);
  if(employeeUid!==String(claims.sub))requirePermission(profile,"cashCustody","viewOthers");
  else requirePermission(profile,"cashCustody","view");
  const records=(await adminRead("employeeAdvanceRecords/"+employeeUid))||{},items=Object.entries(records).filter(([,record])=>record&&typeof record==="object"&&record.status==="posted").map(([recordId,record])=>({...record,id:record.id||recordId,employeeUid:record.employeeUid||employeeUid}));
  const knownJournalIds=new Set(items.map(record=>String(record.journalId||"")).filter(Boolean)),knownSourceIds=new Set(items.map(record=>String(record.id||"")).filter(Boolean));
  const ledger=await readAnalyticPartyLedger("employeeAdvance",employeeUid);
  const documents=(await adminRead("documents"))||{},legacyByJournal=new Map();
  Object.values(ledger||{}).forEach(periodRows=>Object.values(periodRows||{}).forEach(row=>{
   if(!row||!row.journalId||knownJournalIds.has(String(row.journalId))||knownSourceIds.has(String(row.sourceId||"")))return;
   const journalId=String(row.journalId),sourceId=String(row.sourceId||""),document=sourceId?documents[sourceId]||null:null;
   let kind=String(document&&document.movementType||"");
   if(!["employee_advance","employee_advance_recovery","employee_advance_expense"].includes(kind)){
    if(String(row.accountCode||"")==="1230")kind=Number(row.credit||0)>Number(row.debit||0)?"employee_advance_recovery":"employee_advance";
    else kind="employee_advance_expense";
   }
   const existing=legacyByJournal.get(journalId)||{id:document&&document.id||sourceId||journalId,employeeUid,employeeName:document&&document.employeeName||"",kind,amount:0,currency:row.currency||"EGP",date:row.date||document&&document.date||"",reference:row.reference||document&&document.reference||"",description:row.description||document&&document.description||"",documentNumber:row.documentNumber||document&&document.documentNumber||"",journalId,journalNumber:row.journalNumber||journalId,expenseAccountCode:kind==="employee_advance_expense"?String(row.accountCode||""):"",isExpense:kind==="employee_advance_expense",recoverable:kind!=="employee_advance_expense",status:"posted",createdAt:document&&document.createdAt||0};
   existing.amount+=Math.abs(Number(row.debit||0)-Number(row.credit||0));
   legacyByJournal.set(journalId,existing);
  }));
  items.push(...Array.from(legacyByJournal.values()).filter(record=>record.amount>0.009));
  items.sort((left,right)=>String(right.date||"").localeCompare(String(left.date||""))||Number(right.approvedAt||right.createdAt||0)-Number(left.approvedAt||left.createdAt||0));
  return {items,employeeUid};
 }
 if(action==="saveAccountReviewSettings"){
  requireFinanceArea("reports","edit");
  const chart=(await adminRead("chartOfAccounts"))||{},previous=(await adminRead("settings/accountReviewSmallBalances"))||{};
  const numeric=(value,fallback,max,label)=>{
   const parsed=value===undefined||value===null||String(value).trim()===""?fallback:Number(value);
   if(!Number.isFinite(parsed)||parsed<0||parsed>max)throw new Error("قيمة "+label+" يجب أن تكون بين صفر و"+max+".");
   return Math.round(parsed*100)/100;
  };
  const code=(key,fallback,expectedType,label)=>{
   const value=txt(body[key]===undefined?fallback:body[key]||"",60);
   if(!value)return "";
   id(value);
   const account=chart[value];
   if(!account||account.isGroup||account.active===false||account.isControl||account.subledgerType)throw new Error("الحساب المقابل المحدد لـ"+label+" غير موجود أو ليس حسابًا تفصيليًا نشطًا وغير رقابي.");
   if(account.type!==expectedType)throw new Error("نوع الحساب المقابل لـ"+label+" غير صحيح؛ اختر حساب "+(expectedType==="expense"?"مصروفات":"إيرادات")+".");
   return value;
  };
  const record={
   roundingThreshold:numeric(body.roundingThreshold,previous.roundingThreshold??1,100,"حد فرق التقريب"),
   partyThreshold:numeric(body.partyThreshold,previous.partyThreshold??10,1000,"حد رصيد المورد أو العميل"),
   roundingDebitAccountCode:code("roundingDebitAccountCode",previous.roundingDebitAccountCode||"7902","expense","فرق التقريب المدين"),
   roundingCreditAccountCode:code("roundingCreditAccountCode",previous.roundingCreditAccountCode||"4302","revenue","فرق التقريب الدائن"),
   supplierDebitOffsetAccount:code("supplierDebitOffsetAccount",previous.supplierDebitOffsetAccount||"7901","expense","رصيد المورد المدين"),
   supplierCreditOffsetAccount:code("supplierCreditOffsetAccount",previous.supplierCreditOffsetAccount||"4301","revenue","رصيد المورد الدائن"),
   customerDebitOffsetAccount:code("customerDebitOffsetAccount",previous.customerDebitOffsetAccount||"7901","expense","رصيد العميل المدين"),
   customerCreditOffsetAccount:code("customerCreditOffsetAccount",previous.customerCreditOffsetAccount||"4301","revenue","رصيد العميل الدائن"),
   updatedAt:now,updatedBy:claims.sub,updatedByName:txt(profile.fullName||profile.username||profile.email||claims.sub,120)
  };
  const updates={"settings/accountReviewSmallBalances":record};
  updates["audit/"+uid("AUD")]={action:"save_account_review_small_balance_settings",uid:claims.sub,createdAt:now,roundingThreshold:record.roundingThreshold,partyThreshold:record.partyThreshold};
  await adminPatch(updates);
  return {success:true,item:record};
 }
 if(action==="saveAccountReviewDecision"){
  requireFinanceArea("reports","edit");
  const accountCode=id(body.accountCode),period=txt(body.period,7),partyType=txt(body.partyType||"",24),partyId=id(body.partyId||""),decision=txt(body.status,32),notes=txt(body.notes||"",2000);
  if(!accountCode||!/^\d{4}-\d{2}$/.test(period))throw new Error("حدد الحساب وفترة المراجعة بصورة صحيحة.");
  if(!["matched","follow_up","requires_adjustment"].includes(decision))throw new Error("قرار المراجعة غير صحيح.");
  if((partyType&&!partyId)||(!partyType&&partyId)||partyType&&!['vendor','customer'].includes(partyType))throw new Error("بيانات الطرف التحليلي غير مكتملة.");
  const chart=(await adminRead("chartOfAccounts"))||{};
  if(!chart[accountCode])throw new Error("الحساب غير موجود في دليل الحسابات.");
  const key=id("AR_"+period.replace("-","")+"_"+(partyType?partyType+"_"+partyId:"account_"+accountCode));
  const record={id:key,accountCode,period,partyType,partyId,status:decision,notes,updatedAt:now,updatedBy:claims.sub,updatedByName:txt(profile.fullName||profile.username||profile.email||claims.sub,120)};
  const updates={};updates["accountReviewDecisions/"+key]=record;
  updates["audit/"+uid("AUD")]={action:"save_account_review_decision",accountCode,period,partyType,partyId,status:decision,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,item:record};
 }
 if(action==="saveAccountReviewFindingDecision"){
  requireFinanceArea("reports","edit");
  const findingId=txt(body.findingId,80),period=txt(body.period,7),journalId=txt(body.journalId||"",120),accountCode=txt(body.accountCode||"",32),decision=txt(body.status,32),notes=txt(body.notes||"",2000);
  if(!/^[A-Za-z0-9_-]{6,80}$/.test(findingId))throw new Error("معرّف ملاحظة المراجعة غير صحيح.");
  if(!/^\d{4}-\d{2}$/.test(period))throw new Error("حدد فترة المراجعة بصورة صحيحة.");
  if(!["open","follow_up","resolved","accepted_risk"].includes(decision))throw new Error("حالة الملاحظة غير صحيحة.");
  if(journalId){const journal=await adminRead("journals/"+id(journalId));if(!journal||journal.status!=="posted")throw new Error("القيد المرتبط بالملاحظة غير موجود أو غير مرحّل.");}
  if(accountCode){const account=await adminRead("chartOfAccounts/"+id(accountCode));if(!account)throw new Error("الحساب المرتبط بالملاحظة غير موجود.");}
  const key=id("ARF_"+period.replace("-","")+"_"+findingId);
  const record={id:key,findingId,period,journalId,accountCode,status:decision,notes,updatedAt:now,updatedBy:claims.sub,updatedByName:txt(profile.fullName||profile.username||profile.email||claims.sub,120)};
  const updates={};updates["accountReviewFindingDecisions/"+key]=record;
  updates["audit/"+uid("AUD")]={action:"save_account_review_finding_decision",findingId,period,journalId,accountCode,status:decision,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,item:record};
 }
 if(action==="repairPartnerCurrentAccountExpenseTransfers"){
  if(profile.role!=="admin")throw new Error("تصحيح تصنيف حركات جاري الشركاء متاح لمدير النظام فقط.");
  if(!adminReadRoot||!adminPatchRoot)throw new Error("خدمة تصحيح القيود الموحدة غير متاحة.");
  const ownerUid=id(body.ownerUid),user=await adminReadRoot("users/"+ownerUid);
  if(!user)throw new Error("المستخدم صاحب الحركات غير موجود.");
  const normalize=value=>String(value||"").trim().toLowerCase().replace(/\s+/g," ");
  const config=PARTNER_CURRENT_ACCOUNT_CONFIG.find(item=>item.email
   ?normalize(user.email)===normalize(item.email)
   :[normalize(user.username),normalize(user.fullName),normalize(String(user.email||"").split("@")[0])].includes(normalize(item.username)));
  if(!config)throw new Error("المستخدم المحدد غير مربوط بحساب جاري أحد الشريكين.");
  const transactions=(await adminReadRoot("cashCustodies/"+ownerUid+"/transactions"))||{},chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
  const results=[],journalIds=[];let submitted=0,skipped=0,failed=0,totalAmount=0;
  const isOrdinaryExpense=line=>{
   const account=chart[String(line&&line.accountCode||"")];
   if(!account||account.type!=="expense"||account.isGroup)return false;
   let cursor=account,guard=0;
   while(cursor&&guard++<20){if(String(cursor.code)==="5")return false;cursor=cursor.parentCode?chart[String(cursor.parentCode)]:null;}
   return true;
  };
  for(const [transactionKey,transaction] of Object.entries(transactions)){
   if(!transaction||transaction.type!=="expense"||String(transaction.bookScope||"personal")!=="personal"||transaction.pairRole==="counterparty"||!transaction.partnerCurrentAccountTransfer||transaction.partnerCurrentAccountTransfer.active!==true)continue;
   const transfer=transaction.partnerCurrentAccountTransfer,transactionId=id(transaction.id||transactionKey);
   if(transfer.transferTreatment==="personalWithdrawal"||transfer.expenseCorrectionStatus==="posted"){skipped++;results.push({transactionId,status:"already_corrected"});continue;}
   if(transfer.expenseCorrectionPendingJournalId||transfer.expenseCorrectionStatus==="pending_review"){skipped++;results.push({transactionId,status:"pending_correction"});continue;}
   try{
    const transferJournalId=id(transfer.lastJournalId||"");
    if(!transferJournalId)throw new Error("رقم قيد تحويل الجاري السابق غير موجود.");
    const transferJournal=await adminRead("journals/"+transferJournalId)||await adminRead("documents/"+transferJournalId);
    if(!transferJournal||transferJournal.status!=="posted"||transferJournal.sourceType!=="partnerCurrentAccountTransfer"||transferJournal.transferDirection!=="toCurrent")throw new Error("قيد تحويل الجاري السابق غير مرحّل أو لا يطابق الحركة.");
    const sourceJournalId=id(transaction.financialJournalId||transaction.financialDocumentId||await adminRead("cashCustodyJournalLinks/"+ownerUid+"/"+transactionId));
    const sourceJournal=sourceJournalId?(await adminRead("journals/"+sourceJournalId)||await adminRead("documents/"+sourceJournalId)):null;
    if(!sourceJournal||sourceJournal.status!=="posted")throw new Error("القيد الأصلي لحركة العهدة غير موجود أو غير مرحّل.");
    const sourceCustodyLines=(sourceJournal.lines||[]).filter(line=>String(line.accountCode)==="1220"&&line.partyType==="employeeCustody"&&String(line.partyId)===ownerUid&&Number(line.credit||0)>0&&Number(line.debit||0)===0);
    const expenseLines=(sourceJournal.lines||[]).filter(line=>isOrdinaryExpense(line)&&Number(line.debit||0)>0&&Number(line.credit||0)===0);
    const oldPartnerLines=(transferJournal.lines||[]).filter(line=>String(line.accountCode)===config.code&&line.partyType==="partnerCurrentAccount"&&String(line.partyId)===ownerUid&&Number(line.credit||0)>0&&Number(line.debit||0)===0);
    const oldCustodyLines=(transferJournal.lines||[]).filter(line=>String(line.accountCode)==="1220"&&line.partyType==="employeeCustody"&&String(line.partyId)===ownerUid&&Number(line.debit||0)>0&&Number(line.credit||0)===0);
    const sourceCustodyTotal=rnd(sourceCustodyLines.reduce((sum,line)=>sum+Number(line.credit||0),0));
    const expenseTotal=rnd(expenseLines.reduce((sum,line)=>sum+Number(line.debit||0),0));
    const oldPartnerTotal=rnd(oldPartnerLines.reduce((sum,line)=>sum+Number(line.credit||0),0));
    const oldCustodyTotal=rnd(oldCustodyLines.reduce((sum,line)=>sum+Number(line.debit||0),0));
    if(!sourceCustodyLines.length||!expenseLines.length||Math.abs(sourceCustodyTotal-expenseTotal)>0.01||Math.abs(oldPartnerTotal-sourceCustodyTotal)>0.01||Math.abs(oldCustodyTotal-sourceCustodyTotal)>0.01)throw new Error("لا تتطابق أطراف قيد العهدة والمصروف وتحويل الجاري؛ تم تجاوز الحركة دون تغيير.");
    if((transferJournal.lines||[]).length!==oldPartnerLines.length+oldCustodyLines.length)throw new Error("قيد التحويل السابق يحتوي على أطراف إضافية؛ يلزم فحص يدوي.");
    const correctionId=uid("PCX"),journalId=uid("PCX-JRN"),dateValue=date(new Date(now).toISOString().slice(0,10));
    const description="تصحيح تصنيف سحب شخصي من جاري الشريك — "+config.partnerName+" — "+txt(transaction.description||transactionId,220);
    const lines=[
     {accountCode:config.code,debit:sourceCustodyTotal,credit:0,description:"عكس قيد التحويل السابق — "+description,partyType:"partnerCurrentAccount",partyId:ownerUid,reference:txt(transaction.reference||transactionId,120)},
     {accountCode:"1220",debit:0,credit:sourceCustodyTotal,description:"عكس تفريغ العهدة في التحويل السابق — "+description,partyType:"employeeCustody",partyId:ownerUid,reference:txt(transaction.reference||transactionId,120)},
     {accountCode:config.code,debit:sourceCustodyTotal,credit:0,description:"إثبات السحب الشخصي على جاري الشريك — "+description,partyType:"partnerCurrentAccount",partyId:ownerUid,reference:txt(transaction.reference||transactionId,120)},
     ...expenseLines.map(line=>({...line,debit:0,credit:Number(line.debit||0),description:"عكس المصروف المصنف كسحب شخصي — "+txt(line.description||transaction.description||transactionId,220)}))
    ];
    const journal={id:journalId,number:journalNumberFor(dateValue,journalId),type:"journal",sourceType:"partnerCurrentAccountExpenseCorrection",sourceId:ownerUid+"--"+transactionId+"--"+correctionId,ownerUid,partnerCurrentAccountUid:ownerUid,partnerCurrentAccountCode:config.code,custodyTransactionId:transactionId,correctionId,correctionOfJournalId:transferJournalId,sourceJournalId,transferTreatment:"personalWithdrawal",date:dateValue,description,reference:txt(transaction.reference||transactionId,120),currency:"EGP",amount:sourceCustodyTotal,lines,status:"pending_review",balance:balance(lines),createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),title:description};
    const validation=validateJournal(journal,chart,centers);
    if(validation.errors.length)throw new Error("قيد التصحيح غير صالح: "+validation.errors.join("؛ "));
    journal.balance=validation.balance;journal.errors=[];
    const rootUpdates={};
    rootUpdates["financial/documents/"+journalId]=journal;
    rootUpdates["financial/reviewQueue/"+journalId]=reviewRecord(journal);
    rootUpdates["financial/audit/"+uid("AUD")]={action:"submit_partner_current_expense_correction",documentId:journalId,ownerUid,transactionId,transferJournalId,sourceJournalId,uid:claims.sub,createdAt:now};
    rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId"]=journalId;
    rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/expenseCorrectionStatus"]="pending_review";
    rootUpdates["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransferHistory/"+correctionId]={id:correctionId,journalId,transferJournalId,sourceJournalId,direction:"personalWithdrawalCorrection",amount:sourceCustodyTotal,status:"pending_review",createdAt:now,createdBy:claims.sub};
    await adminPatchRoot(rootUpdates);
    submitted++;totalAmount+=sourceCustodyTotal;journalIds.push(journalId);
    results.push({transactionId,status:"pending_review",journalId,amount:sourceCustodyTotal});
   }catch(error){failed++;results.push({transactionId,status:"failed",error:String(error&&error.message||error).slice(0,360)});}
  }
  return {success:failed===0,ownerUid,accountCode:config.code,partnerName:config.partnerName,requested:submitted+skipped+failed,submitted,skipped,failed,totalAmount:rnd(totalAmount),journalIds,results};
 }
 if(action==="transferPartnerCurrentAccountBulk"){
  if(profile.role!=="admin")throw new Error("تحويلات جاري الشركاء متاحة لمدير النظام فقط.");
  const ownerUid=id(body.ownerUid),direction=txt(body.direction,24);
  if(!["toCurrent","toCustody"].includes(direction))throw new Error("اتجاه التحويل غير صحيح.");
  const transactionIds=Array.isArray(body.transactionIds)?[...new Set(body.transactionIds.map(value=>id(value)).filter(Boolean))]:[];
  if(!transactionIds.length)throw new Error("لم يتم تحديد حركات لتحويلها.");
  if(transactionIds.length>100)throw new Error("يُسمح بتحويل 100 حركة في الطلب الواحد كحد أقصى. أرسل الحركات على دفعات.");
  const user=adminReadRoot?await adminReadRoot("users/"+ownerUid):null;
  if(!user)throw new Error("المستخدم صاحب الحركات غير موجود.");
  const normalize=value=>String(value||"").trim().toLowerCase().replace(/\s+/g," ");
  const config=PARTNER_CURRENT_ACCOUNT_CONFIG.find(item=>item.email
   ?normalize(user.email)===normalize(item.email)
   :[normalize(user.username),normalize(user.fullName),normalize(String(user.email||"").split("@")[0])].includes(normalize(item.username)));
  if(!config)throw new Error("المستخدم المحدد غير مربوط بحساب جاري أحد الشريكين.");
  if(!["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase()))throw new Error("حساب الشريك المرتبط غير نشط.");
  const results=[];
  for(const transactionId of transactionIds){
   const transaction=adminReadRoot?await adminReadRoot("cashCustodies/"+ownerUid+"/transactions/"+transactionId):null;
   if(!transaction){results.push({transactionId,success:false,error:"حركة العهدة غير موجودة."});continue;}
   const transfer=transaction.partnerCurrentAccountTransfer||{};
   const stateMatches=direction==="toCurrent"?transfer.active!==true:transfer.active===true;
   if(!stateMatches){results.push({transactionId,success:false,skipped:true,error:direction==="toCurrent"?"الحركة محولة بالفعل أو ليست ضمن العهدة المتاحة.":"الحركة غير محولة حاليًا إلى الجاري."});continue;}
   if(transfer.pending===true){results.push({transactionId,success:false,skipped:true,error:"هناك طلب تحويل لهذه الحركة ما زال في انتظار المراجعة."});continue;}
   try{
    const result=await handleFinancialRequest({...ctx,body:{...body,action:"transferPartnerCurrentAccount",ownerUid,transactionId,direction}});
    results.push({transactionId,success:true,amount:num(transaction.amount||0),journalId:result.journalId,journalNumber:result.journalNumber,accountCode:result.accountCode});
   }catch(error){
    results.push({transactionId,success:false,amount:num(transaction.amount||0),error:String(error&&error.message||error).slice(0,360)});
   }
  }
  const completed=results.filter(item=>item.success);
  return {success:completed.length>0,status:"pending_review",ownerUid,direction,accountCode:config.code,partnerName:config.partnerName,requested:transactionIds.length,submitted:completed.length,failed:results.filter(item=>!item.success&&!item.skipped).length,skipped:results.filter(item=>item.skipped).length,totalAmount:rnd(completed.reduce((sum,item)=>sum+Number(item.amount||0),0)),journalIds:completed.map(item=>item.journalId),results};
 }
 if(action==="transferPartnerCurrentAccount"){
  if(profile.role!=="admin")throw new Error("تحويلات جاري الشركاء متاحة لمدير النظام فقط.");
  const ownerUid=id(body.ownerUid),transactionId=id(body.transactionId),direction=txt(body.direction,24);
  if(!["toCurrent","toCustody"].includes(direction))throw new Error("اتجاه التحويل غير صحيح.");
  const user=adminReadRoot?await adminReadRoot("users/"+ownerUid):null;
  if(!user)throw new Error("المستخدم صاحب الحركة غير موجود.");
  const normalize=value=>String(value||"").trim().toLowerCase().replace(/\s+/g," ");
  const username=normalize(user.username),fullName=normalize(user.fullName),emailName=normalize(String(user.email||"").split("@")[0]);
  const config=PARTNER_CURRENT_ACCOUNT_CONFIG.find(item=>item.email
   ?normalize(user.email)===normalize(item.email)
   :[username,fullName,emailName].includes(normalize(item.username)));
  if(!config)throw new Error("هذا المستخدم ليس ضمن الشريكين المحددين لحسابات الجاري.");
  if(!["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase()))throw new Error("حساب الشريك المرتبط غير نشط. لم يتم تحويل الحركة إلى حساب آخر.");
  const path="cashCustodies/"+ownerUid+"/transactions/"+transactionId;
  const transaction=adminReadRoot?await adminReadRoot(path):null;
  if(!transaction||(transaction.id&&transaction.id!==transactionId))throw new Error("سجل العهدة المطلوب غير موجود.");
  if((transaction.ownerUid&&transaction.ownerUid!==ownerUid)||String(transaction.bookScope||"personal")!=="personal"||transaction.pairRole==="counterparty")throw new Error("يمكن تحويل السجل الأصلي من دفتر العهدة الشخصية للشريك فقط.");
  if(transaction.status!=="approved")throw new Error("لا يمكن التحويل قبل اعتماد حركة العهدة.");
  if(String(transaction.currency||"EGP").toUpperCase()!=="EGP")throw new Error("تحويل الجاري متاح حاليًا للجنيه المصري فقط.");
  const previousTransfer=transaction.partnerCurrentAccountTransfer||{},currentState=previousTransfer.active===true;
  if(previousTransfer.pending===true)throw new Error("هناك تحويل سابق لهذا السجل ما زال في انتظار المراجعة.");
  if(direction==="toCurrent"&&currentState)throw new Error("هذه الحركة محولة بالفعل إلى جاري الشريك.");
  if(direction==="toCustody"&&!currentState)throw new Error("هذه الحركة غير موجودة حاليًا في جاري الشريك.");
  const sourceJournalId=transaction.financialJournalId||transaction.financialDocumentId||await adminRead("cashCustodyJournalLinks/"+ownerUid+"/"+transactionId);
  if(!sourceJournalId)throw new Error("لا يوجد قيد محاسبي مرتبط بحركة العهدة. أرسل الحركة للمراجعة واعتمد قيدها أولاً.");
  const sourceJournal=await adminRead("journals/"+id(sourceJournalId))||await adminRead("documents/"+id(sourceJournalId));
  if(!sourceJournal||sourceJournal.status!=="posted")throw new Error("يجب ترحيل قيد حركة العهدة أولاً قبل تحويلها إلى الجاري.");
  const sourceLines=(sourceJournal.lines||[]).filter(line=>line&&String(line.accountCode)==="1220"&&line.partyType==="employeeCustody"&&String(line.partyId)===ownerUid&&(Number(line.debit||0)>0||Number(line.credit||0)>0));
  if(sourceLines.length!==1)throw new Error("تعذر تحديد سطر العهدة الأصلي بصورة وحيدة وآمنة. راجع القيد قبل التحويل.");
  const originalLine=sourceLines[0],chart=(await adminRead("chartOfAccounts"))||{},partnerAccount=chart[config.code],custodyAccount=chart["1220"];
  if(!partnerAccount||partnerAccount.isGroup||partnerAccount.active===false||partnerAccount.subledgerType!=="partnerCurrentAccount")throw new Error("حساب جاري الشريك "+config.code+" غير مهيأ في دليل الحسابات. حدّث النظام المالي أولاً.");
  if(!custodyAccount||custodyAccount.isGroup||custodyAccount.active===false)throw new Error("حساب العهدة 1220 غير نشط.");
  const originalDebit=num(originalLine.debit||0),originalCredit=num(originalLine.credit||0);
  if(rnd(originalDebit+originalCredit)<=0)throw new Error("قيمة سطر العهدة الأصلي تساوي صفرًا.");
  const toCurrent=direction==="toCurrent";
  const sourceExpenseLines=(sourceJournal.lines||[]).filter(line=>{
   const account=chart[String(line.accountCode||"")];
   if(!account||account.type!=="expense"||account.isGroup||Number(line.debit||0)<=0||Number(line.credit||0)!==0)return false;
   let cursor=account,guard=0;
   while(cursor&&guard++<20){if(String(cursor.code)==="5")return false;cursor=cursor.parentCode?chart[String(cursor.parentCode)]:null;}
   return true;
  });
  const sourceExpenseTotal=rnd(sourceExpenseLines.reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0));
  const personalWithdrawal=toCurrent?String(transaction.type||"").toLowerCase()==="expense":previousTransfer.transferTreatment==="personalWithdrawal";
  if(personalWithdrawal&&(originalDebit>0||originalCredit<=0||Math.abs(sourceExpenseTotal-originalCredit)>0.01||!sourceExpenseLines.length))throw new Error("تعذر مطابقة حركة المصروف مع سطور المصروف في القيد الأصلي. لم يتم إنشاء تحويل جاري الشريك.");
  const transferTreatment=personalWithdrawal?"personalWithdrawal":"custodyReclassification";
  const amount=personalWithdrawal?sourceExpenseTotal:rnd(originalDebit+originalCredit);
  const description=(toCurrent?(personalWithdrawal?"إثبات سحب شخصي على جاري الشريك — ":"تحويل من العهدة إلى جاري الشريك — "):(personalWithdrawal?"إعادة تصنيف السحب الشخصي إلى مصروف العهدة — ":"إعادة من جاري الشريك إلى العهدة — "))+config.partnerName+" — "+txt(transaction.description||transactionId,240);
  const projectCode=txt(transaction.projectCode||originalLine.projectCode||"",120),costCenterId=txt(originalLine.costCenterId||"",120),dateValue=date(new Date(now).toISOString().slice(0,10));
  const transferId=uid("PCA"),journalId=uid("PCA-JRN");
  let lines=[];
  if(personalWithdrawal){
   if(toCurrent){
    lines.push({accountCode:config.code,debit:amount,credit:0,description,partyType:"partnerCurrentAccount",partyId:ownerUid,projectCode,costCenterId,reference:txt(transaction.reference||transactionId,120)});
    sourceExpenseLines.forEach(line=>lines.push({...line,debit:0,credit:Number(line.debit||0),description:"إعادة تصنيف سحب شخصي — "+txt(line.description||transaction.description||transactionId,220)}));
   }else{
    sourceExpenseLines.forEach(line=>lines.push({...line,debit:Number(line.debit||0),credit:0,description:"إعادة الحركة إلى المصروف الأصلي — "+txt(line.description||transaction.description||transactionId,220)}));
    lines.push({accountCode:config.code,debit:0,credit:amount,description,partyType:"partnerCurrentAccount",partyId:ownerUid,projectCode,costCenterId,reference:txt(transaction.reference||transactionId,120)});
   }
  }else{
   const partnerDebit=toCurrent?originalDebit:originalCredit,partnerCredit=toCurrent?originalCredit:originalDebit;
   lines=[
    {accountCode:config.code,debit:partnerDebit,credit:partnerCredit,description,partyType:"partnerCurrentAccount",partyId:ownerUid,projectCode,costCenterId,reference:txt(transaction.reference||transactionId,120)},
    {accountCode:"1220",debit:partnerCredit,credit:partnerDebit,description,partyType:"employeeCustody",partyId:ownerUid,projectCode,costCenterId,reference:txt(transaction.reference||transactionId,120)}
   ];
  }
  const totals=balance(lines);
  if(Math.abs(totals.difference)>0.01)throw new Error("قيد إعادة التصنيف غير متوازن. تم إيقاف التحويل.");
  const journal={id:journalId,number:journalNumberFor(dateValue,journalId),type:"journal",sourceType:"partnerCurrentAccountTransfer",sourceId:ownerUid+"--"+transactionId+"--"+transferId,ownerUid,partnerCurrentAccountUid:ownerUid,partnerCurrentAccountCode:config.code,custodyTransactionId:transactionId,transferDirection:direction,date:dateValue,description,reference:txt(transaction.reference||transactionId,120),currency:"EGP",amount,transferTreatment,lines,status:"pending_review",balance:totals,createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),title:description};
  const centers=(await adminRead("costCenters"))||{},validation=validateJournal(journal,chart,centers);
  if(validation.errors.length)throw new Error("قيد إعادة التصنيف غير صالح: "+validation.errors.join("؛ "));
  journal.balance=validation.balance;journal.errors=[];
  if(body.previewOnly===true)return {success:true,status:"preview",accountCode:config.code,partnerName:config.partnerName,preview:{id:journal.id,number:journal.number,date:journal.date,description:journal.description,amount:journal.amount,lines:journal.lines,balance:journal.balance}};
  const rootUpdates={};
  rootUpdates["financial/documents/"+journalId]=journal;
  rootUpdates["financial/reviewQueue/"+journalId]=reviewRecord(journal);
  rootUpdates["financial/audit/"+uid("AUD")]={action:"submit_partner_current_transfer_for_review",documentId:journalId,ownerUid,transactionId,partnerAccountCode:config.code,direction,uid:claims.sub,createdAt:now};
  const historyPath=path+"/partnerCurrentAccountTransferHistory/"+transferId;
  rootUpdates[historyPath]={id:transferId,direction,partnerUid:ownerUid,partnerName:config.partnerName,accountCode:config.code,journalId,amount,date:dateValue,status:"pending_review",transferTreatment,createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120)};
  rootUpdates[path+"/partnerCurrentAccountTransfer"]={...previousTransfer,active:currentState,pending:true,pendingDirection:direction,pendingJournalId:journalId,pendingTransferId:transferId,pendingAt:now,pendingBy:claims.sub,partnerUid:ownerUid,partnerName:config.partnerName,accountCode:config.code,accountName:config.name,lastDirection:direction,lastJournalId:journalId,transferTreatment,updatedAt:now,updatedBy:claims.sub};
  rootUpdates[path+"/partnerCurrentAccountTransferActive"]=currentState;
  rootUpdates[path+"/partnerCurrentAccountLastJournalId"]=journalId;
  if(!adminPatchRoot)throw new Error("خدمة الترحيل الموحد لجاري الشركاء غير متاحة.");
  await adminPatchRoot(rootUpdates);
  return {success:true,status:"pending_review",journalId,journalNumber:journal.number,accountCode:config.code,partnerName:config.partnerName,transactionId,transferTreatment};
 }
 if(action==="transferCashCustodyMovement"){
  if(profile.role!=="admin")throw new Error("تحويل حركات العهدة متاح لمدير النظام فقط.");
  const ownerUid=id(body.ownerUid),transactionId=id(body.transactionId),destinationOwnerUid=id(body.destinationOwnerUid);
  if(!ownerUid||!transactionId||!destinationOwnerUid||ownerUid===destinationOwnerUid)throw new Error("حدد صاحب العهدة الأصلية وصاحب العهدة المستفيدة بصورة صحيحة.");
  const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId;
  const transaction=adminReadRoot?await adminReadRoot(sourcePath):null;
  if(!transaction||(transaction.id&&transaction.id!==transactionId)||(transaction.ownerUid&&transaction.ownerUid!==ownerUid)||String(transaction.bookScope||"personal")!=="personal"||transaction.pairRole==="counterparty")throw new Error("حركة العهدة الأصلية غير موجودة أو غير قابلة للتحويل.");
  if(transaction.status!=="approved")throw new Error("يجب أن تكون حركة العهدة الأصلية معتمدة.");
  if(String(transaction.currency||"EGP").toUpperCase()!=="EGP")throw new Error("التحويل متاح حاليًا بالجنيه المصري فقط.");
  const transfer=transaction.cashCustodyTransfer||{},partnerTransfer=transaction.partnerCurrentAccountTransfer||{};
  if(partnerTransfer.pending===true||partnerTransfer.active===true)throw new Error("الحركة محولة بالفعل إلى جاري الشريك أو يوجد طلب تحويل قيد المراجعة.");
  if(transfer.pending===true||transfer.active===true)throw new Error("الحركة محولة بالفعل أو يوجد طلب تحويل لها قيد المراجعة.");
  const destinationUser=adminReadRoot?await adminReadRoot("users/"+destinationOwnerUid):null;
  if(!destinationUser||!["active","نشط","مفعل","enabled"].includes(String(destinationUser.status||"").toLowerCase()))throw new Error("صاحب العهدة المستفيدة غير موجود أو غير نشط.");
  const sourceJournalId=transaction.financialJournalId||transaction.financialDocumentId||await adminRead("cashCustodyJournalLinks/"+ownerUid+"/"+transactionId);
  if(!sourceJournalId)throw new Error("لا يوجد قيد محاسبي مرتبط بحركة العهدة. يجب ترحيل قيدها الأصلي أولاً.");
  const sourceJournal=await adminRead("journals/"+id(sourceJournalId))||await adminRead("documents/"+id(sourceJournalId));
  if(!sourceJournal||sourceJournal.status!=="posted")throw new Error("يجب ترحيل القيد الأصلي قبل تحويل الحركة.");
  const sourceLines=(sourceJournal.lines||[]).filter(line=>line&&String(line.accountCode)==="1220"&&line.partyType==="employeeCustody"&&String(line.partyId)===ownerUid&&(Number(line.debit||0)>0||Number(line.credit||0)>0));
  if(sourceLines.length!==1)throw new Error("تعذر تحديد سطر العهدة الأصلي بصورة آمنة.");
  const originalLine=sourceLines[0],chart=(await adminRead("chartOfAccounts"))||{},custodyAccount=chart["1220"];
  if(!custodyAccount||custodyAccount.isGroup||custodyAccount.active===false)throw new Error("حساب العهدة 1220 غير نشط أو غير قابل للترحيل.");
  const originalDebit=num(originalLine.debit||0),originalCredit=num(originalLine.credit||0),amount=rnd(originalDebit+originalCredit);
  if(amount<=0)throw new Error("قيمة الحركة الأصلية تساوي صفرًا.");
  const sourceUser=adminReadRoot?await adminReadRoot("users/"+ownerUid):null;
  const sourceName=txt(sourceUser&&(sourceUser.fullName||sourceUser.username||sourceUser.email)||ownerUid,160);
  const destinationName=txt(destinationUser.fullName||destinationUser.username||destinationUser.email||destinationOwnerUid,160);
  const description="تحويل عهدة من "+sourceName+" إلى "+destinationName+" — "+txt(transaction.description||transactionId,220);
  const projectCode=txt(transaction.projectCode||originalLine.projectCode||"",120),costCenterId=txt(originalLine.costCenterId||"",120),dateValue=date(new Date(now).toISOString().slice(0,10));
  const transferId=uid("CCT"),journalId=uid("CCT-JRN"),mirrorId=uid("CCT-MIR");
  const lines=[
   {accountCode:"1220",debit:originalDebit,credit:originalCredit,description,partyType:"employeeCustody",partyId:destinationOwnerUid,projectCode,costCenterId,reference:txt(transaction.reference||transactionId,120)},
   {accountCode:"1220",debit:originalCredit,credit:originalDebit,description,partyType:"employeeCustody",partyId:ownerUid,projectCode,costCenterId,reference:txt(transaction.reference||transactionId,120)}
  ];
  const totals=balance(lines);
  if(Math.abs(totals.difference)>0.01)throw new Error("قيد إعادة تصنيف العهدة غير متوازن.");
  const journal={id:journalId,number:journalNumberFor(dateValue,journalId),type:"journal",sourceType:"cashCustodyTransfer",sourceId:ownerUid+"--"+transactionId+"--"+transferId,ownerUid,destinationOwnerUid,destinationName,custodyTransactionId:transactionId,custodyTransferId:transferId,custodyMirrorId:mirrorId,date:dateValue,description,reference:txt(transaction.reference||transactionId,120),currency:"EGP",amount,lines,status:"pending_review",balance:totals,createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),title:description};
  const centers=(await adminRead("costCenters"))||{},validation=validateJournal(journal,chart,centers);
  if(validation.errors.length)throw new Error("قيد تحويل العهدة غير صالح: "+validation.errors.join("؛ "));
  journal.balance=validation.balance;journal.errors=[];
  if(body.previewOnly===true)return {success:true,status:"preview",destinationOwnerUid,destinationName,preview:{id:journal.id,number:journal.number,date:journal.date,description:journal.description,amount:journal.amount,lines:journal.lines,balance:journal.balance}};
  const mirror={...transaction,id:mirrorId,ownerUid:destinationOwnerUid,bookScope:"personal",status:"transfer_pending",pairRole:"counterparty",pairGroupId:transferId,linkedOwnerUid:ownerUid,linkedTransactionId:transactionId,counterparty:sourceName,counterpartyType:"user",counterpartyUid:ownerUid,counterpartyName:sourceName,description:"حركة عهدة محولة من "+sourceName+": "+txt(transaction.description||transactionId,220),financialReviewStatus:"pending_review",financialJournalId:journalId,cashCustodyTransfer:{active:false,pending:true,pendingJournalId:journalId,transferId,sourceOwnerUid:ownerUid,sourceTransactionId:transactionId}};
  const rootUpdates={};
  rootUpdates["financial/documents/"+journalId]=journal;
  rootUpdates["financial/reviewQueue/"+journalId]=reviewRecord(journal);
  rootUpdates["financial/audit/"+uid("AUD")]={action:"submit_cash_custody_transfer_for_review",documentId:journalId,ownerUid,destinationOwnerUid,transactionId,transferId,uid:claims.sub,createdAt:now};
  rootUpdates[sourcePath+"/cashCustodyTransfer"]={active:false,pending:true,pendingJournalId:journalId,transferId,destinationOwnerUid,destinationName,mirrorId,createdAt:now,createdBy:claims.sub};
  rootUpdates[sourcePath+"/cashCustodyTransferHistory/"+transferId]={id:transferId,journalId,destinationOwnerUid,destinationName,mirrorId,amount,date:dateValue,status:"pending_review",createdAt:now,createdBy:claims.sub};
  rootUpdates["cashCustodies/"+destinationOwnerUid+"/transactions/"+mirrorId]=mirror;
  if(!adminPatchRoot||!adminPatchRootAt)throw new Error("خدمة التحويل الموحد للعهد غير متاحة.");
  await adminPatchRoot(rootUpdates);
  return {success:true,status:"pending_review",journalId,journalNumber:journal.number,amount,destinationOwnerUid,destinationName};
 }
 if(action==="ocrProjectEvent"){
   const projectCode=id(body.projectCode||""),project=adminReadRoot?await adminReadRoot("projects/"+projectCode):null;
   if(!project)throw new Error("المشروع غير موجود أو لا يمكن الوصول إليه.");
   if(!hasPermission(profile,"projects","add")&&!hasPermission(profile,"projects","edit"))throw new Error("ليس لديك صلاحية تحليل مستندات أحداث المشروع.");
   if(!env.AI)throw new Error("Workers AI is not enabled.");
   const image=String(body.image||"");
   if(!/^data:image\/(png|jpeg|webp);base64,/i.test(image)||image.length>12*1024*1024)throw new Error("ارفع صورة JPG أو PNG أو WebP لا تتجاوز 9 MB.");
   const prompt="Read this Egyptian business document for a project event. Return ONLY valid JSON with fields documentKind (invoice, cheque, receipt, transfer, other), direction (purchase, sales, incoming, outgoing, unknown), date YYYY-MM-DD, invoiceNumber, checkNumber, documentNumber, referenceNo, issuerName, issuerTaxNumber, recipientName, recipientTaxNumber, partyName, taxNumber, amount, netTotal, taxAmount, total, currency, bankName, chequeDueDate, chequeDrawer, chequePayee, description. Determine invoice direction using company Egyptian tax registration number "+COMPANY_TAX_REGISTRATION_NUMBER+": when company is recipient/buyer return direction=purchase and partyName/taxNumber for issuer/supplier; when company is issuer/seller return direction=sales and partyName/taxNumber for recipient/customer. For cheques determine incoming or outgoing only from explicit drawer/payee evidence; never guess. Extract only visible values; do not invent information. Preserve Arabic and English. A human must review every field.";
   const out=await env.AI.run("@cf/meta/llama-4-scout-17b-16e-instruct",{messages:[{role:"user",content:[{type:"text",text:prompt},{type:"image_url",image_url:{url:image}}]}],max_tokens:1600,temperature:0.1});
   const raw=String(out&&out.response||"").trim(),first=raw.indexOf("{"),last=raw.lastIndexOf("}");
   if(first<0||last<=first)throw new Error("تعذر استخراج بيانات واضحة من المستند. أدخل البيانات يدويًا.");
   let extracted;try{extracted=JSON.parse(raw.slice(first,last+1));}catch(_){throw new Error("نتيجة قراءة المستند غير مكتملة. أدخل البيانات يدويًا.");}
   if(!extracted||typeof extracted!=="object"||Array.isArray(extracted))throw new Error("نتيجة قراءة المستند غير صالحة.");
   ["issuerTaxNumber","recipientTaxNumber","taxNumber"].forEach(key=>{if(extracted[key])extracted[key]=normalizeTaxRegistrationNumber(extracted[key]);});
   const issuerIsCompany=normalizeTaxRegistrationNumber(extracted.issuerTaxNumber)===COMPANY_TAX_REGISTRATION_NUMBER,recipientIsCompany=normalizeTaxRegistrationNumber(extracted.recipientTaxNumber)===COMPANY_TAX_REGISTRATION_NUMBER;
   if(issuerIsCompany&&!recipientIsCompany){extracted.direction="sales";extracted.partyName=extracted.recipientName||extracted.partyName||"";extracted.taxNumber=extracted.recipientTaxNumber||extracted.taxNumber||"";}
   else if(recipientIsCompany&&!issuerIsCompany){extracted.direction="purchase";extracted.partyName=extracted.issuerName||extracted.partyName||"";extracted.taxNumber=extracted.issuerTaxNumber||extracted.taxNumber||"";}
   return {success:true,extracted,needsHumanReview:true,projectCode,model:"llama-4-scout-17b-16e-instruct"};
  }
  if(action==="ocr"||action==="ocrText"){
  requireFinanceArea("invoices","add");
  if(!env.AI)throw new Error("Workers AI is not enabled.");
  const textOnly=action==="ocrText",pageNumber=Math.max(1,Math.floor(Number(body.pageNumber)||1)),totalPages=Math.max(pageNumber,Math.floor(Number(body.totalPages)||pageNumber));
  let content;
  if(textOnly){
   const invoiceText=String(body.text||"").trim();
   if(invoiceText.length<20||invoiceText.length>36000)throw new Error("نص صفحة PDF فارغ أو أكبر من الحد المسموح.");
   content=[{type:"text",text:"PDF page text:\n"+invoiceText}];
  }else{
   const image=String(body.image||"");
   if(!/^data:image\/(png|jpeg|webp);base64,/i.test(image)||image.length>12*1024*1024)throw new Error("ارفع صورة JPG أو PNG أو WebP لا تتجاوز 9 MB.");
   content=[{type:"image_url",image_url:{url:image}}];
  }
  const accounts=Array.isArray(body.expenseAccounts)?body.expenseAccounts.slice(0,80).map(x=>({code:txt(x&&x.code,32),name:txt(x&&x.name,120)})).filter(x=>x.code&&x.name):[];
  const prompt="Read this Egyptian e-invoice page "+pageNumber+" of "+totalPages+". Return only valid JSON with fields type (purchase or sales or unknown), internalIdValue, number, date YYYY-MM-DD, issuerName, issuerTaxNumber, recipientName, recipientTaxNumber, partyName, taxNumber, currency, netTotal, taxRate, taxAmount, total, discount, items array. IMPORTANT INVOICE NUMBER RULE: when the document contains the label 'Internal id' (case-insensitive, optional spaces and either colon style), read ONLY the first contiguous numeric digit sequence immediately to the right of that label on THE SAME HORIZONTAL ROW. Return digits only in internalIdValue and number. Example: 'Internal ID: 13672 EXTRA COLUMN 999' means number='13672' only. Stop at the first non-digit. Ignore letters, slashes, labels, spaces and all other nearby numbers. This same-row token takes priority over any other serial, UUID, receipt ID or AI guess. The company's Egyptian tax registration number is "+COMPANY_TAX_REGISTRATION_NUMBER+". Read the two party blocks separately: Issuer (From) is the document issuer/seller; Recipients (To) is the recipient/buyer. Determine direction from exact tax-number match: when the company number appears in Recipients (To), this is a PURCHASE invoice received by the company from the Issuer; when the company number appears in Issuer (From), this is a SALES invoice issued by the company to the Recipient. In these cases set type accordingly, and set partyName and taxNumber to the OTHER party (supplier for purchase, customer for sales), not our own company. Do not infer direction from words like Total Sales Amount, item descriptions, or filename. If neither party tax number matches the company number, return the separately extracted issuer/recipient fields and use explicit invoice roles only; otherwise type=unknown. Each item must include description, quantity, unit, unitPrice, discount, kind (stock or service), itemCode if printed, and suggestedExpenseCode if it is an expense and a matching code exists in the allowed account list. Classify as stock ONLY goods that should enter inventory for resale or production. Classify maintenance, repairs, training, cleaning, pantry, hospitality, stationery, office supplies, transport, utilities, consulting and similar consumed services/costs as service. Allowed expense accounts: "+JSON.stringify(accounts)+". Select suggestedExpenseCode only from this list. This is one page of a possibly multi-page invoice: extract header fields when visible and only the line items actually visible on this page. Do not invent unreadable values. Preserve Arabic and English. Human review is mandatory.";
  const messages=[{role:"user",content:[{type:"text",text:prompt},...content]}];
  const out=await env.AI.run("@cf/meta/llama-4-scout-17b-16e-instruct",{messages,max_tokens:2200,temperature:0.1});
  let raw=String(out&&out.response||"").trim();const first=raw.indexOf("{"),last=raw.lastIndexOf("}");
  if(first<0||last<=first)throw new Error("تعذر استخراج بيانات واضحة من الفاتورة. أدخل البيانات يدويًا.");
  let data;try{data=JSON.parse(raw.slice(first,last+1));}catch(_){throw new Error("نتيجة قراءة الفاتورة غير مكتملة. أدخل البيانات يدويًا.");}
  if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("نتيجة قراءة الفاتورة غير صالحة.");
  const etaParties=textOnly?extractEtaInvoiceParties(body.text):{};
  const internalInvoiceNumber=extractInternalInvoiceNumber(textOnly?body.text:"Internal ID: "+String(data.internalIdValue||data.number||""));
  if(internalInvoiceNumber)data.number=internalInvoiceNumber;
  delete data.internalIdValue;
  ["issuerName","issuerTaxNumber","recipientName","recipientTaxNumber"].forEach(key=>{if(etaParties[key])data[key]=etaParties[key];else if(key.endsWith("TaxNumber"))data[key]=normalizeTaxRegistrationNumber(data[key]);});
  const issuerIsCompany=normalizeTaxRegistrationNumber(data.issuerTaxNumber)===COMPANY_TAX_REGISTRATION_NUMBER;
  const recipientIsCompany=normalizeTaxRegistrationNumber(data.recipientTaxNumber)===COMPANY_TAX_REGISTRATION_NUMBER;
  if(issuerIsCompany&&!recipientIsCompany){data.type="sales";data.partyName=data.recipientName||data.partyName||"";data.taxNumber=data.recipientTaxNumber||data.taxNumber||"";data.companyPartyRole="issuer";}
  else if(recipientIsCompany&&!issuerIsCompany){data.type="purchase";data.partyName=data.issuerName||data.partyName||"";data.taxNumber=data.issuerTaxNumber||data.taxNumber||"";data.companyPartyRole="recipient";}
  return {success:true,extracted:data,needsHumanReview:true,pageNumber,totalPages,model:"llama-4-scout-17b-16e-instruct"};
 }
 if(action==="saveMaster"){
  const kind=txt(body.kind,32),allowed=["chartOfAccounts","costCenters","items","itemGroups","warehouses","bankAccounts","taxCodes","parties","financingParties","securityDepositParties","employeeAdvances","employeeCustodies"];
  if(!allowed.includes(kind))throw new Error("Unsupported master data type.");
  const item=body.item||{},code=masterCodeId(item.code,kind),originalCode=body.originalCode?id(body.originalCode):code;
  item.code=code;
  const permissionArea=financeAreaForMaster(kind);
  if(kind==="warehouses"&&originalCode==="default"&&code!=="default")throw new Error("لا يمكن تغيير كود المخزن الافتراضي؛ استخدم مخزنًا إضافيًا بدلًا منه.");
  if(kind==="warehouses"&&code==="default"){item.active=true;item.isSystem=true;}
  let previous=body.originalCode?await adminRead(kind+"/"+originalCode):null;
  if(body.originalCode&&!previous&&kind==="parties"&&adminReadRoot){
   previous=await adminReadRoot("clients/"+originalCode)||await adminReadRoot("vendors/"+originalCode);
  }
  if(body.originalCode&&!previous)throw new Error("السجل المراد تعديله لم يعد موجودًا. حدّث القائمة ثم حاول مرة أخرى.");
  const sameKey=Boolean(body.originalCode)&&originalCode===code;
  const target=sameKey?previous:await adminRead(kind+"/"+code);
  if(kind==="chartOfAccounts"&&((previous&&previous.isComputed===true)||(target&&target.isComputed===true)))throw new Error("حساب صافي أرباح العام محسوب تلقائيًا ولا يمكن تعديله يدويًا.");
  if(target&&!sameKey&&kind!=="parties")throw new Error("هذا الكود مسجل بالفعل. اختر كودًا غير مستخدم.");
  if(kind==="parties"&&target&&target.partyType&&target.partyType!==item.partyType)throw new Error("هذا الكود مسجل بالفعل لنوع طرف مختلف.");
  if(!txt(item.name,180))throw new Error("الاسم مطلوب");
  requireFinanceMaster(kind,previous?"edit":"add");
  if(!previous&&target&&kind!=="parties")throw new Error("هذا الكود مسجل بالفعل. اختر كودًا آخر حتى لا يتم استبدال بياناته.");
  if(previous&&!sameKey){
   const usages=await findMasterReferences(ctx,kind,originalCode,previous.partyType||item.partyType||"");
   if(usages.length)throw new Error("لا يمكن تغيير الكود "+originalCode+" لأنه مرتبط بـ: "+usages.join("، ")+". يمكنك تعديل الاسم وباقي البيانات مع الاحتفاظ بالكود حتى لا تتأثر الحركات والتقارير.");
  }
  if(kind==="chartOfAccounts"){
   if(!["asset","liability","equity","revenue","expense"].includes(item.type)||!["debit","credit"].includes(item.nature))throw new Error("نوع أو طبيعة الحساب غير صحيحة");
   if(item.isGroup&&item.allowPosting)throw new Error("الحساب التجميعي لا يقبل الترحيل");
   const chart=(await adminRead("chartOfAccounts"))||{};
   const parentCode=String(item.parentCode||"").trim()?id(item.parentCode):"";
   if(parentCode){
    if(parentCode===code)throw new Error("لا يجوز أن يكون الحساب أبًا لنفسه.");
    const parent=chart[parentCode];
    if(!parent||!parent.isGroup)throw new Error("الحساب الأب يجب أن يكون حسابًا تجميعيًا موجودًا.");
    const visited=new Set([code]);let cursor=parent,depth=0;
    while(cursor){
     const cursorCode=id(cursor.code||"");
     if(cursorCode&&visited.has(cursorCode))throw new Error("تغيير الحساب الأب ينشئ دورة غير مسموح بها في تسلسل الحسابات.");
     if(cursorCode)visited.add(cursorCode);
     const ancestorCode=String(cursor.parentCode||"").trim();
     if(!ancestorCode||!chart[id(ancestorCode)])break;
     cursor=chart[id(ancestorCode)];
     if(++depth>100)throw new Error("تسلسل الحسابات يتجاوز الحد الآمن للمستويات.");
    }
    item.parentCode=parentCode;
   }else item.parentCode="";
   if(previous&&previous.isGroup===true&&item.isGroup!==true){
    const child=Object.entries(chart).find(([childCode,account])=>childCode!==code&&account&&String(account.parentCode||"")===code);
    if(child)throw new Error("لا يمكن تحويل حساب تجميعي إلى حساب تفصيلي لأنه يحتوي على حساب فرعي: "+String(child[0])+". انقل الحسابات الفرعية أولًا.");
   }
  }
  if(kind==="items"){
   if(!["stock","consumable","spare_part","finished_good","raw_material","office_supply"].includes(item.itemType||"stock"))throw new Error("حدد تصنيف الصنف المخزني.");
   if(item.groupCode){const group=await adminRead("itemGroups/"+id(item.groupCode));if(!group)throw new Error("مجموعة الصنف غير موجودة. أضف المجموعة أولاً.");}
  }
  if(kind==="itemGroups"&& !["raw_material","finished_good","spare_part","consumable","office_supply","packaging","other"].includes(item.groupType||"other"))throw new Error("حدد نوع مجموعة الأصناف.");
  if(kind==="taxCodes"){
   if(!["vat_input","vat_output","withholding","addition"].includes(item.taxType))throw new Error("حدد نوع الضريبة بصورة صحيحة.");
   const rate=Number(item.rate);if(!Number.isFinite(rate)||rate<0||rate>100)throw new Error("نسبة الضريبة يجب أن تكون من 0 إلى 100.");
  }
  if(kind==="employeeAdvances"||kind==="employeeCustodies"){
   const employeeUid=String(item.employeeUid||"").trim();
   if(employeeUid){
    const employee=adminReadRoot?await adminReadRoot("users/"+id(employeeUid)):null;
    if(!employee)throw new Error("الموظف المرتبط غير موجود في سجل المستخدمين. اترك الحقل فارغًا أو اختر مستخدمًا صحيحًا.");
    if(previous&&String(previous.employeeUid||"")!==employeeUid){const usages=await findMasterReferences(ctx,kind,originalCode);if(usages.length)throw new Error("لا يمكن تغيير أو فك ربط الموظف عن الكود لوجود حركات سابقة: "+usages.join("، ")+".");}
    const registry=(await adminRead(kind))||{};
    const duplicate=Object.values(registry).find(record=>record&&record.active!==false&&String(record.employeeUid||"")===employeeUid&&String(record.code||"")!==String(originalCode));
    if(duplicate)throw new Error("يوجد كود نشط لهذا الموظف بالفعل في "+(kind==="employeeAdvances"?"دليل السلف":"دليل العهد")+" ("+String(duplicate.code||"")+"). عدّل الكود الموجود بدلًا من إنشاء سجل مكرر.");
    item.employeeUid=employeeUid;
    item.employeeName=txt(employee.fullName||employee.username||employee.email||employeeUid,180);
   }else{
    delete item.employeeUid;
    delete item.employeeName;
    if(previous&&previous.employeeUid){const usages=await findMasterReferences(ctx,kind,originalCode);if(usages.length)throw new Error("لا يمكن فك ربط الموظف عن الكود لوجود حركات سابقة: "+usages.join("، ")+".");}
   }
  }
  if(kind==="bankAccounts"){
   const account=await adminRead("chartOfAccounts/"+id(item.accountCode||code));
   if(!account||account.isGroup||account.active===false||account.type!=="asset")throw new Error("اربط حساب البنك بحساب أصول نشطًا وقابلًا للترحيل في دليل الحسابات.");
   if(String(account.subledgerType||"")!=="bankAccount")throw new Error("حساب البنوك المحدد يجب أن يكون مرتبطًا بالأستاذ التحليلي للبنوك على الحساب 1120.");
   item.currency=String(item.currency||"EGP").toUpperCase();
   if(!["EGP","USD"].includes(item.currency))throw new Error("عملة الحساب البنكي يجب أن تكون EGP أو USD.");
   if(item.isDefault===true&&item.code!==DEFAULT_BANK_ACCOUNT_CODE)throw new Error("الحساب الافتراضي للقيود هو BDE-EGP فقط. يمكن إضافة حسابات بنكية أخرى دون تعيينها كافتراضية.");
   item.isDefault=item.code===DEFAULT_BANK_ACCOUNT_CODE;
   if(item.isDefault&&item.currency!=="EGP")throw new Error("الحساب البنكي الافتراضي للقيود يجب أن يكون بالجنيه المصري.");
  }
  let saved={...(previous||{}),...item,code,name:txt(item.name,180),active:item.active!==false,createdAt:(previous&&previous.createdAt)||item.createdAt||now,createdBy:(previous&&previous.createdBy)||item.createdBy||claims.sub,updatedAt:now,updatedBy:claims.sub};
  const audit={action:previous?"update_master":"save_master",kind,code,originalCode:previous?originalCode:"",uid:claims.sub,createdAt:now};
  let linkedExisting=false;
  const updates={};
  if(kind==="parties"){
   if(!["customer","vendor"].includes(item.partyType))throw new Error("حدد نوع الطرف: عميل أو مورد.");
   if(!txt(item.code,120)||!txt(item.name,180))throw new Error("كود واسم المورد/العميل مطلوبان.");
   if(!adminReadRoot||!adminPatchRoot)throw new Error("خدمة سجل العملاء والموردين غير متاحة.");
   const [currentCustomer,currentVendor,targetCustomer,targetVendor]=await Promise.all([
    adminReadRoot("clients/"+originalCode),adminReadRoot("vendors/"+originalCode),
    body.originalCode&&!sameKey?adminReadRoot("clients/"+code):Promise.resolve(null),
    body.originalCode&&!sameKey?adminReadRoot("vendors/"+code):Promise.resolve(null)
   ]);
   const correctParty=item.partyType==="customer"?currentCustomer:currentVendor;
   const oppositeParty=item.partyType==="customer"?currentVendor:currentCustomer;
   if(targetCustomer||targetVendor)throw new Error("الكود الجديد مستخدم بالفعل في سجل العملاء أو الموردين.");
   if(oppositeParty)throw new Error("هذا الكود مستخدم بالفعل في سجل "+(item.partyType==="customer"?"الموردين":"العملاء")+".");
   const partyNameOf=p=>String(p&&(p.name||p.companyName||p.legalName||p.supplierName||p.vendorName||p.customerName||p.clientName)||"").trim();
   const taxOf=p=>String(p&&(p.taxNumber||p.taxRegistrationNumber||p.registrationNumber||p.registrationNo||p.vatNumber||p.taxId)||"").replace(/[^0-9]/g,"");
   const mergedPrevious=previous||target||correctParty||{};
   if(mergedPrevious.partyType&&mergedPrevious.partyType!==item.partyType)throw new Error("لا يمكن تحويل سجل العميل إلى مورد أو العكس بعد إنشائه؛ أنشئ سجلًا جديدًا بالنوع الصحيح.");
   if(!previous&&partyNameOf(correctParty)&&partyNameOf(correctParty)!==txt(item.name,180)&&!(taxOf(correctParty)&&taxOf(item)&&taxOf(correctParty)===taxOf(item)))throw new Error("كود المورد/العميل موجود باسم أو رقم ضريبي مختلف في السجل الرئيسي.");
   linkedExisting=Boolean((target||correctParty)&&!previous);
   const supplied=Object.fromEntries(Object.entries(item).filter(([,value])=>value!==undefined&&value!==null&&value!==""));
   saved={...(correctParty||{}),...(target||{}),...(previous||{}),...supplied,code,name:txt(item.name,180),partyType:item.partyType,active:item.active!==false,createdAt:(previous&&previous.createdAt)||(target&&target.createdAt)||(correctParty&&correctParty.createdAt)||now,createdBy:(previous&&previous.createdBy)||(target&&target.createdBy)||(correctParty&&correctParty.createdBy)||claims.sub,updatedAt:now,updatedBy:claims.sub};
   if(!saved.taxNumber&&saved.taxRegistrationNumber)saved.taxNumber=saved.taxRegistrationNumber;
   if(!saved.taxRegistrationNumber&&saved.taxNumber)saved.taxRegistrationNumber=saved.taxNumber;
   const root=saved.partyType==="customer"?"clients":"vendors";
   saved.companyName=saved.companyName||saved.name;
   if(previous&&!sameKey){
    if(!adminPatchRootAt)throw new Error("خدمة تحديث سجل العملاء والموردين غير متاحة.");
    await adminPatchRootAt(root,{[code]:saved,[originalCode]:null});
   }else{
    await adminPutRoot(root+"/"+code,saved);
   }
   updates["parties/"+code]=saved;
   if(previous&&!sameKey)updates["parties/"+originalCode]=null;
  }else{
   updates[kind+"/"+code]=saved;
   if(previous&&!sameKey)updates[kind+"/"+originalCode]=null;
  }
  updates["audit/"+uid("AUD")]=audit;
  await adminPatch(updates);
  const persisted=await adminRead(kind+"/"+code);
  if(!persisted||String(persisted.code||code)!==code)throw new Error("تعذر التأكد من حفظ السجل. حدّث القائمة قبل إعادة المحاولة.");
  return {success:true,item:saved,linkedExisting:kind==="parties"&&linkedExisting,created:!previous&&!target};
 }
 if(action==="deleteMasters"){
  const kind=txt(body.kind,32),allowed=["chartOfAccounts","costCenters","items","itemGroups","warehouses","bankAccounts","taxCodes","parties","financingParties","securityDepositParties","employeeAdvances","employeeCustodies"];
  if(!allowed.includes(kind))throw new Error("Unsupported master data type.");
  const rawCodes=Array.isArray(body.codes)?body.codes:[];
  const codes=Array.from(new Set(rawCodes.map(value=>id(value))));
  if(!codes.length)throw new Error("حدد سجلًا واحدًا على الأقل للحذف.");
  if(codes.length>50)throw new Error("الحد الأقصى 50 سجلًا في عملية الحذف المتعدد.");
  requireFinanceMaster(kind,"delete");
  const now=Date.now(),updates={},rootUpdates={},results=[];
  let deleted=0,deactivated=0,notFound=0,failed=0;
  const rootName=kind==="parties"?(body.partyType==="vendor"?"vendors":"clients"):"";
  if(kind==="parties"&&!["customer","vendor"].includes(body.partyType))throw new Error("حدد نوع الأطراف قبل الحذف المتعدد.");
  for(const code of codes){
   try{
    let existing=await adminRead(kind+"/"+code);
    if(kind==="parties"&&adminReadRoot){
     const rootRecord=await adminReadRoot(rootName+"/"+code);
     existing=existing||rootRecord;
    }
    if(!existing){notFound++;results.push({code,status:"not_found"});continue;}
    if(kind==="chartOfAccounts"&&existing.isComputed===true)throw new Error("حساب صافي أرباح العام محسوب تلقائيًا ولا يمكن حذفه.");
    if(kind==="parties"&&existing.partyType&&existing.partyType!==body.partyType)throw new Error("نوع الطرف لا يطابق القائمة المحددة.");
    const usages=await findMasterReferences(ctx,kind,code,kind==="parties"?body.partyType:"");
    const updatedRecord={...existing,code,active:false,updatedAt:now,updatedBy:claims.sub};
    const wasReferenced=usages.length>0;
    updates[kind+"/"+code]=wasReferenced?updatedRecord:null;
    updates["audit/"+uid("AUD")]={action:wasReferenced?"deactivate_master":"delete_master",kind,code,uid:claims.sub,createdAt:now,...(wasReferenced?{references:usages}:{})};
    if(kind==="parties")rootUpdates[code]=wasReferenced?updatedRecord:null;
    if(wasReferenced){deactivated++;results.push({code,status:"deactivated",references:usages});}
    else{deleted++;results.push({code,status:"deleted"});}
   }catch(error){
    failed++;results.push({code,status:"failed",error:String(error&&error.message||error)});
   }
  }
  if(kind==="parties"&&Object.keys(rootUpdates).length){
   if(!adminPatchRootAt)throw new Error("خدمة سجل العملاء والموردين غير متاحة.");
   await adminPatchRootAt(rootName,rootUpdates);
  }
  if(Object.keys(updates).length)await adminPatch(updates);
  return {success:failed===0,kind,requested:codes.length,deleted,deactivated,notFound,failed,results};
 }
 if(action==="deleteMaster"){
  const kind=txt(body.kind,32),allowed=["chartOfAccounts","costCenters","items","itemGroups","warehouses","bankAccounts","taxCodes","parties","financingParties","securityDepositParties","employeeAdvances","employeeCustodies"];
  if(!allowed.includes(kind))throw new Error("Unsupported master data type.");
  const code=id(body.code);
  if(kind==="warehouses"&&code==="default")throw new Error("لا يمكن حذف المخزن الافتراضي؛ استخدم مخزنًا إضافيًا بدلًا منه.");
  let existing=await adminRead(kind+"/"+code);
  let crmCustomer=null,crmVendor=null;
  if(kind==="parties"&&adminReadRoot){
   [crmCustomer,crmVendor]=await Promise.all([adminReadRoot("clients/"+code),adminReadRoot("vendors/"+code)]);
   existing=existing||crmCustomer||crmVendor;
  }
  if(!existing)throw new Error("السجل غير موجود أو تم حذفه بالفعل.");
  if(kind==="chartOfAccounts"&&existing.isComputed===true)throw new Error("حساب صافي أرباح العام محسوب تلقائيًا ولا يمكن حذفه.");
  requireFinanceMaster(kind,"delete");
  const partyType=existing.partyType||(crmVendor?"vendor":"customer");
  const usages=await findMasterReferences(ctx,kind,code,partyType);
  const now=Date.now();
  const updated={...existing,code,active:false,updatedAt:now,updatedBy:claims.sub};
  if(usages.length){
   updated.deactivatedAt=now;updated.deactivatedBy=claims.sub;
   const updates={};
   updates[kind+"/"+code]=updated;
   updates["audit/"+uid("AUD")]={action:"deactivate_master",kind,code,uid:claims.sub,createdAt:now,references:usages};
   if(kind==="parties"){
    const root=partyType==="vendor"?"vendors":"clients";
    if(!adminPatchRootAt)throw new Error("خدمة تحديث سجل العملاء والموردين غير متاحة.");
    await adminPatchRootAt(root,{[code]:updated});
   }
   await adminPatch(updates);
   return {success:true,deleted:false,deactivated:true,code,references:usages,item:updated};
  }
  const updates={[kind+"/"+code]:null};
  updates["audit/"+uid("AUD")]={action:"delete_master",kind,code,uid:claims.sub,createdAt:now};
  if(kind==="parties"){
   if(!adminPatchRootAt)throw new Error("خدمة تحديث سجل العملاء والموردين غير متاحة.");
   await adminPatchRootAt("clients",{[code]:null});
   await adminPatchRootAt("vendors",{[code]:null});
  }
  await adminPatch(updates);
  return {success:true,deleted:true,deactivated:false,code,references:[]};
 }
 if(action==="importMasters"){
  const kind=txt(body.kind,32),allowed=["chartOfAccounts","costCenters","items","itemGroups","warehouses","bankAccounts","taxCodes","parties","financingParties","securityDepositParties","employeeAdvances","employeeCustodies"];
  if(!allowed.includes(kind))throw new Error("Unsupported master data import type.");
  requireFinanceMaster(kind,"add");
  const sourceRows=Array.isArray(body.rows)?body.rows:[];
  if(!sourceRows.length)throw new Error("ملف الاستيراد لا يحتوي على صفوف.");
  if(sourceRows.length>500)throw new Error("الحد الأقصى 500 سجل في عملية الاستيراد الواحدة.");
  const existing=(await adminRead(kind))||{},groups=(await adminRead("itemGroups"))||{},seen=new Set(),seenEmployeeUids=new Set(),updates={},rootUpdates={};
  const partyRoot=kind==="parties"?(body.partyType==="customer"?"clients":body.partyType==="vendor"?"vendors":""):"";
  if(kind==="parties"&&!partyRoot)throw new Error("حدد هل ملف الأطراف للعملاء أم الموردين.");
  const legacy=partyRoot&&adminReadRoot?(await adminReadRoot(partyRoot))||{}:{};
  const otherLegacy=partyRoot&&adminReadRoot?(await adminReadRoot(partyRoot==="clients"?"vendors":"clients"))||{}:{};
  let count=0,created=0,updated=0,unchanged=0;
  for(let i=0;i<sourceRows.length;i++){
   const row=sourceRows[i]||{},code=masterCodeId(row.code,kind),name=txt(row.name,180);
   row.code=code;
   if(!name)throw new Error("الصف "+(i+2)+": الاسم مطلوب.");
   if(seen.has(code))throw new Error("الصف "+(i+2)+": الكود "+code+" مكرر داخل الملف.");
   if(kind==="parties"&&otherLegacy&&otherLegacy[code])throw new Error("الصف "+(i+2)+": الكود "+code+" مسجل بالفعل كنوع طرف مختلف.");
   const rootPrevious=kind==="parties"?(legacy&&legacy[code]||null):null;
   const financePrevious=existing[code]||null;
   const previous=financePrevious||rootPrevious;
   if(kind==="chartOfAccounts"&&previous&&previous.isComputed===true)throw new Error("الصف "+(i+2)+": حساب صافي أرباح العام محسوب تلقائيًا ولا يمكن تعديله بالاستيراد.");
   if(previous&&kind==="parties"&&previous.partyType&&previous.partyType!==body.partyType)throw new Error("الصف "+(i+2)+": الكود "+code+" مسجل بنوع طرف مختلف.");
   seen.add(code);
   if(kind==="chartOfAccounts"){
    if(!["asset","liability","equity","revenue","expense"].includes(row.type)||!["debit","credit"].includes(row.nature))throw new Error("الصف "+(i+2)+": نوع أو طبيعة الحساب غير صحيحة.");
    if(row.parentCode){const parent=await adminRead("chartOfAccounts/"+id(row.parentCode));if(!parent||!parent.isGroup)throw new Error("الصف "+(i+2)+": الحساب الأب يجب أن يكون مجموعة موجودة.");}
    if(row.isGroup===true||String(row.isGroup).toLowerCase()==="true"||String(row.isGroup)==="1")row.isGroup=true;else row.isGroup=false;
   }
   if(kind==="items"){
    if(!["stock","consumable","spare_part","finished_good","raw_material","office_supply"].includes(row.itemType||"stock"))throw new Error("الصف "+(i+2)+": تصنيف الصنف المخزني غير صحيح.");
    if(row.groupCode&&!groups[row.groupCode])throw new Error("الصف "+(i+2)+": مجموعة الصنف "+row.groupCode+" غير موجودة.");
   }
   if(kind==="itemGroups"&&!["raw_material","finished_good","spare_part","consumable","office_supply","packaging","other"].includes(row.groupType||"other"))throw new Error("الصف "+(i+2)+": نوع مجموعة الأصناف غير صحيح.");
   if(kind==="bankAccounts"){const account=await adminRead("chartOfAccounts/"+id(row.accountCode||code));if(!account||account.isGroup||account.active===false)throw new Error("الصف "+(i+2)+": حساب البنك المحاسبي غير موجود أو غير قابل للترحيل.");}
   if(kind==="taxCodes"&&!["vat_input","vat_output","withholding","addition"].includes(row.taxType))throw new Error("الصف "+(i+2)+": نوع الضريبة غير صحيح.");
   if(kind==="employeeAdvances"||kind==="employeeCustodies"){
    const employeeUid=String(row.employeeUid||"").trim();
    if(employeeUid){
     const employee=adminReadRoot?await adminReadRoot("users/"+id(employeeUid)):null;
     if(!employee)throw new Error("الصف "+(i+2)+": كود الموظف غير موجود. اترك الربط فارغًا أو اختر مستخدمًا صحيحًا.");
     if(seenEmployeeUids.has(employeeUid))throw new Error("الصف "+(i+2)+": الموظف نفسه مكرر داخل الملف.");
     seenEmployeeUids.add(employeeUid);
     const duplicate=Object.values(existing).find(record=>record&&record.active!==false&&String(record.employeeUid||"")===employeeUid&&String(record.code||"")!==code);
     if(duplicate)throw new Error("الصف "+(i+2)+": يوجد كود آخر للموظف نفسه ("+String(duplicate.code||"")+").");
     if(previous&&String(previous.employeeUid||"")!==employeeUid){const usages=await findMasterReferences(ctx,kind,code);if(usages.length)throw new Error("الصف "+(i+2)+": لا يمكن تغيير الموظف المرتبط بالكود "+code+" لوجود حركات سابقة: "+usages.join("، ")+".");}
     row.employeeName=txt(employee.fullName||employee.username||employee.email||employeeUid,180);
    }
   }
   // Empty spreadsheet cells mean "leave the current value unchanged"; false and zero remain valid updates.
   const supplied=Object.fromEntries(Object.entries(row).filter(([,value])=>value!==undefined&&value!==null&&value!==""));
   const changed=!previous||Object.entries(supplied).some(([field,value])=>JSON.stringify(previous[field])!==JSON.stringify(value));
   const saved={
    ...(previous||{}),...supplied,code,name,
    active:previous?previous.active!==false:row.active!==false,
    createdAt:(previous&&previous.createdAt)||now,
    createdBy:(previous&&previous.createdBy)||claims.sub,
    updatedAt:changed?now:(previous&&previous.updatedAt)||now,
    updatedBy:changed?claims.sub:(previous&&previous.updatedBy)||claims.sub
   };
   if(kind==="parties"){
    saved.partyType=body.partyType;
    saved.companyName=saved.companyName||saved.name;
    if(!saved.taxNumber&&saved.taxRegistrationNumber)saved.taxNumber=saved.taxRegistrationNumber;
    if(!saved.taxRegistrationNumber&&saved.taxNumber)saved.taxRegistrationNumber=saved.taxNumber;
   }
   const financeChanged=!financePrevious||Object.entries(supplied).some(([field,value])=>JSON.stringify(financePrevious[field])!==JSON.stringify(value));
   if(financeChanged||!financePrevious)updates[kind+"/"+code]=saved;
   if(kind==="parties"){
    const rootChanged=!rootPrevious||Object.entries(supplied).some(([field,value])=>JSON.stringify(rootPrevious[field])!==JSON.stringify(value));
    if(rootChanged)rootUpdates[code]=saved;
   }
   if(previous){if(changed)updated++;else unchanged++;}else created++;
   count++;
  }
  const audit={action:"import_masters_upsert",kind,count,created,updated,unchanged,uid:claims.sub,createdAt:now};
  if(kind==="parties"){
   if(!adminPatchRootAt)throw new Error("خدمة سجل العملاء والموردين غير متاحة.");
   if(Object.keys(rootUpdates).length)await adminPatchRootAt(partyRoot,rootUpdates);
   if(Object.keys(updates).length)await adminPatch(updates);
   await adminPatch({["audit/"+uid("AUD")]:audit});
  }else{
   updates["audit/"+uid("AUD")]=audit;
   await adminPatch(updates);
  }
  return {success:true,kind,count,created,updated,unchanged};
 }
 if(action==="submitProjectEvent"){
  const projectCode=id(body.projectCode),submitted=body.event&&typeof body.event==="object"&&!Array.isArray(body.event)?body.event:{};
  const eventId=id(submitted.id||uid("PRJ-EVT")),project=adminReadRoot?await adminReadRoot("projects/"+projectCode):null;
  if(!project||typeof project!=="object")throw new Error("المشروع غير موجود أو لا يمكن الوصول إلى ملفه.");
  const projectEvents=project.events&&typeof project.events==="object"?project.events:{},previous=projectEvents[eventId]||null;
  requirePermission(profile,"projects",previous?"edit":"add");
  const actionCode=txt(submitted.actionCode||"general_note",80),partyType=txt(submitted.partyType||"",16);let partyCode=txt(submitted.partyCode||"",120);
  const partyTypeValid=["vendor","client",""].includes(partyType);
  if(!partyTypeValid)throw new Error("نوع الطرف المرتبط بالحدث غير صحيح.");
  const amount=num(submitted.amount||0),settledAmount=num(submitted.settledAmount||0),invoiceTaxAmount=num(submitted.taxAmount||0),submittedNetTotal=num(submitted.netTotal||0),dateValue=date(submitted.date||"");
  await assertYearOpen(dateValue);
   const isInvoiceEvent=actionCode==="supplier_invoice"||actionCode==="customer_invoice";
   const invoiceNetTotal=isInvoiceEvent?(submittedNetTotal>0?submittedNetTotal:rnd(amount-invoiceTaxAmount)):amount;
   if(isInvoiceEvent&&(amount<=0||invoiceTaxAmount<0||invoiceNetTotal<0||Math.abs(invoiceNetTotal+invoiceTaxAmount-amount)>0.01))throw new Error("راجع إجمالي الفاتورة وصافيها والضريبة؛ يجب أن يساوي صافي الفاتورة + الضريبة الإجمالي بفارق لا يتجاوز قرشًا واحدًا.");
  const configuredEffects={
   purchase_order:"payable",supplier_commitment:"payable",supplier_invoice:"payable",
   customer_receivable:"receivable",customer_invoice:"receivable",payment_request:"receivable",retention_due:"receivable",
   supplier_payment:"cash_out",cash_payment:"cash_out",bank_transfer_out:"cash_out",cheque_issued:"cheque_outstanding",cheque_cleared_out:"cash_out",advance_paid:"cash_out",
   customer_collection:"cash_in",customer_refund:"cash_out",supplier_refund:"cash_in",cash_received:"cash_in",bank_transfer_in:"cash_in",cheque_received:"cheque_in_transit",cheque_cleared_in:"cash_in",advance_received:"cash_in"
  };
  let effect=configuredEffects[actionCode]||"none";
  const requestedPaymentMethod=txt(submitted.paymentMethod||"",40);
  if(effect==="cash_out"&&requestedPaymentMethod==="cheque"&&actionCode!=="cheque_cleared_out")effect="cheque_outstanding";
  if(effect==="cash_in"&&requestedPaymentMethod==="cheque"&&actionCode!=="cheque_cleared_in")effect="cheque_in_transit";
  if(amount<=0)effect="none";
  const currency=txt(submitted.currency||project.currency||"EGP",3).toUpperCase();
  const event={
   ...(previous||{}),...submitted,id:eventId,projectCode,type:effect==="cash_in"?"customer_collection":effect==="cash_out"?"supplier_payment":effect==="receivable"?"customer_receivable":effect==="payable"?"supplier_commitment":actionCode,
   actionCode,actionName:txt(submitted.actionName||actionCode,180),financialEffect:effect,date:dateValue,dueDate:txt(submitted.dueDate||"",10),
   partyType,partyCode,isGoods:submitted.isGoods===true,referenceNo:txt(submitted.referenceNo||"",120),quantity:num(submitted.quantity||0),unit:txt(submitted.unit||"",40),
   amount,netTotal:isInvoiceEvent?invoiceNetTotal:num(submitted.netTotal||0),taxAmount:isInvoiceEvent?invoiceTaxAmount:num(submitted.taxAmount||0),settledAmount,currency,status:txt(submitted.status||"open",40),paymentMethod:txt(submitted.paymentMethod||"",40),
   responsible:txt(submitted.responsible||"",120),priority:txt(submitted.priority||"normal",20),note:txt(submitted.note||"",2000),
   createdBy:previous&&previous.createdBy||claims.sub,createdByName:previous&&previous.createdByName||txt(profile.fullName||profile.username||profile.email,120),
   createdAt:previous&&previous.createdAt||now,updatedAt:previous?now:undefined,updatedBy:previous?claims.sub:undefined
  };
  let existingJournal=null;
  if(previous&&previous.accountingDocumentId){
   existingJournal=await adminRead("documents/"+id(previous.accountingDocumentId));
   if(!existingJournal||existingJournal.type!=="journal")throw new Error("القيد المرتبط بالحدث غير موجود؛ أوقف التعديل وراجع سجل النظام.");
   if(existingJournal.status==="posted"||await adminRead("sourceLocks/projectEvent_"+projectCode+"--"+eventId))throw new Error("تم ترحيل أثر هذا الحدث. لا يمكن تعديل الحدث بعد الترحيل؛ أنشئ حدث تصحيح أو قيدًا عكسيًا.");
   if(!["pending_review","needs_correction","cancelled"].includes(existingJournal.status))throw new Error("القيد المرتبط بالحدث ليس في حالة تسمح بالتعديل.");
  }
  const linkedCodes=partyType==="vendor"?(Array.isArray(project.vendorCodes)?project.vendorCodes:[]):partyType==="client"?(Array.isArray(project.clientCodes)?project.clientCodes:(project.clientCode?[project.clientCode]:[])):[];
  if(!partyCode&&linkedCodes.length===1)partyCode=id(linkedCodes[0]);
  if(partyCode&&(!linkedCodes.length||!linkedCodes.map(String).includes(String(partyCode))))throw new Error("الطرف المحدد غير مرتبط بهذا المشروع. أضف العميل أو المورد إلى بيانات المشروع أولًا، ثم أعد المحاولة.");
   if(["supplier_invoice","customer_invoice"].includes(actionCode)&&(!partyCode||!partyType))throw new Error("يجب اختيار المورد أو العميل المرتبط بالمشروع قبل تسجيل الفاتورة.");
   event.partyCode=partyCode;
   event.invoiceNumber=txt(submitted.invoiceNumber||"",120);
   event.checkNumber=txt(submitted.checkNumber||"",120);
   event.documentNumber=txt(submitted.documentNumber||"",120);
   event.sourceDocumentId=txt(submitted.sourceDocumentId||"",120);
   {
    const referenceKey=txt(event.invoiceNumber||event.checkNumber||event.documentNumber||event.referenceNo||"",120).trim().toLowerCase();
    if(referenceKey){
     const duplicateEvent=Object.entries(projectEvents).find(([key,row])=>row&&String(key)!==String(eventId)&&row.status!=="cancelled"&&String(row.actionCode||row.type||"")===actionCode&&String(row.partyType||"")===partyType&&String(row.partyCode||"")===partyCode&&String(row.invoiceNumber||row.checkNumber||row.documentNumber||row.referenceNo||"").trim().toLowerCase()===referenceKey);
     if(duplicateEvent)throw new Error("هذا المستند أو الحدث مسجل بالفعل في المشروع برقم "+String(duplicateEvent[1].id||duplicateEvent[0])+". افتح الحدث السابق بدل إنشاء حدث جديد.");
     if(["supplier_invoice","customer_invoice"].includes(actionCode)&&partyCode){
      const invoiceType=partyType==="vendor"?"purchase":"sales",fingerprint=await sha([invoiceType,partyCode,referenceKey,dateValue,amount.toFixed(2)].join("|").toLowerCase());
      const registered=await resolveInvoiceFingerprintDuplicate(fingerprint);
      if(registered.documentId)throw new Error("الفاتورة مسجلة بالفعل في النظام المالي بالمستند "+registered.documentId+". اربط الحدث بالفاتورة المسجلة بدل تكرارها.");
      if(registered.stale)await adminPatch({["documentFingerprints/"+fingerprint]:null});
     }
    }
   }
  if(partyCode&&partyType){
   const party=adminReadRoot?await adminReadRoot((partyType==="vendor"?"vendors/":"clients/")+id(partyCode)):null;
   if(!party)throw new Error("العميل أو المورد المحدد غير موجود في البيانات الموحدة.");
   event.partyName=txt(party.name||party.companyName||party.legalName||event.partyName||partyCode,180);
  }
  event.accountingStatus=submitted.status==="cancelled"&&existingJournal?"cancelled":effect==="none"?"not_applicable":"pending_review";
  event.accountingImpact=effect!=="none";
  const rootUpdates={};
  rootUpdates["projects/"+projectCode+"/lastActivityAt"]=now;
  rootUpdates["projects/"+projectCode+"/lastActivityType"]=actionCode;
  let journalId=previous&&previous.accountingDocumentId||"";
  let journalErrors=[];
  if(effect!=="none"){
   if(currency!=="EGP")throw new Error("لا يمكن إنشاء قيد للمشروع بعملة أجنبية قبل تفعيل أسعار الصرف وإعادة التقييم. احفظ الحدث كغير مالي مؤقتًا أو أدخل قيمته بالجنيه المصري.");
   if(!partyCode&&["vendor","client"].includes(partyType))journalErrors.push("اختر كود العميل أو المورد المرتبط حتى يظهر الأثر في كشف حساب الطرف.");
   const cashAccount=event.paymentMethod==="bank_transfer"||event.paymentMethod==="cheque"?"1120":"1110";
   const financialAmount=["cash_in","cash_out"].includes(effect)&&settledAmount>0?settledAmount:amount;
   if(financialAmount<=0)journalErrors.push("أدخل قيمة مالية أكبر من صفر للحدث المؤثر.");
   const centerUpdates={};
   let center=await adminRead("costCenters/"+projectCode);
   if(!center){
    center={code:projectCode,name:txt(project.name||project.projectName||projectCode,180),projectCode,isProjectCenter:true,active:true,createdAt:now,createdBy:claims.sub};
    centerUpdates["costCenters/"+projectCode]=center;
   }
   let outstandingPayable=0,outstandingReceivable=0;
   if(partyCode&&partyType==="vendor"){
    const ledger=await readAnalyticPartyLedger("vendor",partyCode);
    outstandingPayable=Object.values(ledger).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(row.accountCode==="281"?Number(row.credit||0)-Number(row.debit||0):0),0),0);
   }else if(partyCode&&partyType==="client"){
    const ledger=await readAnalyticPartyLedger("customer",partyCode);
    outstandingReceivable=Object.values(ledger).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(row.accountCode==="1210"?Number(row.debit||0)-Number(row.credit||0):0),0),0);
   }
   const lines=[];
   if(effect==="payable"){
    const baseAmount=actionCode==="supplier_invoice"?invoiceNetTotal:amount,taxAmount=actionCode==="supplier_invoice"?invoiceTaxAmount:0;
    lines.push({accountCode:"6100",debit:baseAmount,credit:0,description:event.actionName,costCenterId:projectCode,projectCode});
    if(taxAmount>0)lines.push({accountCode:"1410",debit:taxAmount,credit:0,description:"ضريبة قيمة مضافة مدخلات — "+event.actionName,costCenterId:projectCode,projectCode});
    lines.push({accountCode:"281",debit:0,credit:amount,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"vendor",partyId:partyCode});
   }else if(effect==="receivable"){
    const baseAmount=actionCode==="customer_invoice"?invoiceNetTotal:amount,taxAmount=actionCode==="customer_invoice"?invoiceTaxAmount:0;
    lines.push({accountCode:"1210",debit:amount,credit:0,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"customer",partyId:partyCode});
    lines.push({accountCode:actionCode==="customer_invoice"?"4100":"4200",debit:0,credit:baseAmount,description:event.actionName,costCenterId:projectCode,projectCode});
    if(taxAmount>0)lines.push({accountCode:"2110",debit:0,credit:taxAmount,description:"ضريبة قيمة مضافة مخرجات — "+event.actionName,costCenterId:projectCode,projectCode});
   }else if(effect==="cheque_outstanding"){
    if(actionCode==="advance_paid"){
     lines.push({accountCode:"1240",debit:financialAmount,credit:0,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"vendor",partyId:partyCode});
    }else{
     const settled=rnd(Math.min(financialAmount,Math.max(0,outstandingPayable))),advance=rnd(financialAmount-settled);
     if(settled)lines.push({accountCode:"281",debit:settled,credit:0,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"vendor",partyId:partyCode});
     if(advance)lines.push({accountCode:"1240",debit:advance,credit:0,description:"دفعة مقدمة للمورد بالشيك — "+event.actionName,costCenterId:projectCode,projectCode,partyType:"vendor",partyId:partyCode});
    }
    lines.push({accountCode:"2140",debit:0,credit:financialAmount,description:"شيك صادر لم يقدم للبنك — "+event.actionName,costCenterId:projectCode,projectCode});
   }else if(effect==="cheque_in_transit"){
    const isAdvance=actionCode==="advance_received",settled=isAdvance?0:rnd(Math.min(financialAmount,Math.max(0,outstandingReceivable))),advance=rnd(financialAmount-settled);
    lines.push({accountCode:"1130",debit:financialAmount,credit:0,description:"شيك وارد تحت التحصيل — "+event.actionName,costCenterId:projectCode,projectCode});
    if(settled)lines.push({accountCode:"1210",debit:0,credit:settled,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"customer",partyId:partyCode});
    if(advance)lines.push({accountCode:"2130",debit:0,credit:advance,description:"دفعة مقدمة من العميل بالشيك — "+event.actionName,costCenterId:projectCode,projectCode,partyType:"customer",partyId:partyCode});
   }else if(effect==="cash_in"){
    if(actionCode==="cheque_cleared_in"){
     lines.push({accountCode:cashAccount,debit:financialAmount,credit:0,description:event.actionName,costCenterId:projectCode,projectCode});
     lines.push({accountCode:"1130",debit:0,credit:financialAmount,description:"تحصيل شيك وارد — "+event.actionName,costCenterId:projectCode,projectCode});
    }else{
     const isAdvance=actionCode==="advance_received",settled=isAdvance?0:rnd(Math.min(financialAmount,Math.max(0,outstandingReceivable))),advance=rnd(financialAmount-settled);
     lines.push({accountCode:cashAccount,debit:financialAmount,credit:0,description:event.actionName,costCenterId:projectCode,projectCode});
     if(settled)lines.push({accountCode:"1210",debit:0,credit:settled,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"customer",partyId:partyCode});
     if(advance)lines.push({accountCode:"2130",debit:0,credit:advance,description:"دفعة مقدمة من العميل — "+event.actionName,costCenterId:projectCode,projectCode,partyType:"customer",partyId:partyCode});
    }
   }else if(effect==="cash_out"){
    if(actionCode==="cheque_cleared_out"){
     lines.push({accountCode:"2140",debit:financialAmount,credit:0,description:"صرف شيك صادر — "+event.actionName,costCenterId:projectCode,projectCode});
     lines.push({accountCode:cashAccount,debit:0,credit:financialAmount,description:event.actionName,costCenterId:projectCode,projectCode});
    }else if(actionCode==="advance_paid"){
     lines.push({accountCode:"1240",debit:financialAmount,credit:0,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"vendor",partyId:partyCode});
     lines.push({accountCode:cashAccount,debit:0,credit:financialAmount,description:event.actionName,costCenterId:projectCode,projectCode});
    }else{
     const settled=rnd(Math.min(financialAmount,Math.max(0,outstandingPayable))),advance=rnd(financialAmount-settled);
     if(settled)lines.push({accountCode:"281",debit:settled,credit:0,description:event.actionName,costCenterId:projectCode,projectCode,partyType:"vendor",partyId:partyCode});
     if(advance)lines.push({accountCode:"1240",debit:advance,credit:0,description:"دفعة مقدمة للمورد — "+event.actionName,costCenterId:projectCode,projectCode,partyType:"vendor",partyId:partyCode});
     lines.push({accountCode:cashAccount,debit:0,credit:financialAmount,description:event.actionName,costCenterId:projectCode,projectCode});
    }
   }
   if(lines.length<2)journalErrors.push("تعذر تكوين سطور القيد المقترح لهذا الحدث.");
   const chart=(await adminRead("chartOfAccounts"))||{},centers=Object.assign({},(await adminRead("costCenters"))||{});
   if(center)centers[projectCode]=center;
   const journalIdNext=journalId||uid("PRJ-JRN"),journal={
    ...(existingJournal||{}),id:journalIdNext,type:"journal",sourceType:"projectEvent",sourceId:projectCode+"--"+eventId,
    projectCode,date:dateValue,description:"أثر محاسبي لمشروع "+projectCode+" — "+event.actionName,
    reference:event.referenceNo||eventId,currency:"EGP",lines,status:"pending_review",
    createdAt:existingJournal&&existingJournal.createdAt||now,createdBy:existingJournal&&existingJournal.createdBy||claims.sub,
    createdByName:existingJournal&&existingJournal.createdByName||txt(profile.fullName||profile.username||profile.email,120)
   };
   const validation=validateJournal(journal,chart,centers);journalErrors=[...new Set([...journalErrors,...validation.errors])];
   journal.balance=validation.balance;journal.errors=journalErrors;journal.status="pending_review";journal.title="حدث مشروع مؤثر — "+event.actionName;
 const eventWarnings=[];
 if(actionCode==="customer_invoice")eventWarnings.push("فاتورة مبيعات مسجلة على تايم لاين المشروع: لا تُنشئ قيد تكلفة بضاعة مباعة ولا حركة مخزون. سجّل فواتير بضاعة المشروع من شاشة «فواتير العملاء والموردين» ليُرحّل قيد التكلفة.");
 if(actionCode==="supplier_invoice"&&event.isGoods)eventWarnings.push("الحدث مسجل كبضاعة لكن أثره المحاسبي يذهب إلى 6100 مصروفات تشغيلية ولا يدخل المخزون 1300. سجّل فواتير بضاعة المشروع من شاشة «فواتير العملاء والموردين».");
 if(eventWarnings.length){journal.warnings=[...new Set([...(Array.isArray(journal.warnings)?journal.warnings:[]),...eventWarnings])];event.warnings=eventWarnings;}
   journalId=journal.id;event.accountingDocumentId=journalId;event.accountingJournalId=journalId;event.accountingErrors=journalErrors;
   rootUpdates["financial/costCenters/"+projectCode]=centerUpdates["costCenters/"+projectCode]||null;
   if(centerUpdates["costCenters/"+projectCode]===undefined)delete rootUpdates["financial/costCenters/"+projectCode];
   rootUpdates["financial/documents/"+journalId]=journal;
   rootUpdates["financial/reviewQueue/"+journalId]=reviewRecord(journal);
   rootUpdates["financial/audit/"+uid("AUD")]={action:existingJournal?"update_project_event_journal":"submit_project_event_journal",documentId:journalId,sourceId:journal.sourceId,uid:claims.sub,createdAt:now};
  }else if(existingJournal){
   rootUpdates["financial/documents/"+existingJournal.id+"/status"]="cancelled";
   rootUpdates["financial/documents/"+existingJournal.id+"/cancelledAt"]=now;
   rootUpdates["financial/reviewQueue/"+existingJournal.id]=null;
   rootUpdates["financial/audit/"+uid("AUD")]={action:"cancel_project_event_journal_after_nonfinancial_edit",documentId:existingJournal.id,sourceId:existingJournal.sourceId,uid:claims.sub,createdAt:now};
   event.accountingDocumentId=null;event.accountingJournalId=null;event.accountingErrors=[];
  }
  rootUpdates["projects/"+projectCode+"/events/"+eventId]=event;
  const lifecycleStatus={purchase_request:"طلب شراء",supplier_confirmation:"تأكيد المورد",goods_received:"استلام بضاعة",customer_delivery:"توريد للعميل",project_completed:"مكتمل",project_closed:"مغلق"};
  if(lifecycleStatus[actionCode])rootUpdates["projects/"+projectCode+"/status"]=lifecycleStatus[actionCode];
  if(!adminPatchRoot)throw new Error("خدمة الحفظ الموحد لأحداث المشروع والقيود المالية غير متاحة.");
  let pushNotifications=[];
  if(effect!=="none"&&journalId){
   const batch=await buildFinancialReviewNotifications(journalId,"حدث مشروع بانتظار المراجعة",event.actionName+" — "+txt(event.partyName||partyCode||"",180)+" — "+amount.toFixed(2)+" "+currency,now);
   Object.assign(rootUpdates,batch.updates);pushNotifications=batch.pushNotifications;
  }
  await adminPatchRoot(rootUpdates);
  return {success:true,id:eventId,event,accountingStatus:event.accountingStatus,accountingImpact:event.accountingImpact,journalId,errors:journalErrors,pushNotifications};
 }
 if(action==="updateReviewJournal"){
  const now=Date.now();
  const docId=id(body.id),previous=await adminRead("documents/"+docId);
  const stockIssueDraft=Boolean(previous&&previous.type==="journal"&&previous.sourceType==="stockIssue"&&previous.status==="draft");
  if(stockIssueDraft){if(!hasFinanceArea("inventory","edit")&&!hasFinanceArea("inventory","add"))throw new Error("تعديل مسودة إذن الصرف يتطلب صلاحية تعديل أو إضافة المخزون.");}
  else requireFinanceArea("review","edit");
  if(!previous||previous.type!=="journal"||(!["pending_review","needs_correction"].includes(previous.status)&&!stockIssueDraft))throw new Error("القيد غير متاح للتعديل داخل قائمة المراجعة أو مسودة الصرف.");
  if((previous.inventoryMovementChange||previous.inventoryOpeningBalancesChange)&&Array.isArray(body.lines))throw new Error("القيد مرتبط بحركة مخزون محددة؛ لا يمكن تغيير سطوره المحاسبية يدويًا.");
  const editable=body.journal&&typeof body.journal==="object"&&!Array.isArray(body.journal)?body.journal:{};
  const next={...previous};
  if(Object.prototype.hasOwnProperty.call(editable,"date")){
   const nextDate=date(editable.date);
   if(previous.inventoryOpeningBalancesChange&&nextDate!==String(previous.date||""))throw new Error("لا يمكن تغيير تاريخ قيد أرصدة المخزون الافتتاحية بعد إنشائه؛ أعد إدخالها بالتاريخ الصحيح.");
   next.date=nextDate;
  }
  await assertFinancialRecordYearOpen(next);
  if(Object.prototype.hasOwnProperty.call(editable,"description"))next.description=txt(editable.description,500);
  if(Object.prototype.hasOwnProperty.call(editable,"reference"))next.reference=txt(editable.reference,120);
  for(const key of ["checkNumber","invoiceNumber","documentNumber"])if(Object.prototype.hasOwnProperty.call(editable,key))next[key]=txt(editable[key]||"",120);
  if(Object.prototype.hasOwnProperty.call(editable,"revisionNotes"))next.revisionNotes=txt(editable.revisionNotes,2000);
  next.currency="EGP";
  if(Array.isArray(body.lines)){
   const maxLines=previous.sourceType==="legacyImport"?500:previous.openingBalance===true?2000:100;
   if(body.lines.length>maxLines)throw new Error("لا يمكن أن يحتوي هذا القيد على أكثر من "+maxLines+" سطر.");
   next.lines=body.lines.map((line,index)=>{
    if(!line||typeof line!=="object"||Array.isArray(line))throw new Error("بيانات السطر "+(index+1)+" غير صحيحة.");
    const row={
     accountCode:txt(line.accountCode||"",32),
     description:txt(line.description||"",250),
     debit:line.debit===""||line.debit===undefined||line.debit===null?0:num(line.debit),
     credit:line.credit===""||line.credit===undefined||line.credit===null?0:num(line.credit)
    };
    const previousLine=(previous.lines||[])[index]||{},sameAccount=String(row.accountCode)===String(previousLine.accountCode||"");
    for(const key of ["costCenterId","projectCode","partyType","partyId","itemCode","warehouseCode","unit","reference","taxCode","partyCode","stockIssueId","stockIssueLineIndex","supplierId","supplierName","sourcePurchaseInvoiceId","sourcePurchaseInvoiceNumber","sourceSalesInvoiceId","sourceSalesInvoiceNumber"])if(Object.prototype.hasOwnProperty.call(line,key))row[key]=typeof line[key]==="number"?Number(line[key]):txt(line[key]||"",180);
    if(Array.isArray(line.stockLotAllocations))row.stockLotAllocations=line.stockLotAllocations; if(Object.prototype.hasOwnProperty.call(line,"stockIssueInventory"))row.stockIssueInventory=line.stockIssueInventory===true; if(Object.prototype.hasOwnProperty.call(line,"unitCost"))row.unitCost=num(line.unitCost);
    if(sameAccount&&!Object.prototype.hasOwnProperty.call(line,"partyType")&&previousLine.partyType)row.partyType=txt(previousLine.partyType,120);
    if(sameAccount&&!Object.prototype.hasOwnProperty.call(line,"partyId")&&previousLine.partyId)row.partyId=txt(previousLine.partyId,120);
    if(Object.prototype.hasOwnProperty.call(line,"quantity")&&line.quantity!==""&&line.quantity!==null&&line.quantity!==undefined)row.quantity=num(line.quantity);
    if(previous.sourceType==="legacyImport"){
     const sourceKeys=["sourceLineNo","sourceAccountCode","sourceAccountName","sourceAnalyticCode","sourceAnalyticName","sourceAdditionalDescription","sourceEndorsement","sourceProjectOrChequeRef","sourceInvoiceNumber","sourceDateOriginal"];
     sourceKeys.forEach(key=>{const value=Object.prototype.hasOwnProperty.call(line,key)?line[key]:previousLine[key];if(value!==undefined&&value!==null)row[key]=key==="sourceLineNo"?Number(value):txt(value||"",1000);});
    }
    return row;
   });
  }
  if(previous.projectCode)next.lines=(next.lines||[]).map(line=>({...line,projectCode:line.projectCode||previous.projectCode,costCenterId:line.costCenterId||previous.projectCode}));
  const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
  next.lines=normalizeJournalAnalyticLines(next.lines,chart);
  if(previous.stockIssueChange&&Array.isArray(body.lines)){
   const originalLines=Array.isArray(previous.stockIssueChange.lines)?previous.stockIssueChange.lines:[];
   const adjustedLines=originalLines.map((line,index)=>{
    const expense=next.lines.find(row=>Number(row.stockIssueLineIndex)===index&&Number(row.debit||0)>0),inventory=next.lines.find(row=>Number(row.stockIssueLineIndex)===index&&String(row.accountCode)==="1300"&&Number(row.credit||0)>0);
    if(!expense||!inventory)throw new Error("لا يمكن حذف أحد سطري الصنف من قيد الصرف؛ يجب الإبقاء على سطر المصروف وسطر المخزون المرتبطين بكل صنف.");
    if(Math.abs(Number(expense.debit||0)-Number(inventory.credit||0))>0.01)throw new Error("قيمة المصروف لا تطابق قيمة المخزون في بند الصرف رقم "+(index+1)+".");
    const quantity=Number(expense.quantity||line.quantity||0),value=Number(expense.debit||0);
    if(quantity<=0)throw new Error("كمية الصرف يجب أن تكون أكبر من صفر في بند "+(index+1)+".");
    return Object.assign({},line,{quantity,value,unitCost:quantity?rnd(value/quantity):0,description:txt(expense.description||line.description||"",250),costCenterId:Object.prototype.hasOwnProperty.call(expense,"costCenterId")?txt(expense.costCenterId||"",120):line.costCenterId||"",projectCode:Object.prototype.hasOwnProperty.call(expense,"projectCode")?txt(expense.projectCode||"",120):line.projectCode||""});
   });
   next.stockIssueChange=Object.assign({},previous.stockIssueChange,{lines:adjustedLines});
   next.lines=next.lines.map(row=>{
    const index=Number(row.stockIssueLineIndex),source=adjustedLines[index];
    if(!source)return row;
    return Object.assign({},row,{quantity:Number(source.quantity||0),unitCost:Number(source.unitCost||0)});
   });
   next.stockIssueTotal=rnd(adjustedLines.reduce((sum,line)=>sum+Number(line.value||0),0));
   const editedStockTotals=new Map();
   adjustedLines.forEach(line=>{
    const key=String(line.warehouseCode||"default")+"|"+String(line.itemCode||""),totals=editedStockTotals.get(key)||{quantity:0,value:0,itemCode:String(line.itemCode||"")};
    totals.quantity+=Number(line.quantity||0);totals.value+=Number(line.value||0);editedStockTotals.set(key,totals);
   });
   for(const [key,totals] of editedStockTotals){
    const snapshot=previous.stockIssueChange.stockSnapshots&&previous.stockIssueChange.stockSnapshots[key]||{quantity:0,value:0};
    if(totals.quantity>Number(snapshot.quantity||0)+0.005)throw new Error("الكمية المطلوبة للصنف "+totals.itemCode+" تتجاوز الكمية الإجمالية المتاحة بالمخزن عند إنشاء إذن الصرف. المتاح: "+Number(snapshot.quantity||0).toFixed(3));
    if(totals.value>Number(snapshot.value||0)+0.01)throw new Error("قيمة صرف الصنف "+totals.itemCode+" تتجاوز القيمة المتاحة بالمخزن عند إنشاء إذن الصرف.");
   }
  }
  const validation=validateJournal(next,chart,centers);
  validation.errors.push(...await financingPartyRegistryErrors(next.lines,adminRead));
  validation.errors.push(...await securityDepositPartyRegistryErrors(next.lines,chart,adminRead));
  next.balance=validation.balance;next.errors=validation.errors;
  if(previous.sourceType==="legacyImport"&&body.acknowledgeSourceWarnings===true){
   next.sourceWarningsAcknowledgedAt=now;next.sourceWarningsAcknowledgedBy=claims.sub;
  }
  const unresolvedSourceWarnings=previous.sourceType==="legacyImport"&&(next.warnings||[]).length>0&&!next.sourceWarningsAcknowledgedAt;
  const remainsLegacyCorrection=previous.sourceType==="legacyImport"&&(validation.errors.length>0||unresolvedSourceWarnings);
  const autoPostManualCorrection=previous.status==="needs_correction"&&(!previous.sourceType||previous.sourceType==="manual")&&previous.openingBalance!==true&&!previous.inventoryMovementChange&&validation.errors.length===0;
  if(autoPostManualCorrection)requireFinanceArea("review","approve");
  next.status=remainsLegacyCorrection?"needs_correction":autoPostManualCorrection?"posted":stockIssueDraft?"draft":"pending_review";
  next.updatedAt=now;next.updatedBy=claims.sub;
  if(autoPostManualCorrection){next.approvedAt=now;next.approvedBy=claims.sub;next.postedAt=now;}
  const updates={};
  if(autoPostManualCorrection)Object.assign(updates,journalUpdates(next));
  updates["documents/"+docId]=next;updates["reviewQueue/"+docId]=next.status==="pending_review"?reviewRecord(next):null;
  updates["audit/"+uid("AUD")]={action:autoPostManualCorrection?"correct_and_post_manual_journal":"update_review_journal",documentId:docId,sourceType:next.sourceType||"manual",lineCountBefore:(previous.lines||[]).length,lineCountAfter:(next.lines||[]).length,errors:next.errors,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,id:docId,status:next.status,errors:next.errors,balance:next.balance,posted:autoPostManualCorrection};
 }
 if(action==="saveOpeningBalancesDraft"){
  requireFinanceArea("journal","add");
  const ownerUid=String(claims.sub||"").trim(),ownerKey=ownerUid.replace(/[^A-Za-z0-9_-]/g,"");
  if(!ownerKey)throw new Error("تعذر تحديد صاحب مسودة الأرصدة الافتتاحية.");
  const scalar=(value,max)=>String(value===undefined||value===null?"":value).trim().slice(0,max);
  const sourceValues=body.values&&typeof body.values==="object"&&!Array.isArray(body.values)?body.values:{};
  const sourceDetails=body.details&&typeof body.details==="object"&&!Array.isArray(body.details)?body.details:{};
  const sourceInventoryLines=Array.isArray(body.inventoryLines)?body.inventoryLines:[];
  if(sourceInventoryLines.length>500)throw new Error("لا يمكن أن تتجاوز مسودة أرصدة المخزون 500 سطر.");
  const values={},details={},inventoryLines=[];let detailCount=0;
  Object.entries(sourceValues).slice(0,500).forEach(([rawCode,value])=>{
   const accountCode=scalar(rawCode,32);
   if(!/^[A-Za-z0-9_-]{1,32}$/.test(accountCode)||!value||typeof value!=="object"||Array.isArray(value))return;
   values[accountCode]={debit:scalar(value.debit,64),credit:scalar(value.credit,64)};
  });
  Object.entries(sourceDetails).slice(0,500).forEach(([rawCode,items])=>{
   const accountCode=scalar(rawCode,32);
   if(!/^[A-Za-z0-9_-]{1,32}$/.test(accountCode)||!Array.isArray(items))return;
   const safeItems=items.slice(0,500).map(item=>{
    detailCount++;
    if(detailCount>1999)throw new Error("عدد تفاصيل المسودة تجاوز 1,999 سطرًا.");
    const row=item&&typeof item==="object"&&!Array.isArray(item)?item:{};
    return {
     partyId:scalar(row.partyId,120),
     side:row.side==="credit"?"credit":"debit",
     amount:scalar(row.amount,64),
     dueDate:scalar(row.dueDate,20),
     checkNumber:scalar(row.checkNumber,120),
     dueReference:scalar(row.dueReference,120)
    };
   });
   if(safeItems.length)details[accountCode]=safeItems;
  });
  sourceInventoryLines.forEach(row=>{
   detailCount++;
   if(detailCount>1999)throw new Error("عدد تفاصيل المسودة تجاوز 1,999 سطرًا.");
   const line=row&&typeof row==="object"&&!Array.isArray(row)?row:{};
   inventoryLines.push({itemCode:scalar(line.itemCode,120),warehouseCode:scalar(line.warehouseCode||"default",120),quantity:scalar(line.quantity,64),value:scalar(line.value,64)});
  });
  const previous=(await adminRead("openingBalancesDrafts/"+ownerKey))||{};
  const draft={
   id:"OPENING-DRAFT-"+ownerKey,ownerUid,date:scalar(body.date,10),
   values,details,inventoryLines,status:"draft",
   createdAt:previous.createdAt||now,createdBy:previous.createdBy||claims.sub,
   updatedAt:now,updatedBy:claims.sub
  };
  const updates={};
  updates["openingBalancesDrafts/"+ownerKey]=draft;
  updates["audit/"+uid("AUD")]={action:"save_opening_balances_draft",draftId:draft.id,detailCount,accountCount:Object.keys(values).length+Object.keys(details).length,inventoryLineCount:inventoryLines.length,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,draftId:draft.id,status:"draft",updatedAt:draft.updatedAt,detailCount};
 }
 if(action==="submitOpeningBalances"){
  requireFinanceArea("journal","add");
  const openingDate=date(body.date);await assertYearOpen(openingDate);const configuredStart=String(await adminRead("settings/accountingStartMonth")||"");
  if(/^(\d{4})-(\d{2})$/.test(configuredStart)&&openingDate>=configuredStart+"-01")throw new Error("يجب أن يسبق تاريخ الأرصدة الافتتاحية بداية الفترة المحاسبية ("+configuredStart+"-01).");
  const [chart,centers,allJournals,allDocuments,bankAccounts,items,warehouses,allMovements,inventoryBalances]=await Promise.all([
   adminRead("chartOfAccounts"),adminRead("costCenters"),adminRead("journals"),adminRead("documents"),adminRead("bankAccounts"),
   adminRead("items"),adminRead("warehouses"),adminRead("inventory/movements"),adminRead("inventory/balances")
  ]);
  const existing=[...Object.values(allJournals||{}),...Object.values(allDocuments||{})].find(record=>record&&(record.openingBalance===true||record.sourceType==="openingBalance")&&!["cancelled","deleted","rejected"].includes(String(record.status||"")));
  if(existing)throw new Error("تم إنشاء قيد الأرصدة الافتتاحية بالفعل برقم "+String(existing.number||existing.id)+". لا يمكن إنشاء قيد افتتاحي مكرر.");
  const sourceOpeningInventoryLines=Array.isArray(body.inventoryLines)?body.inventoryLines:[];
  if(!Array.isArray(body.lines)||(!body.lines.length&&!sourceOpeningInventoryLines.length))throw new Error("أدخل رصيد حساب أو رصيد مخزون واحدًا على الأقل.");
  if(body.lines.length+sourceOpeningInventoryLines.length>1999)throw new Error("لا يمكن أن يتجاوز إجمالي سطور الأرصدة الافتتاحية 1,999 سطرًا قبل إضافة الحساب الموازن.");
  if(sourceOpeningInventoryLines.length)requireFinanceArea("inventory","add");
  const openingLines=body.lines.map((line,index)=>{
   if(!line||typeof line!=="object"||Array.isArray(line))throw new Error("بيانات السطر "+(index+1)+" غير صحيحة.");
   const accountCode=txt(line.accountCode||"",32);
   if(accountCode==="1300")throw new Error("رصيد المخزون الافتتاحي يجب إدخاله من شاشة المخازن على مستوى الصنف والمخزن، وليس بقيد إجمالي منفصل على حساب 1300.");
   if(accountCode==="3900")throw new Error("الحساب 3900 يُضاف تلقائيًا لموازنة الأرصدة الافتتاحية ولا يُدخل يدويًا.");
   const row={
    accountCode,description:txt(line.description||"رصيد افتتاحي",250),
    debit:line.debit===""||line.debit===undefined||line.debit===null?0:num(line.debit),
    credit:line.credit===""||line.credit===undefined||line.credit===null?0:num(line.credit)
   };
   for(const key of ["costCenterId","projectCode","partyType","partyId"])if(Object.prototype.hasOwnProperty.call(line,key))row[key]=txt(line[key]||"",120);
   if(accountCode==="1120"){
    const bankCode=String(row.partyId||DEFAULT_BANK_ACCOUNT_CODE).trim();
    const bank=(bankAccounts||{})[bankCode]||DEFAULT_BANK_ACCOUNTS.find(item=>String(item.code)===bankCode);
    if(!bank||String(bank.accountCode||"1120")!=="1120"||bank.active===false)throw new Error("اختر حسابًا بنكيًا نشطًا مرتبطًا بالحساب 1120 في السطر "+(index+1)+".");
    const bankCurrency=String(bank.currency||"EGP").toUpperCase();
    if(!["EGP","USD"].includes(bankCurrency))throw new Error("عملة الحساب البنكي غير مدعومة في السطر "+(index+1)+".");
    row.partyType="bankAccount";row.partyId=bankCode;row.partyName=txt(bank.name||bankCode,180);row.bankCurrency=bankCurrency;
   }
   const dueDate=txt(line.dueDate||"",10),sourceAccount=(chart||{})[accountCode];
   if(dueDate){
    const normalizedDate=date(dueDate),parsedDueDate=new Date(normalizedDate+"T00:00:00Z");
    if(parsedDueDate.toISOString().slice(0,10)!==normalizedDate)throw new Error("تاريخ الاستحقاق غير صحيح في السطر "+(index+1)+".");
    row.dueDate=normalizedDate;
   }
   if(isRefundableThirdPartyDepositAccount(sourceAccount)&&row.debit>0&&!row.dueDate)throw new Error("يجب تحديد تاريخ الاستحقاق لكل رصيد مدين في حساب التأمينات المستردة لدى الغير، السطر "+(index+1)+".");
   for(const key of ["checkNumber","dueReference"])if(Object.prototype.hasOwnProperty.call(line,key))row[key]=txt(line[key]||"",120);
   return row;
  }).filter(line=>line.debit>0||line.credit>0);
  const inventoryOpeningLines=[];let inventoryOpeningChange=null;
  if(sourceOpeningInventoryLines.length){
   const inventoryAccount=(chart||{})["1300"];
   if(!inventoryAccount||inventoryAccount.isGroup||inventoryAccount.active===false||inventoryAccount.type!=="asset")throw new Error("حساب مراقبة المخزون 1300 غير موجود أو غير نشط أو غير قابل للترحيل.");
   const seenOpeningStock=new Set(),openingMovementRows=[];
   const currentStockTotal=inventorySubledgerTotal(inventoryBalances||{}),currentInventoryLedger=inventoryLedgerControlValue(allJournals||{});
   if(Math.abs(currentStockTotal.value-currentInventoryLedger)>0.01)throw new Error("لا يمكن إضافة المخزون الافتتاحي قبل مطابقة إجمالي أرصدة المخازن مع حساب 1300. راجع مطابقة المخزون أولًا.");
   for(let index=0;index<sourceOpeningInventoryLines.length;index++){
    const input=sourceOpeningInventoryLines[index];
    if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("بيانات رصيد المخزون الافتتاحي في السطر "+(index+1)+" غير صحيحة.");
    const itemCode=id(input.itemCode||""),warehouseCode=id(input.warehouseCode||"default"),quantity=num(input.quantity),value=num(input.value);
    const item=(items||{})[itemCode],warehouse=warehouseCode==="default"?{code:"default",name:"المخزن الافتراضي"}:(warehouses||{})[warehouseCode];
    if(!itemCode||!item||item.active===false)throw new Error("اختر صنفًا موجودًا ونشطًا في السطر "+(index+1)+".");
    if(!warehouse||warehouse.active===false)throw new Error("اختر مخزنًا موجودًا ونشطًا في السطر "+(index+1)+".");
    if(!Number.isFinite(quantity)||quantity<=0)throw new Error("الكمية الافتتاحية يجب أن تكون أكبر من صفر في السطر "+(index+1)+".");
    if(!Number.isFinite(value)||value<=0)throw new Error("القيمة الافتتاحية يجب أن تكون أكبر من صفر في السطر "+(index+1)+".");
    const stockKey=warehouseCode+"|"+itemCode;
    if(seenOpeningStock.has(stockKey))throw new Error("لا تكرر الصنف نفسه في المخزن نفسه ضمن الأرصدة الافتتاحية: "+itemCode+" / "+warehouseCode+".");
    seenOpeningStock.add(stockKey);
    const movementEntries=inventoryMovementEntries(allMovements||{},warehouseCode,itemCode);
    const activeEntries=movementEntries.filter(([,movement])=>inventoryMovementIsActive(movement));
    if(activeEntries.some(([,movement])=>String(movement.date||"")<=openingDate))throw new Error("توجد حركات سابقة أو في تاريخ الرصيد الافتتاحي للصنف "+itemCode+" في المخزن "+warehouseCode+". يجب أن يكون تاريخ رصيد الافتتاح أسبق من أول حركة للصنف.");
    const stored=(inventoryBalances&&inventoryBalances[warehouseCode]&&inventoryBalances[warehouseCode][itemCode])||{quantity:0,value:0,averageCost:0};
    const movementQuantity=rnd(activeEntries.reduce((sum,[,movement])=>sum+Number(movement.quantity||0),0));
    const movementValue=rnd(activeEntries.reduce((sum,[,movement])=>sum+Number(movement.value||0),0));
    if(Math.abs(movementQuantity-Number(stored.quantity||0))>0.005||Math.abs(movementValue-Number(stored.value||0))>0.01)throw new Error("رصيد الصنف "+itemCode+" في المخزن "+warehouseCode+" لا يطابق حركاته الحالية. عالج الفرق قبل إدخال الرصيد الافتتاحي.");
    const movementId=uid("MOVOPEN"),afterMovement={
     id:movementId,date:openingDate,kind:"purchase",quantity,value,unitCost:rnd(value/quantity),
     itemCode,warehouseCode,description:"رصيد مخزون افتتاحي",openingBalance:true,sourceType:"openingBalance",
     createdAt:now,createdBy:claims.sub
    };
    const proposedMovements=Object.assign({},allMovements||{},{[movementId]:afterMovement});
    const proposedReplay=replayInventoryMovements(proposedMovements,warehouseCode,itemCode,null);
    openingMovementRows.push({
     movementId,itemCode,warehouseCode,quantity,value,unitCost:afterMovement.unitCost,
     movementSignature:inventoryMovementSignature(movementEntries),
     balanceSnapshot:{quantity:Number(stored.quantity||0),value:Number(stored.value||0),averageCost:Number(stored.averageCost||0)},
     afterMovement
    });
    inventoryOpeningLines.push({
     accountCode:"1300",
     description:"رصيد مخزون افتتاحي — "+String(item.name||itemCode)+" / "+String(warehouse.name||warehouseCode),
     debit:value,credit:0,itemCode,warehouseCode
    });
    if(!Number.isFinite(proposedReplay.balance.quantity)||!Number.isFinite(proposedReplay.balance.value))throw new Error("تعذر احتساب الرصيد الافتتاحي للصنف "+itemCode+" في المخزن "+warehouseCode+".");
   }
   const totalOpeningValue=rnd(openingMovementRows.reduce((sum,line)=>sum+line.value,0));
   inventoryOpeningChange={
    date:openingDate,lines:openingMovementRows,totalValue:totalOpeningValue,
    totalStockValueSnapshot:currentStockTotal.value,
    inventoryLedgerValueSnapshot:currentInventoryLedger
   };
   openingLines.push(...inventoryOpeningLines);
  }
  if(!openingLines.length)throw new Error("إجمالي الأرصدة المدخلة يساوي صفرًا.");
  const initialBalance=balance(openingLines),offset=initialBalance.difference,openingAccount=(chart||{})["3900"];
  if(Math.abs(offset)>0.01&&(!openingAccount||openingAccount.isGroup||openingAccount.active===false||openingAccount.type!=="equity"))throw new Error("حساب 3900 — موازنة الأرصدة الافتتاحية غير موجود أو غير نشط أو غير قابل للترحيل.");
  if(Math.abs(offset)>0.01)openingLines.push({accountCode:"3900",description:"حساب موازنة الأرصدة الافتتاحية",debit:offset< -0.01?Math.abs(offset):0,credit:offset>0.01?offset:0});
  const journalId=uid("OPENING"),journal={
   id:journalId,number:journalNumberFor(openingDate,journalId),type:"journal",sourceType:"manual",openingBalance:true,
   date:openingDate,description:txt(body.description||"قيد الأرصدة الافتتاحية",500),
   reference:txt(body.reference||("OPENING-"+openingDate),120),currency:"EGP",
   lines:normalizeJournalAnalyticLines(openingLines,chart||{}),
   ...(inventoryOpeningChange?{inventoryOpeningBalancesChange:inventoryOpeningChange}:{}),
   createdAt:now,createdBy:claims.sub,
   createdByName:txt(profile.fullName||profile.username||profile.email,120),status:"pending_review"
  };
  const validation=validateJournal(journal,chart||{},centers||{});
  validation.errors.push(...await securityDepositPartyRegistryErrors(journal.lines,chart||{},adminRead));
  if(validation.errors.length)throw new Error("تعذر إنشاء قيد الأرصدة الافتتاحية: "+validation.errors.join("؛ "));
  journal.balance=validation.balance;journal.errors=[];
  const updates={};
  updates["documents/"+journalId]=journal;
  updates["reviewQueue/"+journalId]=reviewRecord(journal);
  const openingDraftOwnerKey=String(claims.sub||"").replace(/[^A-Za-z0-9_-]/g,"");
  if(openingDraftOwnerKey)updates["openingBalancesDrafts/"+openingDraftOwnerKey]=null;
  updates["audit/"+uid("AUD")]={action:"submit_opening_balances",documentId:journalId,sourceType:"manual",openingBalance:true,lineCount:journal.lines.length,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,id:journalId,number:journal.number,status:journal.status,balance:journal.balance,openingBalance:true};
 }
 if(action==="changeInventoryMovement"){
  const mode=txt(body.mode,24);
  if(!["editMovement","deleteMovement","setBalance"].includes(mode))throw new Error("نوع تعديل حركة المخزون غير صحيح.");
  requireFinanceArea("inventory",mode==="deleteMovement"?"delete":"edit");
  const warehouseCode=id(body.warehouseCode||"default"),itemCode=id(body.itemCode||"");
  const items=(await adminRead("items"))||{};
  if(!items[itemCode])throw new Error("الصنف المطلوب غير موجود في دليل الأصناف.");
  const allMovements=(await adminRead("inventory/movements"))||{},balances=(await adminRead("inventory/balances"))||{},allJournals=(await adminRead("journals"))||{};
  const movementId=mode==="setBalance"?uid("MOVADJ"):id(body.movementId||"");
  const beforeMovement=mode==="setBalance"?null:allMovements[movementId];
  if(mode!=="setBalance"&&(!beforeMovement||String(beforeMovement.itemCode||"")!==itemCode||String(beforeMovement.warehouseCode||"default")!==warehouseCode))throw new Error("حركة المخزون غير موجودة أو لا تتبع الصنف والمخزن المحددين.");
  if(beforeMovement){
   if(beforeMovement.cancelledByJournalDeletion){
    if(mode!=="deleteMovement")throw new Error("هذه الحركة ملغاة بحذف القيد. يمكن حذف سجلها نهائيًا من شاشة المخزون، لكن لا يمكن تعديلها.");
   }else if(beforeMovement.cancelledByJournalUnpost||beforeMovement.reversedByJournalId){
    throw new Error("هذه الحركة مفكوكة الترحيل أو معكوسة؛ لا يمكن تعديلها أو حذف سجلها من شاشة المخزون.");
   }else{
    if(beforeMovement.journalId){
     const linkedJournal=allJournals[String(beforeMovement.journalId)]||await adminRead("documents/"+id(beforeMovement.journalId));
     if(linkedJournal&&linkedJournal.status==="posted")throw new Error("هذه الحركة مرتبطة بقيد مرحّل. لا تعدّلها من سجل المخزون مباشرة؛ عدّل الفاتورة المصدر أو عالج القيد المرتبط أولًا.");
    }
    if(beforeMovement.invoiceId){
     const invoice=await adminRead("documents/"+id(beforeMovement.invoiceId));
     if(invoice&&invoice.status==="posted")throw new Error("حركة الفاتورة ما زالت مرتبطة بفاتورة مرحّلة. لا يمكن تعديلها منفردة حتى لا تختلف الفاتورة عن المخزون.");
    }
   }
  }
  const oldStoredBalance=(balances[warehouseCode]&&balances[warehouseCode][itemCode])||{quantity:0,value:0,averageCost:0};
  const signature=inventoryMovementSignature(inventoryMovementEntries(allMovements,warehouseCode,itemCode));
  let afterMovement=null;
  if(mode==="editMovement"){
   const movementDate=date(body.date),kind=txt(body.kind,16),quantity=num(body.quantity),value=num(body.value);
   if(!["purchase","sale"].includes(kind))throw new Error("نوع الحركة يجب أن يكون إضافة / وارد أو صرف / صادر.");
   if(quantity<=0)throw new Error("الكمية يجب أن تكون أكبر من صفر.");
   afterMovement={...beforeMovement,date:movementDate,kind,quantity:kind==="purchase"?quantity:-quantity,value:kind==="purchase"?value:-value,unitCost:rnd(value/quantity),updatedAt:now,updatedBy:claims.sub};
  }else if(mode==="setBalance"){
   const targetQuantity=num(body.quantity),targetValue=num(body.value),movementDate=date(body.date||new Date(now).toISOString().slice(0,10));
   const allowZeroQuantityRoundingResidual=targetQuantity<=0.005&&targetValue<=0.01;
   const currentReplay=replayInventoryMovements(allMovements,warehouseCode,itemCode,{mode:"setBalance",allowZeroQuantityRoundingResidual});
   const quantityDelta=rnd(targetQuantity-currentReplay.balance.quantity),valueDelta=rnd(targetValue-currentReplay.balance.value);
   if(Math.abs(quantityDelta)>0.005||Math.abs(valueDelta)>0.01)afterMovement={id:movementId,date:movementDate,itemCode,warehouseCode,kind:"adjustment",quantity:quantityDelta,value:valueDelta,
    unitCost:Math.abs(quantityDelta)>0.005?rnd(Math.abs(valueDelta/quantityDelta)):0,description:txt(body.description||"تسوية رصيد مخزون",250),
    manualAdjustment:true,createdAt:now,createdBy:claims.sub,updatedAt:now,updatedBy:claims.sub};
  }
  const allowZeroQuantityRoundingResidual=mode==="setBalance"&&num(body.quantity)<=0.005&&num(body.value)<=0.01;
  await assertYearOpen(mode==="deleteMovement"?beforeMovement.date:mode==="editMovement"?afterMovement.date:(afterMovement&&afterMovement.date||body.date||new Date(now).toISOString().slice(0,10)));
  const replay=replayInventoryMovements(allMovements,warehouseCode,itemCode,{mode,movementId,afterMovement,allowZeroQuantityRoundingResidual});
  const currentTotal=inventorySubledgerTotal(balances);
  const proposedTotal=rnd(currentTotal.value-Number(oldStoredBalance.value||0)+Number(replay.balance.value||0));
  const ledgerValue=inventoryLedgerControlValue(allJournals),deltaValue=rnd(proposedTotal-ledgerValue),journalDate=new Date(now).toISOString().slice(0,10);
  const changeRecord={mode,movementId,itemCode,warehouseCode,beforeMovement:beforeMovement?{...beforeMovement}:null,afterMovement:afterMovement?{...afterMovement}:null,
   movementSignature:signature,balanceSnapshot:{quantity:Number(oldStoredBalance.quantity||0),value:Number(oldStoredBalance.value||0),averageCost:Number(oldStoredBalance.averageCost||0)},
   totalStockValueSnapshot:currentTotal.value,inventoryLedgerValueSnapshot:ledgerValue,resultBalance:replay.balance,
   allowZeroQuantityRoundingResidual,createdAt:now,createdBy:claims.sub};
  if(Math.abs(deltaValue)>0.01){
   const journalId=uid("JRN"),description=mode==="deleteMovement"?"حذف حركة مخزون":mode==="setBalance"?"تسوية رصيد مخزون":"تعديل حركة مخزون";
   const roundingAdjustment=allowZeroQuantityRoundingResidual&&Math.abs(deltaValue)<=0.02+0.000001;
   const increaseOffsetAccount=roundingAdjustment?"4302":"3900",decreaseOffsetAccount=roundingAdjustment?"7902":"3900";
   const chart=(await adminRead("chartOfAccounts"))||{};
   const requiredRoundingOffset=deltaValue>0?increaseOffsetAccount:decreaseOffsetAccount;
   if(roundingAdjustment&&(!chart[requiredRoundingOffset]||chart[requiredRoundingOffset].active===false))throw new Error("لا يمكن تسوية فرق التقريب قبل تفعيل حساب "+requiredRoundingOffset+".");
   const lines=deltaValue>0?[
    {accountCode:"1300",description:"تسوية قيمة المخزون — "+itemCode,debit:deltaValue,credit:0,itemCode,warehouseCode},
    {accountCode:increaseOffsetAccount,description:roundingAdjustment?"فروق تقريب دائنة لتسوية قيمة المخزون":"مقابل تسوية قيمة المخزون",debit:0,credit:deltaValue}
   ]:[
    {accountCode:decreaseOffsetAccount,description:roundingAdjustment?"فروق تقريب مدينة لتسوية قيمة المخزون":"مقابل تسوية قيمة المخزون",debit:Math.abs(deltaValue),credit:0},
    {accountCode:"1300",description:"تسوية قيمة المخزون — "+itemCode,debit:0,credit:Math.abs(deltaValue),itemCode,warehouseCode}
   ];
   const journal={id:journalId,number:journalNumberFor(journalDate,journalId),type:"journal",sourceType:"manual",date:journalDate,
    description:description+" — "+itemCode+" / "+warehouseCode,reference:"INV-ADJ-"+movementId,currency:"EGP",
    lines,status:"pending_review",inventoryMovementChange:changeRecord,createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120)};
   const centers=(await adminRead("costCenters"))||{},validation=validateJournal(journal,chart,centers);
   if(validation.errors.length)throw new Error(validation.errors.join("؛ "));
   journal.balance=validation.balance;journal.errors=[];
   const updates={};updates["documents/"+journalId]=journal;updates["reviewQueue/"+journalId]=reviewRecord(journal);
   updates["audit/"+uid("AUD")]={action:"request_inventory_movement_change",documentId:journalId,movementId,mode,itemCode,warehouseCode,deltaValue,uid:claims.sub,createdAt:now};
   await adminPatch(updates);
   return {success:true,pendingReview:true,id:journalId,number:journal.number,status:"pending_review",deltaValue,resultBalance:replay.balance};
  }
  const updates={};
  if(mode==="deleteMovement")updates["inventory/movements/"+movementId]=null;
  else if(afterMovement)updates["inventory/movements/"+movementId]=afterMovement;
  updates["inventory/balances/"+warehouseCode+"/"+itemCode]={...replay.balance,updatedAt:now,updatedBy:claims.sub};
  updates["audit/"+uid("AUD")]={action:"apply_inventory_movement_change_without_value_impact",movementId,mode,itemCode,warehouseCode,uid:claims.sub,createdAt:now,before:beforeMovement||null,after:afterMovement||null};
  await adminPatch(updates);
  return {success:true,applied:true,pendingReview:false,movementId,resultBalance:replay.balance,deltaValue:0};
 }
 if(action==="bulkImportJournals"){
  if(profile.role!=="admin")throw new Error("استيراد أرشيف القيود متاح لمدير النظام فقط.");
  requireFinanceArea("journal","add");
  const batchId=txt(body.batchId||"",100);
  if(!batchId||!/^[A-Za-z0-9_-]+$/.test(batchId))throw new Error("رقم دفعة الاستيراد غير صالح.");
  const imported=Array.isArray(body.journals)?body.journals:[];
  if(!imported.length||imported.length>5)throw new Error("أرسل من 1 إلى 5 قيود في كل دفعة.");
  const totalLines=imported.reduce((sum,item)=>sum+(Array.isArray(item&&item.lines)?item.lines.length:0),0);
  if(totalLines>500)throw new Error("تجاوزت الدفعة حد 500 سطر. أعد تقسيم دفعة النقل.");
  const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
  const now=Date.now(),updates={},results=[],seen=new Set();
  let created=0,skipped=0,pendingReview=0,needsCorrection=0;
  const sourceKeys=new Set();
  for(let index=0;index<imported.length;index++){
   const input=imported[index]||{},docId=id(input.id||"");
   if(!docId.startsWith("LEGACY_"))throw new Error("معرف القيد رقم "+(index+1)+" لا يحمل بادئة استيراد الأرشيف.");
   if(seen.has(docId))throw new Error("معرف القيد "+docId+" مكرر داخل الدفعة.");
   seen.add(docId);
   if(input.importBatchId!==batchId)throw new Error("رقم دفعة القيد "+docId+" لا يطابق الدفعة الحالية.");
   const sourceGroupKey=txt(input.sourceGroupKey||"",160);
   if(!sourceGroupKey||sourceKeys.has(sourceGroupKey))throw new Error("مرجع مجموعة المصدر مفقود أو مكرر: "+docId);
   sourceKeys.add(sourceGroupKey);
   const existing=await adminRead("documents/"+docId);
   if(existing){
    if(existing.sourceType==="legacyImport"&&existing.importBatchId===batchId&&existing.sourceGroupKey===sourceGroupKey){
     skipped++;results.push({id:docId,status:existing.status||"existing",skipped:true,lineCount:(existing.lines||[]).length});continue;
    }
    throw new Error("يوجد مستند بنفس المعرف "+docId+" لكنه لا يطابق دفعة الاستيراد؛ أوقف النقل وافحص السجل.");
   }
   if(input.type!=="journal"||input.sourceType!=="legacyImport")throw new Error("نوع المستند أو مصدره غير صحيح للقيد "+docId);
   const journalDate=date(input.date);await assertYearOpen(journalDate);const currency=txt(input.currency||"EGP",3);
   if(currency!=="EGP")throw new Error("أرشيف القيود الحالي بالجنيه المصري فقط.");
   const rawLines=Array.isArray(input.lines)?input.lines:[];
   if(rawLines.length<2||rawLines.length>500)throw new Error("عدد سطور القيد "+docId+" يجب أن يكون من 2 إلى 500.");
   const sourceFieldKeys=["sourceLineNo","sourceAccountCode","sourceAccountName","sourceAnalyticCode","sourceAnalyticName","sourceAdditionalDescription","sourceEndorsement","sourceProjectOrChequeRef","sourceInvoiceNumber","sourceDateOriginal"];
   const lines=rawLines.map((line,lineIndex)=>{
    if(!line||typeof line!=="object"||Array.isArray(line))throw new Error("بيانات السطر "+(lineIndex+1)+" في "+docId+" غير صحيحة.");
    const accountCode=txt(line.accountCode||"",32),debit=line.debit===""||line.debit===null||line.debit===undefined?0:Number(line.debit),credit=line.credit===""||line.credit===null||line.credit===undefined?0:Number(line.credit);
    if(!Number.isFinite(debit)||!Number.isFinite(credit)||debit<0||credit<0||debit>1e15||credit>1e15)throw new Error("قيمة مدين/دائن غير صحيحة في القيد "+docId+" السطر "+(lineIndex+1));
    if(!chart[accountCode]||chart[accountCode].isGroup||chart[accountCode].active===false)throw new Error("الحساب "+accountCode+" غير موجود أو غير قابل للترحيل في القيد "+docId);
    const row={accountCode,description:txt(line.description||"",250),debit,credit,costCenterId:txt(line.costCenterId||"",120),projectCode:txt(line.projectCode||"",120),partyType:txt(line.partyType||"",80),partyId:txt(line.partyId||"",120)};
    sourceFieldKeys.forEach(key=>{
     if(Object.prototype.hasOwnProperty.call(line,key)){
      const value=line[key];
      row[key]=key==="sourceLineNo"?(Number.isInteger(Number(value))?Number(value):null):txt(value||"",1000);
     }
    });
    return row;
   });
   const sourceWarnings=Array.isArray(input.needsCorrectionReasons)?input.needsCorrectionReasons.map(value=>txt(value,1000)).filter(Boolean).slice(0,100):[];
   if(input.forceNeedsCorrection===true&&!sourceWarnings.length)sourceWarnings.push("القيد وارد من الأرشيف ويحتاج مراجعة تصنيف المصدر قبل الاعتماد.");
   const journal={
    id:docId,number:txt(input.number||input.sourceJournalNumber||docId,120),type:"journal",
    sourceType:"legacyImport",sourceId:docId,date:journalDate,
    description:txt(input.description||"",500),reference:txt(input.reference||input.sourceJournalNumber||"",120),
    currency:"EGP",lines,sourceJournalNumber:txt(input.sourceJournalNumber||"",80),
    sourceDate:journalDate,sourceFirstExcelRow:Number(input.sourceFirstExcelRow)||0,
    sourceLastExcelRow:Number(input.sourceLastExcelRow)||0,sourceLineCount:lines.length,
    sourceGroupKey,importBatchId:batchId,importSourceFile:"edit.xlsx",
    importSourceDigest:txt(input.importSourceDigest||"",128),
    sourceTotals:input.sourceTotals&&typeof input.sourceTotals==="object"?input.sourceTotals:{},
    warnings:sourceWarnings,sourceWarningsAcknowledgedAt:null,sourceWarningsAcknowledgedBy:"",
    createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),
    title:"قيد أرشيف "+txt(input.sourceJournalNumber||docId,80)+" — "+journalDate
   };
   if(Number(input.sourceLineCount)!==lines.length)throw new Error("عدد سطور المصدر لا يطابق السطور المرسلة للقيد "+docId);
   const declaredTotals=input.sourceTotals&&typeof input.sourceTotals==="object"?input.sourceTotals:{};
   const actualDebit=lines.reduce((sum,line)=>sum+Number(line.debit||0),0),actualCredit=lines.reduce((sum,line)=>sum+Number(line.credit||0),0);
   if(!Number.isFinite(Number(declaredTotals.debit))||!Number.isFinite(Number(declaredTotals.credit))||Math.abs(actualDebit-Number(declaredTotals.debit))>0.000001||Math.abs(actualCredit-Number(declaredTotals.credit))>0.000001)throw new Error("إجمالي المدين أو الدائن لا يطابق تفاصيل المصدر للقيد "+docId);
   const normalizedLines=normalizeJournalAnalyticLines(journal.lines,chart);
   journal.lines=normalizedLines;
   const validation=validateJournal(journal,chart,centers);
   journal.balance=validation.balance;
   journal.errors=validation.errors;
   journal.status=validation.errors.length||sourceWarnings.length?"needs_correction":"pending_review";
   if(journal.status==="pending_review"){
    updates["reviewQueue/"+docId]=reviewRecord(journal);
    pendingReview++;
   }else{
    updates["reviewQueue/"+docId]=null;
    needsCorrection++;
   }
   updates["documents/"+docId]=journal;
   created++;
   results.push({id:docId,status:journal.status,lineCount:lines.length,errors:journal.errors,warnings:sourceWarnings});
  }
  updates["audit/"+uid("AUD")]={action:"bulk_import_legacy_journals",batchId,requested:imported.length,created,skipped,pendingReview,needsCorrection,totalLines,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,batchId,requested:imported.length,created,skipped,pendingReview,needsCorrection,totalLines,results};
 }
 if(action==="closeFiscalYear"){
  requireFinanceArea("journal","add");
  const now=Date.now();
  const year=String(body.year||"").slice(0,4);
  if(!/^[0-9]{4}$/.test(year))throw new Error("حدد السنة المالية المطلوب إقفالها بأربعة أرقام.");
  if(Number(year)>=new Date().getFullYear())throw new Error("لا يمكن إقفال السنة المالية قبل انتهائها بالكامل. اختر سنة سابقة مكتملة.");
  const retainedCode=txt(body.retainedEarningsCode||"",32);
  const existingLock=await adminRead("closedYears/"+year);
  if(existingLock&&existingLock.journalId)throw new Error("السنة المالية "+year+" مقفلة بالفعل بقيد الإقفال "+String(existingLock.journalNumber||existingLock.journalId)+".");
  const chart=(await adminRead("chartOfAccounts"))||{};
  const retained=chart[retainedCode];
  if(!retained)throw new Error("اختر حساب الأرباح المحتجزة من دليل الحسابات.");
  if(retained.type!=="equity"||retained.isGroup||retained.active===false)throw new Error("حساب الأرباح المحتجزة يجب أن يكون حساب حقوق ملكية قابلًا للترحيل وغير تجميعي.");
  const retainedName=String(retained.name||"");
  if(retainedCode==="3100"||retained.isComputed===true||(!/أرباح|ارباح|retained\s+earnings/i.test(retainedName)&&!retained.isRetainedEarnings))throw new Error("اختر حساب أرباح مرحلة أو أرباح محتجزة مستقلًا عن رأس المال والحسابات المحسوبة.");
  if(retained.subledgerType||retained.isControl)throw new Error("حساب الأرباح المحتجزة يجب ألا يكون حسابًا رقابيًا مرتبطًا بأطراف تحليلية.");
  const documents=(await adminRead("documents"))||{};
  const unposted=Object.values(documents).filter(doc=>doc&&typeof doc==="object"&&financialRecordEffectiveDate(doc).slice(0,4)===year&&!["posted","cancelled"].includes(String(doc.status||"")));
  if(unposted.length)throw new Error("لا يمكن إقفال "+year+" قبل ترحيل كل مستنداتها: يوجد "+unposted.length+" مستند أو قيد غير مرحّل في هذه السنة ("+unposted.slice(0,5).map(doc=>String(doc.number||doc.id)).join("، ")+").");
  const periods=(await adminRead("periods"))||{};
  const entries={};
  Object.keys(periods).filter(key=>String(key).slice(0,4)===year).forEach(key=>{const bucket=periods[key]&&periods[key].entries||{};Object.keys(bucket).forEach(entryKey=>{entries[entryKey]=bucket[entryKey];});});
  const postedJournals=Object.values(entries).filter(entry=>entry&&entry.status==="posted"&&String(entry.sourceType||"")!=="yearEndClose");
  if(!postedJournals.length)throw new Error("لا توجد قيود مرحّلة في "+year+" تستوجب الإقفال.");
  const totals={};
  postedJournals.forEach(journal=>{(journal.lines||[]).forEach(line=>{
   const code=String(line.accountCode||""),account=chart[code];
   if(!account||account.isGroup||account.active===false)return;
   if(account.type!=="revenue"&&account.type!=="expense")return;
   const bucket=totals[code]||(totals[code]={account:account,debit:0,credit:0});
   bucket.debit+=Number(line.debit||0);bucket.credit+=Number(line.credit||0);
  });});
  const closingLines=[];
  let revenueTotal=0,expenseTotal=0,netIncome=0;
  Object.keys(totals).sort().forEach(code=>{
   const bucket=totals[code],isRevenue=bucket.account.type==="revenue";
   const balanceValue=Math.round((isRevenue?bucket.credit-bucket.debit:bucket.debit-bucket.credit)*100)/100;
   if(Math.abs(balanceValue)<0.01)return;
   const amount=Math.abs(balanceValue),label=String(bucket.account.name||code);
   if(isRevenue){revenueTotal+=balanceValue;netIncome+=balanceValue;}
   else{expenseTotal+=balanceValue;netIncome-=balanceValue;}
   closingLines.push(balanceValue>0
    ?{accountCode:code,debit:isRevenue?amount:0,credit:isRevenue?0:amount,description:"إقفال "+label+" — السنة المالية "+year}
    :{accountCode:code,debit:isRevenue?0:amount,credit:isRevenue?amount:0,description:"إقفال "+label+" — السنة المالية "+year});
  });
  netIncome=Math.round(netIncome*100)/100;
  if(!closingLines.length)throw new Error("أرصدة الإيرادات والمصروفات في "+year+" كلها صفر؛ لا حاجة إلى قيد إقفال.");
  closingLines.push({accountCode:retainedCode,debit:netIncome<0?Math.abs(netIncome):0,credit:netIncome>0?netIncome:0,description:"صافي "+(netIncome>=0?"ربح":"خسارة")+" السنة المالية "+year+" إلى "+String(retained.name||retainedCode)});
  const closeDate=year+"-12-31",journalId=uid("DOC");
  const closing={id:journalId,number:journalNumberFor(closeDate,journalId),type:"journal",date:closeDate,description:"قيد إقفال السنة المالية "+year+" — ترحيل أرصدة الإيرادات والمصروفات إلى "+String(retained.name||retainedCode),reference:"YEAR-CLOSE-"+year,currency:"EGP",lines:closingLines,status:"posted",sourceType:"yearEndClose",sourceId:year,createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),approvedAt:now,approvedBy:claims.sub,postedAt:now,updatedAt:now,updatedBy:claims.sub,netIncome:netIncome,revenueTotal:Math.round(revenueTotal*100)/100,expenseTotal:Math.round(expenseTotal*100)/100};
  const validation=validateJournal(closing,chart,(await adminRead("costCenters"))||{});
  if(validation.errors.length)throw new Error(validation.errors.join("؛ "));
  const updates=journalUpdates(closing);
  updates["documents/"+journalId]=closing;
  updates["reviewQueue/"+journalId]=null;
  updates["closedYears/"+year]={year:year,closedAt:now,closedBy:claims.sub,journalId:journalId,journalNumber:closing.number,retainedEarningsCode:retainedCode,netIncome:netIncome};
  updates["audit/"+uid("AUD")]={action:"close_fiscal_year",year:year,journalId:journalId,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,year:year,journalId:journalId,journalNumber:closing.number,netIncome:netIncome,revenueTotal:closing.revenueTotal,expenseTotal:closing.expenseTotal,lines:closingLines.length,retainedEarningsCode:retainedCode};
 }
 if(action==="submitCreditNote"){
  requireFinanceArea("invoices","add");
  const now=Date.now(),sourceId=id(body.sourceInvoiceId||"");
  const source=await adminRead("documents/"+sourceId);
  if(!source||source.type!=="invoice"||source.status!=="posted")throw new Error("اختر فاتورة مرحّلة لإنشاء إشعار دائن عليها.");
  const invoiceType=source.invoiceType==="purchase"?"purchase":"sales";
  const noteDate=date(body.date||source.date||"");await assertYearOpen(noteDate);
  const goodsReturned=body.goodsReturned===true,reason=txt(body.reason||"",160);
  if(!reason)throw new Error("حدد سبب الإشعار الدائن.");
  const sourceLines=Array.isArray(source.lines)?source.lines:[],sourceAmounts=invoiceLineAmounts(source);
  const sourceCogs=Array.isArray(source.cogsLines)?source.cogsLines:[];
  const creditedBefore=source.creditedLines&&typeof source.creditedLines==="object"?source.creditedLines:{};
  const sourceNet=Number(source.totals&&source.totals.net||0),sourceVat=Number(source.totals&&source.totals.vat||0);
  const sourceOtherTax=Number(source.totals&&source.totals.otherTax||0);
  if(sourceOtherTax>0.01)throw new Error("الفاتورة المصدر تحتوي على ضرائب أو رسوم إضافية غير مهيأة للإشعارات الدائنة التلقائية. أنشئ قيد تسوية يدويًا بعد مراجعة الضريبة الإضافية.");
  const sourceJournalId=String(source.journalId||"").trim();
  const sourceJournal=sourceJournalId?(await adminRead("journals/"+id(sourceJournalId))||await adminRead("documents/"+id(sourceJournalId))):null;
  const vatType=invoiceType==="purchase"?"vat_input":"vat_output";
  const sourceVatLine=(sourceJournal&&Array.isArray(sourceJournal.lines)?sourceJournal.lines:[]).find(line=>String(line&&line.taxType||"")===vatType)||null;
  const defaultVatCode=invoiceType==="purchase"?"VAT-IN-14":"VAT-OUT-14";
  const vatTaxCode=String(sourceVatLine&&sourceVatLine.taxCode||source.taxCode||defaultVatCode);
  const vatAccountCode=String(sourceVatLine&&sourceVatLine.accountCode||source.vatAccountCode||(invoiceType==="purchase"?"1410":"2110"));
  const vatRate=sourceNet>0?sourceVat/sourceNet:Number(source.taxRate||0)/100;
  const requested=Array.isArray(body.lines)?body.lines.slice(0,100):[];
  if(!requested.length)throw new Error("أضف سطرًا واحدًا على الأقل للإشعار.");
  const balances=(await adminRead("inventory/balances"))||{},movements=(await adminRead("inventory/movements"))||{},chart=(await adminRead("chartOfAccounts"))||{};
  if(sourceVat>0.01){
   const vatAccount=chart[vatAccountCode];
   if(!vatAccount||vatAccount.isGroup||vatAccount.active===false)throw new Error("حساب ضريبة القيمة المضافة الأصلي "+vatAccountCode+" غير موجود أو غير نشط؛ لا يمكن ترحيل الإشعار بأمان.");
  }
  const lines=[];let netTotal=0,vatTotal=0,costTotal=0;
  for(let rowIndex=0;rowIndex<requested.length;rowIndex++){
   const row=requested[rowIndex]||{},index=Number(row.lineIndex);
   if(!Number.isInteger(index)||index<0||index>=sourceLines.length)throw new Error("سطر الفاتورة المحدد في الصف "+String(rowIndex+1)+" غير صحيح.");
   const sourceLine=sourceLines[index],kind=sourceLine.kind==="stock"?"stock":"service";
   const invoicedQty=num(sourceLine.quantity||0),qty=num(row.quantity||0),price=num(sourceLine.unitPrice||0);
   const prior=creditedBefore[String(index)]||{},creditedQty=num(prior.quantity||0),creditedAmount=num(prior.amount||0);
   const lineNet=rnd(sourceAmounts[index]&&sourceAmounts[index].amount||0);
   const hasAmount=row.amount!==undefined&&row.amount!==null&&String(row.amount).trim()!=="";
   const defaultAmount=qty>0&&invoicedQty>0?rnd(lineNet*qty/invoicedQty):0;
   const lineAmount=hasAmount?num(row.amount):defaultAmount;
   if(!(lineAmount>0))throw new Error("قيمة الصف "+String(rowIndex+1)+" يجب أن تكون أكبر من صفر.");
   if(qty>0&&qty>invoicedQty-creditedQty+0.0001)throw new Error("الكمية المرتجعة من الصف "+String(rowIndex+1)+" أكبر من الكمية المتبقية غير المرتجعة.");
   if(lineAmount>lineNet-creditedAmount+0.01)throw new Error("قيمة الإشعار للصف "+String(rowIndex+1)+" أكبر من صافي قيمة البند بعد الخصومات أو من القيمة المتبقية غير المُدْخلة في إشعارات سابقة.");
   let itemCode="",warehouseCode="",unitCost=0,onHandQty=0,consumedQty=0,onHandValue=0,consumedValue=0,costVariance=0;
   let stockMovementQuantity=0,stockMovementValue=0,purchaseExpenseAccountCode="";
   if(kind==="stock"){itemCode=id(sourceLine.itemCode||"");warehouseCode=id(sourceLine.warehouseCode||"default");}
   if(invoiceType==="sales"&&kind==="stock"&&goodsReturned){
    let cogsRow=sourceCogs.find(item=>Number(item.invoiceLineIndex)===index)||null;
    if(!cogsRow&&source.cogsJournalId){
     const cogsJournal=await adminRead("documents/"+id(source.cogsJournalId))||await adminRead("journals/"+id(source.cogsJournalId));
     const cogsLine=((cogsJournal&&cogsJournal.lines)||[]).find(line=>String(line.accountCode||"")==="5100"&&String(line.itemCode||"")===String(sourceLine.itemCode||""));
     if(cogsLine)cogsRow={invoiceLineIndex:index,itemCode:cogsLine.itemCode,warehouseCode:cogsLine.warehouseCode||sourceLine.warehouseCode,unitCost:Number(cogsLine.unitCost||0)||(Number(cogsLine.quantity||0)>0?Number(cogsLine.debit||0)/Number(cogsLine.quantity):0)};
    }
    if(!source.cogsJournalId)throw new Error("الفاتورة المصدر بلا قيد تكلفة مبيعات؛ لا يمكن إرجاع البضاعة للمخزن بأمان.");
    if(!cogsRow)throw new Error("لا يوجد سطر تكلفة مبيعات للصف "+String(rowIndex+1)+" في الفاتورة المصدر.");
    unitCost=num(cogsRow.unitCost||0);warehouseCode=id(cogsRow.warehouseCode||sourceLine.warehouseCode||"default");itemCode=id(cogsRow.itemCode||sourceLine.itemCode||"");
    if(!(unitCost>0))throw new Error("تكلفة الوحدة للصف "+String(rowIndex+1)+" غير معروفة؛ لا يمكن حساب قيمة الإرجاع.");
    const cost=rnd(qty*unitCost);stockMovementQuantity=qty;stockMovementValue=cost;costTotal=rnd(costTotal+cost);
   }else if(invoiceType==="purchase"&&kind==="stock"){
    const stock=balances[warehouseCode]&&balances[warehouseCode][itemCode]||{quantity:0,value:0,averageCost:0};
    let attributedQty=0,attributedValue=0,previouslyReturnedQty=0;
    Object.values(movements).forEach(movement=>{
     if(!inventoryMovementIsActive(movement)||String(movement.itemCode||"")!==itemCode||String(movement.warehouseCode||"default")!==warehouseCode||Number(movement.quantity||0)>=0)return;
     if(String(movement.kind||"")==="purchaseReturn"&&String(movement.sourceInvoiceId||"")===String(source.id)){
      previouslyReturnedQty+=Math.abs(Number(movement.quantity||0));
      return;
     }
     const nestedAllocations=Array.isArray(movement.stockIssueLines)?movement.stockIssueLines.filter(row=>row&&String(row.itemCode||itemCode)===itemCode&&String(row.warehouseCode||warehouseCode)===warehouseCode).flatMap(row=>Array.isArray(row.supplierAllocations)?row.supplierAllocations:Array.isArray(row.stockLotAllocations)?row.stockLotAllocations:[]):[];
     const allocations=Array.isArray(movement.supplierAllocations)&&movement.supplierAllocations.length?movement.supplierAllocations:Array.isArray(movement.stockLotAllocations)&&movement.stockLotAllocations.length?movement.stockLotAllocations:nestedAllocations;
     if(!allocations.length)throw new Error("توجد حركة صرف للصنف "+itemCode+" دون توزيع كامل على فواتير الموردين؛ لا يمكن تحديد الكمية المتبقية من الفاتورة بأمان.");
     const allocatedQty=allocations.reduce((sum,allocation)=>sum+Number(allocation&&allocation.quantity||0),0),movementQty=Math.abs(Number(movement.quantity||0));
     if(Math.abs(allocatedQty-movementQty)>0.005)throw new Error("توزيع تكلفة حركة الصنف "+itemCode+" غير مكتمل؛ لا يمكن احتساب مردود المورد من هذه الحركة بأمان.");
     const matchedQty=allocations.filter(allocation=>String(allocation&&allocation.sourcePurchaseInvoiceId||"")===String(source.id)).reduce((sum,allocation)=>sum+Number(allocation.quantity||0),0);
     if(matchedQty<=0)return;
     attributedQty+=matchedQty;attributedValue+=Math.abs(Number(movement.value||0))*(matchedQty/allocatedQty);
    });
    if(attributedQty+previouslyReturnedQty>invoicedQty+0.005)throw new Error("الكمية المسجلة كمستهلكة أو مردودة من فاتورة المورد تتجاوز كمية الفاتورة للصنف "+itemCode+".");
    const sourceOnHandQty=Math.max(0,rnd(invoicedQty-attributedQty-previouslyReturnedQty));
    if(sourceOnHandQty>Number(stock.quantity||0)+0.005)throw new Error("رصيد المخزون الحالي لا يكفي لإثبات الجزء المتبقي من فاتورة المورد للصنف "+itemCode+". راجع حركات المخزون ومصادر الصرف قبل الإشعار.");
    if(goodsReturned){
     if(!(qty>0))throw new Error("أدخل الكمية المرتجعة للصف "+String(rowIndex+1)+".");
     onHandQty=Math.min(qty,sourceOnHandQty);consumedQty=rnd(qty-onHandQty);
     if(consumedQty>attributedQty+0.0001)throw new Error("الكمية التي تريد إرجاعها أكبر من الكمية التي يمكن تتبع استهلاكها من فاتورة المورد للصنف "+itemCode+".");
     const averageCost=Number(stock.averageCost||0)>0?Number(stock.averageCost):Number(stock.quantity||0)>0?Number(stock.value||0)/Number(stock.quantity||0):0;
     onHandValue=rnd(onHandQty*averageCost);consumedValue=attributedQty>0?rnd(attributedValue*(consumedQty/attributedQty)):0;
     costVariance=rnd(onHandValue+consumedValue-lineAmount);
     stockMovementQuantity=-onHandQty;stockMovementValue=-onHandValue;
    }else{
     onHandQty=sourceOnHandQty;consumedQty=attributedQty;
     const onHandAdjustment=rnd(invoicedQty>0?lineAmount*(onHandQty/invoicedQty):0),consumedAdjustment=rnd(lineAmount-onHandAdjustment);
     if(onHandAdjustment>Number(stock.value||0)+0.01)throw new Error("تخفيض قيمة المخزون المطلوب للصنف "+itemCode+" أكبر من قيمته الحالية.");
     onHandValue=onHandAdjustment;consumedValue=consumedAdjustment;stockMovementQuantity=0;stockMovementValue=-onHandAdjustment;
    }
    if((onHandValue>0.01||consumedValue>0.01)&&(!chart["5100"]||chart["5100"].isGroup||chart["5100"].active===false||chart["5100"].type!=="expense"))throw new Error("حساب تكلفة البضاعة المباعة 5100 غير صالح لتسوية مردود أو تخفيض قيمة مشتريات.");
   }else if(invoiceType==="purchase"&&kind==="service"){
    const override=invoiceJournalOverrideRow(source,"invoiceLine:"+index);
    purchaseExpenseAccountCode=String(override&&override.accountCode||sourceLine.accountCode||"6100");
    const expenseAccount=chart[purchaseExpenseAccountCode];
    if(!expenseAccount||expenseAccount.isGroup||expenseAccount.active===false||expenseAccount.type!=="expense")throw new Error("حساب المصروف الأصلي للبند "+String(rowIndex+1)+" غير صالح؛ راجع الفاتورة المصدر قبل إصدار الإشعار.");
   }
   lines.push({sourceLineIndex:index,sourceInvoiceId:String(source.id),kind,itemCode,warehouseCode,quantity:qty,unitPrice:price,lineNet,unitCost,amount:lineAmount,cost:stockMovementValue,goodsReturned:Boolean(goodsReturned&&kind==="stock"),onHandQuantity:onHandQty,consumedQuantity:consumedQty,onHandValue,consumedValue,costVariance,stockMovementQuantity,stockMovementValue,purchaseExpenseAccountCode,sourceCogsJournalId:kind==="stock"?String(source.cogsJournalId||""):"",description:txt(sourceLine.description||"",250)});
   netTotal=rnd(netTotal+lineAmount);vatTotal=rnd(vatTotal+rnd(lineAmount*vatRate));
  }
  const total=rnd(netTotal+vatTotal);
  if(!(total>0))throw new Error("إجمالي الإشعار يجب أن يكون أكبر من صفر.");
  const partyType=invoiceType==="sales"?"customer":"vendor",controlCode=invoiceType==="sales"?"1210":"281",postingLines=[];
  if(invoiceType==="sales"){
   postingLines.push({accountCode:"4100",debit:netTotal,credit:0,description:"إشعار دائن "+reason});
   if(vatTotal>0)postingLines.push({accountCode:vatAccountCode,debit:vatTotal,credit:0,description:"ضريبة قيمة مضافة — إشعار دائن",taxCode:vatTaxCode,taxType:vatType});
   postingLines.push({accountCode:controlCode,debit:0,credit:total,description:"إشعار دائن "+reason,partyType,partyId:String(source.partyId||""),partyName:String(source.partyName||"")});
   if(costTotal>0){postingLines.push({accountCode:"1300",debit:costTotal,credit:0,description:"إرجاع مخزون — إشعار دائن"});postingLines.push({accountCode:"5100",debit:0,credit:costTotal,description:"عكس تكلفة مبيعات — إشعار دائن"});}
  }else{
   postingLines.push({accountCode:controlCode,debit:total,credit:0,description:"إشعار دائن مورد "+reason,partyType,partyId:String(source.partyId||""),partyName:String(source.partyName||"")});
   if(vatTotal>0)postingLines.push({accountCode:vatAccountCode,debit:0,credit:vatTotal,description:"ضريبة قيمة مضافة مدخلات — إشعار دائن",taxCode:vatTaxCode,taxType:vatType});
   lines.forEach(line=>{
    if(line.kind==="stock"){
     if(line.goodsReturned){
      if(line.onHandValue>0.01)postingLines.push({accountCode:"1300",debit:0,credit:line.onHandValue,description:"إرجاع مخزون — بالتكلفة المتوسطة — "+line.itemCode,itemCode:line.itemCode,warehouseCode:line.warehouseCode});
      if(line.consumedValue>0.01)postingLines.push({accountCode:"5100",debit:0,credit:line.consumedValue,description:"عكس تكلفة بضاعة مستهلكة — "+line.itemCode,itemCode:line.itemCode,warehouseCode:line.warehouseCode});
      if(line.costVariance>0.01)postingLines.push({accountCode:"5100",debit:line.costVariance,credit:0,description:"فرق تكلفة مردود مشتريات أعلى من قيمة إشعار المورد — "+line.itemCode});
      else if(line.costVariance< -0.01)postingLines.push({accountCode:"5100",debit:0,credit:Math.abs(line.costVariance),description:"فرق تكلفة مردود مشتريات أقل من قيمة إشعار المورد — "+line.itemCode});
     }else{
      if(line.onHandValue>0.01)postingLines.push({accountCode:"1300",debit:0,credit:line.onHandValue,description:"تخفيض قيمة مخزون دون إرجاع كمية — "+line.itemCode,itemCode:line.itemCode,warehouseCode:line.warehouseCode});
      if(line.consumedValue>0.01)postingLines.push({accountCode:"5100",debit:0,credit:line.consumedValue,description:"تخفيض تكلفة بضاعة مستهلكة — "+line.itemCode,itemCode:line.itemCode,warehouseCode:line.warehouseCode});
     }
    }else postingLines.push({accountCode:line.purchaseExpenseAccountCode,debit:0,credit:line.amount,description:"تخفيض مصروف شراء — "+line.description});
   });
  }
  const check=balance(postingLines);
  if(Math.abs(check.difference)>0.01)throw new Error("قيد الإشعار الدائن غير متوازن: "+check.difference);
  const noteId=uid("CN"),yearToken=noteDate.slice(0,4),counterPath="counters/creditNoteNumber/"+invoiceType+"/"+yearToken;
  const counter=await adminRead(counterPath),seq=Number(counter&&counter.last||0)+1,number="CN-"+yearToken+"-"+String(seq).padStart(4,"0");
  const doc={id:noteId,type:"creditNote",number,date:noteDate,invoiceType,sourceInvoiceId:String(source.id),sourceInvoiceNumber:String(source.number||""),partyId:String(source.partyId||""),partyName:String(source.partyName||""),currency:"EGP",reason,note:txt(body.note||"",500),goodsReturned,vatAccountCode,taxCode:vatTaxCode,taxType:vatType,lines,postingLines,totals:{net:netTotal,vat:vatTotal,total},status:"pending_review",createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),errors:[],warnings:[]};
  const updates={};updates["documents/"+noteId]=doc;updates["reviewQueue/"+noteId]=reviewRecord(doc);updates[counterPath]={last:seq,updatedAt:now,updatedBy:claims.sub};
  updates["audit/"+uid("AUD")]={action:"submit_credit_note",documentId:noteId,number,sourceInvoiceId:String(source.id),uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,id:noteId,number,status:"pending_review",totals:doc.totals};
 }
 if(action==="submitHrPayrollJournal"){
  requirePermission(profile,"hr_payroll","sendFinance");
  if(!adminReadRoot||!adminPatchRoot)throw new Error("خدمة الربط بين الموارد البشرية والمالية غير متاحة حاليًا.");
  const runId=id(body.payrollRunId||"");
  const run=await adminReadRoot("hr/payrollRuns/"+runId);
  if(!run)throw new Error("كشف المرتبات غير موجود.");
  if(run.status==="financial_posted")return {success:true,alreadyPosted:true,id:run.financialJournalId||run.financialDocumentId||"",status:"financial_posted"};
  if(!["hr_approved","finance_returned"].includes(String(run.status||"")))throw new Error("يجب اعتماد كشف المرتبات من HR أولًا قبل إرساله للمراجعة المالية.");
  if(run.financialDocumentId){
   const linked=await adminRead("documents/"+id(run.financialDocumentId));
   if(linked&&["pending_review","needs_correction"].includes(String(linked.status||""))&&run.status==="finance_pending"){
    return {success:true,alreadySubmitted:true,id:linked.id,number:linked.number,status:linked.status};
   }
   if(linked&&linked.status==="posted"){
    const reconciled=Object.assign({},run,{status:"financial_posted",financialStatus:"posted",financialJournalId:linked.id,financialJournalNumber:linked.number||"",financialPostedAt:linked.postedAt||linked.approvedAt||now,financialPostedBy:linked.approvedBy||""});
    await adminPatchRoot({["hr/payrollRuns/"+runId]:reconciled});
    return {success:true,alreadyPosted:true,id:linked.id,status:"financial_posted"};
   }
  }
  const [accountingRules,employees,chart,advanceRegistry]=await Promise.all([
   adminReadRoot("hr/payrollAccountingRules/current"),
   adminReadRoot("hr/employees"),
   adminRead("chartOfAccounts"),
   adminRead("employeeAdvances")
  ]);
  if(!accountingRules)throw new Error("اضبط حسابات المرتبات من شاشة البيانات الأساسية قبل الإرسال للمراجعة المالية.");
  const expenseCode=id(accountingRules.salaryExpenseAccountCode||"");
  const payableCode=id(accountingRules.salaryPayableAccountCode||"");
  const advanceCode=id(accountingRules.employeeAdvanceAccountCode||"");
  const offsetCode=expenseCode;
  const expense=(chart||{})[expenseCode],payable=(chart||{})[payableCode],advanceAccount=(chart||{})[advanceCode];
  if(!expense||expense.isGroup||expense.active===false||expense.type!=="expense"||expense.subledgerType)throw new Error("حساب مصروف المرتبات غير صالح أو يحتاج طرفًا تحليليًا.");
  if(!payable||payable.isGroup||payable.active===false||payable.type!=="liability"||payable.subledgerType)throw new Error("حساب المرتبات المستحقة غير صالح أو يحتاج طرفًا تحليليًا.");
  if(!advanceAccount||advanceAccount.isGroup||advanceAccount.active===false||advanceAccount.subledgerType!=="employeeAdvance")throw new Error("حساب سلف العاملين غير مرتبط بدليل السلف التحليلي.");
  const period=String(run.period||"");
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))throw new Error("فترة كشف المرتبات غير صالحة.");
  const periodEnd=String(run.periodEnd||new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10));
  const journalDate=date(periodEnd);
  await assertYearOpen(journalDate);
  const employeesById=employees||{};
  const advanceRows=Object.values(advanceRegistry||{}).filter(item=>item&&item.active!==false);
  const employeeAdvanceCredits=new Map();
  let grossTotal=0,netTotal=0,deductionsTotal=0,advanceTotal=0;
  const rows=Array.isArray(run.rows)?run.rows:[];
  if(!rows.length)throw new Error("كشف المرتبات لا يحتوي على موظفين.");
  const seenEmployees=new Set();
  for(const row of rows){
   const employeeId=id(row.employeeId||"");
   if(seenEmployees.has(employeeId))throw new Error("يوجد موظف مكرر في كشف المرتبات.");
   seenEmployees.add(employeeId);
   const employee=employeesById[employeeId];
   if(!employee)throw new Error("تعذر مطابقة الموظف "+String(row.employeeCode||employeeId)+" مع البيانات الأساسية.");
   const gross=rnd(num(row.grossSalary)),net=rnd(num(row.netSalary)),deductions=rnd(num(row.totalDeductions));
   if(gross<0||net<0||deductions<0||Math.abs(gross-net-deductions)>0.02)throw new Error("صافي وإجمالي وخصومات الموظف "+String(employee.name||row.employeeName||employeeId)+" غير متطابقة.");
   const advanceAmount=rnd((Array.isArray(row.lineItems)?row.lineItems:[]).filter(item=>item&&item.type==="advance").reduce((sum,item)=>sum+num(item.amount||0),0));
   if(advanceAmount>deductions+0.01)throw new Error("خصم السلفة يتجاوز إجمالي خصومات الموظف "+String(employee.name||employeeId)+".");
   if(advanceAmount>0.009){
    const linkedUid=String(employee.linkedUserUid||"").trim();
    if(!linkedUid)throw new Error("اربط الموظف "+String(employee.name||employeeId)+" بمستخدم البرنامج قبل خصم سلفة من حسابه التحليلي.");
    const advanceParty=advanceRows.find(item=>String(item.employeeUid||"")===linkedUid);
    if(!advanceParty)throw new Error("لا يوجد سجل تحليلي نشط لهذا الموظف في دليل سلف العاملين. أنشئ سجل السلفة المرتبط بالمستخدم أولًا.");
    const current=employeeAdvanceCredits.get(linkedUid)||{amount:0,name:String(employee.name||row.employeeName||linkedUid),code:String(advanceParty.code||"")};
    current.amount=rnd(current.amount+advanceAmount);
    employeeAdvanceCredits.set(linkedUid,current);
   }
   grossTotal=rnd(grossTotal+gross);
   netTotal=rnd(netTotal+net);
   deductionsTotal=rnd(deductionsTotal+deductions);
   advanceTotal=rnd(advanceTotal+advanceAmount);
  }
  const otherDeductionTotal=rnd(deductionsTotal-advanceTotal);
  if(otherDeductionTotal< -0.01)throw new Error("إجمالي خصومات السلف أكبر من إجمالي خصومات المرتبات.");
  if(Math.abs(grossTotal-netTotal-deductionsTotal)>0.02)throw new Error("كشف المرتبات غير متوازن؛ راجع بنود الخصومات والإضافات قبل الإرسال.");
  if(grossTotal<=0.009)throw new Error("إجمالي المرتبات صفر؛ لا يمكن إنشاء قيد يومية.");
  const lines=[{accountCode:expenseCode,debit:grossTotal,credit:0,description:"مصروف مرتبات شهر "+period}];
  if(netTotal>0.009)lines.push({accountCode:payableCode,debit:0,credit:netTotal,description:"صافي مرتبات مستحقة الدفع — "+period});
  for(const [partyId,entry] of employeeAdvanceCredits){
   lines.push({accountCode:advanceCode,debit:0,credit:entry.amount,partyType:"employeeAdvance",partyId,partyName:entry.name,description:"استقطاع سلفة من الموظف "+entry.name+" — "+period});
  }
  if(otherDeductionTotal>0.009)lines.push({accountCode:offsetCode,debit:0,credit:otherDeductionTotal,description:"خصومات إدارية وتأخير وخصومات أخرى من مرتبات "+period});
  const totals=balance(lines);
  if(Math.abs(totals.difference)>0.01)throw new Error("قيد المرتبات المقترح غير متوازن. لم يتم إرساله للمراجعة.");
  const attempt=Math.max(1,Number(run.financeSubmissionAttempts||0)+1);
  const safeRunId=runId.replace(/[^A-Za-z0-9_-]/g,"_").slice(0,70);
  const journalId=id("HRPAY_"+safeRunId+"_R"+attempt);
  const journal={
   id:journalId,number:journalNumberFor(journalDate,journalId),type:"journal",sourceType:"hrPayroll",sourceId:runId,
   payrollRunId:runId,payrollPeriod:period,date:journalDate,description:"قيد مرتبات شهر "+period,
   reference:"HR-PAY-"+period,currency:"EGP",lines,status:"pending_review",balance:totals,
   totalValue:grossTotal,errors:[],warnings:[],createdAt:now,createdBy:claims.sub,
   createdByName:txt(profile.fullName||profile.username||profile.email,120)
  };
  const notificationBatch=await buildFinancialReviewNotifications(journalId,"قيد مرتبات شهر "+period,"كشف مرتبات HR معتمد بانتظار المراجعة المالية — "+grossTotal.toFixed(2)+" EGP",now);
  const updatedRun=Object.assign({},run,{
   status:"finance_pending",financialStatus:"pending_review",financialDocumentId:journalId,
   financialJournalNumber:journal.number,financialSubmittedAt:now,financialSubmittedBy:claims.sub,
   financialReviewReason:"",financeSubmissionAttempts:attempt,
   approvalHistory:[...(run.approvalHistory||[]),{action:"financial_submitted",at:now,by:claims.sub,documentId:journalId}]
  });
  const rootUpdates={
   ["financial/documents/"+journalId]:journal,
   ["financial/reviewQueue/"+journalId]:reviewRecord(journal),
   ["hr/payrollRuns/"+runId]:updatedRun,
   ["financial/audit/"+uid("AUD")]:{action:"submit_hr_payroll_journal",payrollRunId:runId,documentId:journalId,journalNumber:journal.number,grossTotal,netTotal,deductionsTotal,uid:claims.sub,createdAt:now}
  };
  Object.assign(rootUpdates,notificationBatch.updates);
  await adminPatchRoot(rootUpdates);
  return {success:true,id:journalId,number:journal.number,status:"pending_review",payrollStatus:"finance_pending",balance:totals,pushNotifications:notificationBatch.pushNotifications};
 }
 if(action==="lookupChequeMatch"){
  requireFinanceArea("journal","view");
  const checkNumber=txt(body.checkNumber||"",120),direction=body.direction==="in"?"in":body.direction==="out"?"out":"",amount=rnd(num(body.amount));
  if(!checkNumber||!direction)return {success:true,match:{status:"not_provided",checkNumber,direction},message:"أدخل رقم الشيك وحدد حركة البنك أولًا."};
  const [journals,documents,chart]=await Promise.all([adminRead("journals"),adminRead("documents"),adminRead("chartOfAccounts")]);
  const register=buildChequeMatchRegister(journals||{},documents||{},"",chart||{});
  const match=findOutstandingCheque(register,checkNumber,direction,amount);
  return {success:true,match,message:chequeMatchMessage(match)};
 }
 if(action==="submitJournal"){
   const journalId=id(body.id||uid("DOC"));let previous=null,postedRecord=null;
   if(body.id){
    requireFinanceArea("journal","edit");
    previous=await adminRead("documents/"+journalId);
    postedRecord=await adminRead("journals/"+journalId);
    previous=previous||postedRecord;
    if(!previous||previous.type!=="journal")throw new Error("القيد المطلوب تعديله غير موجود.");
    if(previous.status==="posted")throw new Error("القيد مرحّل. استخدم زر «تعديل القيد» لإنشاء إصدار تعديل مستقل يُرسل للمراجعة قبل تحديث الأستاذ.");
    if(previous.sourceType&&previous.sourceType!=="manual")throw new Error("هذا القيد مرتبط بمستند أصلي؛ يجب تعديل المستند المصدر حتى لا تختل أرصدته.");
   }else requireFinanceArea("journal","add");
   const journalDate=date(body.date),j={id:journalId,number:previous&&previous.number||journalNumberFor(journalDate,journalId),type:"journal",date:journalDate,description:txt(body.description,500),reference:txt(body.reference,120),checkNumber:txt(body.checkNumber!==undefined?body.checkNumber:(previous&&previous.checkNumber)||"",120),invoiceNumber:txt(body.invoiceNumber!==undefined?body.invoiceNumber:(previous&&previous.invoiceNumber)||"",120),documentNumber:txt(body.documentNumber!==undefined?body.documentNumber:(previous&&previous.documentNumber)||"",120),currency:txt(body.currency||"EGP",3),lines:Array.isArray(body.lines)?body.lines.slice(0,100):[],createdAt:previous&&previous.createdAt||now,createdBy:previous&&previous.createdBy||claims.sub,createdByName:previous&&previous.createdByName||txt(profile.fullName||profile.username||profile.email,120)};
   if(j.currency!=="EGP")throw new Error("القيود متعددة العملات وأسعار الصرف غير مفعّلة بعد. استخدم الجنيه المصري حتى لا تختلط أرصدة العملات في القوائم.");
   await assertYearOpen(journalDate);
   const [chartSource,centerSource,bankSource]=await Promise.all([adminRead("chartOfAccounts"),adminRead("costCenters"),adminRead("bankAccounts")]);
   const chart=chartSource||{},centers=centerSource||{},bankAccounts=bankSource||{};
   j.lines=normalizeJournalAnalyticLines(j.lines,chart).map(line=>{
    const center=centers[String(line.costCenterId||"")],projectCode=String(line.projectCode||center&&(center.projectCode||(center.isProjectCenter?center.code:""))||""),dueDate=txt(line.dueDate||"",10),normalized=Object.assign({},line,{dueReference:txt(line.dueReference||"",120),checkNumber:txt(line.checkNumber||"",120)});
    if(dueDate)normalized.dueDate=date(dueDate);else delete normalized.dueDate;
    if(String(line.accountCode)==="1120"){
     const bankCode=String(line.partyId||DEFAULT_BANK_ACCOUNT_CODE).trim();
     const bank=(bankAccounts||{})[bankCode]||DEFAULT_BANK_ACCOUNTS.find(item=>String(item.code)===bankCode);
     if(!bank||String(bank.accountCode||"1120")!=="1120"||bank.active===false)throw new Error("اختر حسابًا بنكيًا نشطًا مرتبطًا بالحساب 1120 في السطر الخاص بالبنك.");
     const bankCurrency=String(bank.currency||"EGP").toUpperCase();
     if(!["EGP","USD"].includes(bankCurrency))throw new Error("عملة الحساب البنكي غير مدعومة.");
     Object.assign(normalized,{partyType:"bankAccount",partyId:bankCode,partyName:txt(bank.name||bankCode,180),bankCurrency});
    }
    return projectCode?Object.assign(normalized,{projectCode}):normalized;
   });
   const bankLineIndexes=(j.lines||[]).map((line,index)=>({line,index})).filter(item=>String(item.line.accountCode||"")==="1120");
   const headerChequeNumber=txt(j.checkNumber||"",120);
   if(headerChequeNumber&&bankLineIndexes.length===1&&!String(bankLineIndexes[0].line.checkNumber||"").trim())j.lines[bankLineIndexes[0].index]=Object.assign({},bankLineIndexes[0].line,{checkNumber:headerChequeNumber});
   const chequeBankLines=(j.lines||[]).map((line,index)=>({line,index})).filter(item=>String(item.line.accountCode||"")==="1120"&&String(item.line.checkNumber||"").trim());
   if(chequeBankLines.length){
    const [postedJournals,existingDocuments]=await Promise.all([adminRead("journals"),adminRead("documents")]);
    const chequeRegister=buildChequeMatchRegister(postedJournals||{},existingDocuments||{},journalId,chart);
    const settlements=[],chequeResults=[],usedCounterpartIndexes=new Set();
    for(const bankEntry of chequeBankLines){
     const bankLine=bankEntry.line,bankIndex=bankEntry.index,checkNumber=txt(bankLine.checkNumber,120);
     const debit=Number(bankLine.debit||0),credit=Number(bankLine.credit||0),direction=credit>0.005&&debit<=0.005?"out":debit>0.005&&credit<=0.005?"in":"";
     if(!direction)throw new Error("حدد قيمة حركة البنك في المدين أو الدائن فقط لسطر الشيك رقم "+checkNumber+".");
     const bankAmount=Number((direction==="out"?credit:debit).toFixed(2)),chequeMatch=findOutstandingCheque(chequeRegister,checkNumber,direction,bankAmount);
     chequeResults.push(chequeMatch);
     if(["already_settled","pending_review","ambiguous","amount_mismatch"].includes(String(chequeMatch.status||"")))throw new Error(chequeMatchMessage(chequeMatch));
     if(chequeMatch.status!=="matched")continue;
     const clearSide=direction==="out"?"debit":"credit";
     const availableRows=(j.lines||[]).map((line,index)=>({line,index})).filter(item=>item.index!==bankIndex&&!usedCounterpartIndexes.has(item.index)&&String(item.line.accountCode||"")!=="1120"&&Number(item.line[clearSide]||0)>0.005);
     const clearingRows=availableRows.filter(item=>String(item.line.accountCode||"")===chequeMatch.accountCode&&(!String(item.line.checkNumber||"").trim()||normalizeChequeNumber(item.line.checkNumber)===normalizeChequeNumber(checkNumber)));
     const exactClearingRows=clearingRows.filter(item=>Math.abs(Number(item.line[clearSide]||0)-bankAmount)<=0.01);
     let selectedCounterparts=exactClearingRows.length===1?exactClearingRows:[];
     const candidateRows=availableRows.filter(item=>String(item.line.accountCode||"")!==chequeMatch.accountCode&&!item.line.linkedChequeJournalId);
     if(!selectedCounterparts.length){
      let preferredRows=candidateRows;
      if(chequeMatch.partyAccountCode){
       const partyRows=candidateRows.filter(item=>String(item.line.accountCode||"")===chequeMatch.partyAccountCode&&(!chequeMatch.partyId||String(item.line.partyId||"")===String(chequeMatch.partyId))&&(!chequeMatch.partyType||!item.line.partyType||String(item.line.partyType)===String(chequeMatch.partyType)));
       if(partyRows.length)preferredRows=partyRows;
      }
      const exactPreferred=preferredRows.filter(item=>Math.abs(Number(item.line[clearSide]||0)-bankAmount)<=0.01);
      const exactAny=exactPreferred.length?exactPreferred:candidateRows.filter(item=>Math.abs(Number(item.line[clearSide]||0)-bankAmount)<=0.01);
      if(exactAny.length===1)selectedCounterparts=exactAny;
      else if(!exactAny.length){
       const groups=new Map();
       preferredRows.forEach(item=>{const key=[item.line.accountCode||"",item.line.partyType||"",item.line.partyId||""].join("|");if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);});
       const matchingGroups=[...groups.values()].filter(group=>Math.abs(group.reduce((sum,item)=>sum+Number(item.line[clearSide]||0),0)-bankAmount)<=0.01);
       if(matchingGroups.length===1)selectedCounterparts=matchingGroups[0];
      }
     }
     const selectedAmount=selectedCounterparts.reduce((sum,item)=>sum+Number(item.line[clearSide]||0),0);
     const linkedFields={linkedChequeJournalId:chequeMatch.sourceJournalId,linkedChequeJournalNumber:chequeMatch.sourceJournalNumber,linkedChequeAccountCode:chequeMatch.accountCode,linkedChequeLineNo:chequeMatch.sourceLineNo};
     if(selectedCounterparts.length&&Math.abs(selectedAmount-bankAmount)<=0.01){
      const selectedIndexes=new Set(selectedCounterparts.map(item=>item.index));
      j.lines=j.lines.map((line,index)=>{
       if(!selectedIndexes.has(index))return line;
       usedCounterpartIndexes.add(index);
       const description=String(line.description||"").trim();
       return Object.assign({},line,{accountCode:chequeMatch.accountCode,partyType:"",partyId:"",partyName:"",analyticPartyName:"",linkedInvoiceId:"",linkedInvoiceNumber:"",linkedInvoiceSourceType:"",checkNumber,...linkedFields,description:(description?description+" — ":"")+"تسوية الشيك "+checkNumber+" — القيد الأصلي "+chequeMatch.sourceJournalNumber});
      });
     }else if(!availableRows.length){
      const generatedLine={accountCode:chequeMatch.accountCode,debit:direction==="out"?bankAmount:0,credit:direction==="in"?bankAmount:0,description:"الطرف المقابل التلقائي لتسوية الشيك "+checkNumber+" — القيد الأصلي "+chequeMatch.sourceJournalNumber,checkNumber,...linkedFields};
      usedCounterpartIndexes.add(j.lines.length);
      j.lines.push(generatedLine);
     }else{
      throw new Error("تم العثور على الشيك رقم "+checkNumber+" في القيد "+chequeMatch.sourceJournalNumber+"، لكن لم يمكن تحديد الطرف المقابل المطابق للمبلغ دون تغيير سطر آخر؛ راجع القيد.");
     }
     j.lines[bankIndex]=Object.assign({},j.lines[bankIndex],{checkNumber,...linkedFields});
     const settlement=Object.assign({},chequeMatch,{status:"matched",amount:bankAmount,matchedJournalId:journalId,sourceType:"manualJournal",bankLineNo:bankIndex+1});
     settlements.push(settlement);reserveChequeMatch(chequeRegister,settlement);
    }
    if(settlements.length){
     j.chequeSettlements=settlements;
     if(settlements.length===1){j.chequeSettlement=settlements[0];j.chequeMatch=Object.assign({},settlements[0],{message:chequeMatchMessage(settlements[0])});}
     else{delete j.chequeSettlement;j.chequeMatch={status:"multiple",matches:settlements,message:"تم التعرف على "+settlements.length+" شيكات وربط كل شيك بحسابه الأصلي وسطر البنك والقيد الأصلي."};}
    }else if(chequeResults.length===1)j.chequeMatch=Object.assign({},chequeResults[0],{message:chequeMatchMessage(chequeResults[0])});
    else if(chequeResults.length){j.chequeMatches=chequeResults;j.chequeMatch={status:"multiple_results",matches:chequeResults,message:"تم فحص أرقام الشيكات، راجع نتائج كل سطر بنك قبل حفظ القيد."};}
   }
   if(j.lines.some(line=>String(line.accountCode||"")==="1300"&&(Math.abs(Number(line.debit||0))>0.005||Math.abs(Number(line.credit||0))>0.005)))throw new Error("لا يجوز تسجيل حركة على حساب المخزون 1300 من شاشة قيود اليومية بشكل مستقل. أنشئ الإضافة أو الصرف أو التسوية من شاشة المخازن، وسيُنشئ النظام قيد اليومية ويربطه بحركة الصنف تلقائيًا.");
   const v=validateJournal(j,chart,centers);
   v.errors.push(...await financingPartyRegistryErrors(j.lines,adminRead));
   v.errors.push(...await securityDepositPartyRegistryErrors(j.lines,chart,adminRead));
   if(previous&&previous.status==="posted"){
   if(v.errors.length)throw new Error(v.errors.join("؛ "));
    j.status="posted";j.approvedAt=previous.approvedAt||now;j.approvedBy=previous.approvedBy||claims.sub;j.postedAt=now;j.updatedAt=now;j.updatedBy=claims.sub;
    const updates=journalMaintenanceUpdates(previous,j);updates["documents/"+journalId]=j;updates["reviewQueue/"+journalId]=null;
    updates["audit/"+uid("AUD")]={action:"edit_posted_manual_journal",documentId:journalId,uid:claims.sub,createdAt:now};
    await adminPatch(updates);return {success:true,id:journalId,status:"posted",errors:[],balance:v.balance,chequeMatch:j.chequeMatch||null,chequeSettlement:j.chequeSettlement||null};
   }
   j.errors=v.errors;j.balance=v.balance;j.status=v.errors.length?"needs_correction":"pending_review";
   const updates={};updates["documents/"+journalId]=j;updates["reviewQueue/"+journalId]=v.errors.length?null:reviewRecord(j);
   updates["audit/"+uid("AUD")]={action:previous?"edit_journal":"submit_journal",documentId:journalId,status:j.status,uid:claims.sub,createdAt:now};
   await adminPatch(updates);return {success:true,id:journalId,status:j.status,errors:v.errors,balance:v.balance,chequeMatch:j.chequeMatch||null,chequeSettlement:j.chequeSettlement||null};
  }
  if(action==="submitCashCustodyJournal"){
   requirePermission(profile,"cashCustody", "add");
   const result=await submitCashCustodyJournalRecord(body.ownerUid||claims.sub,body.transactionId);
   return result;
  }
  if(action==="reverseCashCustodyTransaction"){
    requirePermission(profile,"cashCustody","add");
    const ownerUid=id(body.ownerUid||claims.sub),transactionId=id(body.transactionId||"");
    if(!transactionId)throw new Error("حدد حركة العهدة المطلوب عكسها.");
    if(ownerUid!==claims.sub&&!hasPermission(profile,"cashCustody","viewOthers"))throw new Error("ليس لديك صلاحية عكس عهدة مستخدم آخر.");
    const original=adminReadRoot?await adminReadRoot("cashCustodies/"+ownerUid+"/transactions/"+transactionId):null;
    if(!original||original.ownerUid!==ownerUid)throw new Error("حركة العهدة الأصلية غير موجودة.");
    if(original.pairRole==="counterparty")throw new Error("اعكس الحركة الأصلية من دفتر صاحب الحركة، وليس من السجل المقابل.");
    if(original.reversalTransactionId)throw new Error("تم تسجيل حدث عكسي لهذه الحركة بالفعل.");
    if(["cancelled","rejected","reversed"].includes(String(original.status||"")))throw new Error("لا يمكن عكس حركة ملغاة أو مرفوضة أو معكوسة.");
    const reverseTypes={receipt:"return",topup:"return",expense:"refund",return:"receipt",refund:"expense",adjustment_in:"adjustment_out",adjustment_out:"adjustment_in"},reverseType=reverseTypes[String(original.type||"")];
    if(!reverseType)throw new Error("هذا النوع من حركات العهدة لا يدعم العكس التلقائي. اطلب من المحاسب إنشاء قيد تسوية معتمد.");
    const sourceJournalId=id(original.financialDocumentId||await adminRead("cashCustodyJournalLinks/"+ownerUid+"/"+transactionId)||"");
    const sourceJournal=sourceJournalId?await adminRead("documents/"+sourceJournalId):null;
    if(!sourceJournal||sourceJournal.status!=="posted"){
     const staged=sourceJournal?{id:sourceJournalId,status:sourceJournal.status}:await submitCashCustodyJournalRecord(ownerUid,transactionId);
     return {success:true,status:"original_pending_review",originalJournalId:staged.id||sourceJournalId||"",originalJournalStatus:staged.status||"pending_review",message:"يجب اعتماد الحركة الأصلية أولاً قبل إنشاء الحدث العكسي.",pushNotifications:staged.pushNotifications||[]};
    }
    const reversalId=uid("CUST-REV"),reverseNow=Date.now(),description="عكس حركة العهدة "+transactionId+" — "+txt(original.description||original.type,220);
    const reversalDate=date(body.date||new Date(reverseNow).toISOString().slice(0,10));
    await assertYearOpen(reversalDate);
    const reversal={id:reversalId,ownerUid,type:reverseType,amount:num(original.amount),currency:String(original.currency||"EGP").toUpperCase(),date:reversalDate,counterparty:txt(original.counterparty||"",180),counterpartyType:txt(original.counterpartyType||"",20),counterpartyUid:original.counterpartyUid||null,counterpartyCode:original.counterpartyCode||null,counterpartyName:txt(original.counterpartyName||"",180),projectCode:txt(original.projectCode||"",120),reference:"REV-"+txt(original.reference||transactionId,100),description,status:"pending",createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),createdAt:reverseNow,reversalOf:transactionId,financialReviewStatus:"pending_review",bookScope:original.bookScope||"personal"};
    if(original.linkedProjectEventId&&original.projectCode){
     const originalEvent=adminReadRoot?await adminReadRoot("projects/"+id(original.projectCode)+"/events/"+id(original.linkedProjectEventId)):null;
     if(originalEvent){
      const partyType=txt(originalEvent.partyType||"",16),actionCode=partyType==="client"?"customer_refund":partyType==="vendor"?"supplier_refund":"custody_reversal",eventId=uid("PRJ-REV");
      reversal.linkedProjectEventId=eventId;
      reversal.projectEventReversal={id:eventId,projectCode:id(original.projectCode),type:actionCode,actionCode,actionName:"عكس حركة العهدة — "+txt(originalEvent.actionName||original.description||transactionId,180),financialEffect:"none",partyType,partyCode:txt(originalEvent.partyCode||"",120),partyName:txt(originalEvent.partyName||"",180),date:reversal.date,referenceNo:reversal.reference,amount:reversal.amount,settledAmount:reversal.amount,currency:reversal.currency,status:"pending_review",note:description,linkedCashCustodyOwnerUid:ownerUid,linkedCashCustodyId:reversalId,reversesEventId:id(originalEvent.id),accountingStatus:"pending_review",accountingImpact:true,accountingDocumentId:"",accountingJournalId:"",createdBy:claims.sub,createdByName:reversal.createdByName,createdAt:reverseNow};
     }
    }
    if(!adminPatchRoot)throw new Error("خدمة إنشاء الحدث العكسي للعهدة غير متاحة.");
    await adminPatchRoot({
     ["cashCustodies/"+ownerUid+"/transactions/"+reversalId]:reversal,
     ["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/reversalTransactionId"]:reversalId,
     ["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/reversalRequestedAt"]:reverseNow,
     ["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/reversalRequestedBy"]:claims.sub
    });
    const result=await submitCashCustodyJournalRecord(ownerUid,reversalId);
    return {success:true,reversalId,originalId:transactionId,status:result.status||"pending_review",journalId:result.id||"",pushNotifications:result.pushNotifications||[]};
   }
   if(action==="syncCashCustodyJournals"){
   requirePermission(profile,"cashCustody","view");
   const ownerUid=id(body.ownerUid||claims.sub);
   if(ownerUid!==claims.sub&&!hasPermission(profile,"cashCustody","viewOthers"))throw new Error("ليس لديك صلاحية مزامنة عهدة مستخدم آخر.");
   const transactions=Array.isArray(body.transactions)?body.transactions.slice(0,100):[];
   const results=[];
   for(const transaction of transactions){
    if(!transaction||!transaction.id)continue;
    try{results.push(await submitCashCustodyJournalRecord(ownerUid,transaction.id));}
    catch(error){results.push({success:false,id:String(transaction.id),error:String(error.message||error)});}
   }
   return {success:true,results,created:results.filter(x=>x.success&&!x.existing&&!x.skipped&&!x.alreadyPosted).length,failed:results.filter(x=>!x.success).length};
  }
  if(action==="cancelJournal"){
   requireFinanceArea("journal","edit");
   const journalId=id(body.id),document=await adminRead("documents/"+journalId),posted=await adminRead("journals/"+journalId),target=document||posted;
   if(!target||target.type!=="journal")throw new Error("قيد اليومية المطلوب إلغاؤه غير موجود.");
    await assertFinancialRecordYearOpen(target);
   if(target.status==="posted"||posted&&posted.status==="posted")throw new Error("القيد مرحّل بالفعل. استخدم قيدًا عكسيًا بدل الإلغاء.");
   if(!["draft","pending_review","needs_correction"].includes(target.status))throw new Error("القيد ليس في حالة تسمح بالإلغاء.");
   const updates={};
   updates["documents/"+journalId+"/status"]="cancelled";
   updates["documents/"+journalId+"/cancelledAt"]=now;
   updates["documents/"+journalId+"/cancelledBy"]=claims.sub;
   updates["documents/"+journalId+"/cancellationReason"]=txt(body.reason||"إلغاء القيد بطلب المستخدم",500);
   updates["reviewQueue/"+journalId]=null;
   updates["audit/"+uid("AUD")]={action:"cancel_journal",documentId:journalId,sourceType:target.sourceType||"manual",uid:claims.sub,createdAt:now};
   if(target.sourceType==="projectEvent"&&target.sourceId&&adminPatchRootAt){
    const separator=String(target.sourceId).lastIndexOf("--");
    if(separator>0){
     const projectCode=target.sourceId.slice(0,separator),eventId=target.sourceId.slice(separator+2);
     await adminPatchRootAt("projects/"+id(projectCode)+"/events/"+id(eventId),{accountingStatus:"cancelled",accountingImpact:false,accountingCancelledAt:now,accountingCancelledBy:claims.sub});
    }
   }else if(target.sourceType==="journalRevision"&&target.revisionOf){
     updates["journals/"+id(target.revisionOf)+"/pendingRevisionId"]=null;
     updates["journals/"+id(target.revisionOf)+"/revisionCancelledAt"]=now;
     updates["journals/"+id(target.revisionOf)+"/revisionCancelledBy"]=claims.sub;
    }else if(target.sourceType==="cashCustody"&&target.sourceId&&adminPatchRootAt){
    const separator=String(target.sourceId).indexOf("--");
    if(separator>0){
     const ownerUid=id(target.sourceId.slice(0,separator)),transactionId=id(target.sourceId.slice(separator+2));
     await adminPatchRootAt("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{financialReviewStatus:"cancelled",financialReviewCancelledAt:now,financialReviewCancelledBy:claims.sub});
    }
   }
   await adminPatch(updates);return {success:true,id:journalId,status:"cancelled"};
  }
  if(action==="reverseJournal"){
   requireFinanceArea("journal","add");
   const originalId=id(body.id),original=await adminRead("journals/"+originalId);
   if(!original||original.type!=="journal"||original.status!=="posted")throw new Error("لا يمكن إنشاء قيد عكسي إلا لقيد مرحّل.");
   if(original.reversalJournalId||original.reversedByJournalId||original.revisedByJournalId)throw new Error("هذا القيد سبق عكسه أو تعديله؛ راجع القيود المرتبطة قبل إنشاء قيد عكسي جديد.");
    if(original.pendingRevisionId)throw new Error("يوجد إصدار تعديل لهذا القيد بانتظار المراجعة.");
   const reversalId=uid("REV-JRN"),reversalDate=date(body.date||new Date().toISOString().slice(0,10));
    await assertYearOpen(reversalDate);
   const touchesInventoryControl=(original.lines||[]).some(line=>String(line.accountCode||"")==="1300"&&(Math.abs(Number(line.debit||0))>0.005||Math.abs(Number(line.credit||0))>0.005));
   const inventoryChange=original.inventoryMovementChange||null,openingInventoryChange=original.inventoryOpeningBalancesChange||null;
   if(touchesInventoryControl&&!inventoryChange&&!openingInventoryChange)throw new Error("لا يمكن عكس قيد يؤثر على حساب المخزون 1300 دون حركة مخزنية مرتبطة. عالج القيد من شاشة المخزون أو اربطه بحركته أولًا.");
   if(inventoryChange&&(inventoryChange.mode!=="setBalance"||!inventoryChange.afterMovement))throw new Error("عكس نوع حركة المخزون المرتبط بهذا القيد غير مدعوم آليًا. استخدم إجراء العكس من شاشة المخزون.");
   const inventoryOpeningBalancesReversal=openingInventoryChange?{originalJournalId:originalId,movements:(openingInventoryChange.lines||[]).map(line=>({movementId:String(line.movementId||""),itemCode:String(line.itemCode||""),warehouseCode:String(line.warehouseCode||"default")}))}:null;
   const lines=(original.lines||[]).map(line=>({...line,debit:Number(line.credit||0),credit:Number(line.debit||0),description:txt(line.description||original.description||"",250)+" — عكس"}));
   const inventoryMovementReversal=inventoryChange?{
    originalJournalId:originalId,movementId:String(inventoryChange.movementId||""),
    itemCode:String(inventoryChange.itemCode||""),warehouseCode:String(inventoryChange.warehouseCode||"default"),
    mode:String(inventoryChange.mode||"")
   }:null;
   const journal={id:reversalId,type:"journal",date:reversalDate,description:txt(body.description||("قيد عكسي للقيد "+originalId+" — "+(original.description||"")),500),reference:txt(body.reference||original.reference||originalId,120),currency:original.currency||"EGP",lines,sourceType:"journalReversal",reversalOf:originalId,inventoryMovementReversal,inventoryOpeningBalancesReversal,createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120)};
   if(journal.currency!=="EGP")throw new Error("القيود متعددة العملات وأسعار الصرف غير مفعّلة بعد.");
   const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
   journal.lines=normalizeJournalAnalyticLines(journal.lines,chart);
   const validation=validateJournal(journal,chart,centers);
   if(validation.errors.length)throw new Error("تعذر تكوين القيد العكسي: "+validation.errors.join("؛ "));
   journal.status="pending_review";journal.balance=validation.balance;journal.errors=[];
   const updates={};updates["documents/"+reversalId]=journal;updates["reviewQueue/"+reversalId]=reviewRecord(journal);
   updates["journals/"+originalId+"/reversalJournalId"]=reversalId;
   updates["journals/"+originalId+"/reversalRequestedAt"]=now;
   updates["journals/"+originalId+"/reversalRequestStatus"]="pending_review";
   if(await adminRead("documents/"+originalId)){
    updates["documents/"+originalId+"/reversalJournalId"]=reversalId;
    updates["documents/"+originalId+"/reversalRequestedAt"]=now;
    updates["documents/"+originalId+"/reversalRequestStatus"]="pending_review";
   }
   updates["audit/"+uid("AUD")]={action:"create_reversing_journal",documentId:reversalId,reversalOf:originalId,uid:claims.sub,createdAt:now};
   await adminPatch(updates);
   return {success:true,id:reversalId,status:"pending_review",reversalOf:originalId,errors:[]};
  }
  if(action==="createJournalRevision"){
    requireFinanceArea("journal","edit");
    const originalId=id(body.id),original=await adminRead("journals/"+originalId);
    if(!original||original.type!=="journal"||original.status!=="posted")throw new Error("القيد الأصلي غير موجود أو غير مرحّل.");
    if(original.sourceType&&original.sourceType!=="manual")throw new Error("هذا القيد مرتبط بمستند مصدر ("+String(original.sourceType)+"). يجب تعديل الفاتورة أو السند أو حركة المصدر حتى تظل أرصدة المخزون والأطراف والتحليلات متطابقة.");
    if((original.lines||[]).some(line=>String(line.accountCode||"")==="1300"&&(Math.abs(Number(line.debit||0))>0.005||Math.abs(Number(line.credit||0))>0.005)))throw new Error("لا يمكن تعديل قيد يؤثر على المخزون من إصدار القيد. افتح حركة الصنف من شاشة المخازن واستخدم تسوية مرتبطة بها.");
    if(original.reversalJournalId||original.reversedByJournalId||original.revisedByJournalId)throw new Error("لا يمكن إنشاء تعديل جديد؛ القيد سبق عكسه أو تعديله. راجع القيد المرتبط.");
    if(original.pendingRevisionId)throw new Error("يوجد طلب تعديل آخر لهذا القيد. افتح الطلب الموجود من قائمة المراجعة بدل إنشاء نسخة مكررة.");
    await assertFinancialRecordYearOpen(original);
     const revisionId=uid("JRN-REV"),revisionDate=date(original.date||new Date().toISOString().slice(0,10));
    const revision={
     id:revisionId,number:journalNumberFor(revisionDate,revisionId),type:"journal",date:revisionDate,
     description:txt(original.description||("تعديل القيد "+(original.number||original.id)),500),
     reference:txt(original.reference||original.number||original.id,120),
     checkNumber:txt(original.checkNumber||"",120),invoiceNumber:txt(original.invoiceNumber||"",120),documentNumber:txt(original.documentNumber||"",120),currency:"EGP",
     lines:(original.lines||[]).map(line=>({...line})),
     sourceType:"journalRevision",revisionOf:originalId,revisionOriginalNumber:original.number||originalId,
     revisionNotes:"",revisionRequestedBy:claims.sub,revisionRequestedAt:now,
     createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),
     title:"تعديل القيد "+(original.number||originalId),status:"pending_review"
    };
    if(!revision.lines.length)throw new Error("القيد الأصلي لا يحتوي على سطور قابلة للتعديل.");
    const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
    revision.lines=normalizeJournalAnalyticLines(revision.lines,chart);
    const validation=validateJournal(revision,chart,centers);
    if(validation.errors.length)throw new Error("لا يمكن إرسال نسخة التعديل للمراجعة قبل تصحيح بيانات القيد الأصلي: "+validation.errors.join("؛ "));
    revision.balance=validation.balance;revision.errors=[];
    const updates={};
    updates["documents/"+revisionId]=revision;
    updates["reviewQueue/"+revisionId]=reviewRecord(revision);
    updates["journals/"+originalId+"/pendingRevisionId"]=revisionId;
    updates["journals/"+originalId+"/revisionRequestedAt"]=now;
    updates["journals/"+originalId+"/revisionRequestedBy"]=claims.sub;
    updates["audit/"+uid("AUD")]={action:body.mode==="return"?"return_posted_journal_to_review":"create_posted_journal_revision",documentId:revisionId,originalJournalId:originalId,uid:claims.sub,createdAt:now};
    await adminPatch(updates);
    return {success:true,id:revisionId,status:"pending_review",originalJournalId:originalId,item:revision,errors:[]};
   }
   if(action==="repairUnpostedStockIssueMovements"){
   requireFinanceArea("journal","delete");
   requireFinanceArea("review","edit");
   requireFinanceArea("inventory","edit");
   const journalId=id(body.id||"");
   if(!journalId)throw new Error("رقم قيد الصرف غير صالح.");
   const [document,posted]=await Promise.all([adminRead("documents/"+journalId),adminRead("journals/"+journalId)]);
   const pendingUnpostedRecord=[document,posted].find(isRepairableUnpostedStockIssueRecord)||null;
   if(posted&&posted.status==="posted"&&!pendingUnpostedRecord)throw new Error("قيد الصرف ما زال مرحّلًا. استخدم فك الترحيل أولًا.");
   const record=pendingUnpostedRecord||(document&&document.type==="journal"?document:posted&&{...posted,type:"journal"});
   if(!record||!(record.type==="journal"||isRepairableUnpostedStockIssueRecord(record))||String(record.sourceType||"")!=="stockIssue"||record.status!=="pending_review"||!Number(record.unpostedAt||0)){
    throw new Error("الإصلاح متاح فقط لقيد صرف مخزني أُعيد بالفعل للمراجعة بعد فك الترحيل.");
   }
   const change=record.stockIssueChange||{},snapshots=change.stockSnapshots||{};
   if(!Array.isArray(change.lines)||!change.lines.length)throw new Error("بيانات أصناف قيد الصرف غير مكتملة؛ لا يمكن استعادة المخزون بأمان.");
   const allMovements=(await adminRead("inventory/movements"))||{},issueKeys=new Set(change.lines.map(line=>String(line.warehouseCode||"default")+"|"+String(line.itemCode||"")));
   const related=Object.entries(allMovements).filter(([key,movement])=>{
    if(!movement||typeof movement!=="object"||!inventoryMovementIsActive(movement))return false;
    const exactIssue=String(movement.stockIssueId||"")===journalId;
    const linkedIssue=String(movement.journalId||"")===journalId&&issueKeys.has(String(movement.warehouseCode||"default")+"|"+String(movement.itemCode||""));
    return exactIssue||linkedIssue;
   });
   if(!related.length)return {success:true,repaired:false,id:journalId,restoredItems:0,message:"لا توجد حركات صرف نشطة تحتاج إلى استعادة."};
   const groups=new Map();
   related.forEach(([movementKey,movement])=>{
    const warehouse=id(movement.warehouseCode||"default"),item=id(movement.itemCode||"");
    if(!item)throw new Error("توجد حركة صرف مرتبطة بلا كود صنف؛ لم يتم تعديل أي رصيد.");
    if(Number(movement.quantity||0)>0.005||Number(movement.value||0)>0.01)throw new Error("الحركة "+movementKey+" ليست حركة صرف سالبة متوقعة. أوقف الإصلاح وراجع سجل الحركة.");
    const key=warehouse+"|"+item,group=groups.get(key)||{warehouse,item,quantity:0,value:0,movements:[]};
    group.quantity=rnd(group.quantity+Number(movement.quantity||0));
    group.value=rnd(group.value+Number(movement.value||0));
    group.movements.push({key:movementKey,movement});
    groups.set(key,group);
   });
   const updates={},stockEffects=[],now=Date.now();
   for(const [key,group] of groups){
    const snapshot=snapshots[key];
    if(!snapshot||!Number.isFinite(Number(snapshot.quantity))||!Number.isFinite(Number(snapshot.value))||!Number.isFinite(Number(snapshot.averageCost))){
     throw new Error("لا يوجد رصيد سابق محفوظ للصنف "+group.item+" في المخزن "+group.warehouse+"؛ لم يتم تعديل أي رصيد.");
    }
    const latestIssueMovementAt=Math.max(...group.movements.map(row=>Number(row.movement.createdAt||0)));
    const laterMovement=Object.entries(allMovements).some(([movementKey,movement])=>
     inventoryMovementIsActive(movement)&&
     String(movement.warehouseCode||"default")===group.warehouse&&
     String(movement.itemCode||"")===group.item&&
     !group.movements.some(row=>String(row.key)===String(movementKey))&&
     (String(movement.date||"")>String(record.date||"")||
      (String(movement.date||"")===String(record.date||"")&&Number(movement.createdAt||0)>latestIssueMovementAt))
    );
    if(laterMovement)throw new Error("الصنف "+group.item+" لديه حركة مخزنية لاحقة بعد قيد الصرف. عالج الحركة اللاحقة أولًا ثم أعد الإصلاح.");
    const current=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0};
    const currentQuantity=Number(current.quantity||0),currentValue=Number(current.value||0);
    const snapshotQuantity=rnd(Number(snapshot.quantity)),snapshotValue=rnd(Number(snapshot.value));
    const expectedAfterQuantity=rnd(snapshotQuantity+group.quantity),expectedAfterValue=rnd(snapshotValue+group.value);
    const expectedDoubleAppliedQuantity=rnd(snapshotQuantity+(2*group.quantity)),expectedDoubleAppliedValue=rnd(snapshotValue+(2*group.value));
    const matchesSnapshot=Math.abs(currentQuantity-snapshotQuantity)<=0.005&&Math.abs(currentValue-snapshotValue)<=0.01;
    const matchesSingleIssueEffect=Math.abs(currentQuantity-expectedAfterQuantity)<=0.005&&Math.abs(currentValue-expectedAfterValue)<=0.01;
    const oneIssueEndingValue=rnd(snapshotValue+group.value);
    const recognizedZeroQuantityRoundingResidual=oneIssueEndingValue>0.01&&oneIssueEndingValue<=0.02+0.000001;
    const expectedDoubleWithRoundingResidual=rnd(expectedDoubleAppliedValue-oneIssueEndingValue);
    const matchesExpectedDoubleIssueValue=recognizedZeroQuantityRoundingResidual
     ?Math.abs(currentValue-expectedDoubleWithRoundingResidual)<=0.005
     :Math.abs(currentValue-expectedDoubleAppliedValue)<=0.01;
    const matchesLegacyDoubleIssueEffect=group.quantity< -0.005&&group.value< -0.01&&
     Math.abs(currentQuantity-expectedDoubleAppliedQuantity)<=0.005&&matchesExpectedDoubleIssueValue;
    if(!matchesSnapshot&&!matchesSingleIssueEffect&&!matchesLegacyDoubleIssueEffect){
     const otherActiveMovements=Object.entries(allMovements).filter(([movementKey,movement])=>
      inventoryMovementIsActive(movement)&&
      String(movement.warehouseCode||"default")===group.warehouse&&
      String(movement.itemCode||"")===group.item&&
      !group.movements.some(row=>String(row.key)===String(movementKey))
     );
     const movementSamples=otherActiveMovements.slice(0,3).map(([movementKey,movement])=>
      String(movement.id||movementKey)+" ["+String(movement.date||"—")+"] كمية "+Number(movement.quantity||0).toFixed(3)+" / قيمة "+Number(movement.value||0).toFixed(2)
     );
     const quantityDifference=rnd(currentQuantity-expectedAfterQuantity),valueDifference=rnd(currentValue-expectedAfterValue);
     const diagnostic=[
      "لقطة ما قبل الصرف: كمية "+snapshotQuantity.toFixed(3)+"، قيمة "+snapshotValue.toFixed(2),
      "حركات القيد النشطة: كمية "+Number(group.quantity||0).toFixed(3)+"، قيمة "+Number(group.value||0).toFixed(2),
      "الرصيد الحالي: كمية "+currentQuantity.toFixed(3)+"، قيمة "+currentValue.toFixed(2),
      "المتوقع مع بقاء أثر الصرف مرة واحدة: كمية "+expectedAfterQuantity.toFixed(3)+"، قيمة "+expectedAfterValue.toFixed(2),
      "المتوقع إذا طُبق أثر الصرف مرتين: كمية "+expectedDoubleAppliedQuantity.toFixed(3)+"، قيمة "+expectedDoubleAppliedValue.toFixed(2),
      "متبقي التقريب بعد الصرف مرة واحدة: "+oneIssueEndingValue.toFixed(2)+" جنيه"+(recognizedZeroQuantityRoundingResidual?" (داخل حد التقريب المسموح)":""),
      "القيمة المتوقعة بعد الخصم المزدوج مع متبقي التقريب: "+expectedDoubleWithRoundingResidual.toFixed(2),
      "الفرق الحالي عن المتوقع مرة واحدة: كمية "+quantityDifference.toFixed(3)+"، قيمة "+valueDifference.toFixed(2),
      "حركات نشطة أخرى للصنف: "+otherActiveMovements.length+(movementSamples.length?" ("+movementSamples.join("؛ ")+")":"")
     ].join(" | ");
     throw new Error("توقف الإصلاح الآمن للصنف "+group.item+". لم يتم تعديل أي رصيد. "+diagnostic);
    }
    if(snapshotQuantity< -0.005||snapshotValue< -0.01)throw new Error("الرصيد المحفوظ قبل الصرف للصنف "+group.item+" كان سالبًا بالفعل؛ يحتاج إلى مراجعة مستقلة.");
    const repairMode=matchesLegacyDoubleIssueEffect?"legacy_double_issue_effect":matchesSnapshot?"balance_already_at_snapshot":"single_issue_effect";
    updates["inventory/balances/"+group.warehouse+"/"+group.item]={...snapshot,quantity:snapshotQuantity,value:snapshotValue,averageCost:rnd(Number(snapshot.averageCost)),updatedAt:now,updatedBy:claims.sub,lastStockIssueUnpostRepairId:journalId};
    group.movements.forEach(row=>{
     updates["inventory/movements/"+id(row.key)+"/cancelledByJournalUnpost"]=true;
     updates["inventory/movements/"+id(row.key)+"/unpostedAt"]=now;
     updates["inventory/movements/"+id(row.key)+"/unpostedBy"]=claims.sub;
     updates["inventory/movements/"+id(row.key)+"/unpostJournalId"]=journalId;
     updates["inventory/movements/"+id(row.key)+"/cancellationReason"]="استعادة آمنة لأثر قيد صرف أُعيد للمراجعة.";
    });
    stockEffects.push({warehouseCode:group.warehouse,itemCode:group.item,repairMode,currentQuantity,currentValue,expectedAfterQuantity,expectedAfterValue,expectedDoubleAppliedQuantity,expectedDoubleAppliedValue,restoredQuantity:rnd(-group.quantity),restoredValue:rnd(-group.value),newQuantity:snapshotQuantity,newValue:snapshotValue,movementIds:group.movements.map(row=>row.key)});
   }
   updates["audit/"+uid("AUD")]={action:"repair_unposted_stock_issue_movement_effects",documentId:journalId,uid:claims.sub,createdAt:now,stockEffects};
   await adminPatch(updates);
   return {
    success:true,repaired:true,id:journalId,restoredItems:stockEffects.length,
    legacyDoubleAppliedItems:stockEffects.filter(row=>row.repairMode==="legacy_double_issue_effect").length,
    alreadyAtSnapshotItems:stockEffects.filter(row=>row.repairMode==="balance_already_at_snapshot").length,
    stockEffects
   };
  }
   if(action==="repairUnpostedStockIssueSnapshotAfterSourceUnposts"){
   requireFinanceArea("journal","delete");
   requireFinanceArea("review","edit");
   requireFinanceArea("inventory","edit");
   const journalId=id(body.id||"");
   if(!journalId)throw new Error("رقم قيد الصرف غير صالح.");
   const [document,posted]=await Promise.all([adminRead("documents/"+journalId),adminRead("journals/"+journalId)]);
   const record=[document,posted].find(isRepairableUnpostedStockIssueRecord)||null;
   if(!record)throw new Error("المزامنة متاحة فقط لأمر صرف أُعيد للمراجعة بعد فك الترحيل.");
   const change=record.stockIssueChange||{},snapshots=change.stockSnapshots||{};
   if(!Number(record.createdAt||0)||!Array.isArray(change.lines)||!change.lines.length)throw new Error("بيانات لقطة المخزون أو تاريخ إنشائها غير مكتملة؛ لم يتم تعديل أي رصيد.");
   const allMovements=(await adminRead("inventory/movements"))||{};
   const groups=new Map();
   change.lines.forEach(line=>{
    const warehouse=id(line.warehouseCode||"default"),item=id(line.itemCode||"");
    if(!item)throw new Error("بيانات أمر الصرف تحتوي على صنف بلا كود؛ لم يتم تعديل أي رصيد.");
    const key=warehouse+"|"+item,group=groups.get(key)||{warehouse,item,quantity:0,value:0};
    group.quantity+=Number(line.quantity||0);group.value+=Number(line.value||line.cost||0);groups.set(key,group);
   });
   const updates={},stockEffects=[],now=Date.now();
   for(const [key,group] of groups){
    const snapshot=snapshots[key];
    if(!snapshot||!Number.isFinite(Number(snapshot.quantity))||!Number.isFinite(Number(snapshot.value)))throw new Error("لقطة ما قبل الصرف غير مكتملة للصنف "+group.item+"؛ لم يتم تعديل أي رصيد.");
    const issueMovements=Object.entries(allMovements).filter(([movementKey,movement])=>
     movement&&typeof movement==="object"&&
     String(movement.warehouseCode||"default")===group.warehouse&&
     String(movement.itemCode||"")===group.item&&
     (String(movement.stockIssueId||"")===journalId||String(movement.journalId||"")===journalId)
    );
    if(!issueMovements.length)throw new Error("لم نعثر على حركة قيد الصرف الملغاة للصنف "+group.item+"؛ لا يمكن مطابقة أثر القيد.");
    if(issueMovements.some(([,movement])=>inventoryMovementIsActive(movement)))throw new Error("ما زالت توجد حركة نشطة لقيد الصرف على الصنف "+group.item+"؛ استخدم إصلاح أثر فك الترحيل الأساسي أولًا.");
    const issueQuantity=rnd(issueMovements.reduce((sum,row)=>sum+Number(row[1].quantity||0),0));
    const issueValue=rnd(issueMovements.reduce((sum,row)=>sum+Number(row[1].value||0),0));
    const sourceMovements=stockIssueSnapshotCancelledSourceMovements(allMovements,journalId,group.warehouse,group.item,Number(record.createdAt),record.date);
    if(!sourceMovements.length)continue;
    const laterActive=Object.entries(allMovements).filter(([movementKey,movement])=>
     inventoryMovementIsActive(movement)&&
     String(movement.warehouseCode||"default")===group.warehouse&&
     String(movement.itemCode||"")===group.item&&
     !issueMovements.some(([issueKey])=>String(issueKey)===String(movementKey))&&
     Number(movement.createdAt||0)>Number(record.createdAt)
    );
    if(laterActive.length)throw new Error("الصنف "+group.item+" لديه "+laterActive.length+" حركة نشطة أُنشئت بعد لقطة الصرف؛ أوقف المزامنة حتى لا يتم تجاوز حركة أحدث.");
    const sourceQuantity=rnd(sourceMovements.reduce((sum,row)=>sum+Number(row[1].quantity||0),0));
    const sourceValue=rnd(sourceMovements.reduce((sum,row)=>sum+Number(row[1].value||0),0));
    const snapshotQuantity=rnd(Number(snapshot.quantity)),snapshotValue=rnd(Number(snapshot.value));
    const targetQuantity=rnd(snapshotQuantity-sourceQuantity),targetValue=rnd(snapshotValue-sourceValue);
    if(targetQuantity< -0.005||targetValue< -0.01)throw new Error("استبعاد الحركات الملغاة سيجعل رصيد الصنف "+group.item+" سالبًا؛ لم يتم تعديل أي رصيد.");
    const current=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0};
    const currentMatchesTarget=stockSnapshotStateMatches(current.quantity,current.value,targetQuantity,targetValue);
    const currentMatchesRecognizedState=stockSnapshotExpectedStateMatches(current.quantity,current.value,snapshotQuantity,snapshotValue,issueQuantity,issueValue)||
     stockSnapshotExpectedStateMatches(current.quantity,current.value,targetQuantity,targetValue,issueQuantity,issueValue);
    if(!currentMatchesTarget&&!currentMatchesRecognizedState){
     throw new Error("توقف التصحيح الآمن للصنف "+group.item+". الرصيد الحالي "+Number(current.quantity||0).toFixed(3)+" كمية / "+Number(current.value||0).toFixed(2)+" جنيه لا يطابق لقطة الصرف أو أثر قيد الصرف المعروف أو الرصيد بعد استبعاد "+sourceMovements.length+" حركة ملغاة. لم يتم تعديل أي رصيد.");
    }
    const nextQuantity=rnd(Math.max(0,targetQuantity)),nextValue=rnd(Math.max(0,targetValue));
    const alreadyCorrected=currentMatchesTarget;
    if(!alreadyCorrected){
     updates["inventory/balances/"+group.warehouse+"/"+group.item]={
      ...current,quantity:nextQuantity,value:nextValue,
      averageCost:nextQuantity>0.005?rnd(nextValue/nextQuantity):0,
      updatedAt:now,updatedBy:claims.sub,lastStockIssueSourceUnpostRepairId:journalId
     };
    }else{
     updates["inventory/balances/"+group.warehouse+"/"+group.item+"/lastStockIssueSourceUnpostRepairId"]=journalId;
    }
    stockEffects.push({
     itemCode:group.item,warehouseCode:group.warehouse,
     snapshotQuantity,snapshotValue,issueMovementQuantity:issueQuantity,issueMovementValue:issueValue,
     removedSourceQuantity:sourceQuantity,removedSourceValue:sourceValue,
     cancelledSourceMovementIds:sourceMovements.map(([movementKey,movement])=>String(movement.id||movementKey)),
     currentQuantity:rnd(Number(current.quantity||0)),currentValue:rnd(Number(current.value||0)),
     newQuantity:nextQuantity,newValue:nextValue,alreadyCorrected
    });
   }
   if(!stockEffects.length)return {success:true,repaired:false,id:journalId,correctedItems:0,message:"لا توجد حركات مصدر أُلغيت بعد حفظ لقطة الصرف وتحتاج إلى مزامنة."};
   if(stockEffects.every(row=>row.alreadyCorrected))return {success:true,repaired:false,id:journalId,correctedItems:0,cancelledSourceMovementCount:stockEffects.reduce((sum,row)=>sum+row.cancelledSourceMovementIds.length,0),removedSourceValue:rnd(stockEffects.reduce((sum,row)=>sum+row.removedSourceValue,0)),message:"أرصدة الأصناف متزامنة بالفعل مع حركات المصدر الملغاة."};
   updates["audit/"+uid("AUD")]={action:"repair_stock_issue_snapshot_after_source_unposts",documentId:journalId,uid:claims.sub,createdAt:now,stockEffects};
   await adminPatch(updates);
   return {
    success:true,repaired:true,id:journalId,correctedItems:stockEffects.length,
    cancelledSourceMovementCount:stockEffects.reduce((sum,row)=>sum+row.cancelledSourceMovementIds.length,0),
    removedSourceValue:rnd(stockEffects.reduce((sum,row)=>sum+row.removedSourceValue,0)),
    alreadyCorrectedItems:stockEffects.filter(row=>row.alreadyCorrected).length,
    stockEffects
   };
  }

  if(action==="repairReversedInventoryAdjustmentMovement"){
   requireFinanceArea("inventory","edit");
   requireFinanceArea("journal","view");
   const movementId=id(body.movementId||"");
   if(!movementId)throw new Error("معرّف حركة المخزون غير صالح.");
   const [allMovements,balances,allJournals,allDocuments]=await Promise.all([
    adminRead("inventory/movements"),adminRead("inventory/balances"),adminRead("journals"),adminRead("documents")
   ]);
   const movement=(allMovements||{})[movementId];
   if(!movement)throw new Error("حركة التسوية المطلوبة غير موجودة.");
   const journalLookup=Object.assign({},allDocuments||{},allJournals||{}),journalRows=Object.entries(journalLookup);
   const owners=new Map();
   journalRows.forEach(([key,record])=>{
    const change=record&&record.inventoryMovementChange;
    if(record&&record.type==="journal"&&change&&change.mode==="setBalance"&&String(change.movementId||"")===movementId){
     const originalId=String(record.id||key);
     owners.set(originalId,Object.assign({},record,{id:originalId}));
    }
   });
   if(owners.size!==1)throw new Error(owners.size>1
    ?"توجد قيود تسوية متعددة تشير إلى حركة المخزون نفسها؛ أوقف الإصلاح وراجع روابط القيود يدويًا."
    :"تعذر العثور على قيد تسوية أصلي يحفظ معرّف حركة المخزون الحالية؛ لم يتم تعديل أي رصيد.");
   const [originalJournalId,original]=Array.from(owners.entries())[0];
   const reversalLinkId=String(original.reversalJournalId||original.reversedByJournalId||"");
   let reversalJournalId=reversalLinkId,reversal=reversalJournalId?journalLookup[reversalJournalId]||null:null;
   if(!reversal){
    const reversals=new Map();
    journalRows.forEach(([key,record])=>{
     if(record&&record.type==="journal"&&String(record.reversalOf||"")===originalJournalId){
      const reversalId=String(record.id||key);
      reversals.set(reversalId,Object.assign({},record,{id:reversalId}));
     }
    });
    if(reversals.size===1){
     [reversalJournalId,reversal]=Array.from(reversals.entries())[0];
    }else if(reversals.size>1){
     throw new Error("توجد عدة قيود عكس للقيد الأصلي؛ لم يتم إجراء أي تعديل على المخزون.");
    }
   }
   if(!reversal||reversal.status!=="posted")throw new Error("القيد العكسي غير موجود أو لم يتم ترحيله بعد.");
   const warehouseCode=String(movement.warehouseCode||"default"),itemCode=String(movement.itemCode||"");
   const currentBalance=(balances&&balances[warehouseCode]&&balances[warehouseCode][itemCode])||{quantity:0,value:0,averageCost:0};
   if(String(movement.reversedByJournalId||"")===reversalJournalId){
    const replay=replayInventoryMovements(allMovements,warehouseCode,itemCode);
    if(Math.abs(Number(currentBalance.quantity||0)-replay.balance.quantity)>0.005||Math.abs(Number(currentBalance.value||0)-replay.balance.value)>0.01)throw new Error("الحركة مسجلة كمعكوسة بالفعل، لكن رصيد الشاشة لا يطابق الحركات النشطة؛ لم يتم إجراء تعديل إضافي.");
    return {success:true,repaired:false,movementId,reversalJournalId,message:"تم ربط عكس القيد بهذه الحركة بالفعل ورصيد الصنف متزامن."};
   }
   const plan=inventoryAdjustmentReversalPlan(original,reversal,allMovements,balances);
   const now=Date.now(),updates={};
   const relinkedMovement=relinkInventoryAdjustmentMovement(movement,originalJournalId);
   updates["inventory/movements/"+movementId]={...relinkedMovement,reversedByJournalId:reversalJournalId,reversedAt:now,reversalReason:"عكس قيد تسوية المخزون",updatedAt:now,updatedBy:claims.sub};
   updates["inventory/balances/"+plan.warehouseCode+"/"+plan.itemCode]={...plan.restoredBalance,updatedAt:now,updatedBy:claims.sub,lastInventoryAdjustmentReversalJournalId:reversalJournalId};
   if((allJournals||{})[originalJournalId]){
    updates["journals/"+originalJournalId+"/reversedByJournalId"]=reversalJournalId;
    updates["journals/"+originalJournalId+"/reversedAt"]=now;
    updates["journals/"+originalJournalId+"/inventoryMovementReversalAppliedAt"]=now;
   }
   if((allDocuments||{})[originalJournalId]){
    updates["documents/"+originalJournalId+"/reversedByJournalId"]=reversalJournalId;
    updates["documents/"+originalJournalId+"/reversedAt"]=now;
    updates["documents/"+originalJournalId+"/inventoryMovementReversalAppliedAt"]=now;
   }
   if((allJournals||{})[reversalJournalId])updates["journals/"+reversalJournalId+"/inventoryMovementReversalAppliedAt"]=now;
   if((allDocuments||{})[reversalJournalId])updates["documents/"+reversalJournalId+"/inventoryMovementReversalAppliedAt"]=now;
   updates["audit/"+uid("AUD")]={action:"repair_reversed_inventory_adjustment_movement",movementId,originalJournalId,reversalJournalId,relinkedFromJournalIds:relinkedMovement.legacyJournalReferences||[],itemCode:plan.itemCode,warehouseCode:plan.warehouseCode,stockDelta:plan.stockDelta,uid:claims.sub,createdAt:now};
   await adminPatch(updates);
   return {success:true,repaired:true,movementId,originalJournalId,reversalJournalId,itemCode:plan.itemCode,warehouseCode:plan.warehouseCode,stockDelta:plan.stockDelta,newBalance:plan.restoredBalance,message:"تم ربط حركة المخزون بالقيد العكسي وتحديث رصيد الصنف فقط؛ لم يتم تعديل القيد أو حساب 1300."};
  }
  if(action==="unpostJournal"){
   requireFinanceArea("journal","delete");
   requireFinanceArea("review","edit");
   const journalId=id(body.id),reason=txt(body.reason||"فك الترحيل وإعادة المستند للمراجعة من سجل القيود اليومية",500);
   // Load only the requested journal and follow its explicit relationship links.
   // Reading the entire documents/ and journals/ trees here grows with the company
   // history and can exhaust Worker memory/time during repeated unpost requests.
   const [firstDocument,firstPosted]=await Promise.all([
    adminRead("documents/"+journalId),adminRead("journals/"+journalId)
   ]);
   const firstTarget=firstPosted&&typeof firstPosted==="object"?{...firstPosted,type:"journal"}:firstDocument;
   if(!firstTarget||firstTarget.type!=="journal")throw new Error("القيد المطلوب فك ترحيله غير موجود.");
    await assertFinancialRecordYearOpen(firstTarget);
   if(firstTarget.inventoryMovementChange)throw new Error("هذا القيد مرتبط بتعديل حركة مخزون. عدّل أو صفّر الحركة من شاشة حركة المخزن بدل فك ترحيل القيد مباشرة.");
   if(firstTarget.inventoryOpeningBalancesChange)throw new Error("هذا القيد مرتبط بأرصدة مخزون افتتاحية. لا تفك ترحيله منفردًا؛ أنشئ قيدًا عكسيًا حتى تنعكس الكميات والقيم في المخازن.");
   if(firstTarget.inventoryMovementReversal||firstTarget.inventoryOpeningBalancesReversal)throw new Error("هذا القيد عكس حركة مخزون ومرتبط بحركة صنف. لا تفك ترحيله منفردًا؛ يلزم معالجة العكس من شاشة المخزون أولًا.");
   const familyMap=new Map(),pendingIds=[journalId];
   while(pendingIds.length){
    const currentId=id(pendingIds.shift());
    if(!currentId||familyMap.has(currentId))continue;
    const [currentDocument,currentPosted]=await Promise.all([adminRead("documents/"+currentId),adminRead("journals/"+currentId)]);
    const current=currentPosted&&typeof currentPosted==="object"?{...currentPosted,type:"journal"}:currentDocument;
    if(!current||current.type!=="journal")continue;
    await assertFinancialRecordYearOpen(current);
    const isPosted=Boolean(currentPosted&&currentPosted.status==="posted"||currentDocument&&currentDocument.status==="posted"||current.status==="posted");
    familyMap.set(currentId,{id:currentId,record:current,posted:isPosted});
    [
     current.reversalJournalId,current.reversedByJournalId,current.revisedByJournalId,current.pendingRevisionId,
     current.reversalOf,current.revisionOf,current.relatedJournalId,current.relatedCogsJournalId,current.cogsJournalId,
     current.sourceSalesJournalId,current.stockIssueChange&&current.stockIssueChange.sourceSalesJournalId
    ].forEach(linkedId=>{
     const linkedKey=String(linkedId||"");
     if(linkedKey&&!familyMap.has(linkedKey)&&!pendingIds.includes(linkedKey))pendingIds.push(linkedKey);
    });
    if(familyMap.size>500)throw new Error("ارتباطات القيود تجاوزت 500 قيد. أوقف فك الترحيل وراجع تسلسل القيود.");
   }
   if(!familyMap.has(journalId))throw new Error("تعذر العثور على بيانات القيد المطلوب.");
   const family=[...familyMap.values()];
   const sourceEntry=family.find(item=>String(item.record.sourceType||"")==="invoice")||
    family.find(item=>!item.record.reversalOf&&!item.record.revisionOf&&
     !["journalReversal","journalRevision","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssueReversal"].includes(String(item.record.sourceType||"")))||
    family.find(item=>!["journalReversal","journalRevision","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssueReversal"].includes(String(item.record.sourceType||"")))||family[0];
   const root=sourceEntry.record,rootId=sourceEntry.id,sourceType=String(root.sourceType||"manual"),sourceId=root.sourceId?id(root.sourceId):"";
   if(!family.some(item=>item.posted||item.record.status==="posted"))throw new Error("لا توجد قيود مرحّلة في هذه المجموعة لفك ترحيلها.");
   const updates={},stockEffects=[],warnings=[],returnedReviewIds=[],returnedInvoiceIds=[],rootPatches=[];
   const hasInvoiceSources=family.some(item=>String(item.record.sourceType||"")==="invoice"&&item.record.sourceId);
   const separateSourceTypes=new Set(["invoice","cash","bankLine"]);
   const sourceJournalIds=new Set();
   // Return each invoice source to review and roll back only the stock effect that is still active.
   for(const invoiceEntry of family.filter(item=>String(item.record.sourceType||"")==="invoice"&&item.record.sourceId)){
    const invoiceId=id(invoiceEntry.record.sourceId),invoice=await adminRead("documents/"+invoiceId);
    if(!invoice||invoice.type!=="invoice")throw new Error("فاتورة المصدر المرتبطة بالقيد "+invoiceEntry.id+" غير موجودة؛ لم يتم فك الترحيل.");
    sourceJournalIds.add(invoiceEntry.id);
    // Query movements by this invoice instead of downloading the entire stock movement history.
    const invoiceMovements=adminReadQuery
     ?(await adminReadQuery("inventory/movements","invoiceId",invoiceId))||{}
     :(await adminRead("inventory/movements"))||{};
    const relatedMovements=Object.entries(invoiceMovements).filter(([key,movement])=>
     movement&&String(movement.invoiceId||"")===invoiceId&&String(movement.journalId||"")===invoiceEntry.id&&!movement.cancelledByJournalDeletion&&!movement.cancelledByJournalUnpost
    );
    const postedReversal=family.find(item=>String(item.record.reversalOf||"")===String(invoiceEntry.id)&&item.posted&&item.record.status==="posted");
    const stockAlreadyReversed=Boolean(postedReversal);
    const groups=new Map();
    if(!stockAlreadyReversed){
     relatedMovements.forEach(([movementKey,movement])=>{
      const warehouse=id(movement.warehouseCode||"default"),item=id(movement.itemCode||"");
      if(!item){warnings.push("توجد حركة مخزون بلا كود صنف للفاتورة "+(invoice.number||invoiceId)+"؛ لم يتم تعديل هذه الحركة تلقائيًا.");return;}
      const key=warehouse+"|"+item,group=groups.get(key)||{warehouse,item,quantity:0,value:0,movements:[]};
      group.quantity+=Number(movement.quantity||0);group.value+=Number(movement.value||0);group.movements.push({key:movementKey,movement});
      groups.set(key,group);
     });
     for(const group of groups.values()){
      const stock=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0};
      const nextQuantity=rnd(Number(stock.quantity||0)-group.quantity),nextValue=rnd(Number(stock.value||0)-group.value);
      if(nextQuantity< -0.005||nextValue< -0.01)throw new Error("لا يمكن فك ترحيل فاتورة الإضافة للصنف "+group.item+" في المخزن "+group.warehouse+" لأن ذلك سيجعل رصيد المخزون سالبًا. فك ترحيل قيود الصرف والاستهلاك المرتبطة أولًا، ثم أعد المحاولة. لم يتم تعديل الأرصدة.");
      const nextAverageCost=nextQuantity>0.005?rnd(nextValue/nextQuantity):0;
      updates["inventory/balances/"+group.warehouse+"/"+group.item]={
       quantity:rnd(Math.max(0,nextQuantity)),value:rnd(Math.max(0,nextValue)),averageCost:nextAverageCost,updatedAt:now,lastJournalUnpostId:invoiceEntry.id
      };
      stockEffects.push({invoiceId,warehouseCode:group.warehouse,itemCode:group.item,removedQuantity:rnd(group.quantity),removedValue:rnd(group.value),newQuantity:rnd(Math.max(0,nextQuantity)),newValue:rnd(Math.max(0,nextValue))});
     }
    }else warnings.push("الفاتورة "+(invoice.number||invoiceId)+" لها قيد عكسي مرحّل ضمن المجموعة؛ لم يتم تعديل المخزون مرة ثانية.");
    relatedMovements.forEach(([movementKey,movement])=>{
     updates["inventory/movements/"+id(movementKey)+"/cancelledByJournalUnpost"]=true;
     updates["inventory/movements/"+id(movementKey)+"/unpostedAt"]=now;
     updates["inventory/movements/"+id(movementKey)+"/unpostedBy"]=claims.sub;
     updates["inventory/movements/"+id(movementKey)+"/unpostJournalId"]=invoiceEntry.id;
     if(movement.reversedByJournalId&&familyMap.has(String(movement.reversedByJournalId)))updates["inventory/movements/"+id(movementKey)+"/reversedByJournalId"]=null;
    });
    const pendingInvoice={...invoice,status:"pending_review",accountingStatus:"pending_review",reviewReason:reason,unpostedAt:now,unpostedBy:claims.sub};
    delete pendingInvoice.journalId;delete pendingInvoice.journalNumber;delete pendingInvoice.postedAt;delete pendingInvoice.approvedAt;delete pendingInvoice.approvedBy;delete pendingInvoice.reversedByJournalId;delete pendingInvoice.reversedAt;delete pendingInvoice.reversedBy;
    updates["documents/"+invoiceId]=pendingInvoice;
    updates["reviewQueue/"+invoiceId]=reviewRecord(pendingInvoice);
    updates["sourceLocks/invoice_"+invoiceId]=null;
    updates["audit/"+uid("AUD")]={action:"unpost_source_invoice_to_review",documentId:invoiceId,previousStatus:invoice.status,journalId:invoiceEntry.id,uid:claims.sub,createdAt:now,reason,snapshot:invoice};
    returnedInvoiceIds.push(invoiceId);returnedReviewIds.push(invoiceId);
   }
   // Reverse stock effects for posted stock-issue journals in this family.
   // This belongs to unpostJournal (not deleteJournal): returning the journal to review
   // must also restore the item's available quantity and value exactly once.
   const issueEntries=family.filter(item=>item.record&&
    (item.posted||String(item.record.status||"")==="posted")&&
    (item.record.stockIssueChange||String(item.record.sourceType||"")==="stockIssue")
   );
   for(const issueEntry of issueEntries){
    const issueId=id(issueEntry.id),record=issueEntry.record,savedChange=record.stockIssueChange||{};
    const issueLines=Array.isArray(savedChange.lines)&&savedChange.lines.length?savedChange.lines:
     (record.lines||[]).filter(line=>line&&String(line.accountCode||"")==="5100"&&Number(line.debit||0)>0&&line.itemCode)
      .map(line=>({itemCode:line.itemCode,itemName:line.itemName||line.description,warehouseCode:line.warehouseCode||"default",quantity:Number(line.quantity||0),value:Number(line.value||line.debit||0)}));
    const allMovements=(await adminRead("inventory/movements"))||{};
    const issueKeys=new Set(issueLines.map(line=>String(line.warehouseCode||"default")+"|"+String(line.itemCode||"")));
    const matchingMovements=Object.entries(allMovements).filter(([key,movement])=>{
     if(!movement||typeof movement!=="object")return false;
     const exactIssue=String(movement.stockIssueId||"")===issueId;
     const journalLinked=String(movement.journalId||"")===issueId&&issueKeys.has(String(movement.warehouseCode||"default")+"|"+String(movement.itemCode||""));
     return exactIssue||journalLinked;
    });
    const activeMovements=matchingMovements.filter(([,movement])=>inventoryMovementIsActive(movement));
    if(!activeMovements.length){
     if(matchingMovements.length){
      warnings.push("أمر الصرف "+issueId+" له حركات سبق إلغاؤها أو عكسها؛ لم يتم استعادة المخزون مرة ثانية لتجنب تكرار الكمية والقيمة.");
      continue;
     }
     if(issueLines.length)throw new Error("لا توجد حركات مخزون نشطة مرتبطة بأمر الصرف "+issueId+" رغم وجود بنوده في القيد. لم يتم فك الترحيل حتى لا ينفصل رصيد المخزن عن القيد.");
     warnings.push("أمر الصرف "+issueId+" لا يحتوي على تفاصيل أصناف قابلة للمطابقة؛ راجع رصيد المخزون يدويًا قبل المتابعة.");
     continue;
    }
    const groups=new Map();
    activeMovements.forEach(([movementKey,movement])=>{
     const warehouse=id(movement.warehouseCode||"default"),item=id(movement.itemCode||"");
     if(!item){warnings.push("أمر الصرف "+issueId+" يحتوي على حركة بلا كود صنف؛ أوقف النظام استعادة هذه الحركة تلقائيًا.");return;}
     const key=warehouse+"|"+item,group=groups.get(key)||{warehouse,item,quantity:0,value:0,movements:[]};
     group.quantity+=Number(movement.quantity||0);
     group.value+=Number(movement.value||0);
     group.movements.push({key:movementKey,movement});
     groups.set(key,group);
    });
    if(!groups.size)throw new Error("تعذر مطابقة أصناف حركات أمر الصرف "+issueId+"؛ لم يتم فك الترحيل.");
    for(const group of groups.values()){
     const laterMovement=Object.entries(allMovements).some(([key,movement])=>
      inventoryMovementIsActive(movement)&&
      String(movement.warehouseCode||"default")===group.warehouse&&
      String(movement.itemCode||"")===group.item&&
      !group.movements.some(row=>String(row.key)===String(key))&&
      (String(movement.date||"")>String(record.date||"")||
       (String(movement.date||"")===String(record.date||"")&&Number(movement.createdAt||0)>Number(record.createdAt||0)))
     );
     if(laterMovement)throw new Error("لا يمكن فك ترحيل قيد صرف الصنف "+group.item+" لأن له حركات مخزنية لاحقة. فك ترحيل أو اعكس الحركات اللاحقة أولًا.");
     const stock=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0};
     const nextQuantity=rnd(Number(stock.quantity||0)-group.quantity),nextValue=rnd(Number(stock.value||0)-group.value);
     if(nextQuantity< -0.005||nextValue< -0.01)throw new Error("فك ترحيل قيد الصرف سيجعل رصيد الصنف "+group.item+" سالبًا في المخزن "+group.warehouse+"؛ راجع تسلسل الحركات قبل المتابعة.");
     updates["inventory/balances/"+group.warehouse+"/"+group.item]={
      quantity:rnd(Math.max(0,nextQuantity)),value:rnd(Math.max(0,nextValue)),
      averageCost:nextQuantity>0.005?rnd(nextValue/nextQuantity):0,
      updatedAt:now,updatedBy:claims.sub,lastJournalUnpostId:issueId
     };
     group.movements.forEach(row=>{
      updates["inventory/movements/"+id(row.key)+"/cancelledByJournalUnpost"]=true;
      updates["inventory/movements/"+id(row.key)+"/unpostedAt"]=now;
      updates["inventory/movements/"+id(row.key)+"/unpostedBy"]=claims.sub;
      updates["inventory/movements/"+id(row.key)+"/unpostJournalId"]=issueId;
      updates["inventory/movements/"+id(row.key)+"/cancellationReason"]=reason;
     });
     stockEffects.push({
      journalId:issueId,itemCode:group.item,warehouseCode:group.warehouse,
      restoredQuantity:rnd(-group.quantity),restoredValue:rnd(-group.value),
      newQuantity:rnd(Math.max(0,nextQuantity)),newValue:rnd(Math.max(0,nextValue))
     });
    }
    const sourceSalesJournalIdRaw=String(savedChange.sourceSalesJournalId||record.sourceSalesJournalId||"");
    if(sourceSalesJournalIdRaw){
     const sourceSalesJournalId=id(sourceSalesJournalIdRaw);
     updates["documents/"+sourceSalesJournalId+"/relatedCogsJournalId"]=null;
     updates["journals/"+sourceSalesJournalId+"/relatedCogsJournalId"]=null;
    }
    if(savedChange.projectCode&&adminReadRoot){
     const project=await adminReadRoot("projects/"+id(savedChange.projectCode));
     const events=project&&project.events||{},patches={};
     Object.entries(events).forEach(([eventId,event])=>{
      if(event&&[event.sourceJournalId,event.accountingJournalId,event.sourceDocumentId].some(value=>String(value||"")===issueId)){
       patches[eventId]={...event,status:"cancelled",accountingStatus:"cancelled",accountingImpact:false,accountingCancelledAt:now,accountingCancelledBy:claims.sub};
      }
     });
     if(Object.keys(patches).length)rootPatches.push({path:"projects/"+id(savedChange.projectCode)+"/events",value:patches});
    }
   }
   // Cash and bank statements are separate source documents; send those documents back to review too.
   if(["cash","bankLine"].includes(sourceType)&&sourceId){
    const sourceDocument=await adminRead("documents/"+sourceId);
    if(!sourceDocument)throw new Error("المستند المصدر المرتبط بالقيد غير موجود؛ لم يتم فك الترحيل.");
    const pendingSource={...sourceDocument,status:"pending_review",reviewReason:reason,unpostedAt:now,unpostedBy:claims.sub};
    delete pendingSource.journalId;delete pendingSource.journalNumber;delete pendingSource.postedAt;delete pendingSource.approvedAt;delete pendingSource.approvedBy;
    updates["documents/"+sourceId]=pendingSource;
    updates["reviewQueue/"+sourceId]=reviewRecord(pendingSource);
    updates["sourceLocks/"+sourceType+"_"+sourceId]=null;
    returnedReviewIds.push(sourceId);
   }
   // Re-open the external workflow record for journal-origin documents that are reviewed as journals.
   if(!separateSourceTypes.has(sourceType)&&root.sourceId){
    if(sourceType==="projectEvent"&&adminPatchRootAt){
     const separator=String(root.sourceId).lastIndexOf("--");
     if(separator>0)rootPatches.push({path:"projects/"+id(root.sourceId.slice(0,separator))+"/events/"+id(root.sourceId.slice(separator+2)),value:{accountingStatus:"pending_review",accountingImpact:false,accountingJournalId:null,accountingUnpostedAt:now,accountingUnpostedBy:claims.sub}});
    }else if(sourceType==="cashCustody"&&adminPatchRootAt){
     const separator=String(root.sourceId).indexOf("--");
     if(separator>0){
      const ownerUid=id(root.sourceId.slice(0,separator)),transactionId=id(root.sourceId.slice(separator+2)),sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId;
      const custody=adminReadRoot?await adminReadRoot(sourcePath):null;
      rootPatches.push({path:sourcePath,value:{status:"pending_finance_review",financialReviewStatus:"pending_review",financialJournalId:null,financialUnpostedAt:now}});
      if(custody&&custody.linkedOwnerUid&&custody.linkedTransactionId)rootPatches.push({path:"cashCustodies/"+id(custody.linkedOwnerUid)+"/transactions/"+id(custody.linkedTransactionId),value:{status:"pending_finance_review",financialReviewStatus:"pending_review",financialJournalId:null,financialUnpostedAt:now}});
     }
    }else if(sourceType==="cashCustodyTransfer"&&adminPatchRootAt){
     const ownerUid=id(root.ownerUid||""),transactionId=id(root.custodyTransactionId||""),transferId=id(root.custodyTransferId||"");
     if(!ownerUid||!transactionId||!transferId)throw new Error("مرجع تحويل العهدة غير مكتمل؛ لم يتم فك الترحيل.");
     const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId;
     rootPatches.push({path:sourcePath,value:{"cashCustodyTransfer/pending":true,"cashCustodyTransfer/pendingJournalId":rootId,"cashCustodyTransfer/lastReviewStatus":"pending_review",["cashCustodyTransferHistory/"+transferId+"/status"]:"pending_review"}});
     if(root.destinationOwnerUid&&root.custodyMirrorId)rootPatches.push({path:"cashCustodies/"+id(root.destinationOwnerUid)+"/transactions/"+id(root.custodyMirrorId),value:{status:"pending_finance_review",financialReviewStatus:"pending_review",financialJournalId:null}});
    }else if(sourceType==="partnerCurrentAccountTransfer"&&adminPatchRootAt){
     const source=String(root.sourceId),first=source.indexOf("--"),last=source.lastIndexOf("--");
     if(first<=0||last<=first+2)throw new Error("مرجع تحويل جاري الشريك غير صالح؛ لم يتم فك الترحيل.");
     const ownerUid=id(source.slice(0,first)),transactionId=id(source.slice(first+2,last)),transferId=id(source.slice(last+2));
     rootPatches.push({path:"cashCustodies/"+ownerUid+"/transactions/"+transactionId,value:{"partnerCurrentAccountTransfer/pending":true,"partnerCurrentAccountTransfer/pendingJournalId":rootId,"partnerCurrentAccountTransfer/pendingTransferId":transferId,"partnerCurrentAccountTransfer/pendingDirection":root.transferDirection||"","partnerCurrentAccountTransfer/lastReviewStatus":"pending_review",["partnerCurrentAccountTransferHistory/"+transferId+"/status"]:"pending_review"}});
    }else if(sourceType==="partnerCurrentAccountExpenseCorrection"&&adminPatchRootAt){
     const source=String(root.sourceId),first=source.indexOf("--"),last=source.lastIndexOf("--");
     if(first<=0||last<=first+2)throw new Error("مرجع تصحيح جاري الشريك غير صالح؛ لم يتم فك الترحيل.");
     const ownerUid=id(source.slice(0,first)),transactionId=id(source.slice(first+2,last)),correctionId=id(source.slice(last+2));
     rootPatches.push({path:"cashCustodies/"+ownerUid+"/transactions/"+transactionId,value:{"partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId":rootId,"partnerCurrentAccountTransfer/expenseCorrectionStatus":"pending_review",["partnerCurrentAccountTransferHistory/"+correctionId+"/status"]:"pending_review"}});
    }
   }
   // Remove all family ledger and period impacts. Manual journals return to review under the same IDs;
   // source-generated journals are recreated only when their source document is approved again.
   for(const item of family){
    const linkedId=item.id,record=item.record,wasPosted=item.posted||record.status==="posted";
    updates["journals/"+linkedId]=null;
    if(record.sourceType&&record.sourceId)updates["sourceLocks/"+String(record.sourceType)+"_"+id(record.sourceId)]=null;
    if(wasPosted){
     const period=month(record.date),lines=Array.isArray(record.lines)?record.lines:[];
     updates["periods/"+period+"/entries/"+linkedId]=null;
     lines.forEach((line,index)=>{
      const suffix=linkedId+"_"+(index+1),account=id(line.accountCode||"");
      if(account)updates["ledger/"+account+"/"+period+"/"+suffix]=null;
      if(line.partyType&&line.partyId)updates["partyLedger/"+id(line.partyType)+"/"+id(line.partyId)+"/"+period+"/"+suffix]=null;
      if(line.costCenterId)updates["costLedger/"+id(line.costCenterId)+"/"+period+"/"+suffix]=null;
     });
    }
    const invoiceGenerated=String(record.sourceType||"")==="invoice";
    const separateRootJournal=separateSourceTypes.has(sourceType)&&linkedId===rootId;
    const childOfSeparateSource=separateSourceTypes.has(sourceType)&&linkedId!==rootId&&family.some(parent=>
     separateSourceTypes.has(String(parent.record.sourceType||""))&&
     (String(record.reversalOf||"")===String(parent.id)||String(record.revisionOf||"")===String(parent.id))
    );
    if(separateRootJournal||invoiceGenerated){
     updates["documents/"+linkedId]=null;
     updates["reviewQueue/"+linkedId]=null;
    }else if(childOfSeparateSource){
     updates["documents/"+linkedId]={...record,type:"journal",status:"cancelled",unpostedAt:now,unpostedBy:claims.sub,unpostReason:"تم إلغاء القيد المرتبط لأن فاتورة المصدر عادت للمراجعة."};
     updates["reviewQueue/"+linkedId]=null;
    }else{
     const pendingJournal={...record,type:"journal",status:"pending_review",unpostedAt:now,unpostedBy:claims.sub,unpostReason:reason};
     delete pendingJournal.postedAt;delete pendingJournal.approvedAt;delete pendingJournal.approvedBy;delete pendingJournal.reversedAt;delete pendingJournal.reversedBy;delete pendingJournal.revisedAt;delete pendingJournal.revisedBy;
     if(pendingJournal.reversedByJournalId)delete pendingJournal.reversedByJournalId;
     if(pendingJournal.revisedByJournalId)delete pendingJournal.revisedByJournalId;
     updates["documents/"+linkedId]=pendingJournal;
     updates["reviewQueue/"+linkedId]=reviewRecord(pendingJournal);
     returnedReviewIds.push(linkedId);
    }
    updates["audit/"+uid("AUD")]={action:"unpost_linked_journal_chain",documentId:linkedId,rootDocumentId:journalId,previousStatus:record.status||"",sourceType:record.sourceType||"manual",sourceId:record.sourceId||"",reversalOf:record.reversalOf||"",revisionOf:record.revisionOf||"",unpostedAt:now,uid:claims.sub,reason,snapshot:record,stockEffects:linkedId===rootId?stockEffects:[],inventoryWarnings:linkedId===rootId?warnings:[]};
   }
   if(!returnedReviewIds.length&&!returnedInvoiceIds.length)throw new Error("لم يتم العثور على مستند مصدر أو قيد يمكن إعادته للمراجعة.");
   if(rootPatches.length&&adminPatchRoot){
    const rootUpdates={};
    Object.entries(updates).forEach(([path,value])=>{rootUpdates["financial/"+path]=value;});
    rootPatches.forEach(patch=>Object.entries(patch.value).forEach(([key,value])=>{rootUpdates[patch.path+"/"+key]=value;}));
    await adminPatchRoot(rootUpdates);
   }else{
    await adminPatch(updates);
    if(rootPatches.length){
     if(!adminPatchRootAt)throw new Error("تعذر تحديث سجل المصدر الخارجي؛ راجع مسؤول النظام قبل إعادة المراجعة.");
     for(const patch of rootPatches)await adminPatchRootAt(patch.path,nestRtdbPatchObject(patch.value));
    }
   }
   const primaryReviewId=returnedInvoiceIds[0]||returnedReviewIds[0]||"";
   return {success:true,id:journalId,unposted:true,unpostedIds:family.map(item=>item.id),returnedReviewIds:[...new Set(returnedReviewIds)],returnedInvoiceIds:[...new Set(returnedInvoiceIds)],primaryReviewId,stockEffects,warnings};
  }
   if(action==="deleteJournal"){
   requireFinanceArea("journal","delete");
   const journalId=id(body.id),reason=txt(body.reason||"حذف القيد من شاشة القيود اليومية",500);
   const [firstDocument,firstPosted,allDocuments,allPosted]=await Promise.all([
     adminRead("documents/"+journalId),adminRead("journals/"+journalId),adminRead("documents"),adminRead("journals")
    ]);
    const firstTarget=firstPosted&&typeof firstPosted==="object"?{...firstPosted,type:"journal"}:firstDocument;
    if(!firstTarget||firstTarget.type!=="journal")throw new Error("قيد اليومية المطلوب حذفه غير موجود.");
    await assertFinancialRecordYearOpen(firstTarget);
    if(firstTarget.inventoryMovementChange)throw new Error("هذا القيد مرتبط بتعديل حركة مخزون. عدّل أو صفّر الحركة من شاشة حركة المخزن بدل حذف قيد التسوية مباشرة.");
    if(firstTarget.inventoryOpeningBalancesChange&&firstTarget.status==="posted")throw new Error("هذا القيد المرحّل مرتبط بأرصدة مخزون افتتاحية؛ لا تحذفه منفردًا. أنشئ قيدًا عكسيًا لمعالجة المخزون والأستاذ معًا.");
    if(firstTarget.inventoryMovementReversal||firstTarget.inventoryOpeningBalancesReversal)throw new Error("هذا القيد عكس حركة مخزون ومرتبط بحركة صنف. لا تحذف القيد منفردًا؛ يلزم معالجة ربط العكس من شاشة المخزون أولًا.");
    const allJournalRecords=new Map();
    Object.entries(allDocuments||{}).forEach(([key,value])=>{if(value&&value.type==="journal")allJournalRecords.set(String(value.id||key),{record:value,posted:false});});
    Object.entries(allPosted||{}).forEach(([key,value])=>{if(value&&typeof value==="object")allJournalRecords.set(String(value.id||key),{record:{...value,type:"journal"},posted:value.status==="posted"});});
    const deleteRecords=new Map(),pendingIds=[journalId];
    while(pendingIds.length){
     const currentId=id(pendingIds.shift());
     if(!currentId||deleteRecords.has(currentId))continue;
     const [currentDocument,currentPosted]=await Promise.all([
      adminRead("documents/"+currentId),adminRead("journals/"+currentId)
     ]);
     const current=currentPosted&&typeof currentPosted==="object"?{...currentPosted,type:"journal"}:currentDocument;
     if(!current||current.type!=="journal")continue;
     await assertFinancialRecordYearOpen(current);
     const indexedRecord=allJournalRecords.get(currentId);
     deleteRecords.set(currentId,{id:currentId,record:current,posted:Boolean(currentPosted&&currentPosted.status==="posted"||indexedRecord&&indexedRecord.posted)});
     [
      current.reversalJournalId,current.reversedByJournalId,current.revisedByJournalId,current.pendingRevisionId,
      current.reversalOf,current.revisionOf,current.relatedJournalId
     ].forEach(linkedId=>{if(linkedId&&!deleteRecords.has(String(linkedId))&&!pendingIds.includes(String(linkedId)))pendingIds.push(String(linkedId));});
     allJournalRecords.forEach((candidate,candidateId)=>{
      const linked=candidate&&candidate.record;
      if(!linked||candidateId===currentId||deleteRecords.has(candidateId)||pendingIds.includes(candidateId))return;
      const pointsToCurrent=[linked.reversalOf,linked.revisionOf,linked.reversedByJournalId,linked.revisedByJournalId].some(value=>String(value||"")===currentId);
      if(pointsToCurrent)pendingIds.push(candidateId);
     });
     if(deleteRecords.size>500)throw new Error("ارتباطات القيود تجاوزت 500 قيد. أوقف الحذف وراجع تسلسل القيود قبل المتابعة.");
    }
    if(!deleteRecords.has(journalId))throw new Error("تعذر العثور على بيانات القيد المطلوب.");
   const family=[...deleteRecords.values()];
   // Prefer the source/original journal so invoice, custody and other source records are reconciled once.
   const sourceEntry=family.find(item=>item.record.sourceType==="invoice")||family.find(item=>!item.record.reversalOf&&!item.record.revisionOf&&
    !["journalReversal","journalRevision","salesInvoiceCogs","salesInvoiceCogsReversal"].includes(String(item.record.sourceType||"")))||family.find(item=>!["journalReversal","journalRevision"].includes(String(item.record.sourceType||"")))||family[0];
   const target=sourceEntry.record,sourceJournalId=sourceEntry.id;
   const isPosted=sourceEntry.posted||target.status==="posted";
   const sourceType=String(target.sourceType||"manual"),sourceId=target.sourceId?id(target.sourceId):"";
   const updates={},stockEffects=[],inventoryWarnings=[];
   const linkedPostedReversalId=target.reversedByJournalId||"";
   const linkedPostedReversal=(linkedPostedReversalId&&deleteRecords.get(String(linkedPostedReversalId)))||family.find(item=>String(item.record.reversalOf||"")===String(sourceJournalId)&&item.posted&&item.record.status==="posted");
   const stockAlreadyReversed=Boolean(linkedPostedReversal&&linkedPostedReversal.posted&&linkedPostedReversal.record.status==="posted");
   if(isPosted&&sourceType==="invoice"&&sourceId){
    const sourceInvoice=await adminRead("documents/"+sourceId);
    const allStockMovements=(await adminRead("inventory/movements"))||{};
    const linkedStockMovements=Object.entries(allStockMovements).filter(([key,movement])=>
     movement&&String(movement.invoiceId||"")===sourceId&&String(movement.journalId||"")===sourceJournalId&&(!movement.reversedByJournalId||deleteRecords.has(String(movement.reversedByJournalId)))&&!movement.cancelledByJournalDeletion
    );
    const expectedStockLines=sourceInvoice&&Array.isArray(sourceInvoice.lines)?sourceInvoice.lines.filter(line=>line&&line.kind==="stock"):[];
    if(expectedStockLines.length&&!linkedStockMovements.length)inventoryWarnings.push("الفاتورة تحتوي على أصناف مخزنية لكن حركات المخزون المرتبطة غير موجودة؛ راجع مطابقة المخزون بعد الحذف.");
    const groups=new Map();
    if(stockAlreadyReversed){
     linkedStockMovements.forEach(([movementKey,movement])=>{
      updates["inventory/movements/"+id(movementKey)+"/reversedByJournalId"]="DELETED_"+journalId;
      updates["inventory/movements/"+id(movementKey)+"/reversedAt"]=now;
      updates["inventory/movements/"+id(movementKey)+"/cancelledByJournalDeletion"]=true;
      updates["inventory/movements/"+id(movementKey)+"/cancellationReason"]=reason;
     });
     inventoryWarnings.push("الفاتورة كان لها قيد عكسي مرحّل؛ تم حذف القيدين معًا دون إعادة تعديل رصيد المخزون، لأن العكس السابق كان قد أعاد المخزون بالفعل.");
    }else{
    linkedStockMovements.forEach(([movementKey,movement])=>{
     const warehouse=id(movement.warehouseCode||"default"),item=id(movement.itemCode||"");
     if(!item){inventoryWarnings.push("توجد حركة مخزون بلا كود صنف، ولم يتم تعديل رصيدها آليًا.");return;}
     const groupKey=warehouse+"|"+item,group=groups.get(groupKey)||{warehouse,item,quantity:0,value:0,movements:[]};
     group.quantity+=Number(movement.quantity||0);
     group.value+=Number(movement.value||0);
     group.movements.push({key:movementKey,movement});
     groups.set(groupKey,group);
    });
    for(const group of groups.values()){
     const stock=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0};
     const nextQuantity=rnd(Number(stock.quantity||0)-group.quantity);
     const nextValue=rnd(Number(stock.value||0)-group.value);
     const nextAverageCost=Math.abs(nextQuantity)>0.005?rnd(nextValue/nextQuantity):0;
     updates["inventory/balances/"+group.warehouse+"/"+group.item]={
      quantity:nextQuantity,value:nextValue,averageCost:nextAverageCost,updatedAt:now,
      lastJournalDeletionId:journalId,
      ...(nextQuantity< -0.005||nextValue< -0.01?{deletionInventoryWarning:true}: {})
     };
     group.movements.forEach(item=>{
      updates["inventory/movements/"+id(item.key)+"/reversedByJournalId"]="DELETED_"+journalId;
      updates["inventory/movements/"+id(item.key)+"/reversedAt"]=now;
      updates["inventory/movements/"+id(item.key)+"/cancelledByJournalDeletion"]=true;
      updates["inventory/movements/"+id(item.key)+"/cancellationReason"]=reason;
     });
     stockEffects.push({warehouseCode:group.warehouse,itemCode:group.item,removedQuantity:rnd(group.quantity),removedValue:rnd(group.value),newQuantity:nextQuantity,newValue:nextValue,averageCost:nextAverageCost});
     if(nextQuantity< -0.005||nextValue< -0.01)inventoryWarnings.push("الصنف "+group.item+" في المخزن "+group.warehouse+" أصبح له رصيد سالب بعد حذف الفاتورة؛ راجع الحركات اللاحقة وتسوية المخزون.");
    }
    }
    if(sourceInvoice){
     updates["documents/"+sourceId+"/status"]="cancelled";
    updates["documents/"+sourceId+"/cogsJournalId"]=null;updates["documents/"+sourceId+"/cogsJournalNumber"]=null;updates["documents/"+sourceId+"/cogsReversalJournalId"]=null;
     updates["documents/"+sourceId+"/accountingStatus"]="cancelled";
     updates["documents/"+sourceId+"/accountingCancelledAt"]=now;
     updates["documents/"+sourceId+"/accountingCancelledBy"]=claims.sub;
     updates["documents/"+sourceId+"/accountingCancellationReason"]=reason;
     updates["sourceLocks/invoice_"+sourceId]=null;
     if(sourceInvoice.fingerprint){
      const fingerprintRecord=await adminRead("documentFingerprints/"+id(sourceInvoice.fingerprint));
      if(fingerprintRecord&&String(fingerprintRecord.documentId||"")===sourceId)updates["documentFingerprints/"+id(sourceInvoice.fingerprint)]=null;
     }
    }else inventoryWarnings.push("مستند الفاتورة المصدر غير موجود؛ تم حذف القيد وتسجيل التنبيه للمراجعة.");
   }else if(isPosted&&family.some(item=>item.record&&item.record.stockIssueChange)){
    const issueRecords=family.filter(item=>item.record&&item.record.stockIssueChange&&item.posted);
    for(const issueRecord of issueRecords){
     const issueId=id(issueRecord.id),change=issueRecord.record.stockIssueChange,allMovements=(await adminRead("inventory/movements"))||{};
     const linked=Object.entries(allMovements).filter(([key,movement])=>movement&&String(movement.stockIssueId||"")===issueId&&String(movement.journalId||"")===issueId&&!movement.cancelledByJournalDeletion);
     const alreadyReversed=Boolean(issueRecord.record.reversedByJournalId&&deleteRecords.has(String(issueRecord.record.reversedByJournalId))||family.some(candidate=>String(candidate.record.reversalOf||"")===issueId&&candidate.posted));
     if(alreadyReversed){
      linked.forEach(([movementKey])=>{updates["inventory/movements/"+id(movementKey)+"/cancelledByJournalDeletion"]=true;updates["inventory/movements/"+id(movementKey)+"/cancellationReason"]=reason;});
      continue;
     }
     const groups=new Map();
     linked.filter(([key,movement])=>!movement.reversedByJournalId&&!movement.cancelledByJournalUnpost).forEach(([movementKey,movement])=>{
      const warehouse=id(movement.warehouseCode||"default"),item=id(movement.itemCode||"");
      if(!item){inventoryWarnings.push("أمر الصرف "+issueId+" يحتوي على حركة بلا كود صنف؛ لم يتم تعديل رصيدها آليًا.");return;}
      const groupKey=warehouse+"|"+item,group=groups.get(groupKey)||{warehouse,item,quantity:0,value:0,movements:[]};
      group.quantity+=Number(movement.quantity||0);group.value+=Number(movement.value||0);group.movements.push({key:movementKey,movement});groups.set(groupKey,group);
     });
     for(const group of groups.values()){
      const laterMovement=Object.entries(allMovements).some(([key,movement])=>movement&&String(movement.warehouseCode||"default")===group.warehouse&&String(movement.itemCode||"")===group.item&&!group.movements.some(row=>String(row.key)===String(key))&&!movement.reversedByJournalId&&!movement.cancelledByJournalDeletion&&(String(movement.date||"")>String(issueRecord.record.date||"")||(String(movement.date||"")===String(issueRecord.record.date||"")&&Number(movement.createdAt||0)>Number(issueRecord.record.createdAt||0))));
      if(laterMovement)throw new Error("لا يمكن حذف قيد صرف الصنف "+group.item+" لأن له حركات مخزنية لاحقة. احذف أو اعكس الحركات اللاحقة أولًا.");
      const stock=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0},nextQuantity=Number(stock.quantity||0)-group.quantity,nextValue=Number(stock.value||0)-group.value;
      if(nextQuantity< -0.005||nextValue< -0.01)throw new Error("حذف قيد الصرف سيؤدي إلى رصيد مخزني غير صالح للصنف "+group.item+".");
      updates["inventory/balances/"+group.warehouse+"/"+group.item]={quantity:rnd(Math.max(0,nextQuantity)),value:rnd(Math.max(0,nextValue)),averageCost:nextQuantity>0.005?rnd(nextValue/nextQuantity):0,updatedAt:now,updatedBy:claims.sub};
      group.movements.forEach(row=>{updates["inventory/movements/"+id(row.key)+"/cancelledByJournalDeletion"]=true;updates["inventory/movements/"+id(row.key)+"/cancellationReason"]=reason;});
      stockEffects.push({itemCode:group.item,warehouseCode:group.warehouse,quantityRestored:-group.quantity,valueRestored:-group.value});
     }
     if(change.sourceSalesJournalId){
      const saleId=id(change.sourceSalesJournalId);
      updates["documents/"+saleId+"/relatedCogsJournalId"]=null;updates["journals/"+saleId+"/relatedCogsJournalId"]=null;
     }
     if(change.projectCode&&adminReadRoot&&adminPatchRootAt){
      const project=await adminReadRoot("projects/"+id(change.projectCode)),events=project&&project.events||{},patches={};
      Object.entries(events).forEach(([eventId,event])=>{if(event&&([event.sourceJournalId,event.accountingJournalId,event.sourceDocumentId].some(value=>String(value||"")===String(issueId))))patches[eventId]={...event,accountingStatus:"cancelled",accountingImpact:false,status:"cancelled",accountingCancelledAt:now,accountingCancelledBy:claims.sub};});
      if(Object.keys(patches).length)await adminPatchRootAt("projects/"+id(change.projectCode)+"/events",patches);
     }
    }
   }else if(isPosted&&(sourceType==="cash"||sourceType==="bankLine")&&sourceId){
    const sourceDocument=await adminRead("documents/"+sourceId);
    if(sourceDocument){
     updates["documents/"+sourceId+"/accountingStatus"]="cancelled";
     updates["documents/"+sourceId+"/accountingCancelledAt"]=now;
     updates["documents/"+sourceId+"/accountingCancelledBy"]=claims.sub;
     updates["documents/"+sourceId+"/accountingCancellationReason"]=reason;
    }
    updates["sourceLocks/"+(sourceType==="cash"?"cash_":"bankLine_")+sourceId]=null;
   }else if(isPosted&&sourceType==="projectEvent"&&sourceId&&adminPatchRootAt){
    const separator=sourceId.lastIndexOf("--");
    if(separator>0)await adminPatchRootAt("projects/"+id(sourceId.slice(0,separator))+"/events/"+id(sourceId.slice(separator+2)),{
     accountingStatus:"cancelled",accountingCancelledAt:now,accountingCancelledBy:claims.sub,accountingCancellationReason:reason
    });
   }else if(isPosted&&sourceType==="cashCustody"&&sourceId&&adminPatchRootAt){
    const separator=sourceId.indexOf("--");
    if(separator>0)await adminPatchRootAt("cashCustodies/"+id(sourceId.slice(0,separator))+"/transactions/"+id(sourceId.slice(separator+2)),{
     financialReviewStatus:"cancelled",financialReviewCancelledAt:now,financialReviewCancelledBy:claims.sub,financialReviewCancellationReason:reason
    });
   }else if(isPosted&&sourceType==="cashCustodyTransfer"&&target.ownerUid&&target.custodyTransactionId&&adminPatchRootAt){
    const ownerUid=id(target.ownerUid),transactionId=id(target.custodyTransactionId),transferId=id(target.custodyTransferId||"");
    await adminPatchRootAt("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{
     "cashCustodyTransfer/pending":false,"cashCustodyTransfer/pendingJournalId":null,
     "cashCustodyTransfer/lastReviewStatus":"cancelled","cashCustodyTransfer/lastReviewReason":reason,
     ...(transferId?{["cashCustodyTransferHistory/"+transferId+"/status"]:"cancelled",["cashCustodyTransferHistory/"+transferId+"/cancelledAt"]:now}: {})
    });
   }else if(isPosted&&(sourceType==="partnerCurrentAccountTransfer"||sourceType==="partnerCurrentAccountExpenseCorrection")&&sourceId&&adminPatchRootAt){
    const first=sourceId.indexOf("--"),last=sourceId.lastIndexOf("--");
    if(first>0&&last>first+2){
     const ownerUid=id(sourceId.slice(0,first)),transactionId=id(sourceId.slice(first+2,last)),operationId=id(sourceId.slice(last+2));
     const transferPath="cashCustodies/"+ownerUid+"/transactions/"+transactionId;
     if(sourceType==="partnerCurrentAccountTransfer"){
      await adminPatchRootAt(transferPath,{
       "partnerCurrentAccountTransfer/pending":false,
       "partnerCurrentAccountTransfer/pendingJournalId":null,
       "partnerCurrentAccountTransfer/pendingTransferId":null,
       "partnerCurrentAccountTransfer/lastReviewStatus":"cancelled",
       "partnerCurrentAccountTransfer/lastReviewReason":reason,
       ["partnerCurrentAccountTransferHistory/"+operationId+"/status"]:"cancelled",
       ["partnerCurrentAccountTransferHistory/"+operationId+"/cancelledAt"]:now
      });
     }else{
      await adminPatchRootAt(transferPath,{
       "partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId":null,
       "partnerCurrentAccountTransfer/expenseCorrectionStatus":"cancelled",
       "partnerCurrentAccountTransfer/expenseCorrectionReason":reason,
       ["partnerCurrentAccountTransferHistory/"+operationId+"/status"]:"cancelled",
       ["partnerCurrentAccountTransferHistory/"+operationId+"/cancelledAt"]:now
      });
     }
    }
   }
   for(const familyItem of family){
    const record=familyItem.record||{};
    if(String(record.sourceType||"")!=="dueCollectionSettlement"||!record.dueCollectionKey)continue;
    const collectionKey=id(record.dueCollectionKey),collection=await adminRead("dueCollectionActions/"+collectionKey);
    if(collection&&String(collection.settlementJournalId||"")===String(familyItem.id)&&["pending_review","needs_correction"].includes(String(collection.status||""))){
     updates["dueCollectionActions/"+collectionKey]={...collection,status:"deleted",settlementJournalId:"",lastSettlementJournalId:familyItem.id,lastSettlementStatus:"deleted",deletedSettlementJournalId:familyItem.id,deletedAt:now,deletedBy:claims.sub,deletedBecauseJournalId:familyItem.id,updatedAt:now,updatedBy:claims.sub};
     updates["audit/"+uid("AUD")]={action:"delete_due_collection_with_review_journal",dueCollectionKey:collectionKey,settlementJournalId:familyItem.id,sourceJournalId:collection.journalId||"",uid:claims.sub,createdAt:now};
    }
   }
   const deletedJournalSummaries=[];
   family.forEach(({id:linkedId,record,posted:wasPosted})=>{
    if(record.sourceType&&record.sourceId)updates["sourceLocks/"+String(record.sourceType)+"_"+id(record.sourceId)]=null;
    updates["documents/"+linkedId]=null;
    updates["reviewQueue/"+linkedId]=null;
    updates["journals/"+linkedId]=null;
    if(wasPosted||record.status==="posted"){
     const period=month(record.date),lines=Array.isArray(record.lines)?record.lines:[];
     updates["periods/"+period+"/entries/"+linkedId]=null;
     lines.forEach((line,index)=>{
      const suffix=linkedId+"_"+(index+1),account=id(line.accountCode||"");
      if(account)updates["ledger/"+account+"/"+period+"/"+suffix]=null;
      if(line.partyType&&line.partyId)updates["partyLedger/"+id(line.partyType)+"/"+id(line.partyId)+"/"+period+"/"+suffix]=null;
      if(line.costCenterId)updates["costLedger/"+id(line.costCenterId)+"/"+period+"/"+suffix]=null;
     });
    }
    const auditId=uid("AUD");
    updates["audit/"+auditId]={
     action:"delete_linked_journal_chain",documentId:linkedId,rootDocumentId:journalId,
     previousStatus:record.status||"",sourceType:record.sourceType||"manual",
     sourceId:record.sourceId||"",reversalOf:record.reversalOf||"",
     revisionOf:record.revisionOf||"",deletedAt:now,uid:claims.sub,reason,
     snapshot:record,stockEffects:linkedId===journalId?stockEffects:[],inventoryWarnings:linkedId===journalId?inventoryWarnings:[]
    };
    deletedJournalSummaries.push({id:linkedId,number:record.number||linkedId,status:record.status||"",relation:record.reversalOf?"reversal":record.revisionOf?"revision":record.reversalJournalId||record.revisedByJournalId?"original":"linked"});
   });
   await adminPatch(updates);
   return {success:true,id:journalId,deleted:true,deletedIds:family.map(item=>item.id),deletedJournalSummaries,linkedJournalsDeleted:Math.max(0,family.length-1),sourceCancelled:Boolean(isPosted&&sourceType!=="manual"),sourceType,sourceId,stockEffects,inventoryWarnings};
  }
  if(action==="saveInvoiceDraft"){
  const direction=body.type;
  if(!["purchase","sales"].includes(direction))throw new Error("حدد نوع الفاتورة أولاً: مشتريات أو مبيعات.");
  const draftId=id(body.id||uid("INV")),previous=body.id?await adminRead("documents/"+draftId):null;
  requireFinanceArea("invoices",previous?"edit":"add");
  if(previous&&(!(previous.type==="invoice"&&["draft","needs_correction","returned_to_creator"].includes(previous.status))))throw new Error("لا يمكن تعديل هذه الفاتورة في حالتها الحالية. يجب أن تكون مسودة أو معادة للتصحيح.");
  const inv={...body,id:draftId,type:"invoice",invoiceType:direction,date:txt(body.date||"",10),number:txt(body.number||"",120),partyId:txt(body.partyId||"",120),partyName:txt(body.partyName||"",180),lines:Array.isArray(body.lines)?body.lines.slice(0,100):[],createdAt:previous&&previous.createdAt||now,createdBy:previous&&previous.createdBy||claims.sub,createdByName:previous&&previous.createdByName||txt(profile.fullName||profile.username||profile.email,120),status:"draft"};
  inv.taxCode=direction==="purchase"?"VAT-IN-14":"VAT-OUT-14";inv.taxType=direction==="purchase"?"vat_input":"vat_output";inv.taxRate=14;inv.otherTaxes=normalizeInvoiceOtherTaxes(body.otherTaxes);
  if(previous&&previous.returnedTaskId)inv.returnedTaskId=previous.returnedTaskId;
  if(previous&&previous.attachments)inv.attachments=previous.attachments;
   for(const field of ["assignmentId","assignmentSenderUid","assignmentChain","lastAssignedTo"])if(previous&&previous[field]!==undefined)inv[field]=previous[field];
  if(previous&&previous.returnedTaskId)inv.returnedTaskId=previous.returnedTaskId;
  if(previous)for(const field of ["attachmentUploadStatus","attachmentFileName","attachmentUploadError"])if(previous[field])inv[field]=previous[field];
  inv.errors=[];
  if(!inv.partyId)inv.errors.push("اختيار العميل أو المورد مطلوب");
  if(!inv.number)inv.errors.push("رقم الفاتورة مطلوب");
  if(!inv.lines.length)inv.errors.push("أضف بندًا واحدًا على الأقل");
  inv.lines.forEach((line,index)=>{
   if(!txt(line.description,250))inv.errors.push("وصف البند "+(index+1)+" مطلوب");
   if(!(Number(line.quantity)>0))inv.errors.push("الكمية غير صحيحة في البند "+(index+1));
   if(!["stock","service"].includes(line.kind))inv.errors.push("حدد طبيعة البند "+(index+1));
   if(line.kind==="stock"&&!line.itemCode)inv.errors.push("يحتاج البند "+(index+1)+" إلى كود مخزني");
  });
  const updates={};updates["documents/"+draftId]=inv;updates["reviewQueue/"+draftId]=null;
  updates["audit/"+uid("AUD")]={action:"save_invoice_draft",documentId:draftId,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,id:draftId,status:"draft",errors:inv.errors};
 }
 if(action==="assignInvoice"){
  requireFinanceArea("assignments","add");
  const invoiceId=id(body.invoiceId),invoice=await adminRead("documents/"+invoiceId);
  if(!invoice||invoice.type!=="invoice")throw new Error("الفاتورة المطلوب تحويلها غير موجودة.");
  if(invoice.createdBy!==claims.sub&&invoice.lastAssignedTo!==claims.sub&&profile.role!=="admin")throw new Error("لا يمكنك تحويل فاتورة لا تقع في عهدتك.");
  if(!["draft","needs_correction","returned_to_creator"].includes(invoice.status))throw new Error("لا يمكن تحويل الفاتورة في حالتها الحالية.");
  const assigneeUid=id(body.assigneeUid),assignee=adminReadRoot?await adminReadRoot("users/"+assigneeUid):null;
  if(!assignee||!["active","نشط","مفعل","enabled"].includes(String(assignee.status||"").toLowerCase()))throw new Error("المستخدم المحدد غير نشط أو غير موجود.");
  if(assigneeUid===claims.sub)throw new Error("اختر مستخدمًا آخر لاستكمال الفاتورة.");
  const instruction=txt(body.instruction||"مراجعة تصنيف البنود وتحديد الأكواد المخزنية أو حسابات المصروفات",700);
  const taskId=uid("FIN-TASK"),assignmentId=uid("ASN"),createdByName=txt(profile.fullName||profile.username||profile.email,120),assigneeName=txt(assignee.fullName||assignee.username||assignee.email||assigneeUid,120);
  const assignment={id:assignmentId,invoiceId,assigneeUid,assigneeName,createdBy:claims.sub,createdByName,instruction,status:"open",taskId,createdAt:now,invoiceNumber:invoice.number||"",invoiceType:invoice.invoiceType||"purchase",partyName:invoice.partyName||"",date:invoice.date||"",rootAssignmentId:invoice.assignmentChain&&invoice.assignmentChain[0]&&invoice.assignmentChain[0].assignmentId||assignmentId,parentAssignmentId:invoice.assignmentId||"",rootSenderUid:invoice.createdBy||claims.sub};
  const task={id:taskId,title:"استكمال تصنيف فاتورة "+(invoice.number||invoiceId),description:instruction,status:"open",createdAt:now,createdBy:claims.sub,createdByName,kind:"financialAssignment",financialAssignmentId:assignmentId,sourceInvoiceId:invoiceId,assigneeUid};
  const financialUpdates={};
  financialUpdates["documents/"+invoiceId+"/status"]="assigned";
  financialUpdates["documents/"+invoiceId+"/assignedTo"]=assigneeUid;
  financialUpdates["documents/"+invoiceId+"/assignmentId"]=assignmentId;
  financialUpdates["documents/"+invoiceId+"/assignedAt"]=now;
   financialUpdates["documents/"+invoiceId+"/assignmentSenderUid"]=claims.sub;
   financialUpdates["documents/"+invoiceId+"/assignmentChain"]=[...(invoice.assignmentChain||[]),{assignmentId,fromUid:claims.sub,fromName:createdByName,toUid:assigneeUid,toName:assigneeName,at:now,instruction}];
  financialUpdates["reviewQueue/"+invoiceId]=null;
  financialUpdates["assignments/"+assigneeUid+"/"+assignmentId]=assignment;
  financialUpdates["sentAssignments/"+claims.sub+"/"+assignmentId]={...assignment};
  financialUpdates["audit/"+uid("AUD")]={action:"assign_invoice",documentId:invoiceId,assignmentId,assigneeUid,uid:claims.sub,createdAt:now};
  const notification={id:assignmentId,type:"financialAssignment",recipientUid:assigneeUid,assignmentId,invoiceId,senderUid:claims.sub,senderName:createdByName,title:"فاتورة محولة إليك",description:instruction,createdAt:now,read:false};
  let taskSaved=false,notificationSaved=false;
  try{
   await patchExternalBranch("tasks",{[assigneeUid+"/"+taskId]:task});taskSaved=true;
   await patchExternalBranch("cashCustodyNotifications",{[assigneeUid+"/"+assignmentId]:notification});notificationSaved=true;
   await adminPatch(financialUpdates);
  }catch(error){
   const rollbackErrors=[];
   if(notificationSaved)try{await removeExternalBranch("cashCustodyNotifications",[assigneeUid+"/"+assignmentId]);}catch(rollbackError){rollbackErrors.push(String(rollbackError.message||rollbackError));}
   if(taskSaved)try{await removeExternalBranch("tasks",[assigneeUid+"/"+taskId]);}catch(rollbackError){rollbackErrors.push(String(rollbackError.message||rollbackError));}
   if(rollbackErrors.length)throw new Error("تعذر إكمال تحويل الفاتورة، وفشل التراجع عن بعض سجلات المهمة/الإشعار: "+rollbackErrors.join("؛ ")+". السبب الأصلي: "+String(error.message||error));
   throw error;
  }
  return {success:true,id:invoiceId,assignmentId,taskId,status:"assigned",pushNotification:{recipientUid:assigneeUid,eventType:"financialAssignment",eventId:assignmentId,content:{title:"فاتورة محولة إليك",body:"مطلوب: "+instruction}}};
 }

 if(action==="manageInvoiceAssignment"){
  requireFinanceArea("assignments","edit");
  const assignmentId=id(body.assignmentId),mode=txt(body.mode,24),scope=txt(body.scope||"",12);
  if(!assignmentId||!["update","reassign","delete","archive","restore"].includes(mode))throw new Error("إجراء إدارة التحويل غير صحيح.");
  const received=scope!=="sent"?await adminRead("assignments/"+claims.sub+"/"+assignmentId):null;
  const sent=scope!=="received"?await adminRead("sentAssignments/"+claims.sub+"/"+assignmentId):null;
  const isRecipient=Boolean(received&&received.assigneeUid===claims.sub&&received.status==="open");
  const isSender=Boolean(sent&&sent.createdBy===claims.sub&&!sent.deletedAt);
  const record=isSender&&scope==="sent"?sent:isRecipient?received:isSender?sent:null;
  const senderView=record===sent;
  if(!record)throw new Error("الإجراء غير موجود في قائمتك أو لم تعد تملك صلاحية إدارته.");
  const invoiceId=id(record.invoiceId),invoice=await adminRead("documents/"+invoiceId);
  if(!invoice||invoice.type!=="invoice")throw new Error("الفاتورة المرتبطة بالإجراء غير موجودة.");
  const assigneeUid=id(record.assigneeUid),active=invoice.status==="assigned"&&invoice.assignedTo===assigneeUid&&invoice.assignmentId===assignmentId;
  const nowManage=Date.now(),actorName=txt(profile.fullName||profile.username||profile.email||claims.sub,120);
  const audit=(actionName,extra={})=>({action:actionName,documentId:invoiceId,assignmentId,uid:claims.sub,createdAt:nowManage,...extra});
  if(mode==="archive"||mode==="restore"){
   const path=(senderView?"sentAssignments/":"assignments/")+claims.sub+"/"+assignmentId;
   const updates={};
   if(mode==="archive"){
    updates[path+"/archivedAt"]=nowManage;updates[path+"/archivedBy"]=claims.sub;
   }else{
    updates[path+"/archivedAt"]=null;updates[path+"/archivedBy"]=null;
   }
   updates["audit/"+uid("AUD")]=audit(mode==="archive"?"archive_invoice_assignment":"restore_invoice_assignment");
   await adminPatch(updates);
   return {success:true,assignmentId,archived:mode==="archive"};
  }
  if(mode==="update"){
   if(senderView){
    if(!active&&!["draft","returned_to_creator"].includes(invoice.status))throw new Error("يمكن تعديل التحويل الصادر فقط أثناء تنفيذه أو بعد عودته إليك.");
   }else if(!isRecipient||!active)throw new Error("لا يمكنك تعديل إجراء لم يعد في عهدتك.");
   const header=body.invoice&&typeof body.invoice==="object"&&!Array.isArray(body.invoice)?body.invoice:{},saved={...invoice};
   for(const key of ["invoiceType","date","number","partyId","partyName","partyTaxNumber","currency","taxCode","taxType","projectCode"])if(Object.prototype.hasOwnProperty.call(header,key))saved[key]=txt(header[key]||"",key==="partyName"?180:key==="partyTaxNumber"?32:key==="number"?120:key==="date"?10:key==="currency"?3:120);
   for(const key of ["taxRate","taxAmount","discount"])if(Object.prototype.hasOwnProperty.call(header,key))saved[key]=header[key]===""?"":num(header[key]||0);
   if(!["purchase","sales"].includes(saved.invoiceType))throw new Error("نوع الفاتورة غير صحيح.");
   saved.taxCode=saved.invoiceType==="sales"?"VAT-OUT-14":"VAT-IN-14";saved.taxType=saved.invoiceType==="sales"?"vat_output":"vat_input";saved.taxRate=14;
   if(Object.prototype.hasOwnProperty.call(header,"otherTaxes"))saved.otherTaxes=normalizeInvoiceOtherTaxes(header.otherTaxes);
   if(Array.isArray(body.lines)){
    if(body.lines.length>100)throw new Error("لا يمكن أن تتجاوز الفاتورة 100 بند.");
    saved.lines=body.lines.map((source,index)=>{
     if(!source||typeof source!=="object"||Array.isArray(source))throw new Error("بيانات البند "+(index+1)+" غير صحيحة.");
     const line={...(invoice.lines&&invoice.lines[index]||{}),...source};
     for(const key of ["description","kind","unit","itemCode","groupCode","warehouseCode","itemType","accountCode","incomeAccountCode","costCenterId"])if(line[key]!==undefined)line[key]=txt(line[key]||"",key==="description"?250:120);
     for(const key of ["quantity","unitPrice","discount"])if(line[key]!==undefined&&line[key]!==""&&line[key]!==null)line[key]=num(line[key]);
     return line;
    });
   }
   const instruction=txt(body.instruction===undefined?record.instruction:body.instruction,700);
   saved.assignmentInstruction=instruction;saved.updatedAt=nowManage;
   try{const totals=invoiceTotals(saved);saved.totals=totals;saved.netTotal=totals.net;saved.total=totals.total;}catch(error){saved.assignmentEditWarning=String(error.message||error).slice(0,300);}
   const updates={};
   updates["documents/"+invoiceId]=saved;
   updates["assignments/"+assigneeUid+"/"+assignmentId+"/instruction"]=instruction;
   if(record.createdBy)updates["sentAssignments/"+record.createdBy+"/"+assignmentId+"/instruction"]=instruction;
   updates["audit/"+uid("AUD")]=audit("edit_invoice_assignment",{instruction});
   const taskUpdate={};if(record.taskId){taskUpdate[assigneeUid+"/"+record.taskId+"/description"]=instruction;}
   try{if(Object.keys(taskUpdate).length)await patchExternalBranch("tasks",taskUpdate);await adminPatch(updates);}
   catch(error){throw error;}
   return {success:true,assignmentId,invoiceId,instruction,status:saved.status};
  }
  if(mode==="reassign"){
   if(!senderView)throw new Error("إعادة التحويل من قائمة التحويلات الصادرة متاحة لصاحب التحويل.");
   if(!active&&!["draft","returned_to_creator"].includes(invoice.status))throw new Error("لا يمكن إعادة تحويل الفاتورة في حالتها الحالية.");
   const nextUid=id(body.nextAssigneeUid),nextUser=adminReadRoot?await adminReadRoot("users/"+nextUid):null;
   if(!nextUid||nextUid===claims.sub||nextUid===assigneeUid)throw new Error("اختر مستخدمًا نشطًا مختلفًا عنك وعن المستلم الحالي.");
   if(!nextUser||!["active","نشط","مفعل","enabled"].includes(String(nextUser.status||"").toLowerCase()))throw new Error("المستخدم الجديد غير موجود أو غير نشط.");
   const nextName=txt(nextUser.fullName||nextUser.username||nextUser.email||nextUid,120),instruction=txt(body.instruction||record.instruction||"استكمال ومراجعة بيانات الفاتورة",700),nextId=uid("ASN"),nextTaskId=uid("FIN-TASK");
   const saved={...invoice};
   const header=body.invoice&&typeof body.invoice==="object"&&!Array.isArray(body.invoice)?body.invoice:{};
   for(const key of ["invoiceType","date","number","partyId","partyName","partyTaxNumber","currency","taxCode","taxType","projectCode"])if(Object.prototype.hasOwnProperty.call(header,key))saved[key]=txt(header[key]||"",key==="partyName"?180:key==="partyTaxNumber"?32:key==="number"?120:key==="date"?10:key==="currency"?3:120);
   for(const key of ["taxRate","taxAmount","discount"])if(Object.prototype.hasOwnProperty.call(header,key))saved[key]=header[key]===""?"":num(header[key]||0);
   saved.taxCode=saved.invoiceType==="sales"?"VAT-OUT-14":"VAT-IN-14";saved.taxType=saved.invoiceType==="sales"?"vat_output":"vat_input";saved.taxRate=14;
   if(Object.prototype.hasOwnProperty.call(header,"otherTaxes"))saved.otherTaxes=normalizeInvoiceOtherTaxes(header.otherTaxes);
   if(Array.isArray(body.lines))saved.lines=body.lines.slice(0,100).map((line,index)=>{if(!line||typeof line!=="object"||Array.isArray(line))throw new Error("بيانات البند "+(index+1)+" غير صحيحة.");return {...(invoice.lines&&invoice.lines[index]||{}),...line};});
   const item={id:nextId,invoiceId,assigneeUid:nextUid,assigneeName:nextName,createdBy:claims.sub,createdByName:actorName,instruction,status:"open",taskId:nextTaskId,createdAt:nowManage,invoiceNumber:saved.number||"",invoiceType:saved.invoiceType||"purchase",partyName:saved.partyName||"",date:saved.date||"",rootAssignmentId:record.rootAssignmentId||assignmentId,parentAssignmentId:assignmentId,rootSenderUid:record.rootSenderUid||invoice.createdBy};
   const task={id:nextTaskId,title:"فاتورة محولة إليك: "+(saved.number||invoiceId),description:instruction,status:"open",createdAt:nowManage,createdBy:claims.sub,createdByName:actorName,kind:"financialAssignment",financialAssignmentId:nextId,sourceInvoiceId:invoiceId,assigneeUid:nextUid};
   const notification={id:nextId,type:"financialAssignment",recipientUid:nextUid,assignmentId:nextId,invoiceId,senderUid:claims.sub,senderName:actorName,title:"فاتورة محولة إليك",description:instruction,createdAt:nowManage,read:false};
   saved.assignmentChain=(saved.assignmentChain||[]).concat([{assignmentId:nextId,fromUid:claims.sub,fromName:actorName,toUid:nextUid,toName:nextName,at:nowManage,instruction}]);
   saved.assignmentId=nextId;saved.assignmentSenderUid=claims.sub;saved.assignedTo=nextUid;saved.assignedAt=nowManage;saved.assignmentInstruction=instruction;saved.lastAssignedTo=null;saved.returnedTaskId=null;saved.status="assigned";saved.updatedAt=nowManage;
   const updates={};
   updates["documents/"+invoiceId]=saved;
   if(active){
    updates["assignments/"+assigneeUid+"/"+assignmentId+"/status"]="forwarded";
    updates["assignments/"+assigneeUid+"/"+assignmentId+"/completedAt"]=nowManage;
    updates["assignments/"+assigneeUid+"/"+assignmentId+"/decision"]="reassigned_by_sender";
    const previousSent={...record,status:"forwarded",forwardedToUid:nextUid,forwardedToName:nextName,completedAt:nowManage,decision:"reassigned_by_sender",latestAssignmentId:nextId};
    updates["assignments/"+assigneeUid+"/"+assignmentId+"/forwardedToUid"]=nextUid;
    updates["sentAssignments/"+claims.sub+"/"+assignmentId]=previousSent;
   }else{
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/status"]="reassigned";
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/completedAt"]=nowManage;
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/decision"]="reassigned_by_sender";
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/latestAssignmentId"]=nextId;
   }
   updates["assignments/"+nextUid+"/"+nextId]=item;
   updates["sentAssignments/"+claims.sub+"/"+nextId]=item;
   const rootUid=record.rootSenderUid||invoice.createdBy,rootAssignmentId=record.rootAssignmentId||assignmentId;
   if(rootUid&&rootUid!==claims.sub){
    updates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/status"]="forwarded";
    updates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/forwardedToUid"]=nextUid;
    updates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/forwardedToName"]=nextName;
    updates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/latestAssignmentId"]=nextId;
   }
   updates["audit/"+uid("AUD")]=audit("reassign_invoice_assignment",{nextAssignmentId:nextId,previousAssigneeUid:assigneeUid,nextAssigneeUid:nextUid});
   const taskUpdates={};if(active&&record.taskId){taskUpdates[assigneeUid+"/"+record.taskId+"/status"]="completed";taskUpdates[assigneeUid+"/"+record.taskId+"/completedAt"]=nowManage;}taskUpdates[nextUid+"/"+nextTaskId]=task;
   const notificationUpdates={[nextUid+"/"+nextId]:notification};
   let tasksSaved=false,notificationsSaved=false;
   try{
    await patchExternalBranch("tasks",taskUpdates);tasksSaved=true;
    await patchExternalBranch("cashCustodyNotifications",notificationUpdates);notificationsSaved=true;
    await adminPatch(updates);
   }catch(error){
    const rollback=[];
    if(notificationsSaved)try{await removeExternalBranch("cashCustodyNotifications",[nextUid+"/"+nextId]);}catch(e){rollback.push(String(e.message||e));}
    if(tasksSaved){const restore={};if(active&&record.taskId)restore[assigneeUid+"/"+record.taskId+"/status"]="open";restore[nextUid+"/"+nextTaskId]=null;try{await patchExternalBranch("tasks",restore);}catch(e){rollback.push(String(e.message||e));}}
    if(rollback.length)throw new Error("تعذر إعادة تحويل الإجراء، وفشل التراجع عن بعض المهام أو الإشعارات: "+rollback.join("؛ ")+". السبب الأصلي: "+String(error.message||error));
    throw error;
   }
   return {success:true,id:invoiceId,assignmentId:nextId,previousAssignmentId:assignmentId,status:"assigned",nextAssigneeUid:nextUid};
  }
  if(mode==="delete"){
   const updates={},taskUpdates={},notificationUpdates={};
   if(senderView){
    if(active){
     updates["documents/"+invoiceId+"/status"]="returned_to_creator";
     updates["documents/"+invoiceId+"/lastAssignedTo"]=claims.sub;
     for(const key of ["assignedTo","assignmentId","assignmentSenderUid","assignedAt","assignmentInstruction"])updates["documents/"+invoiceId+"/"+key]=null;
     updates["assignments/"+assigneeUid+"/"+assignmentId+"/status"]="cancelled";
     updates["assignments/"+assigneeUid+"/"+assignmentId+"/completedAt"]=nowManage;
     updates["assignments/"+assigneeUid+"/"+assignmentId+"/decision"]="cancelled_by_sender";
     if(record.taskId){taskUpdates[assigneeUid+"/"+record.taskId+"/status"]="completed";taskUpdates[assigneeUid+"/"+record.taskId+"/completedAt"]=nowManage;}
    }
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/status"]="cancelled";
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/deletedAt"]=nowManage;
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/deletedBy"]=claims.sub;
    updates["sentAssignments/"+claims.sub+"/"+assignmentId+"/deleteReason"]=txt(body.reason||"حذف التحويل من قائمة المرسل",300);
   }else{
    if(!isRecipient||!active)throw new Error("لا يمكنك إزالة إجراء لم يعد في عهدتك.");
    const ownerUid=id(record.createdBy),ownerName=txt(record.createdByName||ownerUid,120),returnedTaskId=uid("FIN-TASK");
    updates["documents/"+invoiceId+"/status"]="returned_to_creator";
    updates["documents/"+invoiceId+"/lastAssignedTo"]=ownerUid;
    updates["documents/"+invoiceId+"/assignedTo"]=null;
    updates["documents/"+invoiceId+"/assignmentId"]=null;
    updates["documents/"+invoiceId+"/assignmentSenderUid"]=null;
    updates["documents/"+invoiceId+"/assignedAt"]=null;
    updates["documents/"+invoiceId+"/assignmentInstruction"]=null;
    updates["documents/"+invoiceId+"/returnedTaskId"]=returnedTaskId;
    updates["documents/"+invoiceId+"/updatedAt"]=nowManage;
    updates["assignments/"+claims.sub+"/"+assignmentId+"/status"]="returned_to_creator";
    updates["assignments/"+claims.sub+"/"+assignmentId+"/completedAt"]=nowManage;
    updates["assignments/"+claims.sub+"/"+assignmentId+"/decision"]="returned_by_recipient";
    updates["sentAssignments/"+ownerUid+"/"+assignmentId+"/status"]="returned_to_creator";
    updates["sentAssignments/"+ownerUid+"/"+assignmentId+"/completedAt"]=nowManage;
    updates["sentAssignments/"+ownerUid+"/"+assignmentId+"/decision"]="returned_by_recipient";
    const returnedTask={id:returnedTaskId,title:"استكمال ومراجعة فاتورة "+(invoice.number||invoiceId),description:"عاد المستند من "+actorName+" لاستكمال البيانات قبل إرساله للمراجعة.",status:"open",createdAt:nowManage,createdBy:claims.sub,createdByName:actorName,kind:"financialAssignmentReturned",financialAssignmentId:assignmentId,sourceInvoiceId:invoiceId,assigneeUid:ownerUid};
    taskUpdates[claims.sub+"/"+record.taskId+"/status"]="completed";
    taskUpdates[claims.sub+"/"+record.taskId+"/completedAt"]=nowManage;
    taskUpdates[ownerUid+"/"+returnedTaskId]=returnedTask;
    notificationUpdates[ownerUid+"/"+returnedTaskId]={id:returnedTaskId,type:"financialAssignmentReturned",recipientUid:ownerUid,assignmentId,invoiceId,senderUid:claims.sub,senderName:actorName,title:"عاد المستند لاستكماله",description:"الفاتورة "+(invoice.number||invoiceId)+" عادت إليك ويمكنك مراجعتها أو إعادة تحويلها.",createdAt:nowManage,read:false};
    updates["audit/"+uid("AUD")]=audit("return_invoice_assignment_by_recipient",{ownerUid,reason:txt(body.reason||"إزالة الإجراء من قائمة المستلم",300)});
   }
   if(senderView){
    updates["audit/"+uid("AUD")]=audit("delete_invoice_assignment_by_sender",{assigneeUid,reason:txt(body.reason||"حذف التحويل من قائمة المرسل",300)});
   }
   let tasksSaved=false,notificationsSaved=false;
   try{
    if(Object.keys(taskUpdates).length){await patchExternalBranch("tasks",taskUpdates);tasksSaved=true;}
    if(Object.keys(notificationUpdates).length){await patchExternalBranch("cashCustodyNotifications",notificationUpdates);notificationsSaved=true;}
    await adminPatch(updates);
   }catch(error){
    if(notificationsSaved)try{await removeExternalBranch("cashCustodyNotifications",Object.keys(notificationUpdates));}catch(rollbackError){}
    if(tasksSaved)try{await patchExternalBranch("tasks",{});}catch(rollbackError){}
    throw error;
   }
   return {success:true,assignmentId,deleted:true,invoicePreserved:true,status:senderView?"cancelled":"returned_to_creator"};
  }
 }
 if(action==="completeInvoiceAssignment"){
   requireFinanceArea("assignments","edit");
   const assignmentId=id(body.assignmentId),assignment=await adminRead("assignments/"+claims.sub+"/"+assignmentId);
   if(!assignment||assignment.assigneeUid!==claims.sub||assignment.status!=="open")throw new Error("المهمة غير موجودة أو تم إغلاقها بالفعل.");
   const invoice=await adminRead("documents/"+id(assignment.invoiceId));
   if(!invoice||invoice.status!=="assigned"||invoice.assignedTo!==claims.sub||invoice.assignmentId!==assignmentId)throw new Error("الفاتورة لم تعد في عهدة هذا المستخدم.");
   const chart=(await adminRead("chartOfAccounts"))||{},items=(await adminRead("items"))||{},groups=(await adminRead("itemGroups"))||{},taxCodes=(await adminRead("taxCodes"))||{},warehouses=(await adminRead("warehouses"))||{};
   const editable=body.invoice&&typeof body.invoice==="object"&&!Array.isArray(body.invoice)?body.invoice:{};
   const savedInvoice={...invoice};
   for(const key of ["invoiceType","date","number","partyId","partyName","partyTaxNumber","currency","taxCode","taxType","projectCode"])if(Object.prototype.hasOwnProperty.call(editable,key))savedInvoice[key]=txt(editable[key]||"",key==="partyName"?180:key==="partyTaxNumber"?32:key==="number"?120:key==="date"?10:key==="currency"?3:120);
   for(const key of ["taxRate","taxAmount","discount"])if(Object.prototype.hasOwnProperty.call(editable,key))savedInvoice[key]=editable[key]===""?"":num(editable[key]||0);
   savedInvoice.taxCode=savedInvoice.invoiceType==="sales"?"VAT-OUT-14":"VAT-IN-14";savedInvoice.taxType=savedInvoice.invoiceType==="sales"?"vat_output":"vat_input";savedInvoice.taxRate=14;
   if(Object.prototype.hasOwnProperty.call(editable,"otherTaxes"))savedInvoice.otherTaxes=normalizeInvoiceOtherTaxes(editable.otherTaxes);
   const sourceLines=Array.isArray(body.lines)?body.lines.slice(0,100):(invoice.lines||[]);
   const nextLines=sourceLines.map((source,index)=>{
    if(!source||typeof source!=="object"||Array.isArray(source))throw new Error("بيانات البند "+(index+1)+" غير صحيحة.");
    const line={...(invoice.lines&&invoice.lines[index]||{}),...source};
    for(const key of ["description","kind","unit","itemCode","groupCode","warehouseCode","itemType","accountCode","incomeAccountCode","costCenterId"])if(line[key]!==undefined)line[key]=txt(line[key]||"",key==="description"?250:120);
    for(const key of ["quantity","unitPrice","discount"])if(line[key]!==undefined&&line[key]!==""&&line[key]!==null)line[key]=num(line[key]);
    if(line.kind==="stock"&&line.itemCode&&items[line.itemCode]){
     const item=items[line.itemCode];line.groupCode=line.groupCode||item.groupCode||"";line.itemType=item.itemType||line.itemType||"stock";
    }
    return line;
   });
   savedInvoice.lines=nextLines;
   const nowCompleted=Date.now(),ownerUid=assignment.createdBy,rootSenderUid=assignment.rootSenderUid||invoice.createdBy,rootAssignmentId=assignment.rootAssignmentId||assignmentId,decision=body.decision==="submit_for_review"?"submit_for_review":"return_to_creator";
   let totals=savedInvoice.totals||{net:0,tax:0,total:Number(savedInvoice.total||0)};
   try{totals=invoiceTotals(savedInvoice);savedInvoice.totals=totals;savedInvoice.netTotal=totals.net;savedInvoice.total=totals.total;}
   catch(error){savedInvoice.errors=(savedInvoice.errors||[]).concat([String(error.message||error)]);}
   const reviewErrors=invoiceReviewErrors(savedInvoice,taxCodes,chart,items,warehouses);
   savedInvoice.errors=reviewErrors;savedInvoice.updatedAt=nowCompleted;savedInvoice.assignedTo=null;
   const financialUpdates={},taskUpdates={},notificationUpdates={};
   if(assignment.taskId){taskUpdates[claims.sub+"/"+assignment.taskId+"/status"]="completed";taskUpdates[claims.sub+"/"+assignment.taskId+"/completedAt"]=nowCompleted;}
   let ownerTaskId="",reviewers=[],pushNotifications=[];
   if(decision==="return_to_creator"){
    ownerTaskId=uid("FIN-TASK");savedInvoice.status="returned_to_creator";savedInvoice.lastAssignedTo=ownerUid;savedInvoice.returnedTaskId=ownerTaskId;
    const actorName=txt(profile.fullName||profile.username||profile.email,120);
    const returnedTask={id:ownerTaskId,title:"استكمال ومراجعة فاتورة "+(savedInvoice.number||savedInvoice.id),description:"عاد المستند من "+actorName+" لاستكمال البيانات قبل إرساله للمراجعة.",status:"open",createdAt:nowCompleted,createdBy:claims.sub,createdByName:actorName,kind:"financialAssignmentReturned",financialAssignmentId:assignmentId,sourceInvoiceId:invoice.id,assigneeUid:ownerUid};
    taskUpdates[ownerUid+"/"+ownerTaskId]=returnedTask;
    notificationUpdates[ownerUid+"/"+ownerTaskId]={id:ownerTaskId,type:"financialAssignmentReturned",recipientUid:ownerUid,assignmentId,invoiceId:invoice.id,senderUid:claims.sub,senderName:actorName,title:"عاد المستند لاستكماله",description:"الفاتورة "+(savedInvoice.number||invoice.id)+" عادت إليك ويمكنك مراجعتها أو تحويلها لمستخدم آخر أو إرسالها للمراجعة.",createdAt:nowCompleted,read:false};
    financialUpdates["sentAssignments/"+ownerUid+"/"+assignmentId+"/status"]="returned_to_creator";
    financialUpdates["sentAssignments/"+ownerUid+"/"+assignmentId+"/completedAt"]=nowCompleted;
    financialUpdates["sentAssignments/"+ownerUid+"/"+assignmentId+"/decision"]="returned_to_sender";
    pushNotifications.push({recipientUid:ownerUid,eventType:"financialAssignmentReturned",eventId:invoice.id,content:{title:"عاد المستند لاستكماله",body:"الفاتورة "+(savedInvoice.number||invoice.id)+" عادت إليك."}});
   }else{
    const fingerprint=savedInvoice.partyId&&savedInvoice.number&&savedInvoice.date?await sha([savedInvoice.invoiceType,savedInvoice.partyId,savedInvoice.number,savedInvoice.date,Number(totals.total||0).toFixed(2)].join("|").toLowerCase()):"";
    const duplicateMatch=fingerprint?await resolveInvoiceFingerprintDuplicate(fingerprint,invoice.id):{documentId:"",stale:false};
    savedInvoice.fingerprint=fingerprint;savedInvoice.duplicateOf=duplicateMatch.documentId;
    if(duplicateMatch.stale&&fingerprint)financialUpdates["documentFingerprints/"+fingerprint]=null;
    savedInvoice.warnings=savedInvoice.duplicateOf?["مستند مشابه مسجل سابقًا: "+savedInvoice.duplicateOf]:[];
    savedInvoice.status=savedInvoice.duplicateOf?"duplicate_review":"pending_review";
    savedInvoice.submittedForReviewAt=nowCompleted;savedInvoice.submittedForReviewBy=claims.sub;
    savedInvoice.lastAssignedTo=null;savedInvoice.returnedTaskId=null;
    const allUsers=adminReadRoot?(await adminReadRoot("users"))||{}:{};
    reviewers=Object.entries(allUsers).filter(([reviewerUid,user])=>user&&reviewerUid!==claims.sub&&["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase())&&hasPermission(user,"financial_review","view")&&hasPermission(user,"financial_review","approve")).map(([reviewerUid,user])=>({uid:reviewerUid,user}));
    for(const reviewer of reviewers){
     const notificationId=uid("FIN-REV"),notification={id:notificationId,type:"financialReviewRequired",recipientUid:reviewer.uid,assignmentId,invoiceId:invoice.id,senderUid:claims.sub,senderName:txt(profile.fullName||profile.username||profile.email,120),title:"فاتورة جديدة بانتظار المراجعة",description:"الفاتورة "+(savedInvoice.number||invoice.id)+" — "+(savedInvoice.partyName||"")+" — مطلوب استكمال البيانات والمراجعة.",createdAt:nowCompleted,read:false};
     notificationUpdates[reviewer.uid+"/"+notificationId]=notification;
     pushNotifications.push({recipientUid:reviewer.uid,eventType:"financialReviewRequired",eventId:invoice.id,dispatchPrefix:"finance:review:"+invoice.id,content:{title:notification.title,body:notification.description}});
    }
    financialUpdates["sentAssignments/"+ownerUid+"/"+assignmentId+"/status"]="sent_for_review";
    financialUpdates["sentAssignments/"+ownerUid+"/"+assignmentId+"/completedAt"]=nowCompleted;
    financialUpdates["sentAssignments/"+ownerUid+"/"+assignmentId+"/completedBy"]=claims.sub;
    financialUpdates["sentAssignments/"+ownerUid+"/"+assignmentId+"/decision"]="submit_for_review";
    if(rootSenderUid&&rootSenderUid!==ownerUid){financialUpdates["sentAssignments/"+rootSenderUid+"/"+rootAssignmentId+"/status"]="sent_for_review";financialUpdates["sentAssignments/"+rootSenderUid+"/"+rootAssignmentId+"/decision"]="submit_for_review";financialUpdates["sentAssignments/"+rootSenderUid+"/"+rootAssignmentId+"/completedAt"]=nowCompleted;}
    financialUpdates["reviewQueue/"+invoice.id]=reviewRecord(savedInvoice);
   }
   financialUpdates["documents/"+invoice.id]=savedInvoice;
   financialUpdates["assignments/"+claims.sub+"/"+assignmentId+"/status"]="completed";
   financialUpdates["assignments/"+claims.sub+"/"+assignmentId+"/completedAt"]=nowCompleted;
   financialUpdates["assignments/"+claims.sub+"/"+assignmentId+"/completedBy"]=claims.sub;
   financialUpdates["assignments/"+claims.sub+"/"+assignmentId+"/decision"]=decision;
   financialUpdates["audit/"+uid("AUD")]={action:decision==="submit_for_review"?"complete_assignment_submit_for_review":"complete_invoice_assignment",documentId:invoice.id,assignmentId,uid:claims.sub,createdAt:nowCompleted};
   if(decision!=="submit_for_review")financialUpdates["reviewQueue/"+invoice.id]=null;
   let tasksSaved=false,notificationsSaved=false;
   try{
    if(Object.keys(taskUpdates).length){await patchExternalBranch("tasks",taskUpdates);tasksSaved=true;}
    if(Object.keys(notificationUpdates).length){await patchExternalBranch("cashCustodyNotifications",notificationUpdates);notificationsSaved=true;}
    await adminPatch(financialUpdates);
   }catch(error){
    const rollbackErrors=[];
    if(notificationsSaved)try{await removeExternalBranch("cashCustodyNotifications",Object.keys(notificationUpdates));}catch(rollbackError){rollbackErrors.push(String(rollbackError.message||rollbackError));}
    if(tasksSaved){const rollback={};if(assignment.taskId)rollback[claims.sub+"/"+assignment.taskId+"/status"]="open";if(ownerTaskId)rollback[ownerUid+"/"+ownerTaskId]=null;try{await patchExternalBranch("tasks",rollback);}catch(rollbackError){rollbackErrors.push(String(rollbackError.message||rollbackError));}}
    if(rollbackErrors.length)throw new Error("تعذر إكمال الإجراء، وفشل التراجع عن بعض المهام أو الإشعارات: "+rollbackErrors.join("؛ ")+". السبب الأصلي: "+String(error.message||error));
    throw error;
   }
   if(decision==="submit_for_review")return {success:true,id:invoice.id,assignmentId,status:savedInvoice.status,errors:reviewErrors,reviewersNotified:reviewers.length,pushNotifications};
   return {success:true,id:invoice.id,assignmentId,status:"returned_to_creator",pushNotifications};
  }
if(action==="forwardInvoiceAssignment"){
   requireFinanceArea("assignments","edit");
   const assignmentId=id(body.assignmentId),assignment=await adminRead("assignments/"+claims.sub+"/"+assignmentId);
   if(!assignment||assignment.assigneeUid!==claims.sub||assignment.status!=="open")throw new Error("المهمة غير موجودة أو تم إغلاقها بالفعل.");
   const invoice=await adminRead("documents/"+id(assignment.invoiceId));
   if(!invoice||invoice.type!=="invoice"||invoice.status!=="assigned"||invoice.assignedTo!==claims.sub||invoice.assignmentId!==assignmentId)throw new Error("الفاتورة لم تعد في عهدتك للتحويل.");
   const nextUid=id(body.nextAssigneeUid),nextUser=adminReadRoot?await adminReadRoot("users/"+nextUid):null;
   if(nextUid===claims.sub||nextUid===assignment.createdBy)throw new Error("اختر مستخدمًا آخر غير حسابك وغير المستخدم الذي أحال إليك الفاتورة.");
   if(!nextUser||!["active","نشط","مفعل","enabled"].includes(String(nextUser.status||"").toLowerCase()))throw new Error("المستخدم الجديد غير موجود أو غير نشط.");
   const nextName=txt(nextUser.fullName||nextUser.username||nextUser.email||nextUid,120),instruction=txt(body.instruction||"استكمال ومراجعة بيانات الفاتورة",700),nowForward=Date.now(),nextId=uid("ASN"),nextTaskId=uid("FIN-TASK");
   const header=body.invoice&&typeof body.invoice==="object"&&!Array.isArray(body.invoice)?body.invoice:{};
   const saved={...invoice};
   for(const key of ["invoiceType","date","number","partyId","partyName","partyTaxNumber","currency","taxCode","taxType","projectCode"])if(Object.prototype.hasOwnProperty.call(header,key))saved[key]=txt(header[key]||"",key==="partyName"?180:key==="partyTaxNumber"?32:key==="number"?120:key==="date"?10:key==="currency"?3:120);
   for(const key of ["taxRate","taxAmount","discount"])if(Object.prototype.hasOwnProperty.call(header,key))saved[key]=header[key]===""?"":num(header[key]||0);
   saved.taxCode=saved.invoiceType==="sales"?"VAT-OUT-14":"VAT-IN-14";saved.taxType=saved.invoiceType==="sales"?"vat_output":"vat_input";saved.taxRate=14;
   if(Object.prototype.hasOwnProperty.call(header,"otherTaxes"))saved.otherTaxes=normalizeInvoiceOtherTaxes(header.otherTaxes);
   const sourceLines=Array.isArray(body.lines)?body.lines.slice(0,100):(invoice.lines||[]);
   saved.lines=sourceLines.map((line,index)=>{if(!line||typeof line!=="object"||Array.isArray(line))throw new Error("بيانات البند "+(index+1)+" غير صحيحة.");return {...(invoice.lines&&invoice.lines[index]||{}),...line};});
   const item={id:nextId,invoiceId:invoice.id,assigneeUid:nextUid,assigneeName:nextName,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),instruction,status:"open",taskId:nextTaskId,createdAt:nowForward,invoiceNumber:saved.number||"",invoiceType:saved.invoiceType||"purchase",partyName:saved.partyName||"",date:saved.date||"",rootAssignmentId:assignment.rootAssignmentId||assignment.id,parentAssignmentId:assignment.id,rootSenderUid:assignment.rootSenderUid||invoice.createdBy};
   const task={id:nextTaskId,title:"فاتورة محولة إليك: "+(saved.number||invoice.id),description:instruction,status:"open",createdAt:nowForward,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120),kind:"financialAssignment",financialAssignmentId:nextId,sourceInvoiceId:invoice.id,assigneeUid:nextUid};
   const notification={id:nextId,type:"financialAssignment",recipientUid:nextUid,assignmentId:nextId,invoiceId:invoice.id,senderUid:claims.sub,senderName:txt(profile.fullName||profile.username||profile.email,120),title:"فاتورة محولة إليك",description:instruction,createdAt:nowForward,read:false};
   saved.assignmentChain=(saved.assignmentChain||[]).concat([{assignmentId:nextId,fromUid:claims.sub,fromName:txt(profile.fullName||profile.username||profile.email,120),toUid:nextUid,toName:nextName,at:nowForward,instruction}]);
   saved.assignmentId=nextId;saved.assignmentSenderUid=claims.sub;saved.assignedTo=nextUid;saved.assignedAt=nowForward;saved.assignmentInstruction=instruction;saved.status="assigned";saved.updatedAt=nowForward;
   const financialUpdates={};
   financialUpdates["documents/"+invoice.id]=saved;
   financialUpdates["assignments/"+claims.sub+"/"+assignmentId+"/status"]="forwarded";
   financialUpdates["assignments/"+claims.sub+"/"+assignmentId+"/completedAt"]=nowForward;
   financialUpdates["assignments/"+claims.sub+"/"+assignmentId+"/decision"]="reassigned";
   financialUpdates["sentAssignments/"+claims.sub+"/"+assignmentId]={...assignment,status:"forwarded",forwardedToUid:nextUid,forwardedToName:nextName,completedAt:nowForward,decision:"reassigned"};
   financialUpdates["assignments/"+nextUid+"/"+nextId]=item;
   financialUpdates["sentAssignments/"+claims.sub+"/"+nextId]={...item};
   const rootUid=assignment.rootSenderUid||invoice.createdBy,rootAssignmentId=assignment.rootAssignmentId||assignmentId;
   if(rootUid&&rootUid!==claims.sub){
    financialUpdates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/status"]="forwarded";
    financialUpdates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/forwardedToUid"]=nextUid;
    financialUpdates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/forwardedToName"]=nextName;
    financialUpdates["sentAssignments/"+rootUid+"/"+rootAssignmentId+"/latestAssignmentId"]=nextId;
   }
   financialUpdates["audit/"+uid("AUD")]={action:"forward_invoice_assignment",documentId:invoice.id,fromAssignmentId:assignmentId,toAssignmentId:nextId,fromUid:claims.sub,toUid:nextUid,uid:claims.sub,createdAt:nowForward};
   const taskUpdates={};if(assignment.taskId){taskUpdates[claims.sub+"/"+assignment.taskId+"/status"]="completed";taskUpdates[claims.sub+"/"+assignment.taskId+"/completedAt"]=nowForward;}taskUpdates[nextUid+"/"+nextTaskId]=task;
   const notificationUpdates={[nextUid+"/"+nextId]:notification};
   let tasksSaved=false,notificationsSaved=false;
   try{
    await patchExternalBranch("tasks",taskUpdates);tasksSaved=true;
    await patchExternalBranch("cashCustodyNotifications",notificationUpdates);notificationsSaved=true;
    await adminPatch(financialUpdates);
   }catch(error){
    const rollback=[];
    if(notificationsSaved)try{await removeExternalBranch("cashCustodyNotifications",[nextUid+"/"+nextId]);}catch(e){rollback.push(String(e.message||e));}
    if(tasksSaved)try{await patchExternalBranch("tasks",{[claims.sub+"/"+assignment.taskId+"/status"]:"open",[nextUid+"/"+nextTaskId]:null});}catch(e){rollback.push(String(e.message||e));}
    if(rollback.length)throw new Error("تعذر إتمام إعادة التحويل، وفشل التراجع عن بعض المهام أو الإشعارات: "+rollback.join("؛ ")+". السبب الأصلي: "+String(error.message||error));
    throw error;
   }
   return {success:true,id:invoice.id,assignmentId,nextAssignmentId:nextId,status:"assigned",pushNotification:{recipientUid:nextUid,eventType:"financialAssignment",eventId:nextId,content:{title:"فاتورة محولة إليك",body:instruction}}};
  }
  if(action==="deleteInvoice"){
   const docId=id(body.id),previous=await adminRead("documents/"+docId);
   if(!previous||previous.type!=="invoice")throw new Error("الفاتورة المطلوب حذفها غير موجودة.");
   if(previous.status==="posted"||previous.journalId)throw new Error("لا يمكن حذف فاتورة مُرحّلة محاسبيًا. استخدم قيدًا عكسيًا بعد المراجعة.");
   let activeAssignment=null,assignedRecipient=false,assignedOwnerUid="";
   if(previous.status==="assigned"){
    assignedOwnerUid=id(previous.assignedTo||"");
    const isCurrentAssignee=Boolean(assignedOwnerUid&&assignedOwnerUid===claims.sub);
    const isSender=String(previous.assignmentSenderUid||previous.createdBy||"")===String(claims.sub);
    const canManageAssigned=!isCurrentAssignee&&(profile.role==="admin"||isSender);
    if(!isCurrentAssignee&&!canManageAssigned)throw new Error("حذف الفاتورة المحوّلة متاح للمستخدم الموجود في عهدته أو لمنشئ التحويل/مدير النظام بصلاحية حذف الفواتير.");
    if(isCurrentAssignee)requireFinanceArea("assignments","edit");
    else requireFinanceArea("invoices","delete");
    activeAssignment=previous.assignmentId&&assignedOwnerUid?await adminRead("assignments/"+assignedOwnerUid+"/"+id(previous.assignmentId)):null;
    if(isCurrentAssignee&&(!activeAssignment||activeAssignment.status!=="open"))throw new Error("مهمة التحويل لم تعد مفتوحة؛ لا يمكن حذف هذه الفاتورة من حساب المستلم.");
    assignedRecipient=true;
   }else requireFinanceArea("invoices","delete");
   const allowed=["draft","needs_correction","returned_to_creator","pending_review","duplicate_review","rejected","assigned","cancelled","canceled","deleted"];
   if(!allowed.includes(previous.status))throw new Error("لا يمكن حذف الفاتورة في حالتها الحالية.");
   const updates={};
   // Permanently remove the invoice and its review-queue record. Keep only the audit event.
   updates["documents/"+docId]=null;
   updates["reviewQueue/"+docId]=null;
   if(assignedRecipient){
    const assignmentId=id(previous.assignmentId||activeAssignment&&activeAssignment.id||"");
    const assignedUid=assignedOwnerUid||id(activeAssignment&&activeAssignment.assigneeUid||"");
    const senderUid=id(activeAssignment&&activeAssignment.createdBy||previous.assignmentSenderUid||previous.createdBy);
    const sentRecord=assignmentId&&senderUid?await adminRead("sentAssignments/"+senderUid+"/"+assignmentId):null;
    const taskId=id(activeAssignment&&activeAssignment.taskId||sentRecord&&sentRecord.taskId||"");
    if(assignmentId&&assignedUid){
     updates["assignments/"+assignedUid+"/"+assignmentId+"/status"]="cancelled";
     updates["assignments/"+assignedUid+"/"+assignmentId+"/completedAt"]=now;
     updates["assignments/"+assignedUid+"/"+assignmentId+"/decision"]="deleted_with_invoice";
    }
    if(assignmentId&&senderUid){
     updates["sentAssignments/"+senderUid+"/"+assignmentId+"/status"]="cancelled";
     updates["sentAssignments/"+senderUid+"/"+assignmentId+"/decision"]="deleted_with_invoice";
    }
    if(taskId&&assignedUid)await patchExternalBranch("tasks",{[assignedUid+"/"+taskId+"/status"]:"completed",[assignedUid+"/"+taskId+"/completedAt"]:now});
   }
   if(previous.fingerprint){
    const fingerprint=await adminRead("documentFingerprints/"+previous.fingerprint);
    if(fingerprint&&String(fingerprint.documentId||"")===docId)updates["documentFingerprints/"+previous.fingerprint]=null;
   }
   updates["audit/"+uid("AUD")]={action:"delete_invoice_permanently",documentId:docId,invoiceNumber:txt(previous.number||"",120),previousStatus:previous.status,attachmentCount:Object.keys(previous.attachments||{}).length,uid:claims.sub,createdAt:now};
   await adminPatch(updates);
   return {success:true,id:docId,deleted:true,status:"deleted",permanent:true,assignmentCancelled:assignedRecipient,assignmentOwnerUid:assignedOwnerUid,attachmentsToRemove:Object.values(previous.attachments||{})};
  }
  if(action==="submitInvoice"){
   if(!["purchase","sales"].includes(body.type))throw new Error("حدد هل الفاتورة مشتريات من مورد أم مبيعات لعميل.");
   const inv={...body,id:id(body.id||uid("INV")),type:"invoice",invoiceType:body.type,date:txt(body.date||"",10),dueDate:txt(body.dueDate||"",10),number:txt(body.number||"",120),partyId:txt(body.partyId||"",120),partyName:txt(body.partyName||"",180),currency:txt(body.currency||"EGP",3),lines:Array.isArray(body.lines)?body.lines.slice(0,100):[],createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120)},errors=[];
   if(inv.dueDate){try{inv.dueDate=date(inv.dueDate);}catch(_){errors.push("تاريخ الاستحقاق غير صحيح.");inv.dueDate="";}}
   let previous=null;
   if(body.id){
    previous=await adminRead("documents/"+inv.id);requireFinanceArea("invoices","edit");
    if(!previous||previous.type!=="invoice"||!["needs_correction","draft","returned_to_creator"].includes(previous.status))throw new Error("لا يمكن تعديل هذه الفاتورة: يجب أن تكون مسودة أو معادة للتصحيح وغير معتمدة.");
    inv.createdAt=previous.createdAt||inv.createdAt;inv.createdBy=previous.createdBy||inv.createdBy;inv.createdByName=previous.createdByName||inv.createdByName||"";
    for(const field of ["attachments","attachmentUploadStatus","attachmentFileName","attachmentUploadError","returnedTaskId","assignmentId","assignmentSenderUid","assignmentChain","lastAssignedTo"])if(previous[field]!==undefined)inv[field]=previous[field];
   }else requireFinanceArea("invoices","add");
   await assertYearOpen(inv.date);
   const standardVatType=inv.invoiceType==="purchase"?"vat_input":"vat_output",requestedVatCode=txt(body.taxCode||"",32),standardVatCode=requestedVatCode||(inv.invoiceType==="purchase"?"VAT-IN-14":"VAT-OUT-14");
   const standardVat=await adminRead("taxCodes/"+standardVatCode);
   inv.taxCode=standardVatCode;inv.taxType=standardVatType;inv.taxRate=Number(standardVat&&standardVat.rate!==undefined?standardVat.rate:14);inv.otherTaxes=normalizeInvoiceOtherTaxes(body.otherTaxes);
   if(!standardVat||standardVat.active===false||standardVat.taxType!==standardVatType)errors.push("كود ضريبة القيمة المضافة المحدد غير موجود أو غير نشط أو لا يطابق نوع الفاتورة.");
   else if(standardVat.effectiveFrom&&inv.date&&inv.date<String(standardVat.effectiveFrom))errors.push("كود ضريبة القيمة المضافة المحدد غير سارٍ بتاريخ الفاتورة.");
   const invoiceNumberYear=(inv.date||"").slice(0,4)||String(new Date().getFullYear()),invoiceNumberType=inv.invoiceType==="sales"?"sales":"purchase",invoiceNumberPrefix=invoiceNumberType==="sales"?"S":"P",invoiceNumberCounterPath="counters/invoiceNumber/"+invoiceNumberType+"/"+invoiceNumberYear,invoiceNumberCounter=await adminRead(invoiceNumberCounterPath),lastInvoiceNumberSeq=Number(invoiceNumberCounter&&invoiceNumberCounter.last||0);
 let nextInvoiceNumberSeq=lastInvoiceNumberSeq;
 {const typedNumber=String(inv.number||"").trim(),numberMatch=new RegExp("^"+invoiceNumberPrefix+"-"+invoiceNumberYear+"-(\\d+)$").exec(typedNumber);
  if(!typedNumber){nextInvoiceNumberSeq=lastInvoiceNumberSeq+1;inv.number=invoiceNumberPrefix+"-"+invoiceNumberYear+"-"+String(nextInvoiceNumberSeq).padStart(4,"0");}
  else if(numberMatch&&Number(numberMatch[1])>lastInvoiceNumberSeq)nextInvoiceNumberSeq=Number(numberMatch[1]);}
 inv.invoiceNumberSeq=nextInvoiceNumberSeq;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(inv.date)||!Number.isFinite(Date.parse(inv.date+"T00:00:00Z")))errors.push("تاريخ الفاتورة مطلوب أو غير صحيح.");
   if(inv.currency!=="EGP")errors.push("لا يمكن اعتماد فاتورة بعملة أجنبية قبل تفعيل أسعار الصرف وإعادة تقييم أرصدة العملات.");
   if(!inv.partyId)errors.push("اختيار العميل أو المورد مطلوب");
   else{
    const expectedPartyType=inv.invoiceType==="purchase"?"vendor":"customer",masterParty=await adminRead("parties/"+id(inv.partyId));
    const legacyParty=adminReadRoot?await adminReadRoot((expectedPartyType==="vendor"?"vendors/":"clients/")+id(inv.partyId)):null,oppositeParty=adminReadRoot?await adminReadRoot((expectedPartyType==="vendor"?"clients/":"vendors/")+id(inv.partyId)):null;
    const party=masterParty&&masterParty.partyType===expectedPartyType?masterParty:legacyParty;
    if(oppositeParty&&!legacyParty)errors.push("نوع الطرف المحدد لا يتوافق مع نوع الفاتورة.");
    else if(!party)errors.push("المورد أو العميل غير مسجل في البيانات الأساسية بالنوع الصحيح.");
    else{inv.partyName=txt(party.name||party.companyName||party.legalName||party.supplierName||party.vendorName||party.customerName||party.clientName||inv.partyName,180);inv.partyTaxNumber=party.taxNumber||party.taxRegistrationNumber||party.registrationNumber||party.registrationNo||party.vatNumber||party.taxId||inv.partyTaxNumber||"";}
   }
   const invoiceChart=(await adminRead("chartOfAccounts"))||{},invoiceItems=(await adminRead("items"))||{},invoiceCenters=(await adminRead("costCenters"))||{},invoiceWarehouses=(await adminRead("warehouses"))||{};
   const invoiceProjectCandidates=[inv.projectCode,...inv.lines.map(line=>line&&(line.projectCode||line.costCenterId)).filter(Boolean)].map(value=>String(value||"").trim()).filter(Boolean);
   let linkedProject=null,linkedProjectCode="";
   for(const candidate of Array.from(new Set(invoiceProjectCandidates))){
    const center=invoiceCenters[candidate],projectCode=String(center&&(center.projectCode|| (center.isProjectCenter?center.code:""))||candidate);
    const project=adminReadRoot?await adminReadRoot("projects/"+id(projectCode)):null;
    if(project){linkedProject=project;linkedProjectCode=id(projectCode);break;}
   }
   if(linkedProjectCode){
    inv.projectCode=linkedProjectCode;
    const projectPartyCodes=inv.invoiceType==="purchase"?(Array.isArray(linkedProject.vendorCodes)?linkedProject.vendorCodes:(linkedProject.vendorCode?[linkedProject.vendorCode]:[])):(Array.isArray(linkedProject.clientCodes)?linkedProject.clientCodes:(linkedProject.clientCode?[linkedProject.clientCode]:[]));
    if(projectPartyCodes.length&&!projectPartyCodes.map(String).includes(String(inv.partyId)))errors.push("العميل أو المورد المحدد غير مرتبط بالمشروع "+linkedProjectCode+". اختر طرفًا من الأطراف المرتبطة بالمشروع.");
    inv.lines=inv.lines.map(line=>{
     const lineCenter=String(line.costCenterId||"").trim(),center=invoiceCenters[lineCenter];
     const lineProject=String(line.projectCode||center&&(center.projectCode||(center.isProjectCenter?center.code:""))||"");
     return lineProject===linkedProjectCode||!lineProject?Object.assign({},line,{projectCode:linkedProjectCode,costCenterId:lineCenter||(Object.values(invoiceCenters||{}).find(center=>center&&String(center.projectCode||"")===linkedProjectCode)||{}).code||linkedProjectCode}):line;
    });
   }
   normalizeInvoiceStockExpenseLines(inv,invoiceChart);
   try{errors.push(...invoiceJournalOverrideErrors(inv,invoiceChart,invoiceCenters));}catch(error){errors.push(String(error.message||error));}
   inv.lines.forEach((line,index)=>{
    if(!txt(line.description,250))errors.push("وصف البند "+(index+1)+" مطلوب");
    if(!(Number(line.quantity)>0))errors.push("الكمية غير صحيحة في البند "+(index+1));
    if(!["stock","service"].includes(line.kind))errors.push("حدد طبيعة البند "+(index+1)+" هل هو مخزني أم مصروف/خدمة");
    if(line.kind==="stock"){
     if(!line.itemCode||!invoiceItems[line.itemCode]||invoiceItems[line.itemCode].active===false)errors.push("حدد الصنف المخزني الصحيح في البند "+(index+1));
     line.warehouseCode=id(line.warehouseCode||"default");
     const warehouse=line.warehouseCode==="default"?{active:true}:invoiceWarehouses[line.warehouseCode];
     if(!warehouse||warehouse.active===false)errors.push("كود المخزن "+line.warehouseCode+" غير موجود أو غير نشط في دليل المخازن في البند "+(index+1));
    }
    if(line.kind==="service"){const override=invoiceJournalOverrideRow(inv,"invoiceLine:"+index),code=txt(override&&override.accountCode||(inv.invoiceType==="purchase"?(line.accountCode||""):(line.incomeAccountCode||"")),32),account=invoiceChart[code];if(!account||account.isGroup||account.active===false)errors.push("حدد حسابًا مرحّلًا ونشطًا للبند "+(index+1));}
   });
   let totals={net:0,tax:0,total:0};try{totals=invoiceTotals(inv);}catch(error){errors.push(String(error.message||error));}
   const fingerprint=inv.partyId&&inv.number&&inv.date&&/^\d{4}-\d{2}-\d{2}$/.test(inv.date)?await sha([inv.invoiceType,inv.partyId,inv.number,inv.date,Number(totals.total||0).toFixed(2)].join("|").toLowerCase()):"";
   const duplicateMatch=fingerprint?await resolveInvoiceFingerprintDuplicate(fingerprint,inv.id):{documentId:"",stale:false};
   inv.totals=totals;inv.netTotal=totals.net;inv.total=totals.total;inv.errors=[...new Set(errors)];inv.fingerprint=fingerprint;
   inv.duplicateOf=duplicateMatch.documentId;
   inv.warnings=inv.duplicateOf?["مستند مشابه مسجل سابقًا: "+inv.duplicateOf]:[];
   inv.status=inv.duplicateOf?"duplicate_review":"pending_review";
   const updates={};if(duplicateMatch.stale&&fingerprint)updates["documentFingerprints/"+fingerprint]=null;if(nextInvoiceNumberSeq>0)updates[invoiceNumberCounterPath]={last:nextInvoiceNumberSeq,updatedAt:now,updatedBy:claims.sub};
 updates["documents/"+inv.id]=inv;updates["reviewQueue/"+inv.id]=reviewRecord(inv);
   updates["audit/"+uid("AUD")]={action:"submit_invoice",documentId:inv.id,status:inv.status,errors:inv.errors,uid:claims.sub,createdAt:now};
   const originalSender=previous&&(previous.assignmentSenderUid||previous.createdBy)||claims.sub;
   if(previous&&previous.assignmentId){
    updates["sentAssignments/"+id(originalSender)+"/"+id(previous.assignmentId)+"/status"]="sent_for_review";
    updates["sentAssignments/"+id(originalSender)+"/"+id(previous.assignmentId)+"/resubmittedAt"]=now;
    updates["sentAssignments/"+id(originalSender)+"/"+id(previous.assignmentId)+"/decision"]="creator_resubmitted";
   }
   await adminPatch(updates);
   let reviewPushNotifications=[],reviewersNotified=0;
   try{
    const allUsers=adminReadRoot?(await adminReadRoot("users"))||{}:{},notificationUpdates={};
    const reviewers=Object.entries(allUsers).filter(([reviewerUid,user])=>user&&reviewerUid!==claims.sub&&["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase())&&hasPermission(user,"financial_review","view")&&hasPermission(user,"financial_review","approve"));
    for(const [reviewerUid,user] of reviewers){
     const notificationId=uid("FIN-REV"),notification={id:notificationId,type:"financialReviewRequired",recipientUid:reviewerUid,assignmentId:previous&&previous.assignmentId||"",invoiceId:inv.id,senderUid:claims.sub,senderName:txt(profile.fullName||profile.username||profile.email,120),title:"فاتورة جديدة بانتظار المراجعة",description:"الفاتورة "+(inv.number||inv.id)+" — "+(inv.partyName||"")+(inv.errors.length?" — تحتاج إلى استكمال بيانات":" — مطلوب المراجعة والاعتماد."),createdAt:now,read:false};
     notificationUpdates[reviewerUid+"/"+notificationId]=notification;reviewPushNotifications.push({recipientUid:reviewerUid,eventType:"financialReviewRequired",eventId:inv.id,dispatchPrefix:"finance:review:"+inv.id,content:{title:notification.title,body:notification.description}});
    }
    if(Object.keys(notificationUpdates).length)await patchExternalBranch("cashCustodyNotifications",notificationUpdates);reviewersNotified=reviewers.length;
   }catch(notificationError){console.error("Invoice entered review queue, but reviewer notifications could not be saved:",String(notificationError&&notificationError.message||notificationError));reviewPushNotifications=[];}
   if(previous&&previous.returnedTaskId){try{const taskId=id(previous.returnedTaskId),taskUpdates={};taskUpdates[claims.sub+"/"+taskId+"/status"]="completed";taskUpdates[claims.sub+"/"+taskId+"/completedAt"]=now;taskUpdates[claims.sub+"/"+taskId+"/completedBy"]=claims.sub;await patchExternalBranch("tasks",taskUpdates);}catch(taskError){console.error("Invoice was submitted to review, but its return-task could not be closed:",String(taskError&&taskError.message||taskError));}}
   return {success:true,id:inv.id,status:inv.status,duplicateOf:inv.duplicateOf||"",errors:inv.errors,warnings:inv.warnings,totals,reviewersNotified,pushNotifications:reviewPushNotifications};
  }
if(action==="submitStockIssue"){
   if(body.sourceSalesJournalId){if(!hasFinanceArea("inventory","add")&&!hasFinanceArea("review","edit"))throw new Error("إنشاء قيد تكلفة المبيعات يتطلب صلاحية المخزن أو تعديل المراجعة.");}
   else requireFinanceArea("inventory","add");
   const scope=txt(body.scope||"project",20);
   if(!["project","internal"].includes(scope))throw new Error("حدد هل الصرف لمشروع أم صرف داخلي للشركة.");
   const issueDate=date(body.date||new Date(now).toISOString().slice(0,10)),warehouseItems=Array.isArray(body.lines)?body.lines.slice(0,100):[];await assertYearOpen(issueDate);
   if(!warehouseItems.length)throw new Error("أضف صنفًا واحدًا على الأقل في أمر الصرف المخزني.");
   if(warehouseItems.length>100)throw new Error("لا يمكن أن يتجاوز أمر الصرف 100 بند.");
   const [items,warehouses,balances,chart,centers,allDocuments,allMovements,allJournals]=await Promise.all([
    adminRead("items"),adminRead("warehouses"),adminRead("inventory/balances"),adminRead("chartOfAccounts"),adminRead("costCenters"),adminRead("documents"),adminRead("inventory/movements"),adminRead("journals")
   ]);
   const projectCode=scope==="project"?id(body.projectCode||""):"";
   let project=null;
   if(scope==="project"){
    if(!projectCode)throw new Error("اختر المشروع المرتبط بأمر الصرف.");
    project=adminReadRoot?await adminReadRoot("projects/"+projectCode):null;
    if(!project)throw new Error("المشروع المحدد غير موجود في قائمة المشروعات.");
    if(!centers[projectCode]){const projectCenter={code:projectCode,name:txt(project.name||project.projectName||projectCode,180),projectCode,isProjectCenter:true,active:true,createdAt:now,createdBy:claims.sub};await adminPatch({["costCenters/"+projectCode]:projectCenter});centers[projectCode]=projectCenter;}
   }
   const costCenterCode=scope==="project"?projectCode:(body.costCenterCode?id(body.costCenterCode):"");
   if(costCenterCode&&(!(centers||{})[costCenterCode]||(centers||{})[costCenterCode].active===false))throw new Error("مركز التكلفة المحدد غير موجود أو غير نشط.");
   const sourceSalesJournalRaw=txt(body.sourceSalesJournalId||"",120),sourceSalesJournalId=sourceSalesJournalRaw?id(sourceSalesJournalRaw):"";
   const expenseAccountCode=sourceSalesJournalId?"5100":scope==="project"?"5100":id(body.expenseAccountCode||"6100"),expenseAccount=(chart||{})[expenseAccountCode],inventoryAccount=(chart||{})["1300"];
   if(!expenseAccount||expenseAccount.isGroup||expenseAccount.active===false||expenseAccount.type!=="expense")throw new Error("حساب المصروف / تكلفة الصرف غير صالح أو غير نشط.");
   if(!inventoryAccount||inventoryAccount.isGroup||inventoryAccount.active===false||inventoryAccount.type!=="asset")throw new Error("حساب المخزون 1300 غير موجود أو غير صالح.");
   let sourceSalesJournal=null;
   if(sourceSalesJournalId){
    sourceSalesJournal=(await adminRead("documents/"+sourceSalesJournalId))||(await adminRead("journals/"+sourceSalesJournalId));
    if(!sourceSalesJournal||sourceSalesJournal.type!=="journal"||!["pending_review","posted"].includes(String(sourceSalesJournal.status||"")))throw new Error("قيد المبيعات المرتبط غير موجود أو غير متاح للمراجعة.");
    const customerSale=(sourceSalesJournal.lines||[]).some(line=>String(line.accountCode)==="1210"&&String(line.partyType||"")==="customer"&&Number(line.debit||0)>0);
    const revenueSale=(sourceSalesJournal.lines||[]).some(line=>{const account=(chart||{})[String(line.accountCode||"")];return account&&account.type==="revenue"&&Number(line.credit||0)>0;});
    if(!customerSale||!revenueSale)throw new Error("القيد المرتبط لا يحتوي على عميل تحليلي وإيراد مبيعات؛ لا يمكن إنشاء قيد تكلفة له.");
    const existingCogsLink=await resolveSalesJournalCogsLink(sourceSalesJournal,adminRead);
    if(existingCogsLink)throw new Error("تم إنشاء قيد تكلفة بضاعة مباعة مرتبط بقيد المبيعات هذا بالفعل: "+existingCogsLink+".");
    const sourceProjectCodes=(sourceSalesJournal.lines||[]).map(line=>String(line.projectCode||line.costCenterId||"")).filter(Boolean).map(code=>String(centers[code]&&(centers[code].projectCode||centers[code].code)||code));
    if(sourceProjectCodes.length&&scope==="project"&&!sourceProjectCodes.includes(projectCode))throw new Error("المشروع المحدد في أمر الصرف لا يطابق مركز التكلفة الموجود في قيد المبيعات.");
    if(sourceProjectCodes.length&&scope==="internal")throw new Error("قيد المبيعات مرتبط بمشروع؛ يجب أن يكون صرف تكلفة المبيعات على المشروع نفسه.");
   }
   const inventoryTrace=inventoryPurchaseTrace(allMovements||{},allDocuments||{},allJournals||{},balances||{}),normalized=[];
   for(let index=0;index<warehouseItems.length;index++){
    const input=warehouseItems[index]||{},itemCode=id(input.itemCode||""),warehouseCode=id(input.warehouseCode||"default"),quantity=num(input.quantity),item=(items||{})[itemCode];
    if(!item||item.active===false)throw new Error("الصنف رقم "+(index+1)+" غير موجود أو غير نشط.");
    if(quantity<=0)throw new Error("الكمية في بند الصرف رقم "+(index+1)+" يجب أن تكون أكبر من صفر.");
    if(warehouseCode!=="default"&&(!(warehouses||{})[warehouseCode]||(warehouses||{})[warehouseCode].active===false))throw new Error("المخزن "+warehouseCode+" غير موجود أو غير نشط.");
    const stock=(balances||{})[warehouseCode]&&balances[warehouseCode][itemCode]||{quantity:0,value:0,averageCost:0};
    const previous=normalized.filter(row=>row.itemCode===itemCode&&row.warehouseCode===warehouseCode),previousQty=previous.reduce((sum,row)=>sum+row.quantity,0);
    if(quantity+previousQty>Number(stock.quantity||0)+0.005)throw new Error("الكمية المطلوبة للصنف "+itemCode+" تتجاوز الرصيد المتاح في المخزن "+warehouseCode+". المتاح: "+Number(stock.quantity||0).toFixed(3));
    const defaultCost=Number(stock.averageCost||0),unitCost=input.unitCost===""||input.unitCost===null||input.unitCost===undefined?defaultCost:num(input.unitCost);
    if(!Number.isFinite(unitCost)||unitCost<0)throw new Error("تكلفة الوحدة غير صحيحة للصنف "+itemCode+".");
    const value=rnd(quantity*unitCost),previousValue=previous.reduce((sum,row)=>sum+row.value,0);
    if(value+previousValue>Number(stock.value||0)+0.01)throw new Error("تكلفة صرف الصنف "+itemCode+" أعلى من قيمة رصيده المتاح. راجع تكلفة الوحدة أو رصيد المخزن.");
    const supplierAllocations=allocateInventoryPurchaseLots(inventoryTrace.remainingLots[warehouseCode+"|"+itemCode]||[],quantity,value);
    normalized.push({itemCode,itemName:txt(item.name||item.description||itemCode,180),warehouseCode,quantity,unitCost,value,description:txt(input.description||item.name||itemCode,250),supplierAllocations});
   }
   const sourceCustomerLine=sourceSalesJournal&&(sourceSalesJournal.lines||[]).find(line=>String(line.accountCode)==="1210"&&String(line.partyType||"")==="customer"&&Number(line.debit||0)>0),sourceCustomerId=String(sourceCustomerLine&&sourceCustomerLine.partyId||""),sourceCustomerName=String(sourceCustomerLine&&(sourceCustomerLine.partyName||sourceCustomerLine.analyticPartyName)||"");
   const issueId=id(body.id||uid("STKISSUE")),journalNumber=journalNumberFor(issueDate,issueId),journalLines=[];
   normalized.forEach((row,index)=>{
    const common={itemCode:row.itemCode,warehouseCode:row.warehouseCode,quantity:row.quantity,unitCost:row.unitCost,stockIssueId:issueId,stockIssueLineIndex:index,projectCode,costCenterId:costCenterCode,sourceCustomerId,sourceCustomerName,supplierId:row.supplierAllocations[0]&&row.supplierAllocations[0].supplierId||"",supplierName:row.supplierAllocations[0]&&row.supplierAllocations[0].supplierName||"",sourcePurchaseInvoiceId:row.supplierAllocations[0]&&row.supplierAllocations[0].sourcePurchaseInvoiceId||"",sourcePurchaseInvoiceNumber:row.supplierAllocations[0]&&row.supplierAllocations[0].sourcePurchaseInvoiceNumber||"",stockLotAllocations:row.supplierAllocations};
    const sourceLabels=row.supplierAllocations.map(source=>source.traceStatus==="linked"?[source.supplierName||source.supplierId,"فاتورة "+(source.sourcePurchaseInvoiceNumber||source.sourcePurchaseInvoiceId),"قيد شراء "+(source.sourcePurchaseJournalNumber||source.sourcePurchaseJournalId)].filter(Boolean).join(" — "):"كمية من رصيد غير مرتبط بفاتورة شراء").join(" ؛ ");
    const issueDescription=txt([row.description||"صرف مخزني",sourceLabels].filter(Boolean).join(" | ").slice(0,490),500);
    journalLines.push({...common,accountCode:expenseAccountCode,debit:row.value,credit:0,description:issueDescription});
    journalLines.push({...common,accountCode:"1300",debit:0,credit:row.value,description:txt(("صرف مخزون — "+row.itemCode+" | "+sourceLabels).slice(0,490),500),stockIssueInventory:true});
   });
   const saveAsDraft=body.saveAsDraft===true&&!sourceSalesJournalId;
   const journal={id:issueId,number:journalNumber,type:"journal",sourceType:"stockIssue",sourceId:sourceSalesJournalId||"",relatedJournalId:sourceSalesJournalId||"",date:issueDate,description:txt(body.description||(scope==="project"?"صرف مخزني للمشروع ":"صرف مخزني داخلي للشركة ")+(projectCode||""),500),reference:txt(body.reference||"",120),currency:"EGP",lines:normalizeJournalAnalyticLines(journalLines,chart),status:saveAsDraft?"draft":"pending_review",stockIssueChange:{scope,projectCode,costCenterCode,projectName:txt(project&&(project.name||project.projectName)||"",180),expenseAccountCode,sourceSalesJournalId:sourceSalesJournalId,lines:normalized,stockSnapshots:Object.fromEntries(Array.from(new Set(normalized.map(row=>row.warehouseCode+"|"+row.itemCode))).map(key=>{const [warehouseCode,itemCode]=key.split("|"),stock=balances&&balances[warehouseCode]&&balances[warehouseCode][itemCode]||{};return [key,{quantity:Number(stock.quantity||0),value:Number(stock.value||0),averageCost:Number(stock.averageCost||0)}];}))},stockIssueTotal:rnd(normalized.reduce((sum,row)=>sum+row.value,0)),createdAt:now,createdBy:claims.sub,createdByName:txt(profile.fullName||profile.username||profile.email,120)};
   const validation=validateJournal(journal,chart,centers);
   if(validation.errors.length)throw new Error(validation.errors.join("؛ "));
   journal.balance=validation.balance;journal.errors=[];
   const updates={};updates["documents/"+issueId]=journal;updates["reviewQueue/"+issueId]=saveAsDraft?null:reviewRecord(journal);
   if(sourceSalesJournalId){updates["documents/"+sourceSalesJournalId+"/relatedCogsJournalId"]=issueId;updates["journals/"+sourceSalesJournalId+"/relatedCogsJournalId"]=issueId;}
   updates["audit/"+uid("AUD")]={action:saveAsDraft?"save_stock_issue_draft":"submit_stock_issue",documentId:issueId,scope,projectCode,costCenterCode,totalValue:journal.stockIssueTotal,lineCount:normalized.length,uid:claims.sub,createdAt:now};
   await adminPatch(updates);
   return {success:true,id:issueId,status:journal.status,number:journal.number,totalValue:journal.stockIssueTotal,lines:normalized.length,item:journal};
  }
  if(action==="submitStockIssueDraft"){
   requireFinanceArea("inventory","add");
   const docId=id(body.id||""),previous=await adminRead("documents/"+docId);
   if(!previous||previous.type!=="journal"||previous.sourceType!=="stockIssue"||previous.status!=="draft"||!previous.stockIssueChange)throw new Error("إذن الصرف غير موجود أو لم يعد مسودة قابلة للترحيل.");
   const [chart,centers,balances]=await Promise.all([adminRead("chartOfAccounts"),adminRead("costCenters"),adminRead("inventory/balances")]);
   const change=previous.stockIssueChange;await assertYearOpen(previous.date);
   if(!Array.isArray(change.lines)||!change.lines.length)throw new Error("أضف صنفًا واحدًا على الأقل قبل ترحيل إذن الصرف.");
   if(change.scope==="project"){
    const project=adminReadRoot?await adminReadRoot("projects/"+id(change.projectCode||"")):null;
    if(!project)throw new Error("المشروع المرتبط بأمر الصرف لم يعد موجودًا.");
   }
   const draftStockTotals=new Map();
   change.lines.forEach(line=>{
    const key=String(line.warehouseCode||"default")+"|"+String(line.itemCode||""),totals=draftStockTotals.get(key)||{quantity:0,value:0};
    totals.quantity+=Number(line.quantity||0);totals.value+=Number(line.value||0);draftStockTotals.set(key,totals);
   });
   for(const [key,snapshot] of Object.entries(change.stockSnapshots||{})){
    const [warehouseCode,itemCode]=key.split("|"),stock=balances&&balances[warehouseCode]&&balances[warehouseCode][itemCode]||{},totals=draftStockTotals.get(key)||{quantity:0,value:0};
    if(Math.abs(Number(stock.quantity||0)-Number(snapshot.quantity||0))>0.005||Math.abs(Number(stock.value||0)-Number(snapshot.value||0))>0.01)throw new Error("رصيد الصنف "+itemCode+" تغير أثناء تجهيز إذن الصرف. حدّث المخزون ثم أعد إنشاء الإذن.");
    if(totals.quantity>Number(stock.quantity||0)+0.005)throw new Error("الكمية المطلوبة للصنف "+itemCode+" تتجاوز الرصيد المتاح بالمخزن. المتاح: "+Number(stock.quantity||0).toFixed(3));
    if(totals.value>Number(stock.value||0)+0.01)throw new Error("قيمة الصرف للصنف "+itemCode+" تتجاوز قيمة رصيده المتاح بالمخزن.");
   }
   const validation=validateJournal(previous,chart||{},centers||{});
   if(validation.errors.length)throw new Error(validation.errors.join("؛ "));
   const sourceSalesJournalId=String(change.sourceSalesJournalId||"");
   const updates={},next=Object.assign({},previous,{status:"pending_review",balance:validation.balance,errors:[],submittedAt:now,submittedBy:claims.sub,updatedAt:now,updatedBy:claims.sub});
   if(sourceSalesJournalId){
    const sale=(await adminRead("documents/"+id(sourceSalesJournalId)))||(await adminRead("journals/"+id(sourceSalesJournalId)));
    if(!sale||sale.type!=="journal"||!["pending_review","posted"].includes(String(sale.status||"")))throw new Error("قيد المبيعات المرتبط غير موجود أو غير متاح للمراجعة.");
    const saleCogsLink=await resolveSalesJournalCogsLink(sale,adminRead);if(saleCogsLink&&String(saleCogsLink)!==String(docId))throw new Error("تم ربط قيد تكلفة آخر بقيد المبيعات المحدد: "+saleCogsLink+".");
    updates["documents/"+sourceSalesJournalId+"/relatedCogsJournalId"]=docId;updates["journals/"+sourceSalesJournalId+"/relatedCogsJournalId"]=docId;
   }
   updates["documents/"+docId]=next;updates["reviewQueue/"+docId]=reviewRecord(next);
   updates["audit/"+uid("AUD")]={action:"submit_stock_issue_draft",documentId:docId,scope:change.scope,projectCode:change.projectCode||"",costCenterCode:change.costCenterCode||"",totalValue:previous.stockIssueTotal||0,lineCount:change.lines.length,uid:claims.sub,createdAt:now};
   await adminPatch(updates);
   return {success:true,id:docId,status:next.status,number:next.number,totalValue:next.stockIssueTotal||0,lines:change.lines.length};
  }
  if(action==="submitCash"){
  requireFinanceArea("cash","add");
  const movementTypes=["customer_receipt","supplier_payment","supplier_refund","customer_refund","other","other_receipt","other_payment","tax_payment","vat_refund","cash_to_bank","bank_to_cash","employee_custody","employee_custody_return","employee_advance","employee_advance_recovery","employee_advance_expense"];
  const movementType=txt(body.movementType||"",40);
  if(!movementTypes.includes(movementType))throw new Error("حدد نوع حركة الخزينة.");
  const doc={...body,id:id(body.id||uid("CASH")),type:"cash",movementType,date:date(body.date),amount:num(body.amount),description:txt(body.description,500),reference:txt(body.reference||"",120),documentNumber:txt(body.documentNumber||"",80),cashAccountCode:txt(body.cashAccountCode||"1110",32),cashDirection:movementType==="other"?(body.cashDirection==="in"?"in":"out"):"",createdAt:now,createdBy:claims.sub,status:"pending_review"};
  if(!doc.amount)throw new Error("أدخل مبلغًا صحيحًا.");
  await assertYearOpen(doc.date);
  const allCashDocuments=(await adminRead("documents"))||{},incomingCashTypes=["customer_receipt","other_receipt","vat_refund","bank_to_cash","employee_custody_return","employee_advance_recovery","supplier_refund"];
  const voucherIncoming=incomingCashTypes.includes(movementType)||(movementType==="other"&&doc.cashDirection==="in");
  const voucherPrefix=voucherIncoming?"RCPT":"PAY",dateToken=doc.date.replace(/-/g,"");
  if(doc.documentNumber){
   const duplicateNumber=Object.values(allCashDocuments).find(item=>item&&item.type==="cash"&&String(item.id||"")!==doc.id&&String(item.documentNumber||"").toLowerCase()===doc.documentNumber.toLowerCase());
   if(duplicateNumber)throw new Error("رقم السند مستخدم بالفعل في مستند "+String(duplicateNumber.documentNumber)+".");
  }else{
   const uniqueToken=String(doc.id).replace(/[^A-Za-z0-9]/g,"").toUpperCase();
   doc.documentNumber=voucherPrefix+"-"+dateToken+"-"+uniqueToken;
  }
  if(doc.currency!=="EGP")throw new Error("القيود متعددة العملات وأسعار الصرف غير مفعّلة بعد. سجّل الحركة بالجنيه المصري حتى لا تختلط أرصدة العملات في القوائم المالية.");
  if(doc.projectCode){
   doc.projectCode=id(doc.projectCode);
   const project=adminReadRoot?await adminReadRoot("projects/"+doc.projectCode):null;
   if(!project)throw new Error("المشروع المحدد غير موجود أو لا يمكن الوصول إليه.");
   const expectedProjectParty=movementType==="supplier_payment"?"vendor":movementType==="customer_receipt"?"client":"";
   if(expectedProjectParty&&body.partyId){
    const linkedCodes=expectedProjectParty==="vendor"?(Array.isArray(project.vendorCodes)?project.vendorCodes:[]):(Array.isArray(project.clientCodes)?project.clientCodes:(project.clientCode?[project.clientCode]:[]));
    if(!linkedCodes.map(String).includes(String(body.partyId)))throw new Error("العميل أو المورد المحدد غير مرتبط بهذا المشروع. اختر طرفًا من الجهات المرتبطة بالمشروع.");
   }
   doc.costCenterId=doc.projectCode;
  }
  const chart=(await adminRead("chartOfAccounts"))||{};
  const requirePosting=(code,expected)=>{const account=chart[code];if(!account||account.isGroup||account.active===false||account.type!==expected)throw new Error("الحساب "+code+" غير صالح لهذه الحركة.");return account;};
  requirePosting(doc.cashAccountCode,"asset");
  if(["customer_receipt","supplier_payment","supplier_refund","customer_refund"].includes(movementType)){
   doc.partyType=movementType==="customer_receipt"||movementType==="customer_refund"?"customer":"vendor";
   doc.partyId=id(body.partyId);
   doc.partyName=txt(body.partyName||"",180);
   const party=await adminRead("parties/"+doc.partyId),legacyParty=adminReadRoot?await adminReadRoot((doc.partyType==="vendor"?"vendors/":"clients/")+doc.partyId):null,oppositeParty=adminReadRoot?await adminReadRoot((doc.partyType==="vendor"?"clients/":"vendors/")+doc.partyId):null;
   if(oppositeParty&&!legacyParty)throw new Error("نوع الطرف المحدد لا يتوافق مع نوع حركة الخزينة.");
   if(!(party&&party.partyType===doc.partyType)&&!legacyParty)throw new Error("العميل أو المورد غير مسجل بالنوع الصحيح في البيانات الأساسية.");
   const savedParty=party&&party.partyType===doc.partyType?party:legacyParty;
   doc.partyName=txt(savedParty.name||savedParty.companyName||savedParty.legalName||savedParty.supplierName||savedParty.vendorName||savedParty.customerName||doc.partyName,180);
   requirePosting(doc.partyType==="customer"?"1210":"281",doc.partyType==="customer"?"asset":"liability");
  }
  if(["customer_receipt","supplier_payment"].includes(movementType)&&!doc.partyId)throw new Error("اختر العميل أو المورد.");
  if(movementType==="other_receipt"){
   doc.offsetAccountCode=id(body.offsetAccountCode||"");
   requirePosting(doc.offsetAccountCode,"revenue");
  }
  if(movementType==="other_payment"){
   doc.offsetAccountCode=id(body.offsetAccountCode||"");
   requirePosting(doc.offsetAccountCode,"expense");
  }
  if(movementType==="other"){
   doc.offsetAccountCode=id(body.offsetAccountCode||"");
   requirePosting(doc.offsetAccountCode,doc.cashDirection==="in"?"revenue":"expense");
  }
  if(movementType==="tax_payment"){
   doc.taxAccountCode=id(body.taxAccountCode||"2110");
   if(!["2110","2120"].includes(doc.taxAccountCode))throw new Error("سداد الضرائب مسموح فقط من حساب ضريبة القيمة المضافة - مخرجات 2110 أو ضرائب الخصم والإضافة 2120.");
   requirePosting(doc.taxAccountCode,"liability");
   doc.taxKind=doc.taxAccountCode==="2110"?"vat_output":"withholding_addition";
  }
  if(movementType==="vat_refund"){
   doc.taxAccountCode="1410";
   requirePosting("1410","asset");
  }
  if(["cash_to_bank","bank_to_cash"].includes(movementType)){
   doc.bankAccountCode=id(body.bankAccountCode||"1120");
   requirePosting(doc.bankAccountCode,"asset");
   if(doc.bankAccountCode===doc.cashAccountCode)throw new Error("اختر حساب خزينة وحساب بنك مختلفين لإجراء التحويل.");
  }
  if(["employee_custody","employee_custody_return","employee_advance","employee_advance_recovery","employee_advance_expense"].includes(movementType)){
   if(profile.role!=="admin")throw new Error("تحويل العهد والسلف للعاملين متاح لمدير النظام أو مستخدم مخوّل من الإدارة.");
   doc.employeeUid=id(body.employeeUid);
   const employee=adminReadRoot?await adminReadRoot("users/"+doc.employeeUid):null;
   if(!employee||!["active","نشط","مفعل","enabled"].includes(String(employee.status||"").toLowerCase()))throw new Error("اختر مستخدمًا داخليًا نشطًا.");
   doc.employeeName=txt(employee.fullName||employee.username||employee.email||doc.employeeUid,120);
   const isCustody=movementType.startsWith("employee_custody"),isExpenseAdvance=movementType==="employee_advance_expense";
   if(isExpenseAdvance){doc.offsetAccountCode=id(body.offsetAccountCode||"6100");doc.employeeExpenseAccountCode=doc.offsetAccountCode;requirePosting(doc.offsetAccountCode,"expense");}
   else requirePosting(isCustody?"1220":"1230","asset");
   if(isCustody)doc.pairCustody=true;
  }
  if(["customer_receipt","supplier_payment","supplier_refund","customer_refund"].includes(movementType)&&!doc.partyId)throw new Error("اختر العميل أو المورد.");
  if(["customer_receipt","supplier_payment"].includes(movementType)&&body.linkedInvoiceId){
   const linked=await resolveOpenInvoiceLink(body.linkedInvoiceId,doc.partyType,doc.partyId);
   if(linked.outstanding<=0.009)throw new Error("الفاتورة مسددة بالكامل.");
   if(doc.amount>linked.outstanding+0.01)throw new Error("المبلغ أكبر من المتبقي على الفاتورة. المتبقي: "+linked.outstanding.toFixed(2));
   doc.linkedInvoiceId=linked.id;doc.linkedInvoiceNumber=linked.number;doc.linkedInvoiceOutstanding=linked.outstanding;doc.linkedInvoiceSourceType=linked.sourceType;
  }else{doc.linkedInvoiceId="";doc.linkedInvoiceNumber="";doc.linkedInvoiceOutstanding=0;doc.linkedInvoiceSourceType="";}
  if(Array.isArray(body.journalLines)&&body.journalLines.length){
   if(body.journalLines.length>100)throw new Error("عدد أسطر القيد المقترح يتجاوز الحد المسموح.");
   const centers=(await adminRead("costCenters"))||{};
   doc.journalLines=normalizeJournalAnalyticLines(body.journalLines,chart);
   const journalCheck=validateJournal({date:doc.date,description:doc.description,lines:doc.journalLines},chart,centers);
   if(journalCheck.errors.length)throw new Error("القيد المقترح غير صالح: "+journalCheck.errors.join("؛ "));
   const cashDelta=doc.journalLines.filter(line=>String(line.accountCode)===doc.cashAccountCode).reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0);
   const expectedIncoming=incomingCashTypes.includes(movementType);
   if(Math.abs(cashDelta-(expectedIncoming?doc.amount:-doc.amount))>0.01)throw new Error("قيد الخزينة المقترح لا يطابق مبلغ السند واتجاهه.");
  }
  const u={};u["documents/"+doc.id]=doc;u["reviewQueue/"+doc.id]=reviewRecord({...doc,title:doc.movementType+" — "+(doc.partyName||doc.employeeName||doc.description)});u["audit/"+uid("AUD")]={action:"submit_cash",movementType,documentId:doc.id,uid:claims.sub,createdAt:now};await adminPatch(u);
  let reviewPushNotifications=[],reviewersNotified=0;
  try{
   const notificationBatch=await buildFinancialReviewNotifications(doc.id,"حركة خزينة بانتظار المراجعة",(doc.partyName||doc.employeeName||doc.description||movementType)+" — "+doc.amount.toFixed(2)+" EGP"+(doc.projectCode?" — مشروع "+doc.projectCode:""),now);
   if(Object.keys(notificationBatch.updates).length){
    if(!adminPatchRoot)throw new Error("خدمة إشعارات المراجعة غير متاحة.");
    await adminPatchRoot(notificationBatch.updates);
   }
   reviewPushNotifications=notificationBatch.pushNotifications;
   reviewersNotified=reviewPushNotifications.length;
  }catch(notificationError){console.error("Cash movement entered review queue, but reviewer notifications could not be saved:",String(notificationError&&notificationError.message||notificationError));}
  return {success:true,id:doc.id,status:doc.status,documentNumber:doc.documentNumber,reviewersNotified,pushNotifications:reviewPushNotifications};
 }
 if(action==="prepareBankImport"||action==="submitBankImport"){
  requireFinanceArea("bank","add");
  const draftOnly=action==="prepareBankImport";
  const importId=id(body.id||uid("BANK")),rows=Array.isArray(body.rows)?body.rows.slice(0,500):[];
  if(!rows.length)throw new Error("ملف البنك لا يحتوي على حركات.");
  if(Array.isArray(body.rows)&&body.rows.length>500)throw new Error("يمكن استيراد 500 حركة كحد أقصى في العملية الواحدة. قسّم الكشوف إلى دفعات.");
  const updates={},duplicates=[];let count=0;
  const bankCode=id(body.bankAccountCode||"1120"),bankAccount=await adminRead("chartOfAccounts/"+bankCode);
  if(!bankAccount||bankAccount.isGroup||bankAccount.active===false||bankAccount.type!=="asset")throw new Error("اختر حساب بنك نشطًا من حسابات الأصول قبل استيراد الكشف.");
  const storedRules=Object.values((await adminRead("bankCodingRules"))||{}).filter(rule=>rule&&rule.active!==false);
  const [postedChequeJournals,existingChequeDocuments,chequeChart]=await Promise.all([adminRead("journals"),adminRead("documents"),adminRead("chartOfAccounts")]);
  const chequeRegister=buildChequeMatchRegister(postedChequeJournals||{},existingChequeDocuments||{},"",chequeChart||{});
  const seenInBatch={};
  for(const row of rows){
   const d=date(row.date),amount=rnd(num(row.amount));
    await assertYearOpen(d);
   if(!amount)continue;
   const direction=row.direction==="in"?"in":"out",description=txt(row.description,500),reference=txt(row.reference,100);
   const checkNumber=txt(row.checkNumber||extractChequeNumberFromText(reference+" "+description),120);
   const chequeMatch=checkNumber?findOutstandingCheque(chequeRegister,checkNumber,direction,amount):null;
   if(chequeMatch&&chequeMatch.status==="matched")reserveChequeMatch(chequeRegister,chequeMatch);
   const normalizedDescription=normalizeBankCodingText(description);
   const fingerprint=await sha([bankCode,d,direction,amount.toFixed(2),reference,checkNumber,normalizedDescription].join("|"));
   const legacyFingerprint=await sha([bankCode,d,amount.toFixed(2),reference,description.toLowerCase().replace(/\s+/g," ")].join("|"));
   const previous=(await adminRead("bankFingerprints/"+fingerprint))||(await adminRead("bankFingerprints/"+legacyFingerprint)),withinBatch=seenInBatch[fingerprint],duplicate=previous||withinBatch||null;
   const rule=storedRules.filter(item=>String(item.bankAccountCode||"")===bankCode&&String(item.direction||"")===direction&&normalizeBankCodingText(item.pattern)&&normalizedDescription.includes(normalizeBankCodingText(item.pattern)))
    .sort((a,b)=>normalizeBankCodingText(b.pattern).length-normalizeBankCodingText(a.pattern).length)[0]||null;
   const docId=uid("BNK");
   const doc={
    id:docId,type:"bankLine",importId,date:d,valueDate:row.valueDate?date(row.valueDate):d,
    amount,description,reference,checkNumber,direction,transactionType:txt(row.transactionType,100),
    bankBalance:row.bankBalance===""||row.bankBalance===null||row.bankBalance===undefined?null:num(row.bankBalance),
    currency:txt(row.currency||"EGP",8),bankAccountCode:bankCode,
    bankAccountNumber:txt(row.bankAccountNumber||body.bankAccountNumber||"",32),
    sourceFileName:txt(row.sourceFileName||body.fileName||"",180),sourceRowNumber:Math.max(0,Math.floor(num(row.sourceRowNumber||0))),
    fingerprint,status:draftOnly?"draft":duplicate?"duplicate_review":"pending_review",
    duplicateOf:duplicate&&(duplicate.documentId||duplicate.id)||"",
    warnings:[...(duplicate?["تكرار محتمل لحركة "+String(duplicate.documentId||duplicate.id||"سابقة")]:[]),...(chequeMatch&&chequeMatch.status!=="matched"?[chequeMatchMessage(chequeMatch)]:[])],
    chequeMatch:chequeMatch||null,
    offsetAccountCode:chequeMatch&&chequeMatch.status==="matched"?chequeMatch.accountCode:rule?String(rule.offsetAccountCode||""):"",
    partyType:chequeMatch&&chequeMatch.status==="matched"?"":rule?String(rule.partyType||""):"",
    partyId:chequeMatch&&chequeMatch.status==="matched"?"":rule?String(rule.partyId||""):"",
    partyName:chequeMatch&&chequeMatch.status==="matched"?"":rule?String(rule.partyName||""):"",
    costCenterId:rule?String(rule.costCenterId||""):"",
    codingRuleId:chequeMatch&&chequeMatch.status==="matched"?"":rule?String(rule.id||""):"",
    codingSource:chequeMatch&&chequeMatch.status==="matched"?"cheque_match":rule?"learned_rule":"",
    createdAt:now,createdBy:claims.sub
   };
   if(duplicate)duplicates.push(docId);
   else{
    updates["bankFingerprints/"+fingerprint]={documentId:docId,importId,createdAt:now};
    seenInBatch[fingerprint]={documentId:docId,id:docId};
   }
   updates["documents/"+docId]=doc;
   if(!draftOnly)updates["reviewQueue/"+docId]=reviewRecord(doc);
   count++;
  }
  if(!count)throw new Error("لم يتم العثور على حركات بمبالغ صحيحة في ملف البنك.");
  const fileNames=Array.isArray(body.fileNames)?body.fileNames.slice(0,20).map(name=>txt(name,180)).filter(Boolean):[txt(body.fileName,180)].filter(Boolean);
  updates["bankImports/"+importId]={id:importId,bankAccountCode:bankCode,bankAccountNumber:txt(body.bankAccountNumber||"",32),fileName:fileNames[0]||"",fileNames,rowCount:count,duplicateCount:duplicates.length,status:draftOnly?"draft":"submitted_for_review",createdAt:now,createdBy:claims.sub};
  updates["audit/"+uid("AUD")]={action:draftOnly?"bank_import_draft":"bank_import",importId,rowCount:count,duplicates:duplicates.length,fileNames,bankAccountCode:bankCode,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,importId,rows:count,duplicates:duplicates.length,fileNames,status:draftOnly?"draft":"submitted_for_review"};
 }
 if(action==="sendBankImportForReview"){
  requireFinanceArea("bank","add");
  const importId=id(body.importId),importRecord=await adminRead("bankImports/"+importId);
  if(!importRecord)throw new Error("كشف البنك المطلوب غير موجود.");
  if(importRecord.createdBy!==claims.sub&&profile.role!=="admin")throw new Error("لا يمكنك إرسال مسودة كشف بنك أنشأها مستخدم آخر.");
  if(importRecord.status!=="draft")throw new Error("هذا الكشف ليس مسودة قابلة للإرسال أو سبق إرساله للمراجعة.");
  const documents=(await adminRead("documents"))||{},sourceLines=Object.values(documents).filter(document=>document&&document.type==="bankLine"&&document.importId===importId);
  if(!sourceLines.length)throw new Error("لا توجد حركات محفوظة داخل مسودة كشف البنك.");
  const updates={};let sent=0,duplicates=0;
  for(const doc of sourceLines){
    await assertYearOpen(doc.date);
   if(doc.status!=="draft")throw new Error("توجد حركة في حالة غير متوقعة داخل مسودة كشف البنك: "+String(doc.id||""));
   const status=doc.duplicateOf?"duplicate_review":"pending_review",next={...doc,status,submittedAt:now,submittedBy:claims.sub};
   updates["documents/"+doc.id]=next;
   updates["reviewQueue/"+doc.id]=reviewRecord(next);
   if(doc.duplicateOf)duplicates++;
   sent++;
  }
  updates["bankImports/"+importId+"/status"]="submitted_for_review";
  updates["bankImports/"+importId+"/submittedAt"]=now;
  updates["bankImports/"+importId+"/submittedBy"]=claims.sub;
  updates["audit/"+uid("AUD")]={action:"submit_bank_import_for_review",importId,rowCount:sent,duplicates,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,importId,rows:sent,duplicates,status:"submitted_for_review"};
 }
 if(action==="addAttachment"){
  const documentId=id(body.documentId),document=await adminRead("documents/"+documentId),attachment=body.attachment||{},attachmentId=id(attachment.id);
  if(!document)throw new Error("الفاتورة أو المستند غير موجود.");
  const activeAssignment=document.status==="assigned"&&document.assignedTo===claims.sub&&document.assignmentId&&await adminRead("assignments/"+claims.sub+"/"+id(document.assignmentId));
  const reviewEditor=["pending_review","duplicate_review"].includes(document.status)&&hasFinanceArea("review","edit");
  if(activeAssignment)requireFinanceArea("assignments","edit");
  else if(reviewEditor)requireFinanceArea("review","edit");
  else{requireFinanceArea("invoices",document.createdBy===claims.sub?"add":"edit");if(document.createdBy!==claims.sub&&profile.role!=="admin"&&!hasFinanceArea("invoices","edit"))throw new Error("ليس لديك صلاحية ربط المرفقات بهذا المستند.");}
  const metadata={id:attachmentId,fileName:txt(attachment.fileName||attachment.name,240),mimeType:txt(attachment.mimeType||attachment.contentType,120),size:num(attachment.size||attachment.fileSize||0),createdAt:now,uploadedBy:claims.sub};
  const updates={};updates["documents/"+documentId+"/attachments/"+attachmentId]=metadata;updates["audit/"+uid("AUD")]={action:"attach_financial_document",documentId,attachmentId,uid:claims.sub,createdAt:now};
  await adminPatch(updates);return {success:true,attachment:metadata};
 }
 if(action==="deleteAttachment"){
  const documentId=id(body.documentId),attachmentId=id(body.attachmentId),document=await adminRead("documents/"+documentId);
  if(!document)throw new Error("الفاتورة أو المستند غير موجود.");
  const existing=document.attachments&&document.attachments[attachmentId];
  if(!existing)return {success:true,documentId,attachmentId,alreadyUnlinked:true};
  const activeAssignment=document.status==="assigned"&&document.assignedTo===claims.sub&&document.assignmentId&&await adminRead("assignments/"+claims.sub+"/"+id(document.assignmentId));
  const reviewEditor=["pending_review","duplicate_review","needs_correction"].includes(document.status)&&hasFinanceArea("review","edit");
  if(activeAssignment)requireFinanceArea("assignments","edit");
  else if(reviewEditor)requireFinanceArea("review","edit");
  else if(document.type==="journal"){
   if(!hasFinanceArea("journal","delete")&&!hasFinanceArea("journal","edit")&&!hasFinanceArea("financial","delete")&&!hasFinanceArea("financial","edit"))requireFinanceArea("journal","edit");
  }else if(document.type==="invoice"){
   const ownsDocument=document.createdBy===claims.sub;
   if(!hasFinanceArea("invoices","delete")&&!hasFinanceArea("invoices","edit")&&!(ownsDocument&&hasFinanceArea("invoices","add")))requireFinanceArea("invoices",ownsDocument?"add":"edit");
  }else{
   const area=documentPermissionArea(document);
   if(!hasFinanceArea(area,"delete")&&!hasFinanceArea(area,"edit"))requireFinanceArea(area,"edit");
  }
  const updates={};
  updates["documents/"+documentId+"/attachments/"+attachmentId]=null;
  updates["audit/"+uid("AUD")]={action:"delete_financial_document_attachment",documentId,attachmentId,fileName:txt(existing.fileName,240),uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,documentId,attachmentId};
 }
 if(action==="setAttachmentUploadStatus"){
  const documentId=id(body.documentId),document=await adminRead("documents/"+documentId);
  if(!document||document.type!=="invoice")throw new Error("الفاتورة غير موجودة لتحديث حالة المرفق.");
  const activeAssignment=document.status==="assigned"&&document.assignedTo===claims.sub&&document.assignmentId&&await adminRead("assignments/"+claims.sub+"/"+id(document.assignmentId));
  const reviewEditor=["pending_review","duplicate_review"].includes(document.status)&&hasFinanceArea("review","edit");
  if(activeAssignment)requireFinanceArea("assignments","edit");
  else if(reviewEditor)requireFinanceArea("review","edit");
  else{requireFinanceArea("invoices",document.createdBy===claims.sub?"add":"edit");if(document.createdBy!==claims.sub&&profile.role!=="admin"&&!hasFinanceArea("invoices","edit"))throw new Error("ليس لديك صلاحية تحديث مرفقات هذه الفاتورة.");}
  if(!["pending","uploaded"].includes(body.status))throw new Error("حالة المرفق غير صحيحة.");
  const updates={};
  if(body.status==="pending"){
   const fileName=txt(body.fileName,240),uploadError=txt(body.error,300);
   updates["documents/"+documentId+"/attachmentUploadStatus"]="pending";
   updates["documents/"+documentId+"/attachmentFileName"]=fileName;
   updates["documents/"+documentId+"/attachmentUploadError"]=uploadError;
   const queued=await adminRead("reviewQueue/"+documentId);
   if(queued){
    updates["reviewQueue/"+documentId+"/attachmentUploadStatus"]="pending";
    updates["reviewQueue/"+documentId+"/attachmentFileName"]=fileName;
    updates["reviewQueue/"+documentId+"/attachmentUploadError"]=uploadError;
   }
  }else{
   updates["documents/"+documentId+"/attachmentUploadStatus"]=null;
   updates["documents/"+documentId+"/attachmentFileName"]=null;
   updates["documents/"+documentId+"/attachmentUploadError"]=null;
   const queued=await adminRead("reviewQueue/"+documentId);
   if(queued){
    updates["reviewQueue/"+documentId+"/attachmentUploadStatus"]=null;
    updates["reviewQueue/"+documentId+"/attachmentFileName"]=null;
    updates["reviewQueue/"+documentId+"/attachmentUploadError"]=null;
   }
  }
  updates["audit/"+uid("AUD")]={action:"update_invoice_attachment_status",documentId,status:body.status,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,documentId,status:body.status};
 }
 if(action==="setBankOffset"){
  requireFinanceArea("bank","edit");
  const docId=id(body.id),doc=await adminRead("documents/"+docId);
  if(!doc||doc.type!=="bankLine"||!["draft","pending_review","duplicate_review"].includes(doc.status))throw new Error("حركة البنك غير متاحة للتعديل.");
  const offset=id(body.offsetAccountCode),chartAccount=await adminRead("chartOfAccounts/"+offset);
  if(!chartAccount||chartAccount.isGroup||chartAccount.active===false)throw new Error("اختر حسابًا فعالًا قابلًا للترحيل.");
  if(doc.chequeMatch&&doc.chequeMatch.status==="matched"&&String(offset)!==String(doc.chequeMatch.accountCode))throw new Error("تم التعرف على الشيك رقم "+String(doc.checkNumber||doc.chequeMatch.checkNumber||"")+" وربطه بالقيد الأصلي؛ يجب استخدام حساب "+String(doc.chequeMatch.accountCode)+" لإغلاق الشيك. لا تغيّر الحساب المقابل إلى حساب المورد أو حساب آخر.");
  const requiredType=chartAccount.subledgerType||(isRefundableThirdPartyDepositAccount(chartAccount)?"securityDepositParty":String(offset)==="2150"?"financingParty":"");
  const partyType=txt(body.partyType||requiredType||"",40),partyId=txt(body.partyId||"",120);
  if(requiredType&&partyType&&partyType!==requiredType)throw new Error("نوع الطرف التحليلي لا يتوافق مع الأستاذ المساعد للحساب "+offset+".");
  if(partyId&&!partyType)throw new Error("حدد نوع الطرف التحليلي قبل اختيار الطرف.");
  const costCenterId=txt(body.costCenterId||"",120);
  if(costCenterId){const centers=(await adminRead("costCenters"))||{};if(!centers[costCenterId]||centers[costCenterId].active===false)throw new Error("مركز التكلفة المحدد غير موجود أو غير نشط.");}
  const pattern=txt(body.rulePattern||doc.description||"",180),rememberRule=!(doc.chequeMatch&&doc.chequeMatch.status==="matched")&&body.rememberRule!==false;
  let ruleId="";
  if(rememberRule){
   const normalizedPattern=normalizeBankCodingText(pattern);
   if(normalizedPattern.length<4)throw new Error("اكتب عبارة وصف مميزة لا تقل عن 4 أحرف لحفظ قاعدة التوجيه التلقائي.");
   if(requiredType&&(!partyType||partyType!==requiredType||!partyId))throw new Error("اختر الطرف التحليلي المطلوب للحساب قبل حفظ قاعدة التوجيه.");
   ruleId=await sha([String(doc.bankAccountCode||"1120"),String(doc.direction||"out"),normalizedPattern].join("|"));
  }
  const patch={offsetAccountCode:offset,partyType,partyId,partyName:txt(body.partyName||"",180),costCenterId,bankRulePattern:pattern,updatedAt:now,updatedBy:claims.sub};
  const updates={};Object.entries(patch).forEach(([key,value])=>{updates["documents/"+docId+"/"+key]=value;});
  if(await adminRead("reviewQueue/"+docId))Object.entries(patch).forEach(([key,value])=>{updates["reviewQueue/"+docId+"/"+key]=value;});
  if(ruleId)updates["bankCodingRules/"+ruleId]={id:ruleId,bankAccountCode:String(doc.bankAccountCode||"1120"),direction:String(doc.direction||"out"),pattern,normalizedPattern:normalizeBankCodingText(pattern),offsetAccountCode:offset,partyType,partyId,partyName:patch.partyName,costCenterId,active:true,createdAt:now,createdBy:claims.sub,updatedAt:now,updatedBy:claims.sub};
  updates["audit/"+uid("AUD")]={action:"set_bank_offset",documentId:docId,accountCode:offset,partyType,partyId,costCenterId,ruleId,uid:claims.sub,createdAt:now};
  await adminPatch(updates);
  return {success:true,ruleSaved:Boolean(ruleId),ruleId};
 }
 if(action==="updateReviewInvoice"){
   requireFinanceArea("review","edit");
   const docId=id(body.id),previous=await adminRead("documents/"+docId);
   if(!previous||previous.type!=="invoice"||!["pending_review","duplicate_review"].includes(previous.status))throw new Error("الفاتورة لم تعد متاحة للتعديل داخل المراجعة.");
   const editable=body.invoice&&typeof body.invoice==="object"&&!Array.isArray(body.invoice)?body.invoice:{},next={...previous};
   const allowed=["invoiceType","date","number","partyId","partyName","partyTaxNumber","currency","taxCode","taxType","taxRate","taxAmount","discount","projectCode"];
   for(const key of allowed)if(Object.prototype.hasOwnProperty.call(editable,key)){if(["taxRate","taxAmount","discount"].includes(key))next[key]=editable[key]===""?"":num(editable[key]||0);else next[key]=txt(editable[key]||"",key==="partyName"?180:key==="partyTaxNumber"?32:key==="number"?120:key==="date"?10:key==="currency"?3:120);}
   await assertYearOpen(next.date);
   if(!["purchase","sales"].includes(next.invoiceType))throw new Error("نوع الفاتورة غير صحيح.");
   if(Array.isArray(body.lines))next.lines=body.lines.slice(0,100).map((line,index)=>{if(!line||typeof line!=="object"||Array.isArray(line))throw new Error("بيانات البند "+(index+1)+" غير صحيحة.");const row={...(previous.lines&&previous.lines[index]||{}),...line};row.description=txt(row.description||"",250);row.kind=txt(row.kind||"",16);for(const key of ["quantity","unitPrice","discount"])if(row[key]!==undefined&&row[key]!==""&&row[key]!==null)row[key]=num(row[key]);for(const key of ["itemCode","groupCode","warehouseCode","accountCode","incomeAccountCode","costCenterId","unit","itemType"])if(row[key]!==undefined)row[key]=txt(row[key]||"",120);return row;});
   const taxCodes=(await adminRead("taxCodes"))||{},chart=(await adminRead("chartOfAccounts"))||{},items=(await adminRead("items"))||{},warehouses=(await adminRead("warehouses"))||{};
   const standardVatCode=next.invoiceType==="purchase"?"VAT-IN-14":"VAT-OUT-14",standardVatType=next.invoiceType==="purchase"?"vat_input":"vat_output",standardVat=taxCodes[standardVatCode];
   next.taxCode=standardVatCode;next.taxType=standardVatType;next.taxRate=14;
   if(Object.prototype.hasOwnProperty.call(editable,"otherTaxes"))next.otherTaxes=normalizeInvoiceOtherTaxes(editable.otherTaxes);
   if(Object.prototype.hasOwnProperty.call(editable,"journalLineOverrides")){
    const rawOverrides=editable.journalLineOverrides;
    if(!rawOverrides||typeof rawOverrides!=="object"||Array.isArray(rawOverrides))throw new Error("تعديلات القيد المقترح غير صحيحة.");
    next.journalLineOverrides={};
    Object.entries(rawOverrides).slice(0,120).forEach(([key,value])=>{
     if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("بيانات سطر القيد "+key+" غير صحيحة.");
     const row={};
     if(value.accountCode!==undefined)row.accountCode=txt(value.accountCode,32);
     if(value.description!==undefined)row.description=txt(value.description,250);
     if(value.costCenterId!==undefined)row.costCenterId=txt(value.costCenterId,80);
     if(value.debit!==undefined)row.debit=rnd(num(value.debit));
     if(value.credit!==undefined)row.credit=rnd(num(value.credit));
     if(value.partyType!==undefined)row.partyType=txt(value.partyType||"",80);
     if(value.partyId!==undefined)row.partyId=txt(value.partyId||"",120);
     if(value.deleted!==undefined)row.deleted=value.deleted===true;
     next.journalLineOverrides[key]=row;
    });
   }
   normalizeInvoiceStockExpenseLines(next,chart);
   const salesStockLines=(next.lines||[]).map((line,index)=>({line,index})).filter(row=>next.invoiceType==="sales"&&row.line&&row.line.kind==="stock");
   const salesStockLineCount=salesStockLines.length;
   if(salesStockLineCount>0&&!Array.isArray(body.cogsLines)&&!Array.isArray(previous.cogsLines))throw new Error("يجب تحديد تكلفة ومصدر الصرف لكل بند مخزني في فاتورة المبيعات قبل الاعتماد.");
   if(Array.isArray(body.cogsLines)){
    if(body.cogsLines.length>100)throw new Error("عدد بنود تكلفة المبيعات أكبر من الحد المسموح.");
    const directSalesCogsIndexes=new Set((next.lines||[]).map((line,index)=>({line,index})).filter(row=>row.line&&row.line.directCostOfSales===true).map(row=>row.index));
    const requestedCogsLines=body.cogsLines.filter(row=>!row||!directSalesCogsIndexes.has(Number(row.invoiceLineIndex)));
    const cogsExistingMovements=(await adminRead("inventory/movements"))||{},purchaseCache=new Map(),readCogsPurchase=purchaseId=>{const key=id(purchaseId);if(!purchaseCache.has(key))purchaseCache.set(key,adminRead("documents/"+key));return purchaseCache.get(key);};
    const seen=new Set();
    next.cogsLines=await Promise.all(requestedCogsLines.map(async(row,index)=>{
     if(!row||typeof row!=="object"||Array.isArray(row))throw new Error("بيانات تكلفة الصنف رقم "+(index+1)+" غير صحيحة.");
     const lineIndex=Math.max(0,Math.floor(num(row.invoiceLineIndex))),invoiceLine=salesStockLines.find(item=>item.index===lineIndex);
     if(!invoiceLine||seen.has(lineIndex))throw new Error("بند تكلفة المبيعات رقم "+(index+1)+" لا يطابق بندًا مخزنيًا فريدًا في الفاتورة.");
     seen.add(lineIndex);
     const itemCode=id(row.itemCode||""),warehouseCode=id(row.warehouseCode||invoiceLine.line.warehouseCode||"default"),quantity=num(row.quantity),unitCost=num(row.unitCost);
     if(itemCode!==String(invoiceLine.line.itemCode||"")||Math.abs(quantity-num(invoiceLine.line.quantity))>0.0005||unitCost<0)throw new Error("الصنف أو الكمية أو التكلفة في بند تكلفة المبيعات لا تطابق الفاتورة.");
     const result={invoiceLineIndex:lineIndex,itemCode,warehouseCode,quantity,unitCost};
     for(const key of ["supplierId","supplierName","sourcePurchaseInvoiceId","sourcePurchaseInvoiceNumber","sourcePurchaseJournalId"])if(row[key])result[key]=txt(row[key],180);
     if(result.sourcePurchaseInvoiceId){
      const purchase=await readCogsPurchase(result.sourcePurchaseInvoiceId);
      if(!purchase||purchase.type!=="invoice"||purchase.invoiceType!=="purchase"||purchase.status!=="posted"||String(purchase.partyId||"")!==String(result.supplierId||purchase.partyId))throw new Error("فاتورة الشراء المختارة لتكلفة المبيعات غير صالحة أو غير مرحّلة.");
      const purchaseLine=(purchase.lines||[]).find(line=>line&&line.kind==="stock"&&String(line.itemCode||"")===itemCode);
      if(!purchaseLine)throw new Error("فاتورة الشراء المحددة لا تحتوي على الصنف "+itemCode+".");
      const allocatedQuantity=Object.values(cogsExistingMovements).reduce((sum,movement)=>sum+(Array.isArray(movement&&movement.supplierAllocations)?movement.supplierAllocations.filter(allocation=>String(allocation.sourcePurchaseInvoiceId||"")===result.sourcePurchaseInvoiceId&&String(allocation.itemCode||itemCode)===itemCode).reduce((part,allocation)=>part+Number(allocation.quantity||0),0):0),0),availableSourceQuantity=Math.max(0,Number(purchaseLine.quantity||0)-allocatedQuantity);
      if(quantity>availableSourceQuantity+0.0005)throw new Error("الكمية المختارة من فاتورة الشراء "+String(purchase.number||result.sourcePurchaseInvoiceNumber)+" تجاوزت الكمية المتبقية من هذا المورد. المتاح للتخصيص: "+availableSourceQuantity.toFixed(3));
      result.supplierId=String(purchase.partyId||"");result.supplierName=txt(purchase.partyName||"",180);result.sourcePurchaseInvoiceNumber=txt(purchase.number||"",120);result.sourcePurchaseJournalId=String(purchase.journalId||"");
      if(next.projectCode){const project=adminReadRoot?await adminReadRoot("projects/"+id(next.projectCode)):null,suppliers=Array.isArray(project&&project.vendorCodes)?project.vendorCodes.map(String):[];if(suppliers.length&&!suppliers.includes(result.supplierId))throw new Error("المورد المحدد ليس من الموردين المرتبطين بالمشروع.");}
     }
     return result;
    }));
    if(seen.size!==salesStockLines.length)throw new Error("حدد تكلفة ومصدر كل بند مخزني في فاتورة المبيعات قبل الاعتماد.");
    const sourceAllocationGroups=new Map();
    next.cogsLines.filter(row=>row.sourcePurchaseInvoiceId).forEach(row=>{
     const key=String(row.sourcePurchaseInvoiceId)+"|"+String(row.itemCode),group=sourceAllocationGroups.get(key)||{purchaseId:String(row.sourcePurchaseInvoiceId),itemCode:String(row.itemCode),quantity:0};
     group.quantity+=Number(row.quantity||0);sourceAllocationGroups.set(key,group);
    });
    if(sourceAllocationGroups.size){
     const allMovements=(await adminRead("inventory/movements"))||{};
     for(const group of sourceAllocationGroups.values()){
      const purchase=await readCogsPurchase(group.purchaseId);
      const purchaseQuantity=(purchase&&purchase.lines||[]).filter(line=>line&&line.kind==="stock"&&String(line.itemCode||"")===group.itemCode).reduce((sum,line)=>sum+Number(line.quantity||0),0);
      const alreadyAllocated=Object.values(allMovements).reduce((sum,movement)=>sum+(Array.isArray(movement&&movement.supplierAllocations)?movement.supplierAllocations.filter(row=>String(row.sourcePurchaseInvoiceId||"")===group.purchaseId&&String(row.itemCode||group.itemCode)===group.itemCode).reduce((part,row)=>part+Number(row.quantity||0),0):0),0);
      if(group.quantity+alreadyAllocated>purchaseQuantity+0.0005)throw new Error("إجمالي الكمية المخصصة من فاتورة الشراء "+String(purchase&&purchase.number||group.purchaseId)+" للصنف "+group.itemCode+" يتجاوز الكمية المشتراة بعد خصم ما سبق صرفه.");
     }
    }
   }
   if(Object.prototype.hasOwnProperty.call(body,"manualJournalLines")){
    if(!Array.isArray(body.manualJournalLines)||body.manualJournalLines.length>50)throw new Error("عدد الأسطر الإضافية في القيد غير صحيح.");
    next.manualJournalLines=body.manualJournalLines.map((line,index)=>{
     if(!line||typeof line!=="object"||Array.isArray(line))throw new Error("بيانات السطر الإضافي "+(index+1)+" غير صحيحة.");
     const accountCode=txt(line.accountCode||"",32);
     if(!accountCode)throw new Error("اختر حسابًا للسطر الإضافي "+(index+1)+".");
     const debit=rnd(num(line.debit||0)),credit=rnd(num(line.credit||0));
     if((debit>0&&credit>0)||(!debit&&!credit))throw new Error("يجب إدخال مبلغ مدين أو دائن واحد للسطر الإضافي "+(index+1)+".");
     return {accountCode,description:txt(line.description||"",250),debit,credit,costCenterId:txt(line.costCenterId||"",80),partyType:txt(line.partyType||"",40),partyId:txt(line.partyId||"",120)};
    });
   }
   let totals={net:0,tax:0,total:0};try{totals=invoiceTotals(next);next.totals=totals;next.netTotal=totals.net;next.total=totals.total;}catch(error){next.errors=[String(error.message||error)];}
   next.errors=invoiceReviewErrors(next,taxCodes,chart,items,warehouses);
   (next.manualJournalLines||[]).forEach((line,index)=>{const account=chart[line.accountCode];if(!account||account.isGroup||account.active===false)next.errors.push("الحساب الإضافي غير صالح في السطر "+(index+1)+".");});
   try{next.errors.push(...invoiceJournalOverrideErrors(next,chart,(await adminRead("costCenters"))||{}));}catch(error){next.errors.push(String(error.message||error));}
   const fingerprint=next.partyId&&next.number&&next.date?await sha([next.invoiceType,next.partyId,next.number,next.date,Number(totals.total||0).toFixed(2)].join("|").toLowerCase()):"";
   const duplicateMatch=fingerprint?await resolveInvoiceFingerprintDuplicate(fingerprint,docId):{documentId:"",stale:false};
   next.fingerprint=fingerprint;next.duplicateOf=duplicateMatch.documentId;next.warnings=next.duplicateOf?["مستند مشابه مسجل سابقًا: "+next.duplicateOf]:[];
   next.updatedAt=now;next.status=next.duplicateOf?"duplicate_review":"pending_review";
   const updates={};if(duplicateMatch.stale&&fingerprint)updates["documentFingerprints/"+fingerprint]=null;updates["documents/"+docId]=next;updates["reviewQueue/"+docId]=reviewRecord(next);updates["audit/"+uid("AUD")]={action:"update_review_invoice",documentId:docId,uid:claims.sub,errors:next.errors,createdAt:now};
   await adminPatch(updates);return {success:true,id:docId,status:next.status,errors:next.errors,totals};
  }
  if(action==="updateReviewCash"){
   requireFinanceArea("review","edit");
   const docId=id(body.id),previous=await adminRead("documents/"+docId);
   if(!previous||previous.type!=="cash"||!["pending_review","needs_correction"].includes(previous.status))throw new Error("حركة الخزينة لم تعد متاحة للتعديل داخل المراجعة.");
   if(!Array.isArray(body.journalLines)||!body.journalLines.length||body.journalLines.length>100)throw new Error("أدخل أسطر القيد المقترح لحركة الخزينة.");
   const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{},lines=normalizeJournalAnalyticLines(body.journalLines,chart);
   const validation=validateJournal({date:previous.date,description:previous.description,lines},chart,centers);
   if(validation.errors.length)throw new Error("القيد المقترح غير صالح: "+validation.errors.join("؛ "));
   const incoming=["customer_receipt","supplier_refund","other_receipt","vat_refund","bank_to_cash","employee_custody_return","employee_advance_recovery"].includes(previous.movementType)||(previous.movementType==="other"&&previous.cashDirection==="in");
   const cashDelta=lines.filter(line=>String(line.accountCode)===String(previous.cashAccountCode||"1110")).reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0);
   if(Math.abs(cashDelta-(incoming?num(previous.amount):-num(previous.amount)))>0.01)throw new Error("قيمة حساب الخزينة في القيد لا تطابق مبلغ السند أو اتجاهه.");
   if(previous.movementType==="employee_advance_expense"){
    const employeeExpenseLines=lines.filter(line=>String(line.partyType||"")==="employeeAdvance"&&String(line.partyId||"")===String(previous.employeeUid||"")&&Number(line.debit||0)-Number(line.credit||0)>0.009);
    const employeeExpenseAmount=employeeExpenseLines.reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0);
    const selectedExpense=employeeExpenseLines.length===1?chart[String(employeeExpenseLines[0].accountCode||"")]:null;
    if(!selectedExpense||selectedExpense.type!=="expense"||Math.abs(employeeExpenseAmount-num(previous.amount))>0.01)throw new Error("يجب أن يظل كامل مبلغ السلفة على حساب مصروف صحيح ومربوطًا بالطرف التحليلي للموظف المحدد.");
    previous.employeeExpenseAccountCode=String(employeeExpenseLines[0].accountCode);
    previous.offsetAccountCode=previous.employeeExpenseAccountCode;
   }
   if(previous.linkedInvoiceId){
    const controlCode=previous.movementType==="customer_receipt"?"1210":"281";
    const controlAmount=lines.filter(line=>String(line.accountCode)===controlCode).reduce((sum,line)=>sum+(controlCode==="1210"?Number(line.credit||0):Number(line.debit||0)),0);
    const requested=Number(previous.linkedInvoiceOutstanding||0);
    if(controlAmount>num(previous.amount)+0.01||controlAmount>requested+0.01)throw new Error("سطر تسوية الفاتورة في القيد يتجاوز المبلغ أو الرصيد المفتوح.");
   }
   await assertYearOpen(previous.date);
   const next={...previous,journalLines:lines,journalBalance:validation.balance,updatedAt:Date.now(),updatedBy:claims.sub};
   const updates={};updates["documents/"+docId]=next;updates["reviewQueue/"+docId]=reviewRecord(next);
   updates["audit/"+uid("AUD")]={action:"update_cash_review_journal",documentId:docId,lineCount:lines.length,uid:claims.sub,createdAt:Date.now()};
   await adminPatch(updates);
   return {success:true,id:docId,balance:validation.balance,journalLines:lines};
  }
  if(action==="review"){
  requireFinanceArea("review","approve");
  const now=Date.now();
  const docId=id(body.id),decision=txt(body.decision,20),doc=await adminRead("documents/"+docId);if(!doc)throw new Error("مستند المراجعة غير موجود");
  if(["approve","approveDuplicate"].includes(decision))await assertFinancialRecordYearOpen(doc);
  if(doc.type==="creditNote"){
   const approved=decision==="approve"||decision==="approveDuplicate";
   if(!approved){
    const statusValue=decision==="reject"?"rejected":"needs_correction";
    const u={};
    u["documents/"+docId+"/status"]=statusValue;
    u["documents/"+docId+"/reviewedAt"]=now;
    u["documents/"+docId+"/reviewedBy"]=claims.sub;
    u["documents/"+docId+"/reviewReason"]=txt(body.reason,1000);
    u["reviewQueue/"+docId]=null;
    u["audit/"+uid("AUD")]={action:"review_credit_note",documentId:docId,status:statusValue,uid:claims.sub,createdAt:now};
    await adminPatch(u);
    return {success:true,id:docId,status:statusValue};
   }
   const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
   const journalId=uid("JRN");
   const journal={id:journalId,number:journalNumberFor(doc.date,journalId),type:"journal",date:doc.date,description:"إشعار دائن "+String(doc.number||"")+" — "+String(doc.partyName||""),reference:String(doc.number||""),sourceType:"creditNote",sourceId:docId,currency:"EGP",lines:(doc.postingLines||[]).map(line=>Object.assign({},line)),status:"posted",createdAt:doc.createdAt,createdBy:doc.createdBy,approvedAt:now,approvedBy:claims.sub,postedAt:now};
   const validation=validateJournal(journal,chart,centers);
   if(validation.errors.length)throw new Error(validation.errors.join("؛ "));
   const updates=journalUpdates(journal);
   const returnLines=(doc.lines||[]).filter(line=>line&&line.kind==="stock"&&(Math.abs(Number(line.stockMovementQuantity||0))>0.0001||Math.abs(Number(line.stockMovementValue||0))>0.01));
   if(returnLines.length){
    const balances=(await adminRead("inventory/balances"))||{};
    const groups=new Map();
    const purchaseReturn=doc.invoiceType==="purchase";
    returnLines.forEach(line=>{const movedQty=Number(line.stockMovementQuantity||0),movedValue=Number(line.stockMovementValue||0);if(Math.abs(movedQty)<0.0001&&Math.abs(movedValue)<0.01)return;const key=String(line.warehouseCode||"default")+"|"+String(line.itemCode||"");const group=groups.get(key)||{warehouseCode:String(line.warehouseCode||"default"),itemCode:String(line.itemCode||""),quantity:0,value:0};group.quantity=rnd(group.quantity+movedQty);group.value=rnd(group.value+movedValue);groups.set(key,group);});
    for(const [key,group] of groups){
     const stock=balances[group.warehouseCode]&&balances[group.warehouseCode][group.itemCode]||{quantity:0,value:0,averageCost:0};
     const oldQty=Number(stock.quantity||0),oldValue=Number(stock.value||0),nextQty=rnd(oldQty+group.quantity),nextValue=rnd(oldValue+group.value);
     if(nextQty<-0.005||nextValue<-0.01)throw new Error("الإشعار سيؤدي إلى رصيد مخزون سالب للصنف "+group.itemCode+" في المخزن "+group.warehouseCode+".");
     const unitCost=group.quantity>0?rnd(group.value/group.quantity):0;
     const movementId=uid("MOV");
     updates["inventory/balances/"+group.warehouseCode+"/"+group.itemCode]={quantity:nextQty,value:nextValue,averageCost:nextQty>0.005?rnd(nextValue/nextQty):0,updatedAt:now};
     updates["inventory/movements/"+movementId]={id:movementId,date:doc.date,kind:group.quantity< -0.0001?"purchaseReturn":group.quantity>0.0001?"saleReturn":"supplierPriceAdjustment",quantity:group.quantity,value:group.value,unitCost:Math.abs(group.quantity)>0.005?rnd(Math.abs(group.value/group.quantity)):0,itemCode:group.itemCode,warehouseCode:group.warehouseCode,journalId:journalId,creditNoteId:docId,creditNoteNumber:String(doc.number||""),sourceInvoiceId:String(doc.sourceInvoiceId||""),createdAt:now,createdBy:claims.sub};
    }
   }
   const source=await adminRead("documents/"+id(doc.sourceInvoiceId));
   if(!source||source.type!=="invoice"||source.status!=="posted")throw new Error("الفاتورة المصدر لم تعد مرحّلة؛ لا يمكن ترحيل الإشعار.");
   const credited=Object.assign({},source.creditedLines&&typeof source.creditedLines==="object"?source.creditedLines:{});
   (doc.lines||[]).forEach(line=>{const key=String(line.sourceLineIndex),current=credited[key]||{quantity:0,amount:0};credited[key]={quantity:rnd(Number(current.quantity||0)+Number(line.quantity||0)),amount:rnd(Number(current.amount||0)+Number(line.amount||0))};});
   updates["documents/"+source.id+"/creditedLines"]=credited;
   updates["documents/"+source.id+"/creditedTotal"]=rnd(Number(source.creditedTotal||0)+Number(doc.totals&&doc.totals.total||0));
   updates["documents/"+source.id+"/creditNoteIds"]=[...new Set([...(Array.isArray(source.creditNoteIds)?source.creditNoteIds:[]),docId])];
   updates["documents/"+docId+"/status"]="posted";
   updates["documents/"+docId+"/journalId"]=journalId;
   updates["documents/"+docId+"/journalNumber"]=journal.number;
   updates["documents/"+docId+"/approvedAt"]=now;
   updates["documents/"+docId+"/approvedBy"]=claims.sub;
   updates["documents/"+docId+"/postedAt"]=now;
   updates["reviewQueue/"+docId]=null;
   updates["audit/"+uid("AUD")]={action:"approve_and_post_credit_note",documentId:docId,journalId:journalId,sourceInvoiceId:String(source.id),uid:claims.sub,createdAt:now};
   await adminPatch(updates);
   return {success:true,id:docId,status:"posted",journalId:journalId,journalNumber:journal.number};
  }

  const lockType=doc.type==="invoice"?"invoice":doc.type==="cash"?"cash":doc.type==="bankLine"?"bankLine":"";
  if(lockType){
   const sourceLock=await adminRead("sourceLocks/"+lockType+"_"+docId);
   if(sourceLock&&sourceLock.journalId){
    const postedJournal=await adminRead("journals/"+id(sourceLock.journalId));
    if(!postedJournal||postedJournal.status!=="posted")throw new Error("يوجد قفل ترحيل للمستند لكن القيد المرحّل غير موجود أو غير مكتمل. أوقف الاعتماد وراجع سجل النظام قبل أي تعديل.");
    const alreadyPosted={};
    alreadyPosted["documents/"+docId+"/status"]="posted";
    alreadyPosted["documents/"+docId+"/journalId"]=postedJournal.id||sourceLock.journalId;
    alreadyPosted["documents/"+docId+"/approvedAt"]=doc.approvedAt||postedJournal.approvedAt||sourceLock.postedAt||now;
    alreadyPosted["documents/"+docId+"/approvedBy"]=doc.approvedBy||postedJournal.approvedBy||"";
    alreadyPosted["documents/"+docId+"/postedAt"]=doc.postedAt||postedJournal.postedAt||sourceLock.postedAt||now;
    alreadyPosted["reviewQueue/"+docId]=null;
    alreadyPosted["audit/"+uid("AUD")]={action:"reconcile_existing_posted_workflow",documentId:docId,journalId:postedJournal.id||sourceLock.journalId,uid:claims.sub,createdAt:now};
    await adminPatch(alreadyPosted);
    return {success:true,status:"posted",journalId:postedJournal.id||sourceLock.journalId,reconciled:true};
   }
  }
  if(doc.type==="invoice"&&doc.status==="duplicate_review"&&doc.fingerprint){
   const existingDuplicate=await resolveInvoiceFingerprintDuplicate(doc.fingerprint,docId);
   if(!existingDuplicate.documentId){
    doc.status="pending_review";doc.duplicateOf="";doc.warnings=[];
    if(existingDuplicate.stale)await adminPatch({["documentFingerprints/"+doc.fingerprint]:null});
   }
  }
  if(!["pending_review","duplicate_review"].includes(doc.status))throw new Error("المستند ليس في قائمة المراجعة");
  if(decision==="approve"&&doc.status==="duplicate_review"&&doc.duplicateOf)throw new Error("هذه الحركة مكررة محتملة. لا تعتمدها إلا باستخدام قرار اعتماد التكرار الصريح.");
  if(decision==="approveDuplicate"&&doc.status!=="duplicate_review")throw new Error("هذا المستند ليس تكرارًا محتملاً.");
  if(decision==="reject"||decision==="return"){
   const status=decision==="reject"?"rejected":"needs_correction",u={};let sourceRootUpdate=null,secondaryRootUpdate=null;
   u["documents/"+docId+"/status"]=status;u["documents/"+docId+"/reviewReason"]=txt(body.reason,1000);u["documents/"+docId+"/reviewedBy"]=claims.sub;u["documents/"+docId+"/reviewedAt"]=now;u["reviewQueue/"+docId]=null;
   if(doc.type==="journal"&&doc.sourceType==="dueCollectionSettlement"&&doc.dueCollectionKey){
    const collectionKey=id(doc.dueCollectionKey),collection=await adminRead("dueCollectionActions/"+collectionKey);
    if(collection&&String(collection.settlementJournalId||"")===String(docId)){
     u["dueCollectionActions/"+collectionKey]=decision==="reject"
      ?{...collection,status:"open",settlementJournalId:"",lastSettlementJournalId:docId,lastSettlementStatus:"rejected",settlementReviewReason:txt(body.reason,1000),updatedAt:now,updatedBy:claims.sub}
      :{...collection,status:"needs_correction",settlementJournalId:docId,settlementReviewReason:txt(body.reason,1000),updatedAt:now,updatedBy:claims.sub};
    }
   }
   u["audit/"+uid("AUD")]={action:status,documentId:docId,uid:claims.sub,createdAt:now};
   if(doc.sourceType==="journalRevision"&&doc.revisionOf&&decision==="reject"){
    u["journals/"+id(doc.revisionOf)+"/pendingRevisionId"]=null;
    u["journals/"+id(doc.revisionOf)+"/revisionRejectedAt"]=now;
    u["journals/"+id(doc.revisionOf)+"/revisionRejectedBy"]=claims.sub;
   }
   if(doc.type==="journal"&&!["invoice","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","journalReversal","journalRevision"].includes(String(doc.sourceType||""))&&doc.relatedCogsJournalId){
    const cogsId=id(doc.relatedCogsJournalId),cogs=await adminRead("documents/"+cogsId);
    if(cogs&&cogs.type==="journal"&&cogs.sourceType==="stockIssue"&&["pending_review","needs_correction"].includes(String(cogs.status||""))){
     u["documents/"+cogsId+"/status"]=decision==="reject"?"rejected":"needs_correction";
     u["documents/"+cogsId+"/reviewReason"]="تم "+(decision==="reject"?"رفض":"إعادة") +" قيد المبيعات المرتبط؛ لا يمكن اعتماد تكلفة بضاعة مباعة دون قيد بيع معتمد.";
     u["documents/"+cogsId+"/reviewedBy"]=claims.sub;u["documents/"+cogsId+"/reviewedAt"]=now;u["reviewQueue/"+cogsId]=null;
     u["documents/"+docId+"/relatedCogsJournalId"]=null;u["journals/"+docId+"/relatedCogsJournalId"]=null;
     u["audit/"+uid("AUD")]={action:"close_linked_cogs_after_sales_rejection",salesJournalId:docId,cogsJournalId:cogsId,status:decision==="reject"?"rejected":"needs_correction",uid:claims.sub,createdAt:now};
    }
   }
   if(doc.type==="journal"&&doc.sourceType==="stockIssue"&&doc.stockIssueChange&&doc.stockIssueChange.sourceSalesJournalId){
    const salesId=id(doc.stockIssueChange.sourceSalesJournalId),sales=await adminRead("documents/"+salesId);
    if(sales&&String(sales.relatedCogsJournalId||"")===String(docId)){
     u["documents/"+salesId+"/relatedCogsJournalId"]=null;u["journals/"+salesId+"/relatedCogsJournalId"]=null;
     u["documents/"+salesId+"/cogsJournalPostedAt"]=null;u["journals/"+salesId+"/cogsJournalPostedAt"]=null;
    }
   }
   if(doc.type==="journal"&&doc.reversalOf&&decision==="reject"){
    const originalId=id(doc.reversalOf);
    if(String(await adminRead("journals/"+originalId+"/reversalJournalId")||"")===String(docId)){
     u["journals/"+originalId+"/reversalJournalId"]=null;
     u["journals/"+originalId+"/reversalRejectedAt"]=now;
     u["journals/"+originalId+"/reversalRejectedBy"]=claims.sub;
     u["journals/"+originalId+"/reversalRequestStatus"]="rejected";
    }
   }
   if(doc.type==="journal"&&doc.sourceType==="hrPayroll"&&doc.sourceId&&adminPatchRootAt){
    const payrollId=id(doc.sourceId),payrollPath="hr/payrollRuns/"+payrollId,payrollRun=await adminReadRoot(payrollPath);
    if(!payrollRun||payrollRun.status!=="finance_pending"||String(payrollRun.financialDocumentId||"")!==String(docId))throw new Error("كشف المرتبات المصدر غير مرتبط بمستند المراجعة الحالي؛ لم يتم تحديث حالة المرتبات.");
    sourceRootUpdate={path:payrollPath,value:Object.assign({},payrollRun,{
      status:decision==="reject"?"finance_rejected":"finance_returned",
      financialStatus:status,financialReviewReason:txt(body.reason,1000),
      financialReviewedAt:now,financialReviewedBy:claims.sub,
      lastFinancialDocumentId:docId,financialDocumentId:"",
      approvalHistory:[...(payrollRun.approvalHistory||[]),{action:decision==="reject"?"financial_rejected":"financial_returned",at:now,by:claims.sub,documentId:docId,note:txt(body.reason,1000)}]
    })};
   }
   if(doc.type==="journal"&&doc.sourceType==="projectEvent"&&doc.sourceId&&adminPatchRootAt){
    const separator=String(doc.sourceId).lastIndexOf("--");
    if(separator>0)sourceRootUpdate={path:"projects/"+id(doc.sourceId.slice(0,separator))+"/events/"+id(doc.sourceId.slice(separator+2)),value:{accountingStatus:status,accountingReviewReason:txt(body.reason,1000),accountingReviewedAt:now,accountingReviewedBy:claims.sub}};
   }else if(doc.type==="journal"&&doc.sourceType==="cashCustody"&&doc.sourceId&&adminPatchRootAt){
    const separator=String(doc.sourceId).indexOf("--");
    if(separator>0){
     const ownerUid=id(doc.sourceId.slice(0,separator)),transactionId=id(doc.sourceId.slice(separator+2)),sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId,custody=adminReadRoot?await adminReadRoot(sourcePath):null;
     sourceRootUpdate={path:sourcePath,value:{financialReviewStatus:status,financialReviewReason:txt(body.reason,1000),financialReviewedAt:now,financialReviewedBy:claims.sub}};
     if(custody&&custody.reversalOf){
      const originalPath="cashCustodies/"+ownerUid+"/transactions/"+id(custody.reversalOf),original=adminReadRoot?await adminReadRoot(originalPath):null;
      if(original&&String(original.reversalTransactionId||"")===transactionId)secondaryRootUpdate=[{path:originalPath,value:{reversalTransactionId:null,reversalRejectedAt:now,reversalRejectedBy:claims.sub,reversalReviewReason:txt(body.reason,1000)}}];
      if(custody&&custody.linkedProjectEventId&&custody.projectCode)secondaryRootUpdate=(Array.isArray(secondaryRootUpdate)?secondaryRootUpdate:[]).concat([{path:"projects/"+id(custody.projectCode)+"/events/"+id(custody.linkedProjectEventId),value:{status:status==="rejected"?"needs_correction":status,accountingStatus:status,accountingReviewReason:txt(body.reason,1000),accountingReviewedAt:now,accountingReviewedBy:claims.sub}}]);
     }
    }
   }else if(doc.type==="journal"&&doc.sourceType==="cashCustodyTransfer"&&doc.sourceId&&adminPatchRootAt){
    const ownerUid=id(doc.ownerUid),transactionId=id(doc.custodyTransactionId),transferId=id(doc.custodyTransferId);
    if(!ownerUid||!transactionId||!transferId)throw new Error("مرجع تحويل العهدة غير صالح.");
    const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId;
    const source=adminReadRoot?await adminReadRoot(sourcePath):null,transfer=source&&source.cashCustodyTransfer||{};
    if(!source||transfer.pendingJournalId!==docId||transfer.transferId!==transferId)throw new Error("طلب التحويل لا يطابق الحركة الأصلية.");
    sourceRootUpdate={path:sourcePath,value:{
     "cashCustodyTransfer/pending":false,"cashCustodyTransfer/pendingJournalId":null,
     "cashCustodyTransfer/lastReviewStatus":status,"cashCustodyTransfer/lastReviewReason":txt(body.reason,1000),
     ["cashCustodyTransferHistory/"+transferId+"/status"]:status,
     ["cashCustodyTransferHistory/"+transferId+"/reviewedAt"]:now,
     ["cashCustodyTransferHistory/"+transferId+"/reviewedBy"]:claims.sub,
     ["cashCustodyTransferHistory/"+transferId+"/reviewReason"]:txt(body.reason,1000)
    }};
    const mirrorId=id(doc.custodyMirrorId),destinationOwnerUid=id(doc.destinationOwnerUid);
    if(mirrorId&&destinationOwnerUid)secondaryRootUpdate={path:"cashCustodies/"+destinationOwnerUid+"/transactions/"+mirrorId,value:{status:"rejected",financialReviewStatus:status,financialReviewReason:txt(body.reason,1000)}};
  }else if(doc.type==="journal"&&doc.sourceType==="partnerCurrentAccountTransfer"&&doc.sourceId&&adminPatchRootAt){
    const sourceId=String(doc.sourceId),first=sourceId.indexOf("--"),last=sourceId.lastIndexOf("--");
    if(first<=0||last<=first+2)throw new Error("مرجع تحويل جاري الشريك غير صالح.");
    const ownerUid=id(sourceId.slice(0,first)),transactionId=id(sourceId.slice(first+2,last)),transferId=id(sourceId.slice(last+2));
    sourceRootUpdate={path:"cashCustodies/"+ownerUid+"/transactions/"+transactionId,value:{
     "partnerCurrentAccountTransfer/pending":false,
     "partnerCurrentAccountTransfer/pendingJournalId":null,
     "partnerCurrentAccountTransfer/pendingTransferId":null,
     "partnerCurrentAccountTransfer/pendingDirection":null,
     "partnerCurrentAccountTransfer/lastReviewStatus":status,
     "partnerCurrentAccountTransfer/lastReviewReason":txt(body.reason,1000),
     ["partnerCurrentAccountTransferHistory/"+transferId+"/status"]:status,
     ["partnerCurrentAccountTransferHistory/"+transferId+"/reviewedAt"]:now,
     ["partnerCurrentAccountTransferHistory/"+transferId+"/reviewedBy"]:claims.sub,
     ["partnerCurrentAccountTransferHistory/"+transferId+"/reviewReason"]:txt(body.reason,1000)
    }};
   }else if(doc.type==="journal"&&doc.sourceType==="partnerCurrentAccountExpenseCorrection"&&doc.sourceId&&adminPatchRootAt){
    const sourceId=String(doc.sourceId),first=sourceId.indexOf("--"),last=sourceId.lastIndexOf("--");
    if(first<=0||last<=first+2)throw new Error("مرجع تصحيح جاري الشريك غير صالح.");
    const ownerUid=id(sourceId.slice(0,first)),transactionId=id(sourceId.slice(first+2,last)),correctionId=id(sourceId.slice(last+2));
    const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId,source=adminReadRoot?await adminReadRoot(sourcePath):null,transfer=source&&source.partnerCurrentAccountTransfer||{};
    if(!source||transfer.expenseCorrectionPendingJournalId!==docId)throw new Error("طلب تصحيح المصروف لا يطابق الحركة الأصلية.");
    sourceRootUpdate={path:sourcePath,value:{
     "partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId":null,
     "partnerCurrentAccountTransfer/expenseCorrectionStatus":status,
     "partnerCurrentAccountTransfer/expenseCorrectionReason":txt(body.reason,1000),
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/status"]:status,
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/reviewedAt"]:now,
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/reviewedBy"]:claims.sub,
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/reviewReason"]:txt(body.reason,1000)
    }};
   }
await persistFinancialReviewUpdates(u,sourceRootUpdate,secondaryRootUpdate,adminPatch,adminPatchRoot,adminPatchRootAt);
   return {success:true,status};
  }
  if(decision!=="approve"&&decision!=="approveDuplicate")throw new Error("قرار المراجعة غير صحيح");const updates={};let j,sourceRootUpdate=null,secondaryRootUpdate=null;
  if(doc.type==="journal"){
   const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
   const chequeSettlements=Array.isArray(doc.chequeSettlements)?doc.chequeSettlements:(doc.chequeSettlement?[doc.chequeSettlement]:[]);
   if(chequeSettlements.some(settlement=>settlement&&settlement.status==="matched")){
    const [postedChequeJournals,existingChequeDocuments]=await Promise.all([adminRead("journals"),adminRead("documents")]);
    const currentRegister=buildChequeMatchRegister(postedChequeJournals||{},existingChequeDocuments||{},docId,chart);
    for(const settlement of chequeSettlements){
     if(!settlement||settlement.status!=="matched")continue;
     const currentMatch=findOutstandingCheque(currentRegister,settlement.checkNumber,settlement.direction,settlement.amount);
     if(currentMatch.status!=="matched"||String(currentMatch.sourceJournalId||"")!==String(settlement.sourceJournalId||"")||String(currentMatch.accountCode||"")!==String(settlement.accountCode||""))throw new Error("الشيك رقم "+String(settlement.checkNumber||"")+" لم يعد متاحًا على حسابه الأصلي "+String(settlement.accountCode||"")+" أو تم ربطه بحركة أخرى. لم يتم اعتماد القيد.");
     reserveChequeMatch(currentRegister,currentMatch);
    }
   }
   if(doc.sourceType==="legacyImport"&&(doc.warnings||[]).length>0&&!doc.sourceWarningsAcknowledgedAt)throw new Error("يجب مراجعة ملاحظات استيراد الأرشيف وتأكيد معالجتها قبل اعتماد القيد.");
   const hasInventoryControlEffect=(doc.lines||[]).some(line=>String(line.accountCode||"")==="1300"&&(Math.abs(Number(line.debit||0))>0.005||Math.abs(Number(line.credit||0))>0.005));
   const linkedInventorySources=new Set(["invoice","creditNote","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","legacyImport"]);
   if(hasInventoryControlEffect&&!doc.inventoryMovementChange&&!doc.stockIssueChange&&!doc.inventoryMovementReversal&&!doc.inventoryOpeningBalancesChange&&!doc.inventoryOpeningBalancesReversal&&!linkedInventorySources.has(String(doc.sourceType||"")))throw new Error("لا يمكن اعتماد قيد على حساب المخزون 1300 دون ربطه بحركة مخزنية. استخدم شاشة المخازن لإنشاء الحركة والقيد معًا.");
   if(doc.stockIssueChange)validateStockIssueApprovalFields(doc,chart);
   const v=validateJournal(doc,chart,centers);
   v.errors.push(...await financingPartyRegistryErrors(doc.lines,adminRead));
   v.errors.push(...await securityDepositPartyRegistryErrors(doc.lines,chart,adminRead));
   const linkedInvoiceDocumentUpdates=[];
   if(doc.sourceType!=="journalRevision"){
    const invoiceAllocationGroups=new Map();
    for(const line of Array.isArray(doc.lines)?doc.lines:[]){
     if(!line||!line.linkedInvoiceId)continue;
     const accountCode=String(line.accountCode||""),partyType=String(line.partyType||""),partyId=String(line.partyId||"");
     const customerSettlement=accountCode==="1210"&&partyType==="customer"&&Number(line.credit||0)>0&&Number(line.debit||0)===0;
     const supplierSettlement=accountCode==="281"&&partyType==="vendor"&&Number(line.debit||0)>0&&Number(line.credit||0)===0;
     if(!customerSettlement&&!supplierSettlement)throw new Error("ربط الفاتورة مسموح فقط على سطر حساب العميل 1210 دائنًا أو المورد 281 مدينًا مع الطرف التحليلي المطابق.");
     const key=String(line.linkedInvoiceId)+"|"+partyType+"|"+partyId,group=invoiceAllocationGroups.get(key)||{id:String(line.linkedInvoiceId),partyType,partyId,amount:0,lines:[]};
     group.amount=rnd(group.amount+(customerSettlement?Number(line.credit||0):Number(line.debit||0)));
     group.lines.push(line);invoiceAllocationGroups.set(key,group);
    }
    for(const group of invoiceAllocationGroups.values()){
     const linked=await resolveOpenInvoiceLink(group.id,group.partyType,group.partyId);
     if(linked.outstanding<=0.009||group.amount>linked.outstanding+0.01)throw new Error("إجمالي القيد يتجاوز المتبقي على الفاتورة "+linked.number+"؛ المتبقي "+linked.outstanding.toFixed(2));
     group.lines.forEach(line=>{line.linkedInvoiceNumber=linked.number;line.linkedInvoiceSourceType=linked.sourceType;});
     if(linked.documentId)linkedInvoiceDocumentUpdates.push({id:linked.documentId,amount:group.amount});
    }
   }
   const isManualSalesJournal=!["invoice","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","journalReversal","journalRevision"].includes(String(doc.sourceType||""))&&(doc.lines||[]).some(line=>String(line.accountCode)==="1210"&&String(line.partyType||"")==="customer"&&Number(line.debit||0)>0)&&(doc.lines||[]).some(line=>String(line.accountCode)==="4100"&&Number(line.credit||0)>0);
   if(isManualSalesJournal){
    const linkedCogsRaw=txt(doc.relatedCogsJournalId||"",120),linkedCogsId=linkedCogsRaw?id(linkedCogsRaw):"",linkedCogs=linkedCogsId?(await adminRead("documents/"+linkedCogsId))||(await adminRead("journals/"+linkedCogsId)):null;
    if(!linkedCogs||linkedCogs.type!=="journal"||linkedCogs.sourceType!=="stockIssue"||String(linkedCogs.stockIssueChange&&linkedCogs.stockIssueChange.sourceSalesJournalId||"")!==String(docId)||!["pending_review","posted"].includes(String(linkedCogs.status||"")))throw new Error("لا يمكن اعتماد قيد المبيعات اليدوي قبل إنشاء قيد تكلفة بضاعة مباعة مرتبط به وتحديد بنود الصرف المخزني.");
   }
   if(v.errors.length)throw new Error(v.errors.join("؛ "));
   if(doc.sourceType==="journalRevision"&&doc.revisionOf){
    const originalId=id(doc.revisionOf),original=await adminRead("journals/"+originalId);
    if(!original||original.status!=="posted"||original.type!=="journal")throw new Error("القيد الأصلي لم يعد مرحّلًا؛ أوقف اعتماد التعديل وراجع ارتباط القيد.");
    if(String(original.pendingRevisionId||"")!==String(docId))throw new Error("طلب التعديل لم يعد هو الإصدار المعلّق المرتبط بالقيد الأصلي.");
    if(original.reversalJournalId||original.reversedByJournalId||original.revisedByJournalId)throw new Error("القيد الأصلي تم عكسه أو تعديله بطريق آخر. أوقف الاعتماد وراجع التسلسل المحاسبي.");
    const originalNumber=original.number||original.id;
    const reverseLines=(original.lines||[]).map(line=>({...line,debit:Number(line.credit||0),credit:Number(line.debit||0),description:txt(line.description||original.description||"",250)+" — عكس القيد الأصلي "+originalNumber}));
    const replacementLines=(doc.lines||[]).map(line=>({...line}));
    const combinedLines=reverseLines.concat(replacementLines),combinedBalance=balance(combinedLines);
    if(Math.abs(combinedBalance.difference)>0.01)throw new Error("قيد التعديل مع عكس الأصل غير متوازن. لم يتم ترحيل أي أثر.");
    j={...doc,id:docId,sourceType:"journalRevision",revisionOf:originalId,originalJournalNumber:originalNumber,
     description:"تعديل معتمد للقيد "+originalNumber+" — "+txt(doc.description||original.description||"",400),
     lines:combinedLines,status:"posted",balance:combinedBalance,approvedAt:now,approvedBy:claims.sub,postedAt:now,
     revisionNotes:txt(doc.revisionNotes,2000),revisionApprovedAt:now,revisionApprovedBy:claims.sub};
    Object.assign(updates,journalUpdates(j));
    updates["documents/"+docId]=j;updates["reviewQueue/"+docId]=null;
    updates["journals/"+originalId+"/pendingRevisionId"]=null;
    updates["journals/"+originalId+"/revisedByJournalId"]=docId;
    updates["journals/"+originalId+"/revisionApprovedAt"]=now;
    updates["journals/"+originalId+"/revisionApprovedBy"]=claims.sub;
    updates["audit/"+uid("AUD")]={action:"approve_posted_journal_revision",documentId:docId,originalJournalId:originalId,revisionNotes:j.revisionNotes,uid:claims.sub,createdAt:now};
   }else{
    j={...doc,status:"posted",approvedAt:now,approvedBy:claims.sub,postedAt:now};
    if(doc.sourceType==="dueCollectionSettlement"){
     const collectionKey=id(doc.dueCollectionKey||""),collection=await adminRead("dueCollectionActions/"+collectionKey);
     if(!collection||String(collection.settlementJournalId||"")!==String(docId)||!["pending_review","needs_correction"].includes(String(collection.status||"")))throw new Error("ارتباط قيد التحصيل/السداد ببند الاستحقاق غير مكتمل أو تغيرت حالته؛ لم يتم الترحيل.");
     updates["dueCollectionActions/"+collectionKey]={...collection,status:"completed",completedAt:now,completedBy:claims.sub,completedJournalId:docId,completedJournalNumber:j.number||docId,settlementReviewReason:"",updatedAt:now,updatedBy:claims.sub};
    }
    Object.assign(updates,journalUpdates(j));
    const chequeSettlements=Array.isArray(j.chequeSettlements)?j.chequeSettlements:(j.chequeSettlement?[j.chequeSettlement]:[]);
    for(const settlement of chequeSettlements){
     if(!settlement||settlement.status!=="matched")continue;
     const sourceJournalId=id(settlement.sourceJournalId),link={settlementJournalId:j.id,settlementJournalNumber:j.number,checkNumber:settlement.checkNumber,amount:Number(settlement.amount||0),accountCode:settlement.accountCode,direction:settlement.direction,settledAt:now,sourceJournalId,sourceType:settlement.sourceType||"manualJournal",partyName:settlement.partyName||"",bankLineNo:settlement.bankLineNo||""};
     updates["chequeSettlementLinks/"+sourceJournalId+"/"+j.id]=link;
     updates["journals/"+sourceJournalId+"/chequeSettlementLinks/"+j.id]=link;
     if(await adminRead("documents/"+sourceJournalId))updates["documents/"+sourceJournalId+"/chequeSettlementLinks/"+j.id]=link;
    }
    for(const link of linkedInvoiceDocumentUpdates){
     const source=await adminRead("documents/"+id(link.id));
     if(!source||source.type!=="invoice"||source.status!=="posted")throw new Error("الفاتورة المرتبطة تغيرت قبل اعتماد القيد.");
     const total=rnd(Number(source.total||source.totals&&source.totals.total||invoiceTotals(source).total||0)),paid=rnd(Number(source.paidAmount||0)+Number(link.amount||0));
     if(paid>total+0.01)throw new Error("إجمالي التسويات يتجاوز قيمة الفاتورة "+String(source.number||source.id)+".");
     updates["documents/"+link.id+"/paidAmount"]=paid;
     updates["documents/"+link.id+"/paymentStatus"]=paid+0.01>=total?"paid":"partially_paid";
     updates["documents/"+link.id+"/lastJournalAllocationId"]=docId;
    }
    if(doc.stockIssueChange){
      const change=doc.stockIssueChange,items=(await adminRead("items"))||{},balances=(await adminRead("inventory/balances"))||{};
      if(change.sourceSalesJournalId){
       const saleId=id(change.sourceSalesJournalId),sale=(await adminRead("documents/"+saleId))||(await adminRead("journals/"+saleId));
       if(!sale||sale.type!=="journal"||sale.status!=="posted")throw new Error("يجب اعتماد قيد المبيعات المرتبط أولًا قبل اعتماد قيد تكلفة البضاعة المباعة.");
       if(String(sale.relatedCogsJournalId||"")!==String(docId))throw new Error("رابط قيد تكلفة المبيعات لا يطابق القيد البيعي المرتبط.");
       updates["documents/"+saleId+"/cogsJournalPostedAt"]=now;updates["documents/"+saleId+"/cogsJournalPostedBy"]=claims.sub;
       updates["journals/"+saleId+"/cogsJournalPostedAt"]=now;updates["journals/"+saleId+"/cogsJournalPostedBy"]=claims.sub;
      }
      if(change.scope==="project"){
       const project=adminReadRoot?await adminReadRoot("projects/"+id(change.projectCode||"")):null;
       if(!project)throw new Error("المشروع المرتبط بأمر الصرف لم يعد موجودًا.");
      }
      const lineDebitByKey=new Map(),lineCreditByKey=new Map(),quantityByKey=new Map(),sourceRows=new Map();
      (doc.lines||[]).filter(line=>String(line.stockIssueId||"")===String(docId)).forEach(line=>{
       const itemCode=String(line.itemCode||""),warehouseCode=String(line.warehouseCode||"default"),key=warehouseCode+"|"+itemCode;
       if(!itemCode)throw new Error("سطر قيد الصرف فقد مرجع الصنف أو رقم أمر الصرف.");
       const item=items[itemCode];if(!item||item.active===false)throw new Error("الصنف "+itemCode+" لم يعد صالحًا للصرف.");
       const debit=Number(line.debit||0),credit=Number(line.credit||0),qty=Number(line.quantity||0);
       if(debit>0){
        const account=chart[String(line.accountCode||"")];
        if(!account||account.isGroup||account.active===false||account.type!=="expense")throw new Error("يجب أن يكون سطر مصروف الصرف حساب مصروف صالحًا.");
        lineDebitByKey.set(key,rnd((lineDebitByKey.get(key)||0)+debit));
       }
       if(credit>0){
        if(String(line.accountCode)!=="1300")throw new Error("يجب أن يكون الطرف الدائن في أمر الصرف حساب المخزون 1300.");
        lineCreditByKey.set(key,rnd((lineCreditByKey.get(key)||0)+credit));
        quantityByKey.set(key,(quantityByKey.get(key)||0)+qty);
       }
       if(!sourceRows.has(key))sourceRows.set(key,[]);
       sourceRows.get(key).push(line);
      });
      const movements=(await adminRead("inventory/movements"))||{};
      for(const [key,creditValue] of lineCreditByKey){
       const debitValue=lineDebitByKey.get(key)||0;
       if(Math.abs(debitValue-creditValue)>0.01)throw new Error("قيمة حساب المصروف لا تطابق قيمة المخزون المنصرف للصنف "+key+".");
       const [warehouseCode,itemCode]=key.split("|"),quantity=Number(quantityByKey.get(key)||0),snapshot=change.stockSnapshots&&change.stockSnapshots[key]||{},stock=balances[warehouseCode]&&balances[warehouseCode][itemCode]||{quantity:0,value:0,averageCost:0};
       if(Math.abs(Number(stock.quantity||0)-Number(snapshot.quantity||0))>0.005||Math.abs(Number(stock.value||0)-Number(snapshot.value||0))>0.01)throw new Error("رصيد الصنف "+itemCode+" تغير بعد إرسال أمر الصرف للمراجعة. أعد إنشاء أمر الصرف بعد تحديث المخزون.");
       if(quantity<=0||quantity>Number(stock.quantity||0)+0.005||creditValue>Number(stock.value||0)+0.01)throw new Error("الكمية أو التكلفة المعتمدة تتجاوز رصيد الصنف "+itemCode+" في المخزن.");
       const issueRows=(change.lines||[]).filter(row=>String(row.itemCode)===itemCode&&String(row.warehouseCode||"default")===warehouseCode),sourceQty=issueRows.reduce((sum,row)=>sum+Number(row.quantity||0),0);
       if(Math.abs(sourceQty-quantity)>0.005)throw new Error("كمية الصرف في القيد لا تطابق بيان الصرف للصنف "+itemCode+".");
       const remainingQty=Number(stock.quantity||0)-quantity,remainingValue=rnd(Number(stock.value||0)-creditValue),movementId=uid("MOV");
       updates["inventory/movements/"+movementId]={id:movementId,date:doc.date,kind:"sale",quantity:-quantity,value:-creditValue,unitCost:quantity?rnd(creditValue/quantity):0,itemCode,warehouseCode,stockIssueId:docId,journalId:docId,projectCode:change.projectCode||"",costCenterId:change.costCenterCode||change.projectCode||"",scope:change.scope,description:doc.description,createdAt:now,createdBy:claims.sub,stockIssueLines:issueRows,sourcePurchaseInvoices:Array.from(new Set(issueRows.flatMap(row=>(row.supplierAllocations||[]).map(source=>source.sourcePurchaseInvoiceId))))};
       updates["inventory/balances/"+warehouseCode+"/"+itemCode]={quantity:rnd(remainingQty),value:remainingValue,averageCost:remainingQty>0?rnd(remainingValue/remainingQty):0,updatedAt:now,updatedBy:claims.sub,lastStockIssueId:docId};
      }
      if(lineDebitByKey.size!==lineCreditByKey.size)throw new Error("بعض بنود الصرف لا تحتوي على طرف مقابل في حساب المخزون 1300.");
      j.stockIssueId=docId;j.stockIssueChange=change;j.stockIssueTotal=rnd(Array.from(lineCreditByKey.values()).reduce((sum,value)=>sum+value,0));
      updates["audit/"+uid("AUD")]={action:"approve_stock_issue",documentId:docId,journalId:docId,scope:change.scope,projectCode:change.projectCode||"",totalValue:j.stockIssueTotal,lineCount:change.lines.length,uid:claims.sub,createdAt:now};

     }

     if(doc.inventoryOpeningBalancesChange){
      const change=doc.inventoryOpeningBalancesChange,rows=Array.isArray(change.lines)?change.lines:[];
      if(!rows.length||String(change.date||"")!==String(doc.date||""))throw new Error("بيانات حركة المخزون الافتتاحي غير مكتملة أو تاريخها لا يطابق تاريخ القيد.");
      const [allMovements,balances,allJournals]=await Promise.all([adminRead("inventory/movements"),adminRead("inventory/balances"),adminRead("journals")]);
      const totalStock=inventorySubledgerTotal(balances||{}),currentLedger=inventoryLedgerControlValue(allJournals||{});
      if(Math.abs(totalStock.value-Number(change.totalStockValueSnapshot||0))>0.01||Math.abs(currentLedger-Number(change.inventoryLedgerValueSnapshot||0))>0.01)throw new Error("تغير إجمالي المخزون أو حساب 1300 بعد إرسال الأرصدة الافتتاحية للمراجعة. أعد المطابقة ثم أعد إدخال الأرصدة.");
      const lineDebit=(doc.lines||[]).filter(line=>String(line.accountCode)==="1300").reduce((sum,line)=>sum+Number(line.debit||0),0);
      const lineCredit=(doc.lines||[]).filter(line=>String(line.accountCode)==="1300").reduce((sum,line)=>sum+Number(line.credit||0),0);
      const expectedOpeningValue=rnd(rows.reduce((sum,line)=>sum+Number(line.value||0),0));
      if(Math.abs(lineDebit-expectedOpeningValue)>0.01||Math.abs(lineCredit)>0.01||Math.abs(expectedOpeningValue-Number(change.totalValue||0))>0.01)throw new Error("سطور حساب المخزون 1300 لا تطابق إجمالي أرصدة الأصناف والمخازن المرتبطة بالقيد.");
      const stagedMovements={...(allMovements||{})},stagedBalances={};
      for(const row of rows){
       const movementId=id(row.movementId||""),itemCode=id(row.itemCode||""),warehouseCode=id(row.warehouseCode||"default");
       if(!movementId||!itemCode)throw new Error("يوجد سطر مخزون افتتاحي بلا رقم حركة أو كود صنف.");
       const entries=inventoryMovementEntries(allMovements||{},warehouseCode,itemCode);
       if(inventoryMovementSignature(entries)!==String(row.movementSignature||""))throw new Error("حركات الصنف "+itemCode+" في المخزن "+warehouseCode+" تغيرت بعد إرسال القيد للمراجعة. أعد إدخال الرصيد الافتتاحي.");
       const stored=(balances&&balances[warehouseCode]&&balances[warehouseCode][itemCode])||{quantity:0,value:0,averageCost:0},snapshot=row.balanceSnapshot||{};
       if(Math.abs(Number(stored.quantity||0)-Number(snapshot.quantity||0))>0.005||Math.abs(Number(stored.value||0)-Number(snapshot.value||0))>0.01)throw new Error("رصيد الصنف "+itemCode+" في المخزن "+warehouseCode+" تغير بعد إرسال القيد للمراجعة.");
       if(stagedMovements[movementId])throw new Error("رقم حركة المخزون الافتتاحي مستخدم بالفعل.");
       const linkedMovement={...(row.afterMovement||{}),id:movementId,journalId:docId,openingBalanceJournalId:docId,openingBalance:true,sourceType:"openingBalance"};
       stagedMovements[movementId]=linkedMovement;
       const replay=replayInventoryMovements(stagedMovements,warehouseCode,itemCode,null);
       stagedBalances[warehouseCode+"|"+itemCode]={warehouseCode,itemCode,balance:replay.balance};
       updates["inventory/movements/"+movementId]=linkedMovement;
      }
      for(const entry of Object.values(stagedBalances)){
       updates["inventory/balances/"+entry.warehouseCode+"/"+entry.itemCode]={...entry.balance,updatedAt:now,updatedBy:claims.sub,lastOpeningBalanceJournalId:docId};
      }
      updates["audit/"+uid("AUD")]={action:"approve_opening_inventory_balances",documentId:docId,lineCount:rows.length,totalValue:expectedOpeningValue,uid:claims.sub,createdAt:now,items:rows.map(row=>({itemCode:row.itemCode,warehouseCode:row.warehouseCode,quantity:row.quantity,value:row.value,movementId:row.movementId}))};
     }

     if(doc.inventoryMovementReversal){
      const relation=doc.inventoryMovementReversal,originalId=id(doc.reversalOf||relation.originalJournalId||"");
      if(!originalId||String(relation.originalJournalId||"")!==originalId)throw new Error("بيانات ربط عكس حركة المخزون غير مكتملة.");
      const [originalJournal,originalDocument,allMovements,balances]=await Promise.all([
       adminRead("journals/"+originalId),adminRead("documents/"+originalId),adminRead("inventory/movements"),adminRead("inventory/balances")
      ]);
      const original=originalJournal||originalDocument;
      const plan=inventoryAdjustmentReversalPlan(original,{...doc,id:docId},allMovements||{},balances||{});
      if(String(relation.movementId||"")!==plan.movementId||String(relation.itemCode||"")!==plan.itemCode||String(relation.warehouseCode||"default")!==plan.warehouseCode)throw new Error("رابط حركة المخزون في القيد العكسي لا يطابق القيد الأصلي.");
      const relinkedMovement=relinkInventoryAdjustmentMovement(plan.movement,originalId);
      updates["inventory/movements/"+plan.movementId]={...relinkedMovement,reversedByJournalId:docId,reversedAt:now,reversalReason:"عكس قيد تسوية المخزون",updatedAt:now,updatedBy:claims.sub};
      updates["inventory/balances/"+plan.warehouseCode+"/"+plan.itemCode]={...plan.restoredBalance,updatedAt:now,updatedBy:claims.sub,lastInventoryAdjustmentReversalJournalId:docId};
      if(originalJournal){
       updates["journals/"+originalId+"/reversedByJournalId"]=docId;
       updates["journals/"+originalId+"/reversedAt"]=now;
       updates["journals/"+originalId+"/inventoryMovementReversalAppliedAt"]=now;
      }
      if(originalDocument){
       updates["documents/"+originalId+"/reversedByJournalId"]=docId;
       updates["documents/"+originalId+"/reversedAt"]=now;
       updates["documents/"+originalId+"/inventoryMovementReversalAppliedAt"]=now;
      }
      updates["audit/"+uid("AUD")]={action:"approve_inventory_adjustment_journal_reversal",documentId:docId,originalJournalId:originalId,movementId:plan.movementId,relinkedFromJournalIds:relinkedMovement.legacyJournalReferences||[],itemCode:plan.itemCode,warehouseCode:plan.warehouseCode,stockDelta:plan.stockDelta,uid:claims.sub,createdAt:now};
     }
     if(doc.inventoryOpeningBalancesReversal){
      const relation=doc.inventoryOpeningBalancesReversal,originalId=id(doc.reversalOf||relation.originalJournalId||"");
      if(!originalId||String(relation.originalJournalId||"")!==originalId)throw new Error("بيانات عكس أرصدة المخزون الافتتاحية غير مكتملة.");
      const [originalJournal,originalDocument,allMovements,balances]=await Promise.all([
       adminRead("journals/"+originalId),adminRead("documents/"+originalId),adminRead("inventory/movements"),adminRead("inventory/balances")
      ]);
      const original=originalJournal||originalDocument,originalChange=original&&original.inventoryOpeningBalancesChange;
      const expectedRows=Array.isArray(originalChange&&originalChange.lines)?originalChange.lines:[],relatedRows=Array.isArray(relation.movements)?relation.movements:[];
      if(!expectedRows.length||expectedRows.length!==relatedRows.length)throw new Error("القيد الأصلي لا يحتوي على نفس روابط أصناف المخزون المطلوب عكسها.");
      const expectedIds=new Set(expectedRows.map(row=>String(row.movementId||"")));
      if(relatedRows.some(row=>!expectedIds.has(String(row&&row.movementId||""))))throw new Error("روابط حركات المخزون في القيد العكسي لا تطابق القيد الأصلي.");
      const stagedMovements={...(allMovements||{})},groups=new Map();
      for(const reference of relatedRows){
       const movementId=id(reference.movementId||""),itemCode=id(reference.itemCode||""),warehouseCode=id(reference.warehouseCode||"default"),movement=stagedMovements[movementId];
       if(!movement||!inventoryMovementIsActive(movement)||String(movement.openingBalanceJournalId||movement.journalId||"")!==originalId||String(movement.itemCode||"")!==itemCode||String(movement.warehouseCode||"default")!==warehouseCode)throw new Error("حركة الرصيد الافتتاحي للصنف "+itemCode+" في المخزن "+warehouseCode+" غير موجودة أو لم تعد مرتبطة بالقيد الأصلي.");
       stagedMovements[movementId]={...movement,reversedByJournalId:docId,reversedAt:now,reversalReason:"عكس قيد المخزون الافتتاحي",updatedAt:now,updatedBy:claims.sub};
       const key=warehouseCode+"|"+itemCode;
       groups.set(key,{warehouseCode,itemCode});
       updates["inventory/movements/"+movementId]=stagedMovements[movementId];
      }
      for(const group of groups.values()){
       const replay=replayInventoryMovements(stagedMovements,group.warehouseCode,group.itemCode,null);
       updates["inventory/balances/"+group.warehouseCode+"/"+group.itemCode]={...replay.balance,updatedAt:now,updatedBy:claims.sub,lastOpeningBalanceReversalJournalId:docId};
      }
      if(originalJournal){
       updates["journals/"+originalId+"/reversedByJournalId"]=docId;
       updates["journals/"+originalId+"/reversedAt"]=now;
       updates["journals/"+originalId+"/inventoryMovementReversalAppliedAt"]=now;
      }
      if(originalDocument){
       updates["documents/"+originalId+"/reversedByJournalId"]=docId;
       updates["documents/"+originalId+"/reversedAt"]=now;
       updates["documents/"+originalId+"/inventoryMovementReversalAppliedAt"]=now;
      }
      updates["audit/"+uid("AUD")]={action:"approve_opening_inventory_balance_reversal",documentId:docId,originalJournalId:originalId,movementCount:relatedRows.length,uid:claims.sub,createdAt:now};
     }

     if(doc.inventoryMovementChange){
     const change=doc.inventoryMovementChange,warehouseCode=id(change.warehouseCode),itemCode=id(change.itemCode),movementId=id(change.movementId);
     const [allMovements,balances,allJournals]=await Promise.all([adminRead("inventory/movements"),adminRead("inventory/balances"),adminRead("journals")]);
     const currentSignature=inventoryMovementSignature(inventoryMovementEntries(allMovements||{},warehouseCode,itemCode));
     if(currentSignature!==String(change.movementSignature||""))throw new Error("حركات الصنف تغيرت بعد إرسال طلب التعديل. أعد فتح حركة المخزن وأرسل التسوية مرة أخرى.");
     const stored=(balances&&balances[warehouseCode]&&balances[warehouseCode][itemCode])||{quantity:0,value:0,averageCost:0},snapshot=change.balanceSnapshot||{};
     if(Math.abs(Number(stored.quantity||0)-Number(snapshot.quantity||0))>0.005||Math.abs(Number(stored.value||0)-Number(snapshot.value||0))>0.01)throw new Error("رصيد الصنف تغير بعد إرسال الطلب. حدّث حركة المخزن ثم أعد طلب التسوية.");
     const totalStock=inventorySubledgerTotal(balances||{});
     if(Math.abs(totalStock.value-Number(change.totalStockValueSnapshot||0))>0.01)throw new Error("إجمالي قيمة المخزون تغير بعد إرسال الطلب. أعد مطابقة الأرصدة قبل الاعتماد.");
     const currentLedger=inventoryLedgerControlValue(allJournals||{});
     if(Math.abs(currentLedger-Number(change.inventoryLedgerValueSnapshot||0))>0.01)throw new Error("حساب المخزون 1300 تغير بعد إرسال الطلب. أعد طلب التسوية حتى لا ينشأ فرق محاسبي.");
     const replay=replayInventoryMovements(allMovements||{},warehouseCode,itemCode,{mode:change.mode,movementId,afterMovement:change.afterMovement,allowZeroQuantityRoundingResidual:change.allowZeroQuantityRoundingResidual===true});
     const proposedTotal=rnd(totalStock.value-Number(stored.value||0)+Number(replay.balance.value||0)),expectedDelta=rnd(proposedTotal-currentLedger);
     const lineDebit=(doc.lines||[]).filter(line=>String(line.accountCode)==="1300").reduce((sum,line)=>sum+Number(line.debit||0),0);
     const lineCredit=(doc.lines||[]).filter(line=>String(line.accountCode)==="1300").reduce((sum,line)=>sum+Number(line.credit||0),0);
     if(Math.abs(lineDebit-Math.max(0,expectedDelta))>0.01||Math.abs(lineCredit-Math.max(0,-expectedDelta))>0.01)throw new Error("قيمة قيد التسوية لا تطابق فرق المخزون الحالي. أعد إنشاء الطلب.");
     if(change.mode==="deleteMovement")updates["inventory/movements/"+movementId]=null;
     else if(change.afterMovement)updates["inventory/movements/"+movementId]={...change.afterMovement,journalId:docId,inventoryAdjustmentJournalId:docId};
     updates["inventory/balances/"+warehouseCode+"/"+itemCode]={...replay.balance,updatedAt:now,updatedBy:claims.sub,lastInventoryAdjustmentJournalId:docId};
     updates["audit/"+uid("AUD")]={action:"approve_inventory_movement_change",documentId:docId,movementId,mode:change.mode,itemCode,warehouseCode,deltaValue:expectedDelta,uid:claims.sub,createdAt:now,before:change.beforeMovement||null,after:change.afterMovement||null};
    }
   }
  }
  else if(doc.type==="cash"){
   const amount=num(doc.amount),cash=txt(doc.cashAccountCode||"1110",32),movement=txt(doc.movementType||"",40),chart=(await adminRead("chartOfAccounts"))||{};
   const linkedInvoice=doc.linkedInvoiceId&&doc.linkedInvoiceSourceType!=="legacyJournal"?await adminRead("documents/"+id(doc.linkedInvoiceId)):null;
   let linkedInvoiceRemaining=0;
   if(doc.linkedInvoiceId){
    const expectedType=movement==="customer_receipt"?"sales":movement==="supplier_payment"?"purchase":"";
    if(!expectedType)throw new Error("نوع حركة الخزينة لا يسمح بربط فاتورة.");
    const linkedInfo=await resolveOpenInvoiceLink(doc.linkedInvoiceId,movement==="customer_receipt"?"customer":"vendor",doc.partyId);
    if(linkedInfo.invoiceType!==expectedType||linkedInfo.outstanding<=0.009)throw new Error("الفاتورة المرتبطة أصبحت مسددة أو لا تخص نوع الحركة والطرف المحددين.");
    linkedInvoiceRemaining=linkedInfo.outstanding;
    if(linkedInvoice&&linkedInvoice.status!=="posted")throw new Error("الفاتورة المرتبطة لم تعد معتمدة ومرحّلة.");
   }
   const cashProjectCode=txt(doc.projectCode||"",120);
   if(cashProjectCode){
    const project=adminReadRoot?await adminReadRoot("projects/"+cashProjectCode):null;
    if(!project)throw new Error("المشروع المرتبط بحركة الخزينة غير موجود. لم يتم ترحيل الحركة.");
    const centers=(await adminRead("costCenters"))||{};
    if(!centers[cashProjectCode])updates["costCenters/"+cashProjectCode]={code:cashProjectCode,name:txt(project.name||project.projectName||cashProjectCode,180),projectCode:cashProjectCode,isProjectCenter:true,active:true,createdAt:now,createdBy:doc.createdBy||claims.sub};
   }
   const validate=(code,type)=>{const account=chart[code];if(!account||account.isGroup||account.active===false||account.type!==type)throw new Error("الحساب المقابل غير صالح: "+code);return account;};
   let lines=[],custodyMirror=null,advanceRecord=null;
   if(movement==="customer_receipt"){
    if(!doc.partyId)throw new Error("اختر العميل قبل اعتماد التحصيل.");
    const ledger=await readAnalyticPartyLedger("customer",doc.partyId);
    const receivable=Object.values(ledger).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(row.accountCode==="1210"?Number(row.debit||0)-Number(row.credit||0):0),0),0);
    const settled=rnd(Math.min(amount,Math.max(0,doc.linkedInvoiceId?linkedInvoiceRemaining:receivable))),advance=rnd(amount-settled);
    doc.linkedInvoiceAppliedAmount=doc.linkedInvoiceId?settled:0;
    lines=[{accountCode:cash,debit:amount,credit:0,description:doc.description}];
    if(settled)lines.push({accountCode:"1210",debit:0,credit:settled,description:"تحصيل مقابل مديونية العميل — "+doc.description,partyType:"customer",partyId:doc.partyId,...(doc.linkedInvoiceId?{linkedInvoiceId:doc.linkedInvoiceId,linkedInvoiceNumber:doc.linkedInvoiceNumber,linkedInvoiceSourceType:doc.linkedInvoiceSourceType||""}:{})});
    if(advance)lines.push({accountCode:"2130",debit:0,credit:advance,description:"دفعة مقدمة من العميل — "+doc.description,partyType:"customer",partyId:doc.partyId});
   }else if(movement==="supplier_payment"){
    if(!doc.partyId)throw new Error("اختر المورد قبل اعتماد السداد.");
    const ledger=await readAnalyticPartyLedger("vendor",doc.partyId);
    const payable=Object.values(ledger).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(row.accountCode==="281"?Number(row.credit||0)-Number(row.debit||0):0),0),0);
    const settled=rnd(Math.min(amount,Math.max(0,doc.linkedInvoiceId?linkedInvoiceRemaining:payable))),advance=rnd(amount-settled);
    doc.linkedInvoiceAppliedAmount=doc.linkedInvoiceId?settled:0;
    lines=[];
    if(settled)lines.push({accountCode:"281",debit:settled,credit:0,description:"سداد مديونية المورد — "+doc.description,partyType:"vendor",partyId:doc.partyId,...(doc.linkedInvoiceId?{linkedInvoiceId:doc.linkedInvoiceId,linkedInvoiceNumber:doc.linkedInvoiceNumber,linkedInvoiceSourceType:doc.linkedInvoiceSourceType||""}:{})});
    if(advance)lines.push({accountCode:"1240",debit:advance,credit:0,description:"دفعة مقدمة للمورد — "+doc.description,partyType:"vendor",partyId:doc.partyId});
    lines.push({accountCode:cash,debit:0,credit:amount,description:doc.description});
   }else if(movement==="supplier_refund"){
    validate("1240","asset");
    const vendorLedger=await readAnalyticPartyLedger("vendor",doc.partyId);
    const supplierAdvanceBalance=Object.values(vendorLedger||{}).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(String(row.accountCode||"")==="1240"?Number(row.debit||0)-Number(row.credit||0):0),0),0);
    if(amount>supplierAdvanceBalance+0.01)throw new Error("قيمة رد المورد أكبر من رصيد الدفعات المقدمة المتاح. الرصيد الحالي: "+Math.max(0,supplierAdvanceBalance).toFixed(2));
    lines=[{accountCode:cash,debit:amount,credit:0,description:doc.description},{accountCode:"1240",debit:0,credit:amount,description:"استرداد دفعة مقدمة من المورد — "+doc.description,partyType:"vendor",partyId:doc.partyId}];
   }else if(movement==="customer_refund"){
    validate("2130","liability");
    const customerLedger=await readAnalyticPartyLedger("customer",doc.partyId);
    const customerAdvanceBalance=Object.values(customerLedger||{}).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(String(row.accountCode||"")==="2130"?Number(row.credit||0)-Number(row.debit||0):0),0),0);
    if(amount>customerAdvanceBalance+0.01)throw new Error("قيمة رد العميل أكبر من رصيد الدفعات المقدمة المتاح. الرصيد الحالي: "+Math.max(0,customerAdvanceBalance).toFixed(2));
    lines=[{accountCode:"2130",debit:amount,credit:0,description:"رد دفعة مقدمة إلى العميل — "+doc.description,partyType:"customer",partyId:doc.partyId},{accountCode:cash,debit:0,credit:amount,description:doc.description}];
   }else if(movement==="other_receipt"){
    const offset=id(doc.offsetAccountCode);validate(offset,"revenue");
    lines=[{accountCode:cash,debit:amount,credit:0,description:doc.description},{accountCode:offset,debit:0,credit:amount,description:doc.description,costCenterId:doc.costCenterId||doc.projectCode||"",projectCode:doc.projectCode||""}];
   }else if(movement==="other_payment"){
    const offset=id(doc.offsetAccountCode);validate(offset,"expense");
    lines=[{accountCode:offset,debit:amount,credit:0,description:doc.description,costCenterId:doc.costCenterId||doc.projectCode||"",projectCode:doc.projectCode||""},{accountCode:cash,debit:0,credit:amount,description:doc.description}];
   }else if(movement==="other"){
    const offset=id(doc.offsetAccountCode),incoming=doc.cashDirection==="in";
    validate(offset,incoming?"revenue":"expense");
    lines=incoming?
     [{accountCode:cash,debit:amount,credit:0,description:doc.description},{accountCode:offset,debit:0,credit:amount,description:doc.description,costCenterId:doc.costCenterId||doc.projectCode||"",projectCode:doc.projectCode||""}]:
     [{accountCode:offset,debit:amount,credit:0,description:doc.description,costCenterId:doc.costCenterId||doc.projectCode||"",projectCode:doc.projectCode||""},{accountCode:cash,debit:0,credit:amount,description:doc.description}];
   }else if(movement==="tax_payment"){
    const taxAccount=id(doc.taxAccountCode||"2110");
    if(!["2110","2120"].includes(taxAccount))throw new Error("كود حساب الضريبة غير معتمد لسداد الضرائب.");
    validate(taxAccount,"liability");
    lines=[{accountCode:taxAccount,debit:amount,credit:0,description:doc.description,reference:doc.reference},{accountCode:cash,debit:0,credit:amount,description:doc.description,reference:doc.reference}];
   }else if(movement==="vat_refund"){
    validate("1410","asset");
    lines=[{accountCode:cash,debit:amount,credit:0,description:doc.description,reference:doc.reference},{accountCode:"1410",debit:0,credit:amount,description:doc.description,reference:doc.reference}];
   }else if(movement==="cash_to_bank"){
    const bank=id(doc.bankAccountCode||"1120");validate(bank,"asset");
    lines=[{accountCode:bank,debit:amount,credit:0,description:doc.description},{accountCode:cash,debit:0,credit:amount,description:doc.description}];
   }else if(movement==="bank_to_cash"){
    const bank=id(doc.bankAccountCode||"1120");validate(bank,"asset");
    lines=[{accountCode:cash,debit:amount,credit:0,description:doc.description},{accountCode:bank,debit:0,credit:amount,description:doc.description}];
   }else if(["employee_custody","employee_custody_return","employee_advance","employee_advance_recovery","employee_advance_expense"].includes(movement)){
    if(profile.role!=="admin")throw new Error("اعتماد تحويلات العهد والسلف للعاملين يتطلب صلاحية مدير النظام.");
    const employeeUid=id(doc.employeeUid),employee=adminReadRoot?await adminReadRoot("users/"+employeeUid):null;
    if(!employee||!["active","نشط","مفعل","enabled"].includes(String(employee.status||"").toLowerCase()))throw new Error("المستخدم الداخلي غير موجود أو غير نشط.");
    const employeeName=txt(employee.fullName||employee.username||employee.email||employeeUid,120),custody=movement.startsWith("employee_custody"),expenseAdvance=movement==="employee_advance_expense",accountCode=custody?"1220":expenseAdvance?id(doc.employeeExpenseAccountCode||doc.offsetAccountCode||"6100"):"1230",partyType=custody?"employeeCustody":"employeeAdvance";
    validate(accountCode,expenseAdvance?"expense":"asset");
    const incoming=["employee_custody_return","employee_advance_recovery"].includes(movement);
    if(incoming){
     const ledger=await readAnalyticPartyLedger(partyType,employeeUid);
     let outstanding=0;
     Object.values(ledger).forEach(periodRows=>Object.values(periodRows||{}).forEach(entry=>{if(String(entry.accountCode||"")===String(accountCode))outstanding+=Number(entry.debit||0)-Number(entry.credit||0);}));
     if(amount>outstanding+0.01)throw new Error((custody?"قيمة الاسترداد أكبر من رصيد العهدة المستحق للموظف.":"قيمة تحصيل السلفة أكبر من رصيد السلفة المستحق على الموظف.")+" الرصيد الحالي: "+Math.max(0,outstanding).toFixed(2));
    }
    lines=incoming?
     [{accountCode:cash,debit:amount,credit:0,description:doc.description},{accountCode:accountCode,debit:0,credit:amount,description:doc.description,partyType,partyId:employeeUid}]:
     [{accountCode:accountCode,debit:amount,credit:0,description:doc.description,partyType,partyId:employeeUid},{accountCode:cash,debit:0,credit:amount,description:doc.description}];
    if(custody){
     const users=adminReadRoot?await adminReadRoot("users"):{};
     const companyOwnerUid=profile.role==="admin"?claims.sub:Object.keys(users||{}).find(uid=>users[uid]&&users[uid].role==="admin"&&["active","نشط","مفعل","enabled"].includes(String(users[uid].status||"").toLowerCase()));
     if(!companyOwnerUid)throw new Error("تعذر تحديد دفتر الشركة للعهدة الشخصية.");
     const sourceId=uid("CCY"),mirrorId=uid("CCY"),sourceType=incoming?"receipt":"expense",mirrorType=incoming?"expense":"receipt";
     const senderName=txt(profile.fullName||profile.username||profile.email,120),currency=txt(doc.currency||"EGP",8);
     const source={id:sourceId,ownerUid:companyOwnerUid,bookScope:"company",type:sourceType,amount,currency,date:doc.date,counterparty:employeeName,counterpartyType:"user",counterpartyUid:employeeUid,counterpartyCode:null,counterpartyName:employeeName,projectCode:doc.projectCode||"",reference:doc.reference||"",description:doc.description,status:"approved",createdBy:claims.sub,createdByName:senderName,createdAt:now,pairRole:"origin",pairGroupId:sourceId,linkedOwnerUid:employeeUid,linkedTransactionId:mirrorId};
     const mirror={id:mirrorId,ownerUid:employeeUid,bookScope:"personal",type:mirrorType,amount,currency,date:doc.date,counterparty:senderName,counterpartyType:"company",counterpartyUid:null,counterpartyCode:null,counterpartyName:senderName,projectCode:doc.projectCode||"",reference:doc.reference||"",description:"حركة عهدة مرتبطة: "+doc.description,status:"approved",createdBy:claims.sub,createdByName:senderName,createdAt:now,pairRole:"counterparty",pairGroupId:sourceId,linkedOwnerUid:companyOwnerUid,linkedTransactionId:sourceId};
     const notificationId=uid("CCN");
     const notification={id:notificationId,recipientUid:employeeUid,senderUid:claims.sub,senderName,amount,currency,date:doc.date,description:doc.description,bookScope:"personal",transactionId:mirrorId,pairGroupId:sourceId,createdAt:now,read:false};
     custodyMirror={companyOwnerUid,sourceId,mirrorId,employeeUid,source,mirror,notificationId,notification};
    }else{
     advanceRecord={id:doc.id,employeeUid,employeeName,kind:movement,amount,currency:doc.currency||"EGP",date:doc.date,reference:doc.reference||"",description:doc.description,expenseAccountCode:expenseAdvance?accountCode:"",isExpense:expenseAdvance,recoverable:!expenseAdvance,createdAt:now,createdBy:doc.createdBy,approvedAt:now,approvedBy:claims.sub,status:"posted"};
     updates["employeeAdvanceRecords/"+employeeUid+"/"+doc.id]=advanceRecord;
    }
   }else throw new Error("نوع حركة الخزينة غير مدعوم.");
   if(Array.isArray(doc.journalLines)&&doc.journalLines.length){
    const centers=(await adminRead("costCenters"))||{},editedLines=normalizeJournalAnalyticLines(doc.journalLines,chart).map(line=>String(line.accountCode)==="1120"?{...line,partyType:"bankAccount",partyId:DEFAULT_BANK_ACCOUNT_CODE,partyName:"بنك تنمية الصادرات المصري — جنيه مصري"}:line),editedCheck=validateJournal({date:doc.date,description:doc.description,lines:editedLines},chart,centers);
    if(editedCheck.errors.length)throw new Error("القيد المعدل غير صالح: "+editedCheck.errors.join("؛ "));
    const incoming=["customer_receipt","supplier_refund","other_receipt","vat_refund","bank_to_cash","employee_custody_return","employee_advance_recovery"].includes(movement)||(movement==="other"&&doc.cashDirection==="in"),cashDelta=editedLines.filter(line=>String(line.accountCode)===cash).reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0);
    if(Math.abs(cashDelta-(incoming?amount:-amount))>0.01)throw new Error("القيد المعدل لا يطابق مبلغ السند واتجاه الخزينة.");
    if(doc.linkedInvoiceId){
     const partyType=movement==="customer_receipt"?"customer":"vendor",controlCode=movement==="customer_receipt"?"1210":"281";
     const linkedInfo=await resolveOpenInvoiceLink(doc.linkedInvoiceId,partyType,doc.partyId);
     const controlLines=editedLines.filter(line=>String(line.accountCode)===controlCode);
     const controlAmount=controlLines.reduce((sum,line)=>sum+(controlCode==="1210"?Number(line.credit||0):Number(line.debit||0)),0);
     if(Math.abs(controlAmount-num(doc.linkedInvoiceAppliedAmount||0))>0.01||controlAmount>linkedInfo.outstanding+0.01)throw new Error("قيمة تسوية الفاتورة في القيد المعدل لا تطابق المتبقي المفتوح أو المبلغ المحدد للسند.");
     if(controlLines.some(line=>String(line.partyType||"")!==partyType||String(line.partyId||"")!==String(doc.partyId||"")))throw new Error("يجب الحفاظ على الطرف التحليلي المحدد للفاتورة في سطر حساب العميل أو المورد.");
     controlLines.forEach(line=>{line.linkedInvoiceId=doc.linkedInvoiceId;line.linkedInvoiceNumber=doc.linkedInvoiceNumber||linkedInfo.number;line.linkedInvoiceSourceType=doc.linkedInvoiceSourceType||linkedInfo.sourceType;});
    }
    if(movement==="employee_advance_expense"){
     const employeeExpenseAmount=editedLines.filter(line=>String(line.accountCode)===String(doc.employeeExpenseAccountCode||doc.offsetAccountCode||"")&&String(line.partyType||"")==="employeeAdvance"&&String(line.partyId||"")===String(doc.employeeUid||"")).reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0);
     if(Math.abs(employeeExpenseAmount-amount)>0.01)throw new Error("قيد سلفة المصروف يجب أن يتضمن كامل المبلغ على حساب المصروف والطرف التحليلي للموظف المحدد.");
    }
    lines=editedLines;
   }
   lines=normalizeJournalAnalyticLines(lines,chart).map(line=>String(line.accountCode)==="1120"?{...line,partyType:"bankAccount",partyId:DEFAULT_BANK_ACCOUNT_CODE,partyName:"بنك تنمية الصادرات المصري — جنيه مصري"}:line);
   const finalCashValidation=validateJournal({date:doc.date,description:doc.description,lines},chart,(await adminRead("costCenters"))||{});
   if(finalCashValidation.errors.length)throw new Error("قيد الخزينة غير صالح بعد ربط الحساب البنكي: "+finalCashValidation.errors.join("؛ "));
   j={id:uid("JRN"),date:doc.date,description:doc.description,reference:doc.reference||"",sourceType:"cash",sourceId:doc.id,currency:doc.currency||"EGP",lines,status:"posted",createdAt:doc.createdAt,createdBy:doc.createdBy,approvedAt:now,approvedBy:claims.sub,postedAt:now};
   Object.assign(updates,journalUpdates(j));
   if(advanceRecord){advanceRecord.journalId=j.id;advanceRecord.journalNumber=j.number||j.id;advanceRecord.documentNumber=doc.documentNumber||"";updates["employeeAdvanceRecords/"+advanceRecord.employeeUid+"/"+doc.id]=advanceRecord;}
   updates["documents/"+docId+"/movementType"]=movement;
   if(custodyMirror||advanceRecord){
    updates["documents/"+docId+"/employeeUid"]=doc.employeeUid;
    if(advanceRecord)updates["documents/"+docId+"/employeeAdvanceRecordId"]=advanceRecord.id;
   }
   if(custodyMirror){
    if(!adminPatchRoot)throw new Error("خدمة ربط العهد الشخصية غير متاحة.");
    const rootUpdates={};
    Object.entries(updates).forEach(([key,value])=>{rootUpdates["financial/"+key]=value;});
    rootUpdates["cashCustodies/"+custodyMirror.companyOwnerUid+"/transactions/"+custodyMirror.sourceId]=custodyMirror.source;
    rootUpdates["cashCustodies/"+custodyMirror.employeeUid+"/transactions/"+custodyMirror.mirrorId]=custodyMirror.mirror;
    rootUpdates["cashCustodyNotifications/"+custodyMirror.employeeUid+"/"+custodyMirror.notificationId]=custodyMirror.notification;
    rootUpdates["financial/documents/"+docId+"/status"]="posted";
    rootUpdates["financial/documents/"+docId+"/journalId"]=j.id;
    rootUpdates["financial/documents/"+docId+"/journalNumber"]=j.number;
    rootUpdates["financial/documents/"+docId+"/approvedAt"]=now;
    rootUpdates["financial/documents/"+docId+"/approvedBy"]=claims.sub;
    rootUpdates["financial/documents/"+docId+"/postedAt"]=now;
    rootUpdates["financial/reviewQueue/"+docId]=null;
    rootUpdates["financial/audit/"+uid("AUD")]={action:"approve_and_post",documentId:docId,journalId:j.id,uid:claims.sub,createdAt:now};
    rootUpdates["financial/audit/"+uid("AUD")]={action:"link_employee_custody",documentId:docId,journalId:j.id,employeeUid:custodyMirror.employeeUid,companyOwnerUid:custodyMirror.companyOwnerUid,uid:claims.sub,createdAt:now};
    await adminPatchRoot(rootUpdates);
    return {success:true,status:"posted",journalId:j.id,employeeCustodyLinked:true,pushNotification:{recipientUid:custodyMirror.employeeUid,eventType:"cashCustody",eventId:custodyMirror.notificationId,content:{title:"حركة عهدة جديدة",body:doc.description}}};
   }
  }
  else if(doc.type==="bankLine"){
   const chart=(await adminRead("chartOfAccounts"))||{},centers=(await adminRead("costCenters"))||{};
   const amount=num(doc.amount),bank=txt(doc.bankAccountCode||"1120",32),incoming=doc.direction==="in";
   if(doc.chequeMatch&&["already_settled","pending_review","ambiguous","amount_mismatch"].includes(String(doc.chequeMatch.status||"")))throw new Error(chequeMatchMessage(doc.chequeMatch));
   let chequeMatch=doc.chequeMatch&&doc.chequeMatch.status==="matched"?doc.chequeMatch:null;
   if(chequeMatch){
    const [postedChequeJournals,existingChequeDocuments]=await Promise.all([adminRead("journals"),adminRead("documents")]);
    const currentRegister=buildChequeMatchRegister(postedChequeJournals||{},existingChequeDocuments||{},docId,chart);
    const currentMatch=findOutstandingCheque(currentRegister,doc.checkNumber||chequeMatch.checkNumber,doc.direction,amount);
    if(currentMatch.status!=="matched"||String(currentMatch.sourceJournalId||"")!==String(chequeMatch.sourceJournalId||""))throw new Error("تغيرت حالة الشيك رقم "+String(doc.checkNumber||chequeMatch.checkNumber||"")+" قبل الاعتماد؛ لم يتم ترحيل حركة البنك. أعد تحديث المراجعة للتحقق من الشيك.");
    chequeMatch=currentMatch;
   }
   const offset=chequeMatch?chequeMatch.accountCode:txt(doc.offsetAccountCode,32);
   const bankAccount=chart[bank],offsetAccount=chart[offset];
   if(!bankAccount||bankAccount.isGroup||bankAccount.active===false||bankAccount.type!=="asset")throw new Error("حساب البنك غير صالح أو غير نشط.");
   if(!offsetAccount||offsetAccount.isGroup||offsetAccount.active===false)throw new Error("الحساب المقابل غير موجود أو غير قابل للترحيل.");
   const requiredType=offsetAccount.subledgerType||(isRefundableThirdPartyDepositAccount(offsetAccount)?"securityDepositParty":String(offset)==="2150"?"financingParty":"");
   if(requiredType&&String(doc.partyType||"")!==String(requiredType))throw new Error("الحساب "+offset+" يتطلب طرفًا تحليليًا من نوع "+requiredType+".");
   if(doc.partyId&&!doc.partyType)throw new Error("نوع الطرف التحليلي غير محدد.");
   const analytic=chequeMatch?{}:{partyType:doc.partyType||"",partyId:doc.partyId||"",partyName:doc.partyName||"",costCenterId:doc.costCenterId||""};
   const bankAnalytic={partyType:"bankAccount",partyId:DEFAULT_BANK_ACCOUNT_CODE,partyName:"بنك تنمية الصادرات المصري — جنيه مصري"};
   const linkedChequeFields=chequeMatch?{checkNumber:doc.checkNumber||chequeMatch.checkNumber,linkedChequeJournalId:chequeMatch.sourceJournalId,linkedChequeJournalNumber:chequeMatch.sourceJournalNumber,linkedChequeAccountCode:chequeMatch.accountCode,linkedChequeLineNo:chequeMatch.sourceLineNo}:{};
   const lines=incoming?
    [{accountCode:bank,debit:amount,credit:0,description:doc.description,...bankAnalytic,...linkedChequeFields},{accountCode:offset,debit:0,credit:amount,description:doc.description,...analytic,...linkedChequeFields}]:
    [{accountCode:offset,debit:amount,credit:0,description:doc.description,...analytic,...linkedChequeFields},{accountCode:bank,debit:0,credit:amount,description:doc.description,...bankAnalytic,...linkedChequeFields}];
   const validation=validateJournal({date:doc.date,lines},chart,centers),analyticErrors=[
    ...await financingPartyRegistryErrors(lines,chart,adminRead),
    ...await securityDepositPartyRegistryErrors(lines,chart,adminRead)
   ];
   if(validation.errors.length||analyticErrors.length)throw new Error(validation.errors.concat(analyticErrors).join("؛ "));
   const bankJournalId=uid("JRN");
   j={id:bankJournalId,number:journalNumberFor(doc.date,bankJournalId),date:doc.date,description:"حركة بنك: "+doc.description,reference:doc.reference||"",checkNumber:doc.checkNumber||"",sourceType:"bankLine",sourceId:doc.id,currency:doc.currency||"EGP",lines,status:"posted",createdAt:doc.createdAt,createdBy:doc.createdBy,approvedAt:now,approvedBy:claims.sub,postedAt:now,
    ...(chequeMatch?{chequeMatch:Object.assign({},chequeMatch,{message:chequeMatchMessage(chequeMatch)}),chequeSettlement:Object.assign({},chequeMatch,{status:"matched",sourceType:"bankImport",bankDocumentId:doc.id,amount})}:{})};
   if(j.chequeSettlement)j.chequeSettlement.matchedJournalId=j.id;
   Object.assign(updates,journalUpdates(j));
   if(chequeMatch){
    const link={settlementJournalId:j.id,settlementJournalNumber:j.number,bankDocumentId:doc.id,checkNumber:doc.checkNumber||chequeMatch.checkNumber,amount,accountCode:chequeMatch.accountCode,direction:chequeMatch.direction,settledAt:now,sourceJournalId:chequeMatch.sourceJournalId};
    updates["chequeSettlementLinks/"+chequeMatch.sourceJournalId+"/"+j.id]=link;
    updates["journals/"+chequeMatch.sourceJournalId+"/chequeSettlementLinks/"+j.id]=link;
    if(await adminRead("documents/"+chequeMatch.sourceJournalId))updates["documents/"+chequeMatch.sourceJournalId+"/chequeSettlementLinks/"+j.id]=link;
   }
   updates["bankFingerprints/"+doc.fingerprint+"/journalId"]=j.id;
  }
  else if(doc.type==="invoice"){
    const inv=doc,items=(await adminRead("items"))||{},centers=(await adminRead("costCenters"))||{},chart=(await adminRead("chartOfAccounts"))||{},taxCodes=(await adminRead("taxCodes"))||{},warehouses=(await adminRead("warehouses"))||{},purchase=inv.invoiceType==="purchase";
    const validationErrors=invoiceReviewErrors(inv,taxCodes,chart,items,warehouses);
    try{validationErrors.push(...invoiceJournalOverrideErrors(inv,chart,centers));}catch(error){validationErrors.push(String(error.message||error));}
    if(validationErrors.length)throw new Error("لا يمكن اعتماد الفاتورة قبل استكمالها: "+[...new Set(validationErrors)].join("؛ "));
    const tot=invoiceTotals(inv),partyId=id(inv.partyId),lines=[];
   const invoiceProjectCandidate=String(inv.projectCode||(inv.lines||[]).map(line=>String(line&&(line.projectCode||line.costCenterId)||"").trim()).find(Boolean)||"");
   const invoiceProjectCenter=invoiceProjectCandidate?((centers||{})[invoiceProjectCandidate]||Object.values(centers||{}).find(center=>center&&String(center.projectCode||"")===invoiceProjectCandidate)||null):null;
   const invoiceProjectCode=String(invoiceProjectCenter&&(invoiceProjectCenter.projectCode||invoiceProjectCenter.code)||invoiceProjectCandidate||"");
   const invoiceProjectRecord=invoiceProjectCode&&adminReadRoot?await adminReadRoot("projects/"+id(invoiceProjectCode)):null;
   const resolvedInvoiceProjectCode=invoiceProjectRecord?invoiceProjectCode:"";
   if(resolvedInvoiceProjectCode)inv.projectCode=resolvedInvoiceProjectCode;
   const projectCenter=invoiceProjectCenter|| (resolvedInvoiceProjectCode?{code:resolvedInvoiceProjectCode,projectCode:resolvedInvoiceProjectCode}:null);

   const fingerprintMatch=await resolveInvoiceFingerprintDuplicate(inv.fingerprint,doc.id);
   if(fingerprintMatch.documentId&&decision!=="approveDuplicate"){
    const linkedId=String(fingerprintMatch.documentId),warning="مستند مشابه مسجل سابقًا: "+linkedId;
    const duplicateDocument={...inv,duplicateOf:linkedId,warnings:[...new Set([...(Array.isArray(inv.warnings)?inv.warnings:[]),warning])],status:"duplicate_review",updatedAt:now};
    await adminPatch({
     ["documents/"+doc.id]:duplicateDocument,
     ["reviewQueue/"+doc.id]:reviewRecord(duplicateDocument),
     ["audit/"+uid("AUD")]:{action:"invoice_duplicate_detected_before_post",documentId:doc.id,duplicateOf:linkedId,uid:claims.sub,createdAt:now}
    });
    throw new Error("الفاتورة مكررة ومربوطة بالمستند "+linkedId+"؛ تم إيقاف الترحيل وفتح رابط المستند الأصلي للمراجعة.");
   }
   if(fingerprintMatch.documentId&&decision==="approveDuplicate"){
    const linkedId=String(fingerprintMatch.documentId),warning="تم اعتماد التكرار صراحةً بعد مراجعة المستند الأصلي: "+linkedId;
    inv.duplicateOf=linkedId;inv.warnings=[...new Set([...(Array.isArray(inv.warnings)?inv.warnings:[]),warning])];
   }
   if(fingerprintMatch.stale&&inv.fingerprint)updates["documentFingerprints/"+id(inv.fingerprint)]=null;
   const invoiceAmounts=invoiceLineAmounts(inv);
   for(let lineIndex=0;lineIndex<invoiceAmounts.length;lineIndex++){const amountRow=invoiceAmounts[lineIndex],l=amountRow.line,value=amountRow.amount;
    if(!["stock","service"].includes(l.kind))throw new Error("طبيعة بند الفاتورة غير صحيحة.");
    if(l.kind==="stock"&&!items[l.itemCode])throw new Error("الصنف "+l.itemCode+" غير معرف بالمخزون. أضفه أو اربطه بكود موجود.");
    if(l.kind==="service"){
     const override=invoiceJournalOverrideRow(inv,"invoiceLine:"+lineIndex),expectedType=purchase?"expense":"revenue",accountCode=txt(override&&override.accountCode||(purchase?(l.accountCode||"6100"):(l.incomeAccountCode||"4200")),32),account=chart[accountCode];
     if(!account||account.isGroup||account.active===false)throw new Error("حساب بند الفاتورة غير صالح: "+accountCode);
    }
    const generated=purchase?{accountCode:l.kind==="stock"?"1300":txt(l.accountCode||"6100",32),debit:value,credit:0,description:l.description,costCenterId:l.costCenterId||(projectCenter&&projectCenter.code)||"",projectCode:resolvedInvoiceProjectCode||l.projectCode||l.costCenterId||"",itemCode:l.kind==="stock"?l.itemCode:"",quantity:num(l.quantity),warehouseCode:l.warehouseCode||"default"}:{accountCode:l.kind==="stock"?"4100":txt(l.incomeAccountCode||"4200",32),debit:0,credit:value,description:l.description,costCenterId:l.costCenterId||(projectCenter&&projectCenter.code)||"",projectCode:resolvedInvoiceProjectCode||l.projectCode||"",itemCode:l.kind==="stock"?l.itemCode:"",quantity:num(l.quantity),warehouseCode:l.warehouseCode||"default"};
    const overridden=applyInvoiceJournalOverride(inv,"invoiceLine:"+lineIndex,generated);if(overridden)lines.push(overridden);}
   if(purchase&&tot.vat){const row=applyInvoiceJournalOverride(inv,"primaryVat",{accountCode:"1410",debit:tot.vat,credit:0,description:"ضريبة مدخلات 14%",taxCode:inv.taxCode||"VAT-IN-14",taxType:inv.taxType||"vat_input"});if(row)lines.push(row);}
   if(!purchase&&tot.vat){const row=applyInvoiceJournalOverride(inv,"primaryVat",{accountCode:"2110",debit:0,credit:tot.vat,description:"ضريبة مخرجات 14%",taxCode:inv.taxCode||"VAT-OUT-14",taxType:inv.taxType||"vat_output"});if(row)lines.push(row);}
   normalizeInvoiceOtherTaxes(inv.otherTaxes).forEach((tax,index)=>{
    const fixed=tax.amount!==""&&tax.amount!==null&&tax.amount!==undefined,amount=rnd(fixed?num(tax.amount):tot.net*num(tax.rate||0)/100);
    if(!amount)return;
    const taxOverride=invoiceJournalOverrideRow(inv,"otherTax:"+index),taxAccountCode=String(taxOverride&&taxOverride.accountCode||tax.accountCode||""),taxAccount=chart[taxAccountCode],requiredTaxParty=taxAccount&&(taxAccount.subledgerType||(taxAccountCode==="2120"?(purchase?"vendor":"customer"):"")),taxParty=requiredTaxParty?{partyType:requiredTaxParty,partyId:String(taxOverride&&taxOverride.partyId||(["vendor","customer"].includes(requiredTaxParty)?partyId:""))}:{};
    const generated=purchase
     ?Object.assign({accountCode:tax.accountCode,debit:amount,credit:0,description:tax.description||("ضريبة/رسم إضافي "+(index+1)),taxCode:tax.taxCode||"",taxType:"other"},taxParty)
     :Object.assign({accountCode:tax.accountCode,debit:0,credit:amount,description:tax.description||("ضريبة/رسم إضافي "+(index+1)),taxCode:tax.taxCode||"",taxType:"other"},taxParty);
    const overridden=applyInvoiceJournalOverride(inv,"otherTax:"+index,generated);if(overridden)lines.push(overridden);
   });
   if(purchase){
    const partyLine=applyInvoiceJournalOverride(inv,"party",{accountCode:"281",debit:0,credit:tot.total,description:"فاتورة مشتريات",partyType:"vendor",partyId,partyName:inv.partyName,dueDate:inv.dueDate||"",dueReference:inv.number||""});if(partyLine)lines.push(partyLine);
    const supplierControlCode=txt(invoiceJournalOverrideRow(inv,"party")&&invoiceJournalOverrideRow(inv,"party").accountCode||"281",32),supplierLedger=await readAnalyticPartyLedger("vendor",partyId);
    const supplierAdvance=Object.values(supplierLedger).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(row.accountCode==="1240"?Number(row.debit||0)-Number(row.credit||0):0),0),0);
    const applied=rnd(Math.min(tot.total,Math.max(0,supplierAdvance)));
    if(applied)lines.push({accountCode:supplierControlCode,debit:applied,credit:0,description:"تسوية دفعة مقدمة للمورد",partyType:"vendor",partyId},{accountCode:"1240",debit:0,credit:applied,description:"تسوية دفعة مقدمة للمورد",partyType:"vendor",partyId});
   }else{
    const partyLine=applyInvoiceJournalOverride(inv,"party",{accountCode:"1210",debit:tot.total,credit:0,description:"فاتورة مبيعات",partyType:"customer",partyId,partyName:inv.partyName,dueDate:inv.dueDate||"",dueReference:inv.number||""});if(partyLine)lines.push(partyLine);
    const customerControlCode=txt(invoiceJournalOverrideRow(inv,"party")&&invoiceJournalOverrideRow(inv,"party").accountCode||"1210",32),customerLedger=await readAnalyticPartyLedger("customer",partyId);
    const customerAdvance=Object.values(customerLedger).reduce((sum,periodRows)=>sum+Object.values(periodRows||{}).reduce((part,row)=>part+(row.accountCode==="2130"?Number(row.credit||0)-Number(row.debit||0):0),0),0);
    const applied=rnd(Math.min(tot.total,Math.max(0,customerAdvance)));
    if(applied)lines.push({accountCode:"2130",debit:applied,credit:0,description:"تسوية دفعة مقدمة من العميل",partyType:"customer",partyId},{accountCode:customerControlCode,debit:0,credit:applied,description:"تسوية دفعة مقدمة من العميل",partyType:"customer",partyId});
   }
   const bal=(await adminRead("inventory/balances"))||{},cogsLines=[],cogsStockRows=[];
   let cogsProject=null,cogsSupplierInvoices=[];
   if(!purchase&&resolvedInvoiceProjectCode&&adminReadRoot){
    cogsProject=invoiceProjectRecord||await adminReadRoot("projects/"+id(resolvedInvoiceProjectCode));
    if(cogsProject){
     const supplierCodes=Array.isArray(cogsProject.vendorCodes)?cogsProject.vendorCodes.map(String):[];
     if(supplierCodes.length){
      const allDocuments=(await adminRead("documents"))||{};
      cogsSupplierInvoices=Object.entries(allDocuments).filter(([key,item])=>item&&item.type==="invoice"&&item.invoiceType==="purchase"&&item.status==="posted"&&supplierCodes.includes(String(item.partyId||""))&&(
       String(item.projectCode||"")===String(inv.projectCode)||String(item.projectCode||"")===""||
       (item.lines||[]).some(line=>String(line&&line.costCenterId||"")===String(inv.projectCode))
      )).map(([key,item])=>({...item,id:item.id||key}));
     }
    }
   }
   if(!purchase){
    for(const amountRow of invoiceAmounts.filter(row=>row.line.kind==="stock")){
     const l=amountRow.line,lineIndex=inv.lines.indexOf(l),configured=Array.isArray(inv.cogsLines)?inv.cogsLines.find(row=>Number(row.invoiceLineIndex)===lineIndex):null,warehouse=id(configured&&configured.warehouseCode||l.warehouseCode||"default"),code=id(configured&&configured.itemCode||l.itemCode),stock=bal[warehouse]&&bal[warehouse][code]||{quantity:0,value:0,averageCost:0},qty=num(l.quantity);
     if(Number(stock.quantity||0)<qty)throw new Error("الرصيد غير كافٍ للصنف "+l.itemCode+" في المخزن "+warehouse);
     const unitCost=configured?num(configured.unitCost):Number(stock.averageCost||0),cost=rnd(qty*unitCost);
     if(cost>Number(stock.value||0)+0.01)throw new Error("تكلفة الصرف المحددة للصنف "+code+" تتجاوز قيمة رصيده المتاح في المخزن.");
     const supplierAllocations=[];
     if(configured&&configured.sourcePurchaseInvoiceId){
      supplierAllocations.push({supplierId:configured.supplierId||"",supplierName:configured.supplierName||"",sourcePurchaseInvoiceId:configured.sourcePurchaseInvoiceId,sourcePurchaseInvoiceNumber:configured.sourcePurchaseInvoiceNumber||"",sourcePurchaseJournalId:configured.sourcePurchaseJournalId||"",purchaseDate:"",quantity:qty,unitCost,description:txt(l.description||"",180)});
     }else if(cogsProject){
      const linkedSuppliers=Array.isArray(cogsProject.vendorCodes)?cogsProject.vendorCodes.map(String):[];
      cogsSupplierInvoices.filter(purchaseInvoice=>linkedSuppliers.includes(String(purchaseInvoice.partyId||""))).forEach(purchaseInvoice=>{
       (purchaseInvoice.lines||[]).forEach(purchaseLine=>{if(purchaseLine&&purchaseLine.kind==="stock"&&String(purchaseLine.itemCode||"")===code)supplierAllocations.push({supplierId:String(purchaseInvoice.partyId||""),supplierName:txt(purchaseInvoice.partyName||"",180),sourcePurchaseInvoiceId:String(purchaseInvoice.id||""),sourcePurchaseInvoiceNumber:txt(purchaseInvoice.number||"",120),sourcePurchaseJournalId:String(purchaseInvoice.journalId||""),purchaseDate:purchaseInvoice.date||"",quantity:Number(purchaseLine.quantity||0),unitCost:rnd(Number(purchaseLine.unitPrice||purchaseLine.amount||0)),description:txt(purchaseLine.description||"",180)});});
      });
      supplierAllocations.sort((a,b)=>String(a.purchaseDate).localeCompare(String(b.purchaseDate)));
     }
     const projectCode=String(l.projectCode||inv.projectCode||projectCenter&&projectCenter.projectCode||projectCenter&&projectCenter.code||""),costCenterId=l.costCenterId||(projectCenter&&projectCenter.code)||projectCode;
     const common={itemCode:code,quantity:qty,warehouseCode:warehouse,unitCost,costCenterId,projectCode,sourceSalesInvoiceId:doc.id,sourceSalesInvoiceNumber:inv.number||"",sourceCustomerId:partyId,sourceCustomerName:inv.partyName||"",supplierId:supplierAllocations[0]&&supplierAllocations[0].supplierId||"",supplierName:supplierAllocations[0]&&supplierAllocations[0].supplierName||"",sourcePurchaseInvoiceId:supplierAllocations[0]&&supplierAllocations[0].sourcePurchaseInvoiceId||"",sourcePurchaseInvoiceNumber:supplierAllocations[0]&&supplierAllocations[0].sourcePurchaseInvoiceNumber||"",stockLotAllocations:supplierAllocations};
     cogsLines.push({...common,accountCode:"5100",debit:cost,credit:0,description:"تكلفة مبيعات "+l.description});
     cogsLines.push({...common,accountCode:"1300",debit:0,credit:cost,description:"صرف مخزون "+l.description,stockIssueInventory:true});
     cogsStockRows.push({itemCode:code,warehouseCode:warehouse,quantity:qty,unitCost,value:cost,projectCode,supplierAllocations,description:txt(l.description||"",250)});
    }
   }
   const manualLines=normalizeJournalAnalyticLines(Array.isArray(inv.manualJournalLines)?inv.manualJournalLines:[],chart);
   manualLines.forEach((line,index)=>{
    const account=chart[String(line.accountCode||"")],debit=Number(line.debit||0),credit=Number(line.credit||0);
    if(!account||account.isGroup||account.active===false)throw new Error("الحساب المحدد في السطر الإضافي "+(index+1)+" غير صالح.");
    if(!Number.isFinite(debit)||!Number.isFinite(credit)||debit<0||credit<0||((debit>0)===(credit>0)))throw new Error("يجب إدخال مدين أو دائن فقط في السطر الإضافي "+(index+1)+".");
    if(line.costCenterId&&(!centers[line.costCenterId]||centers[line.costCenterId].active===false))throw new Error("مركز التكلفة غير صالح في السطر الإضافي "+(index+1)+".");
    const required=account.subledgerType||(isRefundableThirdPartyDepositAccount(account)?"securityDepositParty":String(line.accountCode)==="2150"?"financingParty":"");
    if(required&&(!line.partyId||String(line.partyType||"")!==String(required)))throw new Error("السطر الإضافي "+(index+1)+" يتطلب طرفًا تحليليًا من نوع "+required+".");
    if(line.partyId&&!line.partyType)throw new Error("نوع الطرف التحليلي غير محدد في السطر الإضافي "+(index+1)+".");
    lines.push({...line,description:txt(line.description||"سطر إضافي من المراجع",250)});
   });
   const check=balance(lines);if(Math.abs(check.difference)>0.01)throw new Error("القيد الناتج غير متوازن: "+check.difference);
   j={id:uid("JRN"),date:inv.date,description:(purchase?"فاتورة مشتريات ":"فاتورة مبيعات ")+inv.number,reference:inv.number,sourceType:"invoice",sourceId:doc.id,currency:inv.currency||"EGP",lines,status:"posted",createdAt:inv.createdAt,createdBy:inv.createdBy,approvedAt:now,approvedBy:claims.sub,postedAt:now,totals:tot};Object.assign(updates,journalUpdates(j));
   let cogsJournal=null;
   if(!purchase&&cogsLines.length){
    const cogsId=uid("COGS"),cogsBalance=balance(cogsLines);
    if(Math.abs(cogsBalance.difference)>0.01)throw new Error("قيد تكلفة البضاعة المباعة الناتج عن الفاتورة غير متوازن.");
    cogsJournal={id:cogsId,number:journalNumberFor(inv.date,cogsId),type:"journal",sourceType:"salesInvoiceCogs",sourceId:doc.id,relatedJournalId:j.id,date:inv.date,description:"قيد تكلفة البضاعة المباعة — فاتورة "+inv.number,reference:inv.number,currency:inv.currency||"EGP",lines:cogsLines,status:"posted",balance:cogsBalance,createdAt:inv.createdAt,createdBy:inv.createdBy,approvedAt:now,approvedBy:claims.sub,postedAt:now,projectCode:resolvedInvoiceProjectCode||"",sourceSalesInvoiceId:doc.id};
    Object.assign(updates,journalUpdates(cogsJournal));
    updates["journals/"+j.id+"/relatedJournalId"]=cogsId;updates["journals/"+j.id+"/relatedCogsJournalId"]=cogsId;
    updates["documents/"+doc.id+"/cogsJournalId"]=cogsId;
    updates["documents/"+doc.id+"/cogsJournalNumber"]=cogsJournal.number;
  const unattributedCogsRows=cogsStockRows.filter(row=>!(Array.isArray(row.supplierAllocations)&&row.supplierAllocations.length));
  if(unattributedCogsRows.length){
   const unattributedItems=[...new Set(unattributedCogsRows.map(row=>String(row.itemCode||"")))].filter(Boolean).join("، ");
   cogsJournal.warnings=[...new Set([...(Array.isArray(cogsJournal.warnings)?cogsJournal.warnings:[]),"تكلفة مبيعات مسجلة بدون ربط بمورد للأصناف: "+unattributedItems+". لم توجد فاتورة مشتريات من مورد مرتبط بالمشروع لهذه الأصناف، والتكلفة محسوبة بمتوسط تكلفة المخزن."])];
   const invoiceWarnings=Array.isArray(doc.warnings)?doc.warnings:[];
   updates["documents/"+doc.id+"/warnings"]=[...new Set([...invoiceWarnings,...cogsJournal.warnings])];
  }
    updates["audit/"+uid("AUD")]={action:"create_sales_invoice_cogs_journal",documentId:doc.id,salesJournalId:j.id,cogsJournalId:cogsId,total:cogsBalance.debit,uid:claims.sub,createdAt:now};
   }
   const invoiceStockGroups=new Map();
   for(const amountRow of invoiceAmounts.filter(row=>row.line.kind==="stock")){
    const line=amountRow.line,warehouseCode=id(line.warehouseCode||"default"),itemCode=id(line.itemCode||""),key=warehouseCode+"|"+itemCode;
    const group=invoiceStockGroups.get(key)||{warehouseCode,itemCode,rows:[]};
    group.rows.push(amountRow);invoiceStockGroups.set(key,group);
   }
   for(const [key,group] of invoiceStockGroups){
    const warehouse=group.warehouseCode,code=group.itemCode,stock=bal[warehouse]&&bal[warehouse][code]||{quantity:0,value:0,averageCost:0},inward=purchase;
    const qty=rnd(group.rows.reduce((sum,row)=>sum+num(row.line.quantity),0)),gross=rnd(group.rows.reduce((sum,row)=>sum+Number(row.amount||0),0));
    if(!inward&&qty>Number(stock.quantity||0)+0.005)throw new Error("إجمالي كمية الصنف "+code+" في الفاتورة أكبر من الرصيد المتاح بالمخزن "+warehouse+".");
    const cogsRows=cogsStockRows.filter(row=>row.itemCode===code&&row.warehouseCode===warehouse),cost=inward?gross:rnd(cogsRows.reduce((sum,row)=>sum+Number(row.value||0),0)||qty*Number(stock.averageCost||0));
    if(!inward&&cost>Number(stock.value||0)+0.01)throw new Error("إجمالي تكلفة الصنف "+code+" أكبر من قيمة رصيده المتاح بالمخزن "+warehouse+".");
    const oldQty=Number(stock.quantity||0),oldValue=Number(stock.value||0),nextQty=inward?oldQty+qty:oldQty-qty,nextValue=inward?oldValue+gross:oldValue-cost;
    if(nextQty< -0.005||nextValue< -0.01)throw new Error("الفاتورة ستؤدي إلى رصيد مخزون سالب للصنف "+code+".");
    const mov=uid("MOV"),supplierAllocations=cogsRows.flatMap(row=>Array.isArray(row.supplierAllocations)?row.supplierAllocations.map(allocation=>({...allocation,itemCode:code})):[]),projectCode=String(inv.projectCode||group.rows.map(row=>row.line&&row.line.projectCode).find(Boolean)||group.rows.map(row=>row.line&&row.line.costCenterId).find(Boolean)||"");
    const unitCost=qty>0?rnd((inward?gross:cost)/qty):0;
    updates["inventory/balances/"+warehouse+"/"+code]={quantity:rnd(Math.max(0,nextQty)),value:rnd(Math.max(0,nextValue)),averageCost:nextQty>0.005?rnd(nextValue/nextQty):0,updatedAt:now};
    updates["inventory/movements/"+mov]={
     id:mov,date:inv.date,invoiceId:doc.id,journalId:j.id,invoiceJournalId:j.id,...(cogsJournal?{costOfGoodsSoldJournalId:cogsJournal.id}:{}),
     itemCode:code,warehouseCode:warehouse,kind:inward?"purchase":"sale",quantity:inward?qty:-qty,unitCost,value:inward?gross:-cost,
     createdAt:now,createdBy:claims.sub,projectCode,
     ...(inward?{supplierId:partyId,supplierName:inv.partyName||"",sourcePurchaseInvoiceId:doc.id,sourcePurchaseInvoiceNumber:inv.number||""}:{
      sourceSalesInvoiceId:doc.id,sourceSalesInvoiceNumber:inv.number||"",costOfGoodsSoldJournalId:cogsJournal&&cogsJournal.id||"",supplierAllocations
     })
    };
   }
   updates["documentFingerprints/"+inv.fingerprint]={documentId:doc.id,createdAt:now};updates["documents/"+doc.id+"/totals"]=tot;
  }else throw new Error("نوع المستند غير مدعوم في الترحيل");
  if(j){if(!j.number)j.number=journalNumberFor(j.date,j.id);updates["documents/"+docId+"/journalNumber"]=j.number;if(String(j.id)===String(docId))updates["documents/"+docId+"/number"]=j.number;}
  updates["documents/"+docId+"/status"]="posted";updates["documents/"+docId+"/journalId"]=j.id;updates["documents/"+docId+"/approvedAt"]=now;updates["documents/"+docId+"/approvedBy"]=claims.sub;updates["documents/"+docId+"/postedAt"]=now;updates["reviewQueue/"+docId]=null;
  if(doc.type==="cash"&&doc.linkedInvoiceAppliedAmount!==undefined)updates["documents/"+docId+"/linkedInvoiceAppliedAmount"]=num(doc.linkedInvoiceAppliedAmount||0);
  if(doc.type==="cash"&&doc.linkedInvoiceId&&Number(doc.linkedInvoiceAppliedAmount||0)>0&&doc.linkedInvoiceSourceType!=="legacyJournal"){
   const invoiceToUpdate=await adminRead("documents/"+id(doc.linkedInvoiceId));
   if(!invoiceToUpdate||invoiceToUpdate.type!=="invoice"||invoiceToUpdate.status!=="posted")throw new Error("تعذر تحديث حالة الفاتورة بعد اعتماد حركة الخزينة.");
   const nextPaid=rnd(num(invoiceToUpdate.paidAmount||0)+num(doc.linkedInvoiceAppliedAmount));
   const invoiceTotal=num(invoiceToUpdate.total||invoiceToUpdate.totals&&invoiceToUpdate.totals.total||invoiceTotals(invoiceToUpdate).total||0);
   if(nextPaid>invoiceTotal+0.01)throw new Error("إجمالي المبالغ المسددة أصبح أكبر من قيمة الفاتورة.");
   updates["documents/"+invoiceToUpdate.id+"/paidAmount"]=nextPaid;
   updates["documents/"+invoiceToUpdate.id+"/paymentStatus"]=nextPaid+0.01>=invoiceTotal?"paid":"partially_paid";
   updates["documents/"+invoiceToUpdate.id+"/lastCashDocumentId"]=docId;
  }
  updates["audit/"+uid("AUD")]={action:"approve_and_post",documentId:docId,journalId:j.id,uid:claims.sub,createdAt:now};
  if(doc.type==="journal"&&doc.reversalOf){
   const originalId=id(doc.reversalOf),original=await adminRead("journals/"+originalId);
   if(!original||original.status!=="posted"||String(original.reversalJournalId||"")!==String(doc.id))throw new Error("القيد الأصلي غير مرحّل أو لم يعد مرتبطًا بطلب العكس الحالي.");
   updates["journals/"+originalId+"/reversedByJournalId"]=j.id;
   updates["journals/"+originalId+"/reversedAt"]=now;
   updates["journals/"+originalId+"/reversedBy"]=claims.sub;
   if(original.sourceType==="invoice"&&original.sourceId){
    const invoiceId=id(original.sourceId),invoice=await adminRead("documents/"+invoiceId);
    if(!invoice||invoice.type!=="invoice"||invoice.status!=="posted")throw new Error("فاتورة المصدر غير موجودة أو ليست مرحّلة؛ لم يتم عكس المخزون.");
    const cogsJournalId=id(invoice.cogsJournalId||""),cogsOriginal=cogsJournalId?await adminRead("journals/"+cogsJournalId):null;
    if(cogsOriginal&&cogsOriginal.status==="posted"&&!cogsOriginal.reversedByJournalId){
     const cogsReversalId=uid("COGSREV"),cogsReversalLines=(cogsOriginal.lines||[]).map(line=>({...line,debit:Number(line.credit||0),credit:Number(line.debit||0),description:txt(line.description||cogsOriginal.description||"",250)+" — عكس قيد تكلفة المبيعات "+String(cogsOriginal.number||cogsOriginal.id)})),cogsReversalBalance=balance(cogsReversalLines);
     if(Math.abs(cogsReversalBalance.difference)>0.01)throw new Error("قيد عكس تكلفة البضاعة المباعة غير متوازن؛ لم يتم عكس الفاتورة.");
     const cogsReversal={id:cogsReversalId,number:journalNumberFor(j.date,cogsReversalId),type:"journal",sourceType:"salesInvoiceCogsReversal",sourceId:invoiceId,relatedJournalId:originalId,reversalOf:cogsOriginal.id,date:j.date,description:"عكس قيد تكلفة البضاعة المباعة — فاتورة "+String(invoice.number||invoiceId),reference:invoice.number||invoiceId,currency:"EGP",lines:cogsReversalLines,status:"posted",balance:cogsReversalBalance,createdAt:now,createdBy:claims.sub,approvedAt:now,approvedBy:claims.sub,postedAt:now};
     Object.assign(updates,journalUpdates(cogsReversal));
     updates["journals/"+cogsOriginal.id+"/reversedByJournalId"]=cogsReversalId;
     updates["journals/"+cogsOriginal.id+"/reversedAt"]=now;
     updates["journals/"+cogsOriginal.id+"/reversedBy"]=claims.sub;
     updates["documents/"+invoiceId+"/cogsReversalJournalId"]=cogsReversalId;
     updates["documents/"+invoiceId+"/cogsReversalJournalNumber"]=cogsReversal.number;
     updates["audit/"+uid("AUD")]={action:"reverse_sales_invoice_cogs_journal",documentId:invoiceId,cogsJournalId:cogsOriginal.id,reversalJournalId:cogsReversalId,uid:claims.sub,createdAt:now};
    }
    const allMovements=(await adminRead("inventory/movements"))||{};
    const originalMovements=Object.entries(allMovements).filter(([key,movement])=>
     movement&&String(movement.invoiceId||"")===invoiceId&&String(movement.journalId||"")===originalId&&!movement.reversedByJournalId
    );
    const groups=new Map();
    originalMovements.forEach(([key,movement])=>{
     const warehouse=id(movement.warehouseCode||"default"),item=id(movement.itemCode||"");
     if(!item)throw new Error("حركة المخزون المرتبطة بالفاتورة لا تحتوي على كود صنف؛ يلزم فحصها يدويًا.");
     const keyValue=warehouse+"|"+item,group=groups.get(keyValue)||{warehouse,item,quantity:0,value:0,movements:[]};
     group.quantity+=Number(movement.quantity||0);group.value+=Number(movement.value||0);group.movements.push({key,movement});
     groups.set(keyValue,group);
    });
    for(const group of groups.values()){
     const laterMovement=Object.entries(allMovements).some(([key,movement])=>
      movement&&String(movement.warehouseCode||"default")===group.warehouse&&String(movement.itemCode||"")===group.item&&
      String(movement.invoiceId||"")!==invoiceId&&!movement.reversedByJournalId&&
      (String(movement.date||"")>String(invoice.date||original.date||"")||
       (String(movement.date||"")===String(invoice.date||original.date||"")&&Number(movement.createdAt||0)>Math.max(0,...group.movements.map(item=>Number(item.movement.createdAt||0)))))
     );
     if(laterMovement)throw new Error("لا يمكن عكس هذه الفاتورة المخزنية بأمان لأن الصنف "+group.item+" له حركات لاحقة. عالج الحركات اللاحقة أو استخدم تسوية مخزون معتمدة أولاً.");
     const stock=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0};
     const nextQuantity=Number(stock.quantity||0)-group.quantity,nextValue=Number(stock.value||0)-group.value;
     if(nextQuantity< -0.01||nextValue< -0.01)throw new Error("عكس الفاتورة سيؤدي إلى رصيد مخزون سالب للصنف "+group.item+"؛ لم يتم تغيير أي رصيد.");
     if(nextQuantity<=0.005&&Math.abs(nextValue)>0.01)throw new Error("كمية المخزون ستصبح صفرًا مع بقاء قيمة غير موزعة للصنف "+group.item+"؛ يلزم فحص يدوي.");
     updates["inventory/balances/"+group.warehouse+"/"+group.item]={quantity:rnd(Math.max(0,nextQuantity)),value:rnd(Math.max(0,nextValue)),averageCost:nextQuantity>0.005?rnd(nextValue/nextQuantity):0,updatedAt:now};
     group.movements.forEach(item=>{
      updates["inventory/movements/"+id(item.key)+"/reversedByJournalId"]=j.id;
      updates["inventory/movements/"+id(item.key)+"/reversedAt"]=now;
     });
    }
    updates["documents/"+invoiceId+"/status"]="reversed";
    updates["documents/"+invoiceId+"/reversedByJournalId"]=j.id;
    updates["documents/"+invoiceId+"/reversedAt"]=now;
    updates["documents/"+invoiceId+"/reversedBy"]=claims.sub;
    updates["sourceLocks/invoice_"+invoiceId]=null;
    const projectCode=String(invoice.projectCode||cogsOriginal&&cogsOriginal.projectCode||"");
    if(projectCode&&adminReadRoot){
     const project=await adminReadRoot("projects/"+id(projectCode)),events=project&&project.events||{},eventPatches={};
     Object.entries(events).forEach(([eventId,event])=>{if(event&&[event.sourceDocumentId,event.sourceJournalId,event.accountingJournalId].some(value=>[invoiceId,originalId,cogsOriginal&&cogsOriginal.id].filter(Boolean).includes(String(value||""))))eventPatches[eventId]={...event,status:"reversed",accountingStatus:"reversed",accountingImpact:false,accountingReversedAt:now,accountingReversedBy:claims.sub};});
     if(Object.keys(eventPatches).length){const existing=Array.isArray(sourceRootUpdate)?sourceRootUpdate:sourceRootUpdate?[sourceRootUpdate]:[];sourceRootUpdate=existing.concat([{path:"projects/"+id(projectCode)+"/events",value:eventPatches}]);}
    }
   }else if(original.relatedCogsJournalId||original.sourceType==="stockIssue"){
    const cogsOriginalId=id(original.relatedCogsJournalId||original.id),cogsOriginal=await adminRead("journals/"+cogsOriginalId);
    if(!cogsOriginal||cogsOriginal.status!=="posted"||cogsOriginal.sourceType!=="stockIssue")throw new Error("قيد تكلفة المبيعات أو الصرف المخزني المرتبط غير موجود أو غير مرحّل؛ لا يمكن عكس قيد البيع.");
    if(cogsOriginal.reversedByJournalId)throw new Error("قيد تكلفة البضاعة المباعة مرتبط بقيد عكسي سابق. راجع السلسلة قبل إنشاء عكس جديد.");
    const cogsReversalId=uid("COGSREV"),cogsReverseLines=(cogsOriginal.lines||[]).map(line=>({...line,debit:Number(line.credit||0),credit:Number(line.debit||0),description:txt(line.description||cogsOriginal.description||"",250)+" — عكس قيد تكلفة المبيعات "+String(cogsOriginal.number||cogsOriginal.id)})),cogsReverseBalance=balance(cogsReverseLines);
    if(Math.abs(cogsReverseBalance.difference)>0.01)throw new Error("قيد عكس تكلفة المبيعات غير متوازن؛ لم يتم عكس قيد البيع.");
    const cogsReversal={id:cogsReversalId,number:journalNumberFor(j.date,cogsReversalId),type:"journal",sourceType:"stockIssueReversal",sourceId:cogsOriginal.id,relatedJournalId:j.id,reversalOf:cogsOriginal.id,date:j.date,description:"عكس قيد تكلفة البضاعة المباعة المرتبط بقيد "+String(original.number||original.id),reference:original.reference||original.number||original.id,currency:"EGP",lines:cogsReverseLines,status:"posted",balance:cogsReverseBalance,createdAt:now,createdBy:claims.sub,approvedAt:now,approvedBy:claims.sub,postedAt:now};
    Object.assign(updates,journalUpdates(cogsReversal));
    updates["journals/"+cogsOriginal.id+"/reversedByJournalId"]=cogsReversalId;
    updates["journals/"+cogsOriginal.id+"/reversedAt"]=now;
    updates["journals/"+cogsOriginal.id+"/reversedBy"]=claims.sub;
    updates["documents/"+cogsOriginal.id+"/status"]="reversed";
    updates["documents/"+cogsOriginal.id+"/reversedByJournalId"]=cogsReversalId;
    updates["audit/"+uid("AUD")]={action:"reverse_linked_stock_issue_cogs",originalJournalId:cogsOriginal.id,reversalJournalId:cogsReversalId,salesJournalId:original.id,uid:claims.sub,createdAt:now};
    const issueId=id(cogsOriginal.stockIssueId||cogsOriginal.id),allMovements=(await adminRead("inventory/movements"))||{},linkedMovements=Object.entries(allMovements).filter(([key,movement])=>movement&&String(movement.stockIssueId||"")===issueId&&String(movement.journalId||"")===String(cogsOriginal.id)&&!movement.reversedByJournalId&&!movement.cancelledByJournalDeletion);
    const grouped=new Map();
    linkedMovements.forEach(([key,movement])=>{const warehouse=id(movement.warehouseCode||"default"),item=id(movement.itemCode||""),keyValue=warehouse+"|"+item,group=grouped.get(keyValue)||{warehouse,item,quantity:0,value:0,movements:[]};group.quantity+=Number(movement.quantity||0);group.value+=Number(movement.value||0);group.movements.push({key,movement});grouped.set(keyValue,group);});
    for(const group of grouped.values()){
     const laterMovement=Object.entries(allMovements).some(([key,movement])=>movement&&String(movement.warehouseCode||"default")===group.warehouse&&String(movement.itemCode||"")===group.item&&!group.movements.some(row=>String(row.key)===String(key))&&!movement.reversedByJournalId&&!movement.cancelledByJournalDeletion&&(String(movement.date||"")>String(cogsOriginal.date||"")||(String(movement.date||"")===String(cogsOriginal.date||"")&&Number(movement.createdAt||0)>Number(cogsOriginal.createdAt||0))));
     if(laterMovement)throw new Error("لا يمكن عكس صرف الصنف "+group.item+" لأن له حركات مخزنية لاحقة. اعكس الحركات اللاحقة أولًا.");
     const stock=(await adminRead("inventory/balances/"+group.warehouse+"/"+group.item))||{quantity:0,value:0,averageCost:0},nextQuantity=Number(stock.quantity||0)-group.quantity,nextValue=Number(stock.value||0)-group.value;
     if(nextQuantity< -0.005||nextValue< -0.01)throw new Error("عكس قيد التكلفة سيؤدي إلى رصيد مخزون غير صالح للصنف "+group.item+".");
     updates["inventory/balances/"+group.warehouse+"/"+group.item]={quantity:rnd(Math.max(0,nextQuantity)),value:rnd(Math.max(0,nextValue)),averageCost:nextQuantity>0.005?rnd(nextValue/nextQuantity):0,updatedAt:now,updatedBy:claims.sub};
     group.movements.forEach(row=>{updates["inventory/movements/"+id(row.key)+"/reversedByJournalId"]=cogsReversalId;updates["inventory/movements/"+id(row.key)+"/reversedAt"]=now;});
    }
    const salesJournalId=id(cogsOriginal.stockIssueChange&&cogsOriginal.stockIssueChange.sourceSalesJournalId||original.id);
    updates["documents/"+salesJournalId+"/cogsReversalJournalId"]=cogsReversalId;
    updates["documents/"+salesJournalId+"/cogsReversalJournalNumber"]=cogsReversal.number;
    const issueProjectCode=String(cogsOriginal.stockIssueChange&&cogsOriginal.stockIssueChange.projectCode||cogsOriginal.projectCode||"");
    if(issueProjectCode&&adminReadRoot){
     const project=await adminReadRoot("projects/"+id(issueProjectCode)),events=project&&project.events||{},eventPatches={};
     Object.entries(events).forEach(([eventId,event])=>{if(event&&[event.sourceJournalId,event.accountingJournalId,event.sourceDocumentId].some(value=>[cogsOriginal.id,original.id].includes(String(value||""))))eventPatches[eventId]={...event,status:"reversed",accountingStatus:"reversed",accountingImpact:false,accountingReversedAt:now,accountingReversedBy:claims.sub};});
     if(Object.keys(eventPatches).length){const existing=Array.isArray(sourceRootUpdate)?sourceRootUpdate:sourceRootUpdate?[sourceRootUpdate]:[];sourceRootUpdate=existing.concat([{path:"projects/"+id(issueProjectCode)+"/events",value:eventPatches}]);}
    }
   }else if(original.sourceType==="cashCustody"&&original.sourceId&&adminPatchRootAt){
    const separator=String(original.sourceId).indexOf("--");
    if(separator<=0)throw new Error("مرجع حركة العهدة المصدرية غير صالح؛ لم يتم عكس الأثر الخارجي.");
    const ownerUid=id(String(original.sourceId).slice(0,separator)),transactionId=id(String(original.sourceId).slice(separator+2));
    const custody=adminReadRoot?await adminReadRoot("cashCustodies/"+ownerUid+"/transactions/"+transactionId):null;
    if(!custody)throw new Error("حركة العهدة الأصلية غير موجودة؛ راجع سجل العهدة قبل اعتماد العكس.");
    sourceRootUpdate={path:"cashCustodies/"+ownerUid+"/transactions/"+transactionId,value:{status:"reversed",financialReviewStatus:"reversed",financialJournalId:j.id,financialReversedAt:now,financialReversedBy:claims.sub}};
    if(custody.linkedOwnerUid&&custody.linkedTransactionId)secondaryRootUpdate={path:"cashCustodies/"+id(custody.linkedOwnerUid)+"/transactions/"+id(custody.linkedTransactionId),value:{status:"reversed",financialReviewStatus:"reversed",financialJournalId:j.id,financialReversedAt:now,financialReversedBy:claims.sub}};
    updates["sourceLocks/"+String(original.sourceType)+"_"+id(original.sourceId)]=null;
   }else if(original.sourceType==="projectEvent"&&original.sourceId&&adminPatchRootAt){
    const separator=String(original.sourceId).lastIndexOf("--");
    if(separator<=0)throw new Error("مرجع حدث المشروع المصدر غير صالح.");
    sourceRootUpdate={path:"projects/"+id(String(original.sourceId).slice(0,separator))+"/events/"+id(String(original.sourceId).slice(separator+2)),value:{accountingStatus:"reversed",accountingImpact:false,accountingJournalId:j.id,accountingReversedAt:now,accountingReversedBy:claims.sub}};
    updates["sourceLocks/"+String(original.sourceType)+"_"+id(original.sourceId)]=null;
   }else if(original.sourceType==="cashCustodyTransfer"){
    if(!adminReadRoot||!adminPatchRootAt)throw new Error("خدمة تحديث العهد المرتبطة غير متاحة؛ لم يتم اعتماد عكس التحويل.");
    const ownerUid=id(original.ownerUid||""),transactionId=id(original.custodyTransactionId||""),transferId=id(original.custodyTransferId||"");
    if(!ownerUid||!transactionId||!transferId)throw new Error("مرجع تحويل العهدة غير مكتمل.");
    const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId,source=await adminReadRoot(sourcePath);
    if(!source)throw new Error("حركة العهدة الأصلية غير موجودة.");
    sourceRootUpdate={path:sourcePath,value:{
     "cashCustodyTransfer/active":false,"cashCustodyTransfer/pending":false,"cashCustodyTransfer/pendingJournalId":null,
     "cashCustodyTransfer/lastJournalId":j.id,"cashCustodyTransfer/lastReviewStatus":"reversed","cashCustodyTransfer/reversedAt":now,
     ["cashCustodyTransferHistory/"+transferId+"/status"]:"reversed",
     ["cashCustodyTransferHistory/"+transferId+"/reversedAt"]:now
    }};
    const mirrorId=String(original.custodyMirrorId||"");
    if(mirrorId&&original.destinationOwnerUid)secondaryRootUpdate={path:"cashCustodies/"+id(original.destinationOwnerUid)+"/transactions/"+id(mirrorId),value:{status:"reversed",financialReviewStatus:"reversed",financialJournalId:j.id,financialReversedAt:now}};
    updates["sourceLocks/"+String(original.sourceType)+"_"+id(original.sourceId||journalId)]=null;
   }else if(original.sourceType==="partnerCurrentAccountTransfer"&&original.sourceId){
    if(!adminReadRoot||!adminPatchRootAt)throw new Error("خدمة تحديث جاري الشريك غير متاحة؛ لم يتم اعتماد عكس التحويل.");
    const sourceId=String(original.sourceId),first=sourceId.indexOf("--"),last=sourceId.lastIndexOf("--");
    if(first<=0||last<=first+2)throw new Error("مرجع تحويل جاري الشريك غير صالح.");
    const ownerUid=id(sourceId.slice(0,first)),transactionId=id(sourceId.slice(first+2,last)),transferId=id(sourceId.slice(last+2));
    const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId,source=await adminReadRoot(sourcePath);
    if(!source)throw new Error("حركة العهدة الأصلية غير موجودة.");
    const activeAfterReversal=original.transferDirection==="toCustody";
    sourceRootUpdate={path:sourcePath,value:{
     "partnerCurrentAccountTransfer/active":activeAfterReversal,
     "partnerCurrentAccountTransfer/pending":false,"partnerCurrentAccountTransfer/pendingJournalId":null,
     "partnerCurrentAccountTransfer/pendingTransferId":null,"partnerCurrentAccountTransfer/pendingDirection":null,
     "partnerCurrentAccountTransfer/lastJournalId":j.id,"partnerCurrentAccountTransfer/lastReviewStatus":"reversed",
     "partnerCurrentAccountTransfer/reversedAt":now,"partnerCurrentAccountTransferActive":activeAfterReversal,
     "partnerCurrentAccountLastJournalId":j.id,
     ["partnerCurrentAccountTransferHistory/"+transferId+"/status"]:"reversed",
     ["partnerCurrentAccountTransferHistory/"+transferId+"/reversedAt"]:now
    }};
    updates["sourceLocks/"+String(original.sourceType)+"_"+id(original.sourceId)]=null;
   }else if(original.sourceType==="partnerCurrentAccountExpenseCorrection"&&original.sourceId){
    if(!adminReadRoot||!adminPatchRootAt)throw new Error("خدمة تحديث تصحيح جاري الشريك غير متاحة؛ لم يتم اعتماد عكس التصحيح.");
    const sourceId=String(original.sourceId),first=sourceId.indexOf("--"),last=sourceId.lastIndexOf("--");
    if(first<=0||last<=first+2)throw new Error("مرجع تصحيح جاري الشريك غير صالح.");
    const ownerUid=id(sourceId.slice(0,first)),transactionId=id(sourceId.slice(first+2,last)),correctionId=id(sourceId.slice(last+2));
    const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId,source=await adminReadRoot(sourcePath);
    if(!source)throw new Error("حركة العهدة الأصلية غير موجودة.");
    sourceRootUpdate={path:sourcePath,value:{
     "partnerCurrentAccountTransfer/expenseCorrectionStatus":"reversed",
     "partnerCurrentAccountTransfer/expenseCorrectionReversedByJournalId":j.id,
     "partnerCurrentAccountTransfer/expenseCorrectionReversedAt":now,
     "partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId":null,
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/expenseCorrectionStatus"]:"reversed",
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/expenseCorrectionReversedAt"]:now
    }};
    updates["sourceLocks/"+String(original.sourceType)+"_"+id(original.sourceId)]=null;
   }else if(original.sourceId){
    const sourceDocument=await adminRead("documents/"+id(original.sourceId));
    if(sourceDocument&&sourceDocument.type!=="journal"){
     updates["documents/"+id(original.sourceId)+"/status"]="reversed";
     updates["documents/"+id(original.sourceId)+"/reversedByJournalId"]=j.id;
     updates["documents/"+id(original.sourceId)+"/reversedAt"]=now;
    }
    updates["sourceLocks/"+String(original.sourceType||"")+"_"+id(original.sourceId)]=null;
   }
  }
  if(doc.type==="journal"&&doc.sourceType==="projectEvent"&&doc.sourceId&&adminPatchRootAt){
   const separator=String(doc.sourceId).lastIndexOf("--");
   if(separator>0)sourceRootUpdate={path:"projects/"+id(doc.sourceId.slice(0,separator))+"/events/"+id(doc.sourceId.slice(separator+2)),value:{accountingStatus:"posted",accountingImpact:true,accountingJournalId:j.id,accountingApprovedAt:now,accountingApprovedBy:claims.sub,accountingErrors:null}};
  }else if(doc.type==="journal"&&doc.sourceType==="cashCustody"&&doc.sourceId&&adminPatchRootAt){
   const separator=String(doc.sourceId).indexOf("--");
   if(separator>0){
    const ownerUid=id(doc.sourceId.slice(0,separator)),transactionId=id(doc.sourceId.slice(separator+2)),custody=adminReadRoot?await adminReadRoot("cashCustodies/"+ownerUid+"/transactions/"+transactionId):null;
    const custodyUpdates={financialReviewStatus:"posted",financialJournalId:j.id,financialReviewedAt:now,financialReviewedBy:claims.sub};
    if(custody){
     custodyUpdates.status="approved";
     if(custody.linkedOwnerUid&&custody.linkedTransactionId)await adminPatchRootAt("cashCustodies/"+id(custody.linkedOwnerUid)+"/transactions/"+id(custody.linkedTransactionId),{status:"approved",financialReviewStatus:"posted",financialJournalId:j.id,financialReviewedAt:now,financialReviewedBy:claims.sub});
     if(custody.reversalOf){
      const originalPath="cashCustodies/"+ownerUid+"/transactions/"+id(custody.reversalOf),original=adminReadRoot?await adminReadRoot(originalPath):null;
      if(!original||String(original.reversalTransactionId||"")!==transactionId)throw new Error("حدث العهدة الأصلي لا يطابق طلب العكس؛ أوقف الترحيل وراجع سجل النظام.");
      secondaryRootUpdate=[{path:originalPath,value:{status:"reversed",reversedByTransactionId:transactionId,reversedByJournalId:j.id,reversedAt:now,reversedBy:claims.sub}}];
      if(custody.linkedProjectEventId&&custody.projectCode){
       secondaryRootUpdate.push({path:"projects/"+id(custody.projectCode)+"/events/"+id(custody.linkedProjectEventId),value:{status:"posted",accountingStatus:"posted",accountingImpact:true,accountingDocumentId:j.id,accountingJournalId:j.id,accountingApprovedAt:now,accountingApprovedBy:claims.sub}});
       if(custody.projectEventReversal&&custody.projectEventReversal.reversesEventId)secondaryRootUpdate.push({path:"projects/"+id(custody.projectCode)+"/events/"+id(custody.projectEventReversal.reversesEventId),value:{status:"reversed",reversedByEventId:id(custody.linkedProjectEventId),reversedByJournalId:j.id,reversedAt:now}});
      }
     }
    }
    sourceRootUpdate={path:"cashCustodies/"+ownerUid+"/transactions/"+transactionId,value:custodyUpdates};
   }
  }else if(doc.type==="journal"&&doc.sourceType==="cashCustodyTransfer"&&doc.sourceId&&adminPatchRootAt){
    const ownerUid=id(doc.ownerUid),transactionId=id(doc.custodyTransactionId),transferId=id(doc.custodyTransferId);
    if(!ownerUid||!transactionId||!transferId)throw new Error("مرجع تحويل العهدة غير صالح.");
    const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId;
    const source=adminReadRoot?await adminReadRoot(sourcePath):null,transfer=source&&source.cashCustodyTransfer||{};
    if(!source||transfer.pending!==true||transfer.pendingJournalId!==j.id||transfer.transferId!==transferId||transfer.destinationOwnerUid!==doc.destinationOwnerUid)throw new Error("حالة حركة العهدة لا تطابق طلب التحويل. لم يتم تغيير الأرصدة.");
    sourceRootUpdate={path:sourcePath,value:{
     "cashCustodyTransfer/active":true,"cashCustodyTransfer/pending":false,"cashCustodyTransfer/pendingJournalId":null,
     "cashCustodyTransfer/lastJournalId":j.id,"cashCustodyTransfer/lastReviewStatus":"posted",
     ["cashCustodyTransferHistory/"+transferId+"/status"]:"posted",
     ["cashCustodyTransferHistory/"+transferId+"/approvedAt"]:now,
     ["cashCustodyTransferHistory/"+transferId+"/approvedBy"]:claims.sub
    }};
    const mirrorId=id(doc.custodyMirrorId),destinationOwnerUid=id(doc.destinationOwnerUid);
    if(mirrorId&&destinationOwnerUid)secondaryRootUpdate={path:"cashCustodies/"+destinationOwnerUid+"/transactions/"+mirrorId,value:{status:"approved",financialReviewStatus:"posted",financialJournalId:j.id,financialReviewedAt:now,financialReviewedBy:claims.sub,cashCustodyTransfer:{active:true,pending:false,sourceOwnerUid:ownerUid,sourceTransactionId:transactionId,transferId,journalId:j.id}}};
  }else if(doc.type==="journal"&&doc.sourceType==="partnerCurrentAccountTransfer"&&doc.sourceId&&adminPatchRootAt){
    const sourceId=String(doc.sourceId),first=sourceId.indexOf("--"),last=sourceId.lastIndexOf("--");
    if(first<=0||last<=first+2)throw new Error("مرجع تحويل جاري الشريك غير صالح.");
    const ownerUid=id(sourceId.slice(0,first)),transactionId=id(sourceId.slice(first+2,last)),transferId=id(sourceId.slice(last+2));
    const custody=adminReadRoot?await adminReadRoot("cashCustodies/"+ownerUid+"/transactions/"+transactionId):null;
    const transfer=custody&&custody.partnerCurrentAccountTransfer||{};
    if(!custody||transfer.pending!==true||transfer.pendingJournalId!==j.id||transfer.pendingTransferId!==transferId||transfer.pendingDirection!==doc.transferDirection)throw new Error("حالة حركة العهدة لا تطابق طلب تحويل جاري الشريك. لم يتم تغيير رصيدها.");
    const active=doc.transferDirection==="toCurrent";
    sourceRootUpdate={path:"cashCustodies/"+ownerUid+"/transactions/"+transactionId,value:{
     "partnerCurrentAccountTransfer/active":active,
     "partnerCurrentAccountTransfer/pending":false,
     "partnerCurrentAccountTransfer/pendingJournalId":null,
     "partnerCurrentAccountTransfer/pendingTransferId":null,
     "partnerCurrentAccountTransfer/pendingDirection":null,
     "partnerCurrentAccountTransfer/lastJournalId":j.id,
     "partnerCurrentAccountTransfer/lastDirection":doc.transferDirection,
     "partnerCurrentAccountTransfer/transferTreatment":doc.transferDirection==="toCurrent"?(doc.transferTreatment||"custodyReclassification"):"custodyReclassification",
     "partnerCurrentAccountTransfer/lastReviewStatus":"posted",
     "partnerCurrentAccountTransfer/lastReviewReason":null,
     "partnerCurrentAccountTransfer/updatedAt":now,
     "partnerCurrentAccountTransfer/updatedBy":claims.sub,
     ["partnerCurrentAccountTransferHistory/"+transferId+"/status"]:"posted",
     ["partnerCurrentAccountTransferHistory/"+transferId+"/approvedAt"]:now,
     ["partnerCurrentAccountTransferHistory/"+transferId+"/approvedBy"]:claims.sub,
     "partnerCurrentAccountTransferActive":active,
     "partnerCurrentAccountLastJournalId":j.id
    }};
   }else if(doc.type==="journal"&&doc.sourceType==="partnerCurrentAccountExpenseCorrection"&&doc.sourceId&&adminPatchRootAt){
    const sourceId=String(doc.sourceId),first=sourceId.indexOf("--"),last=sourceId.lastIndexOf("--");
    if(first<=0||last<=first+2)throw new Error("مرجع تصحيح جاري الشريك غير صالح.");
    const ownerUid=id(sourceId.slice(0,first)),transactionId=id(sourceId.slice(first+2,last)),correctionId=id(sourceId.slice(last+2));
    const sourcePath="cashCustodies/"+ownerUid+"/transactions/"+transactionId,source=adminReadRoot?await adminReadRoot(sourcePath):null,transfer=source&&source.partnerCurrentAccountTransfer||{};
    if(!source||transfer.expenseCorrectionPendingJournalId!==j.id)throw new Error("طلب تصحيح المصروف لا يطابق الحركة الأصلية. لم يتم تغيير الأرصدة.");
    sourceRootUpdate={path:sourcePath,value:{
     "partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId":null,
     "partnerCurrentAccountTransfer/expenseCorrectionStatus":"posted",
     "partnerCurrentAccountTransfer/expenseCorrectionJournalId":j.id,
     "partnerCurrentAccountTransfer/transferTreatment":"personalWithdrawal",
     "partnerCurrentAccountTransfer/expenseCorrectionReason":null,
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/status"]:"posted",
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/approvedAt"]:now,
     ["partnerCurrentAccountTransferHistory/"+correctionId+"/approvedBy"]:claims.sub
    }};
   }
  if(doc.type==="journal"&&j&&(!doc.sourceType||["manual","stockIssue","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssueReversal"].includes(String(doc.sourceType)))&&!doc.openingBalance&&adminReadRoot){
    const projectCodes=new Map();
    (Array.isArray(doc.lines)?doc.lines:[]).forEach(line=>{
     const code=String(line&& (line.projectCode||line.costCenterId)||"").trim();
     if(!code)return;
     const group=projectCodes.get(code)||{debit:0,credit:0,lines:[]};
     group.debit+=Number(line.debit||0);group.credit+=Number(line.credit||0);
     group.lines.push(line);projectCodes.set(code,group);
    });
    const generatedPatches=[];
    for(const [candidate,group] of projectCodes){
     const projectCode=id(candidate),project=await adminReadRoot("projects/"+projectCode);
     if(!project)continue;
     const events=project.events&&typeof project.events==="object"?project.events:{};
     const existingEntry=Object.entries(events).find(([,event])=>event&&String(event.sourceJournalId||"")===String(doc.id));
     const eventId=existingEntry?String(existingEntry[0]):"FINJRN_"+String(doc.id).replace(/[^A-Za-z0-9_-]/g,"_")+"_"+projectCode.replace(/[^A-Za-z0-9_-]/g,"_");
     const isStockIssue=doc.sourceType==="stockIssue",isSalesCogs=doc.sourceType==="salesInvoiceCogs",isCogsReversal=doc.sourceType==="salesInvoiceCogsReversal"||doc.sourceType==="stockIssueReversal";
     const isLinkedSalesCogs=Boolean(isStockIssue&&doc.stockIssueChange&&doc.stockIssueChange.sourceSalesJournalId);
     const sourceCustomer=group.lines.find(line=>line.sourceCustomerId||line.sourceCustomerName)||{},sourceSupplier=group.lines.find(line=>line.supplierId||line.supplierName)||{};
     const event={
      ...(existingEntry&&existingEntry[1]||{}),id:eventId,projectCode,type:isStockIssue?(isLinkedSalesCogs?"sales_cogs":"stock_issue"):isSalesCogs?"sales_cogs":isCogsReversal?"sales_cogs_reversal":"manual_journal",actionCode:isStockIssue?(isLinkedSalesCogs?"sales_cogs":"stock_issue"):isSalesCogs?"sales_cogs":isCogsReversal?"sales_cogs_reversal":"manual_journal",
      actionName:isLinkedSalesCogs?"تكلفة البضاعة المباعة — قيد مبيعات "+String(doc.stockIssueChange.sourceSalesJournalId):isStockIssue?"صرف مخزني للمشروع":isSalesCogs?"تكلفة البضاعة المباعة للمشروع":isCogsReversal?"عكس تكلفة البضاعة المباعة":doc.reversalOf?"قيد عكسي مرتبط بالمشروع":"قيد يومية مرتبط بالمشروع",
      financialEffect:isStockIssue||isSalesCogs?"expense":"none",partyType:isSalesCogs||isLinkedSalesCogs?"client":isStockIssue&&sourceSupplier.supplierId?"vendor":"",partyCode:isSalesCogs?txt(sourceCustomer.sourceCustomerId||"",120):isLinkedSalesCogs?txt(sourceCustomer.sourceCustomerId||"",120):txt(sourceSupplier.supplierId||"",120),partyName:isSalesCogs?txt(sourceCustomer.sourceCustomerName||"",180):isLinkedSalesCogs?txt(sourceCustomer.sourceCustomerName||"",180):txt(sourceSupplier.supplierName||"",180),
      date:doc.date,referenceNo:txt(doc.reference||doc.number||doc.id,120),
      amount:rnd(Math.max(group.debit,group.credit)),settledAmount:0,currency:doc.currency||"EGP",
      status:"posted",accountingStatus:"posted",accountingImpact:true,accountingDocumentId:doc.id,
      accountingJournalId:j.id,sourceDocumentId:doc.id,sourceJournalId:doc.id,
      reversesJournalId:doc.reversalOf||"",lineCount:group.lines.length,
      note:group.lines.map(line=>String(line.description||"").trim()).filter(Boolean).join("؛ ").slice(0,1000),
      createdBy:doc.createdBy||claims.sub,createdByName:doc.createdByName||txt(profile.fullName||profile.username||profile.email,120),
      createdAt:existingEntry&&existingEntry[1].createdAt||doc.createdAt||now,updatedAt:now,
      accountingApprovedAt:now,accountingApprovedBy:claims.sub
     };
     generatedPatches.push({path:"projects/"+projectCode+"/events/"+eventId,value:event});
    }
    if(generatedPatches.length){
     const existingPatches=Array.isArray(sourceRootUpdate)?sourceRootUpdate:(sourceRootUpdate?[sourceRootUpdate]:[]);
     sourceRootUpdate=existingPatches.concat(generatedPatches);
    }
   }
  if(doc.type==="cash"&&j&&doc.projectCode&&adminReadRoot){
    const projectCode=id(doc.projectCode),project=await adminReadRoot("projects/"+projectCode);
    if(!project)throw new Error("المشروع المرتبط بحركة الخزينة غير موجود؛ لم يتم حفظ ربط الحدث.");
    const movement=String(doc.movementType||"");
    const cashEventMap={
     customer_receipt:{actionCode:"customer_collection",actionName:"تحصيل من عميل",effect:"cash_in",partyType:"client"},
     supplier_payment:{actionCode:"supplier_payment",actionName:"سداد إلى مورد",effect:"cash_out",partyType:"vendor"},
     other_receipt:{actionCode:"cash_received",actionName:"استلام نقدية / إيراد آخر",effect:"cash_in",partyType:""},
     other_payment:{actionCode:"cash_payment",actionName:"مصروف / مدفوعات أخرى",effect:"cash_out",partyType:""},
     employee_custody:{actionCode:"advance_paid",actionName:"تسليم عهدة لموظف",effect:"cash_out",partyType:""},
     employee_custody_return:{actionCode:"cash_received",actionName:"استرداد عهدة من موظف",effect:"cash_in",partyType:""},
     employee_advance:{actionCode:"advance_paid",actionName:"صرف سلفة لموظف",effect:"cash_out",partyType:""},
     employee_advance_recovery:{actionCode:"cash_received",actionName:"تحصيل سلفة من موظف",effect:"cash_in",partyType:""}
    };
    const mapped=cashEventMap[movement];
    if(mapped){
     const partyCode=txt(doc.partyId||"",120),projectPartyType=mapped.partyType;
     if(projectPartyType&&partyCode){
      const linkedCodes=projectPartyType==="vendor"?(Array.isArray(project.vendorCodes)?project.vendorCodes:[]):(Array.isArray(project.clientCodes)?project.clientCodes:(project.clientCode?[project.clientCode]:[]));
      if(!linkedCodes.map(String).includes(String(partyCode)))throw new Error("الطرف في حركة الخزينة لم يعد مرتبطًا بالمشروع؛ راجع بيانات المشروع قبل الترحيل.");
     }
     const projectEvents=project.events&&typeof project.events==="object"?project.events:{};
     const existingEntry=Object.entries(projectEvents).find(([,event])=>event&&String(event.sourceDocumentId||event.sourceCashDocumentId||"")===String(doc.id));
     const eventId=existingEntry?String(existingEntry[0]):"FINCASH_"+String(doc.id).replace(/[^A-Za-z0-9_-]/g,"_");
     const event={
      ...(existingEntry&&existingEntry[1]||{}),id:eventId,projectCode,type:mapped.effect==="cash_in"?"customer_collection":"supplier_payment",
      actionCode:mapped.actionCode,actionName:mapped.actionName,financialEffect:mapped.effect,
      partyType:projectPartyType,partyCode,partyName:txt(doc.partyName||doc.employeeName||"",180),
      date:doc.date,referenceNo:txt(doc.reference||doc.id,120),amount:Number(doc.amount||0),settledAmount:Number(doc.amount||0),
      currency:doc.currency||"EGP",status:"posted",accountingStatus:"posted",accountingImpact:true,
      accountingDocumentId:doc.id,accountingJournalId:j.id,sourceDocumentId:doc.id,sourceCashDocumentId:doc.id,
      sourceJournalId:j.id,linkedCashDocumentId:doc.id,note:txt(doc.description||"",1000),
      createdBy:doc.createdBy||claims.sub,createdByName:doc.createdByName||txt(profile.fullName||profile.username||profile.email,120),
      createdAt:existingEntry&&existingEntry[1].createdAt||doc.createdAt||now,updatedAt:now,
      accountingApprovedAt:now,accountingApprovedBy:claims.sub
     };
     sourceRootUpdate={path:"projects/"+projectCode+"/events/"+eventId,value:event};
     const cogsJournalId=String(j.relatedJournalId||""),cogsJournalRecord=cogsJournalId?updates["journals/"+cogsJournalId]:null;
     if(cogsJournalRecord){
      const cogsEvents=project.events&&typeof project.events==="object"?project.events:{},existingCogsEntry=Object.entries(cogsEvents).find(([,row])=>row&&String(row.sourceJournalId||"")===cogsJournalId),cogsEventId=existingCogsEntry?String(existingCogsEntry[0]):"FININV_COGS_"+String(doc.id).replace(/[^A-Za-z0-9_-]/g,"_");
      const cogsEvent={...(existingCogsEntry&&existingCogsEntry[1]||{}),id:cogsEventId,projectCode,type:"sales_cogs",actionCode:"sales_cogs",actionName:"تكلفة البضاعة المباعة — فاتورة "+String(invoice.number||doc.id),financialEffect:"expense",partyType:"client",partyCode:id(invoice.partyId||""),partyName:txt(invoice.partyName||"",180),date:invoice.date,referenceNo:txt(invoice.number||doc.id,120),amount:Number(cogsJournalRecord.balance&&cogsJournalRecord.balance.debit||0),settledAmount:0,currency:invoice.currency||"EGP",status:"posted",accountingStatus:"posted",accountingImpact:true,accountingDocumentId:doc.id,accountingJournalId:cogsJournalId,sourceDocumentId:doc.id,sourceJournalId:cogsJournalId,relatedSalesJournalId:j.id,createdBy:invoice.createdBy||claims.sub,createdByName:invoice.createdByName||txt(profile.fullName||profile.username||profile.email,120),createdAt:existingCogsEntry&&existingCogsEntry[1].createdAt||invoice.createdAt||now,updatedAt:now};
      const existingSecondary=Array.isArray(secondaryRootUpdate)?secondaryRootUpdate:secondaryRootUpdate?[secondaryRootUpdate]:[];
      secondaryRootUpdate=existingSecondary.concat([{path:"projects/"+projectCode+"/events/"+cogsEventId,value:cogsEvent}]);
     }
    }
   }
  if(doc.type==="invoice"&&j&&adminReadRoot){
    const invoice=doc,invoiceType=invoice.invoiceType==="purchase"?"purchase":"sales",partyType=invoiceType==="purchase"?"vendor":"client";
    const candidates=[invoice.projectCode,...(Array.isArray(invoice.lines)?invoice.lines.map(line=>line&&(line.projectCode||line.costCenterId)).filter(Boolean):[])].map(value=>String(value||"").trim()).filter(Boolean);
    let projectCode="",project=null;
    for(const candidate of [...new Set(candidates)]){
     const found=await adminReadRoot("projects/"+id(candidate));
     if(found){projectCode=id(candidate);project=found;break;}
    }
    if(projectCode&&project){
     const events=project.events&&typeof project.events==="object"?project.events:{};
     const existingEntry=Object.entries(events).find(([,event])=>event&&String(event.sourceDocumentId||event.linkedInvoiceId||"")===String(doc.id));
     const eventId=existingEntry?String(existingEntry[0]):"FININV_"+String(doc.id).replace(/[^A-Za-z0-9_-]/g,"_");
     const event={...(existingEntry&&existingEntry[1]||{}),id:eventId,projectCode,type:invoiceType==="purchase"?"supplier_invoice":"customer_invoice",actionCode:invoiceType==="purchase"?"supplier_invoice":"customer_invoice",actionName:invoiceType==="purchase"?"استلام فاتورة مورد":"إصدار فاتورة للعميل",financialEffect:invoiceType==="purchase"?"payable":"receivable",partyType,partyCode:id(invoice.partyId||""),partyName:txt(invoice.partyName||"",180),date:invoice.date,referenceNo:txt(invoice.number||"",120),invoiceNumber:txt(invoice.number||"",120),amount:Number(invoice.total||invoice.totals&&invoice.totals.total||0),settledAmount:0,currency:invoice.currency||"EGP",status:"posted",accountingStatus:"posted",accountingImpact:true,accountingDocumentId:doc.id,accountingJournalId:j.id,sourceDocumentId:doc.id,linkedInvoiceId:doc.id,createdBy:invoice.createdBy||claims.sub,createdByName:invoice.createdByName||txt(profile.fullName||profile.username||profile.email,120),createdAt:existingEntry&&existingEntry[1].createdAt||invoice.createdAt||now,updatedAt:now};
     sourceRootUpdate={path:"projects/"+projectCode+"/events/"+eventId,value:event};
    }
   }
   if(doc.type==="journal"&&doc.sourceType==="hrPayroll"&&doc.sourceId&&adminPatchRootAt){
    const payrollId=id(doc.sourceId),payrollPath="hr/payrollRuns/"+payrollId,payrollRun=await adminReadRoot(payrollPath);
    if(!payrollRun||payrollRun.status!=="finance_pending"||String(payrollRun.financialDocumentId||"")!==String(docId))throw new Error("كشف المرتبات المصدر غير مرتبط بمستند المراجعة الحالي؛ لم يتم ترحيل حالة المرتبات.");
    const payrollUpdate={path:payrollPath,value:Object.assign({},payrollRun,{
      status:"financial_posted",financialStatus:"posted",
      financialJournalId:j.id,financialJournalNumber:j.number||"",
      financialPostedAt:now,financialPostedBy:claims.sub,financialReviewReason:"",
      approvalHistory:[...(payrollRun.approvalHistory||[]),{action:"financial_posted",at:now,by:claims.sub,documentId:docId,journalId:j.id}]
    })};
    const prior=Array.isArray(sourceRootUpdate)?sourceRootUpdate:(sourceRootUpdate?[sourceRootUpdate]:[]);
    sourceRootUpdate=prior.concat([payrollUpdate]);
   }
   await persistFinancialReviewUpdates(updates,sourceRootUpdate,secondaryRootUpdate,adminPatch,adminPatchRoot,adminPatchRootAt);
  return {success:true,status:"posted",journalId:j.id};
 }
 if(action==="returnToReview"){requireFinanceArea("review","edit");throw new Error("إعادة الإرسال المباشر غير مسموح بها لأنها تتجاوز التحقق المحاسبي. أعد حفظ القيد أو الفاتورة من الشاشة المخصصة ليُعاد احتساب الأخطاء والتحقق من البيانات قبل دخول قائمة المراجعة.");}
 throw new Error("Unknown financial action.");
}
