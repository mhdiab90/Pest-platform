(function(){
'use strict';

const DEFAULT_COMPANY_TAX_REGISTRATION_NUMBER='589845268';
const normalizeTaxRegistrationNumber=value=>String(value||'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^0-9]/g,'');
const companyTaxRegistrationNumber=()=>normalizeTaxRegistrationNumber((typeof window!=='undefined'&&window.PEST_COMPANY_TAX_REGISTRATION_NUMBER)||'')||DEFAULT_COMPANY_TAX_REGISTRATION_NUMBER;
const detectEtaInvoiceDirection=extracted=>{
 const issuerIsCompany=normalizeTaxRegistrationNumber(extracted&&extracted.issuerTaxNumber)===companyTaxRegistrationNumber();
 const recipientIsCompany=normalizeTaxRegistrationNumber(extracted&&extracted.recipientTaxNumber)===companyTaxRegistrationNumber();
 return issuerIsCompany===recipientIsCompany?'':issuerIsCompany?'sales':'purchase';
};
const parseEtaPartyBlock=block=>{
 const source=String(block||''),name=source.match(/Taxpayer\s+Name\s*:\s*([\s\S]*?)(?=\s+Registration\s+Number\s*:)/i),tax=source.match(/Registration\s+Number\s*:\s*#?\s*([0-9]{6,15})/i);
 return {name:String(name&&name[1]||'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim(),taxNumber:normalizeTaxRegistrationNumber(tax&&tax[1])};
};
const parseEtaInvoiceParties=value=>{
 const source=String(value||''),issuerMarker=/Issuer\s*\(\s*From\s*\)/i.exec(source),recipientMarker=/Recipients?\s*\(\s*To\s*\)/i.exec(source);
 if(!issuerMarker||!recipientMarker||recipientMarker.index<=issuerMarker.index)return {};
 const rest=source.slice(recipientMarker.index+recipientMarker[0].length),itemMarker=/Code\s+Name/i.exec(rest);
 const issuer=parseEtaPartyBlock(source.slice(issuerMarker.index+issuerMarker[0].length,recipientMarker.index));
 const recipient=parseEtaPartyBlock(itemMarker?rest.slice(0,itemMarker.index):rest);
 return {issuerName:issuer.name,issuerTaxNumber:issuer.taxNumber,recipientName:recipient.name,recipientTaxNumber:recipient.taxNumber};
};
const parseInternalInvoiceNumber=value=>{
 const source=String(value||'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
 const marker=/\bInternal\s*id\s*[:：]\s*/i.exec(source);
 if(!marker)return '';
 let candidate=source.slice(marker.index+marker[0].length).split(/\r?\n/,1)[0];
 const nextField=/\s+(?=(?:Document\s+Type(?:\s+Version)?|Date\s+Time\s+Issued|Issue\s+Date(?:\s+Time)?|Invoice\s+Date|Issuer\s*\(\s*From\s*\)|Recipients?\s*\(\s*To\s*\)|Seller\b|Buyer\b|Internal\s*id\s*[:：]|Total\s+(?:Sales\s+)?Amount|Taxable\s+Items|Items\s+Count|Payment\s+Method|Signature\b|QR\s+Code)(?:\s|[:：]|$))/i.exec(candidate);
 if(nextField)candidate=candidate.slice(0,nextField.index);
  const valueMatch=/^\s*[:：#-]*\s*([0-9٠-٩۰-۹]+)/.exec(candidate);
  return valueMatch?valueMatch[1].replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))):'';
};
const today=()=>new Date().toISOString().slice(0,10);
const openingBalanceDefaultDate=value=>{
 const match=/^(\d{4})-(\d{2})$/.exec(String(value||''));
 const date=match?new Date(Date.UTC(Number(match[1]),Number(match[2])-1,0)):new Date(Date.now()-86400000);
 return date.toISOString().slice(0,10);
};
const rows=o=>o?Object.entries(o).map(([key,v])=>Object.assign({id:v&&v.id||key,code:v&&v.code||key},v||{})):[];
const id=p=>p+'_'+(crypto.randomUUID?crypto.randomUUID().replace(/-/g,''):Date.now());
const n=v=>Number(v)||0;
const fmt=v=>new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n(v));
const journalSourceLabel=record=>{const sourceType=record&&record.openingBalance?'openingBalance':String(record&&record.sourceType||'manual');return ({openingBalance:'الأرصدة الافتتاحية',invoice:'فاتورة',cash:'الخزينة',bankLine:'البنك',projectEvent:'حدث مشروع',cashCustody:'عهدة شخصية',cashCustodyTransfer:'تحويل عهدة',partnerCurrentAccountTransfer:'تحويل جاري شريك',partnerCurrentAccountExpenseCorrection:'تصحيح جاري شريك',journalRevision:'تعديل معتمد لقيد',legacyImport:'استيراد أرشيف القيود',manual:'يدوي'}[sourceType]||sourceType||'يدوي');};
/* sales-register-helpers:start */
const salesRegisterMonthInRange=(dateText,from,to)=>{const month=String(dateText||'').slice(0,7);if(!month)return false;if(from&&month<String(from))return false;if(to&&month>String(to))return false;return true;};
const salesRegisterLineNet=doc=>(Array.isArray(doc&&doc.lines)?doc.lines:[]).reduce((sum,line)=>sum+Number(line&&line.quantity||0)*Number(line&&line.unitPrice||0)-Number(line&&line.discount||0),0)-Number(doc&&doc.discount||0);
const buildSalesRegister=(documents,from,to)=>{
 const rows=(Array.isArray(documents)?documents:[]).filter(doc=>doc&&doc.type==='invoice'&&doc.invoiceType==='sales'&&doc.status==='posted'&&salesRegisterMonthInRange(doc.date,from,to)).map(doc=>{
  const total=Number(doc.total||doc.totals&&doc.totals.total||0);
  const net=doc.totals&&doc.totals.net!==undefined?Number(doc.totals.net):salesRegisterLineNet(doc);
  const vat=doc.totals&&doc.totals.vat!==undefined?Number(doc.totals.vat):Number(doc.taxAmount||0);
  const otherTax=Math.round((total-net-vat)*100)/100;
  const paid=Number(doc.paidAmount||0);
  return {id:String(doc.id||''),number:String(doc.number||''),date:String(doc.date||'').slice(0,10),partyId:String(doc.partyId||''),partyName:String(doc.partyName||doc.partyId||''),net:net,vat:vat,otherTax:otherTax,total:total,paid:paid,remaining:Math.max(0,total-paid-Number(doc.creditedTotal||0)),journalId:String(doc.journalId||doc.sourceJournalId||''),journalNumber:String(doc.journalNumber||'')};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.number.localeCompare(b.number));
 const totals=rows.reduce((acc,row)=>{acc.net+=row.net;acc.vat+=row.vat;acc.otherTax+=row.otherTax;acc.total+=row.total;acc.paid+=row.paid;acc.remaining+=row.remaining;return acc;},{net:0,vat:0,otherTax:0,total:0,paid:0,remaining:0});
 const pending=(Array.isArray(documents)?documents:[]).filter(doc=>doc&&doc.type==='invoice'&&doc.invoiceType==='sales'&&doc.status!=='posted'&&salesRegisterMonthInRange(doc.date,from,to)).length;
 const creditNotes=(Array.isArray(documents)?documents:[]).filter(doc=>doc&&doc.type==='creditNote'&&doc.invoiceType==='sales'&&doc.status==='posted'&&salesRegisterMonthInRange(doc.date,from,to)).map(doc=>({id:String(doc.id||''),number:String(doc.number||''),date:String(doc.date||'').slice(0,10),partyName:String(doc.partyName||doc.partyId||''),sourceInvoiceNumber:String(doc.sourceInvoiceNumber||''),reason:String(doc.reason||''),goodsReturned:Boolean(doc.goodsReturned),net:Number(doc.totals&&doc.totals.net||0),vat:Number(doc.totals&&doc.totals.vat||0),total:Number(doc.totals&&doc.totals.total||0),journalId:String(doc.journalId||''),journalNumber:String(doc.journalNumber||'')})).sort((a,b)=>a.date.localeCompare(b.date)||a.number.localeCompare(b.number));
 const creditTotals=creditNotes.reduce((acc,row)=>{acc.net+=row.net;acc.vat+=row.vat;acc.total+=row.total;return acc;},{net:0,vat:0,total:0});
 return {rows:rows,totals:totals,pending:pending,creditNotes:creditNotes,creditTotals:creditTotals};
};
/* sales-register-helpers:end */
/* aging-helpers:start */
const AGING_BUCKETS=[{key:'d0',label:'0 - 30 يوم',max:30},{key:'d30',label:'31 - 60 يوم',max:60},{key:'d60',label:'61 - 90 يوم',max:90},{key:'d90',label:'91 - 180 يوم',max:180},{key:'d180',label:'أكثر من 180 يوم',max:Infinity}];
const agingDayValue=value=>{const text=String(value||'').slice(0,10);if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text))return null;const parsed=Date.parse(text+'T00:00:00Z');return Number.isNaN(parsed)?null:parsed;};
const agingDays=(invoiceDate,asOf)=>{const from=agingDayValue(invoiceDate),to=agingDayValue(asOf);if(from===null||to===null)return 0;return Math.max(0,Math.round((to-from)/86400000));};
const agingBucketKey=days=>{const value=Math.max(0,Math.floor(Number(days)||0));const bucket=AGING_BUCKETS.find(item=>value<=item.max);return bucket?bucket.key:'d180';};
const buildAgingRows=(items,asOf)=>{
 const parties=new Map();
 (Array.isArray(items)?items:[]).forEach(item=>{
  const remaining=Number(item&&item.remaining||0);
  if(!(remaining>0.009))return;
  const key=String(item.partyId||'');
  if(!key)return;
  if(!parties.has(key))parties.set(key,{partyId:key,partyName:String(item.partyName||key),cells:{},total:0,count:0,oldest:''});
  const party=parties.get(key),bucketKey=agingBucketKey(agingDays(item.date,asOf)),dateText=String(item.date||'').slice(0,10);
  party.cells[bucketKey]=(party.cells[bucketKey]||0)+remaining;
  party.total+=remaining;
  party.count+=1;
  if(dateText&&(!party.oldest||dateText<party.oldest))party.oldest=dateText;
 });
 const rows=Array.from(parties.values()).sort((a,b)=>b.total-a.total||a.partyName.localeCompare(b.partyName,'ar'));
 const totals={};
 AGING_BUCKETS.forEach(bucket=>{totals[bucket.key]=rows.reduce((sum,row)=>sum+Number(row.cells[bucket.key]||0),0);});
 return {rows:rows,totals:totals,openTotal:rows.reduce((sum,row)=>sum+row.total,0),invoiceCount:rows.reduce((sum,row)=>sum+row.count,0)};
};
/* aging-helpers:end */
const dl=(name,txt)=>{const b=new Blob([txt],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1200);};
function FinanceModule(props){
 const {db,currentUser,rtl:rtlProp,language,workerBase,userDirectory=[],can:permissionCheck}=props;
 const rtl=language?language==="ar":rtlProp!==false;
 const t=(ar,en)=>rtl?ar:en,base=workerBase||window.location.origin;

 const financeEnglishLabels=Object.freeze({
  "النظام المالي والمحاسبي":"Financial & Accounting System",
  "دفتر أستاذ مستقل — لا ترحيل قبل المراجعة والاعتماد":"Separate General Ledger — No Posting Before Review & Approval",
  "ملخص مالي":"Financial Overview","القيود اليومية":"Journal Entries","الأرصدة الافتتاحية":"Opening Balances","المراجعة والاعتماد":"Review & Approval",
  "فواتير العملاء والموردين":"Customer & Supplier Invoices","الإجراءات المحولة إليّ":"Tasks Assigned to Me",
  "كشوف الأطراف والعاملين":"Party & Employee Statements","البيانات الأساسية والاستيراد":"Master Data & Import","دليل الأكواد والبيانات الأساسية":"Master Codes & Master Data",
  "دليل الحسابات":"Chart of Accounts","مراكز التكلفة":"Cost Centers","المخزون والأكواد":"Inventory & Item Codes","حركة وأرصدة المخزون":"Inventory Balances & Movements",
  "الخزينة والتحصيل والسداد":"Cash & Receipts / Payments","كشوف البنوك":"Bank Statements","الضرائب":"Taxes",
  "القوائم المالية":"Financial Statements","القوائم والتقارير المالية":"Financial Statements & Reports",
  "إجمالي المدين":"Total Debit","إجمالي الدائن":"Total Credit","إجمالي الكمية":"Total Quantity",
  "صافي الربح / الخسارة":"Net Profit / Loss","بانتظار المراجعة":"Pending Review",
  "من شهر":"From Month","إلى شهر":"To Month","تحديث التقارير":"Refresh Reports","الأداء المالي":"Financial Performance",
  "يعتمد الملخص على القيود المرحّلة بالفترة المحددة.":"The summary is based on posted journal entries for the selected period.",
  "الإيرادات":"Revenue","المصروفات":"Expenses","الأصول":"Assets","أصول":"Assets","الالتزامات":"Liabilities",
  "المستندات الأخيرة":"Recent Documents","المستند":"Document","النوع":"Type","التاريخ":"Date","الحالة":"Status",
  "الحساب":"Account","البيان":"Description","مدين":"Debit","دائن":"Credit","مركز التكلفة":"Cost Center",
  "الطرف التحليلي":"Analytical Party","الطرف":"Party","حذف":"Delete","إضافة سطر":"Add Line",
  "سطور القيد":"Journal Entry Lines","يجب أن يتساوى المدين والدائن.":"Total debits must equal total credits.",
  "بيانات القيد":"Journal Entry Details","قيد مزدوج. لا يتم ترحيله قبل مراجعة مستخدم مخوّل.":"Double-entry journal. It will not be posted before review by an authorized user.",
  "المرجع":"Reference","المدين":"Debit","الدائن":"Credit","الفرق":"Difference",
  "حفظ وإرسال للمراجعة":"Save & Submit for Review","حفظ وإرسال إلى المراجعة":"Save & Submit for Review",
  "سجل القيود اليومية الموحد":"Unified Journal Register","رقم القيد":"Journal Entry No.","المصدر":"Source",
  "فتح القيد":"Open Journal Entry","تفاصيل القيد":"Journal Entry Details","إغلاق":"Close",
  "إضافة سطر":"Add Line","حفظ التعديلات":"Save Changes","إنشاء قيد عكسي":"Create Reversing Entry",
  "إلغاء القيد":"Cancel Journal Entry","حذف القيد":"Delete Journal Entry","فاتورة":"Invoice",
  "الخزينة":"Cash","البنك":"Bank","حدث مشروع":"Project Event","عهدة شخصية":"Employee Custody","يدوي":"Manual",
  "نوع الفاتورة":"Invoice Type","مشتريات / مورد":"Purchase / Supplier","مبيعات / عميل":"Sales / Customer",
  "مشتريات":"Purchases","مبيعات":"Sales","العملة":"Currency","EGP — جنيه مصري":"EGP — Egyptian Pound",
  "EGP — الجنيه المصري":"EGP — Egyptian Pound","جنيه مصري EGP":"Egyptian Pound (EGP)",
  "الجنيه المصري":"Egyptian Pound",

  "قطعة":"Piece","تاريخ":"Date","بيان":"Description","الوصف":"Description","مرجع":"Reference","كود":"Code",
  "تليفون":"Phone","موبايل":"Mobile","التسجيل الضريبي":"Tax Registration","البريد الالكتروني":"Email",
  "تصنيف مخزني":"Inventory Classification","كود المجموعة":"Group Code","الإصدار":"Version","الاصدار":"Version",
  "كود الحساب":"Account Code","نوع":"Type","كود الحساب الأب":"Parent Account Code","تجميعي":"Group / Control",
  "كود المشروع":"Project Code","المشروع":"Project","تاريخ السريان":"Effective Date","بضاعة":"Goods",
  "مواد خام":"Raw Materials","مدخلات":"Input","مخرجات":"Output","اختر الصنف":"Select Item",
  "وصف البند":"Line Description","طبيعة البند":"Line Type","حساب المصروف":"Expense Account",
  "حساب الإيراد":"Revenue Account","الخصم":"Discount","إضافة بند":"Add Line",
  "تصنيف بنود الفاتورة":"Invoice Line Classification","تكويد الطرف واختياره":"Create and Select Party",
  "تكويد الصنف واختياره":"Create and Select Item","اقتراحات التكويد بعد قراءة الفاتورة":"Coding Suggestions from Invoice",
  "حساب المخزون / المبيعات المرتبط بالصنف":"Inventory / Sales Account Linked to Item",
  "خدمة / مصروف أو إيراد":"Service / Expense or Revenue","1410 — ضريبة مدخلات":"1410 — Input VAT",
  "2110 — ضريبة مخرجات":"2110 — Output VAT","ضريبة قيمة مضافة أساسية 14%":"Standard VAT 14%",
  "حساب الضريبة":"Tax Account","ضريبة/رسم إضافي":"Additional Tax / Fee",
  "المقترح المحاسبي قبل الحفظ":"Accounting Preview Before Saving","الحساب / التعديل":"Account / Adjustment",
  "تحويل المسودة لمستخدم آخر":"Assign Draft to Another User","المطلوب منه":"Assigned To",
  "حفظ كمسودة فقط":"Save as Draft Only","حفظ المسودة وتحويلها":"Save Draft & Assign",
  "الضرائب الأخرى:":"Other Taxes:","مسح / إلغاء الفاتورة":"Clear / Cancel Invoice",
  "تعديل واستكمال":"Edit & Complete","حساب عام":"General Account","صنف مخزني / إصدار":"Inventory Item / Version",
  "نوع التكويد":"Coding Type","بدون رقم":"No Number","مفتوحة":"Open","عاد إليك":"Returned to You",
  "عند المستخدم المستكمل":"With Assigned User","مكتمل":"Completed","المستخدم: ":"User: ",
  "طرف غير نشط":"Inactive Party","تاريخ الفاتورة":"Invoice Date","اسم الطرف":"Party Name",
  "الرقم الضريبي للطرف":"Party Tax Number","كود ضريبة القيمة المضافة الثابت":"Fixed VAT Code",
  "قيمة ضريبة القيمة المضافة (اختياري)":"VAT Amount (Optional)","اختر الصنف المخزني":"Select Inventory Item",
  "المصروف":"Expense","الإيراد":"Revenue","مرفقات الفاتورة":"Invoice Attachments",
  "المرفق الأصلي لم يكتمل رفعه: ":"The original attachment upload is incomplete: ",
  "المسار السابق للفاتورة.":"Previous invoice routing path.",
  "فاتورة مشتريات من مورد: ":"Purchase Invoice from Supplier: ","فاتورة مبيعات لعميل: ":"Sales Invoice to Customer: ",
  "عدد البنود":"Number of Lines","كشف حساب تفصيلي — ":"Detailed Account Statement — ",
  "حركة الموظف مرتبطة بالحساب الرقابي ":"Employee transaction linked to control account ",
  "1220 — العهد لدى العاملين":"1220 — Employee Custody","1230 — السلف لدى العاملين":"1230 — Employee Advances",
  "الأصول المتداولة":"Current Assets","الالتزامات المتداولة":"Current Liabilities",
  "دفعات مقدمة للموردين":"Supplier Advances","ضريبة القيمة المضافة - مدخلات":"Input VAT",
  "ضريبة القيمة المضافة - مخرجات":"Output VAT","دفعات مقدمة من العملاء":"Customer Advances",
  "ضرائب الخصم والإضافة المستحقة":"Withholding and Addition Tax Payable",
  "رأس المال والأرصدة الافتتاحية":"Capital & Opening Balances","إيرادات المبيعات":"Sales Revenue",
  "إيرادات الخدمات":"Service Revenue","تكلفة المبيعات":"Cost of Sales",
  "تكلفة البضاعة المباعة":"Cost of Goods Sold","مصروفات تشغيلية عامة":"General Operating Expenses",
  "مصروفات إدارية وعمومية":"General & Administrative Expenses","مصروفات نقل وشحن":"Freight & Transportation Expenses",
  "عمولات ومصاريف بنكية":"Bank Fees & Commissions","الأصناف والمجموعات":"Items & Groups",
  "نوع البيانات الأساسية":"Master Data Type","المستخدم التالي":"Next User",
  "المستخدم المسؤول عن الاستكمال":"User Responsible for Completion","الطرف / البيان":"Party / Description",
  "الطرف / التعديل":"Party / Adjustment","الحساب / البيان":"Account / Description",
  "الرقم":"Number","المبلغ":"Amount","الملاحظة":"Note","الحالة الحالية":"Current Status",
  "قيمة الضريبة":"Tax Amount","قيمة ضريبة القيمة المضافة":"VAT Amount","الوعاء الضريبي":"Taxable Base",
  "النسبة الافتراضية":"Default Rate","الصافي":"Net Amount","صافي المصروف":"Net Expense",
  "قيمة ثابتة":"Fixed Amount","قيمة ثابتة (اختياري)":"Fixed Amount (Optional)",
  "المرفق يحتاج إعادة رفع":"Attachment Requires Re-upload","المرفق لم يتم رفعه بعد":"Attachment Not Uploaded Yet",
  "الملفات محفوظة في مساحة المرفقات المالية المرتبطة بالفاتورة.":"Files are stored in the financial attachments area linked to the invoice.",
  "تم رفع المرفق وربطه بالفاتورة بنجاح.":"Attachment uploaded and linked to the invoice successfully.",
  "لا توجد تحويلات صادرة حتى الآن.":"No outgoing assignments yet.",
  "تأكيد حذف القيد ":"Confirm deletion of journal entry ",
  "تأكيد حذف/إلغاء الفاتورة ":"Confirm invoice deletion/cancellation ",
  "اختر صورة أو ملف PDF للفاتورة أولاً.":"Select an invoice image or PDF file first.",
  "الصيغ المدعومة للقراءة: PDF وJPG وPNG وWebP.":"Supported formats: PDF, JPG, PNG, and WebP.",
  "مكتبة Excel غير متاحة.":"Excel library is unavailable.",
  "لم يتم التعرف على حركات صحيحة من ملف البنك.":"No valid transactions were recognized in the bank file.",
  "حد الائتمان":"Credit Limit","الدولة":"Country","المدينة":"City","ملاحظات":"Notes",
  "كود العميل":"Customer Code","كود المورد":"Supplier Code","اسم العميل":"Customer Name","اسم المورد":"Supplier Name",
  "العميل / المورد":"Customer / Supplier","نوع كشف الحساب":"Statement Type",
  "طرف غير مسجل: ":"Unregistered party: ","صنف غير مسجل: ":"Unregistered item: ",
  "تم حفظ القيد مع أخطاء: ":"Journal entry saved with errors: ","تم إنشاء القيد العكسي ":"Reversing entry created: ",
  "تم حذف القيد وتحديث سجلات الأستاذ والفترة.":"Journal entry deleted and ledger / period records updated.",
  "تم إلغاء القيد وإزالته من قائمة المراجعة.":"Journal entry cancelled and removed from the review queue.",
  "تم الاعتماد والترحيل":"Approved and posted","تمت المراجعة والاعتماد":"Reviewed and approved",
  "تم تحديث المستند":"Document updated","تم إرسال القيد إلى المراجعة":"Journal entry submitted for review",
  "تم حفظ الحساب المقابل":"Offset account saved","تم حفظ الكود":"Code saved",
  "لا توجد فواتير معتمدة في الفترة المحددة.":"No approved invoices in the selected period.",
  "الرقم الضريبي":"Tax Number","رقم التسجيل الضريبي":"Tax Registration Number",
  "الخصم / الاستقطاع":"Withholding Tax","دفعات مقدمة":"Advance Payments",
  "العملة":"Currency","تاريخ السريان":"Effective Date","الملاحظات":"Notes",
  "رقم الفاتورة":"Invoice Number","المورد":"Supplier","العميل":"Customer",
  "المشروع المرتبط":"Related Project","بدون مشروع":"No Project","بدون":"None","بدون طرف":"No Party",
  "بدون كود ضريبي":"No Tax Code","بدون مجموعة":"No Group","بدون مركز تكلفة":"No Cost Center",
  "بدون مركز تكلفة (اختياري)":"No Cost Center (Optional)","كود ضريبة القيمة المضافة (ثابت 14%)":"VAT Code (Fixed 14%)",
  "نسبة الكود الثابت":"Fixed Code Rate","الضريبة (قيمة ثابتة اختيارية)":"Tax Amount (Optional Fixed Value)",
  "خصم الفاتورة":"Invoice Discount","صورة / PDF الفاتورة":"Invoice Image / PDF",
  "قراءة الصورة / PDF وملء الحقول":"Read Image / PDF and Fill Fields","مسح الفاتورة":"Clear Invoice",
  "بيانات الفاتورة":"Invoice Details","وصف الضريبة / الرسم":"Tax / Fee Description","النسبة %":"Rate %",
  "القيمة الثابتة (اختياري)":"Fixed Amount (Optional)","الحساب المحاسبي":"GL Account",
  "حذف الضريبة":"Delete Tax","ضرائب ورسوم أخرى (اختياري)":"Additional Taxes & Fees (Optional)",
  "إضافة ضريبة / رسم آخر":"Add Another Tax / Fee","الكمية":"Quantity","السعر":"Price","الإجمالي":"Total",
  "الصنف":"Item","كود الصنف":"Item Code","اسم الصنف":"Item Name","تصنيف البند":"Line Classification",
  "حدد تصنيف البند":"Select Line Classification","بضاعة / مخزون":"Goods / Inventory",
  "بضاعة / صنف يدخل المخزون":"Goods / Inventory Item","مصروف / خدمة":"Expense / Service",
  "مصروف أو خدمة لا تدخل المخزون":"Expense or Service (Non-Inventory)",
  "نوع الصنف":"Item Type","مخزون عام":"General Inventory","خامة":"Raw Material","منتج تام":"Finished Good",
  "قطع غيار":"Spare Parts","مستهلك":"Consumable","مستهلكات":"Consumables","مستهلكات تشغيل":"Operating Consumables",
  "مستلزمات مكتبية":"Office Supplies","الوحدة":"Unit","وحدة القياس":"Unit of Measure","المجموعة":"Group",
  "مجموعة الصنف":"Item Group","الإصدار / Version":"Version","كود المخزن":"Warehouse Code",
  "المخزن":"Warehouse","المخزن الافتراضي":"Default Warehouse","الحساب المحاسبي المرتبط":"Linked GL Account",
  "الحساب المقابل":"Offset Account","حفظ الحساب المقابل":"Save Offset Account","تصنيف الصنف":"Item Classification",
  "تصنيف المجموعة":"Group Classification","نوع المجموعة":"Group Type","تعبئة وتغليف":"Packaging",
  "أخرى":"Other","مواد تعبئة وتغليف":"Packaging Materials","خامات":"Raw Materials","منتجات تامة":"Finished Goods",
  "مجموعة أصناف":"Item Group","مجموعة أصناف جديدة":"New Item Group","صنف مخزني جديد":"New Inventory Item",
  "حساب جديد":"New Account","مركز تكلفة جديد":"New Cost Center","مخزن جديد":"New Warehouse",
  "حساب بنك جديد":"New Bank Account","كود ضريبي جديد":"New Tax Code","عميل / مورد جديد":"New Customer / Supplier",
  "نوع الحساب":"Account Type","طبيعة الحساب":"Account Nature","الطبيعة":"Nature","الحساب الأب":"Parent Account",
  "الحساب الاب":"Parent Account","حساب تجميعي":"Control / Group Account","تحليل الطرف":"Subledger Type",
  "أصول":"Assets","التزامات":"Liabilities","حقوق ملكية":"Equity","إيرادات":"Revenue","مصروفات":"Expenses",
  "مدين":"Debit","دائن":"Credit","بدون":"None","عميل":"Customer","مورد":"Supplier",
  "المشروع المرتبط":"Related Project","قيمة مضافة مدخلات":"Input VAT","قيمة مضافة مخرجات":"Output VAT",
  "خصم/استقطاع":"Withholding Tax","إضافة":"Addition","نوع الضريبة":"Tax Type","بداية السريان":"Effective From",
  "النسبة":"Rate","الحسابات":"Accounts","الحسابات التجميعية لا تقبل الترحيل.":"Group accounts cannot be posted.",
  "البيانات الأساسية":"Master Data","استيراد البيانات والأكواد":"Import Master Data & Codes",
  "اختر نوع السجل، نزّل النموذج، املأ البيانات ثم ارفع الملف. راجع المعاينة قبل تنفيذ الاستيراد.":"Select a record type, download the template, fill it in, then upload the file. Review the preview before importing.",
  "نوع البيانات":"Data Type","تنزيل نموذج ":"Download Template ","رفع ملف Excel أو CSV":"Upload Excel or CSV File",
  "معاينة أول 12 صفًا":"Preview First 12 Rows","لن يتم الحفظ قبل الضغط على تنفيذ الاستيراد.":"Nothing will be saved until you click Import.",
  "عدد السجلات: ":"Records: ","تنفيذ الاستيراد":"Import Data","إلغاء الملف":"Remove File",
  "العملاء":"Customers","الموردون":"Suppliers","الأصناف المخزنية":"Inventory Items","مجموعات الأصناف":"Item Groups",
  "دليل الموردين":"Supplier Directory","دليل العملاء":"Customer Directory","المخازن":"Warehouses",
  "حسابات البنوك":"Bank Accounts","الأكواد الضريبية":"Tax Codes","الكود":"Code","الاسم":"Name",
  "اسم المجموعة":"Group Name","التفاصيل":"Details","تحديد":"Select","تحديد كل الظاهر":"Select All Visible",
  "الهاتف":"Phone","رقم الهاتف":"Phone Number","رقم الموبايل":"Mobile Number","هاتف بديل":"Alternative Phone",
  "رقم التسجيل الضريبي":"Tax Registration Number","الرقم الضريبي":"Tax Number","البريد الإلكتروني":"Email",
  "بريد إلكتروني بديل":"Alternative Email","العنوان":"Address","الإجراءات":"Actions","الإجراء":"Action",
  "السجل نشط / متاح للاستخدام":"Record Active / Available","موقوف":"Inactive","نشط":"Active","مفعل":"Enabled",
  "ملاحظات":"Notes","اسم مسؤول التواصل":"Contact Person","الوظيفة / الصفة":"Job Title / Role",
  "السجل التجاري":"Commercial Registration","واتساب":"WhatsApp","الموقع الإلكتروني":"Website","المدينة":"City",
  "الدولة":"Country","الرمز البريدي":"Postal Code","شروط السداد":"Payment Terms","حد الائتمان":"Credit Limit",
  "اسم البنك":"Bank Name","رقم الحساب البنكي":"Bank Account Number","رقم الحساب":"Account Number",
  "اسم الحساب":"Account Name","حفظ واختيار الطرف":"Save & Select Party","حفظ الكود":"Save Code",
  "اقتراح الكود التالي حسب النمط":"Suggest Next Code","اقتراح الكود التالي":"Suggest Next Code",
  "بيانات مورد جديد":"New Supplier Details","بيانات عميل جديد":"New Customer Details",
  "نوع الطرف":"Party Type","إغلاق التفاصيل":"Close Details","إلغاء":"Cancel","إضافة كود":"Add Code",
  "＋ إضافة كود جديد":"＋ Add New Code","＋ إضافة ":"＋ Add ","＋ تكويد ":"＋ Create Code for ",
  "ابحث بالاسم أو الكود أو رقم التسجيل الضريبي":"Search by name, code, or tax registration number",
  "بحث بالكود أو الاسم أو البيانات":"Search by code, name, or details",
  "بحث برقم المستند أو الطرف أو الموظف أو البيان":"Search by document number, party, employee, or description",
  "بحث في الحساب أو البيان":"Search account or description","المحدد:":"Selected:",
  "المستندات الأخيرة":"Recent Documents","قائمة الحسابات":"Accounts List","قائمة مراكز التكلفة":"Cost Centers List",
  "قائمة الأصناف":"Items List","ملخص مالي":"Financial Summary","تحديث البيانات":"Refresh Data",
  "جارٍ التحديث":"Updating","جارٍ الحفظ...":"Saving...","جارٍ تحميل البيانات...":"Loading data...",
  "جارٍ قراءة الفاتورة...":"Reading invoice...","جارٍ فتح ملف PDF وتحليل صفحاته...":"Opening and analyzing PDF pages...",
  "جارٍ قراءة صورة الفاتورة...":"Reading invoice image...","جارٍ تحليل صفحة ":"Analyzing page ",
  "مكتبة Excel غير متاحة":"Excel library is unavailable","مكتبة PDF لم تكتمل.":"PDF library did not finish loading.",
  "لا توجد بيانات":"No data available","لا توجد مرفقات مسجلة على الفاتورة.":"No attachments are registered for this invoice.",
  "لا توجد مهام مالية محولة إليك.":"No financial tasks have been assigned to you.",
  "لا توجد تحويلات صادرة حتى الآن.":"No outgoing assignments yet.","فتح":"Open","فتح للمراجعة":"Open for Review",
  "فتح المسودة":"Open Draft","فتح المهمة واتخاذ القرار":"Open Task & Decide","إرسال للمراجعة والاعتماد":"Submit for Review & Approval",
  "أُرسل للمراجعة والاعتماد":"Submitted for Review & Approval","إرسال الحركات إلى المراجعة":"Submit Transactions for Review",
  "اعتماد وترحيل":"Approve & Post","إعادة للتصحيح":"Return for Correction","رفض":"Reject",
  "رفض المستند":"Reject Document","إلغاء الفاتورة":"Cancel Invoice","إلغاء الملف":"Remove File",
  "تحويل لمستخدم آخر":"Assign to Another User","تحويل للمستخدم التالي":"Assign to Next User",
  "المستخدم التالي":"Next User","اختر المستخدم التالي الذي سيتولى الفاتورة.":"Select the next user responsible for the invoice.",
  "اختر المستخدم الداخلي":"Select an Internal User","اختر مستخدمًا نشطًا":"Select an Active User",
  "المستخدم المستكمل":"Assigned User","تعليمات للمستخدم التالي":"Instructions for Next User",
  "استكمال وتصحيح بيانات الفاتورة":"Complete and Correct Invoice Details","استكمال فاتورة ":"Complete Invoice ",
  "تحويلاتي الصادرة":"My Outgoing Assignments","سجل التحويلات":"Assignment History",
  "سجل القيود اليومية الموحد":"Unified Journal Register","قائمة المراجعة والاعتماد":"Review & Approval Queue",
  "فواتير تحتاج تصحيح":"Invoices Requiring Correction","مسودة لم تُرسل للمراجعة بعد":"Draft — Not Submitted for Review",
  "تكرار محتمل":"Possible Duplicate","مكرر محتمل":"Possible Duplicate","يحتاج تصحيح":"Needs Correction",
  "مُرحّل":"Posted","مرفوض":"Rejected","مراجعة":"Review","يدوي":"Manual",
  "سندات الخزينة والبنوك":"Cash & Bank Vouchers","كشف حركات الخزينة":"Cash Transactions Statement",
  "الخزينة والتحصيل والسداد":"Cash, Receipts & Payments","حركة خزينة":"Cash Transaction",
  "نوع الحركة":"Transaction Type","إيداع":"Deposit","سحب":"Withdrawal","تحصيل من عميل":"Customer Receipt",
  "سداد إلى مورد":"Supplier Payment","استرداد عهدة من موظف":"Employee Custody Recovery",
  "تسليم عهدة لموظف":"Employee Custody Advance","صرف سلفة لموظف":"Employee Advance Payment",
  "تحصيل سلفة من موظف":"Employee Advance Recovery","استلام نقدية / إيراد آخر":"Other Receipt",
  "مصروف / مدفوعات أخرى":"Other Expense / Payment","إيداع نقدية بالبنك":"Cash Deposit to Bank",
  "سحب نقدية من البنك":"Cash Withdrawal from Bank","الموظف":"Employee",
  "الموظف المستلم / المسدد":"Receiving / Paying Employee","اختر المستخدم":"Select User",
  "حساب النقدية":"Cash Account","حساب البنك":"Bank Account","مركز التكلفة / المشروع":"Cost Center / Project",
  "كشف حركات الخزينة":"Cash Transactions","بحث برقم المستند أو الطرف أو الموظف أو البيان":"Search by document, party, employee, or description",
  "كشف حساب البنك":"Bank Statement","استيراد كشف حساب البنك":"Import Bank Statement",
  "Excel أو CSV. المكررات تعرض للمراجع بدل ترحيلها تلقائيًا.":"Excel or CSV. Duplicates are sent to the reviewer instead of being posted automatically.",
  "ملف كشف الحساب":"Statement File","وارد":"Incoming","صادر":"Outgoing",
  "اختر ملفًا واحدًا أو عدة ملفات Excel لنفس حساب البنك.":"Choose one or more Excel files for the same bank account.",
  "تمت قراءة ملفات كشف البنك":"Bank statement files read", "عدد الحركات":"Transactions", "ملف":"File",
  "تاريخ القيمة":"Value Date","الرصيد بعد الحركة":"Balance After Transaction","نوع الحركة البنكية":"Bank Transaction Type",
  "عبارة مطابقة قاعدة التوجيه التلقائي":"Description pattern for automatic coding",
  "حفظ هذا التوجيه للأوصاف المشابهة مستقبلًا":"Save this coding for similar descriptions in future",
  "حفظ الحساب والتحليل ومركز التكلفة":"Save account, analytic party and cost center",
  "قاعدة توجيه محفوظة للحركات المشابهة.":"A coding rule was saved for similar transactions.",
  "تم حفظ توجيه القيد.":"Journal coding saved.",
  "حركة البنك تحتاج حسابًا مقابلًا قبل الاعتماد.":"A bank transaction needs an offset account before approval.",
  "سندات الخزينة والبنوك":"Cash & Bank Transactions","كشوف البنوك":"Bank Statements",
  "المراجعة والاعتماد":"Review & Approval","قائمة المراجعة والاعتماد":"Review & Approval Queue",
  "الضرائب":"Taxes","إقرار ومراجعة ضريبة القيمة المضافة":"VAT Return & Review",
  "الكشف التفصيلي للفواتير المعتمدة والمرحّلة فقط. لا تدخل الفواتير المعلقة أو المسودات في صافي الضريبة المستحق.":"Detailed report of approved and posted invoices only. Pending invoices and drafts are excluded from net tax due.",
  "ضريبة مدخلات المشتريات":"Purchase Input VAT","ضريبة مخرجات المبيعات":"Sales Output VAT",
  "صافي الوعاء (مبيعات - مشتريات)":"Net Tax Base (Sales - Purchases)",
  "ضريبة مستحقة مبدئيًا":"Preliminary Tax Payable","رصيد ضريبي دائن مبدئيًا":"Preliminary Tax Credit",
  "مستحق":"Payable","رصيد":"Balance","الفواتير المعتمدة:":"Approved Invoices:","فواتير لم تدخل الحساب:":"Invoices Not Yet Posted:",
  "فواتير المشتريات — ضريبة المدخلات":"Purchase Invoices — Input VAT",
  "فواتير المبيعات — ضريبة المخرجات":"Sales Invoices — Output VAT",
  "تصدير فواتير المشتريات CSV":"Export Purchase Invoices CSV","تصدير فواتير المبيعات CSV":"Export Sales Invoices CSV",
  "الأكواد الضريبية المستخدمة":"Tax Codes Used","اسم الضريبة":"Tax Name","بداية السريان":"Effective Date",
  "تحليل الحسابات":"Account Analysis","اختر أي حساب من دليل الحسابات لعرض رصيده حتى نهاية الشهر المحدد، ثم تحليل مصادر هذا الرصيد. التوزيع يُبنى على القيود المرحلة فقط، وتظهر الحركات غير المرتبطة بطرف أو مركز تكلفة تحت تصنيف واضح.":"Choose any chart-of-accounts entry to view its balance through the selected month and analyze its sources. Distribution uses posted journals only; items without a party or cost center are shown in a separate category.",
  "اختر الحساب المحاسبي":"Select GL Account","اختر الحساب":"Choose an account","تحديث التحليل":"Refresh Analysis",
  "إجمالي المدين منذ بداية الدفاتر":"Debits Since Books Opened","إجمالي الدائن منذ بداية الدفاتر":"Credits Since Books Opened","حركة الفترة — مدين":"Period Debits","حركة الفترة — دائن":"Period Credits",
  "توزيع الرصيد حسب الطرف أو مركز التكلفة أو الحساب المقابل":"Balance Distribution by Party, Cost Center, or Offset Account","بحث في التوزيع":"Search Distribution","الطرف / مصدر الرصيد":"Party / Balance Source",
  "إجمالي مدين":"Total Debits","إجمالي دائن":"Total Credits","صافي الرصيد":"Net Balance","عدد الحركات":"Movement Count",
  "رصيد الحساب من الأستاذ":"GL Account Balance","إجمالي صافي التوزيع":"Total Net Distribution","فرق المطابقة":"Reconciliation Difference",
  "العودة إلى توزيع الحساب":"Back to Account Distribution","مسار التحليل":"Analysis Path",
  "لا توجد حركات مرحلة لهذا الحساب حتى تاريخ التقرير.":"No posted movements for this account through the report date.","لا توجد حركات أو رصيد لهذا الحساب ضمن القيود المرحلة.":"No posted movements or balance for this account.","اختر حسابًا لعرض رصيده وتحليله.":"Choose an account to view its balance and analysis.","لا توجد حركات لهذا التصنيف.":"No movements in this category.",
  "التقرير":"Report","ميزان المراجعة":"Trial Balance","قائمة الدخل":"Income Statement","المركز المالي":"Balance Sheet",
  "قائمة التدفقات النقدية (مبسطة)":"Cash Flow Statement (Simplified)","دفتر الأستاذ":"General Ledger",
  "الحساب":"Account","افتتاحي مدين":"Opening Debit","افتتاحي دائن":"Opening Credit",
  "حركة مدين":"Period Debit","حركة دائن":"Period Credit","ختامي مدين":"Closing Debit","ختامي دائن":"Closing Credit",
  "البند":"Item","القيمة":"Amount","إجمالي الإيرادات":"Total Revenue","مجمل الربح":"Gross Profit",
  "إجمالي المصروفات الأخرى":"Total Other Expenses","إجمالي الأصول":"Total Assets","إجمالي الالتزامات":"Total Liabilities",
  "حقوق الملكية قبل نتيجة الأرباح":"Equity Before Current Profit","الأرباح المتراكمة منذ بداية الدفاتر":"Accumulated Profits Since Inception",
  "إجمالي حقوق الملكية":"Total Equity","إجمالي الالتزامات وحقوق الملكية":"Total Liabilities & Equity",
  "فرق التوازن (يجب أن يساوي صفرًا)":"Balance Difference (Must Be Zero)",
  "الأنشطة التشغيلية":"Operating Activities","الأنشطة الاستثمارية":"Investing Activities","الأنشطة التمويلية":"Financing Activities",
  "تدفقات داخلة":"Cash Inflows","تدفقات خارجة":"Cash Outflows","صافي التدفق":"Net Cash Flow",
  "مطابقة النقدية والبنوك":"Cash & Bank Reconciliation","الرصيد الافتتاحي في بداية الفترة":"Opening Balance at Period Start",
  "صافي التغير خلال الفترة":"Net Change During Period","الرصيد الختامي المتوقع":"Expected Closing Balance",
  "الرصيد الختامي بدفتر الأستاذ":"General Ledger Closing Balance","حركات غير مصنفة تحتاج مراجعة":"Unclassified Transactions Requiring Review",
  "تصدير ميزان المراجعة CSV":"Export Trial Balance CSV","تحديث":"Refresh",
  "الملخص المالي":"Financial Summary","يعتمد الملخص على القيود المرحّلة بالفترة المحددة.":"The summary is based on posted entries for the selected period.",
  "المصدر:":"Source:","الحالة:":"Status:","رقم ضريبي:":"Tax No.:","المرجع السابق للفاتورة.":"Previous invoice route.",
  "لا توجد فواتير معتمدة في الفترة المحددة.":"No approved invoices in the selected period.",
  "لا يوجد سبب محفوظ؛ افتح الفاتورة وراجع بياناتها":"No saved reason. Open the invoice and review its details.",
  "السجل مرتبط ببيانات سابقة؛ تم إيقاف استخدامه مع الاحتفاظ بالحركات والتقارير:":"This record is linked to historical data and has been deactivated; transactions and reports were retained:",
  "السجل غير المستخدم":"Unused record","تم حذف السجل غير المستخدم بنجاح.":"Unused record deleted successfully.",
  "تم حفظ التعديلات على السجل بنجاح.":"Record changes saved successfully.","تم حفظ الكود":"Code saved",
  "تعديل":"Edit","حذف":"Delete","حفظ":"Save","حفظ التعديلات":"Save Changes",
  "مبلغ":"Amount","التفاصيل":"Details","تفاصيل":"Details","البيان والتفاصيل":"Description & Details",
  "الفاتورة":"Invoice","الرصيد":"Balance","النشاط":"Activity","القيد":"Journal Entry",

  "إجراء":"Action","المبلغ":"Amount","المرجع":"Reference","النوع":"Type","الحجم":"Size","اسم الملف":"File Name",
  "الملف":"File","المرفق":"Attachment","المرفقات":"Attachments","تحميل":"Download","تحميل المرفق":"Download Attachment",
  "إضافة مرفق للفاتورة":"Add Invoice Attachment","إضافة أو إعادة رفع مرفق":"Add or Re-upload Attachment",
  "اختيار صورة أو ملف وإرفاقه":"Choose Image or File to Attach",
  "المرفقات الأصلية تنتقل مع الفاتورة بين المستخدمين.":"Original attachments move with the invoice between users.",
  "الملفات محفوظة في مساحة المرفقات المالية المرتبطة بالفاتورة.":"Files are stored in the financial attachments area linked to the invoice.",
  "تعذر تحميل المرفق.":"Unable to download attachment.","تعذر حفظ المرفق":"Unable to save attachment",
  "جلسة الدخول انتهت. أعد تسجيل الدخول.":"Your session has expired. Please sign in again.",
  "لا توجد بيانات":"No data available","الملف لا يحتوي على بيانات.":"The file contains no data.",
  "ملاحظات":"Notes","ملاحظة":"Note","الحساب المحاسبي المرتبط":"Linked GL Account",

  "Version / الإصدار":"Version","كود العميل / المورد":"Customer / Supplier Code",
  "اسم العميل / المورد":"Customer / Supplier Name","نسبة الضريبة %":"Tax Rate %",
  "قيمة الضريبة الثابتة":"Fixed Tax Amount","كود ضريبة القيمة المضافة":"VAT Code",
  "نوع البند":"Line Type","إضافة بند للفاتورة":"Add Invoice Line",
  "حفظ تصحيحات المراجع":"Save Reviewer Corrections",
  "تحليل المصروفات الفعلية حسب مركز التكلفة":"Actual Expense Analysis by Cost Center",
  "مرفقات المستند":"Document Attachments","تفاصيل الأصناف والإصدارات":"Item & Version Details",
  "قائمة التدفقات النقدية المبسطة":"Simplified Cash Flow Statement",

  "الطرف المختار":"Selected Party","نوع كشف الحساب":"Statement Type","عرض كشف الحساب":"View Statement",
  "كشوف الأطراف والعاملين":"Party & Employee Statements","العهد الشخصية للموظفين":"Employee Custody Accounts",
  "السلف الشخصية للموظفين":"Employee Advance Accounts","الرصيد الختامي":"Closing Balance",
  "دليل الحسابات":"Chart of Accounts","البيانات الأساسية والاستيراد":"Master Data & Import","دليل الأكواد والبيانات الأساسية":"Master Codes & Master Data",
  "استيراد البيانات والأكواد":"Import Data & Codes","الأداء المالي":"Financial Performance",
  "الحد الأقصى 500 سجل في الملف الواحد.":"Maximum 500 records per file.",
  "من":"From","إلى":"To","نعم":"Yes","لا":"No","نشط":"Active","مفعل":"Enabled","موقوف":"Inactive",
  "قيد عكسي للقيد:":"Reversal of Entry:","تفاصيل القيد:":"Journal Entry Details:",
  "الإجراءات المحولة إليّ":"Tasks Assigned to Me","المهام المحولة إليّ":"Tasks Assigned to Me",
  "تحويلات صادرة":"Outgoing Assignments","فتح للمراجعة":"Open for Review",
  "المستخدم التالي":"Next User","المستخدم المسؤول عن الاستكمال":"User Responsible for Completion",
  "استكمال ومراجعة بيانات الفاتورة":"Complete and Review Invoice Details",
  "إرسال للمراجعة والاعتماد":"Submit for Review & Approval",
  "إعادة الملف للمرسل المباشر":"Return to Previous Sender",
  "إلغاء من المستخدم المحال إليه":"Cancel by Assigned User",
  "تحديث القائمة الآن":"Refresh List Now","تحديث التقارير":"Refresh Reports",
  "اختر العميل أو المورد أولاً.":"Select a customer or supplier first.",
  "لا توجد تحويلات صادرة حتى الآن.":"There are no outgoing assignments yet.",
  "لا توجد مهام مالية محولة إليك.":"There are no financial tasks assigned to you.",
  "المبالغ من القيود المرحلة بالفترة المحددة فقط.":"Amounts include only entries posted in the selected period.",
  "يعتمد الملخص على القيود المرحّلة بالفترة المحددة.":"The summary is based on posted entries for the selected period.",
  "قيمة الرصيد":"Balance Amount","متوسط التكلفة":"Average Cost","متوسط تكلفة المجموعة":"Group Average Cost",
  "إجمالي المخزون حسب المجموعة والمخزن":"Total Inventory by Group and Warehouse",
  "الرصيد والتكلفة محفوظان على مستوى كود الصنف والإصدار والمخزن.":"Balances and costs are stored by item code, version, and warehouse.",
  "الحركة مستخرجة من الأستاذ الفرعي ومرتبطة بالحساب الرقابي.":"This transaction is derived from the subledger and linked to its control account.",
  "العهد الشخصية للموظفين":"Employee Custody Accounts","سلفة موظف":"Employee Advance",
  "عهدة شخصية":"Employee Custody","عهدة موظف":"Employee Custody",
  "التسليم ينشئ حركة مقابلة في عهدة الموظف الشخصية، والاسترداد يخفض رصيد العهدة تلقائيًا بعد الاعتماد.":"Issuing custody creates a matching entry in the employee custody account. Recovery reduces the custody balance after approval.",
  "السلفة تسجل على حساب السلف للموظف بصورة مستقلة عن العهدة، والتحصيل يخفض رصيد السلفة بعد الاعتماد.":"Employee advances are recorded separately from custody. Collection reduces the advance balance after approval.",
  "سجّل أي حركة نقدية أو بنكية. العهد والسلف تُربط بحساب الموظف التحليلي وتنعكس في كشف العهد الشخصية، ولا يتم ترحيل الأرصدة قبل الاعتماد.":"Record any cash or bank transaction. Custody and advances are linked to the employee subledger and appear in the employee statement. Balances are not posted before approval.",
  "سجل القيود اليومية الموحد":"Unified Journal Register",
  "يعرض القيود اليدوية والقيود المرحّلة الناتجة عن فواتير العملاء والموردين والخزينة والبنوك، إضافة إلى قيود أحداث المشروعات والعهد. اضغط أي صف لفتح تفاصيله. التعديل المباشر متاح للقيود اليدوية ومسودات أحداث المشروع والعهد داخل المراجعة، والقيود المرحّلة من المصادر الأخرى تُعالج من المستند الأصلي أو بقيد عكسي.":"Shows manual journal entries and posted entries generated from customer and supplier invoices, cash and bank transactions, project events, and custody transactions. Select a row to open its details. Manual entries and project/custody drafts can be edited during review; posted entries from other sources must be corrected in the source document or through a reversing entry.",
  "بعد الاستكمال يمكنك إرجاع الملف للمرسل المباشر، أو إرساله للمراجعة حتى لو بقيت بعض النواقص. المراجع يستكملها قبل الاعتماد.":"After completion, you can return the file to the previous sender or submit it for review even if some information is still missing. The reviewer must complete the missing information before approval.",
  "يمكن للمستلم الحالي تحويل الملف مباشرة إلى موظف آخر دون إرجاعه للمرسل الأصلي.":"The current recipient can assign the file directly to another employee without returning it to the original sender.",
  "هذه اقتراحات فقط. لا يتم إنشاء عميل أو مورد أو صنف إلا بعد ضغط المستخدم على زر التكويد.":"These are suggestions only. A customer, supplier, or item is not created until the user clicks the Create Code button.",
  "يجب أن يتساوى المدين والدائن.":"Total debits must equal total credits.",
  "تعذر تجهيز صفحة PDF للتحليل.":"Unable to prepare the PDF page for analysis.",
  "تعذر تحميل قارئ PDF. تحقق من الاتصال بالإنترنت ثم أعد المحاولة.":"Unable to load the PDF reader. Check your internet connection and try again.",
  "تعذرت قراءة ملف الفاتورة.":"Unable to read the invoice file.",
  "تعذرت قراءة الفاتورة آليًا: ":"Unable to read the invoice automatically: ",
  "ويمكنك استكمال البيانات يدويًا.":"You can complete the details manually.",
  "يجب تحديد نوع الحساب وطبيعته في كل صف.":"Account type and nature must be specified in every row.",
  "يجب تحديد نوع الضريبة في كل صف.":"Tax type must be specified in every row.",
  "كود واسم المورد/العميل مطلوبان.":"Supplier/customer code and name are required.",
  "حدد نوع الطرف عميل أو مورد.":"Select whether the party is a customer or supplier.",
  "يجب إدخال الكود والاسم.":"Code and name are required.",
  "سبب عدم ظهورها في المراجعة":"Reason it is not shown in Review",
  "نواقص الفاتورة المطلوب استكمالها":"Invoice Information to Complete",
  "هذه النواقص لا تمنع إعادة التحويل أو إرسال الملف للمراجعة، لكنها تمنع الاعتماد النهائي حتى تصحيحها.":"These missing details do not prevent reassignment or submission for review, but final approval is blocked until they are corrected.",
  "يمكن أن تحتوي الفاتورة الواحدة على بضاعة تدخل المخزون ومصروفات أو خدمات. حدّد طبيعة كل بند بشكل مستقل، ثم اختر حساب المصروف المناسب.":"An invoice can contain inventory goods, expenses, or services. Classify each line separately, then select the appropriate expense account.",
  "يمكن للمراجع تعديل بيانات الرأس وكود الضريبة والبنود ثم حفظ التصحيحات قبل الاعتماد.":"The reviewer can edit header details, tax code, and lines, then save corrections before approval.",
  "تُحسب النسبة على صافي الفاتورة عند ترك القيمة الثابتة فارغة. اختر حسابًا محاسبيًا لكل ضريبة أو رسم إضافي حتى يظهر منفصلًا في القيد.":"The rate is calculated on the invoice net amount when the fixed amount is left blank. Select a GL account for each additional tax or fee so it appears separately in the journal entry.",
  "صورة الفاتورة تساعد في استخراج البيانات. كود القيمة المضافة الأساسي ثابت 14%، ويمكن إضافة ضرائب أخرى عند الحاجة.":"The invoice image helps extract details. The default VAT code is fixed at 14%; additional taxes can be added when required.",
  "الكشف التفصيلي للفواتير المعتمدة والمرحّلة فقط. لا تدخل الفواتير المعلقة أو المسودات في صافي الضريبة المستحق.":"Detailed report of approved and posted invoices only. Pending invoices and drafts are excluded from net tax payable.",
  "تعتمد الأرصدة القديمة في متابعة المشروعات والعهد لا تُنقل تلقائيًا إلى الحسابات. يلزم إعداد واعتماد الأرصدة الافتتاحية.":"Legacy balances in project follow-up and custody are not transferred automatically to accounting. Opening balances must be prepared and approved.",
  "الأرصدة القديمة في متابعة المشروعات والعهد لا تُنقل تلقائيًا إلى الحسابات. يلزم إعداد واعتماد الأرصدة الافتتاحية.":"Legacy balances in project follow-up and custody are not transferred automatically to accounting. Opening balances must be prepared and approved.",
  "بحث برقم المستند أو الطرف أو الموظف أو البيان":"Search by document number, party, employee, or description",
  "المدين:":"Debit:","الدائن:":"Credit:","الفرق:":"Difference:",
  "التاريخ:":"Date:","الحالة:":"Status:","المصدر:":"Source:",
  "الإجمالي:":"Total:","الصافي:":"Net:","القيمة:":"Amount:",
  "حساب ":"Account ","كود ":"Code ","اسم ":"Name ","رقم ضريبي: ":"Tax No.: ",
  "عميل: ":"Customer: ","مورد: ":"Supplier: ","المحدد: ":"Selected: ",
  "الصف ":"Row ","الملف: ":"File: ","من ":"From ","إلى ":"To ",
  " ج.م":" EGP","ج.م":"EGP"
 });
 const financeDynamicPrefixes=[
  ["حركات ","Transactions: "],["الرصيد حتى ","Balance through "],["عدد الحركات: ","Movement count: "],["مسار التحليل","Analysis path"],
  ["تفاصيل القيد: ","Journal Entry Details: "],["قيد عكسي للقيد: ","Reversal of Entry: "],
  ["المدين: ","Debit: "],["الدائن: ","Credit: "],["الفرق: ","Difference: "],
  ["المصدر: ","Source: "],["الحالة: ","Status: "],["رقم ضريبي: ","Tax No.: "],
  ["الصف ","Row "],["المحدد: ","Selected: "],["الملف: ","File: "],["حساب ","Account "],
  ["كود ","Code "],["اسم ","Name "],["عميل: ","Customer: "],["مورد: ","Supplier: "],
  ["جارٍ تحليل صفحة ","Analyzing PDF page "],["تعذرت قراءة الفاتورة آليًا: ","Unable to read the invoice automatically: "],
  ["تم حذف ","Deleted "],["تم حفظ ","Saved "],["تمت إضافة ","Added "],["تم إدخال ","Imported "],["فاتورة ","Invoice "],["مورد ","Supplier "],["عميل ","Customer "],["تاريخ ","Date "],["كود ","Code "],
  ["تم التعرف على ","Recognized "],["تمت قراءة ","Read "],["عدد السجلات: ","Records: "],
  ["تنزيل نموذج ","Download Template "],["اكتمل الدمج في ","Import completed in "],
  ["السجل مرتبط ببيانات سابقة؛ تم إيقاف استخدامه مع الاحتفاظ بالحركات والتقارير: ","Record deactivated because it has historical links; transactions and reports were retained: "]
 ];
 const translateFinanceText=value=>{
  if(rtl||typeof value!=="string")return value;
  if(Object.prototype.hasOwnProperty.call(financeEnglishLabels,value))return financeEnglishLabels[value];
  for(const [ar,en] of financeDynamicPrefixes)if(value.startsWith(ar))return en+value.slice(ar.length);
  if(value.endsWith(" ج.م"))return value.slice(0,-4)+" EGP";
  return value;
 };
 const h=(type,attributes,...children)=>{
  let nextAttributes=attributes;
  if(attributes&&typeof attributes==="object"){
   nextAttributes=Object.assign({},attributes);
   ["placeholder","title","aria-label"].forEach(key=>{
    if(typeof nextAttributes[key]==="string")nextAttributes[key]=translateFinanceText(nextAttributes[key]);
   });
  }
  const translateChild=value=>Array.isArray(value)?value.map(translateChild):typeof value==="string"?translateFinanceText(value):value;
  return React.createElement(type,nextAttributes,...children.map(translateChild));
 };

 const financeTabAreas={legacyImport:"journal",inventoryMovements:'inventory',overview:"overview",journal:"journal",openingBalances:"journal",review:"review",invoices:"invoices",assignments:"assignments",partyStatements:"partyStatements",settlement:"partyStatements",partnerCurrent:"partyStatements",dueCollections:"accounts",masters:"masters",accounts:"accounts",centers:"centers",inventory:"inventory",cash:"cash",bank:"bank",tax:"tax",reports:"reports",accountAnalysis:"reports",accountReview:"reports",smartClosingReview:"reports"};
 const financeMasterAreas={parties:"masters",financingParties:"masters",securityDepositParties:"masters",employeeAdvances:"masters",employeeCustodies:"masters",chartOfAccounts:"accounts",costCenters:"centers",items:"inventory",itemGroups:"inventory",warehouses:"inventory",bankAccounts:"bank",taxCodes:"tax"};
 const canFinance=(area,action="view")=>{
  if(currentUser&&currentUser.role==="admin")return true;
  if(typeof permissionCheck==="function")return permissionCheck("financial_"+area,action);
  const permissions=currentUser&&currentUser.permissions||{},specific=permissions["financial_"+area];
  if(specific&&typeof specific==="object")return specific[action]===true;
  const hasScoped=Object.keys(financeTabAreas).some(key=>permissions["financial_"+key]&&typeof permissions["financial_"+key]==="object");
  return !hasScoped&&Boolean(permissions.financial&&permissions.financial[action]===true);
 };
 const financeAreaForMaster=kind=>financeMasterAreas[kind]||"masters";
 const masterDirectoryOnly=props.masterDirectoryOnly===true;
 React.useEffect(()=>{if(masterDirectoryOnly){if(tab!=="masters")masterReturnTabRef.current=tab;if(tab!=="masters")setTab("masters");}else if(tab==="masters")setTab(masterReturnTabRef.current||"overview");},[masterDirectoryOnly]);
 const [tab,setTab]=React.useState(masterDirectoryOnly?"masters":"overview"),[busy,setBusy]=React.useState(false),[error,setError]=React.useState(''),[notice,setNotice]=React.useState('');
 const masterReturnTabRef=React.useRef("overview");
 const [master,setMaster]=React.useState({chartOfAccounts:{},costCenters:{},items:{},itemGroups:{},warehouses:{},bankAccounts:{},taxCodes:{},parties:{},financingParties:{},securityDepositParties:{},employeeAdvances:{},employeeCustodies:{},settings:{},inventory:{balances:{}}});
 const [inventoryMovements,setInventoryMovements]=React.useState([]),[inventoryMovementModal,setInventoryMovementModal]=React.useState(null),[inventoryMovementsLoaded,setInventoryMovementsLoaded]=React.useState(false);
 const [inventoryReconciliation,setInventoryReconciliation]=React.useState(null),[inventoryReconciliationLoading,setInventoryReconciliationLoading]=React.useState(false);
 const [salesCogsModal,setSalesCogsModal]=React.useState(null);
 const [stockIssueModal,setStockIssueModal]=React.useState(null),[stockIssueBasket,setStockIssueBasket]=React.useState(null),[stockIssueFiles,setStockIssueFiles]=React.useState([]),[stockIssueDetail,setStockIssueDetail]=React.useState(null);
 const [selectedInventoryMovementIds,setSelectedInventoryMovementIds]=React.useState([]);
 const [documents,setDocuments]=React.useState([]),[journalRecords,setJournalRecords]=React.useState([]),[review,setReview]=React.useState([]),[periodJournals,setPeriodJournals]=React.useState([]),[balanceJournals,setBalanceJournals]=React.useState([]),[accountingStartMonth,setAccountingStartMonth]=React.useState('');
 const [legacyImportDocumentsLoading,setLegacyImportDocumentsLoading]=React.useState(false),[legacyImportDocumentsLoaded,setLegacyImportDocumentsLoaded]=React.useState(false);
 const legacyImportDocumentsRequestRef=React.useRef(0);
 const [journalModal,setJournalModal]=React.useState(null),[journalModalDraft,setJournalModalDraft]=React.useState(null),[journalModalAutoBalance,setJournalModalAutoBalance]=React.useState(null);
 const [clients,setClients]=React.useState([]),[vendors,setVendors]=React.useState([]),[projects,setProjects]=React.useState([]);
 const [period,setPeriod]=React.useState({from:today().slice(0,7),to:today().slice(0,7)}),[report,setReport]=React.useState('trial'),[agingAsOf,setAgingAsOf]=React.useState(today()),[closeYear,setCloseYear]=React.useState(String(today()).slice(0,4)),[closeRetainedCode,setCloseRetainedCode]=React.useState(''),[closedYears,setClosedYears]=React.useState([]),[closeBusy,setCloseBusy]=React.useState(false),[creditSourceId,setCreditSourceId]=React.useState(''),[creditReason,setCreditReason]=React.useState(''),[creditGoods,setCreditGoods]=React.useState(true),[creditRows,setCreditRows]=React.useState([]),[creditBusy,setCreditBusy]=React.useState(false);
 const [taxPeriod,setTaxPeriod]=React.useState(()=>({from:today().slice(0,7)+'-01',to:today()})),[taxReportDocuments,setTaxReportDocuments]=React.useState([]),[taxReportJournals,setTaxReportJournals]=React.useState([]),[taxReportLoading,setTaxReportLoading]=React.useState(false),[taxReportLoaded,setTaxReportLoaded]=React.useState(false),[taxReportError,setTaxReportError]=React.useState(''),[taxExportType,setTaxExportType]=React.useState('all');
 const [assignmentItems,setAssignmentItems]=React.useState([]),[sentAssignmentItems,setSentAssignmentItems]=React.useState([]),[selectedAssignmentId,setSelectedAssignmentId]=React.useState(''),[assignmentLines,setAssignmentLines]=React.useState([]),[assignmentHeader,setAssignmentHeader]=React.useState({}),[assignmentBusy,setAssignmentBusy]=React.useState(false),[assignmentInstruction,setAssignmentInstruction]=React.useState('مراجعة تصنيف البنود وتحديد الأكواد المخزنية أو حسابات المصروفات'),[assignmentUserUid,setAssignmentUserUid]=React.useState(''),[forwardUserUid,setForwardUserUid]=React.useState(''),[forwardInstruction,setForwardInstruction]=React.useState('استكمال ومراجعة بيانات الفاتورة'),[selectedAssignmentSource,setSelectedAssignmentSource]=React.useState('received'),[assignmentEditInstruction,setAssignmentEditInstruction]=React.useState('');
 const [selected,setSelected]=React.useState(null),[offset,setOffset]=React.useState('6100');
 const [duplicateSourceDoc,setDuplicateSourceDoc]=React.useState(null),[duplicateSourceLoading,setDuplicateSourceLoading]=React.useState(false),[duplicateSourceError,setDuplicateSourceError]=React.useState('');
 const [integrityAudit,setIntegrityAudit]=React.useState(null),[integrityAuditBusy,setIntegrityAuditBusy]=React.useState(false),[integrityFindingSelected,setIntegrityFindingSelected]=React.useState('');
 const [invoiceDecisionDoc,setInvoiceDecisionDoc]=React.useState(null);
 const [quickAddType,setQuickAddType]=React.useState(''),[quickAddTarget,setQuickAddTarget]=React.useState(null),[quickAddParent,setQuickAddParent]=React.useState(null),[quickAddOriginalCode,setQuickAddOriginalCode]=React.useState(''),[quickAddForm,setQuickAddForm]=React.useState({code:'',name:'',active:true,type:'expense',nature:'debit',parentCode:'',isGroup:false,subledgerType:'',unit:'قطعة',groupCode:'',groupType:'other',itemType:'stock',version:'',warehouseCode:'default',projectCode:'',taxType:'vat_output',rate:'0',effectiveFrom:today(),partyType:'customer',phone:'',taxNumber:'',email:'',address:''});
 const [masterForm,setMasterForm]=React.useState({kind:'chartOfAccounts',code:'',name:'',type:'asset',nature:'debit',parentCode:'',isGroup:false,subledgerType:'',unit:'قطعة',groupCode:'',groupType:'other',itemType:'stock',version:'',projectCode:'',warehouseCode:'default',taxType:'vat',rate:'0',effectiveFrom:today()});
 const [journal,setJournal]=React.useState({id:'',date:today(),description:'',reference:'',checkNumber:'',invoiceNumber:'',documentNumber:'',currency:'EGP',lines:[{accountCode:'6100',description:'',debit:'',credit:'',costCenterId:'',partyType:'',partyId:''},{accountCode:'1110',description:'',debit:'',credit:'',costCenterId:'',partyType:'',partyId:''}]}),[journalAutoBalance,setJournalAutoBalance]=React.useState(null);
 const [journalFiles,setJournalFiles]=React.useState([]);
 const [invoice,setInvoice]=React.useState({id:'',type:'purchase',date:today(),number:'',partyId:'',partyName:'',partyTaxNumber:'',currency:'EGP',taxCode:'VAT-IN-14',taxRate:'14',taxAmount:'',discount:'',projectCode:'',lines:[{description:'',kind:'stock',itemCode:'',quantity:'1',unit:'قطعة',unitPrice:'',discount:'',accountCode:'6100',incomeAccountCode:'4100',costCenterId:'',warehouseCode:'default'}]});
 const [invoiceTypeManuallySelected,setInvoiceTypeManuallySelected]=React.useState(false);
 const [invoiceFile,setInvoiceFile]=React.useState(null),[invoicePartySearch,setInvoicePartySearch]=React.useState(''),[cashPartySearch,setCashPartySearch]=React.useState(''),[statementPartySearch,setStatementPartySearch]=React.useState(''),[ocrSuggestions,setOcrSuggestions]=React.useState({party:null,items:[]}),[invoiceCodingModalOpen,setInvoiceCodingModalOpen]=React.useState(false),[cash,setCash]=React.useState({movementType:'customer_receipt',date:today(),amount:'',description:'',reference:'',documentNumber:'',linkedInvoiceId:'',partyType:'customer',partyId:'',partyName:'',employeeUid:'',employeeName:'',cashAccountCode:'1110',bankAccountCode:'1120',offsetAccountCode:'6100',taxAccountCode:'2110',projectCode:'',cashDirection:'out',currency:'EGP'});
 const [cashHistorySearch,setCashHistorySearch]=React.useState(''),[cashFiles,setCashFiles]=React.useState([]),[cashStatementOpen,setCashStatementOpen]=React.useState(false),[cashStatementRemoteRows,setCashStatementRemoteRows]=React.useState([]),[cashStatementRemoteLoaded,setCashStatementRemoteLoaded]=React.useState(false),[cashStatementRemoteLoading,setCashStatementRemoteLoading]=React.useState(false),[cashStatementRemoteError,setCashStatementRemoteError]=React.useState(''),[cashStatementFilters,setCashStatementFilters]=React.useState({search:'',movementType:'all',status:'all',direction:'all',from:'',to:''}),[masterViewKind,setMasterViewKind]=React.useState('chartOfAccounts');
 const [bankFile,setBankFile]=React.useState(null),[bankFiles,setBankFiles]=React.useState([]),[bankRows,setBankRows]=React.useState([]),[bankAccount,setBankAccount]=React.useState('1120'),[bankAccountNumber,setBankAccountNumber]=React.useState('');
 const [bankImports,setBankImports]=React.useState({}),[bankImportLines,setBankImportLines]=React.useState([]);
 const [search,setSearch]=React.useState(''),[masterPartySearch,setMasterPartySearch]=React.useState(''),[journalAccountSearch,setJournalAccountSearch]=React.useState(''),[screenTableSearch,setScreenTableSearch]=React.useState('');
 const [screenAccountFilter,setScreenAccountFilter]=React.useState(''),[screenCostCenterFilter,setScreenCostCenterFilter]=React.useState('');
 const [screenDateFilters,setScreenDateFilters]=React.useState({}),[screenTableSearchScope,setScreenTableSearchScope]=React.useState('');
 React.useEffect(()=>{
  const handleJournalSearchScope=event=>{
   const scope=String(event&&event.detail&&event.detail.scope||'');
   setScreenTableSearchScope(['accounts','costCenters','analytics','invoiceNumber','checkNumber','documentNumber','journalNumber'].includes(scope)?scope:'');
  };
  window.addEventListener('pest:journal-search-scope',handleJournalSearchScope);
  return()=>window.removeEventListener('pest:journal-search-scope',handleJournalSearchScope);
 },[]);
 React.useEffect(()=>{if(tab!=='journal')setScreenTableSearchScope('');},[tab]);
 const screenDateFilter=screenDateFilters[tab]||{from:'',to:''};
 const [masterImportKind,setMasterImportKind]=React.useState('customers'),[masterImportRows,setMasterImportRows]=React.useState([]),[masterImportName,setMasterImportName]=React.useState('');
 const [legacyImportPackage,setLegacyImportPackage]=React.useState(null),[legacyImportFileName,setLegacyImportFileName]=React.useState(""),[legacyImportProgress,setLegacyImportProgress]=React.useState(null);
 const [selectedMasterCodes,setSelectedMasterCodes]=React.useState([]);
 const [partyStatement,setPartyStatement]=React.useState({type:'account',id:''}),[partyRows,setPartyRows]=React.useState([]);
 const [partyStatementAnalyticParty,setPartyStatementAnalyticParty]=React.useState({accountCode:'',value:''});
 const [settlementAllocations,setSettlementAllocations]=React.useState([]),[settlementPartyType,setSettlementPartyType]=React.useState("customer"),[settlementPartyId,setSettlementPartyId]=React.useState(""),[settlementSearch,setSettlementSearch]=React.useState(""),[settlementSelectedInvoice,setSettlementSelectedInvoice]=React.useState(""),[settlementSelectedPayment,setSettlementSelectedPayment]=React.useState(""),[settlementAllocationAmount,setSettlementAllocationAmount]=React.useState("");
 const [settlementCashBackup,setSettlementCashBackup]=React.useState(null);
 const [partyStatementView,setPartyStatementView]=React.useState("details");
 const [partnerCurrentAccounts,setPartnerCurrentAccounts]=React.useState([]),[partnerCurrentSelectedUid,setPartnerCurrentSelectedUid]=React.useState(''),[partnerCurrentSearch,setPartnerCurrentSearch]=React.useState(''),[partnerCurrentAttachmentView,setPartnerCurrentAttachmentView]=React.useState(null);
 const [accountDetailCode,setAccountDetailCode]=React.useState(''),[statementJournalId,setStatementJournalId]=React.useState('');
 const [statementJournalRemote,setStatementJournalRemote]=React.useState(null),[statementJournalLoadingId,setStatementJournalLoadingId]=React.useState('');
 const [collapsedPanels,setCollapsedPanels]=React.useState({});
 const [journalPickerSearch,setJournalPickerSearch]=React.useState({}),[journalPickerOpen,setJournalPickerOpen]=React.useState({}),[journalPickerAnchor,setJournalPickerAnchor]=React.useState({}),[journalPickerActiveIndex,setJournalPickerActiveIndex]=React.useState({}),[partyPickerActiveIndex,setPartyPickerActiveIndex]=React.useState({});
 const financePickerFallbackPosition=()=>({left:8,top:8,width:'min(320px, calc(100vw - 16px))',maxHeight:224});
 const financePickerPosition=element=>{if(!element||typeof element.getBoundingClientRect!=='function'||element.isConnected===false)return financePickerFallbackPosition();const rect=element.getBoundingClientRect();if(!rect)return financePickerFallbackPosition();const vw=window.innerWidth||320,vh=window.innerHeight||480,width=Math.max(120,Math.min(rect.width||280,vw-16)),spaceBelow=Math.max(0,vh-rect.bottom-8),spaceAbove=Math.max(0,rect.top-8),openBelow=spaceBelow>=spaceAbove,available=openBelow?spaceBelow:spaceAbove,maxHeight=Math.max(56,Math.min(280,available||56)),left=Math.max(8,Math.min(rect.left,vw-width-8)),anchor={left,width,maxHeight};if(openBelow)anchor.top=Math.max(8,Math.min(rect.bottom+4,vh-maxHeight-8));else anchor.bottom=Math.max(8,vh-rect.top+4);return anchor;};
 React.useEffect(()=>{if(!Object.values(journalPickerOpen).some(Boolean))return;const reposition=()=>{const roots=Array.from(document.querySelectorAll('[data-finance-picker-root]')),positions={};roots.forEach(root=>{const key=root.getAttribute('data-finance-picker-key');if(!key||!journalPickerOpen[key])return;const input=root.querySelector('input');if(input&&input.isConnected!==false&&typeof input.getBoundingClientRect==='function')positions[key]=financePickerPosition(input);});if(Object.keys(positions).length)setJournalPickerAnchor(old=>Object.assign({},old,positions));};reposition();window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);const viewport=window.visualViewport;if(viewport){viewport.addEventListener('resize',reposition);viewport.addEventListener('scroll',reposition);}return()=>{window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);if(viewport){viewport.removeEventListener('resize',reposition);viewport.removeEventListener('scroll',reposition);}};},[journalPickerOpen]);
 const [openingBalanceDate,setOpeningBalanceDate]=React.useState(''),[openingBalanceValues,setOpeningBalanceValues]=React.useState({}),[openingBalanceDetails,setOpeningBalanceDetails]=React.useState({}),[openingInventoryLines,setOpeningInventoryLines]=React.useState([]),[openingDetailAccount,setOpeningDetailAccount]=React.useState(''),[openingAccountSearch,setOpeningAccountSearch]=React.useState('');
 const openingBalanceDraftLoadedFor=React.useRef("");
 const [openingBalanceDraftLoading,setOpeningBalanceDraftLoading]=React.useState(false),[openingBalanceDraftSaving,setOpeningBalanceDraftSaving]=React.useState(false),[openingBalanceDraftSavedAt,setOpeningBalanceDraftSavedAt]=React.useState(0);
 const [dueCollectionItems,setDueCollectionItems]=React.useState([]),[dueCollectionsLoading,setDueCollectionsLoading]=React.useState(false);
 const [dueCollectionSearch,setDueCollectionSearch]=React.useState(""),[dueCollectionFilter,setDueCollectionFilter]=React.useState("all");
 React.useEffect(()=>{
  const closeFinancePickers=event=>{
   const owner=event.target&&event.target.closest?event.target.closest('[data-finance-picker-root],[data-finance-picker-menu]'):null;
   const keepKey=owner&&owner.getAttribute('data-finance-picker-key')||'';
   setJournalPickerOpen(previous=>{
    if(keepKey&&previous[keepKey])return previous;
    if(!Object.values(previous).some(Boolean))return previous;
    return {};
   });
  };
  document.addEventListener('pointerdown',closeFinancePickers,true);
  return ()=>document.removeEventListener('pointerdown',closeFinancePickers,true);
 },[]);
 const [accountAnalysisCode,setAccountAnalysisCode]=React.useState(''),[accountAnalysisGroupKey,setAccountAnalysisGroupKey]=React.useState(''),[accountAnalysisSearch,setAccountAnalysisSearch]=React.useState('');
 const [accountReviewDecisions,setAccountReviewDecisions]=React.useState({}),[accountReviewSelectedCode,setAccountReviewSelectedCode]=React.useState(''),[accountReviewSelectedParty,setAccountReviewSelectedParty]=React.useState(''),[accountReviewSelectedPartyType,setAccountReviewSelectedPartyType]=React.useState(''),[accountReviewSearch,setAccountReviewSearch]=React.useState(''),[accountReviewFilter,setAccountReviewFilter]=React.useState('all'),[accountReviewNote,setAccountReviewNote]=React.useState('');
 const [accountReviewSettings,setAccountReviewSettings]=React.useState({roundingThreshold:1,partyThreshold:10,roundingDebitAccountCode:'7902',roundingCreditAccountCode:'4302',supplierDebitOffsetAccount:'7901',supplierCreditOffsetAccount:'4301',customerDebitOffsetAccount:'7901',customerCreditOffsetAccount:'4301'});
 const [accountReviewFindingDecisions,setAccountReviewFindingDecisions]=React.useState({}),[accountReviewFindingFilter,setAccountReviewFindingFilter]=React.useState('open'),[accountReviewSelectedFinding,setAccountReviewSelectedFinding]=React.useState(''),[accountReviewFindingNote,setAccountReviewFindingNote]=React.useState('');
 React.useEffect(()=>{
  if(!['smartClosingReview','accountReview'].includes(tab)||!canFinance('reports','view'))return;
  let active=true;
  api('?resource=accountReviewSettings').then(result=>{if(active&&result&&result.item)setAccountReviewSettings(previous=>Object.assign({},previous,result.item));}).catch(error=>{if(active)console.warn('Account review settings could not be loaded:',error);});
  return ()=>{active=false;};
 },[tab]);
 const [statementAttachmentIndex,setStatementAttachmentIndex]=React.useState({});
 const [statementAttachmentList,setStatementAttachmentList]=React.useState(null),[statementAttachmentPreview,setStatementAttachmentPreview]=React.useState(null);
 const statementAttachmentCacheRef=React.useRef(new Set());
 React.useEffect(()=>{
  if(typeof props.onAttachmentScreenChange!=="function")return;
  if(props.activeHostTab!=="financial"&&props.activeHostTab!=="master")return;
  const area=financeTabAreas[tab]||"reports";
  const moduleArea=area==="overview"?"reports":area;
  const moduleId="financial_"+moduleArea;
  const parts=[tab];
  if(tab==="masters")parts.push(masterViewKind);
  if(tab==="partnerCurrent")parts.push(partnerCurrentSelectedUid||"all");
  if(tab==="reports")parts.push(report);
  if(tab==="partyStatements")parts.push(partyStatement.type,partyStatement.id||"all");
  if(tab==="accountAnalysis")parts.push(accountAnalysisCode||"all");
  if(tab==="accountReview"||tab==="smartClosingReview")parts.push(accountReviewSelectedCode||"all",accountReviewSelectedPartyType||"all",accountReviewSelectedParty||"all");
  const screenKey=parts.map(value=>String(value||"all").replace(/[^a-zA-Z0-9_-]+/g,"_").slice(0,24)).join("_").slice(0,96);
  const screenLabels={
   overview:t("ملخص النظام المالي","Financial overview"),
   journal:t("القيود اليومية","Journal entries"),
   review:t("مراجعة القيود","Journal review"),
   invoices:t("الفواتير والمستندات","Invoices and documents"),
   assignments:t("مهام المراجعة","Review assignments"),
   partyStatements:t("كشوف الحسابات","Party statements"),
   masters:t("دليل الأكواد والبيانات الأساسية","Master data"),
   accounts:t("دليل الحسابات","Chart of accounts"),
   centers:t("مراكز التكلفة","Cost centers"),
   inventory:t("المخزون","Inventory"),
   cash:t("الخزينة","Cash"),
   bank:t("البنوك","Banks"),
   tax:t("الضرائب","Taxes"),
   reports:t("القوائم المالية والتقارير","Financial statements and reports")
  };
  let label=tab==="partnerCurrent"?t("جاري الشركاء","Partner current accounts"):screenLabels[area]||screenLabels.reports;
  if(tab==="accountAnalysis")label=t("تحليل الحسابات","Account analysis");
  if(tab==="accountReview"||tab==="smartClosingReview")label=t("الإقفال والمراجعة الذكية","Smart Closing & Review");
  props.onAttachmentScreenChange({entityType:"screen",entityId:moduleId+"--"+screenKey,label});
 },[props.activeHostTab,props.masterDirectoryOnly,tab,masterViewKind,partnerCurrentSelectedUid,report,partyStatement.type,partyStatement.id,accountAnalysisCode,accountReviewSelectedCode,accountReviewSelectedPartyType,accountReviewSelectedParty]);
 const api=async(path,method,body)=>{
  const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;
  if(!auth)throw new Error(t('جلسة الدخول انتهت. أعد تسجيل الدخول.','Your session expired. Sign in again.'));
  let token='';
  try{token=await auth.getIdToken();}
  catch(error){throw new Error(t('تعذر تحديث جلسة الدخول إلى Firebase. تحقق من الاتصال ثم سجّل الدخول مرة أخرى.','Could not refresh the Firebase session. Check the connection and sign in again.')+' ('+String(error&&error.message||error)+')');}
  const endpoint=String(base||'')+'/finance'+(path||'');
  const headers={Authorization:'Bearer '+token,Accept:'application/json'};
  const options={method:method||'GET',headers,cache:'no-store'};
  if(body!==undefined){headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
  let response;
  try{response=await fetch(endpoint,options);}
  catch(error){
   let host=String(base||'');
   try{host=new URL(endpoint,window.location.href).origin;}catch(_){}
   throw new Error(t('تعذر الاتصال بخادم الحسابات ('+host+'). لم تصل استجابة من الخدمة. قد يكون السبب انقطاع الاتصال أو مشكلة CORS أو عدم استجابة Cloudflare Worker. لا تكرر اعتماد القيد قبل التحقق من حالته.','Could not reach the financial API ('+host+'). No response was received. Check connectivity, CORS and the Cloudflare Worker. Do not repeat journal approval until its current status is verified.')+' ['+String(error&&error.message||error)+']');
  }
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||('HTTP '+response.status));
  return data;
 };
  const statementAttachmentKey=reference=>String(reference.entityType)+":"+String(reference.entityId);
 const statementAttachmentReferences=record=>{
  const refs=[],sourceType=String(record&&record.sourceType||""),sourceId=String(record&&record.sourceId||"");
  if(["cashCustody","partnerCurrentAccountTransfer","cashCustodyTransfer"].includes(sourceType)){
   const parts=sourceId.split("--");if(parts.length>=2&&parts[0]&&parts[1])refs.push({entityType:"cashCustody",entityId:parts.slice(0,2).join("--")});
  }else if(sourceType==="projectEvent"&&sourceId)refs.push({entityType:"projectEvent",entityId:sourceId});
  else if(sourceId)refs.push({entityType:"financial",entityId:sourceId});
  const journalDocumentId=record&&(record.journalId||(record.type==="journal"?record.id:""));
  if(journalDocumentId)refs.push({entityType:"financial",entityId:String(journalDocumentId)});
  return Array.from(new Map(refs.map(reference=>[statementAttachmentKey(reference),reference])).values());
 };
 const loadStatementAttachmentReferences=async references=>{
  const unique=new Map();(references||[]).forEach(reference=>{if(reference&&reference.entityType&&reference.entityId)unique.set(statementAttachmentKey(reference),{entityType:String(reference.entityType),entityId:String(reference.entityId)});});
  const missing=Array.from(unique.entries()).filter(([key])=>!statementAttachmentCacheRef.current.has(key));
  for(let offset=0;offset<missing.length;offset+=150){
   const chunk=missing.slice(offset,offset+150),chunkRefs=chunk.map(([,reference])=>reference);chunk.forEach(([key])=>statementAttachmentCacheRef.current.add(key));
   try{
    const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;if(!auth)throw new Error("جلسة الدخول انتهت. أعد تسجيل الدخول.");
    const token=await auth.getIdToken(),response=await fetch(base+"/attachments/lookup",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({references:chunkRefs})});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"تعذر فحص مرفقات كشف الحساب.");
    const found=new Map((Array.isArray(data.items)?data.items:[]).map(item=>[statementAttachmentKey(item),Array.isArray(item.attachments)?item.attachments:[]]));
    setStatementAttachmentIndex(previous=>{
     const updates={};
     chunk.forEach(([key])=>{
      const combined=[...(found.get(key)||[]),...(Array.isArray(previous[key])?previous[key]:[])];
      updates[key]=Array.from(new Map(combined.map(item=>[String(item.id),item])).values()).sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
     });
     return Object.assign({},previous,updates);
    });
   }catch(error){chunk.forEach(([key])=>statementAttachmentCacheRef.current.delete(key));setError(error.message||String(error));return;}
  }
 };
 const loadStatementAttachments=records=>loadStatementAttachmentReferences((records||[]).flatMap(statementAttachmentReferences));
 const statementAttachmentsForReferences=references=>{
  const found=new Map();(references||[]).forEach(reference=>{const key=statementAttachmentKey(reference);(statementAttachmentIndex[key]||[]).forEach(attachment=>found.set(key+":"+attachment.id,Object.assign({},attachment,{entityType:reference.entityType,entityId:reference.entityId})));});return Array.from(found.values());
 };
 const openStatementAttachmentFile=async attachment=>{
  if(typeof props.onOpenAttachment==="function"){
   setStatementAttachmentList(null);
   props.onOpenAttachment(attachment,()=>deleteStatementAttachment(attachment,invoiceDocumentIdForAttachment(attachment)));
   return;
  }
  setBusy(true);setError('');
  try{
   const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;if(!auth)throw new Error("جلسة الدخول انتهت. أعد تسجيل الدخول.");
   const token=await auth.getIdToken(),url=base+"/attachments/file?entityType="+encodeURIComponent(attachment.entityType)+"&entityId="+encodeURIComponent(attachment.entityId)+"&id="+encodeURIComponent(attachment.id);
   const response=await fetch(url,{headers:{Authorization:"Bearer "+token}});if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"تعذر فتح المرفق.");}
   const blob=await response.blob(),mime=String(attachment.mimeType||blob.type||"").toLowerCase();
   if(mime.includes("spreadsheet")||mime==="application/vnd.ms-excel"){
    if(window.XLSX){const workbook=window.XLSX.read(await blob.arrayBuffer(),{type:"array"}),sheet=workbook.Sheets[workbook.SheetNames[0]],rows=sheet?window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",blankrows:false}).slice(0,250).map(row=>row.slice(0,24)):[];setStatementAttachmentPreview({kind:"table",fileName:attachment.fileName,rows,attachment,entityType:attachment.entityType,entityId:attachment.entityId});}
    else{const objectUrl=URL.createObjectURL(blob),link=document.createElement("a");link.href=objectUrl;link.download=attachment.fileName||"attachment";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);}
   }else if(mime==="text/plain"||mime==="text/csv")setStatementAttachmentPreview({kind:"text",fileName:attachment.fileName,text:(await blob.text()).slice(0,500000),attachment,entityType:attachment.entityType,entityId:attachment.entityId});
   else if(["application/pdf","image/jpeg","image/png","image/webp"].includes(mime))setStatementAttachmentPreview(previous=>{if(previous&&previous.url)URL.revokeObjectURL(previous.url);return {kind:"media",fileName:attachment.fileName,mimeType:mime,url:URL.createObjectURL(blob),attachment,entityType:attachment.entityType,entityId:attachment.entityId};});
   else{const objectUrl=URL.createObjectURL(blob),link=document.createElement("a");link.href=objectUrl;link.download=attachment.fileName||"attachment";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);setNotice("هذا النوع من الملفات لا يدعم المعاينة داخل النظام؛ بدأ تنزيل الملف.");}
   setStatementAttachmentList(null);
  }catch(error){setError(error.message||String(error));}finally{setBusy(false);}
 };
 const canAppPermission=(area,action="view")=>{
  if(currentUser&&currentUser.role==="admin")return true;
  if(typeof permissionCheck==="function")return permissionCheck(area,action);
  const permissions=currentUser&&currentUser.permissions||{},specific=permissions[area];
  return Boolean(specific&&typeof specific==="object"&&specific[action]===true);
 };
 const canDeleteStatementAttachment=(attachment,assignedContext=false)=>{
  if(currentUser&&currentUser.role==="admin")return true;
  const type=String(attachment&&attachment.entityType||"");
  if(type==="financial"){
   const record=[...(documents||[]),...(journalRecords||[]),...(review||[]),...(selected?[selected]:[])].find(item=>item&&String(item.id)===String(attachment.entityId));
   if(attachment.ownerUid&&attachment.ownerUid!==(currentUser&&currentUser.uid)&&!canAppPermission("attachments","delete"))return false;
   if(assignedContext&&canFinance("assignments","edit"))return true;
   if(record&&record.status==="assigned"&&record.assignedTo===(currentUser&&currentUser.uid))return canFinance("assignments","edit");
   if(record&&["pending_review","duplicate_review","needs_correction"].includes(record.status)&&canFinance("review","edit"))return true;
   if(record&&record.type==="journal")return canFinance("journal","delete")||canFinance("journal","edit")||canFinance("financial","delete")||canFinance("financial","edit");
   return canFinance("invoices","delete")||canFinance("invoices","edit")||(record&&record.createdBy===(currentUser&&currentUser.uid)&&canFinance("invoices","add"))||canFinance("financial","delete")||canFinance("financial","edit");
  }
  if(!canAppPermission("attachments","delete"))return false;
  if(type==="cashCustody"||type==="cashCustodyDraft")return canAppPermission("cashCustody","delete")||canAppPermission("cashCustody","edit")||(type==="cashCustodyDraft"&&canAppPermission("cashCustody","add"));
  if(type==="projectEvent")return canAppPermission("projects","delete")||canAppPermission("projects","edit");
  return false;
 };
 const invoiceDocumentIdForAttachment=attachment=>{
  const records=[...(documents||[]),...(review||[]),...(selected?[selected]:[])];
  const record=records.find(item=>item&&item.type==="invoice"&&String(item.id)===String(attachment&&attachment.entityId));
  return record&&record.id||"";
 };
 const deleteStatementAttachment=async(attachment,invoiceDocumentId="",assignedContext=false)=>{
  if(!attachment||!attachment.id||!attachment.entityType||!attachment.entityId)return false;
  if(!canDeleteStatementAttachment(attachment,assignedContext)){setError("ليس لديك صلاحية حذف هذا المرفق.");return false;}
  if(!window.confirm("هل تريد حذف المرفق "+String(attachment.fileName||"")+" نهائيًا من النظام وGoogle Drive؟"))return false;
  setBusy(true);setError("");
  const documentId=invoiceDocumentId||(attachment.entityType==="financial"?invoiceDocumentIdForAttachment(attachment):"");
  let metadataRemoved=false;
  try{
   if(documentId){
    const metadataResult=await api("","POST",{action:"deleteAttachment",documentId,attachmentId:attachment.id});
    metadataRemoved=!metadataResult.alreadyUnlinked;
   }
   try{
    const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;if(!auth)throw new Error("جلسة الدخول انتهت. أعد تسجيل الدخول.");
    const token=await auth.getIdToken(),response=await fetch(base+"/attachments",{method:"DELETE",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({entityType:attachment.entityType,entityId:attachment.entityId,id:attachment.id})});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"تعذر حذف المرفق.");
   }catch(workerError){
    if(metadataRemoved)await api("","POST",{action:"addAttachment",documentId,attachment}).catch(()=>null);
    throw workerError;
   }
   const key=statementAttachmentKey(attachment);
   statementAttachmentCacheRef.current.add(key);
   setStatementAttachmentIndex(previous=>Object.assign({},previous,{[key]:(previous[key]||[]).filter(item=>String(item.id)!==String(attachment.id))}));
   setStatementAttachmentList(previous=>previous?Object.assign({},previous,{attachments:(previous.attachments||[]).filter(item=>String(item.id)!==String(attachment.id))}):previous);
   setPartnerCurrentAttachmentView(previous=>previous&&String(previous.ownerUid+"--"+previous.transaction.id)===String(attachment.entityId)?Object.assign({},previous,{attachments:(previous.attachments||[]).filter(item=>String(item.id)!==String(attachment.id))}):previous);
   setSelected(previous=>previous&&String(previous.id)===String(documentId||attachment.entityId)?Object.assign({},previous,{attachments:Object.fromEntries(Object.entries(previous.attachments||{}).filter(([id])=>String(id)!==String(attachment.id)))}):previous);
   setStatementAttachmentPreview(previous=>{if(previous&&previous.attachment&&String(previous.attachment.id)===String(attachment.id)){if(previous.url)URL.revokeObjectURL(previous.url);return null;}return previous;});
   await refresh();
   setNotice("تم حذف المرفق نهائيًا من النظام وGoogle Drive.");
   return true;
  }catch(error){setError(error.message||String(error));return false;}
  finally{setBusy(false);}
 };
 const statementAttachmentActionForReferences=references=>{
  const validReferences=Array.from(references||[]).filter(reference=>reference&&reference.entityType&&reference.entityId);
  const attachments=statementAttachmentsForReferences(validReferences);
  const manageableReferences=typeof props.onManageRecordAttachments==="function"?validReferences:[];
  if(!attachments.length&&!manageableReferences.length)return null;
  return h("span",{className:"inline-flex flex-wrap items-center gap-1"},
   attachments.length?h("button",{type:"button",title:attachments.map(item=>item.fileName).join("، "),className:"inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100 whitespace-nowrap",onClick:event=>{event.stopPropagation();if(attachments.length===1)void openStatementAttachmentFile(attachments[0]);else setStatementAttachmentList({title:"مرفقات البيان",attachments});}},"📎 "+(attachments.length===1?"مرفق":String(attachments.length)+" مرفقات")):null,
   ...manageableReferences.map((reference,index)=>h("button",{key:reference.entityType+":"+reference.entityId,type:"button",title:reference.entityType==="cashCustody"?"إضافة أو إدارة مرفقات حركة العهدة":"إضافة أو إدارة مرفقات المستند الأصلي",className:"inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap",onClick:event=>{event.stopPropagation();const label=reference.entityType==="cashCustody"?t("مرفقات حركة العهدة","Cash custody attachments"):reference.entityType==="financial"?t("مرفقات المستند أو القيد","Source document or journal attachments"):t("مرفقات البيان الأصلي","Source record attachments");props.onManageRecordAttachments(reference.entityType,reference.entityId,label,attachment=>deleteStatementAttachment(attachment,invoiceDocumentIdForAttachment(attachment)),attachments=>{
       const key=statementAttachmentKey(reference);
       const normalized=(Array.isArray(attachments)?attachments:[]).map(item=>Object.assign({},item,{entityType:reference.entityType,entityId:reference.entityId}));
       statementAttachmentCacheRef.current.add(key);
       setStatementAttachmentIndex(previous=>Object.assign({},previous,{[key]:normalized}));
      });}},"＋ "+t("إدارة","Manage")))
  );
 };
 const statementAttachmentAction=record=>statementAttachmentActionForReferences(statementAttachmentReferences(record));
 const closeStatementAttachmentPreview=()=>setStatementAttachmentPreview(previous=>{if(previous&&previous.url)URL.revokeObjectURL(previous.url);return null;});
 const downloadFinancialAttachment=async(documentId,attachment)=>{
  setBusy(true);setError('');
  try{
   const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;
   if(!auth)throw new Error('جلسة الدخول انتهت. أعد تسجيل الدخول.');
   const token=await auth.getIdToken();
   const url=base+'/attachments/file?entityType=financial&entityId='+encodeURIComponent(documentId)+'&id='+encodeURIComponent(attachment.id);
   const response=await fetch(url,{headers:{Authorization:'Bearer '+token}});
   if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'تعذر تحميل المرفق.');}
   const blob=await response.blob(),objectUrl=URL.createObjectURL(blob);
   const link=document.createElement('a');link.href=objectUrl;link.download=attachment.fileName||'invoice-attachment';document.body.appendChild(link);link.click();link.remove();
   setTimeout(function(){URL.revokeObjectURL(objectUrl);},60000);
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const upload=async(file,entityId)=>{
  const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser,token=await auth.getIdToken();
  const response=await fetch(base+'/attachments/upload',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':file.type||'application/octet-stream','X-Attachment-Entity-Type':'financial','X-Attachment-Entity-Id':entityId,'X-Attachment-File-Name':encodeURIComponent(file.name)},body:file});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'تعذر حفظ المرفق');return data;
 };
 const appendStatementAttachment=(entityId,rawAttachment)=>{
  const id=String(entityId||''),attachment=Object.assign({},rawAttachment||{},{entityType:'financial',entityId:id});
  if(!id||!attachment.id)return;
  const key=statementAttachmentKey({entityType:'financial',entityId:id});
  statementAttachmentCacheRef.current.add(key);
  setStatementAttachmentIndex(previous=>{
   const current=Array.isArray(previous[key])?previous[key]:[];
   const next=current.filter(item=>String(item.id)!==String(attachment.id));
   next.push(attachment);
   next.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
   return Object.assign({},previous,{[key]:next});
  });
 };
 const uploadJournalAttachments=async(files,record,options)=>{
  const selectedFiles=Array.from(files||[]).filter(file=>file&&file.name),entityId=String(record&&record.id||'');
  const keepBusy=Boolean(options&&options.keepBusy),quiet=Boolean(options&&options.quiet);
  if(!selectedFiles.length)return {uploaded:0,failures:[]};
  if(!entityId){const message='تعذر تحديد رقم القيد لربط المرفق.';if(!quiet)setError(message);return {uploaded:0,failures:[message]};}
  const pending=['pending_review','duplicate_review','needs_correction'].includes(String(record.status||''));
  const stockIssue=Boolean(record&&(record.type==='stockIssue'||record.sourceType==='stockIssue'));
  const permitted=stockIssue?(canFinance('inventory','add')||canFinance('inventory','edit')||canFinance('review','edit')):pending?(canFinance('review','edit')||canFinance('journal','add')||canFinance('journal','edit')):(canFinance('journal','add')||canFinance('journal','edit'));
  if(!permitted){const message=stockIssue?'إضافة مرفق لأمر الصرف تتطلب صلاحية المخزن أو المراجعة.':pending?'إضافة مرفق لقيد المراجعة تتطلب صلاحية المراجعة أو إضافة/تعديل القيود.':'إضافة مرفق لقيد مرحّل تتطلب صلاحية إضافة أو تعديل القيود.';if(!quiet)setError(message);return {uploaded:0,failures:selectedFiles.map(file=>(file.name||'ملف')+': '+message)};}
  if(!keepBusy)setBusy(true);
  if(!quiet)setError('');
  let uploaded=0;const failures=[];
  try{
   for(const file of selectedFiles){
    try{
     const result=await upload(file,entityId),attachment=result.attachment||result;
     if(!attachment.id)throw new Error('لم تُرجع خدمة المرفقات معرّف الملف بعد الرفع.');
     appendStatementAttachment(entityId,attachment);uploaded++;
    }catch(error){failures.push((file.name||'ملف')+': '+(error.message||String(error)));}
   }
   if(uploaded&&!quiet)setNotice('تم رفع '+uploaded+' مرفق وربطها بالقيد بنجاح. تم الاحتفاظ بكل المرفقات السابقة.');
   if(failures.length&&!quiet)setError('تعذر رفع بعض المرفقات: '+failures.join(' · '));
   return {uploaded,failures};
  }finally{if(!keepBusy)setBusy(false);}
 };
 const journalAttachmentUploadControl=record=>{
  if(!record||!["journal","stockIssue"].includes(record.type))return null;
  const pending=['pending_review','duplicate_review','needs_correction'].includes(String(record.status||''));
  const stockIssue=record.type==='stockIssue'||record.sourceType==='stockIssue';
  const permitted=stockIssue?(canFinance('inventory','add')||canFinance('inventory','edit')||canFinance('review','edit')):pending?(canFinance('review','edit')||canFinance('journal','add')||canFinance('journal','edit')):(canFinance('journal','add')||canFinance('journal','edit'));
  if(!permitted)return null;
  return h('label',{className:'inline-flex items-center gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800 cursor-pointer hover:bg-blue-100'},(stockIssue?"＋ إضافة مرفق لأمر الصرف":"＋ إضافة مرفق للقيد"),h('input',{type:'file',multiple:true,accept:'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt',disabled:busy,className:'hidden',onChange:event=>{const files=event.target.files;if(files&&files.length)void uploadJournalAttachments(files,record);event.target.value='';}}));
 };
 const saveInvoiceAttachment=async(file,documentId)=>{
  const uploadResult=await upload(file,documentId),attachment=uploadResult.attachment||uploadResult;
  await api('', 'POST',{action:'addAttachment',documentId,attachment});
  await api('', 'POST',{action:'setAttachmentUploadStatus',documentId,status:'uploaded'});
  return attachment;
 };
 const retryInvoiceAttachment=async(file,documentId)=>{
  setBusy(true);setError('');
  try{
   const attachment=await saveInvoiceAttachment(file,documentId);
   setSelected(old=>old&&old.id===documentId?Object.assign({},old,{attachmentUploadStatus:'',attachmentUploadError:'',attachments:Object.assign({},old.attachments||{},{[attachment.id]:attachment})}):old);
   setNotice('تم رفع المرفق وربطه بالفاتورة بنجاح.');
   await refresh();
   setSelected(old=>old&&old.id===documentId?Object.assign({},old,{attachmentUploadStatus:'',attachmentUploadError:'',attachments:Object.assign({},old.attachments||{},{[attachment.id]:attachment})}):old);
  }catch(e){
   const message=e.message||String(e);
   await api('', 'POST',{action:'setAttachmentUploadStatus',documentId,status:'pending',fileName:file&&file.name||'',error:message}).catch(()=>null);
   setSelected(old=>old&&old.id===documentId?Object.assign({},old,{attachmentUploadStatus:'pending',attachmentFileName:file&&file.name||old.attachmentFileName||'',attachmentUploadError:message}):old);
   setError('الفاتورة ما زالت موجودة في قائمة المراجعة، لكن تعذر رفع المرفق: '+message);
  }finally{setBusy(false);}
 };
 const retryCashReviewAttachment=async(files,documentId)=>{
  const selectedFiles=Array.isArray(files)?files:[files];
  if(!selectedFiles.length)return;
  setBusy(true);setError('');
  try{
   const uploadedAttachments=[];
   for(const file of selectedFiles){
    const result=await upload(file,documentId),attachment=result.attachment||result;
    await api('', 'POST',{action:'addAttachment',documentId,attachment});
    uploadedAttachments.push(attachment);
   }
   setSelected(old=>old&&old.id===documentId?Object.assign({},old,{attachments:Object.assign({},old.attachments||{},...uploadedAttachments.map(item=>({[item.id]:item})))}):old);
   setNotice('تم رفع '+uploadedAttachments.length+' مرفق وربطها بسند الخزينة.');
   await refreshReviewQueue(true);
   setSelected(old=>old&&old.id===documentId?Object.assign({},old,{attachments:Object.assign({},old.attachments||{},...uploadedAttachments.map(item=>({[item.id]:item})))}):old);
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const refresh=async(options)=>{
  const initialOnly=Boolean(options&&options.initialOnly),silent=Boolean(options&&options.silent),keepBusy=Boolean(options&&options.keepBusy);
  if(!keepBusy)setBusy(true);
  if(!silent)setError('');
  try{
   const b=await api('?resource=bootstrap');
   const [r,d,j]=await Promise.all([
    !initialOnly&&canFinance('review','view')?api('?resource=review'):Promise.resolve({items:{}}),
    !initialOnly&&(['invoices','journal','cash','bank'].some(area=>canFinance(area,'view'))||(tab==='settlement'&&canFinance('partyStatements','view'))||((tab==='accountReview'||tab==='smartClosingReview'||tab==='review')&&canFinance('reports','view')))?api('?resource=documents'):Promise.resolve({items:{}}),
    !initialOnly&&(canFinance('journal','view')||(tab==='settlement'&&canFinance('partyStatements','view'))||((tab==='accountReview'||tab==='smartClosingReview'||tab==='review')&&canFinance('reports','view')))?api('?resource=journals').catch(()=>({items:{}})):Promise.resolve({items:{}})
   ]);
   setMaster(previous=>Object.assign({chartOfAccounts:{},costCenters:{},items:{},itemGroups:{},warehouses:{},bankAccounts:{},taxCodes:{},parties:{},financingParties:{},securityDepositParties:{},employeeAdvances:{},employeeCustodies:{},settings:{},inventory:{balances:{},movements:{}}},previous,b,{inventory:Object.assign({},previous.inventory||{},{balances:previous.inventory&&previous.inventory.balances||{},movements:previous.inventory&&previous.inventory.movements||{}})}));
   setSettlementAllocations(rows(b.settlementAllocations||{}));
   const partyRows=rows(b.parties||{});
   setClients(partyRows.filter(item=>item.partyType==='customer'));
   setVendors(partyRows.filter(item=>item.partyType==='vendor'));
   const configuredStartMonth=b.settings&&b.settings.accountingStartMonth||'';
   setAccountingStartMonth(configuredStartMonth);
   setOpeningBalanceDate(previous=>previous||openingBalanceDefaultDate(configuredStartMonth));
   if(!initialOnly){
    setReview(rows(r.items).filter(item=>['pending_review','duplicate_review'].includes(item.status)).sort((a,b)=>n(b.createdAt)-n(a.createdAt)));
    setDocuments(rows(d.items).sort((a,b)=>n(b.createdAt)-n(a.createdAt)));
    setJournalRecords(rows(j.items).sort((a,b)=>n(b.postedAt||b.createdAt)-n(a.postedAt||a.createdAt)));
   }
   if((tab==='inventory'||tab==='inventoryMovements'||(tab==='reports'&&report==='balance'))&&canFinance('inventory','view'))await loadInventoryMovements();
   return true;
  }catch(e){if(!silent)setError(e.message||String(e));return false;}
  finally{if(!keepBusy)setBusy(false);}
 };
  const loadDueCollections=async(silent)=>{
   if(!canFinance("accounts","view"))return [];
   setDueCollectionsLoading(true);
   try{const result=await api("?resource=dueCollections");const items=rows(result.items);setDueCollectionItems(items);return items;}
   catch(error){if(!silent)setError(error.message||String(error));return [];}
   finally{setDueCollectionsLoading(false);}
  };
  React.useEffect(()=>{
   const ownerUid=String(currentUser&&currentUser.uid||"");
   if(tab!=="openingBalances"||!ownerUid||openingBalanceDraftLoadedFor.current===ownerUid||!canFinance("journal","view"))return;
   openingBalanceDraftLoadedFor.current=ownerUid;
   let active=true;
   setOpeningBalanceDraftLoading(true);
   api("?resource=openingBalancesDraft").then(result=>{
    if(!active||!result||!result.draft)return;
    const draft=result.draft;
    setOpeningBalanceDate(previous=>String(draft.date||"")||previous||"");
    setOpeningBalanceValues(draft.values&&typeof draft.values==="object"?draft.values:{});
    setOpeningBalanceDetails(draft.details&&typeof draft.details==="object"?draft.details:{});
    setOpeningInventoryLines(Array.isArray(draft.inventoryLines)?draft.inventoryLines:[]);
    setOpeningBalanceDraftSavedAt(Number(draft.updatedAt)||0);
    setNotice("تم استرجاع آخر مسودة للأرصدة الافتتاحية المحفوظة على حسابك.");
   }).catch(error=>{if(active)setError(error.message||String(error));})
   .finally(()=>{if(active)setOpeningBalanceDraftLoading(false);});
   return()=>{active=false;};
  },[tab,currentUser&&currentUser.uid]);
  React.useEffect(()=>{if(tab==="dueCollections"&&canFinance("accounts","view"))void loadDueCollections(true);},[tab,currentUser&&currentUser.uid]);
  const loadLegacyImportDocuments=async()=>{
  const request=++legacyImportDocumentsRequestRef.current;
  setLegacyImportDocumentsLoading(true);
  setLegacyImportDocumentsLoaded(false);
  try{
   const result=await api('?resource=documents');
   if(request!==legacyImportDocumentsRequestRef.current)return null;
   const list=rows(result.items).sort((a,b)=>n(b.createdAt)-n(a.createdAt));
   setDocuments(list);
   setLegacyImportDocumentsLoaded(true);
   return list;
  }catch(error){
   if(request===legacyImportDocumentsRequestRef.current){
    setLegacyImportDocumentsLoaded(false);
    setError(error.message||String(error));
   }
   return null;
  }finally{
   if(request===legacyImportDocumentsRequestRef.current)setLegacyImportDocumentsLoading(false);
  }
 };
 React.useEffect(()=>{
  if(tab!=='legacyImport'||!currentUser||currentUser.role!=='admin')return;
  let active=true;
  const sync=()=>{if(active&&(!document||document.visibilityState!=='hidden'))void loadLegacyImportDocuments();};
  void loadLegacyImportDocuments();
  const onVisibility=()=>{if(document.visibilityState==='visible')sync();};
  document.addEventListener('visibilitychange',onVisibility);
  return()=>{
   active=false;
   legacyImportDocumentsRequestRef.current+=1;
   document.removeEventListener('visibilitychange',onVisibility);
  };
 },[tab,currentUser&&currentUser.uid]);
 const loadInventoryMovements=async()=>{
  try{
   const result=await api('?resource=inventory');
   const inventory=result&&result.items&&typeof result.items==='object'?result.items:{};
   setMaster(previous=>Object.assign({},previous,{inventory:Object.assign({},previous.inventory||{},{...inventory,balances:inventory.balances||previous.inventory&&previous.inventory.balances||{},movements:inventory.movements||{}})}));
   const source=inventory.movements||{};
   const list=Object.entries(source).filter(([,movement])=>movement&&typeof movement==='object').map(([key,movement])=>Object.assign({id:movement.id||key},movement));
   list.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||n(b.createdAt)-n(a.createdAt));
   setInventoryMovements(list);
   setInventoryMovementsLoaded(true);
  }catch(error){setError(error.message||String(error));}
 };
 const loadInventoryReconciliation=async()=>{
  setInventoryReconciliationLoading(true);setError("");setNotice("");
  try{
   const result=await api('?resource=inventoryReconciliation');
   const report=result&&result.report||null;
   setInventoryReconciliation(report);
   setNotice(report&&report.issues&&report.issues.length
    ?"اكتمل الفحص. توجد فروق تحتاج إلى مراجعة؛ لم يتم تغيير أي رصيد أو قيد."
    :"اكتمل فحص المطابقة. لا توجد فروق جوهرية بين الأرصدة والحركات وحساب المخزون 1300.");
  }catch(error){setError(error.message||String(error));}
  finally{setInventoryReconciliationLoading(false);}
 };
 React.useEffect(()=>{if((tab==='inventory'||tab==='inventoryMovements'||(tab==='reports'&&report==='balance'))&&canFinance('inventory','view'))void loadInventoryMovements();},[tab,report,currentUser&&currentUser.uid]);
 const repairUnpostedStockIssueMovements=async journalId=>{
  if(!journalId||busy)return;
  if(!window.confirm("سيتم استبعاد حركات قيد الصرف غير المرحّل واستعادة أرصدة الأصناف إلى لقطات ما قبل الصرف المحفوظة. لن يتم تعديل القيد أو حساب 1300. هل تريد المتابعة؟"))return;
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"repairUnpostedStockIssueMovements",id:journalId});
   await loadInventoryMovements();
   await loadInventoryReconciliation();
   setNotice(result&&result.repaired
    ?"تمت معالجة "+String(result.restoredItems||0)+" صنفًا وإلغاء آثار حركات قيد الصرف غير المرحّل. عدد الأصناف التي اكتُشف بها خصم مزدوج سابقًا: "+String(result.legacyDoubleAppliedItems||0)+". أعد فحص المطابقة."
    :(result&&result.message)||"لا توجد حركات صرف نشطة تحتاج إلى استعادة.");
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
  const repairUnpostedStockIssueSnapshotAfterSourceUnposts=async journalId=>{
  if(!journalId||busy)return;
  if(!window.confirm("سيتم تعديل أرصدة الأصناف فقط لاستبعاد آثار حركات مخزون سابقة أُلغي مصدرها بعد حفظ لقطة أمر الصرف. لن يتم إعادة تفعيل الحركات، ولن يتغير أي قيد أو حساب 1300. إذا ظهرت حركة أحدث أو لم تتطابق الأرصدة مع الحالات المعروفة فسيرفض النظام العملية دون تعديل. هل تريد المتابعة؟"))return;
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"repairUnpostedStockIssueSnapshotAfterSourceUnposts",id:journalId});
   await loadInventoryMovements();
   await loadInventoryReconciliation();
   setNotice(result&&result.repaired
    ?"تمت مزامنة "+String(result.correctedItems||0)+" صنفًا. تم استبعاد "+String(result.cancelledSourceMovementCount||0)+" حركة مصدر ملغاة بقيمة "+fmt(result.removedSourceValue)+" جنيه من أرصدة المخزون. لم يتم تعديل حساب 1300 أو القيود."
    :(result&&result.message)||"لا توجد حركات مصدر ملغاة بعد لقطة الصرف تحتاج إلى مزامنة.");
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const repairReversedInventoryAdjustmentMovement=async movementId=>{
  if(!movementId||busy)return;
  if(!window.confirm("سيتم ربط حركة التسوية بالقيد العكسي المرحّل واستبعاد الحركة الأصلية من رصيد المخزن، مع إعادة احتساب رصيد الصنف من الحركات النشطة. لن يتم تعديل القيد أو حساب 1300. هل تريد المتابعة؟"))return;
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"repairReversedInventoryAdjustmentMovement",movementId});
   await loadInventoryMovements();
   await loadInventoryReconciliation();
   setNotice(result&&result.repaired
    ?"تمت مزامنة حركة المخزون مع القيد العكسي. تم تحديث رصيد "+String(result.itemCode||"الصنف")+" بقيمة "+fmt(result.stockDelta)+" جنيه دون تعديل القيد أو حساب 1300."
    :(result&&result.message)||"لا يوجد تعديل مطلوب؛ حركة المخزون متزامنة بالفعل.");
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const refreshReviewQueue=async(silent)=>{
  try{
   const result=await api('?resource=review');
   const list=rows(result.items).filter(item=>['pending_review','duplicate_review'].includes(item.status)).sort((a,b)=>n(b.createdAt)-n(a.createdAt));
   setReview(list);
   return list;
  }catch(error){if(!silent)setError(error.message||String(error));return null;}
 };
 const runIntegrityAudit=async()=>{
  if(!canFinance("journal","view")){setError("يلزم صلاحية عرض القيود لتشغيل الفحص الشامل.");return;}
  setIntegrityAuditBusy(true);setError("");setNotice("");
  try{
   const periodQuery="?resource=periods&from="+encodeURIComponent(period.from)+"&to="+encodeURIComponent(period.to);
   const [journalResult,documentResult,periodResult,decisionResult]=await Promise.all([
    api("?resource=journals"),
    api("?resource=documents"),
    api(periodQuery).catch(()=>null),
    canFinance('reports','view')?api("?resource=accountReviewFindingDecisions").catch(()=>({items:{}})):Promise.resolve({items:{}})
   ]);
   const posted=rows(journalResult.items).filter(item=>item&&item.status==="posted");
   const refreshedDocuments=rows(documentResult.items);
   const collectPostedPeriodEntries=source=>Object.values(source||{}).flatMap(monthEntries=>Object.values(monthEntries||{})).filter(item=>item&&item.status==="posted");
   const auditPeriodJournals=periodResult?collectPostedPeriodEntries(periodResult.entries):periodJournals;
   const auditBalanceJournals=periodResult?collectPostedPeriodEntries(periodResult.balanceEntries||periodResult.entries):balanceJournals;
   const auditBalanceFlat=flattenJournals(auditBalanceJournals);
   if(periodResult){setPeriodJournals(auditPeriodJournals);setBalanceJournals(auditBalanceJournals);}
   setJournalRecords(posted.slice().sort((a,b)=>n(b.postedAt||b.createdAt)-n(a.postedAt||a.createdAt)));
   setDocuments(refreshedDocuments);
   const journalMap=new Map();
   [...posted,...refreshedDocuments.filter(item=>item&&item.type==="journal"),...review.filter(item=>item&&item.type==="journal")].forEach(item=>{if(item&&item.id)journalMap.set(String(item.id),item);});
   const sourceMap=new Map(refreshedDocuments.map(item=>[String(item.id),item]));
   const accountMap=new Map(accounts.map(item=>[String(item.code),item]));
   const financierMap=new Map(registeredFinancingParties.filter(item=>item&&item.active!==false).map(item=>[String(item.code||item.id),item]));
   const vendorMap=new Map(allVendors.map(item=>[String(item.code||item.id),item]));
   const customerMap=new Map(allClients.map(item=>[String(item.code||item.id),item]));
   const taxCodes=rows(master.taxCodes),centersMap=new Map(centers.map(item=>[String(item.code),item]));
   const findings=[];
   const pushFinding=(severity,category,reason,details={})=>{
    const suggestedChanges=[];
    if(details.lineNo&&details.expectedAccountCode&&String(details.accountCode||"")!==String(details.expectedAccountCode)){
     suggestedChanges.push({lineNo:Number(details.lineNo),key:"accountCode",value:String(details.expectedAccountCode),currentValue:String(details.accountCode||"")});
    }
    if(details.lineNo&&details.expectedPartyId&&details.expectedPartyType){
     suggestedChanges.push({lineNo:Number(details.lineNo),key:"party",value:String(details.expectedPartyId),partyType:String(details.expectedPartyType),currentValue:String(details.partyId||"")});
    }
    const recommendation=suggestedChanges.length?{
     changes:suggestedChanges,
     summary:suggestedChanges.map(change=>change.key==="accountCode"?"تغيير حساب السطر "+change.lineNo+" من "+(change.currentValue||"بدون حساب")+" إلى "+change.value:"ربط الطرف التحليلي في السطر "+change.lineNo+" بالكود "+change.value+" ("+analyticPartyLabel(change.partyType)+")").join("؛ ")
    }:
    category==="جهة تمويل غير مسجلة"&&details.statedFinancierName?{
     changes:[],
     createFinancierName:String(details.statedFinancierName),
     summary:"إضافة جهة تمويل مستقلة باسم «"+String(details.statedFinancierName)+"» إلى دليل جهات التمويل ثم اختيارها على حساب 2150. لا يتم استخدام مورد بديل."
    }:
    category==="تصنيف الحساب الرئيسي"&&details.expectedAccountType?{
     changes:[],
     accountMaster:{code:String(details.accountCode||''),type:String(details.expectedAccountType),nature:String(details.expectedAccountNature||''),subledgerType:String(details.expectedSubledgerType||''),isGroup:false,active:true},
     summary:"تعديل إعدادات الحساب "+String(details.accountCode||'')+" في دليل الحسابات لتتوافق مع طبيعته: النوع "+String(details.expectedAccountType)+"، الطبيعة "+String(details.expectedAccountNature||'غير محددة')+(details.expectedSubledgerType?"، الأستاذ المساعد "+analyticPartyLabel(details.expectedSubledgerType):"")+"."
    }:{
     changes:[],
     summary:"يلزم فحص مستند المصدر أو دليل الحسابات قبل تحديد التعديل؛ لم تتوافر بيانات كافية لاقتراح تغيير آلي آمن."
    };
    findings.push({id:[severity,category,details.journalId||"",details.lineNo||"",details.accountCode||"",findings.length].join("|"),severity,category,reason,recommendation,...details});
   };
   const requiredTypeForAccount=(account,line)=>account&&(account.subledgerType||({"1210":"customer","1240":"vendor","1220":"employeeCustody","1230":"employeeAdvance","2130":"customer","281":"vendor","2150":"financingParty","3201":"partnerCurrentAccount","3202":"partnerCurrentAccount"}[String(account.code)]))||"";
   for(const journal of journalMap.values()){
    if(!journal||!Array.isArray(journal.lines))continue;
    const isPosted=journal.status==="posted",lines=journal.lines;
    if(lines.length<2)pushFinding("error","سلامة القيد","القيد يحتوي على أقل من سطرين.",{journalId:journal.id,journalNumber:journal.number,status:journal.status});
    let debit=0,credit=0;
    const sourceInvoice=sourceMap.get(String(journal.sourceId||""));
    const invoicePrimaryVatOverride=sourceInvoice&&sourceInvoice.journalLineOverrides&&sourceInvoice.journalLineOverrides.primaryVat;
    const invoiceTaxAccountAllowed=(taxCodeValue,lineAccountCode)=>{
     if(!sourceInvoice||sourceInvoice.type!=="invoice"||!taxCodeValue)return false;
     const primaryAllowed=String(sourceInvoice.taxCode||"")===String(taxCodeValue)&&invoicePrimaryVatOverride&&String(invoicePrimaryVatOverride.accountCode||"")===String(lineAccountCode||"");
     const extraAllowed=(Array.isArray(sourceInvoice.otherTaxes)?sourceInvoice.otherTaxes:[]).some((tax,taxIndex)=>{
      const override=sourceInvoice.journalLineOverrides&&sourceInvoice.journalLineOverrides["otherTax:"+taxIndex];
      const selectedCode=String(override&&override.accountCode||tax.accountCode||"");
      return String(tax.taxCode||"")===String(taxCodeValue)&&selectedCode===String(lineAccountCode||"");
     });
     return Boolean(primaryAllowed||extraAllowed);
    };
    lines.forEach((line,index)=>{
     const lineNo=index+1,code=String(line.accountCode||""),account=accountMap.get(code),d=Number(line.debit||0),c=Number(line.credit||0);
     debit+=Number.isFinite(d)?d:0;credit+=Number.isFinite(c)?c:0;
     const base={journalId:journal.id,journalNumber:journal.number,status:journal.status,lineNo,accountCode:code,amount:Number.isFinite(d)&&Number.isFinite(c)?Math.max(Math.abs(d),Math.abs(c)):0};
     if(!account)pushFinding("error","توجيه الحساب","السطر "+lineNo+" موجه إلى كود حساب غير موجود في دليل الحسابات: "+(code||"بدون كود")+".",base);
     else if(account.active===false||account.isGroup)pushFinding("error","قابلية الترحيل","السطر "+lineNo+" يستخدم حسابًا "+(account.active===false?"موقوفًا":"تجميعيًا لا يقبل الترحيل")+".",base);
     if(!Number.isFinite(d)||!Number.isFinite(c)||d<0||c<0||((d>0)===(c>0)))pushFinding("error","صحة سطر القيد","السطر "+lineNo+" يجب أن يحتوي مبلغًا صالحًا في جانب واحد فقط (مدين أو دائن) دون قيم سالبة.",base);
     if(line.costCenterId&&!centersMap.has(String(line.costCenterId)))pushFinding("error","مركز التكلفة","مركز التكلفة "+line.costCenterId+" غير موجود بدليل مراكز التكلفة.",base);
     const requiredType=requiredTypeForAccount(account,line);
     if(requiredType){
      if(!line.partyId)pushFinding("error","الطرف التحليلي","الحساب "+code+" يتطلب طرفًا تحليليًا من نوع "+analyticPartyLabel(requiredType)+" ولم يتم اختياره.",{...base,expectedPartyType:requiredType});
      else if(line.partyType&&String(line.partyType)!==requiredType)pushFinding("error","نوع الطرف التحليلي","الحساب "+code+" يتطلب "+analyticPartyLabel(requiredType)+" بينما القيد مخزن على نوع "+analyticPartyLabel(String(line.partyType))+".",{...base,partyId:String(line.partyId),expectedPartyType:requiredType,actualPartyType:String(line.partyType)});
      if(requiredType==="financingParty"){
       const statedFinancierName=extractFinancingPartyName([line.description,journal.description,journal.reference].join(" "));
       const matchedFinancier=statedFinancierName?matchFinancingPartyFromText(statedFinancierName):null;
       if(line.partyId&&!financierMap.has(String(line.partyId))){
        const isVendor=vendorMap.has(String(line.partyId));
        pushFinding("error","جهة التمويل",isVendor?"تم ربط حساب التمويل 2150 بمورد ("+partyName(vendorMap.get(String(line.partyId)))+")، والمورد ليس جهة تمويل. أنشئ جهة تمويل مستقلة ثم أعد ربط القيد.":"جهة التمويل "+line.partyId+" غير مسجلة في دليل جهات التمويل المستقل.",{...base,partyId:String(line.partyId),expectedPartyType:"financingParty"});
       }
       if(statedFinancierName&&!matchedFinancier){
        pushFinding("error","جهة تمويل غير مسجلة","بيان القيد يذكر الممول («"+statedFinancierName+"») لكنه غير موجود في دليل جهات التمويل؛ أضف الممول إلى الدليل المستقل ثم اربط القيد به.",{...base,partyId:String(line.partyId||""),statedFinancierName,expectedPartyType:"financingParty"});
       }else if(statedFinancierName&&matchedFinancier&&!line.partyId){
        pushFinding("error","غياب الطرف التحليلي للممول","الممول المذكور في البيان («"+statedFinancierName+"») موجود في دليل جهات التمويل بالكود "+String(matchedFinancier.code||matchedFinancier.id)+"، لكن سطر 2150 لا يحمل هذا الطرف التحليلي.",{...base,statedFinancierName,expectedPartyId:String(matchedFinancier.code||matchedFinancier.id),expectedPartyType:"financingParty"});
       }else if(statedFinancierName&&matchedFinancier&&String(matchedFinancier.code||matchedFinancier.id)!==String(line.partyId||"")){
        pushFinding("error","اختلاف الممول مع البيان","بيان القيد يذكر الممول («"+statedFinancierName+"») وكوده "+String(matchedFinancier.code||matchedFinancier.id)+"، بينما حساب 2150 مربوط بالممول الآخر ذي الكود "+String(line.partyId||"بدون كود")+"؛ صحح الطرف التحليلي ليتطابق مع البيان.",{...base,partyId:String(line.partyId||""),statedFinancierName,expectedPartyId:String(matchedFinancier.code||matchedFinancier.id),expectedPartyType:"financingParty"});
       }
      }
      if(line.partyId&&requiredType==="vendor"&&!vendorMap.has(String(line.partyId)))pushFinding("error","تحليل المورد","كود الطرف "+line.partyId+" غير موجود في دليل الموردين.",{...base,partyId:String(line.partyId),expectedPartyType:"vendor"});
      if(line.partyId&&requiredType==="customer"&&!customerMap.has(String(line.partyId)))pushFinding("error","تحليل العميل","كود الطرف "+line.partyId+" غير موجود في دليل العملاء.",{...base,partyId:String(line.partyId),expectedPartyType:"customer"});
     }
     if(line.taxCode){
      const taxCode=taxCodes.find(item=>String(item.code)===String(line.taxCode));
      if(!taxCode)pushFinding("warning","كود الضريبة","السطر مرتبط بكود ضريبي غير موجود: "+line.taxCode+".",{...base,taxCode:String(line.taxCode)});
      else{
       const expectedAccount=taxCode.taxType==="vat_input"?"1410":taxCode.taxType==="vat_output"?"2110":["withholding","addition"].includes(taxCode.taxType)?"2120":"";
       if(expectedAccount&&code!==expectedAccount&&!invoiceTaxAccountAllowed(line.taxCode,code))pushFinding("error","توجيه الضريبة","الكود الضريبي "+taxCode.code+" نوعه "+taxCode.taxType+" ويجب أن يوجّه إلى الحساب "+expectedAccount+" أو الحساب المعتمد صراحةً على مستند الفاتورة ("+code+").",{...base,taxCode:taxCode.code,expectedAccountCode:expectedAccount});
       const configured=String(taxCode.accountCode||taxCode.glAccountCode||taxCode.accountingAccountCode||"");
       if(configured&&expectedAccount&&configured!==expectedAccount&&!invoiceTaxAccountAllowed(line.taxCode,code))pushFinding("error","إعدادات الأكواد الضريبية","الكود "+taxCode.code+" مربوط في الإعدادات بالحساب "+configured+" بينما الحساب المعتمد لهذا النوع هو "+expectedAccount+".",{...base,taxCode:taxCode.code,expectedAccountCode:expectedAccount,actualAccountCode:configured});
      }
     }
     const taxType=String(line.taxType||"");
     const expectedTaxAccount=taxType==="vat_input"?"1410":taxType==="vat_output"?"2110":["withholding","addition","withholding_addition"].includes(taxType)?"2120":"";
     if(expectedTaxAccount&&code!==expectedTaxAccount&&!invoiceTaxAccountAllowed(line.taxCode))pushFinding("error","توجيه الضريبة","نوع الضريبة "+taxType+" موجه إلى الحساب "+code+" بدلًا من الحساب الافتراضي "+expectedTaxAccount+" أو الحساب المعتمد صراحةً في مستند الفاتورة.",{...base,expectedAccountCode:expectedTaxAccount});
    });
    const difference=debit-credit;
    if(Math.abs(Math.round(difference*100))>0)pushFinding("error","عدم اتزان القيد","إجمالي المدين "+debit.toFixed(4)+" مقابل إجمالي الدائن "+credit.toFixed(4)+"، والفرق "+difference.toFixed(4)+" جنيه.",{journalId:journal.id,journalNumber:journal.number,status:journal.status,difference,amount:Math.abs(difference)});
    const source=sourceInvoice;
    if(source&&source.type==="invoice"){
     const purchase=source.invoiceType==="purchase",controlCode=purchase?"281":"1210",controlType=purchase?"vendor":"customer";
     const controlLine=lines.find(line=>String(line.accountCode)===controlCode);
     if(!controlLine)pushFinding("error","منطق ترحيل الفاتورة","فاتورة "+(purchase?"المشتريات":"المبيعات")+" مرتبطة بالقيد "+(journal.number||journal.id)+" دون توجيه حساب "+controlCode+" للطرف "+(source.partyName||source.partyId||"المسجل في الفاتورة")+".",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:controlCode});
     else if(source.partyId&&String(controlLine.partyId||"")!==String(source.partyId))pushFinding("error","ربط مستند بالطرف","كود الطرف في الفاتورة ("+source.partyId+") لا يطابق كود الطرف في حساب "+controlCode+" بالقيد ("+(controlLine.partyId||"فارغ")+").",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:controlCode,partyId:String(controlLine.partyId||"")});
     const taxAmount=Number(source.totals&&source.totals.vat!=null?source.totals.vat:source.taxAmount||0);
     const primaryVatDeleted=Boolean(invoicePrimaryVatOverride&&invoicePrimaryVatOverride.deleted===true);
     const taxCode=String(invoicePrimaryVatOverride&&invoicePrimaryVatOverride.accountCode|| (purchase?"1410":"2110")),vatSide=purchase?"debit":"credit";
     const actualVatAmount=primaryVatDeleted?0:lines.filter(line=>String(line.accountCode)===taxCode).reduce((sum,line)=>sum+Number(line[vatSide]||0),0);
     if(!primaryVatDeleted&&Math.abs(Math.round((actualVatAmount-taxAmount)*100))>0)pushFinding("error","مطابقة قيمة ضريبة الفاتورة","ضريبة الفاتورة المصدر "+taxAmount.toFixed(2)+" جنيه، بينما الحركة على الحساب المعتمد "+taxCode+" في القيد "+actualVatAmount.toFixed(2)+" جنيه؛ الفرق "+(actualVatAmount-taxAmount).toFixed(2)+" جنيه.",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:taxCode,amount:Math.abs(actualVatAmount-taxAmount)});
     const withholdingTaxes=(Array.isArray(source.otherTaxes)?source.otherTaxes:[]).map((tax,index)=>({tax,index})).filter(({tax})=>{
      const configured=taxCodes.find(item=>String(item.code)===String(tax.taxCode||""));
      return configured&&["withholding","addition"].includes(String(configured.taxType||""));
     });
     const withholdingAccountCodes=new Set(withholdingTaxes.map(({tax,index})=>{const override=source.journalLineOverrides&&source.journalLineOverrides["otherTax:"+index];return String(override&&override.accountCode||tax.accountCode||"2120");}));
     const expectedWithholding=withholdingTaxes.reduce((sum,{tax})=>{
      const fixed=tax.amount!==""&&tax.amount!==null&&tax.amount!==undefined;
      return sum+(fixed?Number(tax.amount||0):Number(source.totals&&source.totals.net||source.total||0)*Number(tax.rate||0)/100);
     },0);
     const withholdingSide=purchase?"debit":"credit";
     const withholdingLines=lines.filter(line=>withholdingAccountCodes.has(String(line.accountCode))); 
     const actualWithholding=withholdingLines.reduce((sum,line)=>sum+Number(line[withholdingSide]||0),0);
     if(expectedWithholding>0.005&&Math.abs(Math.round((actualWithholding-expectedWithholding)*100))>0)pushFinding("error","مطابقة ضريبة الخصم والإضافة","المستند يحدد ضريبة/خصمًا على حساب 2120 بقيمة "+expectedWithholding.toFixed(2)+" جنيه، بينما القيد سجل "+actualWithholding.toFixed(2)+" جنيه؛ الفرق "+(actualWithholding-expectedWithholding).toFixed(2)+" جنيه.",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:"2120",amount:Math.abs(actualWithholding-expectedWithholding)});
     withholdingLines.filter(line=>String(line.accountCode)==="2120").forEach((line,index)=>{
      if(!expectedWithholding&&!line.taxCode&&!line.taxType)return;
      const expectedType=controlType,expectedId=String(source.partyId||"");
      if(!line.partyId||String(line.partyId)!==expectedId||String(line.partyType||"")!==expectedType)pushFinding("error","اختلاف طرف ضريبة الخصم","سطر ضريبة الخصم/الإضافة على 2120 يجب أن يحمل نفس "+(purchase?"المورد":"العميل")+" الموجود بالفاتورة ("+expectedType+" / "+expectedId+")، بينما السطر يحمل ("+String(line.partyType||"بدون نوع") +" / "+String(line.partyId||"بدون كود")+").",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,lineNo:lines.indexOf(line)+1,accountCode:"2120",partyId:String(line.partyId||""),expectedPartyType:expectedType});
     });
    }
    if(source&&source.type==="cash"){
     const movement=String(source.movementType||"");
     if(movement==="supplier_payment"&&!lines.some(line=>String(line.accountCode)==="281"&&String(line.partyId||"")===String(source.partyId||"")))pushFinding("error","توجيه سداد المورد","سند سداد المورد لا يحتوي على حساب المورد 281 مرتبطًا بنفس كود المورد في السند.",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:"281",partyId:String(source.partyId||"")});
     if(movement==="customer_receipt"&&!lines.some(line=>String(line.accountCode)==="1210"&&String(line.partyId||"")===String(source.partyId||"")))pushFinding("error","توجيه تحصيل العميل","سند تحصيل العميل لا يحتوي على حساب العملاء 1210 مرتبطًا بنفس كود العميل في السند.",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:"1210",partyId:String(source.partyId||"")});
     if(movement==="tax_payment"){
      const taxAccount=String(source.taxAccountCode||"2110"),taxDebit=lines.filter(line=>String(line.accountCode)===taxAccount).reduce((sum,line)=>sum+Number(line.debit||0),0);
      const cashCredit=lines.filter(line=>String(line.accountCode)===String(source.cashAccountCode||"1110")).reduce((sum,line)=>sum+Number(line.credit||0),0);
      if(!lines.some(line=>String(line.accountCode)===taxAccount))pushFinding("error","سداد الضريبة","سند السداد لا يتضمن حساب الالتزام الضريبي المحدد ("+taxAccount+").",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:taxAccount});
      if(Math.abs(Math.round((taxDebit-Number(source.amount||0))*100))>0||Math.abs(Math.round((cashCredit-Number(source.amount||0))*100))>0)pushFinding("error","مطابقة مبلغ السداد الضريبي","قيمة سند السداد "+Number(source.amount||0).toFixed(2)+" جنيه، بينما المدين على "+taxAccount+" = "+taxDebit.toFixed(2)+" والدائن على حساب الخزينة/البنك = "+cashCredit.toFixed(2)+".",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:taxAccount,amount:Math.max(Math.abs(taxDebit-Number(source.amount||0)),Math.abs(cashCredit-Number(source.amount||0)))});
     }
     if(movement==="vat_refund"){
      const vatCredit=lines.filter(line=>String(line.accountCode)==="1410").reduce((sum,line)=>sum+Number(line.credit||0),0),cashDebit=lines.filter(line=>String(line.accountCode)===String(source.cashAccountCode||"1110")).reduce((sum,line)=>sum+Number(line.debit||0),0);
      if(Math.abs(Math.round((vatCredit-Number(source.amount||0))*100))>0||Math.abs(Math.round((cashDebit-Number(source.amount||0))*100))>0)pushFinding("error","مطابقة استرداد القيمة المضافة","قيمة الاسترداد "+Number(source.amount||0).toFixed(2)+" جنيه، بينما تخفيض حساب 1410 = "+vatCredit.toFixed(2)+" والمدين على الخزينة/البنك = "+cashDebit.toFixed(2)+".",{journalId:journal.id,journalNumber:journal.number,documentId:source.id,accountCode:"1410",amount:Math.max(Math.abs(vatCredit-Number(source.amount||0)),Math.abs(cashDebit-Number(source.amount||0)))});
     }
    }
    const controlParties=Array.from(new Map(lines.filter(line=>["vendor","customer"].includes(String(line.partyType||""))&&line.partyId).map(line=>[String(line.partyType)+"|"+String(line.partyId),{type:String(line.partyType),id:String(line.partyId)}])).values());
    const expectedWithholdingParty=source&&source.type==="invoice"&&source.partyId
     ?{type:source.invoiceType==="purchase"?"vendor":"customer",id:String(source.partyId)}
     :controlParties.length===1?controlParties[0]:null;
    lines.forEach((line,index)=>{
     if(String(line.accountCode)!=="2120")return;
     const taxCode=taxCodes.find(item=>String(item.code)===String(line.taxCode));
     const isWithholding=String(line.taxType||"")==="withholding"||String(line.taxType||"")==="addition"||Boolean(taxCode&&["withholding","addition"].includes(String(taxCode.taxType)))||/خصم|استقطاع|اضافة|إضافة|withhold|addition/i.test(String(line.description||""));
     if(!isWithholding)return;
     const details={journalId:journal.id,journalNumber:journal.number,status:journal.status,lineNo:index+1,accountCode:"2120",partyId:String(line.partyId||"")};
     if(!line.partyId||!["vendor","customer"].includes(String(line.partyType||"")))pushFinding("error","تحليل ضريبة الخصم والإضافة","سطر الخصم/الإضافة على 2120 لا يحمل موردًا أو عميلًا تحليليًا؛ يجب ربطه بالطرف الذي نشأت عنه الضريبة.",details);
     else{
      const withholdingPartyType=String(line.partyType||"");
      const counterpartAccountCode=withholdingPartyType==="vendor"?"281":withholdingPartyType==="customer"?"1210":"";
      const counterpartPartyIds=new Set(lines.filter(candidate=>counterpartAccountCode&&String(candidate.accountCode)===counterpartAccountCode&&String(candidate.partyType||"")===withholdingPartyType&&String(candidate.partyId||"").trim()).map(candidate=>String(candidate.partyId)));
      const inferredCounterpart=counterpartPartyIds.size===1?{type:withholdingPartyType,id:Array.from(counterpartPartyIds)[0]}:null;
      const expectedPartyForLine=expectedWithholdingParty||inferredCounterpart||(counterpartPartyIds.size===0&&controlParties.length===1?controlParties[0]:null);
      if(expectedPartyForLine&&(withholdingPartyType!==expectedPartyForLine.type||String(line.partyId)!==expectedPartyForLine.id)){
       const expectedAccount=withholdingPartyType==="vendor"?"حساب المورد 281":withholdingPartyType==="customer"?"حساب العميل 1210":"الحساب الرقابي";
       pushFinding("error","اختلاف طرف ضريبة الخصم","سطر ضريبة الخصم/الإضافة على 2120 يجب أن يرتبط بنفس الطرف الموجود في "+expectedAccount+" ("+expectedPartyForLine.type+" / "+expectedPartyForLine.id+")، بينما سطر الضريبة مرتبط بـ ("+withholdingPartyType+" / "+String(line.partyId)+").",{...details,expectedPartyType:expectedPartyForLine.type,expectedPartyId:expectedPartyForLine.id,expectedAccountCode:counterpartAccountCode||undefined});
      }else if(counterpartPartyIds.size>1&&!counterpartPartyIds.has(String(line.partyId))){
       pushFinding("error","اختلاف طرف ضريبة الخصم","كود الطرف في سطر 2120 ("+withholdingPartyType+" / "+line.partyId+") غير موجود ضمن أطراف الحساب المقابل "+counterpartAccountCode+" في نفس القيد ("+Array.from(counterpartPartyIds).join("، ")+").",{...details,expectedAccountCode:counterpartAccountCode,expectedPartyIds:Array.from(counterpartPartyIds)});
      }else if(counterpartPartyIds.size>1){
       pushFinding("warning","تعدد أطراف القيد الضريبي","سطر 2120 يطابق أحد أطراف الحساب المقابل "+counterpartAccountCode+"، لكن القيد يحتوي أكثر من طرف تحليلي؛ راجع توزيع ضريبة الخصم على كل مورد/عميل.",{...details,expectedAccountCode:counterpartAccountCode,expectedPartyIds:Array.from(counterpartPartyIds)});
      }else if(!expectedPartyForLine){
       pushFinding("warning","تعذر تحديد طرف ضريبة الخصم","يوجد سطر على 2120 لكن لا يوجد حساب مورد 281 أو عميل 1210 بطرف تحليلي واضح لمقارنة كود الطرف به.",details);
      }
     }

    });
    if(!isPosted&&journal.status==="needs_correction")pushFinding("warning","قيد يحتاج تصحيحًا","هذا القيد أعيد للتصحيح ولم يُعتمد بعد.",{journalId:journal.id,journalNumber:journal.number,status:journal.status});
   }
   // Reconcile the period ledger index against the canonical posted journals to the same cut-off.
   const ledgerDates=auditBalanceFlat.map(line=>String(line.date||"")).filter(Boolean).sort();
   const earliestCanonicalDate=posted.map(journal=>String(journal.date||"")).filter(value=>/^\d{4}-\d{2}-\d{2}$/.test(value)).sort()[0]||"";
   const lowerBound=accountingStartMonth?accountingStartMonth+"-01":earliestCanonicalDate||ledgerDates[0]||"0000-00-00";
   const upperBound=(period.to||today().slice(0,7))+"-31";
   const canonicalScopeJournals=posted.filter(journal=>String(journal.date||"")>=lowerBound&&String(journal.date||"")<=upperBound);
   const canonicalScopeLines=canonicalScopeJournals.flatMap(journal=>(journal.lines||[]).filter(line=>String(line.accountCode||"")));
   const indexedScopeLines=auditBalanceFlat.filter(line=>String(line.date||"")>=lowerBound&&String(line.date||"")<=upperBound);
   if(canonicalScopeLines.length&&!indexedScopeLines.length){
    const missingIndexAmount=canonicalScopeLines.reduce((sum,line)=>sum+Math.max(Number(line.debit||0),Number(line.credit||0)),0);
    const firstMissing=canonicalScopeJournals[0];
    pushFinding("error","غياب فهرس دفتر الأستاذ","يوجد "+canonicalScopeJournals.length+" قيدًا مرحّلًا يحتوي على "+canonicalScopeLines.length+" سطرًا محاسبيًا ضمن الفترة، لكن فهرس الأستاذ العام لا يحتوي على أي حركة. يرجى مراجعة عملية الترحيل وإعادة بناء فهرس الأستاذ قبل الاعتماد على الأرصدة والتقارير.",{journalId:firstMissing&&firstMissing.id,journalNumber:firstMissing&&firstMissing.number,amount:missingIndexAmount});
   }else if(indexedScopeLines.length&&!ledgerDates.length){
    pushFinding("error","تاريخ فهرس دفتر الأستاذ","توجد حركات في فهرس الأستاذ لكن تواريخها غير صالحة أو غير متاحة؛ تعذرت مطابقتها مع القيود ضمن الفترة المحددة.",{amount:indexedScopeLines.reduce((sum,line)=>sum+Math.max(Number(line.debit||0),Number(line.credit||0)),0)});
   }
   if(ledgerDates.length){
    const canonicalTotals={},derivedTotals={};
    canonicalScopeJournals.forEach(journal=>(journal.lines||[]).forEach(line=>{const code=String(line.accountCode||""),sum=canonicalTotals[code]||(canonicalTotals[code]={debit:0,credit:0});sum.debit+=Number(line.debit||0);sum.credit+=Number(line.credit||0);}));
    indexedScopeLines.forEach(line=>{const code=String(line.accountCode||""),sum=derivedTotals[code]||(derivedTotals[code]={debit:0,credit:0});sum.debit+=Number(line.debit||0);sum.credit+=Number(line.credit||0);});
    const accountCodes=new Set([...Object.keys(canonicalTotals),...Object.keys(derivedTotals)]);
    accountCodes.forEach(code=>{
     const a=canonicalTotals[code]||{debit:0,credit:0},b=derivedTotals[code]||{debit:0,credit:0},debitDiff=a.debit-b.debit,creditDiff=a.credit-b.credit;
     if(Math.abs(Math.round(debitDiff*100))>0||Math.abs(Math.round(creditDiff*100))>0)pushFinding("error","مطابقة دفتر الأستاذ","حساب "+code+" به فرق بين القيود المرحّلة وفهرس أرصدة الأستاذ: فرق المدين "+debitDiff.toFixed(4)+" وفرق الدائن "+creditDiff.toFixed(4)+" جنيه.",{accountCode:code,debitDifference:debitDiff,creditDifference:creditDiff,amount:Math.max(Math.abs(debitDiff),Math.abs(creditDiff))});
    });
   }
const ledgerDebit=auditBalanceFlat.reduce((sum,line)=>sum+Number(line.debit||0),0),ledgerCredit=auditBalanceFlat.reduce((sum,line)=>sum+Number(line.credit||0),0),ledgerDifference=ledgerDebit-ledgerCredit;
   if(Math.abs(Math.round(ledgerDifference*100))>0)pushFinding("error","اتزان ميزان المراجعة","إجمالي المدين "+ledgerDebit.toFixed(4)+" مقابل الدائن "+ledgerCredit.toFixed(4)+"، والفرق "+ledgerDifference.toFixed(4)+" جنيه.",{difference:ledgerDifference,amount:Math.abs(ledgerDifference)});
   const accountRules=[
    {code:"1410",type:"asset",nature:"debit",label:"ضريبة القيمة المضافة - مدخلات"},
    {code:"2110",type:"liability",nature:"credit",label:"ضريبة القيمة المضافة - مخرجات"},
    {code:"2120",type:"liability",nature:"credit",label:"ضرائب الخصم والإضافة المستحقة"},
    {code:"2150",type:"liability",nature:"credit",subledgerType:"financingParty",label:"تمويل وقروض من الشركاء والغير"},
    {code:"281",type:"liability",nature:"credit",subledgerType:"vendor",label:"الموردون"},
    {code:"1210",type:"asset",nature:"debit",subledgerType:"customer",label:"العملاء"}
   ];
   accountRules.forEach(rule=>{
    const account=accountMap.get(rule.code);
    if(!account){pushFinding("error","إعداد دليل الحسابات","الحساب الرئيسي "+rule.code+" — "+rule.label+" غير موجود بدليل الحسابات.",{accountCode:rule.code});return;}
    const issues=[];
    if(String(account.type||"")!==rule.type)issues.push("نوع الحساب "+String(account.type||"غير محدد")+" بدلًا من "+rule.type);
    if(String(account.nature||"")!==rule.nature)issues.push("طبيعة الحساب "+String(account.nature||"غير محددة")+" بدلًا من "+rule.nature);
    if(rule.subledgerType&&String(account.subledgerType||"")!==rule.subledgerType)issues.push("نوع الأستاذ المساعد "+String(account.subledgerType||"غير محدد")+" بدلًا من "+rule.subledgerType);
    if(account.isGroup)issues.push("الحساب تجميعي ولا يقبل الترحيل المباشر");
    if(account.active===false)issues.push("الحساب موقوف");
    if(issues.length)pushFinding("error","تصنيف الحساب الرئيسي","الحساب "+rule.code+" — "+rule.label+": "+issues.join("؛ ")+".",{accountCode:rule.code,expectedAccountType:rule.type,expectedAccountNature:rule.nature,expectedSubledgerType:rule.subledgerType||"",expectedIsGroup:false,expectedActive:true});
   });
   accounts.filter(account=>account.subledgerType&&!account.isGroup).forEach(account=>{
    const code=String(account.code),glLines=auditBalanceFlat.filter(line=>String(line.accountCode)===code);
    const subLines=glLines.filter(line=>String(line.partyType||"")===String(account.subledgerType)&&String(line.partyId||""));
    const glDebit=glLines.reduce((sum,line)=>sum+Number(line.debit||0),0),glCredit=glLines.reduce((sum,line)=>sum+Number(line.credit||0),0);
    const subDebit=subLines.reduce((sum,line)=>sum+Number(line.debit||0),0),subCredit=subLines.reduce((sum,line)=>sum+Number(line.credit||0),0);
    const debitDifference=Math.round((glDebit-subDebit)*100)/100,creditDifference=Math.round((glCredit-subCredit)*100)/100;
    if(Math.abs(debitDifference)>=0.01||Math.abs(creditDifference)>=0.01)pushFinding("error","مطابقة الأستاذ العام مع الأستاذ المساعد","الحساب "+code+" — "+account.name+": فرق المدين "+debitDifference.toFixed(2)+" جنيه وفرق الدائن "+creditDifference.toFixed(2)+" جنيه. السبب المحتمل: سطر بلا طرف تحليلي أو طرف بنوع/كود غير صحيح.",{accountCode:code,debitDifference,creditDifference,amount:Math.max(Math.abs(debitDifference),Math.abs(creditDifference))});
   });
   const savedAuditDecisions=new Map(rows(decisionResult&&decisionResult.items).map(item=>[String(item.findingId||''),item]));
   const uniqueFindings=Array.from(new Map(findings.map(item=>[item.id,item])).values()).map(finding=>{
    const saved=savedAuditDecisions.get(auditDecisionKey(finding));
    return saved?Object.assign({},finding,{reviewDecision:saved.status,reviewDecisionNote:saved.notes||''}):finding;
   });
   setIntegrityAudit({createdAt:Date.now(),period:{...period},journalCount:journalMap.size,postedCount:posted.length,findings:uniqueFindings,errors:uniqueFindings.filter(item=>item.severity==="error").length,warnings:uniqueFindings.filter(item=>item.severity==="warning").length});
   setNotice("اكتمل الفحص الذكي: "+uniqueFindings.length+" ملاحظة، منها "+uniqueFindings.filter(item=>item.severity==="error").length+" أخطاء و"+uniqueFindings.filter(item=>item.severity==="warning").length+" تنبيهات.");
  }catch(error){setError(error.message||String(error));}
  finally{setIntegrityAuditBusy(false);}
 };
 const runUnifiedReview=async()=>{
  setError('');setNotice('');
  try{
   await refresh();
   if(canFinance('reports','view'))await loadPeriod();
   await runIntegrityAudit();
  }catch(error){setError(error.message||String(error));}
 };
 const openReviewItem=async item=>{
  setSelected(documents.find(doc=>doc.id===item.id)||item);
  setOffset(item.offsetAccountCode||'6100');
  try{
   const result=await api('?resource=document&id='+encodeURIComponent(item.id));
   if(result.item){
    const detailed=Object.assign({},result.item,result.sourceDetails?{sourceDetails:result.sourceDetails}:{});
    setSelected(detailed);
    setDocuments(old=>{
     const index=old.findIndex(doc=>doc.id===result.item.id);
     if(index<0)return [...old,detailed];
     const next=old.slice();next[index]=detailed;return next;
    });
   }
  }catch(error){setError(error.message||String(error));}
 };
 const auditDecisionKey=finding=>{
  let hash=2166136261;
  for(const character of String(finding&&finding.id||'')){hash^=character.charCodeAt(0);hash=Math.imul(hash,16777619);}
  return 'AUD_'+(hash>>>0).toString(36);
 };
 const saveIntegrityFindingKeepDecision=async finding=>{
  if(!finding||!canFinance('reports','edit')){setError('ليس لديك صلاحية تسجيل قرار المراجع.');return;}
  setBusy(true);setError('');
  const journal=[...journalRecords,...documents].find(item=>String(item.id)===String(finding.journalId||''))||{};
  const postedJournal=journal.status==='posted'?String(finding.journalId||''):'';
  const accountExists=accounts.some(item=>String(item.code)===String(finding.accountCode||''));
  const notes='قرار المراجع: الإبقاء على الوضع الحالي دون تعديل. '+String(finding.reason||'');
  try{
   await api('', 'POST',{action:'saveAccountReviewFindingDecision',findingId:auditDecisionKey(finding),period:String(period.to||''),journalId:postedJournal,accountCode:accountExists?String(finding.accountCode):'',status:'accepted_risk',notes});
   setIntegrityAudit(old=>old?Object.assign({},old,{findings:old.findings.map(row=>row.id===finding.id?Object.assign({},row,{reviewDecision:'accepted_risk',reviewDecisionNote:notes}):row)}):old);
   setNotice('تم تسجيل قرار الإبقاء على الوضع الحالي مع توثيق السبب.');
   setIntegrityFindingSelected('');
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const openIntegrityFindingEditor=async(finding,applyRecommendation)=>{
  if(!finding||!finding.journalId){setError('هذه النتيجة لا ترتبط بقيد مباشر. افتح الحساب أو المستند المصدر لمراجعة المعالجة.');return;}
  setBusy(true);setError('');setNotice('');
  try{
   const response=await api('?resource=document&id='+encodeURIComponent(finding.journalId));
   let doc=response.item||[...documents,...journalRecords].find(row=>String(row.id)===String(finding.journalId));
   if(!doc)throw new Error('تعذر تحميل القيد المرتبط بنتيجة الفحص.');
   if(doc.status==='posted'){
    if(doc.sourceType&&doc.sourceType!=='manual')throw new Error('هذا القيد مولّد من مستند مصدر. يجب تعديل الفاتورة أو السند أو حركة المصدر، وليس القيد مباشرة.');
    if(!canFinance('journal','edit')||!canFinance('review','edit'))throw new Error('تعديل القيد المرحّل يتطلب صلاحية تعديل القيود والمراجعة.');
    const revision=await api('', 'POST',{action:'createJournalRevision',id:doc.id,mode:'edit'});
    doc=revision.item||(await api('?resource=document&id='+encodeURIComponent(revision.id))).item;
    if(!doc)throw new Error('تم إنشاء طلب تعديل القيد ولكن تعذر تحميل نسخته للمراجعة.');
   }else if(!['pending_review','needs_correction'].includes(String(doc.status||''))){
    throw new Error('حالة القيد الحالية لا تسمح بفتحه في محرر المراجعة.');
   }
   setTab('review');setSelected(doc);setIntegrityFindingSelected('');
   openJournalModal(doc);
   if(applyRecommendation&&finding.recommendation&&Array.isArray(finding.recommendation.changes)&&finding.recommendation.changes.length){
    const changes=finding.recommendation.changes;
    setJournalModalDraft(old=>{
     if(!old)return old;
     const nextLines=(old.lines||[]).map((line,index)=>{
      const patch=changes.filter(change=>Number(change.lineNo)===index+1);
      if(!patch.length)return line;
      const updated=Object.assign({},line);
      patch.forEach(change=>{
       if(change.key==='accountCode'){
        updated.accountCode=String(change.value);
        const targetAccount=posting.find(item=>String(item.code)===String(change.value));
        const targetType=String(targetAccount&&targetAccount.subledgerType||'');
        if(targetType&&String(updated.partyType||'')!==targetType){updated.partyType=targetType;updated.partyId='';}
       }
       if(change.key==='party'){updated.partyType=String(change.partyType);updated.partyId=String(change.value);}
      });
      return updated;
     });
     return Object.assign({},old,{lines:nextLines});
    });
    setNotice('تم تحميل الاقتراح داخل نسخة القيد القابلة للتعديل. راجع التغييرات ثم احفظ نسخة المراجعة؛ لن يتغير القيد المرحّل قبل اعتمادها.');
   }else{
    setNotice('تم فتح القيد في محرر المراجعة. يمكنك تعديل البيانات يدويًا ثم حفظ نسخة المراجعة.');
   }
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const refreshAssignments=async()=>{
  try{
   const result=await api('?resource=assignments');
   const list=rows(result.items).sort((a,b)=>n(b.createdAt)-n(a.createdAt));
   setAssignmentItems(list);
   setSentAssignmentItems(rows(result.sentItems).sort((a,b)=>n(b.createdAt)-n(a.createdAt)));
   const pendingId=window.PEST_PENDING_FINANCE_ASSIGNMENT_ID;
   if(pendingId){
    const match=list.find(x=>x.id===pendingId);
    if(match){setSelectedAssignmentId(match.id);setAssignmentLines((match.invoice&&match.invoice.lines||[]).map(x=>Object.assign({},x)));setAssignmentHeader(Object.assign({},match.invoice||{}));}
    window.PEST_PENDING_FINANCE_ASSIGNMENT_ID='';
   }
  }catch(e){setError(e.message||String(e));}
 };
 React.useEffect(()=>{if(tab==='assignments'&&canFinance("assignments","view"))refreshAssignments();},[tab,currentUser&&currentUser.uid]);
 React.useEffect(()=>{
  const openPendingRoute=async()=>{
   if(window.PEST_PENDING_FINANCE_DUE_COLLECTIONS){setTab("dueCollections");window.PEST_PENDING_FINANCE_DUE_COLLECTIONS="";return;}
   const assignmentId=window.PEST_PENDING_FINANCE_ASSIGNMENT_ID;
   if(assignmentId){setTab("assignments");await refreshAssignments();return;}
   const reviewId=window.PEST_PENDING_FINANCE_REVIEW_ID;
   if(reviewId){
    setTab("review");
    try{
     const list=await refreshReviewQueue(true);
     const match=(list||[]).find(item=>item.id===reviewId);
     if(match)await openReviewItem(match);
     else setError("لم يتم العثور على الفاتورة في قائمة المراجعة. حدّث القائمة أو تحقق من صلاحية المراجعة.");
    }catch(error){setError(error.message||String(error));}
    window.PEST_PENDING_FINANCE_REVIEW_ID="";
    return;
   }
   const invoiceId=window.PEST_PENDING_FINANCE_INVOICE_ID;
   if(invoiceId){
    setTab("invoices");
    try{
     const result=await api("?resource=documents"),list=rows(result.items);
     setDocuments(list.sort((a,b)=>n(b.createdAt)-n(a.createdAt)));
     const invoiceDoc=list.find(x=>x.id===invoiceId&&x.type==="invoice");
     if(invoiceDoc){editDoc(invoiceDoc);setNotice("تم فتح مسودة الفاتورة العائدة من المستخدم المستكمل. راجعها ثم أرسلها للمراجعة.");}
     window.PEST_PENDING_FINANCE_INVOICE_ID="";
    }catch(error){setError(error.message||String(error));}
   }
  };
  const listener=()=>{void openPendingRoute();};
  window.addEventListener("pest-finance-route",listener);
  if(window.PEST_PENDING_FINANCE_ASSIGNMENT_ID||window.PEST_PENDING_FINANCE_INVOICE_ID||window.PEST_PENDING_FINANCE_REVIEW_ID||window.PEST_PENDING_FINANCE_DUE_COLLECTIONS)void openPendingRoute();
  return()=>window.removeEventListener("pest-finance-route",listener);
 },[]);

 React.useEffect(()=>{
  const pendingDue=window.PEST_PENDING_FINANCE_DUE_COLLECTIONS;
  if(pendingDue){setTab('dueCollections');window.PEST_PENDING_FINANCE_DUE_COLLECTIONS='';}
  const pending=window.PEST_PENDING_FINANCE_ASSIGNMENT_ID;
  if(pending){setSelectedAssignmentId(pending);setTab('assignments');}
 },[]);
 const invoicePayload=()=>{
  const party=parties.find(x=>String(x.code||x.id)===String(invoice.partyId));
  return Object.assign({},invoice,{taxCode:defaultVatCodeForInvoice(invoice.type),taxType:vatTypeForInvoice(invoice.type),taxRate:14,otherTaxes:(invoice.otherTaxes||[]).map(x=>Object.assign({},x,{rate:x.rate===''?'':n(x.rate),amount:x.amount===''?'':n(x.amount)})),journalLineOverrides:Object.assign({},invoice.journalLineOverrides||{}),partyName:party?partyName(party):invoice.partyName,partyTaxNumber:party?partyTaxNumber(party):invoice.partyTaxNumber,lines:invoice.lines.map(x=>Object.assign({},x,{quantity:n(x.quantity),unitPrice:n(x.unitPrice),discount:n(x.discount)}))});
 };
 const saveInvoiceDraftRecord=async()=>{
  if(!canFinance("invoices",invoice.id?"edit":"add"))throw new Error("ليس لديك صلاحية حفظ أو تعديل مسودة الفاتورة.");
  const payload=invoicePayload();
  const result=await api('', 'POST',Object.assign({action:'saveInvoiceDraft'},payload));
  setInvoice(old=>Object.assign({},old,{id:result.id}));
  let attachmentError='';
  if(invoiceFile){
   try{
    await saveInvoiceAttachment(invoiceFile,result.id);
    setInvoiceFile(null);
   }catch(error){
    attachmentError=error.message||String(error);
    await api('', 'POST',{action:'setAttachmentUploadStatus',documentId:result.id,status:'pending',fileName:invoiceFile.name||'',error:attachmentError}).catch(()=>null);
   }
  }
  await refresh();
  return Object.assign({},result,{attachmentError});
 };
 const saveInvoiceDraft=async()=>{
  setBusy(true);setError('');
  try{
   const result=await saveInvoiceDraftRecord();
   setNotice(result.attachmentError
    ?'تم حفظ المسودة. تعذر رفع المرفق حاليًا، لكن بيانات الفاتورة محفوظة ويمكنك إعادة رفع الملف لاحقًا من المرفقات.'
    :'تم حفظ الفاتورة كمسودة غير مرحلة. يمكنك استكمالها أو تحويلها لمستخدم آخر.');
  }catch(e){setError(e.message||String(e));}
  finally{setBusy(false);}
 };
 const deleteInvoiceRecord=async doc=>{
  if(!doc||!doc.id)return;
  if(!canFinance('invoices','delete')){setError('ليس لديك صلاحية حذف أو إلغاء الفواتير.');return;}
  if(doc.status==='posted'||doc.journalId){setError('الفاتورة مرتبطة بقيد مرحّل؛ افتح القيد من شاشة القيود اليومية لاستخدام حذف القيد ومصدره أو إنشاء قيد عكسي.');return;}
  if(!window.confirm('تأكيد الحذف النهائي للفاتورة '+(doc.number||doc.id)+'؟ سيتم حذف سجلها ومرفقاتها من البرنامج وGoogle Drive، مع الإبقاء على أثر الحذف فقط في سجل التدقيق.'))return;
  setBusy(true);setError('');
  try{
   const latestResult=await api("?resource=document&id="+encodeURIComponent(doc.id));
   const fullDocument=latestResult&&latestResult.item?latestResult.item:doc;
   const removedAttachments=await removeInvoiceAttachmentsBeforeDelete(fullDocument);
   const result=await api('','POST',{action:'deleteInvoice',id:doc.id,reason:'حذف نهائي بطلب المستخدم من شاشة الفواتير'});
   if(!result||result.deleted!==true)throw new Error('لم يؤكد النظام حذف الفاتورة نهائيًا.');
   if(invoice.id===doc.id){setInvoice(blankInvoice(invoice.type));setInvoiceFile(null);setInvoicePartySearch('');setOcrSuggestions({party:null,items:[]});setInvoiceCodingModalOpen(false);}
   setSelected(null);setInvoiceDecisionDoc(null);setDuplicateSourceDoc(null);
   setNotice('تم حذف الفاتورة نهائيًا من سجلات البرنامج وقائمة المراجعة، وحذف '+removedAttachments+' مرفق من Google Drive. تم الاحتفاظ بأثر الحذف في سجل التدقيق، وأصبح بإمكانك رفع الفاتورة مرة أخرى دون التأثر ببصمة المستند المحذوفة.');
   await refresh();
  }catch(e){setError(e.message||String(e));}
  finally{setBusy(false);}
 };
 const clearInvoiceEntry=()=>{
  if(invoice.id){void deleteInvoiceRecord({id:invoice.id,number:invoice.number,status:'draft'});return;}
  if(!window.confirm('مسح بيانات الفاتورة الحالية والملف المرفق من شاشة الإدخال؟'))return;
  setInvoice(blankInvoice(invoice.type));setInvoiceFile(null);setInvoicePartySearch('');setOcrSuggestions({party:null,items:[]});setInvoiceCodingModalOpen(false);setNotice('تم مسح بيانات الفاتورة والملف المرفق من شاشة الإدخال.');
 };
 const assignInvoiceToUser=async()=>{
  if(!canFinance("assignments","add")){setError("ليس لديك صلاحية تحويل الإجراءات لمستخدم آخر.");return;}
  if(!assignmentUserUid){setError('اختر المستخدم الذي سيستكمل الفاتورة.');return;}
  setBusy(true);setError('');
  try{
   const draft=await saveInvoiceDraftRecord();
   const result=await api('', 'POST',{action:'assignInvoice',invoiceId:draft.id,assigneeUid:assignmentUserUid,instruction:assignmentInstruction});
   setNotice(draft.attachmentError
    ?'تم حفظ المسودة وتحويلها للمستخدم المختار بنجاح. المرفق لم يُرفع بعد؛ يمكن إعادة رفعه لاحقًا من الفاتورة.'
    :'تم حفظ المسودة وتحويلها للمستخدم المختار، وستصل إليه في المهام والتنبيهات.');
   setInvoice(o=>Object.assign({},o,{id:draft.id}));
   await refresh();
  }catch(e){setError(e.message||String(e));}
  finally{setBusy(false);}
 };
 const openAssignment=(assignment,source="received")=>{
  setSelectedAssignmentId(assignment.id);
  setSelectedAssignmentSource(source);
  setAssignmentLines((assignment.invoice&&assignment.invoice.lines||[]).map(x=>Object.assign({},x)));
  setAssignmentHeader(Object.assign({},assignment.invoice||{}));
  setAssignmentEditInstruction(assignment.instruction||"");
  setForwardUserUid('');setForwardInstruction(assignment.instruction||'استكمال ومراجعة بيانات الفاتورة');
 };
 const manageAssignment=async(mode,source,target)=>{
  const selectedRow=target||(source==="sent"?sentAssignmentItems:assignmentItems).find(item=>item.id===selectedAssignmentId);
  if(!selectedRow)return;
  if(!canFinance("assignments","edit")){setError("ليس لديك صلاحية إدارة الإجراءات المحولة.");return;}
  if(mode==="delete"){
   const message=source==="sent"
    ?"سيتم إلغاء التحويل الحالي من قائمتك. ستظل الفاتورة محفوظة دون حذف بياناتها أو مرفقاتها، ويمكنك استكمالها أو إعادة تحويلها."
    :"سيتم إرجاع الفاتورة لصاحب التحويل وإزالتها من مهامك. لن يتم حذف الفاتورة أو مرفقاتها.";
   if(!window.confirm(message+"\nهل تريد المتابعة؟"))return;
  }
  setAssignmentBusy(true);setError("");
  try{
   await api("","POST",{action:"manageInvoiceAssignment",mode,scope:source==="sent"?"sent":"received",assignmentId:selectedRow.id,reason:mode==="delete"?"إزالة الإجراء من قائمة المستخدم":""});
   setNotice(mode==="archive"?"تمت أرشفة الإجراء مع الاحتفاظ بسجل التحويل.":mode==="restore"?"تمت إعادة الإجراء من الأرشيف إلى القائمة.":"تمت إزالة الإجراء من قائمتك مع الاحتفاظ بالفاتورة وسجل التحويل.");
   if(selectedAssignmentId===selectedRow.id){setSelectedAssignmentId("");setAssignmentLines([]);setAssignmentHeader({});}
   await refreshAssignments();await refresh();
  }catch(error){setError(error.message||String(error));}
  finally{setAssignmentBusy(false);}
 };
 const saveAssignmentChanges=async()=>{
  const source=selectedAssignmentSource,assignment=(source==="sent"?sentAssignmentItems:assignmentItems).find(item=>item.id===selectedAssignmentId);
  if(!assignment)return;
  if(!canFinance("assignments","edit")){setError("ليس لديك صلاحية تعديل الإجراء المحول.");return;}
  setAssignmentBusy(true);setError("");
  try{
   const lines=assignmentLines.map(line=>Object.assign({},line,{quantity:line.quantity===""?"":n(line.quantity),unitPrice:line.unitPrice===""?"":n(line.unitPrice),discount:line.discount===""?"":n(line.discount)}));
   await api("","POST",{action:"manageInvoiceAssignment",mode:"update",scope:source==="sent"?"sent":"received",assignmentId:assignment.id,instruction:assignmentEditInstruction,invoice:assignmentHeader,lines});
   setNotice("تم حفظ تعديلات الإجراء والفاتورة دون إغلاق التحويل أو تغيير المستخدم المسؤول.");
   await refreshAssignments();await refresh();
  }catch(error){setError(error.message||String(error));}
  finally{setAssignmentBusy(false);}
 };
 const completeAssignment=async(decision="return_to_creator")=>{
  if(!canFinance("assignments","edit")){setError("ليس لديك صلاحية استكمال الإجراء واتخاذ القرار.");return;}
  const assignment=assignmentItems.find(x=>x.id===selectedAssignmentId);if(!assignment)return;
  setAssignmentBusy(true);setError('');
  try{
   const lines=assignmentLines.map(line=>Object.assign({},line,{quantity:line.quantity===''?'':n(line.quantity),unitPrice:line.unitPrice===''?'':n(line.unitPrice),discount:line.discount===''?'':n(line.discount)}));
   await api('', 'POST',{action:'completeInvoiceAssignment',assignmentId:assignment.id,invoice:assignmentHeader,lines,decision});
   setNotice(decision==="submit_for_review"?'تم إرسال الفاتورة إلى قائمة المراجعة حتى لو كانت بها نواقص. ستظهر الأخطاء للمراجع لاستكمالها قبل الاعتماد.':'تم إرجاع الملف إلى صاحب التحويل ليستكمل أو يعيد تحويله لمستخدم آخر.');
   setSelectedAssignmentId('');setAssignmentLines([]);setAssignmentHeader({});
   await refreshAssignments();await refresh();
  }catch(e){setError(e.message||String(e));}
  finally{setAssignmentBusy(false);}
 };
 const forwardAssignment=async()=>{
  if(!canFinance("assignments","edit")){setError("ليس لديك صلاحية إعادة تحويل الإجراء.");return;}
  if(!forwardUserUid){setError("اختر المستخدم التالي الذي سيتولى الفاتورة.");return;}
  const source=selectedAssignmentSource,assignment=(source==="sent"?sentAssignmentItems:assignmentItems).find(x=>x.id===selectedAssignmentId);if(!assignment)return;
  setAssignmentBusy(true);setError('');
  try{
   const lines=assignmentLines.map(line=>Object.assign({},line,{quantity:line.quantity===''?'':n(line.quantity),unitPrice:line.unitPrice===''?'':n(line.unitPrice),discount:line.discount===''?'':n(line.discount)}));
   if(source==="sent"){
    await api('', 'POST',{action:'manageInvoiceAssignment',mode:'reassign',scope:'sent',assignmentId:assignment.id,nextAssigneeUid:forwardUserUid,instruction:forwardInstruction,invoice:assignmentHeader,lines});
   }else{
    await api('', 'POST',{action:'forwardInvoiceAssignment',assignmentId:assignment.id,nextAssigneeUid:forwardUserUid,instruction:forwardInstruction,invoice:assignmentHeader,lines});
   }
   setNotice("تم إعادة تحويل الفاتورة للمستخدم التالي بنجاح، مع الاحتفاظ بالمرفقات وسجل التحويلات السابقة.");
   setSelectedAssignmentId('');setAssignmentLines([]);setAssignmentHeader({});
   await refreshAssignments();await refresh();
  }catch(e){setError(e.message||String(e));}
  finally{setAssignmentBusy(false);}
 };
 const cancelAssignedInvoice=async()=>{
  const assignment=assignmentItems.find(x=>x.id===selectedAssignmentId);
  if(!assignment)return;
  await manageAssignment("delete","received",assignment);
 };
 const loadPeriod=async(options)=>{
  const silent=Boolean(options&&options.silent),keepBusy=Boolean(options&&options.keepBusy);
  if(!keepBusy)setBusy(true);
  try{
   const [d,partnerData]=await Promise.all([
    api('?resource=periods&from='+encodeURIComponent(period.from)+'&to='+encodeURIComponent(period.to)),
    canFinance('partyStatements','view')?api('?resource=partnerCurrentAccounts').catch(()=>null):Promise.resolve(null)
   ]);
   if(partnerData&&Array.isArray(partnerData.items))setPartnerCurrentAccounts(partnerData.items);
   const selected=[],cumulative=[];
   Object.entries(d.entries||{}).forEach(([m,entries])=>Object.values(entries||{}).forEach(j=>{if(j&&j.status==='posted')selected.push(j);}));
   Object.entries(d.balanceEntries||d.entries||{}).forEach(([m,entries])=>Object.values(entries||{}).forEach(j=>{if(j&&j.status==='posted')cumulative.push(j);}));
   setPeriodJournals(selected);setBalanceJournals(cumulative);
   if(d.accountingStartMonth)setAccountingStartMonth(d.accountingStartMonth);
   return true;
  }
  catch(e){if(!silent)setError(e.message||String(e));return false;}
  finally{if(!keepBusy)setBusy(false);}
 };
  React.useEffect(()=>{void refresh({initialOnly:true});if(db){db.ref('projects').once('value').then(snapshot=>setProjects(rows(snapshot.val()))).catch(e=>console.warn(e));}},[]);
 React.useEffect(()=>{
  if(tab!=='review'||!canFinance("review","view"))return;
  let active=true,loading=false;
  const sync=async()=>{
   if(!active||loading||(typeof document!=='undefined'&&document.visibilityState==='hidden'))return;
   loading=true;
   try{
    const result=await api('?resource=review');
    if(!active)return;
    const list=rows(result.items).filter(item=>['pending_review','duplicate_review'].includes(item.status)).sort((a,b)=>n(b.createdAt)-n(a.createdAt));
    setReview(old=>old.length===list.length&&old.every((item,index)=>{
     const next=list[index];
     return next&&item.id===next.id&&item.status===next.status&&item.createdAt===next.createdAt&&item.total===next.total&&item.title===next.title&&item.number===next.number&&item.attachmentUploadStatus===next.attachmentUploadStatus;
    })?old:list);
    setSelected(old=>old&&!list.some(item=>item.id===old.id)?null:old);
   }catch(error){if(active)setError(error.message||String(error));}
   finally{loading=false;}
  };
  void sync();
  const timer=window.setInterval(sync,60000);
  const onVisibility=()=>{if(document.visibilityState==='visible')void sync();};
  document.addEventListener('visibilitychange',onVisibility);
  return()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisibility);};
 },[tab,currentUser&&currentUser.uid,period.to]);
 React.useEffect(()=>{
  if(tab!=='journal'||!canFinance('journal','view'))return;
  let active=true;
  setBusy(true);setError('');
  Promise.all([api('?resource=documents'),api('?resource=journals')]).then(([documentResult,journalResult])=>{
   if(!active)return;
   setDocuments(rows(documentResult.items).sort((a,b)=>n(b.createdAt)-n(a.createdAt)));
   setJournalRecords(rows(journalResult.items).sort((a,b)=>n(b.postedAt||b.createdAt)-n(a.postedAt||a.createdAt)));
  }).catch(error=>{if(active)setError(error.message||String(error));}).finally(()=>{if(active)setBusy(false);});
  return()=>{active=false;};
 },[tab,currentUser&&currentUser.uid]);
 React.useEffect(()=>{
  if(tab!=='reports'&&tab!=='invoices')return;
  if(tab==='reports'&&!['aging','salesRegister','creditNotes'].includes(report))return;
  if(!canFinance('invoices','view'))return;
  let active=true;
  api('?resource=documents').then(result=>{
   if(!active)return;
   setDocuments(rows(result.items).sort((a,b)=>n(b.createdAt)-n(a.createdAt)));
  }).catch(error=>{if(active)setError(error.message||String(error));});
  return()=>{active=false;};
 },[tab,report,currentUser&&currentUser.uid]);
 React.useEffect(()=>{if((['overview','reports','accountAnalysis','accountReview','smartClosingReview','partyStatements','settlement','tax','centers'].includes(tab)&&canFinance(financeTabAreas[tab],"view"))||(tab==='review'&&canFinance('reports','view')))loadPeriod();},[tab,period.from,period.to,currentUser&&currentUser.uid]);
 React.useEffect(()=>{if(tab!=="settlement"||!canFinance("partyStatements","view"))return;void refresh();},[tab,currentUser&&currentUser.uid]);
 React.useEffect(()=>{
  if(!['smartClosingReview','accountReview'].includes(tab)||!canFinance('reports','view'))return;
  let active=true;
  Promise.all([api('?resource=accountReviews'),api('?resource=accountReviewFindingDecisions')]).then(([accountsResult,findingsResult])=>{
   if(!active)return;
   setAccountReviewDecisions(accountsResult.items&&typeof accountsResult.items==='object'?accountsResult.items:{});
   const savedFindingRows=Object.values(findingsResult.items&&typeof findingsResult.items==='object'?findingsResult.items:{}).filter(item=>item&&item.findingId&&String(item.period||'')===String(period.to||''));
   setAccountReviewFindingDecisions(Object.fromEntries(savedFindingRows.map(item=>[String(item.findingId),item])));
  }).catch(error=>{if(active)setError(error.message||String(error));});
  void refresh().catch(error=>{if(active)setError(error.message||String(error));});
  return()=>{active=false;};
 },[tab,currentUser&&currentUser.uid]);
 const loadParty=async()=>{
  if(!partyStatement.id){setError('اختر الطرف التحليلي أولاً.');return;}
  setBusy(true);setError('');
  try{
   const requestedType=String(partyStatement.type||''),requestedId=String(partyStatement.id||'').trim();
   const result=await api('?resource=party&type='+encodeURIComponent(requestedType)+'&id='+encodeURIComponent(requestedId));
   const byLine=new Map();
   Object.values(result.entries||{}).forEach(function(periodRows){Object.values(periodRows||{}).forEach(function(entry){
    if(!entry||typeof entry!=='object')return;
    const key=String(entry.journalId||'')+'_'+String(entry.lineNo||'');
    byLine.set(key,entry);
   });});
   // Safe fallback from canonical posted journals already loaded for this period.
   const accountByCode=new Map(accounts.map(account=>[String(account.code),account]));
   balanceFlat.forEach(line=>{
    const account=accountByCode.get(String(line.accountCode||''));
    const lineType=String(line.partyType||account&&account.subledgerType||'');
    const lineId=String(line.partyId||'').trim();
    if(lineType!==requestedType||lineId!==requestedId)return;
    const key=String(line.journalId||'')+'_'+String(line.lineNo||'');
    if(!byLine.has(key))byLine.set(key,line);
   });
   const entries=Array.from(byLine.values());
   entries.sort(function(a,b){return String(a.date||'').localeCompare(String(b.date||''))||String(a.journalId||'').localeCompare(String(b.journalId||''))||Number(a.lineNo||0)-Number(b.lineNo||0);});
   setPartyRows(entries);
   void loadStatementAttachments(entries);
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const accounts=rows(master.chartOfAccounts).map(account=>String(account.code)==="2150"
  ?Object.assign({},account,{subledgerType:"financingParty",isControl:true})
  :account).sort((a,b)=>String(a.code).localeCompare(String(b.code),undefined,{numeric:true}));
 const accountCodeOrder=(left,right)=>String(left||"").localeCompare(String(right||""),undefined,{numeric:true,sensitivity:"base"});
 const accountLookup=new Map(accounts.map(account=>[String(account.code||""),account]));
 const accountHierarchyPathForCode=code=>{
  const path=[],visited=new Set();let current=accountLookup.get(String(code||""));
  while(current){
   const currentCode=String(current.code||"");
   if(visited.has(currentCode)){path.unshift("دورة غير صحيحة");break;}
   visited.add(currentCode);
   path.unshift(currentCode+" — "+String(current.name||""));
   const parentCode=String(current.parentCode||"");
   current=parentCode?accountLookup.get(parentCode):null;
  }
  return path.join("  ›  ");
 };
 const accountDescendantCodes=accountCode=>{
  const descendants=new Set([String(accountCode||"")]);let changed=true;
  while(changed){
   changed=false;
   accounts.forEach(account=>{
    const code=String(account.code||""),parentCode=String(account.parentCode||"");
    if(code&&parentCode&&descendants.has(parentCode)&&!descendants.has(code)){descendants.add(code);changed=true;}
   });
  }
  return descendants;
 };
 const accountParentOptions=editingCode=>{
  const excluded=editingCode?accountDescendantCodes(editingCode):new Set();
  return accounts.filter(account=>account&&account.code&&account.isGroup&&account.active!==false&&!excluded.has(String(account.code)))
   .sort((a,b)=>accountCodeOrder(a.code,b.code))
   .map(account=>({value:String(account.code),label:accountHierarchyPathForCode(account.code)}));
 };
 const buildAccountDirectoryRows=()=>{
  const childrenByParent=new Map(),roots=[],ordered=[],visited=new Set();
  accounts.forEach(account=>{
   const code=String(account.code||""),parentCode=String(account.parentCode||""),parent=parentCode?accountLookup.get(parentCode):null;
   if(parent&&parent.isGroup&&parentCode!==code){
    if(!childrenByParent.has(parentCode))childrenByParent.set(parentCode,[]);
    childrenByParent.get(parentCode).push(account);
   }else roots.push(account);
  });
  const append=(account,depth)=>{
   const code=String(account.code||"");
   if(!code||visited.has(code))return;
   visited.add(code);
   ordered.push(Object.assign({},account,{_treeDepth:depth,_treePath:accountHierarchyPathForCode(code)}));
   (childrenByParent.get(code)||[]).slice().sort((a,b)=>accountCodeOrder(a.code,b.code)).forEach(child=>append(child,depth+1));
  };
  roots.sort((a,b)=>accountCodeOrder(a.code,b.code)).forEach(account=>append(account,0));
  // Keep legacy/orphaned or previously malformed records visible instead of silently dropping them.
  accounts.slice().sort((a,b)=>accountCodeOrder(a.code,b.code)).forEach(account=>append(account,0));
  return ordered;
 };
 const loadPartnerCurrentAccounts=async(silent=false)=>{
 if(!silent)setBusy(true);setError('');
 try{
  const result=await api('?resource=partnerCurrentAccounts'),list=Array.isArray(result.items)?result.items:[];
  setPartnerCurrentAccounts(list);
  const refs=[];
  list.forEach(account=>{
   (account.entries||[]).forEach(entry=>refs.push(...statementAttachmentReferences(entry)));
   (account.transactions||[]).forEach(transaction=>{
    if(account.uid&&transaction.id)refs.push({entityType:'cashCustody',entityId:account.uid+'--'+transaction.id});
   });
  });
  void loadStatementAttachmentReferences(refs);
  if(!list.some(item=>item.uid===partnerCurrentSelectedUid&&item.linked)){
   const first=list.find(item=>item.linked);
   setPartnerCurrentSelectedUid(first&&first.uid||'');
  }
  return list;
 }catch(error){setError(error.message||String(error));return [];}
 finally{if(!silent)setBusy(false);}
};
const downloadPartnerCustodyAttachment=async(account,transaction,attachment)=>{
 const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;if(!auth)throw new Error('جلسة الدخول انتهت. أعد تسجيل الدخول.');
 const token=await auth.getIdToken(),entityId=account.uid+'--'+transaction.id;
 const response=await fetch(base+'/attachments/file?entityType=cashCustody&entityId='+encodeURIComponent(entityId)+'&id='+encodeURIComponent(attachment.id),{headers:{Authorization:'Bearer '+token}});
 if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'تعذر تحميل المرفق.');}
 const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),link=document.createElement('a');link.href=objectUrl;link.download=attachment.fileName||'custody-attachment';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
};
const openPartnerCustodyAttachments=async(account,transaction)=>{
 setBusy(true);setError('');
 try{const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;if(!auth)throw new Error('جلسة الدخول انتهت. أعد تسجيل الدخول.');const token=await auth.getIdToken(),entityId=account.uid+'--'+transaction.id;const response=await fetch(base+'/attachments?entityType=cashCustody&entityId='+encodeURIComponent(entityId),{headers:{Authorization:'Bearer '+token}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'تعذر تحميل مرفقات الحركة.');setPartnerCurrentAttachmentView({ownerUid:account.uid,transaction,attachments:Array.isArray(data.attachments)?data.attachments:[]});}
 catch(error){setError(error.message||String(error));}finally{setBusy(false);}
};
const repairPartnerCurrentExpenseTransfers=async(account)=>{
 if(!currentUser||currentUser.role!=='admin'){setError('تصحيح حركات جاري الشركاء متاح لمدير النظام فقط.');return;}
 const eligible=(account.transactions||[]).filter(transaction=>{
  const marker=transaction.partnerCurrentAccountTransfer||{};
  return transaction.type==='expense'&&marker.active===true&&marker.transferTreatment!=='personalWithdrawal'&&marker.expenseCorrectionStatus!=='posted'&&!marker.expenseCorrectionPendingJournalId;
 });
 if(!eligible.length){setNotice('لا توجد حركات مصروفات قديمة محولة إلى الجاري وتحتاج إلى تصحيح.');return;}
 if(!window.confirm('سيتم فحص '+eligible.length+' حركة مصروف قديمة محولة إلى جاري الشريك. الحركات المطابقة فقط ستنشئ قيود تصحيح مستقلة بانتظار المراجعة؛ لن يتم تعديل القيود أو الأرصدة قبل الاعتماد. متابعة؟'))return;
 setBusy(true);setError('');setNotice('');
 try{
  const result=await api('','POST',{action:'repairPartnerCurrentAccountExpenseTransfers',ownerUid:account.uid});
  setNotice('تم إرسال '+(result.submitted||0)+' قيد تصحيح للمراجعة، وتجاوز '+(result.skipped||0)+' حركة، مع '+(result.failed||0)+' حالة تعذر فحصها. راجع القيود الجديدة في قائمة المراجعة قبل اعتمادها.');
  await loadPartnerCurrentAccounts(true);await refresh();
 }catch(error){setError(error.message||String(error));}
 finally{setBusy(false);}
};
const transferPartnerCustodyMovement=async(account,transaction)=>{
 if(!currentUser||currentUser.role!=='admin'){setError('تحويلات جاري الشركاء متاحة لمدير النظام فقط.');return;}
 if(transaction.partnerCurrentAccountTransfer&&transaction.partnerCurrentAccountTransfer.pending===true){setError('طلب هذه الحركة ما زال في انتظار المراجعة.');return;}
 if(!window.confirm('تأكيد إرسال طلب إعادة الحركة '+(transaction.reference||transaction.id)+' من جاري الشريك إلى العهدة الشخصية للمراجعة؟ سيبقى الرصيد كما هو حتى اعتماد القيد.'))return;
 setBusy(true);setError('');setNotice('');
 try{const result=await api('','POST',{action:'transferPartnerCurrentAccount',ownerUid:account.uid,transactionId:transaction.id,direction:'toCustody'});setNotice('تم إرسال طلب إعادة الحركة إلى العهدة للمراجعة. لن يتغير الرصيد إلا بعد الاعتماد. رقم القيد: '+(result.journalNumber||result.journalId)+'.');setPartnerCurrentAttachmentView(null);await loadPartnerCurrentAccounts(true);await refresh();}
 catch(error){setError(error.message||String(error));}finally{setBusy(false);}
};
React.useEffect(()=>{if((tab==='partnerCurrent'||tab==='partyStatements'&&partyStatement.type==='partnerCurrentAccount')&&canFinance('partyStatements','view'))void loadPartnerCurrentAccounts();if(tab==='openingBalances'&&posting.some(account=>['partnerCurrentAccount','financingParty'].includes(account.subledgerType)))void loadPartnerCurrentAccounts(true);},[tab,partyStatement.type,currentUser&&currentUser.uid]);
const posting=accounts.filter(a=>!a.isGroup&&a.active!==false&&a.isComputed!==true);
 const centers=rows(master.costCenters),activeCenters=centers.filter(x=>x.active!==false);
 const screenAccountFilterOptions=[{value:'',label:t('كل الحسابات','All accounts')}].concat(accounts.filter(account=>account&&account.code).map(account=>({value:String(account.code),label:String(account.code)+' — '+String(account.name||'')})));
 const screenCostCenterFilterOptions=[{value:'',label:t('كل مراكز التكلفة','All cost centers')}].concat(centers.filter(center=>center&&(center.code||center.id)).map(center=>({value:String(center.code||center.id),label:String(center.code||center.id)+' — '+String(center.name||'')})));
 React.useEffect(()=>{
  const analyticDirectory=[...allClients,...allVendors,...registeredFinancingParties,...registeredSecurityDepositParties,...rows(master.employeeCustodies),...rows(master.employeeAdvances),...(partnerCurrentAccounts||[]),...(userDirectory||[])];
  const analyticalLookupMap=new Map();
  analyticDirectory.forEach(item=>{
   if(!item)return;
   const code=String(item.code||item.id||item.uid||item.employeeUid||"");
   const name=String(item.name||item.companyName||item.employeeName||item.partnerName||item.fullName||item.username||item.email||"");
   if(!code&&!name)return;
   const key=(code+"|"+name).toLocaleLowerCase();
   if(!analyticalLookupMap.has(key))analyticalLookupMap.set(key,{code,name});
  });
  const lookups={
   accounts:accounts.filter(account=>account&&account.code).map(account=>({code:String(account.code),name:String(account.name||"")})),
   costCenters:centers.filter(center=>center&&(center.code||center.id)).map(center=>({code:String(center.code||center.id),name:String(center.name||"")})),
   analytics:Array.from(analyticalLookupMap.values())
  };
  // Keep the latest lightweight master lookups available to the shared table filters
  // when this screen is hidden or unmounted while the user works in another module.
  window.PEST_FINANCE_FILTER_LOOKUPS=lookups;
 },[master.chartOfAccounts,master.costCenters,master.parties,master.financingParties,master.securityDepositParties,master.employeeCustodies,master.employeeAdvances,partnerCurrentAccounts,userDirectory]);
 const items=rows(master.items),activeItems=items.filter(x=>x.active!==false);
 const financialParties=rows(master.parties),registeredFinancingParties=rows(master.financingParties),registeredSecurityDepositParties=rows(master.securityDepositParties);
 const mergePartyRows=(base,type)=>{const map=new Map((base||[]).map(p=>[String(p.code||p.id),p]));financialParties.filter(p=>p.partyType===type).forEach(p=>map.set(String(p.code||p.id),p));return Array.from(map.values()).filter(p=>p&&(p.code||p.id));};
 const allClients=mergePartyRows(clients,'customer'),allVendors=mergePartyRows(vendors,'vendor');
 const activeClients=allClients.filter(p=>p.active!==false),activeVendors=allVendors.filter(p=>p.active!==false);
 const parties=invoice.type==='purchase'?activeVendors:activeClients;
 const partyTaxNumber=p=>p.taxNumber||p.taxRegistrationNumber||p.registrationNumber||p.registrationNo||p.vatNumber||p.taxId||'';
 const vatTypeForInvoice=type=>type==='purchase'?'vat_input':'vat_output';
 const defaultVatCodeForInvoice=type=>type==='purchase'?'VAT-IN-14':'VAT-OUT-14';
 const findVatCode=(type,rate,effectiveDate)=>{
  const eligible=rows(master.taxCodes).filter(x=>x.taxType===vatTypeForInvoice(type)&&x.active!==false&&(!x.effectiveFrom||!effectiveDate||String(x.effectiveFrom)<=String(effectiveDate)));
  if(rate!==undefined&&rate!==null&&String(rate)!=='')return eligible.find(x=>Number(x.rate)===Number(rate))||null;
  return eligible.find(x=>x.code===defaultVatCodeForInvoice(type))||null;
 };
 const blankInvoice=type=>({id:'',type:type||'purchase',date:today(),dueDate:'',number:'',partyId:'',partyName:'',partyTaxNumber:'',currency:'EGP',taxCode:defaultVatCodeForInvoice(type||'purchase'),taxType:vatTypeForInvoice(type||'purchase'),taxRate:'14',taxAmount:'',otherTaxes:[],journalLineOverrides:{},discount:'',projectCode:'',lines:[{description:'',kind:'stock',itemCode:'',quantity:'1',unit:'قطعة',unitPrice:'',discount:'',accountCode:'6100',incomeAccountCode:'4100',costCenterId:'',warehouseCode:'default'}]});
 const partyName=p=>p.name||p.companyName||p.legalName||p.supplierName||p.vendorName||p.customerName||p.clientName||p.title||p.code||p.id;
 const nextCode=(prefix,list,options)=>{
  const engine=window.PEST_CODE_INTELLIGENCE;
  if(engine&&typeof engine.suggestNext==='function')return engine.suggestNext(Object.assign({records:list||[],fallbackPrefix:prefix,minDigits:3},options||{})).code;
  const used=new Set((list||[]).map(x=>String(x.code||x.id||'')));let i=1,code='';do{code=prefix+'-'+String(i++).padStart(3,'0');}while(used.has(code));return code;
 };
 const getCodeSuggestion=(kind,form)=>{
  const value=form||{};
  let records=[],fallbackPrefix='NEW',options={minDigits:3};
  if(kind==='parties'){
   const vendor=value.partyType==='vendor';
   records=vendor?allVendors:allClients;fallbackPrefix=vendor?'VND':'CUS';
  }else if(kind==='financingParties'){
   records=registeredFinancingParties;fallbackPrefix='FIN';
  }else if(kind==='securityDepositParties'){records=registeredSecurityDepositParties;fallbackPrefix='DEP';}
  else if(kind==='employeeAdvances'){records=rows(master.employeeAdvances);fallbackPrefix='ADV';}
  else if(kind==='employeeCustodies'){records=rows(master.employeeCustodies);fallbackPrefix='CST';}
  else if(kind==='items'){
   records=items;fallbackPrefix=value.groupCode||'ITM';
   if(value.groupCode)Object.assign(options,{groupBy:'groupCode',groupValue:value.groupCode});
  }else if(kind==='itemGroups'){records=rows(master.itemGroups);fallbackPrefix='GRP';}
  else if(kind==='chartOfAccounts'){
   records=accounts;fallbackPrefix=value.parentCode||'ACC';
   Object.assign(options,{groupBy:'parentCode',groupValue:value.parentCode||'',separator:!value.parentCode,minDigits:value.parentCode?2:3});
  }else if(kind==='costCenters'){
   records=centers;fallbackPrefix=value.projectCode?String(value.projectCode)+'-CC':'CC';
   Object.assign(options,{groupBy:'projectCode',groupValue:value.projectCode||''});
  }else if(kind==='warehouses'){records=rows(master.warehouses);fallbackPrefix='WH';}
  else if(kind==='bankAccounts'){records=rows(master.bankAccounts);fallbackPrefix='BANK';}
  else if(kind==='taxCodes'){records=rows(master.taxCodes);fallbackPrefix='TAX';}
  const engine=window.PEST_CODE_INTELLIGENCE;
  return engine&&typeof engine.suggestNext==='function'
   ?engine.suggestNext(Object.assign({records,fallbackPrefix},options))
   :{code:nextCode(fallbackPrefix,records),pattern:fallbackPrefix+'-###',source:'fallback',matchedCount:0};
 };
 const codeHint=result=>window.PEST_CODE_INTELLIGENCE&&result?window.PEST_CODE_INTELLIGENCE.hint(result,true):'يمكنك تعديل الكود يدويًا أو طلب اقتراح جديد.';

 const normalizeMatch=v=>String(v||'').toLowerCase().replace(/[\s\-_.،,]+/g,'').trim();

 const rebalanceJournalLines=(lines,index,key,value,managedCell)=>{
  const nextLines=(Array.isArray(lines)?lines:[]).map(line=>Object.assign({},line));
  if(!nextLines[index])return {lines:nextLines,autoCell:managedCell||null};
  if(key!=="debit"&&key!=="credit"){nextLines[index][key]=value;return {lines:nextLines,autoCell:managedCell||null};}
  nextLines[index][key]=value;
  const editingManaged=Boolean(managedCell&&managedCell.index===index&&managedCell.side===key);
  if(editingManaged)return {lines:nextLines,autoCell:null};
  const previousAuto=managedCell&&nextLines[managedCell.index]?{index:managedCell.index,side:managedCell.side}:null;
  if(previousAuto)nextLines[previousAuto.index][previousAuto.side]="";
  const debit=nextLines.reduce((sum,line)=>sum+n(line.debit),0),credit=nextLines.reduce((sum,line)=>sum+n(line.credit),0);
  const difference=Number((debit-credit).toFixed(2));
  if(Math.abs(difference)<0.01)return {lines:nextLines,autoCell:null};
  const side=difference>0?"credit":"debit",otherSide=side==="debit"?"credit":"debit",amount=Math.abs(difference).toFixed(2);
  const canUse=indexToCheck=>indexToCheck!==index&&nextLines[indexToCheck]&&String(nextLines[indexToCheck][side]??"").trim()===""&&!(n(nextLines[indexToCheck][otherSide])>0);
  let targetIndex=previousAuto&&previousAuto.side===side&&canUse(previousAuto.index)?previousAuto.index:-1;
  if(targetIndex<0)targetIndex=nextLines.findIndex((line,lineIndex)=>canUse(lineIndex));
  if(targetIndex<0)return {lines:nextLines,autoCell:null};
  nextLines[targetIndex][side]=amount;
  return {lines:nextLines,autoCell:{index:targetIndex,side}};
 };
 const updateJ=(i,k,v)=>{
  if(k==="debit"||k==="credit"){
   const balanced=rebalanceJournalLines(journal.lines,i,k,v,journalAutoBalance);
   setJournal(old=>Object.assign({},old,{lines:balanced.lines}));
   setJournalAutoBalance(balanced.autoCell);
   return;
  }
  setJournal(old=>Object.assign({},old,{lines:old.lines.map((line,j)=>{if(j!==i)return line;const next=Object.assign({},line,{[k]:v}),account=posting.find(item=>String(item.code)===String(next.accountCode)),type=analyticTypeForAccount(account,next);if(k==="description"&&type==="financingParty"){const match=matchFinancingPartyFromText([v,old.description,old.reference].join(" "));Object.assign(next,{partyType:"financingParty",partyId:match?String(match.code||match.id):""});}return next;})}));
 };
 const matchFinancingPartyFromText=value=>{
  const haystack=normalizeMatch(value);if(!haystack)return null;
  return registeredFinancingParties.find(item=>item&&item.active!==false&&normalizeMatch(partyName(item)).length>=3&&haystack.includes(normalizeMatch(partyName(item))))||null;
 };
 const updateJournalLineAccount=(index,accountCode)=>setJournal(old=>Object.assign({},old,{lines:old.lines.map((line,i)=>{if(i!==index)return line;const currentAccount=posting.find(item=>String(item.code)===String(line.accountCode)),nextAccount=posting.find(item=>String(item.code)===String(accountCode)),currentType=analyticTypeForAccount(currentAccount,line),nextType=analyticTypeForAccount(nextAccount,{}),keepParty=Boolean(nextType&&currentType===nextType&&line.partyId),keepDue=isDueTrackedAccount(nextAccount,{}),matched=nextType==="financingParty"?matchFinancingPartyFromText([line.description,old.description,old.reference].join(" ")):null;return Object.assign({},line,{accountCode,partyType:nextType,partyId:nextType==="bankAccount"?"BDE-EGP":matched?String(matched.code||matched.id):keepParty?line.partyId:"",dueDate:keepDue?line.dueDate||"":"",dueReference:keepDue?line.dueReference||"":"",checkNumber:keepDue?line.checkNumber||"":"",linkedInvoiceId:"",linkedInvoiceNumber:"",linkedInvoiceSourceType:""});})}));
 const updateI=(i,k,v)=>setInvoice(o=>Object.assign({},o,{lines:o.lines.map((x,j)=>j===i?Object.assign({},x,{[k]:v}):x)}));
 const invoiceJournalOverride=(key,fieldName,fallback)=>{const row=invoice.journalLineOverrides&&invoice.journalLineOverrides[key];return row&&row[fieldName]!==undefined?row[fieldName]:fallback;};
 const updateInvoiceJournalOverride=(key,fieldName,value)=>setInvoice(old=>{const overrides=Object.assign({},old.journalLineOverrides||{}),current=Object.assign({},overrides[key]||{});current[fieldName]=value;overrides[key]=current;return Object.assign({},old,{journalLineOverrides:overrides});});
 const updateInvoiceOtherTax=(i,k,v)=>setInvoice(o=>Object.assign({},o,{otherTaxes:(o.otherTaxes||[]).map((x,j)=>j===i?Object.assign({},x,{[k]:v}):x)}));
 const jDebit=journal.lines.reduce((s,x)=>s+n(x.debit),0),jCredit=journal.lines.reduce((s,x)=>s+n(x.credit),0);
 const net=invoice.lines.reduce((s,x)=>s+n(x.quantity)*n(x.unitPrice)-n(x.discount),0)-n(invoice.discount);
 const primaryVat=invoice.taxAmount!==''?n(invoice.taxAmount):net*14/100;
 const otherTaxTotal=(invoice.otherTaxes||[]).reduce((sum,row)=>sum+(row.amount!==''&&row.amount!==null&&row.amount!==undefined?n(row.amount):net*n(row.rate)/100),0);
 const tax=primaryVat+otherTaxTotal,total=net+tax;
 const flattenJournals=list=>list.flatMap(j=>(j.lines||[]).map((l,index)=>Object.assign({},l,{date:j.date,journalId:j.id,journalNumber:j.number||j.journalNumber||j.id,lineNo:index+1,sourceType:j.sourceType||'manual',sourceId:j.sourceId||'',transferTreatment:j.transferTreatment||'',journalDescription:j.description||'',description:l.description||j.description||'',reference:j.reference||''})));
 const flat=flattenJournals(periodJournals),balanceFlat=flattenJournals(balanceJournals);
 const postedJournalMapForInvoices=new Map();
 [...journalRecords,...balanceJournals,...periodJournals].forEach(record=>{if(record&&record.id&&record.status==="posted")postedJournalMapForInvoices.set(String(record.id),record);});
 const activeSettlementAllocations=settlementAllocations.filter(item=>{
  if(!item||item.status!=="allocated")return false;
  const journal=postedJournalMapForInvoices.get(String(item.paymentJournalId||""));
  return Boolean(journal&&journal.status==="posted"&&!journal.reversedByJournalId&&!journal.revisedByJournalId&&!journal.reversalJournalId&&!journal.pendingRevisionId);
 });
 const partyInvoiceOptions=(partyType,partyId,includeClosed)=>{
  const normalizedPartyId=String(partyId||""),controlCode=partyType==="customer"?"1210":partyType==="vendor"?"281":"";
  if(!normalizedPartyId||!controlCode)return [];
  const expectedType=partyType==="customer"?"sales":"purchase";
  const invoiceDocs=documents.filter(doc=>doc&&doc.type==="invoice"&&doc.status==="posted"&&doc.invoiceType===expectedType&&String(doc.partyId||"")===normalizedPartyId).map(doc=>{
   const total=n(doc.total||doc.totals&&doc.totals.total||0),paid=n(doc.paidAmount||0),allocated=activeSettlementAllocations.filter(item=>String(item.invoiceId||"")===String(doc.id||"")&&String(item.partyType||"")===partyType&&String(item.partyId||"")===normalizedPartyId).reduce((sum,item)=>sum+n(item.amount),0);
   return Object.assign({},doc,{_remaining:Math.max(0,total-paid-n(doc.creditedTotal||0)-allocated),_allocatedAmount:allocated,_creditedTotal:n(doc.creditedTotal||0),_sourceType:"invoiceDocument"});
  }).filter(doc=>includeClosed||doc._remaining>0.009);
  const invoiceSourceIds=new Set(documents.filter(doc=>doc&&doc.type==="invoice"&&doc.status==="posted"&&doc.invoiceType===expectedType&&String(doc.partyId||"")===normalizedPartyId).map(doc=>String(doc.id||"")));
  const legacyInvoices=[];
  postedJournalMapForInvoices.forEach(journal=>{
   if(!journal||journal.reversedByJournalId||journal.revisedByJournalId||journal.sourceType==="journalRevision")return;
   if(journal.sourceType==="invoice"&&invoiceSourceIds.has(String(journal.sourceId||"")))return;
   const lines=Array.isArray(journal.lines)?journal.lines:[];
   const controlLines=lines.filter(line=>String(line.accountCode||"")===controlCode&&String(line.partyId||"")===normalizedPartyId&&(!line.partyType||String(line.partyType)===partyType)&&!line.linkedInvoiceId);
   const total=controlLines.reduce((sum,line)=>sum+(partyType==="customer"?n(line.debit)-n(line.credit):n(line.credit)-n(line.debit)),0);
   if(total<=0.009)return;
   const legacyId="LEGACY-JOURNAL-"+String(journal.id);
   const applied=Array.from(postedJournalMapForInvoices.values()).reduce((sum,entry)=>{if(!entry||entry.reversedByJournalId||entry.revisedByJournalId||entry.reversalJournalId||entry.pendingRevisionId||["journalReversal","journalRevision"].includes(String(entry.sourceType||"")))return sum;return sum+(Array.isArray(entry.lines)?entry.lines:[]).reduce((part,line)=>{
    if(String(line.linkedInvoiceId||"")!==legacyId||String(line.accountCode||"")!==controlCode||String(line.partyId||"")!==normalizedPartyId)return part;
    return part+(partyType==="customer"?n(line.credit)-n(line.debit):n(line.debit)-n(line.credit));
   },0);},0);
   const representative=controlLines.find(line=>line.sourceInvoiceNumber||line.invoiceNumber||line.documentNumber)||controlLines[0]||{};
   const number=representative.sourceInvoiceNumber||representative.invoiceNumber||representative.documentNumber||journal.invoiceNumber||journal.documentNumber||journal.sourceJournalNumber||journal.reference||journal.number||journal.id;
   const allocated=activeSettlementAllocations.filter(item=>String(item.invoiceId||"")===legacyId&&String(item.partyType||"")===partyType&&String(item.partyId||"")===normalizedPartyId).reduce((sum,item)=>sum+n(item.amount),0);
   const remaining=Math.max(0,total-applied-allocated);
   if(includeClosed||remaining>0.009)legacyInvoices.push({id:legacyId,number:String(number),date:journal.date||"",total,paidAmount:Math.max(0,applied),_allocatedAmount:allocated,_remaining:remaining,_creditedTotal:0,_sourceType:"legacyJournal",sourceJournalId:String(journal.id)});
  });
  return invoiceDocs.concat(legacyInvoices).filter(doc=>includeClosed||doc._remaining>0.009).sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")));
 };

 const balances=flat.reduce((o,l)=>{const a=o[l.accountCode]||(o[l.accountCode]={debit:0,credit:0});a.debit+=n(l.debit);a.credit+=n(l.credit);return o;},{});
 const balanceBalances=balanceFlat.reduce((o,l)=>{const a=o[l.accountCode]||(o[l.accountCode]={debit:0,credit:0});a.debit+=n(l.debit);a.credit+=n(l.credit);return o;},{});
 const trial=accounts.map(a=>({account:a,amount:balances[a.code]||{debit:0,credit:0}})).filter(x=>x.amount.debit||x.amount.credit);
 const balanceTrial=accounts.map(a=>{
  const total=balanceBalances[a.code]||{debit:0,credit:0},activity=balances[a.code]||{debit:0,credit:0};
  const openingNet=(n(total.debit)-n(total.credit))-(n(activity.debit)-n(activity.credit)),endingNet=n(total.debit)-n(total.credit);
  return {account:a,amount:total,activity,opening:{debit:Math.max(openingNet,0),credit:Math.max(-openingNet,0)},ending:{debit:Math.max(endingNet,0),credit:Math.max(-endingNet,0)}};
 }).filter(x=>x.amount.debit||x.amount.credit||x.activity.debit||x.activity.credit);
 const unmappedBalanceRows=Object.entries(balanceBalances).filter(([code,amount])=>!accounts.some(account=>String(account.code)===String(code))&&(n(amount&&amount.debit)||n(amount&&amount.credit))).map(([code,amount])=>({code,debit:n(amount.debit),credit:n(amount.credit),net:n(amount.debit)-n(amount.credit)}));
 const ledgerBalanceDebit=balanceFlat.reduce((sum,line)=>sum+n(line.debit),0);
 const ledgerBalanceCredit=balanceFlat.reduce((sum,line)=>sum+n(line.credit),0);
 const ledgerBalanceDifference=ledgerBalanceDebit-ledgerBalanceCredit;
 const accountIsInBranch=(account,branchCode)=>{
  if(String(account.code)===String(branchCode))return true;
  let parent=String(account.parentCode||''),guard=0;
  while(parent&&guard++<20){
   if(parent===String(branchCode))return true;
   const parentAccount=accounts.find(item=>String(item.code)===parent);
   parent=parentAccount?String(parentAccount.parentCode||''):'';
  }
  return false;
 };
 const sumFrom=(list,type)=>list.filter(x=>x.account.type===type).reduce((sum,x)=>sum+(type==='revenue'?x.amount.credit-x.amount.debit:x.amount.debit-x.amount.credit),0);
 const isCostOfSalesAccount=account=>Boolean(account&&account.type==='expense'&&(accountIsInBranch(account,'5')||account.statementGroup==='cogs'));
 const expenseStatementGroup=account=>{
  const value=String(account&&account.statementGroup||'').toLowerCase();
  if(['operating','administrative','finance'].includes(value))return value;
  const legacyDefaults={'6100':'operating','6200':'administrative','6300':'operating','6400':'finance'};
  return legacyDefaults[String(account&&account.code||'')]||'unclassified';
 };
 const revenue=sumFrom(trial,'revenue'),expenses=sumFrom(trial,'expense');
 const costOfSales=trial.filter(x=>isCostOfSalesAccount(x.account)).reduce((sum,x)=>sum+x.amount.debit-x.amount.credit,0);
 const otherExpenseForGroup=group=>trial.filter(x=>x.account.type==='expense'&&!isCostOfSalesAccount(x.account)&&expenseStatementGroup(x.account)===group).reduce((sum,x)=>sum+x.amount.debit-x.amount.credit,0);
 const operatingExpenses=otherExpenseForGroup('operating');
 const administrativeExpenses=otherExpenseForGroup('administrative');
 const financeExpenses=otherExpenseForGroup('finance');
 const unclassifiedExpenses=otherExpenseForGroup('unclassified');
 const otherExpenses=expenses-costOfSales;
 const expenseCategoryDifference=otherExpenses-operatingExpenses-administrativeExpenses-financeExpenses-unclassifiedExpenses;
 const grossProfit=revenue-costOfSales,profit=grossProfit-otherExpenses;
 const cumulativeRevenue=sumFrom(balanceTrial,'revenue'),cumulativeExpenses=sumFrom(balanceTrial,'expense'),accumulatedProfit=cumulativeRevenue-cumulativeExpenses;
 const balanceSheetYear=String(period.to||today()).slice(0,4);
 const currentYearProfitTotals=balanceFlat.reduce((total,line)=>{
  if(String(line.date||"").slice(0,4)!==balanceSheetYear)return total;
  const account=accountLookup.get(String(line.accountCode||""));
  if(!account)return total;
  if(account.type==="revenue")total.revenue+=n(line.credit)-n(line.debit);
  else if(account.type==="expense")total.expenses+=n(line.debit)-n(line.credit);
  return total;
 },{revenue:0,expenses:0});
 const currentYearNetIncome=Math.round((currentYearProfitTotals.revenue-currentYearProfitTotals.expenses)*100)/100;
 const priorYearsUnclosedEarnings=Math.round((accumulatedProfit-currentYearNetIncome)*100)/100;
 const financialTaxCodeMap=new Map(rows(master.taxCodes).map(item=>[String(item.code),item]));
 const financialTaxTypeForLine=line=>{
  const stored=String(line&&line.taxType||"").toLowerCase(),configured=financialTaxCodeMap.get(String(line&&line.taxCode||""));
  if(["vat_input","vat_output","withholding","addition"].includes(stored))return stored;
  if(configured&&["vat_input","vat_output","withholding","addition"].includes(String(configured.taxType||"")))return String(configured.taxType);
  const code=String(line&&line.accountCode||"");
  if(code==="1410")return "vat_input";
  if(code==="2110")return "vat_output";
  if(code==="2120")return "withholding_addition";
  return "";
 };
 const vatNetPosition=balanceJournals.reduce((sum,journal)=>
  sum+(journal.lines||[]).reduce((part,line)=>["vat_input","vat_output"].includes(financialTaxTypeForLine(line))?part+n(line.debit)-n(line.credit):part,0),0);
 const vatAccountCodes=new Set();
 balanceJournals.forEach(journal=>(journal.lines||[]).forEach(line=>{
  if(!["vat_input","vat_output"].includes(financialTaxTypeForLine(line)))return;
  const code=String(line.accountCode||""),account=accounts.find(item=>String(item.code)===code);
  if(account&&["asset","liability"].includes(String(account.type||"")))vatAccountCodes.add(code);
 }));
 const vatNetReceivable=Math.max(0,vatNetPosition),vatNetPayable=Math.max(0,-vatNetPosition);
 const assets=sumFrom(balanceTrial.filter(row=>!vatAccountCodes.has(String(row.account.code))),'asset')+vatNetReceivable;
 const liabilities=balanceTrial.filter(x=>x.account.type==='liability'&&!vatAccountCodes.has(String(x.account.code))).reduce((sum,x)=>sum+x.amount.credit-x.amount.debit,0)+vatNetPayable;
 const equity=balanceTrial.filter(x=>x.account.type==='equity'&&!x.account.isComputed).reduce((sum,x)=>sum+x.amount.credit-x.amount.debit,0)+accumulatedProfit;
 const cashCodeSet=new Set(['1110','1120',...rows(master.bankAccounts).map(x=>String(x.accountCode||x.code||''))]);
 const cashAccounts=balanceTrial.filter(x=>cashCodeSet.has(String(x.account.code))||x.account.isCash);
 const cashFlowSummary=(()=>{
  const accountByCode=new Map(accounts.map(a=>[String(a.code),a]));
  const cashCodes=new Set([...cashCodeSet,...cashAccounts.filter(x=>x.account.isCash).map(x=>String(x.account.code))]);
  let openingCash=0,operatingIn=0,operatingOut=0,investingIn=0,investingOut=0,financingIn=0,financingOut=0,unclassifiedIn=0,unclassifiedOut=0;
  balanceFlat.filter(line=>String(line.date||'')<String(period.from||'')+'-01'&&cashCodes.has(String(line.accountCode))).forEach(line=>{openingCash+=n(line.debit)-n(line.credit);});
  const cashDocuments=new Map(documents.filter(d=>d&&d.type==='cash').map(d=>[String(d.id),d]));
  const periodSourceDocuments=new Map(documents.filter(d=>d&&d.type==='bankLine').map(d=>[String(d.id),d]));
  periodJournals.forEach(journal=>{
   const cashLines=(journal.lines||[]).filter(line=>cashCodes.has(String(line.accountCode)));
   if(!cashLines.length)return;
   const doc=journal.sourceType==='cash'?cashDocuments.get(String(journal.sourceId)):journal.sourceType==='bankLine'?periodSourceDocuments.get(String(journal.sourceId)):null;
   if(doc&&['cash_to_bank','bank_to_cash'].includes(doc.movementType))return;
   cashLines.forEach(cashLine=>{
    const flow=n(cashLine.debit)-n(cashLine.credit);
    if(Math.abs(flow)<0.005)return;
    let category='';
    const movement=doc&&doc.movementType;
    if(movement&&['customer_receipt','supplier_payment','other_receipt','other_payment','employee_custody','employee_custody_return','employee_advance','employee_advance_recovery'].includes(movement))category='operating';
    else{
     const counterparts=(journal.lines||[]).filter(line=>!cashCodes.has(String(line.accountCode))&&Math.abs(n(line.debit))+Math.abs(n(line.credit))>0);
     if(!counterparts.length){if(flow>=0)unclassifiedIn+=flow;else unclassifiedOut+=Math.abs(flow);return;}
     const main=counterparts[0],account=accountByCode.get(String(main.accountCode));
     const code=String(main.accountCode||'');
     if(['1210','281','1300','1410','2110','1220','1230'].includes(code)||account&&['expense','revenue'].includes(account.type))category='operating';
     else if(account&&['liability','equity'].includes(account.type))category='financing';
     else if(account&&account.type==='asset')category='investing';
    }
    if(category==='operating'){if(flow>=0)operatingIn+=flow;else operatingOut+=Math.abs(flow);}
    else if(category==='investing'){if(flow>=0)investingIn+=flow;else investingOut+=Math.abs(flow);}
    else if(category==='financing'){if(flow>=0)financingIn+=flow;else financingOut+=Math.abs(flow);}
    else if(flow>=0)unclassifiedIn+=flow;else unclassifiedOut+=Math.abs(flow);
   });
  });
  const unclassified=unclassifiedIn-unclassifiedOut;
  const netChange=operatingIn-operatingOut+investingIn-investingOut+financingIn-financingOut+unclassified;
  return {openingCash,operatingIn,operatingOut,investingIn,investingOut,financingIn,financingOut,unclassified,unclassifiedIn,unclassifiedOut,netChange,closingCash:openingCash+netChange};
 })();
 const status=s=>({
  pending_review:t('بانتظار المراجعة','Pending Review'),
  needs_correction:t('يحتاج تصحيح','Needs Correction'),
  duplicate_review:t('تكرار محتمل','Potential Duplicate'),
  posted:t('مُرحّل','Posted'),rejected:t('مرفوض','Rejected'),
  assigned:t('محول لمستخدم','Assigned'),draft:t('مسودة','Draft'),
  deleted:t('محذوف','Deleted'),cancelled:t('ملغي','Cancelled'),
  returned_to_creator:t('معاد للمنشئ','Returned to Creator'),
  pending:t('معلق','Pending'),approved:t('معتمد','Approved'),
  open:t('مفتوح','Open'),completed:t('مكتمل','Completed')
 }[s]||s||'—');
 const documentType=s=>({
  invoice:t('فاتورة','Invoice'),journal:t('قيد يومية','Journal Entry'),
  cash:t('حركة خزينة','Cash Transaction'),bankLine:t('حركة بنك','Bank Transaction')
 }[s]||s||'—');
 
 const moneyLabel=value=>'\u2066'+fmt(value)+'\u2069'+(rtl?' ج.م':' EGP');
 const button=(label,fn,kind,disabled,compact)=>h('button',{type:'button',onClick:fn,disabled:!!disabled,className:(compact?'rounded-lg px-2 py-1 text-xs font-semibold border ':'rounded-xl px-3 py-2 text-sm font-bold border ')+(kind==='primary'?'bg-blue-700 text-white border-blue-700':kind==='success'?'bg-emerald-600 text-white border-emerald-600':kind==='danger'?'bg-rose-50 text-rose-700 border-rose-200':'bg-white text-slate-700 border-slate-200')},label);
 const field=(label,value,onChange,type,extra)=>h('label',{className:'block text-sm font-bold text-slate-700'},label,h('input',Object.assign({type:type||'text',value:value==null?'':value,onChange:e=>onChange(e.target.value),className:'mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal bg-white',step:'any'},extra||{})));
 const select=(label,value,onChange,options,searchKey)=>searchablePicker(label,value,onChange,options,searchKey||'finance-select-'+normalizeMatch(label)+'-'+(options||[]).map(item=>String(item.value)).join('_'));
 const searchablePicker=(label,value,onChange,options,searchKey)=>{
  const list=Array.isArray(options)?options:[],selected=list.find(item=>String(item.value)===String(value||'')),hasQuery=Object.prototype.hasOwnProperty.call(journalPickerSearch,searchKey);
  const opened=Boolean(journalPickerOpen[searchKey]),query=opened?(hasQuery?String(journalPickerSearch[searchKey]||''):''):String(selected&&selected.label||'');
  const needle=normalizeMatch(query),addItem=list.find(item=>String(item.value)==='__quick_add__');
  const filteredMatches=list.filter(item=>String(item.value)!=='__quick_add__'&&(!needle||normalizeMatch(item.label).includes(needle)));
  const selectedCurrent=selected&&String(selected.value)!==''?selected:null;
  const ordinaryMatches=(needle?filteredMatches:(selectedCurrent?[selectedCurrent]:[]).concat(filteredMatches.filter(item=>!selectedCurrent||String(item.value)!==String(selectedCurrent.value)))).slice(0,addItem?9:10);
  const matches=addItem?ordinaryMatches.concat([addItem]):ordinaryMatches;
  const choose=item=>{onChange(item.value);setJournalPickerSearch(old=>Object.assign({},old,{[searchKey]:String(item.label||'')}));setJournalPickerOpen(old=>Object.assign({},old,{[searchKey]:false}));setJournalPickerActiveIndex(old=>Object.assign({},old,{[searchKey]:0}));};
  const menu=opened?h('div',{className:'overflow-auto overscroll-contain rounded-lg border border-slate-200 bg-white shadow-2xl','data-finance-picker-menu':'true','data-finance-picker-key':String(searchKey||''),style:Object.assign({position:'fixed',zIndex:10000},journalPickerAnchor[searchKey]||{left:8,top:8,width:'min(320px, calc(100vw - 16px))',maxHeight:224})},matches.length?matches.map((item,index)=>h('button',{key:String(item.value)+'-'+index,type:'button',onMouseDown:e=>e.preventDefault(),onClick:()=>choose(item),className:'block w-full border-b border-slate-100 px-3 py-2 text-start text-xs font-normal last:border-0 '+(String(item.value)===String(value||'')?'bg-blue-50 text-blue-900':'hover:bg-blue-50')},h('span',{className:'flex items-center justify-between gap-2'},h('span',{className:'font-bold'},String(item.label||'')),String(item.value)===String(value||'')?h('span',{className:'shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800'},'الاختيار الحالي'):null))):h('div',{className:'p-3 text-xs font-normal text-slate-500'},'لا توجد نتائج مطابقة')):null;
  return h('div',{className:'relative min-w-0 text-sm font-bold text-slate-700','data-finance-picker-root':'true','data-finance-picker-key':String(searchKey||'')},label,
   h('input',{type:'search',value:query,onFocus:e=>{const target=e.currentTarget||e.target;setJournalPickerAnchor(old=>Object.assign({},old,{[searchKey]:financePickerPosition(target)}));setJournalPickerOpen(old=>Object.assign({},old,{[searchKey]:true}));setJournalPickerSearch(old=>Object.assign({},old,{[searchKey]:''}));setJournalPickerActiveIndex(old=>Object.assign({},old,{[searchKey]:0}));},onChange:e=>{setJournalPickerSearch(old=>Object.assign({},old,{[searchKey]:e.target.value}));setJournalPickerOpen(old=>Object.assign({},old,{[searchKey]:true}));setJournalPickerActiveIndex(old=>Object.assign({},old,{[searchKey]:0}));},onKeyDown:e=>{if(e.key==='Escape')setJournalPickerOpen(old=>Object.assign({},old,{[searchKey]:false}));else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setJournalPickerActiveIndex(old=>Object.assign({},old,{[searchKey]:Math.max(0,Math.min(matches.length-1,(old[searchKey]||0)+(e.key==='ArrowDown'?1:-1)))}));}else if(e.key==='Enter'&&matches.length){e.preventDefault();choose(matches[Math.max(0,Math.min(matches.length-1,journalPickerActiveIndex[searchKey]||0))]);}},placeholder:'ابحث بالاسم أو الكود...',autoComplete:'off','aria-autocomplete':'list',className:'mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal bg-white'}),
   menu&&(typeof ReactDOM!=='undefined'&&ReactDOM.createPortal?ReactDOM.createPortal(menu,document.body):menu)
  );
 };
 const searchablePickerWithAdd=(label,value,onChange,options,kind,searchKey,defaults)=>searchablePicker(label,value,next=>{
  if(next==='__quick_add__')openQuickAdd(kind,onChange,defaults);
  else onChange(next);
 },(options||[]).concat([{value:'__quick_add__',label:'＋ إضافة كود جديد'}]),searchKey);
 const extractFinancingPartyName=value=>{
  const raw=String(value||"").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,"").trim();
  if(!raw)return "";
  const patterns=[
   /(?:اسم\s+(?:جهة\s+)?التمويل|جهة\s+التمويل|اسم\s+المموّل|اسم\s+الممول|المموّل|الممول|الجهة\s+الممولة|جهة\s+ممولة)\s*[:：\-]?\s*(?:من\s+)?([^،,;؛\n\|]+)/i,
   /(?:تمويل|قرض|سلفة)\s+(?:(?:وارد|مستلم|مستلمة|مقدم|مقدمة)\s+)?من\s+([^،,;؛\n\|]+)/i,
   /من\s+(?:السيد|الأستاذ|الاستاذ|شركة|شركه|بنك|مصرف)\s+([^،,;؛\n\|]+)/i
  ];
  for(const pattern of patterns){
   const match=raw.match(pattern);
   if(!match||!match[1])continue;
   const name=String(match[1]).replace(/^(?:السيد|الأستاذ|الاستاذ)\s+/,"").replace(/\s+(?:بموجب|بمقتضى|رقم|عقد|بتاريخ|تاريخ|دفعة|الدفعة|مرجع|حساب|بقيمة)\b[\s\S]*$/i,"").replace(/[.؛،,]+$/,"").trim();
   if(name.length>=2&&!/^(?:بنكي|شخصي|تمويل|قرض|سلفة)$/i.test(name))return name.slice(0,180);
  }
  return "";
 };
 const analyticPickerWithAdd=(label,type,value,onChange,options,searchKey,description)=>{
  if(type==="employeeAdvance"||type==="employeeCustody"){
   const kind=type==="employeeAdvance"?"employeeAdvances":"employeeCustodies",labelText=type==="employeeAdvance"?"السلفة":"العهدة";
   return searchablePicker(label,value,next=>{if(next==="__quick_add__"){openQuickAdd(kind,(code,record)=>{if(record)onChange(String(record.employeeUid||record.code||code||""));},{});return;}onChange(next);},(options||[]).concat([{value:"__quick_add__",label:"＋ إضافة كود "+labelText+" جديد"}]),searchKey);
  }
  if(type==="financingParty")return searchablePicker(label,value,next=>{
   if(next==="__quick_add__"){openQuickAdd("financingParties",onChange,{name:extractFinancingPartyName(description)});return;}
   onChange(next);
  },(options||[]).concat([{value:"__quick_add__",label:"＋ إضافة جهة تمويل جديدة"}]),searchKey);
  if(type==="securityDepositParty")return searchablePicker(label,value,next=>{
   if(next==="__quick_add__"){openQuickAdd("securityDepositParties",onChange,{});return;}
   onChange(next);
  },(options||[]).concat([{value:"__quick_add__",label:"＋ إضافة جهة تأمينات مستردة جديدة"}]),searchKey);
  const partyKind=type==="customer"?"customer":type==="vendor"?"vendor":"";
  if(!partyKind)return searchablePicker(label,value,onChange,options,searchKey);
  const addLabel=partyKind==="vendor"?"＋ إضافة مورد":"＋ إضافة عميل";
  return searchablePicker(label,value,next=>{
   if(next==="__quick_add__"){openQuickAdd("parties",onChange,{partyType:partyKind});return;}
   onChange(next);
  },(options||[]).concat([{value:"__quick_add__",label:addLabel}]),searchKey);
 };
 const openQuickAdd=(kind,onCreated,defaults,originalCode)=>{
  if(!canFinance(financeAreaForMaster(kind),originalCode?"edit":"add")){setError("ليس لديك صلاحية إضافة أو تعديل هذا النوع من البيانات.");return;}
  if(quickAddType)setQuickAddParent({type:quickAddType,form:quickAddForm,target:quickAddTarget,originalCode:quickAddOriginalCode});else setQuickAddParent(null);
  setQuickAddType(kind);setQuickAddTarget(()=>onCreated||null);setQuickAddOriginalCode(String(originalCode||''));
  const next=Object.assign({
   code:'',name:'',active:true,companyName:'',englishName:'',employeeUid:'',type:'expense',nature:'debit',parentCode:'',isGroup:false,subledgerType:'',
   unit:'قطعة',groupCode:'',groupType:'other',itemType:'stock',version:'',warehouseCode:'default',projectCode:'',
   taxType:'vat_output',rate:'0',effectiveFrom:today(),partyType:'',phone:'',mobile:'',alternatePhone:'',
   taxNumber:'',taxRegistrationNumber:'',commercialRegister:'',contactPerson:'',contactTitle:'',email:'',
   alternateEmail:'',whatsapp:'',website:'',city:'',country:'',postalCode:'',paymentTerms:'',
   creditLimit:'',currency:'EGP',bankName:'',bankAccount:'',iban:'',address:'',notes:''
  },defaults||{});
  if(!next.code)next.code=getCodeSuggestion(kind,next).code;
  if(kind==='parties'){
   const supplied=String(next.partyType||'').toLowerCase();
   next.partyType=['vendor','supplier'].includes(supplied)?'vendor':
    ['customer','client'].includes(supplied)?'customer':
    (invoice.type==='purchase'?'vendor':'customer');
   next.currency=next.currency||'EGP';
  }
  setQuickAddForm(next);
};
 const openPartyMaster=(onCreated,defaults)=>{
  if(!canFinance("masters","add")){setError("ليس لديك صلاحية إضافة عميل أو مورد من البيانات الأساسية.");return;}
  if(typeof props.onOpenPartyMaster==='function'){
   const source=Object.assign({},defaults||{});
   props.onOpenPartyMaster({partyType:source.partyType,defaults:source,onSaved:async record=>{
    setBusy(true);setError('');
    try{
     const partyType=(record.partyType==='vendor'||record.type==='vendor')?'vendor':'customer';
     const code=String(record.code||'').trim(),name=String(record.name||record.companyName||'').trim();
     if(!code||!name)throw new Error('كود واسم المورد/العميل مطلوبان.');
     const item=Object.assign({},record,{code,name,companyName:name,partyType,taxNumber:record.taxNumber||record.taxRegistrationNumber||'',taxRegistrationNumber:record.taxRegistrationNumber||record.taxNumber||''});
     delete item.type;
     const result=await api('', 'POST',{action:'saveMaster',kind:'parties',item});
     if(!result||result.success!==true||!result.item)throw new Error('تعذر ربط الطرف بسجل الحسابات.');
     const latest=await api('?resource=bootstrap'),persisted=latest&&latest.parties&&latest.parties[code];
     if(!persisted||persisted.partyType!==partyType||String(persisted.name||persisted.companyName||'').trim()!==name)throw new Error('تم حفظ الطرف في البيانات الرئيسية، لكن لم يظهر في سجل الحسابات بعد إعادة القراءة. لم يتم اختياره في الفاتورة.');
     const saved=Object.assign({},persisted,result.item);
     setMaster(old=>Object.assign({},old,latest,{parties:Object.assign({},old.parties||{},latest.parties||{})}));
     const refreshedPartyRows=rows(latest.parties||{});
     setClients(refreshedPartyRows.filter(item=>item.partyType==='customer'));
     setVendors(refreshedPartyRows.filter(item=>item.partyType==='vendor'));
     if(typeof onCreated==='function')onCreated(code,saved);
     setNotice('تم حفظ '+(partyType==='vendor'?'المورد':'العميل')+' بنجاح واختياره في الفاتورة.');
     setError('');return saved;
    }catch(error){setError(error.message||String(error));throw error;}
    finally{setBusy(false);}
   }});
  }else openQuickAdd('parties',onCreated,defaults);
 };
 const selectWithAdd=(label,value,onChange,options,kind,defaults,searchKey)=>select(label,value,function(next){if(next==='__quick_add__'){openQuickAdd(kind,onChange,defaults);}else onChange(next);},(options||[]).concat([{value:'__quick_add__',label:'＋ إضافة كود جديد'}]),searchKey);
 const partyPicker=(label,list,value,onChange,query,setQuery,partyType,showResults=true,allowClear=false)=>{
  const term=normalizeMatch(query),selected=(list||[]).find(p=>String(p.code||p.id)===String(value||'')),pickerKey="cash-party-"+partyType;
  const matches=(list||[]).filter(p=>normalizeMatch([p.code,partyName(p),p.phone,p.mobile,partyTaxNumber(p)].join(' ')).includes(term)).slice(0,12);
  const activeIndex=Math.max(0,Math.min(matches.length-1,partyPickerActiveIndex[pickerKey]||0));
  const findExactParty=raw=>{const needle=normalizeMatch(raw);if(!needle)return null;return (list||[]).find(p=>[p.code,partyName(p),partyTaxNumber(p)].some(candidate=>normalizeMatch(candidate)===needle))||null;};
  const updateSearch=raw=>{setQuery(raw);setPartyPickerActiveIndex(old=>Object.assign({},old,{[pickerKey]:0}));const exact=findExactParty(raw);if(exact){onChange(exact);setQuery(partyName(exact));}};
  const chooseParty=p=>{onChange(p);setQuery(partyName(p));setPartyPickerActiveIndex(old=>Object.assign({},old,{[pickerKey]:0}));};
  return h('div',{className:'block text-sm font-bold text-slate-700 min-w-0'},label,
   h('input',{type:'search',value:query||'',onChange:e=>updateSearch(e.target.value),onBlur:e=>{const exact=findExactParty(e.target.value);if(exact){onChange(exact);setQuery(partyName(exact));}else if(value&&!String(e.target.value||'').trim()){const prior=(list||[]).find(p=>String(p.code||p.id)===String(value));if(prior)setQuery(partyName(prior));}},onKeyDown:e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(matches.length){e.preventDefault();setPartyPickerActiveIndex(old=>Object.assign({},old,{[pickerKey]:Math.max(0,Math.min(matches.length-1,(old[pickerKey]||0)+(e.key==='ArrowDown'?1:-1)))}));}}
    else if(e.key==='Enter'){if(matches.length){e.preventDefault();chooseParty(matches[activeIndex]);}else{const exact=findExactParty(e.currentTarget.value);if(exact){e.preventDefault();chooseParty(exact);}}}
    else if(e.key==='Escape')setPartyPickerActiveIndex(old=>Object.assign({},old,{[pickerKey]:0}));
   },placeholder:'ابحث بالاسم أو الكود أو رقم التسجيل الضريبي',className:'mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal bg-white'}),
   showResults&&(selected||(allowClear&&value))?h('div',{className:'mt-1 flex items-center justify-between gap-2 text-xs text-emerald-700'},h('span',null,selected?'المحدد: '+partyName(selected)+' ('+(selected.code||selected.id)+')':'الطرف المحدد: '+String(query||value)),allowClear?h('button',{type:'button',onClick:()=>{onChange(null);setQuery('');setPartyPickerActiveIndex(old=>Object.assign({},old,{[pickerKey]:0}));},className:'rounded border border-rose-200 bg-rose-50 px-2 py-1 font-bold text-rose-700'},'إزالة الطرف'):null):null,
   showResults&&term?h('div',{className:'mt-1 max-h-48 overflow-auto rounded-lg border bg-white'},matches.map((p,index)=>h('button',{key:String(p.code||p.id),type:'button',onMouseDown:e=>e.preventDefault(),onMouseEnter:()=>setPartyPickerActiveIndex(old=>Object.assign({},old,{[pickerKey]:index})),onClick:()=>chooseParty(p),className:'block w-full text-start px-3 py-2 text-sm border-b last:border-0 '+(index===activeIndex?'bg-blue-50 text-blue-900':'hover:bg-blue-50')},h('b',null,p.code||p.id),' — ',partyName(p),partyTaxNumber(p)?h('small',{className:'block text-slate-500'},'رقم ضريبي: '+partyTaxNumber(p)):null))):null,
   showResults&&term&&matches.length===0?h('div',{className:'mt-1 rounded-lg border bg-white p-2 text-xs text-slate-500'},'لا توجد نتائج مطابقة'):null,
   showResults?h('button',{type:'button',onClick:()=>{const defaults={code:nextCode(partyType==='vendor'?'VND':'CUS',list),name:String(query||'').replace(/\\s*\\([^)]*\\)\\s*$/,''),partyType};openPartyMaster((code,createdItem)=>{const p=Object.assign({code,name:query,partyType},createdItem||{});chooseParty(p);},defaults);},className:'mt-2 text-xs font-bold text-blue-700 underline'},'＋ تكويد '+(partyType==='vendor'?'مورد':'عميل')+' جديد'):null
  );
 };
 React.useEffect(()=>{
  const request=props.externalPartyRequest;
  if(!masterDirectoryOnly||!request||!request.requestKey)return;
  const partyType=request.partyType==="vendor"?"vendor":"customer";
  const defaults=Object.assign({},request.defaults||{},{partyType});
  openQuickAdd("parties",(code,record)=>{
   const saved=Object.assign({},record||{},{code:String(code||record&&record.code||""),partyType,type:partyType});
   Promise.resolve(typeof request.onSaved==="function"?request.onSaved(saved):undefined)
    .then(()=>{if(typeof props.onPartyMasterRequestComplete==="function")props.onPartyMasterRequestComplete();})
    .catch(error=>setError(error&&error.message||String(error)));
  },defaults);
 },[masterDirectoryOnly,props.externalPartyRequest&&props.externalPartyRequest.requestKey]);
 const saveQuickAdd=async()=>{
  if(!quickAddType||busy)return;
  const requiredAction=quickAddOriginalCode?"edit":"add";
  if(!canFinance(financeAreaForMaster(quickAddType),requiredAction)){setError("ليس لديك صلاحية "+(requiredAction==="edit"?"تعديل":"إضافة")+" هذا النوع من البيانات.");return;}
  setBusy(true);setError('');setNotice('');
  try{
   const f=quickAddForm,kind=quickAddType;
   const item=kind==='parties'?{
    code:String(f.code||'').trim(),name:String(f.name||'').trim(),companyName:String(f.name||'').trim(),active:f.active!==false,
    partyType:f.partyType,phone:f.phone,mobile:f.mobile,alternatePhone:f.alternatePhone,
    taxNumber:f.taxNumber||f.taxRegistrationNumber,taxRegistrationNumber:f.taxNumber||f.taxRegistrationNumber,
    commercialRegister:f.commercialRegister,contactPerson:f.contactPerson,contactTitle:f.contactTitle,
    email:f.email,alternateEmail:f.alternateEmail,whatsapp:f.whatsapp,website:f.website,
    city:f.city,country:f.country,postalCode:f.postalCode,paymentTerms:f.paymentTerms,
    creditLimit:f.creditLimit===''?undefined:n(f.creditLimit),currency:f.currency||'EGP',
    bankName:f.bankName,bankAccount:f.bankAccount,iban:f.iban,address:f.address,notes:f.notes
   }:{
    code:f.code,name:f.name,active:f.active!==false,type:f.type,nature:f.nature,parentCode:f.parentCode,isGroup:f.isGroup,
    subledgerType:f.subledgerType,unit:f.unit,groupCode:f.groupCode,groupType:f.groupType,itemType:f.itemType,
    version:f.version,warehouseCode:f.warehouseCode,projectCode:f.projectCode,taxType:f.taxType,
    rate:n(f.rate),effectiveFrom:f.effectiveFrom,reference:f.reference||"",taxNumber:f.taxNumber||"",notes:f.notes||"",employeeUid:f.employeeUid||"",
    accountCode:kind==='bankAccounts'?(f.accountCode||"1120"):undefined,
    currency:kind==='bankAccounts'?String(f.currency||"EGP").toUpperCase():undefined,
    accountNumber:kind==='bankAccounts'?(f.accountNumber||f.bankAccount||""):undefined,
    bankAccount:kind==='bankAccounts'?(f.accountNumber||f.bankAccount||""):undefined,
    bankName:kind==='bankAccounts'?(f.bankName||""):undefined,
    iban:kind==='bankAccounts'?(f.iban||""):undefined
   };
   if(kind==='parties'&&(!item.code||!item.name))throw new Error('أدخل كود واسم المورد/العميل أولاً.');
   if(kind==='parties'&&!['customer','vendor'].includes(item.partyType))throw new Error('حدد نوع الطرف عميل أو مورد.');
   if(kind==='employeeAdvances'||kind==='employeeCustodies'){
    item.code=String(item.code||'').trim().replace(/[.#$\/\[\]]/g,'-').replace(/-+/g,'-').replace(/^-+|-+$/g,'');
    item.name=String(item.name||'').trim();
    if(!item.code)throw new Error('أدخل كودًا صالحًا للسلفة أو العهدة.');
    if(!item.name)throw new Error('اسم السلفة أو العهدة مطلوب.');
   }
   const originalCode=quickAddOriginalCode;
   const result=await api('', 'POST',{action:'saveMaster',kind,item,...(originalCode?{originalCode}:{})});
   if(!result||result.success!==true||!result.item)throw new Error('لم يؤكد الخادم حفظ البيانات. لم يتم إغلاق شاشة الإضافة.');
   let savedItem=result.item;
   if(kind==='parties'){
    const latest=await api('?resource=bootstrap');
    const persisted=latest&&latest.parties&&latest.parties[item.code];
    if(!persisted||String(persisted.code||item.code)!==item.code||persisted.partyType!==item.partyType){
     throw new Error('تم إرسال طلب الحفظ لكن المورد/العميل لم يظهر عند إعادة قراءة البيانات. لم يتم إغلاق الشاشة؛ حاول مرة أخرى أو أرسل رسالة الخطأ للدعم.');
    }
    if(String(persisted.name||persisted.companyName||'').trim()!==item.name){
     throw new Error('تم العثور على كود الطرف لكن الاسم المسترجع لا يطابق البيانات المدخلة. لم يتم إغلاق الشاشة.');
    }
    savedItem=Object.assign({},persisted,result.item);
    setMaster(old=>Object.assign({},old,latest,{parties:Object.assign({},old.parties||{},latest.parties||{})}));
    const refreshedPartyRows=rows(latest.parties||{});
    setClients(refreshedPartyRows.filter(item=>item.partyType==='customer'));
    setVendors(refreshedPartyRows.filter(item=>item.partyType==='vendor'));
   }else if(kind==='securityDepositParties'){
    const latest=await api('?resource=bootstrap');
    const persisted=latest&&latest.securityDepositParties&&latest.securityDepositParties[item.code];
    if(!persisted||String(persisted.code||item.code)!==item.code||persisted.active===false){
     throw new Error('تم إرسال طلب الحفظ لكن جهة التأمينات المستردة لم تظهر في الدليل بعد إعادة القراءة. لم يتم اختيارها في القيد.');
    }
    if(String(persisted.name||'').trim()!==String(item.name||'').trim()){
     throw new Error('اسم جهة التأمينات المستردة المسترجع لا يطابق البيانات المدخلة. لم يتم اختيارها في القيد.');
    }
    savedItem=Object.assign({},persisted,result.item);
    setMaster(old=>Object.assign({},old,latest,{securityDepositParties:Object.assign({},old.securityDepositParties||{},latest.securityDepositParties||{})}));
   }else{
    // Read the master registry independently from the broader screen refresh. A failed
    // documents/review request must not leave the account list stale after a successful save.
    const latest=await api('?resource=bootstrap');
    const registryKey=kind;
    const registry=latest&&latest[registryKey];
    const persisted=registry&&registry[item.code];
    if(!persisted||String(persisted.code||item.code)!==String(item.code)||String(persisted.name||'').trim()!==String(item.name||'').trim()){
     throw new Error('تم إرسال الحفظ لكن الكود '+item.code+' لم يظهر في دليل البيانات بعد إعادة القراءة. لم يتم إغلاق شاشة الإضافة أو التعديل؛ حدّث البيانات ثم أعد المحاولة.');
    }
    savedItem=Object.assign({},persisted,result.item);
    setMaster(old=>Object.assign({},old,latest,{
     inventory:Object.assign({},old.inventory||{},latest.inventory||{},{
      balances:latest.inventory&&latest.inventory.balances||old.inventory&&old.inventory.balances||{},
      movements:old.inventory&&old.inventory.movements||{}
     })
    }));
   }
   const parent=quickAddParent,target=quickAddTarget;
   setError('');
   setNotice(originalCode?'تم حفظ التعديلات على السجل بنجاح.':kind==='parties'
    ?(result.linkedExisting?'تم ربط المورد/العميل بالسجل الرئيسي بنجاح.':'تمت إضافة '+(f.partyType==='vendor'?'المورد':'العميل')+' بنجاح.')
    :'تمت إضافة '+(kind==='securityDepositParties'?'جهة التأمينات المستردة':'الكود')+' بنجاح.');
   if(parent){
    setQuickAddType(parent.type);setQuickAddForm(parent.form);setQuickAddTarget(()=>parent.target||null);setQuickAddOriginalCode(parent.originalCode||'');
    if(target&&savedItem)target(savedItem.code,savedItem);
    setQuickAddParent(null);
   }else{
    setQuickAddType('');setQuickAddOriginalCode('');
    if(target&&savedItem)target(savedItem.code,savedItem);
    setQuickAddTarget(null);setQuickAddParent(null);
   }
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const area=(label,value,onChange)=>h('label',{className:'block text-sm font-bold'},label,h('textarea',{value,onChange:e=>onChange(e.target.value),rows:2,className:'mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal'}));
 const canExportFinancialReport=()=>Boolean(currentUser&&currentUser.role==="admin")||["reports","overview","partyStatements","journal","inventory","tax"].some(area=>canFinance(area,"export"));
 let forceExpandAllFinancialPanels=false;
 const exportSectionContent=(sourceNode,format)=>{
  if(!sourceNode)return;
  const title=String(sourceNode.getAttribute("data-pest-export-title")||"تقرير مالي");
  const clean=sourceNode.cloneNode(true);
  clean.querySelectorAll("[data-pest-export-actions]").forEach(node=>node.remove());
  clean.querySelectorAll("button").forEach(node=>node.replaceWith(document.createTextNode(String(node.innerText||node.textContent||"").trim())));
  clean.querySelectorAll("input,select,textarea").forEach(node=>node.remove());
  const tables=Array.from(clean.querySelectorAll("table"));
  const safeName=value=>String(value||"Financial_Report").replaceAll("/","_").replaceAll(":","_").replaceAll(" ","_").slice(0,70)||"Financial_Report";
  if(format==="excel"){
   const Excel=window.XLSX;
   if(!Excel||!Excel.utils||!Excel.utils.book_new||!Excel.utils.aoa_to_sheet||!Excel.writeFile){setError("مكتبة Excel غير متاحة. حدّث الصفحة ثم حاول مرة أخرى.");return;}
   try{
    const workbook=Excel.utils.book_new();
    workbook.Props={Title:title,Subject:"Pest Platform financial report",Author:currentUser&&(currentUser.fullName||currentUser.username||currentUser.email)||"Pest Platform",CreatedDate:new Date()};
    const datasets=tables.length?tables:[null],sheetNameCounts=new Map();
    datasets.forEach((tableNode,index)=>{
     const rows=[];
     if(tableNode){
      Array.from(tableNode.querySelectorAll("tr")).forEach(row=>{
       const cells=Array.from(row.querySelectorAll("th,td")).map(cell=>String(cell.innerText||cell.textContent||"").replaceAll(String.fromCharCode(10)," ").replaceAll(String.fromCharCode(13)," ").trim());;
       if(cells.length)rows.push(cells);
      });
     }else{
      const lines=String(clean.innerText||clean.textContent||"").split(String.fromCharCode(10)).map(line=>line.trim()).filter(Boolean);
      rows.push([title],...lines.map(line=>[line]));
     }
     const aoa=[[title],[rtl?"تاريخ التصدير":"Exported at",new Date().toLocaleString(rtl?"ar-EG-u-nu-latn":"en-US")],[],...rows];
          const sheet=Excel.utils.aoa_to_sheet(aoa);
     const columnCount=Math.max(1,...aoa.map(row=>row.length)),lastColumn=columnCount-1;
     const cellAt=(row,column)=>Excel.utils.encode_cell({r:row,c:column});
     const columnWidth=column=>Math.min(46,Math.max(12,...aoa.map(row=>String(row[column]===undefined?"":row[column]).length+2)));
     sheet["!views"]=[{RTL:Boolean(rtl),state:"frozen",ySplit:tableNode?4:2,topLeftCell:tableNode?"A5":"A3"}];
     sheet["!cols"]=Array.from({length:columnCount},(_,column)=>({wch:columnWidth(column)}));
     sheet["!rows"]=[{hpt:30},{hpt:20},{hpt:8},{hpt:25}];
     sheet["!merges"]=[{s:{r:0,c:0},e:{r:0,c:lastColumn}}];
     const styleRow=(row,style)=>{for(let column=0;column<columnCount;column++){const address=cellAt(row,column);if(sheet[address])sheet[address].s=style;}};
     styleRow(0,{fill:{patternType:"solid",fgColor:{rgb:"17365D"}},font:{name:"Arial",sz:16,bold:true,color:{rgb:"FFFFFF"}},alignment:{horizontal:"center",vertical:"center"}});
     styleRow(1,{fill:{patternType:"solid",fgColor:{rgb:"EAF0F6"}},font:{name:"Arial",sz:10,color:{rgb:"475569"}},alignment:{horizontal:rtl?"right":"left",vertical:"center"}});
     const bottomBorder={style:"thin",color:{rgb:"D7E0EA"}};
     if(tableNode){
      styleRow(3,{fill:{patternType:"solid",fgColor:{rgb:"1F4E78"}},font:{name:"Arial",sz:10,bold:true,color:{rgb:"FFFFFF"}},alignment:{horizontal:"center",vertical:"center",wrapText:true},border:{bottom:{style:"medium",color:{rgb:"17365D"}}}});
      for(let rowIndex=4;rowIndex<aoa.length;rowIndex++){
       for(let column=0;column<columnCount;column++){
        const address=cellAt(rowIndex,column);
        if(sheet[address])sheet[address].s={font:{name:"Arial",sz:10,color:{rgb:"1F2937"}},fill:{patternType:"solid",fgColor:{rgb:rowIndex%2===0?"F3F6FA":"FFFFFF"}},alignment:{horizontal:rtl?"right":"left",vertical:"center",wrapText:true},border:{bottom:bottomBorder}};
       }
      }
      if(aoa.length>4)sheet["!autofilter"]={ref:"A4:"+cellAt(aoa.length-1,lastColumn)};
     }
     sheet["!pageSetup"]={orientation:"landscape",fitToWidth:1,fitToHeight:0};
     sheet["!margins"]={left:0.25,right:0.25,top:0.5,bottom:0.5,header:0.2,footer:0.2};
const panelNode=tableNode&&tableNode.closest("section[data-pest-export-scope='panel']");
     const panelTitle=panelNode&&panelNode.getAttribute("data-pest-export-title")||tableNode&&tableNode.getAttribute("data-pest-export-title")||title;
     const cleanSheetBase=String(panelTitle||"بيانات التقرير").replace(/[\\/?*:[\]]/g," ").trim().slice(0,25)||"Report";
     const sheetSuffix=sheetNameCounts.get(cleanSheetBase)||0;sheetNameCounts.set(cleanSheetBase,sheetSuffix+1);
     const sheetName=(cleanSheetBase+(sheetSuffix?" "+(sheetSuffix+1):"")).slice(0,31);
     Excel.utils.book_append_sheet(workbook,sheet,sheetName);
    });
    if(title==="القوائم المالية كاملة"){
     const accountSheetByCode=new Map(),usedAccountNames=new Set();
     const makeAccountSheetName=code=>{
      const safe=("ACC_"+String(code||"ACCOUNT").replace(/[\\/?*:[\]]/g,"_")).slice(0,31);
      let candidate=safe,index=2;
      while(usedAccountNames.has(candidate)){const suffix="_"+index++;candidate=safe.slice(0,31-suffix.length)+suffix;}
      usedAccountNames.add(candidate);return candidate;
     };
     const accountRows=statementAccountData.filter(row=>row&&row.account&&(
      Math.abs(n(row.amount&&row.amount.debit))>0.0001||Math.abs(n(row.amount&&row.amount.credit))>0.0001||
      Math.abs(n(row.activity&&row.activity.debit))>0.0001||Math.abs(n(row.activity&&row.activity.credit))>0.0001
     ));
     accountRows.forEach(row=>{
      const account=row.account,code=String(account.code),sheetName=makeAccountSheetName(code);
      accountSheetByCode.set(code,sheetName);
      const codes=new Set((row.codes||[code]).map(String));
      const movements=balanceFlat.filter(line=>codes.has(String(line.accountCode))&&String(line.date||"")<=String(period.to||"9999-12")+"-31").slice().sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||String(a.journalId||"").localeCompare(String(b.journalId||""))||n(a.lineNo)-n(b.lineNo));
      const movementNet=movements.reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
      const openingNet=n(row.amount.debit)-n(row.amount.credit)-movementNet;
      let running=openingNet;
      const rows=[
       [code+" — "+String(account.name||"حساب غير مسجل")],
       ["الرصيد غير المفسر قبل أول حركة",openingNet],
       ["إجمالي مدين حتى نهاية الفترة",n(row.amount.debit),"إجمالي دائن حتى نهاية الفترة",n(row.amount.credit)],
       [],
       ["التاريخ","رقم القيد","نوع المصدر","رقم المستند / المرجع","البيان","الطرف التحليلي","مركز التكلفة","المشروع","مدين","دائن","الرصيد الجاري"]
      ];
      movements.forEach(line=>{
       running+=n(line.debit)-n(line.credit);
       const journal=statementJournalMap.get(String(line.journalId||""))||{},sourceId=String(line.sourceId||journal.sourceId||"");
       const sourceDocument=documents.find(item=>String(item.id||"")===sourceId)||{};
       const partyText=line.partyType&&line.partyId?accountAnalysisLabelForParty(line.partyType,line.partyId):"";
       const center=centers.find(item=>String(item.code)===String(line.costCenterId||""));
       const project=projects.find(item=>String(item.code||item.id)===String(line.projectCode||""));
       rows.push([line.date||journal.date||"",line.journalNumber||journal.number||line.journalId||"",journalSourceLabel(journal),sourceDocument.number||sourceDocument.reference||line.reference||journal.reference||sourceId,line.description||journal.description||"",partyText,center&&center.name||line.costCenterId||"",project&&project.name||project&&project.projectName||line.projectCode||"",n(line.debit),n(line.credit),running]);
      });
      const sheet=Excel.utils.aoa_to_sheet(rows),lastColumn=rows.reduce((max,row)=>Math.max(max,row.length),0)-1;
      sheet["!views"]=[{RTL:true,state:"frozen",ySplit:5,topLeftCell:"A6"}];
      sheet["!cols"]=[{wch:14},{wch:26},{wch:24},{wch:30},{wch:44},{wch:26},{wch:22},{wch:22},{wch:15},{wch:15},{wch:18}];
      sheet["!rows"]=[{hpt:28},{hpt:21},{hpt:21},{hpt:8},{hpt:28}];
      sheet["!merges"]=[{s:{r:0,c:0},e:{r:0,c:lastColumn}}];
      for(let column=0;column<=lastColumn;column++){
       const top=sheet[Excel.utils.encode_cell({r:0,c:column})];
       if(top)top.s={fill:{patternType:"solid",fgColor:{rgb:"17365D"}},font:{name:"Arial",sz:14,bold:true,color:{rgb:"FFFFFF"}},alignment:{horizontal:"center",vertical:"center"}};
       const header=sheet[Excel.utils.encode_cell({r:4,c:column})];
       if(header)header.s={fill:{patternType:"solid",fgColor:{rgb:"1F4E78"}},font:{name:"Arial",sz:10,bold:true,color:{rgb:"FFFFFF"}},alignment:{horizontal:"center",vertical:"center",wrapText:true}};
      }
      if(rows.length>5)sheet["!autofilter"]={ref:"A5:"+Excel.utils.encode_cell({r:rows.length-1,c:lastColumn})};
      sheet["!pageSetup"]={orientation:"landscape",fitToWidth:1,fitToHeight:0};
      Excel.utils.book_append_sheet(workbook,sheet,sheetName);
     });
     const uniqueNames=new Map();
     accountRows.forEach(row=>{const name=String(row.account.name||"");if(!uniqueNames.has(name))uniqueNames.set(name,String(row.account.code));else uniqueNames.set(name,"");});
     workbook.SheetNames.filter(name=>!usedAccountNames.has(name)).forEach(statementSheetName=>{
      const statementSheet=workbook.Sheets[statementSheetName];
      Object.keys(statementSheet||{}).filter(address=>/^[A-Z]+[0-9]+$/.test(address)).forEach(address=>{
       const cell=statementSheet[address];if(!cell||cell.v===undefined||cell.v===null)return;
       const value=String(cell.v).trim();
       let code=accountSheetByCode.has(value)?value:"";
       if(!code){const match=/^(.+?)\s*[—–-]\s*/.exec(value);if(match&&accountSheetByCode.has(match[1].trim()))code=match[1].trim();}
       if(!code&&uniqueNames.get(value))code=uniqueNames.get(value);
       const target=accountSheetByCode.get(code);
       if(target)cell.l={Target:"#'"+target.replace(/'/g,"''")+"'!A1",Tooltip:"فتح كشف حساب "+code};
      });
     });
    }
    Excel.writeFile(workbook,safeName(title)+"_"+new Date().toISOString().slice(0,10)+".xlsx");
    setNotice("تم تصدير "+title+" إلى Excel بنجاح.");
   }catch(error){setError("تعذر تصدير Excel: "+String(error.message||error));}
   return;
  }
  const printWindow=window.open("","_blank");
  if(!printWindow){setError("المتصفح منع فتح نافذة PDF. اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى.");return;}
  const html='<!doctype html><html lang="'+(rtl?"ar":"en")+'" dir="'+(rtl?"rtl":"ltr")+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title.replace(/&/g,"&amp;").replace(/</g,"&lt;")+'</title><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet"><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Cairo,Tahoma,Arial,sans-serif;color:#1f2937;direction:'+(rtl?"rtl":"ltr")+';font-size:10pt;margin:0}h1{font-size:18pt;color:#17365d;border-bottom:2px solid #17365d;padding-bottom:8px;margin:0 0 12px}.report-meta{font-size:8pt;color:#64748b;margin-bottom:14px}section{break-inside:auto}.overflow-auto{overflow:visible!important;max-height:none!important}table{width:100%;border-collapse:collapse;direction:'+(rtl?"rtl":"ltr")+';font-size:9pt;margin:8px 0 16px}thead{display:table-header-group}tr{break-inside:avoid}th,td{border:1px solid #cbd5e1;padding:6px;text-align:right;vertical-align:top}th{background:#eaf0f6;font-weight:800}.pest-finance-export-tools{display:none!important}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><h1>'+title.replace(/&/g,"&amp;").replace(/</g,"&lt;")+'</h1><div class="report-meta">'+(rtl?"تاريخ التصدير: ":"Exported at: ")+new Date().toLocaleString(rtl?"ar-EG-u-nu-latn":"en-US")+'</div>'+clean.innerHTML+'</body></html>';
  printWindow.document.open();printWindow.document.write(html);printWindow.document.close();
  const startPrint=async()=>{try{if(printWindow.document.fonts&&printWindow.document.fonts.ready)await printWindow.document.fonts.ready;printWindow.focus();window.setTimeout(()=>{try{printWindow.print();}catch(error){setError("تعذرت طباعة التقرير PDF: "+String(error.message||error));}},160);}catch(error){printWindow.focus();printWindow.print();}};
  if(printWindow.document.readyState==="complete")void startPrint();else printWindow.addEventListener("load",()=>void startPrint(),{once:true});
 };
 const exportToolbar=(target,title)=>h("div",{"data-pest-export-actions":"true",className:"pest-finance-export-tools print:hidden flex flex-wrap items-center gap-1 shrink-0"},
  h("button",{type:"button",title:"تصدير الجزء المحدد إلى Excel",onClick:event=>{const node=event.currentTarget.closest("[data-pest-export-scope]");exportSectionContent(node,"excel");},className:"rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"},"Excel"),
  h("button",{type:"button",title:"تصدير الجزء المحدد إلى PDF",onClick:event=>{const node=event.currentTarget.closest("[data-pest-export-scope]");exportSectionContent(node,"pdf");},className:"rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100"},"PDF")
 );
 const nodeHasExportTable=node=>{ if(!node||typeof node!=="object")return false; if(Array.isArray(node))return node.some(nodeHasExportTable); const props=node.props; if(!props)return false; if(props['data-pest-export-scope']==='table')return true; return nodeHasExportTable(props.children); };
const panel=(title,sub,child,options)=>{
  const panelKey=String(tab)+'::'+String(title),expandedByDefault=Boolean(options&&options.expandedByDefault),collapsed=forceExpandAllFinancialPanels?false:(collapsedPanels[panelKey]===undefined?!expandedByDefault:Boolean(collapsedPanels[panelKey]));
  return h('section',{key:panelKey,'data-pest-export-scope':'panel','data-pest-export-title':String(title),className:'rounded-2xl border bg-white p-4 shadow-sm min-w-0'},
   h('div',{className:'mb-2 flex w-full flex-col gap-2'},
    !collapsed&&canExportFinancialReport()&&!nodeHasExportTable(child)?h('div',{className:'flex justify-end'},exportToolbar(null,title)):null,
    h('button',{type:'button','data-pest-export-actions':'true','aria-expanded':!collapsed,'aria-label':(collapsed?'إظهار القسم: ':'إخفاء القسم: ')+String(title),onClick:()=>setCollapsedPanels(previous=>Object.assign({},previous,{[panelKey]:!collapsed})),className:'w-full min-h-11 flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-slate-100'},
     h('span',{className:'min-w-0 flex-1'},h('span',{className:'block font-bold text-sm'},title),sub?h('span',{className:'block text-xs font-normal text-slate-500 mt-1 leading-5'},sub):null),
     h('span',{className:'shrink-0 inline-flex items-center gap-2'},h('span',null,collapsed?t('إظهار القسم','Show section'):t('إخفاء القسم','Hide section')),h('svg',{className:'shrink-0',width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',style:{transform:collapsed?'rotate(-90deg)':'rotate(0deg)',transition:'transform .15s ease'}},h('path',{d:'M6 9l6 6 6-6'})))
    )
   ),
   collapsed?null:h('div',{className:'mt-3 min-w-0'},child)
  );
 };
 const metric=(label,value)=>h('div',{className:'rounded-xl border bg-white p-3'},h('div',{className:'text-xs text-slate-500'},label),h('strong',{className:'text-xl block mt-1'},value));
 const screenSearchText=node=>{
  if(node===null||node===undefined||typeof node==='boolean')return '';
  if(typeof node==='string'||typeof node==='number')return String(node);
  if(Array.isArray(node))return node.map(screenSearchText).join(' ');
  if(React.isValidElement(node))return [node.props&&node.props['data-search'],screenSearchText(node.props&&node.props.children)].filter(Boolean).join(' ');
  return '';
 };
 const tableFieldText=(row,headers,kind)=>{
  const cells=Array.isArray(row&&row.props&&row.props.children)?row.props.children:[row&&row.props?row.props.children:null];
  const labels=(headers||[]).map(value=>normalizeMatch(screenSearchText(value)||''));
  const indices=new Set();
  labels.forEach((label,index)=>{
   const accountColumn=kind==='account'&&(/حساب|account|دليل الحسابات|gl account|ledger account/.test(label));
   const centerColumn=kind==='costCenter'&&(/مركز.*تكلف|تكلف.*مركز|cost.?cent(er|re)|المشروع|project/.test(label)||label==='مركز'||label==='المركز');
   if(accountColumn||centerColumn)indices.add(index);
  });
  if(kind==='account'||kind==='costCenter'){
   Array.from(indices).forEach(index=>{
    if(index>0&&/(كود|code|رقم|number)/.test(labels[index-1]))indices.add(index-1);
    if(index+1<labels.length&&/(كود|code|رقم|number)/.test(labels[index+1]))indices.add(index+1);
   });
  }
  if(!indices.size)return null;
  return Array.from(indices).map(index=>screenSearchText(cells[index])).join(' ');
 };
 const tableDateValue=value=>{
  const text=String(value||'').trim();
  const iso=text.match(/(\d{4}-\d{2}-\d{2})/);
  if(iso)return iso[1];
  const local=text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if(local)return local[3]+'-'+String(local[2]).padStart(2,'0')+'-'+String(local[1]).padStart(2,'0');
  const parsed=new Date(text);
  if(Number.isNaN(parsed.getTime()))return '';
  return String(parsed.getFullYear())+'-'+String(parsed.getMonth()+1).padStart(2,'0')+'-'+String(parsed.getDate()).padStart(2,'0');
 };
 const tableDateForRow=(row,dateIndex)=>{
  if(dateIndex<0)return '';
  const cells=Array.isArray(row&&row.props&&row.props.children)?row.props.children:[row&&row.props?row.props.children:null];
  return tableDateValue(screenSearchText(cells[dateIndex]));
 };
 const table=(headers,data,scrollStyle,options)=>{
  const showSearch=!(options&&options.hideSearch),query=showSearch?normalizeMatch(screenTableSearch||''):'';
  const journalSearchScope=options&&options.journalLineFilters?screenTableSearchScope:'';
  const journalSearchAttribute=({
   accounts:'accounts',costCenters:'cost-centers',analytics:'analytics',
   invoiceNumber:'invoice-number',checkNumber:'check-number',documentNumber:'document-number',journalNumber:'journal-number'
  })[journalSearchScope]||'';
  const accountOption=screenAccountFilterOptions.find(item=>String(item.value)===String(screenAccountFilter||''))||null;
  const centerOption=screenCostCenterFilterOptions.find(item=>String(item.value)===String(screenCostCenterFilter||''))||null;
  const dateColumnIndex=(headers||[]).findIndex(value=>/(تاريخ|التاريخ|date)/i.test(screenSearchText(value)||''));
  const dateFilterVisible=dateColumnIndex>=0&&!(options&&options.hideDateFilter);
  const source=Array.isArray(data)?data:[];
  const filtered=source.filter(row=>{
   if(row&&row.props&&row.props['data-pest-statement-summary']==='true')return true;
   const scopedSearchValue=journalSearchScope?(row&&row.props&&row.props['data-pest-search-'+journalSearchAttribute]||''):screenSearchText(row);
   const rowText=normalizeMatch(scopedSearchValue);
   if(query&&!rowText.includes(query))return false;
   if(dateFilterVisible&&(screenDateFilter.from||screenDateFilter.to)){
    const rowDate=tableDateForRow(row,dateColumnIndex);
    if(!rowDate||(screenDateFilter.from&&rowDate<screenDateFilter.from)||(screenDateFilter.to&&rowDate>screenDateFilter.to))return false;
   }
   if(accountOption&&accountOption.value){
    const rawAccountText=tableFieldText(row,headers,'account');
    if(rawAccountText!==null){
     const accountText=normalizeMatch(rawAccountText),accountNeedles=[accountOption.value,accountOption.label.split(' — ').slice(1).join(' — ')].map(normalizeMatch).filter(Boolean);
     if(!accountNeedles.some(needle=>accountText.includes(needle)))return false;
    }
   }
   if(centerOption&&centerOption.value){
    const rawCenterText=tableFieldText(row,headers,'costCenter');
    if(rawCenterText!==null){
     const centerText=normalizeMatch(rawCenterText),centerNeedles=[centerOption.value,centerOption.label.split(' — ').slice(1).join(' — ')].map(normalizeMatch).filter(Boolean);
     if(!centerNeedles.some(needle=>centerText.includes(needle)))return false;
    }
   }
   return true;
  });
  const exportTitle=Array.isArray(headers)?headers.slice(0,3).join(" - "):"جدول التقرير";
  const tableScrollStyle=Object.assign({
   maxHeight:'min(62vh, 620px)',
   overflowY:'auto',
   overflowX:'auto',
   overscrollBehavior:'contain',
   scrollbarGutter:'stable'
  },options&&options.fullHeight?{maxHeight:'none',overscrollBehavior:'auto',scrollbarGutter:'auto'}:{},scrollStyle||{});
  return h('div',{'data-pest-export-scope':'table','data-pest-export-title':exportTitle,className:'min-w-0 pest-finance-table-container'},
   h('div',{className:'pest-finance-table-controls flex flex-wrap items-end justify-between gap-2 mb-2 no-print'},
    showSearch?h('div',{className:'min-w-[220px] flex-1 max-w-xl'},field(t('بحث شامل','Comprehensive search'),screenTableSearch,setScreenTableSearch,'search')):null,
    dateFilterVisible?h('div',{className:'flex flex-wrap items-end gap-2'},
     field('من تاريخ',screenDateFilter.from,value=>setScreenDateFilters(old=>Object.assign({},old,{[tab]:Object.assign({},old[tab]||{from:'',to:''},{from:value})})),'date'),
     field('إلى تاريخ',screenDateFilter.to,value=>setScreenDateFilters(old=>Object.assign({},old,{[tab]:Object.assign({},old[tab]||{from:'',to:''},{to:value})})),'date'),
     (screenDateFilter.from||screenDateFilter.to)?button('مسح فترة التاريخ',()=>setScreenDateFilters(old=>Object.assign({},old,{[tab]:{from:'',to:''}})),'muted'):null
    ):null,
    showSearch&&screenTableSearch?button(t('مسح البحث','Clear search'),()=>setScreenTableSearch(''),'muted'):null,
    h('div',{key:'gridslot','data-pest-grid-slot':'true',style:{display:'contents'}}),
    canExportFinancialReport()?h('div',{className:'flex justify-end'},exportToolbar(null,exportTitle)):null
   ),
   h('div',{role:'region','aria-label':'جدول '+exportTitle+' — مساحة تمرير مستقلة',tabIndex:0,className:'overflow-auto border border-slate-200 rounded-xl max-w-full bg-white shadow-sm pest-finance-table-wrap'+(options&&options.fullHeight?' pest-statement-table-wrap':''),style:tableScrollStyle},
    h('table',{dir:rtl?'rtl':'ltr','data-pest-grid-journal-filters':options&&options.journalLineFilters?'true':undefined,className:'w-full '+(options&&options.compact?'text-xs':'text-sm')+' text-right pest-finance-table'+(options&&options.compact?' pest-finance-table-compact':'')+(options&&options.statementStyle?' pest-statement-table':'')},
     h('thead',{className:'bg-slate-50'},h('tr',null,headers.map(x=>h('th',{key:x,className:'sticky top-0 z-10 bg-slate-50 '+(options&&options.compact?'px-2 py-2 text-xs':'p-3')+' whitespace-nowrap text-right align-middle font-extrabold text-slate-600 border-b border-slate-200'},x)))),
     h('tbody',{className:'pest-finance-table-body'},filtered.length?filtered:h('tr',null,h('td',{colSpan:headers.length,className:'p-4 text-center text-slate-400'},query?'لا توجد نتائج مطابقة للبحث':'لا توجد بيانات'))),
     options&&options.finalSummaryRow?h('tfoot',{className:'pest-finance-table-summary'},options.finalSummaryRow):null
    )
   )
  );
 };
 const statementTableOptions={statementStyle:true,fullHeight:true};
 const noticeElement=error?h('div',{className:'rounded-xl bg-rose-50 text-rose-800 border border-rose-200 p-3 text-sm'},error):notice?h('div',{className:'rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 p-3 text-sm'},notice):null;
 const saveMaster=async()=>{
  if(!canFinance(masterForm.kind==="chartOfAccounts"?"accounts":financeAreaForMaster(masterForm.kind),masterForm.code&&masterForm.originalCode?"edit":"add")&&!canFinance(masterForm.kind==="chartOfAccounts"?"accounts":financeAreaForMaster(masterForm.kind),"add")){setError("ليس لديك صلاحية إضافة هذا الكود.");return;}
  setBusy(true);setError('');try{
   const f=masterForm,item={code:f.code,name:f.name,type:f.type,nature:f.nature,parentCode:f.parentCode,isGroup:f.isGroup,subledgerType:f.subledgerType,unit:f.unit,groupCode:f.groupCode,version:f.version,projectCode:f.projectCode,warehouseCode:f.warehouseCode,taxType:f.taxType,rate:n(f.rate),effectiveFrom:f.effectiveFrom};
   await api('', 'POST',{action:'saveMaster',kind:f.kind,item});setNotice('تم حفظ الكود');setMasterForm(o=>Object.assign({},o,{code:'',name:''}));await refresh();
  }catch(e){setError(e.message||String(e));}finally{setBusy(false);}
 };
 const activeAnalyticUsers=(userDirectory||[]).filter(user=>user&&user.uid&&["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase()));
 const analyticTypeForAccount=(account,line)=>{
  const configured=String(account&&account.subledgerType||"").trim();
  if(configured)return configured;
  const normalizedName=String(account&&account.name||"").normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/[ةه]/g,"ه").replace(/ى/g,"ي").replace(/[^ء-ي]/g,"");
  if(normalizedName.includes("تاميناتمسترده")&&normalizedName.includes("الغير"))return "securityDepositParty";
  return String(line&&line.partyType||"").trim();
};
const analyticPartyLabel=type=>({customer:"العميل",vendor:"المورد",employeeCustody:"الموظف صاحب العهدة",employeeAdvance:"الموظف صاحب السلفة",partnerCurrentAccount:"الشريك",financingParty:"جهة التمويل / الدائن",securityDepositParty:"جهة التأمينات المستردة",bankAccount:"البنك"}[type]||"الطرف التحليلي");
 const isDueTrackedAccount=(account,line)=>Boolean(analyticTypeForAccount(account,line)||["1130","2140"].includes(String(account&&account.code||line&&line.accountCode||"")));
 const analyticPartyOptions=(type,accountCode,currentPartyId)=>{
  let records=[];
  if(type==="customer")records=activeClients.map(item=>({value:String(item.code||item.id),label:partyName(item)+" ("+(item.code||item.id)+")"}));
  else if(type==="vendor")records=activeVendors.map(item=>({value:String(item.code||item.id),label:partyName(item)+" ("+(item.code||item.id)+")"}));
  else if(type==="employeeCustody"||type==="employeeAdvance"){
   const registry=type==="employeeCustody"?rows(master.employeeCustodies):rows(master.employeeAdvances);
   records=registry.filter(item=>item&&item.active!==false).map(item=>({value:String(item.employeeUid||item.code),label:String(item.code||"")+" — "+String(item.name||item.employeeName||"")+(item.employeeUid?"":" — غير مربوط بمستخدم")}));
   const registeredEmployeeUids=new Set(records.map(item=>String(item.value)));
   activeAnalyticUsers.forEach(user=>{if(!registeredEmployeeUids.has(String(user.uid)))records.push({value:String(user.uid),label:(user.fullName||user.username||user.email||user.uid)+" — مستخدم بدون كود "+(type==="employeeCustody"?"عهدة":"سلفة")});});
  }
  else if(type==="partnerCurrentAccount"){
   records=(partnerCurrentAccounts||[]).filter(item=>item&&item.uid&&(!item.accountCode||String(item.accountCode)===String(accountCode))).map(item=>({value:String(item.uid),label:(item.partnerName||item.name||item.username||item.uid)+" ("+item.uid+")"}));
   const partnerIdentity=String(accountCode)==="3202"?user=>String(user.email||"").toLowerCase()==="thabetrabea@gmail.com"||String(user.username||"").toLowerCase()==="thabetrabea":String(accountCode)==="3201"?user=>String(user.username||"").toLowerCase()==="haitham ibrahim mahmoud":()=>false;
   activeAnalyticUsers.filter(partnerIdentity).forEach(user=>records.push({value:String(user.uid),label:(user.fullName||user.username||user.email||user.uid)+" ("+user.uid+")"}));
  }else if(type==="financingParty"){
   records=registeredFinancingParties.filter(item=>item&&item.active!==false).map(item=>({value:String(item.code||item.id),label:"جهة تمويل: "+partyName(item)+" ("+(item.code||item.id)+")"}));
  }else if(type==="securityDepositParty"){
   records=registeredSecurityDepositParties.filter(item=>item&&item.active!==false).map(item=>({value:String(item.code||item.id),label:"جهة تأمينات: "+partyName(item)+" ("+(item.code||item.id)+")"}));
  }else if(type==="bankAccount"){
   records=rows(master.bankAccounts).filter(item=>item&&item.active!==false).map(item=>({value:String(item.code||item.id),label:String(item.code||item.id)+" — "+String(item.name||"حساب بنكي")+" ("+String(item.currency||"EGP").toUpperCase()+")"}));
   if(!records.length)records=[{value:"BDE-EGP",label:"BDE-EGP — بنك تنمية الصادرات المصري — جنيه مصري (EGP)"},{value:"BDE-USD",label:"BDE-USD — بنك تنمية الصادرات المصري — دولار أمريكي (USD)"}];
  }
  const unique=[],seen=new Set();
  records.forEach(item=>{if(item.value&&!seen.has(String(item.value))){seen.add(String(item.value));unique.push(item);}});
  if(currentPartyId&&!seen.has(String(currentPartyId))){const employee=["employeeCustody","employeeAdvance"].includes(type)?(userDirectory||[]).find(user=>String(user.uid)===String(currentPartyId)):null;unique.unshift({value:String(currentPartyId),label:employee?"موظف محفوظ حاليًا دون كود — "+String(employee.fullName||employee.username||employee.email||currentPartyId)+" ("+currentPartyId+")":"الطرف المسجل حاليًا ("+currentPartyId+") — تحقق من بياناته"});}
  return [{value:"",label:"اختر "+analyticPartyLabel(type)},...unique];
 };
 const journalAnalyticPartyOptions=(type,accountCode,currentPartyId)=>analyticPartyOptions(type,accountCode,currentPartyId);
 const openingAnalyticOptions=(type,accountCode,currentPartyId)=>{
  let records=[];
  if(type==="customer")records=allClients.map(item=>({value:String(item.code||item.id),label:partyName(item)+" ("+(item.code||item.id)+")"}));
  else if(type==="vendor")records=allVendors.map(item=>({value:String(item.code||item.id),label:partyName(item)+" ("+(item.code||item.id)+")"}));
  else if(type==="employeeCustody"||type==="employeeAdvance"){
   const registry=type==="employeeCustody"?rows(master.employeeCustodies):rows(master.employeeAdvances);
   records=registry.filter(item=>item).map(item=>({value:String(item.employeeUid||item.code),label:String(item.code||"")+" — "+String(item.name||item.employeeName||"")+(item.employeeUid?"":" — غير مربوط بمستخدم")+(item.active===false?" — غير نشط":"")}));
  }
  else if(type==="partnerCurrentAccount"){
   records=(partnerCurrentAccounts||[]).filter(item=>item&&item.uid&&(!item.accountCode||String(item.accountCode)===String(accountCode))).map(item=>({value:String(item.uid),label:(item.partnerName||item.name||item.username||item.uid)+" ("+item.uid+")"}));
   const partnerIdentity=String(accountCode)==="3202"?user=>String(user.email||"").toLowerCase()==="thabetrabea@gmail.com"||String(user.username||"").toLowerCase()==="thabetrabea":String(accountCode)==="3201"?user=>String(user.username||"").toLowerCase()==="haitham ibrahim mahmoud":()=>false;
   (userDirectory||[]).filter(user=>user&&user.uid&&partnerIdentity(user)).forEach(user=>records.push({value:String(user.uid),label:(user.fullName||user.username||user.email||user.uid)+" ("+user.uid+")"}));
  }else if(type==="financingParty"){
   records=registeredFinancingParties.map(item=>({value:String(item.code||item.id),label:"جهة تمويل: "+partyName(item)+" ("+(item.code||item.id)+")"+(item.active===false?" — غير نشط":"")}));
  }else if(type==="securityDepositParty"){
   records=registeredSecurityDepositParties.map(item=>({value:String(item.code||item.id),label:"جهة تأمينات: "+partyName(item)+" ("+(item.code||item.id)+")"+(item.active===false?" — غير نشط":"")}));
  }else if(type==="bankAccount"){
   records=rows(master.bankAccounts).filter(item=>item&&item.active!==false).map(item=>({value:String(item.code||item.id),label:String(item.code||item.id)+" — "+String(item.name||"حساب بنكي")+" ("+String(item.currency||"EGP").toUpperCase()+")"}));
   const existingBankCodes=new Set(records.map(item=>String(item.value)));
   if(!existingBankCodes.has("BDE-EGP"))records.unshift({value:"BDE-EGP",label:"BDE-EGP — بنك تنمية الصادرات المصري — جنيه مصري (EGP)"});
   if(!existingBankCodes.has("BDE-USD"))records.push({value:"BDE-USD",label:"BDE-USD — بنك تنمية الصادرات المصري — دولار أمريكي (USD)"});
  }
  const unique=[],seen=new Set();
  records.forEach(item=>{if(item.value&&!seen.has(String(item.value))){seen.add(String(item.value));unique.push(item);}});
  if(currentPartyId&&!seen.has(String(currentPartyId))){const employee=["employeeCustody","employeeAdvance"].includes(type)?(userDirectory||[]).find(user=>String(user.uid)===String(currentPartyId)):null;unique.unshift({value:String(currentPartyId),label:employee?"موظف محفوظ حاليًا دون كود — "+String(employee.fullName||employee.username||employee.email||currentPartyId)+" ("+currentPartyId+")":"طرف محفوظ حاليًا ("+currentPartyId+") — تحقق من بياناته"});}
  return [{value:"",label:"اختر "+analyticPartyLabel(type)},...unique];
};
 const openJournalModal=doc=>{
  // The editor is rendered inside the journal tab, including when opened from inventory.
  setTab("journal");
  if(canFinance("inventory","view")&&!inventoryMovementsLoaded)void loadInventoryMovements();
  const normalizedLines=(doc.lines||[]).map(line=>{
   const account=posting.find(item=>String(item.code)===String(line.accountCode));
   const analyticType=analyticTypeForAccount(account,line);
   if(analyticType==="financingParty"){
    const saved=registeredFinancingParties.find(item=>String(item.code||item.id)===String(line.partyId||""));
    const matched=matchFinancingPartyFromText([line.description,doc.description,doc.reference].join(" "))||saved;
    return Object.assign({},line,{partyType:"financingParty",partyId:matched?String(matched.code||matched.id):""});
   }
   return Object.assign({},line,{partyType:analyticType,partyId:analyticType==="bankAccount"?(line.partyId||"BDE-EGP"):(line.partyId||"")});
  });
  setJournalModalAutoBalance(null);
  setJournalModal(Object.assign({},doc));
  setJournalModalDraft({id:doc.id,sourceId:doc.sourceId||"",journalId:doc.journalId||"",type:doc.type||"journal",number:doc.number||doc.journalNumber||'',date:doc.date||today(),description:doc.description||"",reference:doc.reference||"",checkNumber:doc.checkNumber||"",invoiceNumber:doc.invoiceNumber||"",documentNumber:doc.documentNumber||"",currency:doc.currency||"EGP",sourceType:doc.sourceType||"manual",openingBalance:doc.openingBalance===true,inventoryMovementChange:doc.inventoryMovementChange||null,projectCode:doc.projectCode||"",reversalOf:doc.reversalOf||"",revisionOf:doc.revisionOf||"",revisionNotes:doc.revisionNotes||"",reviewReason:doc.reviewReason||doc.reason||"",errors:Array.isArray(doc.errors)?doc.errors.slice():[],warnings:Array.isArray(doc.warnings)?doc.warnings.slice():[],acknowledgeSourceWarnings:Boolean(doc.sourceWarningsAcknowledgedAt),pendingRevisionId:doc.pendingRevisionId||"",revisedByJournalId:doc.revisedByJournalId||"",reversalJournalId:doc.reversalJournalId||"",reversedByJournalId:doc.reversedByJournalId||"",status:doc.status||"posted",lines:normalizedLines});
 };
 const inventoryMovementJournalIds=movement=>{
  const values=[
   movement&&movement.journalId,movement&&movement.invoiceJournalId,
   movement&&movement.costOfGoodsSoldJournalId,movement&&movement.inventoryAdjustmentJournalId,
   movement&&movement.adjustmentJournalId,movement&&movement.stockIssueId,
   movement&&movement.unpostJournalId,movement&&movement.reversedByJournalId,
   movement&&movement.reversalJournalId
  ];
  return Array.from(new Set(values.map(value=>String(value||"").trim()).filter(Boolean)));
 };
 const journalInventoryMovementsFor=draft=>{
  if(!draft||!canFinance("inventory","view"))return [];
  const journalIds=new Set([
   draft.id,draft.journalId,draft.sourceId,draft.reversalOf,draft.reversalJournalId,
   draft.reversedByJournalId,draft.relatedJournalId,draft.relatedCogsJournalId,draft.cogsJournalId
  ].map(value=>String(value||"").trim()).filter(Boolean));
  const movementIds=new Set([
   draft.inventoryMovementChange&&draft.inventoryMovementChange.movementId,
   draft.inventoryMovementReversal&&draft.inventoryMovementReversal.movementId
  ].map(value=>String(value||"").trim()).filter(Boolean));
  const sourceType=String(draft.sourceType||""),sourceId=String(draft.sourceId||"");
  return inventoryMovements.filter(movement=>{
   if(!movement||typeof movement!=="object")return false;
   const movementId=String(movement.id||"");
   if(movementId&&movementIds.has(movementId))return true;
   if(inventoryMovementJournalIds(movement).some(id=>journalIds.has(id)))return true;
   if(sourceId&&sourceType==="invoice"&&[
    movement.invoiceId,movement.sourceInvoiceId,movement.sourcePurchaseInvoiceId,movement.sourceSalesInvoiceId
   ].some(value=>String(value||"")===sourceId))return true;
   if(sourceId&&sourceType==="creditNote"&&String(movement.creditNoteId||"")===sourceId)return true;
   if(sourceType==="stockIssue"&&[
    movement.stockIssueId,movement.journalId
   ].some(value=>String(value||"")===String(draft.id||"")))return true;
   if(draft.reversalOf&&inventoryMovementJournalIds(movement).includes(String(draft.reversalOf)))return true;
   return false;
  });
 };
 const openInventoryMovementDetails=movement=>{
  if(!movement||!canFinance("inventory","view"))return;
  setJournalModal(null);setJournalModalDraft(null);setTab("inventory");
  setInventoryMovementModal(Object.assign({},movement,{mode:"viewMovement",movement}));
 };
 const canOpenInventoryLinkedJournal=()=>canFinance("journal","view")||canFinance("reports","view")||canFinance("partyStatements","view");
 const openInventoryLinkedJournal=async journalId=>{
  const key=String(journalId||"").trim();
  if(!key)return;
  if(!canOpenInventoryLinkedJournal()){
   setError("يلزم توفر صلاحية عرض القيود لفتح القيد المرتبط بحركة المخزون.");
   return;
  }
  const cached=[...journalRecords,...documents,...periodJournals,...balanceJournals].find(record=>
   record&&(!record.type||record.type==="journal")&&String(record.id||"")===key&&Array.isArray(record.lines)
  );
  if(cached){openJournalModal(Object.assign({},cached,{type:"journal"}));return;}
  setBusy(true);setError("");
  try{
   const result=await api("?resource=document&id="+encodeURIComponent(key));
   if(!result||!result.item)throw new Error("تعذر العثور على القيد المرتبط بحركة المخزون.");
   openJournalModal(Object.assign({},result.item,result.sourceDetails?{sourceDetails:result.sourceDetails}:{}));
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const updateJournalModalLine=(index,key,value)=>{
  if((key==="debit"||key==="credit")&&journalModalDraft){
   const balanced=rebalanceJournalLines(journalModalDraft.lines||[],index,key,value,journalModalAutoBalance);
   setJournalModalDraft(old=>Object.assign({},old,{lines:balanced.lines}));
   setJournalModalAutoBalance(balanced.autoCell);
   return;
  }
  setJournalModalDraft(old=>Object.assign({},old,{lines:(old.lines||[]).map((line,i)=>{if(i!==index)return line;const next=Object.assign({},line,{[key]:value}),account=posting.find(item=>String(item.code)===String(next.accountCode)),type=analyticTypeForAccount(account,next);if(key==="description"&&type==="financingParty"){const match=matchFinancingPartyFromText([value,old.description,old.reference].join(" "));Object.assign(next,{partyType:"financingParty",partyId:match?String(match.code||match.id):""});}return next;})}));
 };
 const updateJournalModalAccount=(index,accountCode)=>setJournalModalDraft(old=>Object.assign({},old,{lines:(old.lines||[]).map((line,i)=>{if(i!==index)return line;const currentAccount=posting.find(item=>String(item.code)===String(line.accountCode)),nextAccount=posting.find(item=>String(item.code)===String(accountCode)),currentType=analyticTypeForAccount(currentAccount,line),nextType=analyticTypeForAccount(nextAccount,{}),keepParty=Boolean(nextType&&currentType===nextType&&line.partyId),matched=nextType==="financingParty"?matchFinancingPartyFromText([line.description,old.description,old.reference].join(" ")):null;return Object.assign({},line,{accountCode,partyType:nextType,partyId:nextType==="bankAccount"?"BDE-EGP":matched?String(matched.code||matched.id):keepParty?line.partyId:""});})}));
 const saveJournalModal=async()=>{
  if(!journalModalDraft)return;
  const draft=journalModalDraft;
  const pendingReview=draft.type==="journal"&&["pending_review","needs_correction"].includes(draft.status);
  const stockIssueDraft=draft.type==="journal"&&draft.sourceType==="stockIssue"&&draft.status==="draft";
  const openedFromReview=tab==="review"&&pendingReview;
  const archiveCorrection=draft.sourceType==="legacyImport";
  if(!pendingReview&&!stockIssueDraft){setError("القيد المرحّل لا يُعدّل مباشرة. استخدم «تعديل القيد» لإنشاء نسخة مراجعة مرتبطة بالأصل.");return;}
  if(stockIssueDraft?!canFinance("inventory","edit")&&!canFinance("inventory","add"):!canFinance("review","edit")){setError(stockIssueDraft?"ليس لديك صلاحية تعديل مسودة إذن الصرف.":"ليس لديك صلاحية تعديل القيود داخل المراجعة.");return;}
  const missingAnalytic=(draft.lines||[]).map((line,index)=>({line,index,account:posting.find(item=>String(item.code)===String(line.accountCode))})).map(item=>Object.assign({},item,{analyticType:analyticTypeForAccount(item.account,item.line)})).find(item=>item.analyticType&&!String(item.line.partyId||"").trim());
  if(missingAnalytic){setError("السطر "+(missingAnalytic.index+1)+": الحساب "+missingAnalytic.account.code+" — "+missingAnalytic.account.name+" يتطلب اختيار "+analyticPartyLabel(missingAnalytic.analyticType)+". اختر الطرف من قائمة الطرف التحليلي قبل الحفظ.");return;}
  setBusy(true);setError("");
  try{
   const result=await api("","POST",{action:"updateReviewJournal",id:draft.id,acknowledgeSourceWarnings:draft.acknowledgeSourceWarnings===true,journal:{date:draft.date,description:draft.description,reference:draft.reference,checkNumber:draft.checkNumber||"",invoiceNumber:draft.invoiceNumber||"",documentNumber:draft.documentNumber||"",revisionNotes:draft.revisionNotes||""},lines:draft.lines});
   const archiveMoved=archiveCorrection&&result.status==="pending_review";
   const archiveStillNeedsCorrection=archiveCorrection&&result.status==="needs_correction";
   const operationNotice=stockIssueDraft?"تم حفظ تعديلات قيد إذن الصرف في المسودة. لم يُرسل القيد للمراجعة ولم يتغير رصيد المخزون.":result.status==="posted"?"تم تصحيح القيد وترحيله بنجاح وتحديث الأستاذ والفترات.":archiveMoved?"تم تصحيح قيد الأرشيف ونقله إلى قائمة المراجعة والاعتماد؛ لن يعود إلى قائمة الاستكمال.":archiveStillNeedsCorrection?"ما زالت هناك أسباب تصحيح: "+(result.errors||[]).join("، "):"تم حفظ التعديلات. حالة القيد الحالية: "+status(result.status||"pending_review")+".";
   setNotice(operationNotice);
   setJournalModal(null);setJournalModalDraft(null);
   let screenRefreshOk=true;
   try{
    if(!await refresh({silent:true,keepBusy:true}))screenRefreshOk=false;
    if(stockIssueDraft){
     setTab("inventory");
     const detail=await api("?resource=document&id="+encodeURIComponent(draft.id));
     if(detail&&detail.item)setStockIssueDetail(detail.item);
    }else if(result.status==="posted"){
     setTab("journal");
    }else if(archiveMoved||result.status==="pending_review"&&openedFromReview){
     setTab("review");
     const queue=await refreshReviewQueue(true);
     if(queue){
      const queued=queue.find(row=>String(row.id)===String(draft.id));
      await openReviewItem(queued||{id:draft.id});
     }else screenRefreshOk=false;
    }else if(archiveStillNeedsCorrection){
     setTab("legacyImport");
    }else if(result.status==="needs_correction"){
     setTab("journal");
     const detail=await api("?resource=document&id="+encodeURIComponent(draft.id));
     if(detail.item)openJournalModal(detail.item);
    }
    if(!await loadPeriod({silent:true,keepBusy:true}))screenRefreshOk=false;
   }catch(refreshError){
    screenRefreshOk=false;
    console.warn("Journal edit succeeded, but refreshing the displayed data failed:",String(refreshError&&refreshError.message||refreshError));
   }
   if(!screenRefreshOk)setNotice(operationNotice+" تم حفظ التعديلات على الخادم، لكن تعذر تحديث بعض بيانات الشاشة بعد الحفظ. لا تكرر العملية؛ اضغط «تحديث البيانات» بعد عودة الاتصال.");
  }catch(error){
   let recovered=false;
   if(/تعذر الاتصال بخادم الحسابات|Could not reach the financial API/i.test(String(error&&error.message||error))){
    try{
     const verification=await api("?resource=document&id="+encodeURIComponent(draft.id));
     const current=verification&&verification.item;
     const previousUpdatedAt=Number(draft.updatedAt||draft.createdAt||0),currentUpdatedAt=Number(current&&current.updatedAt||0);
     if(current&&String(current.id||"")===String(draft.id)&&currentUpdatedAt>previousUpdatedAt){
      const recoveredNotice="تم التحقق من الخادم: تم حفظ تعديل القيد بالفعل. الحالة الحالية: "+status(current.status||"غير محددة")+". لا تعِد الحفظ مرة أخرى.";
      setJournalModal(null);setJournalModalDraft(null);
      setTab(current.status==="draft"&&current.sourceType==="stockIssue"?"inventory":current.status==="posted"?"journal":archiveCorrection&&current.status==="needs_correction"?"legacyImport":openedFromReview?"review":"journal");
      setNotice(recoveredNotice);
      let refreshed=await refresh({silent:true,keepBusy:true});
      if(!await loadPeriod({silent:true,keepBusy:true}))refreshed=false;
      if(!refreshed)setNotice(recoveredNotice+" تعذر تحديث الشاشة؛ استخدم «تحديث البيانات» بعد عودة الاتصال.");
      recovered=true;
     }
    }catch(verificationError){console.warn("Could not verify journal edit after a transport failure:",String(verificationError&&verificationError.message||verificationError));}
   }
   if(!recovered)setError(error.message||String(error));
  }
  finally{setBusy(false);}
 };
  const renderReviewJournalEditor=()=>{
  const draft=journalModalDraft,stockIssueDraft=Boolean(draft&&draft.type==="journal"&&draft.sourceType==="stockIssue"&&draft.status==="draft");
  if((tab!=="review"&&!(stockIssueDraft&&(tab==="inventory"||tab==="journal")))||!journalModal||!journalModalDraft)return null;
  const editable=draft.type==="journal"&&((["pending_review","needs_correction"].includes(draft.status)&&canFinance("review","edit"))||(stockIssueDraft&&(canFinance("inventory","edit")||canFinance("inventory","add"))))&&!draft.inventoryMovementChange;
  const lines=Array.isArray(draft.lines)?draft.lines:[];
  const debit=lines.reduce((sum,line)=>sum+n(line.debit),0),credit=lines.reduce((sum,line)=>sum+n(line.credit),0),difference=debit-credit;
  const editLine=(index,key,value)=>updateJournalModalLine(index,key,value);
  const headerField=(label,value,onChange,type)=>h("label",{className:"block min-w-0 text-[11px] font-semibold leading-tight text-slate-600"},
   h("span",{className:"block truncate"},label),
   h("input",{type:type||"text",value:value==null?"":value,onChange:event=>onChange(event.target.value),disabled:!editable,step:"any",className:"mt-0.5 h-8 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-normal text-slate-800 focus:border-blue-500 focus:outline-none"})
  );
  const lineCards=lines.map((line,index)=>{
   const account=posting.find(item=>String(item.code)===String(line.accountCode)),analyticType=analyticTypeForAccount(account,line),analyticOptions=analyticType?journalAnalyticPartyOptions(analyticType,line.accountCode,line.partyId):[];
   return h("div",{key:index,className:"grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border bg-slate-50 p-3"},
    h("div",{className:"md:col-span-3 min-w-0"},selectWithAdd("كود / اسم الحساب",line.accountCode||"",value=>{
     const selectedAccount=posting.find(item=>String(item.code)===String(value));
     const currentLine=(journalModalDraft.lines||[])[index]||{},currentAccount=posting.find(item=>String(item.code)===String(currentLine.accountCode));
     const currentType=analyticTypeForAccount(currentAccount,currentLine),nextType=analyticTypeForAccount(selectedAccount,{});
     const keepParty=Boolean(nextType&&currentType===nextType&&currentLine.partyId);
     setJournalModalDraft(old=>Object.assign({},old,{lines:(old.lines||[]).map((row,i)=>i===index?Object.assign({},row,{accountCode:value,partyType:nextType,partyId:nextType==="bankAccount"?"BDE-EGP":keepParty?row.partyId||"":""}):row)}));
    },posting.map(item=>({value:item.code,label:item.code+" — "+item.name})),"chartOfAccounts",undefined,"review-journal-"+String(draft.id)+"-line-"+index+"-account")),
    h("div",{className:"md:col-span-2"},field("البيان",line.description||"",value=>editLine(index,"description",value))),
    h("div",{className:"md:col-span-1 pest-resizable-number"},field("مدين",line.debit??"",value=>editLine(index,"debit",value),"number")),
    h("div",{className:"md:col-span-1 pest-resizable-number"},field("دائن",line.credit??"",value=>editLine(index,"credit",value),"number")),
    h("div",{className:"md:col-span-1"},selectWithAdd("مركز التكلفة",line.costCenterId||"",value=>editLine(index,"costCenterId",value),[{value:"",label:"بدون مركز تكلفة"}].concat(activeCenters.map(item=>({value:item.code,label:item.code+" — "+item.name}))),"costCenters",undefined,"review-journal-"+String(draft.id)+"-line-"+index+"-center")),
    h("div",{className:"md:col-span-2"},analyticType?analyticPickerWithAdd("الطرف التحليلي — "+analyticPartyLabel(analyticType),analyticType,line.partyId||"",value=>{editLine(index,"partyId",value);editLine(index,"partyType",analyticType);},analyticOptions,"review-journal-"+String(draft.id)+"-line-"+index+"-party",[line.description,draft.description,draft.reference].join(" ")):h("div",{className:"rounded-lg border border-dashed border-slate-300 bg-white p-2 text-xs text-slate-500"},"هذا الحساب لا يتطلب طرفًا تحليليًا")),
    h("div",{className:"md:col-span-1"},field("كود المشروع",line.projectCode||"",value=>editLine(index,"projectCode",value))),
    h("div",{className:"md:col-span-1 flex items-end"},button("حذف السطر",()=>{setJournalModalDraft(old=>Object.assign({},old,{lines:(old.lines||[]).filter((row,i)=>i!==index)}));setJournalModalAutoBalance(previous=>previous?(previous.index===index?null:previous.index>index?Object.assign({},previous,{index:previous.index-1}):previous):null);},"danger",!editable))
   );
  });
  const reviewHeaderSection=h("section",{className:"pest-journal-subsection"},
   h("div",{className:"pest-journal-subsection-heading"},h("div",null,h("h4",null,"بيانات رأس القيد"),h("p",null,"يمكن تعديل التاريخ والمرجع وأرقام الشيك والفاتورة والمستند والبيان قبل الاعتماد."))),
   h("div",{className:"grid grid-cols-3 gap-x-2 gap-y-1.5 min-w-0"},
    headerField("تاريخ القيد",draft.date||"",value=>setJournalModalDraft(old=>Object.assign({},old,{date:value})),"date"),
    headerField("المرجع",draft.reference||"",value=>setJournalModalDraft(old=>Object.assign({},old,{reference:value}))),
    headerField("رقم الشيك",draft.checkNumber||"",value=>setJournalModalDraft(old=>Object.assign({},old,{checkNumber:value}))),
    headerField("رقم الفاتورة",draft.invoiceNumber||"",value=>setJournalModalDraft(old=>Object.assign({},old,{invoiceNumber:value}))),
    headerField("رقم المستند",draft.documentNumber||"",value=>setJournalModalDraft(old=>Object.assign({},old,{documentNumber:value}))),
    headerField("بيان القيد",draft.description||"",value=>setJournalModalDraft(old=>Object.assign({},old,{description:value})))
   )
  );
  const reviewLinesSection=h("section",{className:"pest-journal-subsection"},
   h("div",{className:"pest-journal-subsection-heading"},h("div",null,h("h4",null,"سطور القيد المحاسبي"),h("p",null,"راجع الحساب والبيان والطرف التحليلي ومركز التكلفة وقيم المدين والدائن. يُستكمل الفرق تلقائيًا في خانة فارغة، ويمكنك تعديل القيمة يدويًا.")),button("إضافة سطر جديد",()=>setJournalModalDraft(old=>Object.assign({},old,{lines:(old.lines||[]).concat([{accountCode:"6100",description:"",debit:0,credit:0,costCenterId:draft.projectCode||"",projectCode:draft.projectCode||"",partyType:"",partyId:""}])})),"primary",!editable||lines.length>=(draft.sourceType==="legacyImport"?500:draft.openingBalance?2000:100))),
   h("div",{className:"space-y-2"},lineCards.length?lineCards:h("p",{className:"text-sm text-rose-700"},"القيد لا يحتوي على سطور. أضف سطرين على الأقل.")),
   h("div",{className:"grid grid-cols-1 sm:grid-cols-3 gap-2 border-t bg-slate-50 p-3 text-sm rounded-lg"},
    h("b",null,"إجمالي المدين: "+fmt(debit)),h("b",null,"إجمالي الدائن: "+fmt(credit)),
    h("b",{className:Math.abs(difference)<0.01?"text-emerald-700":"text-rose-700"},"الفرق: "+fmt(difference))
   )
  );
  const reviewAttachmentsSection=h("section",{className:"pest-journal-subsection"},
   h("div",{className:"pest-journal-subsection-heading"},h("div",null,h("h4",null,"مرفقات القيد"),h("p",null,"اعرض المرفقات الموجودة أو أضف ملفات جديدة إلى القيد الجاري مراجعته."))),
   h("div",{className:"flex flex-wrap items-center gap-2"},
    statementAttachmentAction(draft)||h("span",{className:"text-xs text-slate-500"},"لا توجد مرفقات مرتبطة بهذا القيد."),
    journalAttachmentUploadControl(draft)
   )
  );
  const reviewJournalSections=panel("بيانات القيد ومرفقاته","بيانات الرأس والسطور والمرفقات مجمعة في نموذج واحد دون فصلها إلى لوحات مستقلة.",h("div",{className:"pest-journal-form space-y-4"},reviewHeaderSection,h("div",{className:"pest-journal-section-divider"}),reviewLinesSection,h("div",{className:"pest-journal-section-divider"}),reviewAttachmentsSection));
  return h("div",{className:"fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3",onClick:()=>{if(!busy){setJournalModal(null);setJournalModalDraft(null);}}},
   h("section",{className:"w-full max-w-6xl max-h-[94vh] overflow-y-auto rounded-2xl bg-white p-4 md:p-6 shadow-2xl space-y-4",onClick:event=>event.stopPropagation()},
    h("div",{className:"flex flex-wrap items-center justify-between gap-3"},
     h("div",null,h("h3",{className:"font-extrabold text-xl"},stockIssueDraft?"تعديل قيد إذن الصرف: "+(draft.number||draft.id):"تعديل قيد المراجعة: "+(draft.number||draft.id)),h("p",{className:"text-xs text-slate-500 mt-1"},"يمكن تعديل الحساب والبيان والمدين والدائن ومركز التكلفة والطرف وبيانات كل صنف قبل إرسال القيد للمراجعة.")),
     button("إغلاق",()=>{setJournalModal(null);setJournalModalDraft(null);},"muted",busy)
    ),
    reviewJournalSections,
    h("div",{className:"flex flex-wrap gap-2 text-xs"},
     h("span",{className:"rounded-full bg-slate-100 px-3 py-1"},"المصدر: "+(draft.sourceType||"manual")),
     h("span",{className:"rounded-full bg-amber-50 text-amber-800 px-3 py-1"},"الحالة: "+status(draft.status)),
     h("span",{className:"rounded-full bg-indigo-50 text-indigo-800 px-3 py-1"},"العملة: EGP")
    ),
    draft.status==="needs_correction"||draft.reviewReason||(draft.errors||[]).length?h("div",{className:"rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 space-y-1"},h("strong",null,"أسباب حاجة القيد إلى التصحيح"),draft.reviewReason?h("p",null,draft.reviewReason):null,(draft.errors||[]).length?h("ul",{className:"list-disc pr-5"},(draft.errors||[]).map((reason,index)=>h("li",{key:index},reason))):null):null,
    (draft.warnings||[]).length?h("div",{className:"rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"},h("strong",null,"ملاحظات الفحص"),h("ul",{className:"list-disc pr-5"},draft.warnings.map((reason,index)=>h("li",{key:index},reason)))):null,
    draft.sourceType==="journalRevision"?h("label",{className:"block text-sm font-bold"},"ملاحظات التعديل / سبب إرجاع القيد",h("textarea",{value:draft.revisionNotes||"",onChange:event=>setJournalModalDraft(old=>Object.assign({},old,{revisionNotes:event.target.value})),rows:3,disabled:!editable,className:"mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal"})):null,
    draft.sourceType==="legacyImport"&&(draft.warnings||[]).length?h("div",{className:"rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2"},h("b",{className:"text-amber-900"},"ملاحظات المصدر التي يجب مراجعتها قبل الاعتماد"),h("ul",{className:"list-disc pr-5 text-sm text-amber-900"},(draft.warnings||[]).map((warning,index)=>h("li",{key:index},warning))),h("label",{className:"flex items-start gap-2 text-sm font-bold text-amber-950"},h("input",{type:"checkbox",checked:Boolean(draft.acknowledgeSourceWarnings||draft.sourceWarningsAcknowledgedAt),disabled:!editable,onChange:event=>setJournalModalDraft(old=>Object.assign({},old,{acknowledgeSourceWarnings:event.target.checked}))}),"أؤكد أنني راجعت ملاحظات هذا القيد وصححت تصنيفه أو تحققت من صحته، ويمكن إرساله للمراجعة والاعتماد.")):null,
    h("p",{className:"rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"},stockIssueDraft?"هذه مسودة إذن صرف. حفظ التعديلات لا يرسلها للمراجعة ولا يغيّر المخزون؛ استخدم زر «ترحيل للمراجعة» من قسم الصرف المخزني بعد الانتهاء. ولن يتغير رصيد المخزون إلا بعد الاعتماد.":"التعديل لا يرحّل القيد ولا يغيّر أي رصيد. سيظل القيد في قائمة المراجعة، ولن يظهر أثره في الأستاذ أو القوائم إلا بعد اعتماده بنجاح وبعد اجتياز التحقق المحاسبي."),
    h("div",{className:"flex flex-wrap justify-end gap-2"},
     button("إلغاء",()=>{setJournalModal(null);setJournalModalDraft(null);},"muted",busy),
     button(stockIssueDraft?"حفظ تعديلات المسودة":draft.status==="needs_correction"&&(!draft.sourceType||draft.sourceType==="manual")?"حفظ التصحيح وترحيل القيد":"حفظ التعديلات وإبقاء القيد للمراجعة",saveJournalModal,"primary",busy||!editable)
    )
   )
  );
 };
 const startJournalRevision=async(doc,mode)=>{
  if(!doc||!canFinance("journal","edit")||!canFinance("review","edit")){setError("تعديل القيود المرحلة يتطلب صلاحية تعديل اليومية وصلاحية تعديل المراجعة.");return;}
  const sourceType=doc.sourceType||"manual";
  if(sourceType!=="manual"){setError("هذا القيد مرتبط بمستند مصدر. يجب تعديل الفاتورة أو السند أو حركة العهدة الأصلية حتى لا تختل أرصدة المخزون والأطراف.");return;}
  if(doc.pendingRevisionId||doc.revisedByJournalId||doc.reversalJournalId||doc.reversedByJournalId){setError("هذا القيد لديه تعديل معلّق أو تعديل/عكس سابق؛ راجع القيد المرتبط قبل إنشاء طلب جديد.");return;}
  const actionLabel=mode==="return"?"إرجاع القيد للمراجعة":"تعديل القيد";
  if(!window.confirm(actionLabel+" "+(doc.number||doc.id)+"؟ سيتم إنشاء نسخة مراجعة مستقلة مرتبطة بالقيد الأصلي. سيظل القيد الأصلي وأثره في الأستاذ كما هما حتى اعتماد التعديل."))return;
  setStatementJournalId('');
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"createJournalRevision",id:doc.id,mode});
   await refresh();await loadPeriod();
   if(mode==="edit"){
    setNotice("تم فتح نسخة تعديل القيد وإرسالها لمسار المراجعة. عدّل الحسابات والقيم وأضف الملاحظات ثم احفظها.");
    setTab('journal');
    openJournalModal(result.item);
   }else{
    setJournalModal(null);setJournalModalDraft(null);setTab("review");
    const queue=await refreshReviewQueue(true);
    await openReviewItem((queue||[]).find(item=>item.id===result.id)||{id:result.id});
    setNotice("تم إرجاع القيد إلى قائمة المراجعة كنسخة مرتبطة بالأصل. يمكن للمراجع تعديلها أو إعادتها للتصحيح أو اعتمادها.");
   }
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const reverseJournal=async doc=>{
  if(!doc||!canFinance("journal","add")){setError("ليس لديك صلاحية إنشاء قيد عكسي.");return;}
  if(!window.confirm("إنشاء قيد عكسي للقيد "+(doc.id||"")+"؟ سيُرسل القيد العكسي للمراجعة، ولن يتغير القيد الأصلي قبل الاعتماد."))return;
  setStatementJournalId('');
  setBusy(true);setError("");
  try{
   const result=await api("","POST",{action:"reverseJournal",id:doc.id});
   setNotice("تم إنشاء القيد العكسي "+result.id+" وإرساله للمراجعة.");
   setJournalModal(null);setJournalModalDraft(null);await refresh();setTab(canFinance("review","view")?"review":"journal");
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const cancelJournal=async doc=>{
  if(!doc||!canFinance("journal","edit")){setError("ليس لديك صلاحية إلغاء القيد.");return;}
  if(!window.confirm("إلغاء القيد "+(doc.id||"")+"؟ سيُزال من قائمة المراجعة مع الاحتفاظ بسجل الإلغاء."))return;
  setStatementJournalId('');
  setBusy(true);setError("");
  try{
   await api("","POST",{action:"cancelJournal",id:doc.id,reason:"إلغاء من شاشة القيود اليومية"});
   setNotice("تم إلغاء القيد وإزالته من قائمة المراجعة.");
   setJournalModal(null);setJournalModalDraft(null);await refresh();
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
const unpostJournalDocument=async(doc)=>{
   if(!doc||!canFinance("journal","delete")||!canFinance("review","edit")){setError("فك الترحيل يتطلب صلاحية حذف القيود وصلاحية تعديل المراجعة.");return;}
   const related=[...(journalRecords||[]),...(documents||[])].filter(item=>item&&item.type==="journal"&&(
    String(item.id||"")===String(doc.id||"")||
    String(item.reversalOf||"")===String(doc.id||"")||
    String(item.revisionOf||"")===String(doc.id||"")||
    [item.reversalJournalId,item.reversedByJournalId,item.pendingRevisionId,item.revisedByJournalId].some(value=>String(value||"")===String(doc.id||""))
   ));
   const sourceType=String(doc.sourceType||"manual");
   const linkedText=related.length>1?" سيتم فك ترحيل "+related.length+" قيود مرتبطة.":"";
   const invoiceText=sourceType==="invoice"?" وستعود الفاتورة المصدر إلى قائمة المراجعة بعد إزالة القيد القديم وأثره المحاسبي والمخزني.":"";
   const note=sourceType==="invoice"?"أي قيد عكسي مرتبط بالفاتورة سيُلغى مع عملية فك الترحيل، ويعاد إنشاء المعالجة بعد مراجعة الفاتورة واعتمادها من جديد.":"ستعود القيود اليدوية والقيود العكسية/التعديلات المرتبطة إلى قائمة المراجعة.";
   if(!window.confirm("فك ترحيل القيد "+(doc.number||doc.id)+"؟"+linkedText+invoiceText+"\n"+note+"\nسيتم إزالة الأثر من الأستاذ العام وكشوف الأطراف ومراكز التكلفة والفترات مع الاحتفاظ بسجل التدقيق. لن يتم حذف المستند نهائيًا."))return;
   setStatementJournalId('');
   setBusy(true);setError('');setNotice('');
   try{
    const result=await api('', 'POST',{action:'unpostJournal',id:doc.id,reason:"فك الترحيل من سجل القيود اليومية وإعادة المستند إلى المراجعة"});
    setJournalModal(null);setJournalModalDraft(null);
    await refresh();await loadPeriod();
    if(result.primaryReviewId&&canFinance("review","view")){
     setTab("review");
     const queue=await refreshReviewQueue(true);
     const item=(queue||[]).find(row=>String(row.id)===String(result.primaryReviewId));
     if(item)await openReviewItem(item);else await openReviewItem({id:result.primaryReviewId});
     setNotice("تم فك ترحيل المجموعة المحاسبية وإعادة "+(result.returnedInvoiceIds&&result.returnedInvoiceIds.length?"الفاتورة":"القيد")+" إلى قائمة المراجعة. راجع المستند ثم اعتمده لإعادة الترحيل.");
    }else{
     setTab("journal");
     setNotice("تم فك ترحيل "+(result.unpostedIds||[]).length+" قيد/قيود وإزالة أثرها من الأستاذ وإعادتها لمسار المراجعة.");
    }
    if(Array.isArray(result.warnings)&&result.warnings.length)setNotice((result.warnings||[]).join(" · "));
   }catch(error){setError(error.message||String(error));}
   finally{setBusy(false);}
  };
  const deleteJournalDocument=async(doc)=>{
   if(!canFinance("journal","delete")){setError("ليس لديك صلاحية حذف القيود اليومية.");return;}
   const posted=doc.status==="posted"||journalRecords.some(item=>String(item.id)===String(doc.id)&&item.status==="posted");
   const sourceType=doc.sourceType||"manual",sourceId=String(doc.sourceId||"");
   const sourceInvoice=sourceType==="invoice"?documents.find(item=>String(item.id)===sourceId&&item.type==="invoice"):null;
   const debit=(doc.lines||[]).reduce((sum,line)=>sum+n(line.debit),0),credit=(doc.lines||[]).reduce((sum,line)=>sum+n(line.credit),0);
   const accountLines=(doc.lines||[]).map(line=>String(line.accountCode||"")+" — "+((accounts.find(item=>String(item.code)===String(line.accountCode))||{}).name||"")).filter(Boolean).join("، ");
   const effect=[
    "تأكيد حذف القيد نهائيًا؟",
    "رقم القيد: "+String(doc.number||doc.id||"—")+" | التاريخ: "+String(doc.date||"—"),
    "المصدر: "+journalSourceLabel(doc)+(sourceId?" ("+sourceId+")":""),
    "إجمالي المدين: "+fmt(debit)+" ج.م | إجمالي الدائن: "+fmt(credit)+" ج.م",
    "الحسابات المتأثرة: "+(accountLines||"غير محدد"),
    "سيتم حذف القيد من دفتر الأستاذ والفترة وكشوف الأطراف ومراكز التكلفة، مع الاحتفاظ بنسخة منه في سجل التدقيق."
   ];
   const linkedRefs=[doc.reversalJournalId,doc.reversedByJournalId,doc.revisedByJournalId,doc.pendingRevisionId,doc.reversalOf,doc.revisionOf].filter(Boolean).map(String);
   const knownJournals=[...(journalRecords||[]),...(documents||[])],linkedRecords=new Map();
   knownJournals.forEach(item=>{
    if(!item||!item.id||String(item.id)===String(doc.id))return;
    const itemId=String(item.id);
    if(linkedRefs.includes(itemId)||String(item.reversalOf||"")===String(doc.id)||String(item.revisionOf||"")===String(doc.id))linkedRecords.set(itemId,item);
   });
   if(linkedRecords.size){
    const linkedText=[...linkedRecords.values()].map(item=>String(item.number||item.id)+" ("+(item.status||"غير محدد")+")").join("، ");
    effect.push("سيتم حذف القيد الأصلي وكل القيود المرتبطة به، بما فيها قيد العكس أو التعديل، وإزالة آثارها المحاسبية وطلبات مراجعتها: "+linkedText+".");
   }else if(linkedRefs.length){
    effect.push("هذا القيد مرتبط بقيد أصلي أو عكسي/تعديل؛ سيبحث النظام عن السجلات المرتبطة ويحذفها ضمن نفس العملية.");
   }
   if(sourceType==="legacyImport"&&!posted)effect.push("سيتم مسح القيد المستورد من أرشيف القيود وقائمة المراجعة نهائيًا، مع الاحتفاظ بنسخة كاملة منه في سجل التدقيق.");
   if(sourceType!=="manual"&&posted)effect.push("سيتم إلغاء الأثر المحاسبي للمستند المصدر مباشرة، ولن يتم إنشاء قيد عكسي بانتظار المراجعة.");
   if(sourceType==="invoice"&&posted){
    const stockLines=(sourceInvoice&&sourceInvoice.lines||[]).filter(line=>line&&line.kind==="stock");
    effect.push("الفاتورة المصدر: "+String(sourceInvoice&&sourceInvoice.number||sourceId)+" — سيتم تعليمها كملغاة محاسبيًا وإلغاء حركات المخزون المرتبطة بها.");
    if(stockLines.length)effect.push("عدد بنود المخزون: "+stockLines.length+" — سيتم تعديل كميات وقيم الأصناف في المخازن. إذا كانت هناك مبيعات أو صرف لاحق، قد يظهر رصيد سالب ويجب مراجعة التسوية المخزنية.");
    effect.push("لن يمنع وجود حركات مخزنية لاحقة تنفيذ الحذف بعد تأكيدك؛ سيُسجل أثر هذه الحركات في سجل التدقيق.");
   }
   if(!window.confirm(effect.join("\n")))return;
   setBusy(true);setError('');
   try{
    const result=await api('', 'POST',{action:'deleteJournal',id:doc.id,reason:"حذف مباشر بعد إظهار الأثر المحاسبي"});
    const warningText=Array.isArray(result.inventoryWarnings)&&result.inventoryWarnings.length?" تنبيه المخزون: "+result.inventoryWarnings.join(" | "):"";
    const deletionNotice=(result.deleted?"تم مسح القيد وكل القيود المرتبطة به ("+(result.deletedIds||[doc.id]).length+" قيد/قيود). تم تحديث الأستاذ والفترات وحفظ نسخة تدقيقية.":"تعذر تأكيد حذف القيد.")+(result.sourceCancelled?" تم إلغاء المستند المصدر محاسبيًا.":"")+warningText;
    setNotice(deletionNotice);
    setJournalModal(null);setJournalModalDraft(null);setSelected(null);
    let screenRefreshOk=true;
    if(!await refresh({silent:true,keepBusy:true}))screenRefreshOk=false;
    if(!await loadPeriod({silent:true,keepBusy:true}))screenRefreshOk=false;
    if(!screenRefreshOk)setNotice(deletionNotice+" تم الحذف على الخادم، لكن تعذر تحديث بعض بيانات الشاشة. اضغط تحديث البيانات بعد عودة الاتصال.");
   }
   catch(e){setError(e.message||String(e));}
   finally{setBusy(false);}
  };
const submitJournal=async()=>{
  if(!canFinance("journal",journal.id?"edit":"add")){setError("ليس لديك صلاحية حفظ أو تعديل القيود اليومية.");return;}
  const missingAnalytic=(journal.lines||[]).map((line,index)=>({line,index,account:posting.find(account=>String(account.code)===String(line.accountCode))})).find(item=>item.account&&item.account.subledgerType&&!String(item.line.partyId||"").trim());
  if(missingAnalytic){setError("السطر "+(missingAnalytic.index+1)+": الحساب "+missingAnalytic.account.code+" — "+missingAnalytic.account.name+" يتطلب اختيار "+analyticPartyLabel(missingAnalytic.analyticType)+". اختر الطرف التحليلي قبل الحفظ.");return;}
  setBusy(true);setError('');
  try{
   const payload=Object.assign({},journal),selectedFiles=journalFiles.slice();
   const result=await api('', 'POST',Object.assign({action:'submitJournal'},payload));
   let attachmentResult={uploaded:0,failures:[]};
   if(selectedFiles.length){
    if(result.id)attachmentResult=await uploadJournalAttachments(selectedFiles,{id:result.id,type:'journal',status:result.status},{keepBusy:true,quiet:true});
    else attachmentResult={uploaded:0,failures:selectedFiles.map(file=>(file.name||'ملف')+': لم يرجع الخادم رقم القيد لربط المرفق.')};
   }
   const saveMessage=result.status==='pending_review'?'تم إرسال القيد إلى المراجعة':'تم حفظ القيد مع أخطاء: '+(result.errors||[]).join('، ');
   const attachmentMessage=attachmentResult.uploaded?' تم رفع '+attachmentResult.uploaded+' مرفق وربطها بالقيد بنجاح.':'';
   setNotice(saveMessage+attachmentMessage);
   if(result.status==='pending_review'){setJournal({id:'',date:today(),description:'',reference:'',checkNumber:'',invoiceNumber:'',documentNumber:'',currency:'EGP',lines:[{accountCode:'6100',description:'',debit:'',credit:'',costCenterId:'',partyType:'',partyId:''},{accountCode:'1110',description:'',debit:'',credit:'',costCenterId:'',partyType:'',partyId:''}]});setJournalAutoBalance(null);}
   else setJournal(old=>Object.assign({},old,{id:result.id}));
   setJournalFiles([]);
   await refresh();
   const manualSalesCustomerLine=(payload.lines||[]).some(line=>String(line.accountCode||"")==="1210"&&String(line.partyType||"")==="customer"&&n(line.debit)>0);
   const manualSalesRevenueLine=(payload.lines||[]).some(line=>{const account=posting.find(item=>String(item.code)===String(line.accountCode));return account&&account.type==="revenue"&&n(line.credit)>0;});
   if(result.status==="pending_review"&&manualSalesCustomerLine&&manualSalesRevenueLine&&!payload.sourceType){
    void openStockIssueFromSalesJournal(Object.assign({},payload,result,{id:result.id,type:"journal",status:result.status}));
   }
   if(attachmentResult.failures.length)setError('تم حفظ القيد، لكن تعذر رفع بعض المرفقات: '+attachmentResult.failures.join(' · ')+'. افتح القيد من قائمته واستخدم «إضافة مرفق للقيد» لإعادة رفع الملفات المتبقية.');
  }catch(e){setError(e.message||String(e));}
  finally{setBusy(false);}
 };
 const submitInvoice=async()=>{
  if(!canFinance("invoices",invoice.id?"edit":"add")){setError("ليس لديك صلاحية إرسال أو تعديل الفواتير.");return;}
  setBusy(true);setError('');
  try{
   const payload=invoicePayload();
   const result=await api('', 'POST',Object.assign({action:'submitInvoice'},payload));
   const queued=['pending_review','duplicate_review'].includes(result.status);
   let attachmentError='',savedAttachment=null;
   if(result.id&&invoiceFile){
    try{
     savedAttachment=await saveInvoiceAttachment(invoiceFile,result.id);
     setInvoiceFile(null);
    }catch(e){
     attachmentError=e.message||String(e);
     await api('', 'POST',{action:'setAttachmentUploadStatus',documentId:result.id,status:'pending',fileName:invoiceFile.name||'',error:attachmentError}).catch(()=>null);
    }
   }
   if(queued){
    setInvoice(blankInvoice(invoice.type));
    setInvoiceTypeManuallySelected(false);
    setInvoiceFile(null);setInvoicePartySearch('');setOcrSuggestions({party:null,items:[]});setInvoiceCodingModalOpen(false);
    setTab(canFinance("review","view")?'review':'invoices');
    setSelected(Object.assign({},payload,{id:result.id,type:'invoice',invoiceType:payload.type,status:result.status,duplicateOf:result.duplicateOf||'',warnings:result.warnings||[],total:result.totals&&result.totals.total||0,createdAt:Date.now(),attachments:savedAttachment?{[savedAttachment.id]:savedAttachment}:{},attachmentUploadStatus:attachmentError?'pending':'',attachmentFileName:attachmentError&&invoiceFile?invoiceFile.name:'',attachmentUploadError:attachmentError}));
    setNotice(attachmentError
     ?'تم حفظ الفاتورة وإدراجها في قائمة المراجعة بنجاح. تعذر رفع المرفق حاليًا؛ افتح الفاتورة من المراجعة واختر إعادة رفع المرفق.'
     :'تم حفظ الفاتورة وإرسالها للمراجعة. سيتم إنشاء وترحيل القيد بعد الاعتماد.');
   }else{
    setInvoice(o=>Object.assign({},o,{id:result.id}));
    setNotice('الفاتورة محفوظة وتحتاج تصحيح: '+(result.errors||[]).join('، ')+(attachmentError?' · تعذر رفع المرفق: '+attachmentError:'')+'. لم تدخل قائمة المراجعة؛ استكمل الأخطاء ثم أرسلها مرة أخرى.');
   }
   await refresh();
   if(queued&&canFinance("review","view")){
    setTab('review');
    setSelected(old=>old&&old.id===result.id?Object.assign({},old,{attachmentUploadStatus:attachmentError?'pending':'',attachmentFileName:attachmentError&&invoiceFile?invoiceFile.name:'',attachmentUploadError:attachmentError,attachments:savedAttachment?Object.assign({},old.attachments||{},{[savedAttachment.id]:savedAttachment}):old.attachments||{}}):old);
   }
  }catch(e){setError(e.message||String(e));}
  finally{setBusy(false);}
 };
 const loadInvoicePdfJs=async()=>{
  if(window.pdfjsLib)return window.pdfjsLib;
  if(!window.__pestInvoicePdfJsPromise){
   window.__pestInvoicePdfJsPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.async=true;
    script.onload=()=>window.pdfjsLib?resolve(window.pdfjsLib):reject(new Error('مكتبة PDF لم تكتمل.'));
    script.onerror=()=>reject(new Error('تعذر تحميل قارئ PDF. تحقق من الاتصال بالإنترنت ثم أعد المحاولة.'));
    document.head.appendChild(script);
   });
  }
  return window.__pestInvoicePdfJsPromise;
 };
 const readInvoiceFileAsDataUrl=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('تعذرت قراءة ملف الفاتورة.'));reader.readAsDataURL(file);
 });
 const readImage=async file=>{
  const selectedFile=file||invoiceFile;
  if(!selectedFile){setError('اختر صورة أو ملف PDF للفاتورة أولاً.');return;}
  const isPdf=selectedFile.type==='application/pdf'||/\.pdf$/i.test(selectedFile.name||'');
  const isImage=['image/jpeg','image/png','image/webp'].includes(String(selectedFile.type||'').toLowerCase());
  if(!isPdf&&!isImage){setError('الصيغ المدعومة للقراءة: PDF وJPG وPNG وWebP.');return;}
  setBusy(true);setError('');setNotice(isPdf?'جارٍ فتح ملف PDF وتحليل صفحاته...':'جارٍ قراءة صورة الفاتورة...');
  try{
   const expenseAccounts=posting.filter(account=>account.type==='expense').map(account=>({code:account.code,name:account.name}));
   const pageResults=[],pdfPageTexts=[];let totalPdfPages=0,pagesRead=0;
   if(isPdf){
    const pdfjs=await loadInvoicePdfJs();
    pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf=await pdfjs.getDocument({data:new Uint8Array(await selectedFile.arrayBuffer())}).promise;
    if(!pdf.numPages)throw new Error('ملف PDF لا يحتوي على صفحات.');
    totalPdfPages=pdf.numPages;
    const pagesToRead=Math.min(pdf.numPages,12);pagesRead=pagesToRead;
    for(let pageNumber=1;pageNumber<=pagesToRead;pageNumber++){
     setNotice('جارٍ تحليل صفحة '+pageNumber+' من '+pagesToRead+'...');
     const page=await pdf.getPage(pageNumber);
     const textContent=await page.getTextContent();
     const pageText=(textContent.items||[]).map(item=>item.str||'').filter(Boolean).join(' ').replace(/\\s+/g,' ').trim();
     pdfPageTexts.push(pageText);
     let result;
     if(pageText.length>=100){
      result=await api('', 'POST',{action:'ocrText',text:pageText,pageNumber,totalPages:pdf.numPages,expenseAccounts});
     }else{
      const baseViewport=page.getViewport({scale:1});
      const scale=Math.min(2.25,1500/Math.max(baseViewport.width,baseViewport.height));
      const viewport=page.getViewport({scale:Math.max(1,scale)});
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      const context=canvas.getContext('2d',{alpha:false});
      if(!context)throw new Error('تعذر تجهيز صفحة PDF للتحليل.');
      await page.render({canvasContext:context,viewport}).promise;
      const image=canvas.toDataURL('image/jpeg',0.86);
      canvas.width=0;canvas.height=0;
      result=await api('', 'POST',{action:'ocr',image,pageNumber,totalPages:pdf.numPages,expenseAccounts});
     }
     pageResults.push(Object.assign({},result.extracted||{},parseEtaInvoiceParties(pageText)));
    }
   }else{
    const image=await readInvoiceFileAsDataUrl(selectedFile);
    const result=await api('', 'POST',{action:'ocr',image,pageNumber:1,totalPages:1,expenseAccounts});
    pageResults.push(result.extracted||{});
   }
   const x={items:[]};
   ['type','number','date','partyName','taxNumber','issuerName','issuerTaxNumber','recipientName','recipientTaxNumber','currency','netTotal','taxRate','taxAmount','total','discount'].forEach(key=>{
    pageResults.forEach(page=>{if(page&&page[key]!==undefined&&page[key]!==null&&page[key]!=='')x[key]=page[key];});
   });
   pageResults.forEach(page=>{if(Array.isArray(page&&page.items))x.items.push(...page.items);});
   const internalInvoiceNumber=pdfPageTexts.map(parseInternalInvoiceNumber).find(Boolean);
   if(internalInvoiceNumber)x.number=internalInvoiceNumber;
   const modelDirection=x.type==='sales'?'sales':x.type==='purchase'?'purchase':'';
   const detectedDirection=detectEtaInvoiceDirection(x);
   const nextType=invoiceTypeManuallySelected?invoice.type:(detectedDirection||invoice.type);
   const directionMismatch=Boolean(detectedDirection&&detectedDirection!==nextType);
   const targetPartyType=nextType==='purchase'?'vendor':'customer',partyList=targetPartyType==='vendor'?allVendors:allClients;
   const identifiedPartyDirection=detectedDirection||modelDirection;
   const extractedParty=String((identifiedPartyDirection==='purchase'?x.issuerName:identifiedPartyDirection==='sales'?x.recipientName:'')||x.partyName||'').trim();
   const taxNumber=String((identifiedPartyDirection==='purchase'?x.issuerTaxNumber:identifiedPartyDirection==='sales'?x.recipientTaxNumber:'')||x.taxNumber||'').trim();
   const partyTax=p=>normalizeTaxRegistrationNumber(p.taxNumber||p.taxRegistrationNumber||p.registrationNumber||p.registrationNo||p.vatNumber||p.taxId||'');
   const matchedParty=directionMismatch?null:(partyList.find(p=>taxNumber&&partyTax(p)===normalizeTaxRegistrationNumber(taxNumber))||partyList.find(p=>normalizeMatch(partyName(p))===normalizeMatch(extractedParty)));
   const unmatchedItems=[];
   const extractedLines=Array.isArray(x.items)?x.items.map((line,index)=>{
    const description=String(line.description||'').trim();
    const service=line.kind==='service'||line.suggestedKind==='service';
    const suggestedExpense=posting.find(account=>account.type==='expense'&&String(account.code)===String(line.suggestedExpenseCode||line.expenseAccountCode||''));
    const matchedItem=!service&&items.find(item=>normalizeMatch(item.code)===normalizeMatch(line.itemCode)||normalizeMatch(item.name)===normalizeMatch(description));
    if(description&&!service&&!matchedItem)unmatchedItems.push({index,name:description,code:nextCode('ITM',items)});
    return {description,kind:service?'service':'stock',itemCode:matchedItem?matchedItem.code:'',quantity:String(line.quantity||1),unit:line.unit||'قطعة',unitPrice:String(line.unitPrice==null?'':line.unitPrice),discount:String(line.discount||''),accountCode:suggestedExpense?suggestedExpense.code:'6100',incomeAccountCode:'4200',costCenterId:'',warehouseCode:'default'};
   }):[];
   setInvoice(old=>Object.assign({},old,{
    type:nextType,number:x.number||old.number,date:x.date||old.date,partyId:matchedParty?(matchedParty.code||matchedParty.id):'',
    partyName:extractedParty||old.partyName,partyTaxNumber:matchedParty?partyTaxNumber(matchedParty):taxNumber||old.partyTaxNumber,currency:x.currency||old.currency,
    taxCode:defaultVatCodeForInvoice(nextType),taxType:vatTypeForInvoice(nextType),
    taxRate:'14',
    taxAmount:x.taxAmount==null?'':String(x.taxAmount),discount:x.discount==null?old.discount:String(x.discount),
    lines:extractedLines.length?extractedLines:old.lines
   }));
   setInvoicePartySearch(extractedParty);
   const detectedCodingSuggestions={party:extractedParty&&!matchedParty&&!directionMismatch?{name:extractedParty,taxNumber,partyType:targetPartyType,code:nextCode(targetPartyType==='vendor'?'VND':'CUS',partyList)}:null,items:unmatchedItems};
   setOcrSuggestions(detectedCodingSuggestions);
   setInvoiceCodingModalOpen(Boolean(detectedCodingSuggestions.party||(detectedCodingSuggestions.items||[]).length));
   const pageSummary=isPdf?'اكتملت قراءة '+pagesRead+' من '+totalPdfPages+' صفحة PDF.':'اكتملت قراءة صورة الفاتورة.';
   const detectedLabel=detectedDirection==='purchase'?'فاتورة مشتريات لصالح الشركة':detectedDirection==='sales'?'فاتورة مبيعات صادرة من الشركة':'';
   const directionNotice=detectedDirection
    ?' تم التعرف على '+detectedLabel+' لأن الرقم الضريبي للشركة '+companyTaxRegistrationNumber()+' ظهر في خانة '+(detectedDirection==='purchase'?'Recipients (To) / المستلم':'Issuer (From) / المُصدر')+'.'+(invoiceTypeManuallySelected&&directionMismatch?' لكن تم الإبقاء على اختيارك اليدوي وعدم تغييره.':invoiceTypeManuallySelected?' تم الالتزام باختيارك اليدوي.':' وتم ضبط نوع الفاتورة تلقائيًا.')
    :(modelDirection&&modelDirection!==nextType?' تنبيه: اقتراح النموذج اختلف عن نوع الفاتورة المختار؛ تم الالتزام باختيارك اليدوي.':'');
   const codingCount=(detectedCodingSuggestions.party?1:0)+(detectedCodingSuggestions.items||[]).length;
   const codingNotice=codingCount?' تم العثور على '+codingCount+' سجل غير مسجل؛ فُتحت شاشة مراجعة التكويد.':' لم يتم العثور على طرف أو صنف يحتاج إلى تكويد جديد.';
   setNotice(pageSummary+directionNotice+codingNotice+' راجع بيانات الطرف والبنود والحسابات قبل الإرسال.'+(isPdf?' تم الاحتفاظ بملف PDF الأصلي لربطه بالفاتورة.':'')+(isPdf&&totalPdfPages>pagesRead?' تنبيه: تم تحليل أول 12 صفحة فقط؛ راجع الصفحات المتبقية يدويًا.':''));
  }catch(e){setError('تعذرت قراءة الفاتورة آليًا: '+(e.message||String(e))+' ويمكنك استكمال البيانات يدويًا.');}
  finally{setBusy(false);}
 };
 const saveReviewInvoice=async()=>{
  if(!selected||selected.type!=="invoice"||!canFinance("review","edit")){setError("ليس لديك صلاحية تعديل بيانات الفاتورة أثناء المراجعة.");return;}
  setBusy(true);setError('');
  try{
   const payload={invoiceType:selected.invoiceType,date:selected.date,number:selected.number,partyId:selected.partyId,partyName:selected.partyName,partyTaxNumber:selected.partyTaxNumber,currency:selected.currency,taxCode:defaultVatCodeForInvoice(selected.invoiceType),taxType:vatTypeForInvoice(selected.invoiceType),taxRate:14,taxAmount:selected.taxAmount,otherTaxes:selected.otherTaxes||[],discount:selected.discount,projectCode:selected.projectCode,journalLineOverrides:selected.journalLineOverrides||{}};
   const result=await api('', 'POST',{action:'updateReviewInvoice',id:selected.id,invoice:payload,lines:selected.lines||[],manualJournalLines:selected.manualJournalLines||[]});
   setNotice((result.errors||[]).length?'تم حفظ تصحيحات الفاتورة. ما زالت هناك نواقص ظاهرة للمراجعة قبل الاعتماد.':'تم حفظ التصحيحات وأصبحت الفاتورة جاهزة للاعتماد.');
   await refreshReviewQueue(true);
   await openReviewItem({id:selected.id});
  }catch(e){setError(e.message||String(e));}
  finally{setBusy(false);}
 };
 const renderReviewInvoiceJournalEditor=()=>{
  const doc=selected,purchase=doc.invoiceType==="purchase",overrides=doc.journalLineOverrides||{},manual=Array.isArray(doc.manualJournalLines)?doc.manualJournalLines:[];
  const sourceLines=Array.isArray(doc.lines)?doc.lines:[];
  const baseValues=sourceLines.map(line=>Math.max(0,n(line.quantity)*n(line.unitPrice)-n(line.discount||0)));
  const subtotal=baseValues.reduce((sum,value)=>sum+value,0),invoiceDiscount=n(doc.discount||0);
  let remainingDiscount=invoiceDiscount;
  const amounts=baseValues.map((value,index)=>{const share=index===baseValues.length-1?remainingDiscount:(subtotal>0?Math.round(invoiceDiscount*value/subtotal*100)/100:0);remainingDiscount=Math.round((remainingDiscount-share)*100)/100;return Math.max(0,Math.round((value-share)*100)/100);});
  const net=doc.totals&&doc.totals.net!==undefined?n(doc.totals.net):amounts.reduce((sum,value)=>sum+value,0);
  const vat=doc.totals&&doc.totals.vat!==undefined?n(doc.totals.vat):(doc.taxAmount!==undefined&&doc.taxAmount!==null&&String(doc.taxAmount)!==""?n(doc.taxAmount):net*n(doc.taxRate||14)/100);
  const otherTaxes=Array.isArray(doc.otherTaxes)?doc.otherTaxes:[];
  const otherTotal=otherTaxes.reduce((sum,tax)=>sum+(tax.amount!==""&&tax.amount!==null&&tax.amount!==undefined?n(tax.amount):net*n(tax.rate||0)/100),0);
  const total=doc.totals&&doc.totals.total!==undefined?n(doc.totals.total):n(doc.total||net+vat+otherTotal);
  const rows=[];
  const add=(key,row)=>{const override=overrides[key]||{};if(override.deleted===true)return;rows.push(Object.assign({key},row,override));};
  sourceLines.forEach((line,index)=>{
   const value=amounts[index]||0,stock=line.kind==="stock";
   add("invoiceLine:"+index,{accountCode:purchase?(stock?"1300":line.accountCode||"6100"):(stock?"4100":line.incomeAccountCode||"4200"),description:line.description||("بند فاتورة "+(index+1)),debit:purchase?value:0,credit:purchase?0:value,costCenterId:line.costCenterId||doc.projectCode||""});
  });
  if(vat)add("primaryVat",{accountCode:purchase?"1410":"2110",description:purchase?"ضريبة مدخلات 14%":"ضريبة مخرجات 14%",debit:purchase?vat:0,credit:purchase?0:vat,costCenterId:""});
  otherTaxes.forEach((tax,index)=>{const value=tax.amount!==""&&tax.amount!==null&&tax.amount!==undefined?n(tax.amount):net*n(tax.rate||0)/100;if(value)add("otherTax:"+index,{accountCode:tax.accountCode||"",description:tax.description||("ضريبة / رسم إضافي "+(index+1)),debit:purchase?value:0,credit:purchase?0:value,costCenterId:""});});
  const partyType=purchase?"vendor":"customer",partyAccount=purchase?"281":"1210";
  add("party",{accountCode:partyAccount,description:purchase?"فاتورة مشتريات — "+(doc.number||""):"فاتورة مبيعات — "+(doc.number||""),debit:purchase?0:total,credit:purchase?total:0,partyType,partyId:doc.partyId||"",costCenterId:doc.projectCode||""});
  const advanceCode=purchase?"1240":"2130";
  const advance=balanceFlat.filter(line=>line.accountCode===advanceCode&&line.partyType===partyType&&String(line.partyId||"")===String(doc.partyId||"")).reduce((sum,line)=>sum+(purchase?n(line.debit)-n(line.credit):n(line.credit)-n(line.debit)),0);
  const applied=Math.min(total,Math.max(0,advance));
  if(applied>0.009){
   rows.push({key:"systemAdvanceControl",accountCode:partyAccount,description:"تسوية دفعة مقدمة "+(purchase?"للمورد":"من العميل"),debit:purchase?applied:0,credit:purchase?0:applied,partyType,partyId:doc.partyId||"",readOnly:true});
   rows.push({key:"systemAdvance",accountCode:advanceCode,description:"تسوية رصيد الدفعة المقدمة",debit:purchase?0:applied,credit:purchase?applied:0,partyType,partyId:doc.partyId||"",readOnly:true});
  }
  if(!purchase){
   const inventoryBalances=master.inventory&&master.inventory.balances||{};
   sourceLines.forEach((line,index)=>{if(line.kind!=="stock")return;const warehouse=String(line.warehouseCode||"default"),stock=inventoryBalances[warehouse]&&inventoryBalances[warehouse][line.itemCode]||{},cost=Math.round(n(line.quantity)*n(stock.averageCost||0)*100)/100;if(cost>0.009){rows.push({key:"systemCogs:"+index,accountCode:"5100",description:"تكلفة مبيعات "+(line.description||""),debit:cost,credit:0,readOnly:true});rows.push({key:"systemInventory:"+index,accountCode:"1300",description:"صرف مخزون "+(line.description||""),debit:0,credit:cost,readOnly:true});}});
  }
  manual.forEach((line,index)=>rows.push(Object.assign({key:"manual:"+index,manual:true},line)));
  const debit=rows.reduce((sum,line)=>sum+n(line.debit),0),credit=rows.reduce((sum,line)=>sum+n(line.credit),0),difference=debit-credit;
  const updateOverride=(key,fieldName,value)=>setSelected(old=>{const next=Object.assign({},old),map=Object.assign({},next.journalLineOverrides||{}),row=Object.assign({},map[key]||{});row[fieldName]=value;map[key]=row;next.journalLineOverrides=map;return next;});
  const updateManual=(index,fieldName,value)=>setSelected(old=>Object.assign({},old,{manualJournalLines:(old.manualJournalLines||[]).map((line,i)=>i===index?Object.assign({},line,{[fieldName]:value}):line)}));
  const updateReviewInvoiceAccount=(line,value)=>{
   const selectedAccount=posting.find(item=>String(item.code)===String(value));
   const nextType=analyticTypeForAccount(selectedAccount,{})||(String(value)==="2120"?partyType:"");
   if(line.manual){
    const index=Number(line.key.split(":")[1]);
    setSelected(old=>Object.assign({},old,{manualJournalLines:(old.manualJournalLines||[]).map((entry,i)=>{
     if(i!==index)return entry;
     const oldAccount=posting.find(item=>String(item.code)===String(entry.accountCode||""));
     const oldType=String(entry.partyType||analyticTypeForAccount(oldAccount,entry)||"");
     const keepParty=Boolean(nextType&&oldType===nextType&&entry.partyId);
     const partyId=nextType?(keepParty?String(entry.partyId):(nextType===partyType?String(old.partyId||""):"")):"";
     return Object.assign({},entry,{accountCode:String(value),partyType:nextType,partyId});
    })}));
    return;
   }
   const key=line.key,match=/^invoiceLine:(\d+)$/.exec(key);
   setSelected(old=>{
    const overrides=Object.assign({},old.journalLineOverrides||{}),current=Object.assign({},overrides[key]||{});
    const oldAccount=posting.find(item=>String(item.code)===String(current.accountCode||line.accountCode||""));
    const oldType=String(current.partyType||analyticTypeForAccount(oldAccount,line)||"");
    const keepParty=Boolean(nextType&&oldType===nextType&&current.partyId);
    const partyId=nextType?(keepParty?String(current.partyId):(nextType===partyType?String(old.partyId||""):"")):"";
    overrides[key]=Object.assign({},current,{accountCode:String(value),partyType:nextType,partyId});
    const lines=(old.lines||[]).map((source,index)=>{
     if(!match||Number(match[1])!==index||!purchase||source.kind!=="stock"||!selectedAccount||selectedAccount.type!=="expense")return source;
     return Object.assign({},source,{kind:"service",accountCode:String(value)});
    });
    return Object.assign({},old,{journalLineOverrides:overrides,lines});
   });
  };
  const accountChoices=posting.map(account=>({value:account.code,label:account.code+" — "+account.name}));
  const centerChoices=[{value:"",label:"بدون مركز تكلفة"},...activeCenters.map(center=>({value:center.code,label:center.code+" — "+center.name}))];
  const analyticSummary=line=>{
   const account=posting.find(item=>String(item.code)===String(line.accountCode)),type=analyticTypeForAccount(account,line);
   if(!type)return h("div",{className:"rounded-lg border border-dashed border-slate-200 bg-slate-50 p-2 text-xs text-slate-400"},"بدون طرف تحليلي");
   const options=analyticPartyOptions(type,line.accountCode,line.partyId),choice=options.find(item=>String(item.value)===String(line.partyId||""));
   return h("div",{className:"min-w-0 rounded-lg border border-blue-100 bg-blue-50 p-2 text-xs"},h("div",{className:"text-[10px] font-bold text-blue-700"},"الطرف التحليلي — "+analyticPartyLabel(type)),h("div",{className:"mt-1 break-words font-bold text-slate-800"},choice?choice.label:(line.partyId||"غير محدد")));
  };
  const rowEditor=line=>{
   if(line.readOnly)return h("div",{key:line.key,className:"grid grid-cols-1 md:grid-cols-12 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs items-center"},
    h("div",{className:"md:col-span-2 font-bold"},line.accountCode),
    h("div",{className:"md:col-span-3"},line.description),
    h("div",{className:"md:col-span-3"},analyticSummary(line)),
    h("div",{className:"md:col-span-2"}, "مدين: "+fmt(line.debit)),
    h("div",{className:"md:col-span-2"}, "دائن: "+fmt(line.credit))
   );
   const manualRow=Boolean(line.manual),update=(fieldName,value)=>manualRow?updateManual(Number(line.key.split(":")[1]),fieldName,value):updateOverride(line.key,fieldName,value);
   return h("div",{key:line.key,className:"grid grid-cols-1 md:grid-cols-12 gap-2 rounded-lg border border-slate-200 bg-white p-2 items-end"},
    h("div",{className:"md:col-span-2"},selectWithAdd("الحساب",line.accountCode||"",value=>updateReviewInvoiceAccount(line,value),accountChoices,"chartOfAccounts",undefined,"review-invoice-account-"+line.key)),
    h("div",{className:"md:col-span-2"},field("البيان",line.description||"",value=>update("description",value))),
    h("div",{className:"md:col-span-1"},field("مدين",line.debit==null?"":String(line.debit),value=>update("debit",value),"number")),
    h("div",{className:"md:col-span-1"},field("دائن",line.credit==null?"":String(line.credit),value=>update("credit",value),"number")),
    h("div",{className:"md:col-span-1"},select("مركز التكلفة",line.costCenterId||"",value=>update("costCenterId",value),centerChoices)),
    h("div",{className:"md:col-span-4"},analyticSummary(line)),
    h("div",{className:"md:col-span-1"},manualRow?button("حذف",()=>setSelected(old=>Object.assign({},old,{manualJournalLines:(old.manualJournalLines||[]).filter((item,i)=>i!==Number(line.key.split(":")[1]))})),"danger"):button("حذف",()=>updateOverride(line.key,"deleted",true),"danger"))
   );
  };
  return panel("قيد اليومية المقترح","عدّل الحساب والبيان ومركز التكلفة والمبالغ، واحذف السطور غير اللازمة أو أضف سطرًا يدويًا. لن يتم الترحيل إلا إذا كان القيد متوازنًا وصالحًا محاسبيًا.",h("div",{className:"space-y-2"},
   h("div",{className:"flex flex-wrap gap-3 rounded-md bg-slate-50 p-2 text-xs font-bold"},h("span",null,"مدين: "+fmt(debit)),h("span",null,"دائن: "+fmt(credit)),h("span",{className:Math.abs(difference)>0.01?"text-rose-700":"text-emerald-700"},"الفرق: "+fmt(difference))),
   rows.map(rowEditor),
   h("div",{className:"flex flex-wrap items-center gap-2"},button("＋ إضافة سطر للقيد",()=>setSelected(old=>Object.assign({},old,{manualJournalLines:(old.manualJournalLines||[]).concat([{accountCode:"6100",description:"",debit:0,credit:0,costCenterId:"",partyType:"",partyId:""}])})),"muted"),button("حفظ القيد المقترح",saveReviewInvoice,"primary",busy||Math.abs(difference)>0.01||rows.length<2)),
   !purchase?h("p",{className:"text-[11px] text-slate-500"},"تكلفة المبيعات وصرف المخزون يعيد النظام حسابهما عند الاعتماد باستخدام متوسط تكلفة المخزون الساري وقت الترحيل."):null
  ));
 };
 const saveReviewCash=async(journalLines)=>{
  if(!selected||selected.type!=="cash"||!canFinance("review","edit")){setError("ليس لديك صلاحية تعديل قيد حركة الخزينة.");return;}
  setBusy(true);setError("");
  try{
   const lines=Array.isArray(journalLines)?journalLines:(selected.journalLines||[]);
   const result=await api("","POST",{action:"updateReviewCash",id:selected.id,journalLines:lines});
   setSelected(old=>old&&old.id===selected.id?Object.assign({},old,{journalLines:result.journalLines,journalBalance:result.balance}):old);
   setNotice("تم حفظ تعديل قيد سند الخزينة. راجع توازن القيد قبل الاعتماد.");
   await refreshReviewQueue(true);
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const renderReviewCashJournalEditor=()=>{
  const doc=selected,movement=doc.movementType||"",amount=n(doc.amount),cashCode=doc.cashAccountCode||"1110";
  const incoming=["customer_receipt","supplier_refund","other_receipt","vat_refund","bank_to_cash","employee_custody_return","employee_advance_recovery"].includes(movement);
  const partyType=movement==="customer_receipt"||movement==="customer_refund"?"customer":"vendor";
  const controlCode=partyType==="customer"?"1210":"281";
  const partyBalance=balanceFlat.filter(line=>line.accountCode===controlCode&&line.partyType===partyType&&String(line.partyId||"")===String(doc.partyId||"")).reduce((sum,line)=>sum+(partyType==="customer"?n(line.debit)-n(line.credit):n(line.credit)-n(line.debit)),0);
  const linkedOpen=n(doc.linkedInvoiceOutstanding||0);
  const settled=Math.min(amount,Math.max(0,doc.linkedInvoiceId?linkedOpen:partyBalance)),remainder=Math.max(0,amount-settled);
  const suggested=(()=>{
   const rows=[],add=(accountCode,debit,credit,description,subledgerType,subledgerId)=>rows.push({accountCode:String(accountCode||""),debit:n(debit),credit:n(credit),description:description||doc.description||"",partyType:subledgerType||"",partyId:subledgerId||"",costCenterId:doc.costCenterId||doc.projectCode||""});
   if(movement==="customer_receipt"){add(cashCode,amount,0,doc.description);if(settled)add("1210",0,settled,"تحصيل مديونية العميل","customer",doc.partyId);if(remainder)add("2130",0,remainder,"دفعة مقدمة من العميل","customer",doc.partyId);}
   else if(movement==="supplier_payment"){if(settled)add("281",settled,0,"سداد مديونية المورد","vendor",doc.partyId);if(remainder)add("1240",remainder,0,"دفعة مقدمة للمورد","vendor",doc.partyId);add(cashCode,0,amount,doc.description);}
   else if(movement==="supplier_refund"){add(cashCode,amount,0,doc.description);add("1240",0,amount,"استرداد دفعة مقدمة من المورد","vendor",doc.partyId);}
   else if(movement==="customer_refund"){add("2130",amount,0,"رد دفعة مقدمة إلى العميل","customer",doc.partyId);add(cashCode,0,amount,doc.description);}
   else if(movement==="other_receipt"){add(cashCode,amount,0,doc.description);add(doc.offsetAccountCode,0,amount,doc.description);}
   else if(movement==="other_payment"){add(doc.offsetAccountCode,amount,0,doc.description);add(cashCode,0,amount,doc.description);}
   else if(movement==="tax_payment"){add(doc.taxAccountCode||"2110",amount,0,doc.description);add(cashCode,0,amount,doc.description);}
   else if(movement==="vat_refund"){add(cashCode,amount,0,doc.description);add("1410",0,amount,"استرداد ضريبة قيمة مضافة");}
   else if(movement==="cash_to_bank"){add(doc.bankAccountCode,amount,0,doc.description);add(cashCode,0,amount,doc.description);}
   else if(movement==="bank_to_cash"){add(cashCode,amount,0,doc.description);add(doc.bankAccountCode,0,amount,doc.description);}
   else if(movement.startsWith("employee_")){const custody=movement.startsWith("employee_custody"),code=custody?"1220":"1230",type=custody?"employeeCustody":"employeeAdvance",back=movement==="employee_custody_return"||movement==="employee_advance_recovery";if(back){add(cashCode,amount,0,doc.description);add(code,0,amount,doc.description,type,doc.employeeUid);}else{add(code,amount,0,doc.description,type,doc.employeeUid);add(cashCode,0,amount,doc.description);}}
   return rows;
  })();
  const lines=Array.isArray(doc.journalLines)&&doc.journalLines.length?doc.journalLines:suggested;
  const debit=lines.reduce((sum,line)=>sum+n(line.debit),0),credit=lines.reduce((sum,line)=>sum+n(line.credit),0),difference=debit-credit;
  const analyticSummary=line=>{const account=posting.find(item=>String(item.code)===String(line.accountCode)),type=analyticTypeForAccount(account,line);if(!type)return h("div",{className:"rounded-lg border border-dashed border-slate-200 bg-slate-50 p-2 text-xs text-slate-400"},"بدون طرف تحليلي");const options=analyticPartyOptions(type,line.accountCode,line.partyId),choice=options.find(item=>String(item.value)===String(line.partyId||""));return h("div",{className:"min-w-0 rounded-lg border border-blue-100 bg-blue-50 p-2 text-xs"},h("div",{className:"text-[10px] font-bold text-blue-700"},"الطرف التحليلي — "+analyticPartyLabel(type)),h("div",{className:"mt-1 break-words font-bold text-slate-800"},choice?choice.label:(line.partyId||"غير محدد")));};
  const accountChoices=posting.map(account=>({value:account.code,label:account.code+" — "+account.name}));
  const centerChoices=[{value:"",label:"بدون مركز تكلفة"},...activeCenters.map(center=>({value:center.code,label:center.code+" — "+center.name}))];
  const updateLine=(index,key,value)=>setSelected(old=>Object.assign({},old,{journalLines:(Array.isArray(old.journalLines)&&old.journalLines.length?old.journalLines:lines).map((line,i)=>i===index?Object.assign({},line,{[key]:value}):line)}));
  return panel("قيد اليومية المقترح لسند الخزينة","راجع الحسابات والمبالغ ومراكز التكلفة. يمكنك تعديل السطور وإضافة أو حذف سطر. لن يؤثر القيد على دفتر الأستاذ حتى الاعتماد.",h("div",{className:"space-y-2"},
   h("div",{className:"flex flex-wrap gap-3 rounded-md bg-slate-50 p-2 text-xs font-bold"},h("span",null,"رقم السند: "+(doc.documentNumber||doc.id)),h("span",null,"مدين: "+fmt(debit)),h("span",null,"دائن: "+fmt(credit)),h("span",{className:Math.abs(difference)>0.01?"text-rose-700":"text-emerald-700"},"الفرق: "+fmt(difference))),
   lines.map((line,index)=>h("div",{key:index,className:"grid grid-cols-1 md:grid-cols-12 gap-2 items-end rounded-lg border bg-white p-2"},
    h("div",{className:"md:col-span-2"},selectWithAdd("الحساب",line.accountCode||"",value=>updateLine(index,"accountCode",value),accountChoices,"chartOfAccounts",undefined,"review-cash-account-"+index)),
    h("div",{className:"md:col-span-2"},field("البيان",line.description||"",value=>updateLine(index,"description",value))),
    h("div",{className:"md:col-span-1"},field("مدين",line.debit==null?"":String(line.debit),value=>updateLine(index,"debit",value),"number")),
    h("div",{className:"md:col-span-1"},field("دائن",line.credit==null?"":String(line.credit),value=>updateLine(index,"credit",value),"number")),
    h("div",{className:"md:col-span-1"},select("مركز التكلفة",line.costCenterId||"",value=>updateLine(index,"costCenterId",value),centerChoices)),
    h("div",{className:"md:col-span-4"},analyticSummary(line)),
    h("div",{className:"md:col-span-1"},button("حذف",()=>setSelected(old=>Object.assign({},old,{journalLines:(Array.isArray(old.journalLines)&&old.journalLines.length?old.journalLines:lines).filter((item,i)=>i!==index)})),"danger"))
   )),
   h("div",{className:"flex flex-wrap gap-2"},button("＋ إضافة سطر",()=>setSelected(old=>Object.assign({},old,{journalLines:(Array.isArray(old.journalLines)&&old.journalLines.length?old.journalLines:lines).concat([{accountCode:"6100",description:doc.description||"",debit:0,credit:0,costCenterId:"",partyType:"",partyId:""}])})),"muted"),button("إعادة توليد القيد",()=>setSelected(old=>Object.assign({},old,{journalLines:suggested})),"muted"),button("حفظ تعديل القيد",()=>saveReviewCash(lines),"primary",busy||Math.abs(difference)>0.01||lines.length<2))
  ));
 };
 const reviewAction=async(decision)=>{
  if(!selected)return;
  if(decision==="approve"||decision==="approveDuplicate"||decision==="reject"){
   if(!canFinance("review","approve")){setError("ليس لديك صلاحية اعتماد أو رفض مستندات المراجعة.");return;}
  }else if(!canFinance("review","edit")){setError("ليس لديك صلاحية إعادة المستند للتصحيح.");return;}
  const documentId=selected.id;
  if((decision==="approve"||decision==="approveDuplicate")&&selected.type==="invoice"&&selected.invoiceType==="sales"&&(selected.lines||[]).some(line=>line&&line.kind==="stock")&&(!Array.isArray(selected.cogsLines)||selected.cogsLines.length!==(selected.lines||[]).filter(line=>line&&line.kind==="stock").length)){
   setNotice("حدد الأصناف وتكلفة صرفها من المخزن أولًا، وسيتم فتح شاشة التكلفة الآن.");
   await openSalesCogsModal(selected);
   return;
  }
  if((decision==="approve"||decision==="approveDuplicate")&&selected.type==="journal"&&!["invoice","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","journalReversal","journalRevision"].includes(String(selected.sourceType||""))&&(selected.lines||[]).some(line=>String(line.accountCode)==="1210"&&String(line.partyType||"")==="customer"&&n(line.debit)>0)&&(selected.lines||[]).some(line=>String(line.accountCode)==="4100"&&n(line.credit)>0)&&!selected.relatedCogsJournalId){setError("لا يمكن اعتماد قيد المبيعات قبل إنشاء قيد تكلفة البضاعة المباعة وتحديد الأصناف التي خرجت من المخزن.");return;}
  setBusy(true);setError('');
  try{
   if((decision==="approve"||decision==="approveDuplicate")&&selected.type==="invoice"&&canFinance("review","edit")){
    const invoicePayload={invoiceType:selected.invoiceType,date:selected.date,number:selected.number,partyId:selected.partyId,partyName:selected.partyName,partyTaxNumber:selected.partyTaxNumber,currency:selected.currency,taxCode:defaultVatCodeForInvoice(selected.invoiceType),taxType:vatTypeForInvoice(selected.invoiceType),taxRate:14,taxAmount:selected.taxAmount,otherTaxes:selected.otherTaxes||[],discount:selected.discount,projectCode:selected.projectCode,journalLineOverrides:selected.journalLineOverrides||{}};
    await api("","POST",{action:"updateReviewInvoice",id:documentId,invoice:invoicePayload,lines:selected.lines||[],manualJournalLines:selected.manualJournalLines||[],...(Array.isArray(selected.cogsLines)&&selected.cogsLines.length?{cogsLines:selected.cogsLines}:{})});
   }
   if((decision==="approve"||decision==="approveDuplicate")&&selected.type==="cash"&&Array.isArray(selected.journalLines)&&selected.journalLines.length){
    await api("","POST",{action:"updateReviewCash",id:documentId,journalLines:selected.journalLines});
   }
   const r=await api('', 'POST',{action:'review',id:documentId,decision,reason:decision==='approve'?'تمت المراجعة والاعتماد':decision==='return'?'إعادة للتصحيح':'رفض المستند',allowDuplicate:decision==='approveDuplicate'});
   const operationNotice=r.status==='posted'?'تم الاعتماد والترحيل': 'تم تحديث المستند';
   setNotice(operationNotice);
   setSelected(null);
   let screenRefreshOk=true;
   try{
    if(!await refresh({silent:true,keepBusy:true}))screenRefreshOk=false;
    if(!await loadPeriod({silent:true,keepBusy:true}))screenRefreshOk=false;
   }catch(refreshError){
    screenRefreshOk=false;
    console.warn("Journal review decision succeeded, but refreshing the displayed data failed:",String(refreshError&&refreshError.message||refreshError));
   }
   if(!screenRefreshOk)setNotice(operationNotice+" تم تنفيذ القرار وحفظه على الخادم، لكن تعذر تحديث بعض بيانات الشاشة. لا تكرر الاعتماد؛ اضغط «تحديث البيانات» بعد عودة الاتصال.");
  }catch(error){
   let recovered=false;
   if(/تعذر الاتصال بخادم الحسابات|Could not reach the financial API/i.test(String(error&&error.message||error))){
    try{
     const verification=await api("?resource=document&id="+encodeURIComponent(documentId));
     const current=verification&&verification.item;
     const expectedStatus=decision==="approve"||decision==="approveDuplicate"?"posted":decision==="reject"?"rejected":decision==="return"?"needs_correction":"";
     if(current&&expectedStatus&&current.status===expectedStatus){
      const recoveredNotice=expectedStatus==="posted"?"تم التحقق من الخادم: تم اعتماد وترحيل القيد بالفعل. لا تكرر الاعتماد.":"تم التحقق من الخادم: تم تنفيذ قرار المراجعة بالفعل. لا تكرر الإجراء.";
      setSelected(null);
      setNotice(recoveredNotice);
      let refreshed=await refresh({silent:true,keepBusy:true});
      if(!await loadPeriod({silent:true,keepBusy:true}))refreshed=false;
      if(!refreshed)setNotice(recoveredNotice+" تعذر تحديث الشاشة؛ استخدم «تحديث البيانات» بعد عودة الاتصال.");
      recovered=true;
     }
    }catch(verificationError){console.warn("Could not verify journal review decision after a transport failure:",String(verificationError&&verificationError.message||verificationError));}
   }
   if(!recovered&&String(error&&error.message||error).includes("الفاتورة مكررة ومربوطة بالمستند")){
    try{
     const verification=await api("?resource=document&id="+encodeURIComponent(documentId));
     const current=verification&&verification.item;
     if(current&&current.type==="invoice"&&current.duplicateOf){
      setSelected(current);
      setDocuments(old=>{
       const index=old.findIndex(item=>String(item.id)===String(current.id));
       if(index<0)return [...old,current];
       const next=old.slice();next[index]=current;return next;
      });
      await loadDuplicateSource(current);
      setNotice("تم إيقاف الترحيل وحفظ ربط الفاتورة بالمستند الأصلي. راجع بيانات الأصل ومرفقاته المعروضة أسفل تفاصيل الفاتورة قبل اتخاذ قرار الرفض أو اعتماد التكرار.");
      recovered=true;
     }
    }catch(sourceError){console.warn("Could not open the duplicate invoice source after blocking approval:",String(sourceError&&sourceError.message||sourceError));}
   }
   if(!recovered)setError(error.message||String(error));
  }finally{setBusy(false);}
 };
  const submitCash=async(journalLines)=>{
  setBusy(true);setError('');
  try{
   const r=await api('', 'POST',Object.assign({action:'submitCash'},cash,{amount:n(cash.amount),journalLines:Array.isArray(journalLines)?journalLines:[]}));
   const attachmentErrors=[];
   for(const file of cashFiles){
    try{const uploaded=await upload(file,r.id),attachment=uploaded.attachment||uploaded;await api('', 'POST',{action:'addAttachment',documentId:r.id,attachment});}
    catch(error){attachmentErrors.push((file.name||"مرفق")+": "+String(error.message||error));}
   }
   setNotice("تم حفظ السند "+(r.documentNumber||"") +" وإرساله إلى المراجعة. الرصيد الفعلي يشمل الحركة المعلقة، بينما الرصيد بعد الاعتماد لا يتغير قبل موافقة المراجع."+(attachmentErrors.length?" تعذر رفع بعض المرفقات: "+attachmentErrors.join(" · "):cashFiles.length?" تم ربط المرفقات بنجاح.":""));
   setCash(o=>Object.assign({},o,{amount:'',description:'',reference:'',documentNumber:'',linkedInvoiceId:'',journalLines:null}));
   setCashFiles([]);
   setSettlementCashBackup(null);
   await refresh();
  }catch(e){setError(e.message||String(e));}finally{setBusy(false);}
 };
 const loadBankImports=async()=>{
  const result=await api("?resource=bank");
  setBankImports(result&&result.items&&typeof result.items==="object"?result.items:{});
  setBankImportLines(Array.isArray(result&&result.lines)?result.lines:[]);
  return result;
 };
 React.useEffect(()=>{
  if(tab!=="bank"||!canFinance("bank","view"))return;
  let active=true;
  api("?resource=bank").then(result=>{
   if(!active)return;
   setBankImports(result&&result.items&&typeof result.items==="object"?result.items:{});
   setBankImportLines(Array.isArray(result&&result.lines)?result.lines:[]);
  }).catch(error=>{if(active)setError(error.message||String(error));});
  return()=>{active=false;};
 },[tab,currentUser&&currentUser.uid]);
 const parseBankFiles = async function(fileList) {
  const files=Array.from(fileList||[]).filter(Boolean);
  if(!files.length)return;
  setBankFile(files[0]);setBankFiles([]);setBankRows([]);setBankAccountNumber("");setError("");
  try{
   if(!window.XLSX)throw new Error("مكتبة Excel غير متاحة. أعد تحميل البرنامج ثم حاول مرة أخرى.");
   if(files.length>20)throw new Error("يمكن رفع 20 ملفًا كحد أقصى في العملية الواحدة.");
   const collected=[],fileSummaries=[],accountNumbers=[];
   const normalizeHeader=value=>String(value||"").normalize("NFKD").toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g,"");
   const parseAmount=value=>{
    if(value===null||value===undefined||value==="")return 0;
    if(typeof value==="number")return Number.isFinite(value)?value:0;
    const raw=String(value).trim(),negative=/^\(.*\)$/.test(raw)||/^\s*-/.test(raw);
    const numeric=Number(raw.replace(/[(),\s]/g,"").replace(/[^0-9.]/g,""));
    return Number.isFinite(numeric)?Math.abs(numeric)*(negative?-1:1):0;
   };
   const parseDate=value=>{
    if(value instanceof Date&&!Number.isNaN(value.getTime()))return new Date(Date.UTC(value.getFullYear(),value.getMonth(),value.getDate())).toISOString().slice(0,10);
    if(typeof value==="number"&&Number.isFinite(value)){
     const dateCode=window.XLSX.SSF&&window.XLSX.SSF.parse_date_code?window.XLSX.SSF.parse_date_code(value):null;
     if(dateCode&&dateCode.y&&dateCode.m&&dateCode.d)return String(dateCode.y).padStart(4,"0")+"-"+String(dateCode.m).padStart(2,"0")+"-"+String(dateCode.d).padStart(2,"0");
     return new Date(Math.round((value-25569)*86400*1000)).toISOString().slice(0,10);
    }
    const text=String(value||"").trim();
    let match=text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if(match)return match[3]+"-"+match[2].padStart(2,"0")+"-"+match[1].padStart(2,"0");
    match=text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    return match?match[1]+"-"+match[2].padStart(2,"0")+"-"+match[3].padStart(2,"0"):text.slice(0,10);
   };
   for(const file of files){
    const workbook=window.XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true});
    const sheetName=workbook.SheetNames&&workbook.SheetNames[0],sheet=sheetName&&workbook.Sheets[sheetName];
    if(!sheet)throw new Error("الملف "+file.name+" لا يحتوي على ورقة عمل قابلة للقراءة.");
    const matrix=window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:true});
    const headerIndex=matrix.findIndex(row=>{
     const names=(row||[]).map(normalizeHeader);
     const hasDate=names.some(x=>x==="transdate"||x==="transactiondate"||x==="date");
     const hasDescription=names.some(x=>x.includes("transactiondescription")||x==="description"||x==="narration");
     const hasSeparateDebitCredit=
      names.some(x=>["credit","deposit","دائن"].some(alias=>x===alias||x.includes(alias)))||
      names.some(x=>["debit","withdrawal","مدين"].some(alias=>x===alias||x.includes(alias)));
     const hasAmountByTransactionType=
      names.some(x=>x==="transactiontype"||x==="type"||x==="نوعالحركة")&&
      names.some(x=>x.includes("amount")||x==="مبلغ"||x==="القيمة");
     return hasDate&&hasDescription&&(hasSeparateDebitCredit||hasAmountByTransactionType);
    });
    if(headerIndex<0)throw new Error("لم أجد صف عناوين كشف البنك داخل الملف "+file.name+". يجب أن يحتوي على التاريخ والوصف وأعمدة Credit/Debit أو Transaction Type وAmount.");
    const headers=(matrix[headerIndex]||[]).map(normalizeHeader);
    const column=aliases=>headers.findIndex(name=>aliases.some(alias=>name===alias||name.includes(alias)));
    const dateCol=column(["transdate","transactiondate","date","تاريخ"]);
    const valueDateCol=column(["valuedate","تاريخالقيمة"]);
    const descriptionCol=column(["transactiondescription","description","narration","details","بيان","الوصف"]);
    const typeCol=column(["transactiontype","type","نوعالحركة"]);
    const creditCol=column(["credit","deposit","دائن","إيداع"]);
    const debitCol=column(["debit","withdrawal","مدين","سحب"]);
    const amountCol=column(["amount","transactionamount","مبلغ","القيمة"]);
    const balanceCol=column(["balanceegp","balance","الرصيد"]);
    const referenceCol=column(["referencenumber","transactionreference","reference","ref","رقمالمرجع","مرجع"]);
    const get=(row,index)=>index>=0?row[index]:"";
    const allText=matrix.flat().map(value=>String(value||"")).join(" ");
    let accountNumber="";
    for(let rowIndex=0;rowIndex<matrix.length;rowIndex++){
     const row=matrix[rowIndex]||[];
     const labelIndex=row.findIndex(value=>/^(number|account\s*number|رقم الحساب)\s*:?$/i.test(String(value||"").trim()));
     if(labelIndex>=0){
      const next=row.slice(labelIndex+1).concat(matrix[rowIndex+1]||[]).map(value=>String(value||"")).find(value=>/\d{10,20}/.test(value));
      const match=String(next||"").match(/\d{10,20}/);if(match){accountNumber=match[0];break;}
     }
    }
    if(!accountNumber){
     const match=allText.match(/Transactions\s+List[^0-9]{0,120}(\d{10,20})/i)||allText.match(/(?:account\s*number|account\s*no\.?|رقم الحساب)\D{0,40}(\d{10,20})/i);
     if(match)accountNumber=match[1];
    }
    if(accountNumber)accountNumbers.push(accountNumber);
    let fileCount=0;
    for(let rowIndex=headerIndex+1;rowIndex<matrix.length;rowIndex++){
     const row=matrix[rowIndex]||[],transactionDate=parseDate(get(row,dateCol));
     if(!/^\d{4}-\d{2}-\d{2}$/.test(transactionDate))continue;
     const description=String(get(row,descriptionCol)||"").trim(),transactionType=String(get(row,typeCol)||"").trim();
     const credit=Math.abs(parseAmount(get(row,creditCol))),debit=Math.abs(parseAmount(get(row,debitCol))),rawAmount=Math.abs(parseAmount(get(row,amountCol)));
     const amount=credit>0&&debit>0?Math.abs(credit-debit):credit||debit||rawAmount;
     if(!amount)continue;
     const typeText=normalizeHeader(transactionType);
     let direction=credit>0&&debit===0?"in":debit>0&&credit===0?"out":(/credit|deposit|incoming|وارد|دائن/.test(typeText)?"in":/debit|withdrawal|outgoing|صادر|مدين/.test(typeText)?"out":"");
     if(!direction)direction=debit>0?"out":"in";
     const valueDate=parseDate(get(row,valueDateCol));
     collected.push({date:transactionDate,valueDate:/^\d{4}-\d{2}-\d{2}$/.test(valueDate)?valueDate:transactionDate,
      description,reference:String(get(row,referenceCol)||"").trim(),transactionType,amount,direction,
      bankBalance:balanceCol>=0?parseAmount(get(row,balanceCol)):"",currency:"EGP",bankAccountNumber:accountNumber,
      sourceFileName:file.name,sourceRowNumber:rowIndex+1});
     fileCount++;
    }
    fileSummaries.push({name:file.name,rows:fileCount});
    if(!fileCount)throw new Error("تم العثور على عناوين كشف البنك في "+file.name+" لكن لم يتم التعرف على أي حركة بتاريخ ومبلغ صحيحين.");
   }
   const distinctAccounts=Array.from(new Set(accountNumbers.filter(Boolean)));
   if(distinctAccounts.length>1)throw new Error("الملفات المختارة تخص أكثر من حساب بنكي ("+distinctAccounts.join("، ")+"). ارفع ملفات الحساب الواحد معًا.");
   const detectedAccount=distinctAccounts[0]||"";
   let resolvedBankCode=bankAccount;
   if(detectedAccount){
    const matched=rows(master.bankAccounts).find(item=>{
     const numbers=[item.accountNumber,item.bankAccountNumber,item.number,item.iban].map(value=>String(value||"").replace(/\D/g,""));
     return numbers.includes(detectedAccount);
    });
    if(matched)resolvedBankCode=String(matched.accountCode||matched.code);
   }
   setBankAccount(resolvedBankCode);setBankAccountNumber(detectedAccount);setBankFiles(fileSummaries);setBankRows(collected);
   if(!collected.length)setError("لم يتم التعرف على حركات صحيحة من ملف البنك.");
   else{
    setBusy(true);setError("");
    try{
     const staged=await api("","POST",{action:"prepareBankImport",bankAccountCode:resolvedBankCode,bankAccountNumber:detectedAccount,
      fileNames:fileSummaries.map(file=>file.name),fileName:fileSummaries[0]&&fileSummaries[0].name,rows:collected});
     setBankRows([]);setBankFiles([]);setBankFile(null);
     setNotice("تم حفظ "+staged.rows+" حركة في كشوف البنوك كمسودة، ومنها "+staged.duplicates+" تكرارات محتملة. راجع القيد المقترح ثم أرسل الكشف للمراجعة.");
     try{await loadBankImports();}catch(refreshError){setError("تم حفظ مسودة كشف البنك بنجاح، لكن تعذر تحديث القائمة الآن. استخدم زر تحديث البيانات أو أعد فتح الشاشة.");}
    }catch(stageError){setError("تمت قراءة الملف لكن تعذر حفظه كمسودة: "+String(stageError&&stageError.message||stageError));}
    finally{setBusy(false);}
   }
  }catch(error){setBankFile(null);setBankFiles([]);setBankRows([]);setError(error.message||String(error));}
 };
 const sendBank=async importId=>{
  if(!canFinance("bank","add")){setError("ليس لديك صلاحية إرسال كشوف البنوك للمراجعة.");return;}
  if(!importId)return;
  setBusy(true);setError("");
  try{
   const r=await api("","POST",{action:"sendBankImportForReview",importId});
   setNotice("تم إرسال "+r.rows+" حركة من الكشف إلى المراجعة، منها "+r.duplicates+" تكرارات محتملة. لم يتم ترحيل أي قيد أو تغيير الأرصدة.");
   await loadBankImports();
   await refreshReviewQueue(true);
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const masterImportConfig={
  customers:{label:'العملاء',kind:'parties',partyType:'customer',columns:['code','name','phone','taxNumber','email','address']},
  securityDepositParties:{label:'جهات التأمينات المستردة',kind:'securityDepositParties',columns:['code','name','reference','taxNumber','notes']},
  employeeAdvances:{label:'أكواد السلف',kind:'employeeAdvances',columns:['code','name','employeeUid']},
  employeeCustodies:{label:'أكواد العهد',kind:'employeeCustodies',columns:['code','name','employeeUid']},
  suppliers:{label:'الموردون',kind:'parties',partyType:'vendor',columns:['code','name','phone','taxNumber','email','address']},
  itemGroups:{label:'مجموعات الأصناف',kind:'itemGroups',columns:['code','name','groupType']},
  items:{label:'الأصناف المخزنية',kind:'items',columns:['code','name','itemType','unit','groupCode','version','warehouseCode']},
  chartOfAccounts:{label:'دليل الحسابات',kind:'chartOfAccounts',columns:['code','name','type','nature','parentCode','isGroup']},
  costCenters:{label:'مراكز التكلفة',kind:'costCenters',columns:['code','name','projectCode']},
  warehouses:{label:'المخازن',kind:'warehouses',columns:['code','name']},
  bankAccounts:{label:'حسابات البنوك',kind:'bankAccounts',columns:['code','name','accountCode']},
  taxCodes:{label:'الأكواد الضريبية',kind:'taxCodes',columns:['code','name','taxType','rate','effectiveFrom']}
 };
 const downloadMasterTemplate=()=>{
  const config=masterImportConfig[masterImportKind],csv='\uFEFF'+config.columns.join(',')+'\r\n';
  dl('Pest-'+masterImportKind+'-template.csv',csv);
 };
 const parseMasterImport=async file=>{
  if(!file)return;
  setBusy(true);setError('');setMasterImportRows([]);setMasterImportName(file.name);
  try{
   if(!window.XLSX)throw new Error('مكتبة Excel غير متاحة.');
   const workbook=window.XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
   const sheet=workbook.Sheets[workbook.SheetNames[0]];
   const raw=window.XLSX.utils.sheet_to_json(sheet,{defval:''});
   if(!raw.length)throw new Error('الملف لا يحتوي على بيانات.');
   const aliases={
    code:['code','الكود','كود','كود العميل','كود المورد','كود الصنف','رقم الحساب'],
    name:['name','الاسم','اسم','اسم العميل','اسم المورد','اسم الصنف','اسم الحساب'],
    phone:['phone','mobile','الهاتف','تليفون','موبايل','رقم الهاتف'],
    taxNumber:['taxnumber','taxno','الرقم الضريبي','رقم التسجيل الضريبي','التسجيل الضريبي'],
    reference:['reference','رقم مرجعي','المرجع','رقم العقد','رقم الإيصال','رقم المستند'],
    notes:['notes','ملاحظات','بيان إضافي'],
    email:['email','البريد الالكتروني','البريد الإلكتروني'],
    address:['address','العنوان'],
    itemType:['itemtype','تصنيف الصنف','نوع الصنف','تصنيف مخزني'],
    groupType:['grouptype','نوع المجموعة','تصنيف المجموعة'],
    unit:['unit','الوحدة','وحدة القياس'],
    groupCode:['groupcode','كود المجموعة','المجموعة'],
    version:['version','الإصدار','الاصدار'],
    warehouseCode:['warehousecode','كود المخزن','المخزن'],
    accountCode:['accountcode','كود الحساب','الحساب المحاسبي'],
    type:['type','نوع الحساب','نوع'],
    nature:['nature','طبيعة الحساب','الطبيعة'],
    parentCode:['parentcode','الحساب الأب','الحساب الاب','كود الحساب الأب'],
    isGroup:['isgroup','حساب تجميعي','تجميعي'],
    projectCode:['projectcode','كود المشروع','المشروع'],
    taxType:['taxtype','نوع الضريبة'],
    rate:['rate','النسبة','النسبة %'],
    effectiveFrom:['effectivefrom','بداية السريان','تاريخ السريان'],
    employeeUid:['employeeuid','كود الموظف','معرف الموظف','معرّف الموظف','الموظف المرتبط']
   };
   const normalizeHeader=v=>String(v||'').toLowerCase().replace(/[\s_-]+/g,'').trim();
   const rowsOut=raw.map((row,index)=>{
    const keys=Object.keys(row),out={};
    Object.keys(aliases).forEach(fieldName=>{
     const wanted=aliases[fieldName].map(normalizeHeader);
     const key=keys.find(k=>wanted.includes(normalizeHeader(k)));
     if(key!==undefined)out[fieldName]=row[key];
    });
    Object.keys(out).forEach(fieldName=>{if(out[fieldName] instanceof Date)out[fieldName]=out[fieldName].toISOString().slice(0,10);});
    if(out.isGroup!==undefined)out.isGroup=out.isGroup===true||['true','1','yes','نعم'].includes(String(out.isGroup).toLowerCase());
    if(out.type==='أصول')out.type='asset';if(out.type==='التزامات')out.type='liability';if(out.type==='حقوق ملكية')out.type='equity';if(out.type==='إيرادات')out.type='revenue';if(out.type==='مصروفات')out.type='expense';
    if(out.nature==='مدين')out.nature='debit';if(out.nature==='دائن')out.nature='credit';
    if(out.itemType==='بضاعة'||out.itemType==='مخزون عام')out.itemType='stock';
    if(out.itemType==='خامة'||out.itemType==='مواد خام')out.itemType='raw_material';
    if(out.itemType==='منتج تام'||out.itemType==='منتجات تامة')out.itemType='finished_good';
    if(out.itemType==='قطع غيار')out.itemType='spare_part';
    if(out.itemType==='مستهلكات'||out.itemType==='مستهلكات تشغيل')out.itemType='consumable';
    if(out.itemType==='مستلزمات مكتبية')out.itemType='office_supply';
    if(out.groupType==='خامات'||out.groupType==='مواد خام')out.groupType='raw_material';
    if(out.groupType==='منتجات تامة'||out.groupType==='منتج تام')out.groupType='finished_good';
    if(out.groupType==='قطع غيار')out.groupType='spare_part';
    if(out.groupType==='مستهلكات')out.groupType='consumable';
    if(out.groupType==='مستلزمات مكتبية')out.groupType='office_supply';
    if(out.groupType==='تعبئة وتغليف')out.groupType='packaging';
    if(out.groupType==='أخرى')out.groupType='other';
    if(masterImportKind==='items'&&!out.itemType)out.itemType='stock';
    if(masterImportKind==='itemGroups'&&!out.groupType)out.groupType='other';
    if(out.taxType==='قيمة مضافة مدخلات')out.taxType='vat_input';if(out.taxType==='قيمة مضافة مخرجات')out.taxType='vat_output';if(out.taxType==='خصم/استقطاع')out.taxType='withholding';if(out.taxType==='إضافة')out.taxType='addition';
    return out;
   }).filter(row=>row.code||row.name);
   if(!rowsOut.length)throw new Error('لم يتم التعرف على أعمدة الكود والاسم. استخدم النموذج المرفق.');
   if(rowsOut.length>500)throw new Error('الحد الأقصى 500 سجل في الملف الواحد.');
   const invalid=rowsOut.findIndex(row=>!String(row.code||'').trim()||!String(row.name||'').trim());
   if(invalid>=0)throw new Error('الصف '+(invalid+2)+': يجب إدخال الكود والاسم.');
   if(masterImportKind==='chartOfAccounts'&&rowsOut.some(row=>!row.type||!row.nature))throw new Error('يجب تحديد نوع الحساب وطبيعته في كل صف.');
   if(masterImportKind==='taxCodes'&&rowsOut.some(row=>!row.taxType))throw new Error('يجب تحديد نوع الضريبة في كل صف.');
   if(masterImportKind==='items'&&rowsOut.some(row=>!['stock','consumable','spare_part','finished_good','raw_material','office_supply'].includes(row.itemType)))throw new Error('حدد تصنيف كل صنف مخزني من النموذج.');
   if(masterImportKind==='itemGroups'&&rowsOut.some(row=>!['raw_material','finished_good','spare_part','consumable','office_supply','packaging','other'].includes(row.groupType)))throw new Error('حدد نوع كل مجموعة أصناف من النموذج.');
   setMasterImportRows(rowsOut);
   setNotice('تمت قراءة '+rowsOut.length+' سجل. راجع المعاينة ثم اضغط تنفيذ الاستيراد.');
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const submitMasterImport=async()=>{
  const config=masterImportConfig[masterImportKind];
  if(!config||!canFinance(financeAreaForMaster(config.kind),"add")){setError("ليس لديك صلاحية استيراد هذا النوع من البيانات.");return;}
  if(!masterImportRows.length){setError('اختر ملفًا صالحًا وراجع بياناته أولاً.');return;}
  setBusy(true);setError('');
  try{
   const result=await api('', 'POST',{action:'importMasters',kind:config.kind,partyType:config.partyType,rows:masterImportRows});
   setNotice('اكتمل الدمج في '+config.label+': '+(result.created||0)+' سجل جديد، '+(result.updated||0)+' سجل محدث، '+(result.unchanged||0)+' دون تغيير. لم يتم حذف أي سجل من خارج الملف.');
   setMasterImportRows([]);setMasterImportName('');await refresh();
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const editDoc=doc=>{
  setSelected(null);
  if(doc.type==='journal'){setJournal({id:doc.id,date:doc.date,description:doc.description||'',reference:doc.reference||'',currency:doc.currency||'EGP',lines:(doc.lines||[]).map(x=>Object.assign({},x))});setTab('journal');}
  else if(doc.type==='invoice'){const type=doc.invoiceType||'purchase';setInvoice({id:doc.id,type,date:doc.date,dueDate:doc.dueDate||'',number:doc.number,partyId:doc.partyId,partyName:doc.partyName,partyTaxNumber:doc.partyTaxNumber||'',currency:doc.currency||'EGP',taxCode:defaultVatCodeForInvoice(type),taxType:vatTypeForInvoice(type),taxRate:'14',taxAmount:doc.taxAmount==null?'':String(doc.taxAmount),otherTaxes:(doc.otherTaxes||[]).map(x=>Object.assign({},x)),journalLineOverrides:Object.assign({},doc.journalLineOverrides||{}),discount:String(doc.discount||''),projectCode:doc.projectCode||'',lines:(doc.lines||[]).map(x=>Object.assign({},x))});setInvoicePartySearch(doc.partyName||doc.partyId||'');setInvoiceTypeManuallySelected(true);setTab('invoices');}
 };
 const openInvoiceDiagnostic=async diagnostic=>{
   const doc=diagnostic&&diagnostic.doc||diagnostic;
   if(!doc||!doc.id)return;
   setInvoiceDecisionDoc(null);
   const state=String(doc.status||'');
   if(diagnostic&&diagnostic.posted&&diagnostic.journal){
    setSelected(null);setTab('journal');setStatementJournalId('');openJournalModal(diagnostic.journal);return;
   }
   if(['pending_review','duplicate_review'].includes(state)){
    setTab('review');await openReviewItem(doc);return;
   }
   if(state==='assigned'){
    if(String(doc.assignedTo||'')===String(currentUser&&currentUser.uid||'')){
     window.PEST_PENDING_FINANCE_ASSIGNMENT_ID=String(doc.assignmentId||'');
     setTab('assignments');await refreshAssignments();
    }else{
     setInvoiceDecisionDoc(doc);setTab('invoices');
    }
    return;
   }
   if(state==='posted'&&doc.journalId){
    try{
     const result=await api('?resource=document&id='+encodeURIComponent(doc.journalId));
     if(result.item){setSelected(null);setTab('journal');openJournalModal(result.item);return;}
    }catch(error){setError(error.message||String(error));return;}
    setError('الفاتورة مرحّلة لكن القيد المرتبط بها غير متاح للعرض. راجع رقم القيد من شاشة القيود اليومية.');return;
   }
   if(['draft','needs_correction','returned_to_creator'].includes(state)){editDoc(doc);return;}
   setInvoiceDecisionDoc(doc);setTab('invoices');
  };
  const nav=[
 ['overview','ملخص مالي','Financial Summary'],['journal','القيود اليومية','Journal Entries'],['openingBalances','الأرصدة الافتتاحية','Opening Balances'],['dueCollections','التحصيلات والاستحقاقات','Due Collections'],['review','المراجعة والاعتماد','Review & Approval'],['smartClosingReview','الإقفال والمراجعة الذكية','Smart Closing & Review'],['invoices','فواتير العملاء والموردين','Customer & Supplier Invoices'],['assignments','الإجراءات المحولة إليّ','Tasks Assigned to Me'],['partyStatements','كشوف الحسابات والأطراف','Account & Party Statements'],['settlement','سداد وأرصدة','Payments & Balances'],['partnerCurrent','جاري الشركاء',"Partners' Current Accounts"],['masters','دليل الأكواد والبيانات الأساسية','Master Codes & Master Data'],['inventory','حركة المخزن','Inventory Movements'],['cash','الخزينة والتحصيل والسداد','Cash, Receipts & Payments'],['bank','كشوف البنوك','Bank Statements'],['tax','الضرائب','Taxes'],['accountAnalysis','تحليل الحسابات','Account Analysis'],['reports','القوائم المالية','Financial Statements'],['legacyImport','استيراد أرشيف القيود','Legacy Journal Archive Import']
 ];
 const canViewMasterDirectory=()=>["masters","accounts","centers","inventory","bank","tax"].some(area=>canFinance(area,"view"));
 const visibleNav=masterDirectoryOnly?[]:nav.filter(item=>item[0]!=="masters"&&(item[0]==="legacyImport"?(currentUser&&currentUser.role==="admin"):canFinance(financeTabAreas[item[0]],"view"))); window.PEST_FINANCE_NAV=nav.map(x=>({id:x[0],ar:x[1],en:x[2]})); window.PEST_FINANCE_SET_TAB=id=>{ if(nav.some(x=>x[0]===id)){ setTab(id); setNotice(""); setError(""); } }; React.useEffect(()=>{ try{ window.dispatchEvent(new CustomEvent("pest:finance-tab",{detail:{id:tab}})); }catch(_){} },[tab]);
 React.useEffect(()=>{
  const area=financeTabAreas[tab],allowed=tab==="masters"?canViewMasterDirectory():!area||canFinance(area,"view");
  if(!allowed){
   const first=nav.find(item=>item[0]!=="masters"&&canFinance(financeTabAreas[item[0]],"view"));
   if(first&&first[0]!==tab)setTab(first[0]);
  }
 },[tab,currentUser&&currentUser.uid]);
 const renderOverview=()=>h('div',{className:'space-y-4'},
  h('div',{className:'grid grid-cols-2 xl:grid-cols-4 gap-3'},
   metric(t('إجمالي المدين','Total Debit'),moneyLabel(trial.reduce((s,x)=>s+x.amount.debit,0))),
   metric(t('إجمالي الدائن','Total Credit'),moneyLabel(trial.reduce((s,x)=>s+x.amount.credit,0))),
   metric(t('صافي الربح / الخسارة','Net Profit / Loss'),moneyLabel(profit)),
   metric(t('بانتظار المراجعة','Pending Review'),String(review.length))
  ),
  h('div',{className:'flex flex-wrap gap-2 items-end'},
   field(t('من شهر','From Month'),period.from,v=>setPeriod(o=>Object.assign({},o,{from:v})),'month'),
   field(t('إلى شهر','To Month'),period.to,v=>setPeriod(o=>Object.assign({},o,{to:v})),'month'),
   button(t('تحديث التقارير','Refresh Reports'),loadPeriod,'primary')
  ),
  panel(t('الأداء المالي','Financial Performance'),t('يعتمد الملخص على القيود المرحّلة بالفترة المحددة.','This summary is based on journal entries posted during the selected period.'),
   h('div',{className:'grid md:grid-cols-4 gap-3'},
    metric(t('الإيرادات','Revenue'),moneyLabel(revenue)),
    metric(t('المصروفات','Expenses'),moneyLabel(expenses)),
    metric(t('الأصول','Assets'),moneyLabel(assets)),
    metric(t('الالتزامات','Liabilities'),moneyLabel(liabilities))
   )
  ),
  panel(t('المستندات الأخيرة','Recent Documents'),'',
   table([t('المستند','Document'),t('النوع','Type'),t('التاريخ','Date'),t('الحالة','Status')],documents.slice(0,12).map(x=>h('tr',{key:x.id,className:'border-t'},
    h('td',{className:'p-2'},x.title||x.number||x.id),
    h('td',{className:'p-2'},documentType(x.type)),
    h('td',{className:'p-2'},x.date||'—'),
    h('td',{className:'p-2'},status(x.status))
   )))
  )
 );
const renderJournal = function() {
  const lineCards = journal.lines.map(function(line,index) {
   const account=posting.find(a=>String(a.code)===String(line.accountCode))||{};
   const analyticType=analyticTypeForAccount(account,line);
   const pickerKey="journal-entry-"+String(line.id||index);
   const invoiceControlAccount=(analyticType==="customer"&&String(line.accountCode)==="1210")||(analyticType==="vendor"&&String(line.accountCode)==="281"),dueTracked=isDueTrackedAccount(account,line),chequeAccount=["1130","2140"].includes(String(line.accountCode));
    const linkedInvoiceChoices=invoiceControlAccount?partyInvoiceOptions(analyticType,line.partyId):[];
    return h('div',{key:index,className:'grid gap-2 rounded-xl bg-slate-50 p-2 border min-w-[1680px] items-end',style:{gridTemplateColumns:'minmax(210px,1.8fr) minmax(135px,1.1fr) 92px 92px minmax(160px,1.3fr) minmax(180px,1.4fr) minmax(165px,1.3fr) minmax(145px,1fr) minmax(145px,1fr) 58px'}},
    h('div',{className:'min-w-0 flex items-end gap-2'},
     h('span',{className:'shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-extrabold text-slate-600'},'السطر '+(index+1)),
     h('div',{className:'min-w-0 flex-1'},searchablePickerWithAdd('الحساب',line.accountCode,function(v){updateJournalLineAccount(index,v);},posting.map(function(a){return {value:a.code,label:a.code+' — '+a.name};}),'chartOfAccounts',pickerKey+'-account'))
    ),
    h('div',{className:'min-w-0'},field('البيان',line.description,function(v){updateJ(index,'description',v);})),
    h('div',{className:'pest-resizable-number'},field('مدين',line.debit,function(v){updateJ(index,'debit',v);},'number')),
    h('div',{className:'pest-resizable-number'},field('دائن',line.credit,function(v){updateJ(index,'credit',v);},'number')),
    h('div',{className:'min-w-0'},searchablePickerWithAdd('مركز التكلفة',line.costCenterId,function(v){updateJ(index,'costCenterId',v);},[{value:'',label:'بدون مركز تكلفة'}].concat(activeCenters.map(function(x){return {value:x.code,label:x.code+' — '+x.name};})),'costCenters',pickerKey+'-center')),
    h('div',{className:'min-w-0'},analyticType?analyticPickerWithAdd('الطرف التحليلي — '+analyticPartyLabel(analyticType),analyticType,line.partyId||'',function(v){updateJ(index,'partyType',analyticType);updateJ(index,'partyId',v);updateJ(index,'linkedInvoiceId','');},journalAnalyticPartyOptions(analyticType,line.accountCode,line.partyId),pickerKey+'-party',[line.description,journal.description,journal.reference].join(' ')):h('div',{className:'rounded-lg border border-dashed border-slate-300 bg-white p-2 text-xs text-slate-500'},'هذا الحساب لا يتطلب طرفًا تحليليًا')),
     h('div',{className:'min-w-0'},invoiceControlAccount?searchablePicker('الفاتورة غير المسددة',line.linkedInvoiceId||'',function(v){updateJ(index,'linkedInvoiceId',v);},[{value:'',label:line.partyId?'بدون ربط بفاتورة':'اختر الطرف التحليلي أولًا'}].concat(linkedInvoiceChoices.map(function(item){return {value:item.id,label:(item.number||item.id)+' — '+(item.date||'')+' — متبقي '+fmt(item._remaining)+' جنيه'};})),pickerKey+'-invoice'):h('div',{className:'rounded-lg border border-dashed border-slate-300 bg-white p-2 text-xs text-slate-400'},'ربط الفاتورة متاح مع حسابات العملاء والموردين')),
    h('div',{className:'min-w-0'},dueTracked?field('تاريخ الاستحقاق',line.dueDate||'',function(v){updateJ(index,'dueDate',v);},'date'):h('div',{className:'rounded-lg border border-dashed border-slate-200 bg-white p-2 text-xs text-slate-400'},'بدون استحقاق')),
    h('div',{className:'min-w-0'},dueTracked?field(chequeAccount?'رقم الشيك':'مرجع الاستحقاق',chequeAccount?line.checkNumber||'':line.dueReference||'',function(v){updateJ(index,chequeAccount?'checkNumber':'dueReference',v);}):h('div',{className:'rounded-lg border border-dashed border-slate-200 bg-white p-2 text-xs text-slate-400'},'—')),
    h('div',{className:'flex items-end'},button('حذف',function(){setJournal(function(old){return Object.assign({},old,{lines:old.lines.filter(function(x,j){return j!==index;})});});setJournalAutoBalance(previous=>previous?(previous.index===index?null:previous.index>index?Object.assign({},previous,{index:previous.index-1}):previous):null);},'danger',journal.lines.length<=2))
   );
  });
  const addLine = button('＋ إضافة سطر جديد',function(){setJournal(function(old){return Object.assign({},old,{lines:old.lines.concat([{accountCode:'6100',description:'',debit:'',credit:'',costCenterId:'',partyType:'',partyId:'',dueDate:'',dueReference:'',checkNumber:''}])});});});
  const linesSection = h('section',{className:'pest-journal-subsection'},h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,'سطور القيد'),h('p',null,'أدخل الحسابات والقيم ومراكز التكلفة والأطراف التحليلية. عند إدخال مدين أو دائن يُستكمل الفرق تلقائيًا في خانة مقابلة فارغة بسطر آخر، ويمكنك تعديله يدويًا.'))),h('div',{className:'overflow-x-auto pb-1'},h('div',{className:'space-y-2 min-w-[1680px]'},...lineCards)),h('div',{className:'pt-2'},addLine));
  const headerSection = h('section',{className:'pest-journal-subsection'},h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,'بيانات رأس القيد'),h('p',null,'البيانات الأساسية والمرجع والمستندات المرتبطة بالقيد.'))),h('div',{className:'grid grid-cols-1 md:grid-cols-12 gap-x-3 gap-y-2 items-end'},
   h('div',{className:'md:col-span-2'},field('التاريخ',journal.date,function(v){setJournal(function(old){return Object.assign({},old,{date:v});});},'date')),
   h('div',{className:'md:col-span-2'},field('المرجع',journal.reference,function(v){setJournal(function(old){return Object.assign({},old,{reference:v});});})),
   h('div',{className:'md:col-span-2'},field('رقم الشيك',journal.checkNumber||'',function(v){setJournal(function(old){return Object.assign({},old,{checkNumber:v});});})),
   h('div',{className:'md:col-span-2'},field('رقم الفاتورة',journal.invoiceNumber||'',function(v){setJournal(function(old){return Object.assign({},old,{invoiceNumber:v});});})),
   h('div',{className:'md:col-span-2'},field('رقم المستند',journal.documentNumber||'',function(v){setJournal(function(old){return Object.assign({},old,{documentNumber:v});});})),
   h('div',{className:'md:col-span-12'},field('البيان',journal.description,function(v){setJournal(function(old){const description=v,lines=old.lines.map(line=>{const account=posting.find(item=>String(item.code)===String(line.accountCode)),type=analyticTypeForAccount(account,line);if(type!=='financingParty')return line;const match=matchFinancingPartyFromText([line.description,description,old.reference].join(' '));return Object.assign({},line,{partyType:'financingParty',partyId:match?String(match.code||match.id):''});});return Object.assign({},old,{description,lines});});}))
  ));
  const totalsPanel = h('div',{className:'pest-journal-totals-bar'},h('div',{className:'pest-journal-total-value'},h('span',null,'إجمالي المدين'),h('strong',null,fmt(jDebit))),h('div',{className:'pest-journal-total-value'},h('span',null,'إجمالي الدائن'),h('strong',null,fmt(jCredit))),h('div',{className:'pest-journal-total-value '+(Math.abs(jDebit-jCredit)<0.01?'is-balanced':'is-unbalanced')},h('span',null,'الفرق'),h('strong',null,fmt(jDebit-jCredit))),button('حفظ وإرسال للمراجعة',submitJournal,'primary',busy||!canFinance("journal",journal.id?"edit":"add")));
  const attachmentsSection = h('section',{className:'pest-journal-subsection'},h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,'مرفقات القيد'),h('p',null,'اختر ملفًا واحدًا أو عدة ملفات. سيتم رفعها وربطها برقم القيد تلقائيًا بعد الحفظ.'))),h('div',{className:'space-y-3'},
   h('label',{className:'inline-flex items-center gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800 cursor-pointer hover:bg-blue-100'},'＋ اختيار مرفقات القيد',
    h('input',{type:'file',multiple:true,accept:'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt',disabled:busy,className:'hidden',onChange:event=>{const files=Array.from(event.target.files||[]),accepted=files.filter(file=>file.size<=20*1024*1024),tooLarge=files.length-accepted.length;if(accepted.length)setJournalFiles(previous=>previous.concat(accepted));if(tooLarge)setError('تم تجاهل '+tooLarge+' ملف/ملفات لأن الحد الأقصى لحجم الملف الواحد 20 MB.');event.target.value='';}})),
   journalFiles.length?h('div',{className:'space-y-2'},h('p',{className:'text-xs font-bold text-slate-600'},'عدد الملفات المختارة: '+journalFiles.length),...journalFiles.map((file,index)=>h('div',{key:String(file.name)+'-'+index,className:'flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-xs'},h('span',{className:'min-w-0 break-all'},file.name),button('إزالة',()=>setJournalFiles(previous=>previous.filter((_,i)=>i!==index)),'danger',busy)))):h('p',{className:'text-xs text-slate-500'},'لم يتم اختيار أي مرفقات بعد.'),
   h('p',{className:'text-xs text-slate-500'},'الحد الأقصى 20 MB لكل ملف. الأنواع المدعومة: PDF وJPG وPNG وWebP وDOC وDOCX وXLS وXLSX وCSV وTXT.')
  ));
  const journalEditorPanel=panel('القيد اليومي','بيانات الرأس والسطور والمرفقات في نموذج واحد. راجع توازن القيد قبل إرساله للمراجعة.',h('div',{className:'pest-journal-form space-y-5'},headerSection,h('div',{className:'pest-journal-section-divider'}),linesSection,h('div',{className:'pest-journal-section-divider'}),attachmentsSection,totalsPanel));
   const journalMap=new Map();
   documents.filter(function(x){return x.type==='journal';}).forEach(x=>journalMap.set(String(x.id),x));
   journalRecords.forEach(x=>journalMap.set(String(x.id),x));
   const allJournalRows=Array.from(journalMap.values()).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||n(b.postedAt||b.createdAt)-n(a.postedAt||a.createdAt));
   const normalizeJournalAccountFilter=value=>normalizeMatch(String(value||'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))));
   const journalAccountNames=new Map(accounts.filter(function(item){return item&&item.code;}).map(function(item){return [String(item.code),String(item.name||'')];}));
   const journalPartyDirectory=[...allClients,...allVendors,...registeredFinancingParties,...registeredSecurityDepositParties,...rows(master.employeeCustodies),...rows(master.employeeAdvances),...(partnerCurrentAccounts||[]),...(userDirectory||[])];
   const journalPartyByCode=new Map();
   journalPartyDirectory.forEach(function(item){
    [item.code,item.id,item.uid,item.employeeUid].filter(Boolean).forEach(function(code){journalPartyByCode.set(String(code),item);});
   });
   const journalCenterByCode=new Map(centers.map(function(item){return [String(item.code||item.id||''),item];}));
   const journalRecordSearchText=function(record){
    const values=[record&&record.id,record&&record.number,record&&record.journalNumber,record&&record.date,record&&record.description,record&&record.reference,record&&record.sourceType,record&&record.sourceId,record&&record.invoiceNumber,record&&record.documentNumber,record&&record.checkNumber,record&&record.currency,record&&record.status];
    (Array.isArray(record&&record.lines)?record.lines:[]).forEach(function(line){
     const accountCode=String(line.accountCode||line.account_code||''),centerCode=String(line.costCenterId||line.cost_center_id||line.projectCode||''),partyId=String(line.partyId||line.partyCode||line.analyticPartyCode||'');
     const party=journalPartyByCode.get(partyId)||{};
     const center=journalCenterByCode.get(centerCode)||{};
     values.push(line.lineNo,line.description,line.accountCode,line.account_code,line.accountName,line.account_name,journalAccountNames.get(accountCode),line.debit,line.credit,line.amount,fmt(line.debit),fmt(line.credit),line.costCenterId,line.cost_center_id,line.projectCode,center.code,center.name,line.partyType,line.partyId,line.partyCode,line.partyName,line.analyticPartyName,partyName(party),party.name,party.companyName,party.taxNumber,party.taxRegistrationNumber,line.reference,line.invoiceNumber,line.documentNumber,line.checkNumber);
    });
    return values.filter(function(value){return value!==null&&value!==undefined&&String(value)!=='';}).map(String).join(' ');
   };
   const journalRecordFieldSearchText=function(record,kind){
    const values=[];
    if(kind==='invoiceNumber')values.push(record&&record.invoiceNumber,record&&record.invoiceNo,record&&record.linkedInvoiceNumber,record&&record.sourceInvoiceNumber);
    else if(kind==='checkNumber')values.push(record&&record.checkNumber,record&&record.checkNo);
    else if(kind==='documentNumber')values.push(record&&record.documentNumber,record&&record.documentNo);
    else if(kind==='journalNumber')values.push(record&&record.number,record&&record.journalNumber,record&&record.journalNo,record&&record.id);
    (Array.isArray(record&&record.lines)?record.lines:[]).forEach(function(line){
     const accountCode=String(line.accountCode||line.account_code||''),centerCode=String(line.costCenterId||line.cost_center_id||line.projectCode||''),partyId=String(line.partyId||line.partyCode||line.analyticPartyCode||'');
     const party=journalPartyByCode.get(partyId)||{};
     const center=journalCenterByCode.get(centerCode)||{};
     if(kind==='accounts')values.push(accountCode,line.accountCode,line.account_code,line.accountName,line.account_name,journalAccountNames.get(accountCode));
     else if(kind==='costCenters')values.push(centerCode,line.costCenterId,line.cost_center_id,line.projectCode,line.costCenterName,line.cost_center_name,line.projectName,center.code,center.name);
     else if(kind==='analytics')values.push(partyId,line.partyId,line.partyCode,line.analyticPartyCode,line.partyName,line.analyticPartyName,partyName(party),party.name,party.companyName,party.employeeName,party.fullName,party.username,party.email);
     else if(kind==='invoiceNumber')values.push(line.invoiceNumber,line.invoiceNo,line.linkedInvoiceNumber,line.sourceInvoiceNumber);
     else if(kind==='checkNumber')values.push(line.checkNumber,line.checkNo);
     else if(kind==='documentNumber')values.push(line.documentNumber,line.documentNo);
    });
    return values.filter(function(value){return value!==null&&value!==undefined&&String(value)!=='';}).map(String).join(' ');
   };
   const journalAccountNeedle=normalizeJournalAccountFilter(journalAccountSearch);
   const accountFilteredJournalRows=allJournalRows.filter(function(entry){
    if(!journalAccountNeedle)return true;
    return (Array.isArray(entry.lines)?entry.lines:[]).some(function(line){
     const accountCode=String(line.accountCode||line.account_code||'');
     const accountName=String(line.accountName||line.account_name||journalAccountNames.get(accountCode)||'');
     return normalizeJournalAccountFilter(accountCode+' '+accountName).includes(journalAccountNeedle);
    });
   });
   const accountFilterPanel=h('div',{className:'flex flex-col sm:flex-row sm:items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm'},
    h('div',{className:'flex-1 min-w-0'},field(t('البحث عن حساب برقم الحساب أو اسمه','Find account by code or name'),journalAccountSearch,setJournalAccountSearch)),
    button(t('مسح بحث الحساب','Clear account search'),()=>setJournalAccountSearch(''),'muted',!journalAccountSearch),
    h('div',{className:'text-xs font-bold text-slate-500 pb-2'},t('عدد القيود التي تحتوي الحساب: ','Entries containing account: ')+accountFilteredJournalRows.length+' / '+allJournalRows.length)
   );
   const draftRows=accountFilteredJournalRows.map(function(x){
    const manual=!(x.sourceType&&x.sourceType!=='manual'),posted=x.status==='posted'||journalRecords.some(j=>j.id===x.id&&j.status==='posted');
    const debit=(x.lines||[]).reduce((sum,line)=>sum+n(line.debit),0),credit=(x.lines||[]).reduce((sum,line)=>sum+n(line.credit),0);
    return h('tr',{key:x.id,'data-search':journalRecordSearchText(x),
     'data-pest-search-accounts':journalRecordFieldSearchText(x,'accounts'),
     'data-pest-search-cost-centers':journalRecordFieldSearchText(x,'costCenters'),
     'data-pest-search-analytics':journalRecordFieldSearchText(x,'analytics'),
     'data-pest-search-invoice-number':journalRecordFieldSearchText(x,'invoiceNumber'),
     'data-pest-search-check-number':journalRecordFieldSearchText(x,'checkNumber'),
     'data-pest-search-document-number':journalRecordFieldSearchText(x,'documentNumber'),
     'data-pest-search-journal-number':journalRecordFieldSearchText(x,'journalNumber'),
     className:'border-t hover:bg-slate-50 cursor-pointer',onClick:()=>openJournalModal(x)},
     h('td',{className:'p-2 font-bold'},x.number||x.journalNumber||x.id),
     h('td',{className:'p-2'},x.date||'—'),
     h('td',{className:'p-2 min-w-[220px]'},h('div',{className:'flex flex-wrap items-center gap-2'},h('span',null,x.description||'—'),statementAttachmentAction(x))),
     h('td',{className:'p-2'},journalSourceLabel(x)),
     h('td',{className:'p-2'},(()=>{const rowStatus=posted?'posted':x.status,success=rowStatus==='posted',cancelled=['cancelled','deleted'].includes(String(rowStatus||''));return h('span',{className:'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold '+(success?'border-emerald-200 bg-emerald-50 text-emerald-700':cancelled?'border-rose-200 bg-rose-50 text-rose-700':'border-slate-200 bg-slate-50 text-slate-600')},h('span',{className:'h-2 w-2 rounded-full '+(success?'bg-emerald-500':cancelled?'bg-rose-500':'bg-slate-400')}),status(rowStatus));})()),
     h('td',{className:'p-2 text-end'},fmt(debit)),
     h('td',{className:'p-2 text-end'},fmt(credit)),
     h('td',{className:'p-2'},h('div',{className:'flex flex-wrap gap-1'},button('فتح القيد',()=>openJournalModal(x),'muted'),posted&&canFinance('journal','delete')&&canFinance('review','edit')?h('button',{type:'button',disabled:busy,onClick:event=>{event.stopPropagation();void unpostJournalDocument(x);},className:'rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 disabled:opacity-50'},'فك الترحيل'):null))
    );
   });
   const draftsPanel=panel('سجل القيود اليومية الموحد','يعرض القيود اليدوية والقيود المرحّلة الناتجة عن فواتير العملاء والموردين والخزينة والبنوك، إضافة إلى قيود أحداث المشروعات والعهد. اضغط أي صف لفتح تفاصيله. التعديل المباشر متاح للقيود اليدوية ومسودات أحداث المشروع والعهد داخل المراجعة، والقيود المرحّلة من المصادر الأخرى تُعالج من المستند الأصلي أو بقيد عكسي.',table(['رقم القيد','التاريخ','البيان','المصدر','الحالة','مدين','دائن','إجراء'],draftRows,{maxHeight:'min(58dvh, 560px)',minHeight:'180px',overflowY:'auto',overscrollBehavior:'auto',overscrollBehaviorY:'auto',scrollbarGutter:'stable'},{journalLineFilters:true}));
   const modal=journalModal&&journalModalDraft&&!(journalModalDraft.type==="journal"&&journalModalDraft.sourceType==="stockIssue"&&journalModalDraft.status==="draft")?(()=>{
    const draft=journalModalDraft,manual=!draft.sourceType||draft.sourceType==='manual',posted=draft.status==='posted'||journalRecords.some(x=>x.id===draft.id&&x.status==='posted'),stockIssueDraftEditable=draft.type==='journal'&&draft.sourceType==='stockIssue'&&draft.status==='draft',reviewEditable=draft.type==='journal'&&(['pending_review','needs_correction'].includes(draft.status)||stockIssueDraftEditable)&&!draft.inventoryMovementChange;
    const linkedInventoryMovements=journalInventoryMovementsFor(draft);
    const editable=reviewEditable,modalDebit=(draft.lines||[]).reduce((sum,line)=>sum+n(line.debit),0),modalCredit=(draft.lines||[]).reduce((sum,line)=>sum+n(line.credit),0);
    const modalLines=(draft.lines||[]).map((line,index)=>{
     const account=accounts.find(x=>String(x.code)===String(line.accountCode))||{},analyticType=analyticTypeForAccount(account,line);
     return h('div',{key:index,className:'grid grid-cols-1 md:grid-cols-12 gap-2 rounded-lg border bg-slate-50 p-2'},
      h('div',{className:'md:col-span-3'},editable?selectWithAdd('الحساب',line.accountCode||'',v=>updateJournalModalAccount(index,v),posting.map(x=>({value:x.code,label:x.code+' — '+x.name})),'chartOfAccounts',null,'journal-modal-'+String(draft.id)+'-line-'+index+'-account'):field('الحساب',(line.accountCode||'')+' — '+(account.name||''),()=>{},undefined,{disabled:true})),
      h('div',{className:'md:col-span-2'},field('البيان',line.description||'',v=>updateJournalModalLine(index,'description',v),undefined,editable?undefined:{disabled:true})),
      h('div',{className:'md:col-span-1 pest-resizable-number'},field('مدين',line.debit??'',v=>updateJournalModalLine(index,'debit',v),'number',editable?undefined:{disabled:true})),
      h('div',{className:'md:col-span-1 pest-resizable-number'},field('دائن',line.credit??'',v=>updateJournalModalLine(index,'credit',v),'number',editable?undefined:{disabled:true})),
      h('div',{className:'md:col-span-2'},editable?selectWithAdd('مركز التكلفة',line.costCenterId||'',v=>updateJournalModalLine(index,'costCenterId',v),[{value:'',label:'بدون مركز تكلفة'}].concat(activeCenters.map(x=>({value:x.code,label:x.code+' — '+x.name}))),'costCenters',null,'journal-modal-'+String(draft.id)+'-line-'+index+'-center'):field('مركز التكلفة',line.costCenterId||'بدون',()=>{},undefined,{disabled:true})),
      h('div',{className:'md:col-span-2'},editable&&analyticType?analyticPickerWithAdd('الطرف التحليلي — '+analyticPartyLabel(analyticType),analyticType,line.partyId||'',v=>{setJournalModalDraft(old=>Object.assign({},old,{lines:old.lines.map((x,i)=>i===index?Object.assign({},x,{partyType:analyticType,partyId:v}):x)}));},journalAnalyticPartyOptions(analyticType,line.accountCode,line.partyId),'journal-modal-'+String(draft.id)+'-line-'+index+'-party',[line.description,draft.description,draft.reference].join(' ')):field('الطرف التحليلي',analyticType?(line.partyId||'لم يتم اختيار طرف'):'غير مطلوب لهذا الحساب',()=>{},undefined,{disabled:true})),
      h('div',{className:'md:col-span-1'},field('تاريخ الاستحقاق',line.dueDate||'',v=>updateJournalModalLine(index,'dueDate',v),'date',editable?undefined:{disabled:true})),
      h('div',{className:'md:col-span-1'},field(["1130","2140"].includes(String(line.accountCode))?'رقم الشيك':'مرجع الاستحقاق',["1130","2140"].includes(String(line.accountCode))?line.checkNumber||'':line.dueReference||'',v=>updateJournalModalLine(index,["1130","2140"].includes(String(line.accountCode))?'checkNumber':'dueReference',v),undefined,editable?undefined:{disabled:true})),
      h('div',{className:'md:col-span-1 flex items-end'},button('حذف',()=>setJournalModalDraft(old=>Object.assign({},old,{lines:old.lines.filter((x,i)=>i!==index)})),'danger',!editable))
     );
    });
    return h('div',{className:'fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3',onClick:()=>{setJournalModal(null);setJournalModalDraft(null);}},
     h('div',{className:'w-full max-w-6xl max-h-[92vh] overflow-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3',onClick:e=>e.stopPropagation()},
      h('div',{className:'flex flex-wrap items-center justify-between gap-2'},h('h3',{className:'font-bold text-lg'},'تفاصيل القيد: '+(draft.number||draft.id)),button('إغلاق',()=>{setJournalModal(null);setJournalModalDraft(null);},'muted')),
      panel('بيانات رأس القيد','رقم الشيك والفاتورة والمستند بيانات اختيارية ويمكن تعديلها مع رأس القيد أثناء المراجعة.',h('div',{className:'grid md:grid-cols-3 gap-2'},
       field('التاريخ',draft.date||'',v=>setJournalModalDraft(old=>Object.assign({},old,{date:v})),'date',editable?undefined:{disabled:true}),
       field('المرجع',draft.reference||'',v=>setJournalModalDraft(old=>Object.assign({},old,{reference:v})),undefined,editable?undefined:{disabled:true}),
       field('رقم الشيك',draft.checkNumber||'',v=>setJournalModalDraft(old=>Object.assign({},old,{checkNumber:v})),undefined,editable?undefined:{disabled:true}),
       field('رقم الفاتورة',draft.invoiceNumber||'',v=>setJournalModalDraft(old=>Object.assign({},old,{invoiceNumber:v})),undefined,editable?undefined:{disabled:true}),
       field('رقم المستند',draft.documentNumber||'',v=>setJournalModalDraft(old=>Object.assign({},old,{documentNumber:v})),undefined,editable?undefined:{disabled:true}),
       h('div',{className:'md:col-span-3'},field('البيان',draft.description||'',v=>setJournalModalDraft(old=>Object.assign({},old,{description:v})),undefined,editable?undefined:{disabled:true}))
      )),
      h('div',{className:'flex flex-wrap items-center gap-3 text-sm'},h('b',null,'المصدر: '+journalSourceLabel(draft)),h('b',null,'الحالة: '+status(draft.status)),draft.reversalOf?h('b',null,'قيد عكسي للقيد: '+draft.reversalOf):null,draft.revisionOf?h('b',null,'تعديل للقيد الأصلي: '+draft.revisionOf):null,statementAttachmentAction(draft),journalAttachmentUploadControl(draft)),
      linkedInventoryMovements.length?h('section',{className:'rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2'},
       h('div',{className:'flex flex-wrap items-center justify-between gap-2'},h('strong',{className:'text-sm text-slate-800'},'حركات المخزن المرتبطة بالقيد'),h('span',{className:'text-xs text-slate-500'},String(linkedInventoryMovements.length)+' حركة')),
       h('div',{className:'grid grid-cols-1 md:grid-cols-2 gap-2'},...linkedInventoryMovements.map((movement,index)=>{
        const movementState=movement.reversedByJournalId?'معكوسة':movement.cancelledByJournalUnpost?'مفكوكة الترحيل':movement.cancelledByJournalDeletion?'ملغاة':'نشطة';
        return h('div',{key:String(movement.id||index),className:'rounded-lg border border-blue-100 bg-white p-2 flex flex-wrap items-center justify-between gap-2'},
         h('div',{className:'min-w-0 text-xs space-y-1'},
          h('div',{className:'font-bold text-slate-800'},String(movement.itemCode||'—')+' · '+String(movement.warehouseCode||'—')),
          h('div',{className:'text-slate-600'},String(movement.date||'—')+' · كمية '+fmt(movement.quantity)+' · قيمة '+fmt(movement.value)+' جنيه'),
          h('div',{className:'text-slate-500'},'حالة الحركة: '+movementState)
         ),
         button('فتح حركة المخزن',()=>openInventoryMovementDetails(movement),'muted',false,true)
        );
       }))
      ):(!inventoryMovementsLoaded&&canFinance("inventory","view")?h('p',{className:'text-xs text-slate-500'},'جارٍ تحميل حركات المخزن المرتبطة بالقيد...'):null),
      draft.status==='needs_correction'||draft.reviewReason||(draft.errors||[]).length?h('div',{className:'rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 space-y-1'},h('strong',null,'أسباب حاجة القيد إلى التصحيح'),draft.reviewReason?h('p',null,draft.reviewReason):null,(draft.errors||[]).length?h('ul',{className:'list-disc pr-5'},(draft.errors||[]).map((reason,index)=>h('li',{key:index},reason))):null):null,
      (draft.warnings||[]).length?h('div',{className:'rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900'},h('strong',null,'ملاحظات الفحص'),h('ul',{className:'list-disc pr-5'},draft.warnings.map((reason,index)=>h('li',{key:index},reason)))):null,
      draft.sourceType==='journalRevision'?h('label',{className:'block text-sm font-bold'},'ملاحظات التعديل / سبب إعادة القيد للمراجعة',h('textarea',{value:draft.revisionNotes||'',onChange:e=>setJournalModalDraft(old=>Object.assign({},old,{revisionNotes:e.target.value})),rows:3,disabled:!editable,className:'mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal bg-white'})):null,
      h('div',{className:'space-y-2'},...modalLines,editable?button('إضافة سطر',()=>setJournalModalDraft(old=>Object.assign({},old,{lines:(old.lines||[]).concat([{accountCode:'6100',description:'',debit:0,credit:0,costCenterId:'',partyType:'',partyId:''}])})),'muted'):null),
      h('div',{className:'flex flex-wrap gap-4 rounded-lg border p-3'},h('b',null,'المدين: '+fmt(modalDebit)),h('b',null,'الدائن: '+fmt(modalCredit)),h('b',{className:Math.abs(modalDebit-modalCredit)<0.01?'text-emerald-700':'text-rose-700'},'الفرق: '+fmt(modalDebit-modalCredit))),
      h('div',{className:'flex flex-wrap gap-2'},
       editable?button(stockIssueDraftEditable?'حفظ تعديلات إذن الصرف':draft.status==='needs_correction'&&manual?'حفظ التصحيح وترحيل القيد':'حفظ وإرسال التعديلات للمراجعة',saveJournalModal,'primary',busy):null,
       posted&&canFinance('journal','edit')?button('تعديل القيد',()=>void startJournalRevision(draft,'edit'),'primary',busy||!manual||!canFinance('review','edit')||!!draft.pendingRevisionId||!!draft.revisedByJournalId||!!draft.reversalJournalId||!!draft.reversedByJournalId):null,
       posted&&canFinance('journal','edit')?button('إرجاع للمراجعة',()=>void startJournalRevision(draft,'return'),'muted',busy||!manual||!canFinance('review','edit')||!!draft.pendingRevisionId||!!draft.revisedByJournalId||!!draft.reversalJournalId||!!draft.reversedByJournalId):null,
       posted&&!manual&&draft.sourceType==='invoice'?h('p',{className:'w-full text-xs text-amber-800'},'هذا قيد فاتورة مرحّل؛ يمكنك إنشاء قيد عكسي للمراجعة أو حذف القيد ومصدره. التعديل المباشر يتم بإلغاء القيد ثم إصدار فاتورة صحيحة جديدة.'):null,
        posted&&!manual&&draft.sourceType!=='invoice'?h('p',{className:'w-full text-xs text-amber-700'},'هذا القيد ناتج عن مستند مصدر؛ تتم معالجة التعديل من المستند الأصلي للحفاظ على الأرصدة الفرعية والمخزون.'):null,
       posted&&(manual||draft.sourceType==='invoice')&&canFinance('journal','add')?button('إنشاء قيد عكسي',()=>void reverseJournal(draft),'success',busy||!!draft.reversalJournalId||!!draft.pendingRevisionId||!!draft.revisedByJournalId||!!draft.reversedByJournalId):null,
       !posted?button('إلغاء القيد',()=>void cancelJournal(draft),'muted',busy||!canFinance('journal','edit')):null,
       canFinance('journal','delete')?button(posted&&!manual?'حذف القيد ومصدره':'حذف القيد',()=>void deleteJournalDocument(draft),'danger',busy):null
      )
     )
    );
   })():null;
  return h('div',{className:'space-y-4'},journalEditorPanel,accountFilterPanel,draftsPanel,modal,renderReviewJournalEditor());
 };
 const renderInvoices = function() {
  const eligibleVatCodes=rows(master.taxCodes).filter(x=>x.taxType===vatTypeForInvoice(invoice.type)&&x.active!==false&&(!x.effectiveFrom||!invoice.date||String(x.effectiveFrom)<=String(invoice.date)));
  const headFields = h('div',{className:'grid md:grid-cols-3 gap-3'},
   select('نوع الفاتورة',invoice.type,function(v){setInvoiceTypeManuallySelected(true);setInvoicePartySearch('');setInvoice(function(old){return Object.assign({},old,{type:v,partyId:'',partyName:'',partyTaxNumber:'',taxCode:defaultVatCodeForInvoice(v),taxType:vatTypeForInvoice(v),taxRate:'14',taxAmount:''});});},[{value:'purchase',label:'مشتريات / مورد'},{value:'sales',label:'مبيعات / عميل'}]),
   select('العملة',invoice.currency||'EGP',function(v){setInvoice(old=>Object.assign({},old,{currency:v}));},[{value:'EGP',label:'EGP — جنيه مصري'}].concat(invoice.currency&&invoice.currency!=='EGP'?[{value:invoice.currency,label:invoice.currency+' — موقوف حتى تفعيل أسعار الصرف'}]:[])),
   field('رقم الفاتورة',invoice.number,function(v){setInvoice(function(old){return Object.assign({},old,{number:v});});}),
   h('div',{className:'flex items-end'},h('button',{type:'button',className:'rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800',onClick:function(){const year=String(invoice.date||today()).slice(0,4),prefix=invoice.type==='sales'?'S':'P',pattern=new RegExp('^'+prefix+'-'+year+'-([0-9]+)$');const last=(documents||[]).reduce(function(max,doc){const match=doc&&doc.type==='invoice'&&String(doc.invoiceType||'purchase')===String(invoice.type)?pattern.exec(String(doc.number||'')):null;return match?Math.max(max,Number(match[1])):max;},0);setInvoice(function(old){return Object.assign({},old,{number:prefix+'-'+year+'-'+String(last+1).padStart(4,'0')});});}},'اقترح رقمًا')),
   field('التاريخ',invoice.date,function(v){setInvoice(function(old){return Object.assign({},old,{date:v});});},'date'),
   field('تاريخ الاستحقاق',invoice.dueDate||'',function(v){setInvoice(function(old){return Object.assign({},old,{dueDate:v});});},'date'),
   partyPicker(invoice.type==='purchase'?'المورد':'العميل',parties,invoice.partyId,function(p){setInvoice(old=>Object.assign({},old,{partyId:p.code||p.id||'',partyName:partyName(p)||'',partyTaxNumber:partyTaxNumber(p)||''}));},invoicePartySearch,setInvoicePartySearch,invoice.type==='purchase'?'vendor':'customer',false),
   select('المشروع المرتبط',invoice.projectCode,function(v){setInvoice(function(old){return Object.assign({},old,{projectCode:v});});},[{value:'',label:'بدون مشروع'}].concat(projects.filter(p=>p.active!==false).map(function(p){return {value:p.code||p.id,label:(p.name||p.code)+' ('+(p.code||p.id)+')'};}))),
   select('كود ضريبة القيمة المضافة',invoice.taxCode||defaultVatCodeForInvoice(invoice.type),function(v){const chosen=rows(master.taxCodes).find(x=>String(x.code)===String(v));setInvoice(function(old){return Object.assign({},old,{taxCode:v,taxType:chosen&&chosen.taxType?chosen.taxType:vatTypeForInvoice(old.type),taxRate:chosen&&chosen.rate!==undefined?String(chosen.rate):'14'});});},eligibleVatCodes.map(function(code){return {value:code.code,label:code.code+' — '+(code.name||'')+' ('+Number(code.rate||0)+'%)'};})),
   h('div',{className:'rounded-lg border bg-slate-50 p-2 text-sm flex flex-col justify-center'},h('span',{className:'text-xs text-slate-500'},'نسبة الكود المختار'),h('strong',null,String(invoice.taxRate||'14')+'%')),
   field('الضريبة (قيمة ثابتة اختيارية)',invoice.taxAmount,function(v){setInvoice(function(old){return Object.assign({},old,{taxAmount:v});});},'number'),
   field('خصم الفاتورة',invoice.discount,function(v){setInvoice(function(old){return Object.assign({},old,{discount:v});});},'number'),
   h('div',{className:'md:col-span-3 flex flex-wrap items-end gap-3 p-3 border rounded-xl bg-blue-50/50'},
    h('label',{className:'block text-sm font-bold flex-1 min-w-[220px]'},'صورة / PDF الفاتورة',h('input',{type:'file',accept:'image/jpeg,image/png,image/webp,application/pdf',onChange:function(e){const file=e.target.files&&e.target.files[0]||null;setInvoiceFile(file);setOcrSuggestions({party:null,items:[]});setInvoiceCodingModalOpen(false);setNotice('');setError('');},className:'block mt-1 w-full text-sm'}),invoiceFile?h('small',{className:'block mt-1 text-slate-600 font-normal'},invoiceFile.name,invoiceFile.type==='application/pdf'?' — سيتم تحليل صفحات PDF وإرفاق الملف الأصلي':' — جاهز للقراءة'):null),
    button(busy?'جارٍ قراءة الفاتورة...':'قراءة الصورة / PDF وملء الحقول',()=>readImage(invoiceFile),'primary',busy||!invoiceFile),
    button('مسح الفاتورة',clearInvoiceEntry,'danger',busy||!!invoice.id&&!canFinance('invoices','delete'))
   )
  );
  const invoiceHead = h('section',{className:'space-y-3 min-w-0'},h('div',{className:'space-y-1'},h('h3',{className:'text-sm font-extrabold text-slate-800'},'بيانات الفاتورة'),h('p',{className:'text-xs text-slate-500 leading-5'},'أدخل بيانات الطرف والتاريخ والعملة والمشروع، أو ارفع صورة الفاتورة لقراءة البيانات تلقائيًا.')),headFields);
  const otherTaxRows=(invoice.otherTaxes||[]).map(function(tax,index){
   return h('div',{key:'other-tax-'+index,className:'grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border bg-slate-50 p-3'},
    h('div',{className:'md:col-span-3'},field('وصف الضريبة / الرسم',tax.description||'',v=>updateInvoiceOtherTax(index,'description',v))),
    h('div',{className:'md:col-span-2'},field('النسبة %',tax.rate==null?'':tax.rate,v=>updateInvoiceOtherTax(index,'rate',v),'number')),
    h('div',{className:'md:col-span-2'},field('القيمة الثابتة (اختياري)',tax.amount==null?'':tax.amount,v=>updateInvoiceOtherTax(index,'amount',v),'number')),
    h('div',{className:'md:col-span-3'},selectWithAdd('الحساب المحاسبي',tax.accountCode||'',v=>updateInvoiceOtherTax(index,'accountCode',v),posting.map(a=>({value:a.code,label:a.code+' — '+a.name})),'chartOfAccounts')),
    h('div',{className:'md:col-span-2 flex items-end'},button('حذف الضريبة',()=>setInvoice(old=>Object.assign({},old,{otherTaxes:(old.otherTaxes||[]).filter((x,j)=>j!==index)})),'danger'))
   );
  });
  const otherTaxesPanel=h('section',{className:'space-y-3 min-w-0 border-t border-slate-200 pt-4'},h('div',{className:'space-y-1'},h('h4',{className:'text-sm font-bold text-slate-800'},'ضرائب ورسوم أخرى (اختياري)'),h('p',{className:'text-xs text-slate-500 leading-5'},'تُحسب النسبة على صافي الفاتورة عند ترك القيمة الثابتة فارغة. اختر حسابًا محاسبيًا لكل ضريبة أو رسم إضافي حتى يظهر منفصلًا في القيد.')),h('div',{className:'space-y-2'},...otherTaxRows,button('إضافة ضريبة / رسم آخر',()=>setInvoice(old=>Object.assign({},old,{otherTaxes:(old.otherTaxes||[]).concat([{description:'',taxCode:'',rate:'',amount:'',accountCode:''}])})),'muted')));
  const invoiceRows = invoice.lines.map(function(line,index) {
   const itemOptions=[{value:'',label:'اختر الصنف'}].concat(activeItems.map(function(x){return {value:x.code,label:x.code+' — '+x.name+' '+(x.version||'')};}));
   const expectedAccountType=invoice.type==='purchase'?'expense':'revenue';
   const accountOptions=posting.filter(function(a){return a.type===expectedAccountType;}).map(function(a){return {value:a.code,label:a.code+' — '+a.name};});
   const centerOptions=[{value:'',label:'بدون'}].concat(activeCenters.map(function(x){return {value:x.code,label:x.code+' — '+x.name};}));
   const warehouseOptions=[{value:'default',label:'المخزن الافتراضي'}].concat(rows(master.warehouses).filter(function(warehouse){return warehouse.active!==false;}).map(function(warehouse){return {value:warehouse.code,label:warehouse.code+' — '+warehouse.name};}));
   if(line.warehouseCode&&!warehouseOptions.some(function(option){return option.value===line.warehouseCode;}))warehouseOptions.push({value:line.warehouseCode,label:line.warehouseCode+' — كود مخزن يحتاج مراجعة'});
   return h('div',{key:index,className:'grid grid-cols-1 md:grid-cols-12 gap-2 p-3 border bg-slate-50 rounded-xl'},
    h('div',{className:'md:col-span-3'},field('وصف البند',line.description,function(v){updateI(index,'description',v);})),
    h('div',{className:'md:col-span-2'},select('طبيعة البند',line.kind,function(v){updateI(index,'kind',v);},[{value:'stock',label:'بضاعة / صنف يدخل المخزون'},{value:'service',label:'مصروف أو خدمة لا تدخل المخزون'}])),
    h('div',{className:'md:col-span-2'},line.kind==='stock'?selectWithAdd('كود الصنف',line.itemCode,function(v){updateI(index,'itemCode',v);},itemOptions,'items'):selectWithAdd(invoice.type==='purchase'?'حساب المصروف':'حساب الإيراد',invoice.type==='purchase'?line.accountCode:line.incomeAccountCode,function(v){updateI(index,invoice.type==='purchase'?'accountCode':'incomeAccountCode',v);},accountOptions,'chartOfAccounts',{type:invoice.type==='purchase'?'expense':'revenue',nature:invoice.type==='purchase'?'debit':'credit',parentCode:invoice.type==='purchase'?'6':'4'})),
    h('div',{className:'md:col-span-1'},field('الكمية',line.quantity,function(v){updateI(index,'quantity',v);},'number')),
    h('div',{className:'md:col-span-1'},field('السعر',line.unitPrice,function(v){updateI(index,'unitPrice',v);},'number')),
    h('div',{className:'md:col-span-1'},field('الخصم',line.discount,function(v){updateI(index,'discount',v);},'number')),
    h('div',{className:'md:col-span-1'},selectWithAdd('مركز التكلفة',line.costCenterId,function(v){updateI(index,'costCenterId',v);},centerOptions,'costCenters')),
    line.kind==='stock'?h('div',{className:'md:col-span-12 flex flex-wrap items-center justify-end gap-2'},h('div',{className:'w-full md:w-1/3'},select('المخزن',line.warehouseCode||'default',function(v){updateI(index,'warehouseCode',v);},warehouseOptions))):null,
    h('div',{className:'md:col-span-1 flex items-end'},button('حذف',function(){setInvoice(function(old){return Object.assign({},old,{lines:old.lines.filter(function(x,j){return j!==index;})});});},'danger'))
   );
  });
  const addInvoiceLine = button('إضافة بند',function(){setInvoice(function(old){return Object.assign({},old,{lines:old.lines.concat([{description:'',kind:'stock',itemCode:'',quantity:'1',unit:'قطعة',unitPrice:'',discount:'',accountCode:'6100',incomeAccountCode:'4100',costCenterId:'',warehouseCode:'default'}])});});});
  const invoiceLines = h('section',{className:'space-y-3 min-w-0 border-t border-slate-200 pt-4'},h('div',{className:'space-y-1'},h('h3',{className:'text-sm font-extrabold text-slate-800'},'تصنيف بنود الفاتورة'),h('p',{className:'text-xs text-slate-500 leading-5'},'يمكن أن تحتوي الفاتورة الواحدة على بضاعة تدخل المخزون ومصروفات أو خدمات. حدّد طبيعة كل بند بشكل مستقل، ثم اختر الحساب المناسب.')),h('div',{className:'space-y-3'},...invoiceRows,addInvoiceLine));
  const suggestionCards=[];
  if(ocrSuggestions.party)suggestionCards.push(h('div',{key:'suggest-party',className:'flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border bg-amber-50'},h('div',{className:'min-w-0'},h('b',null,(ocrSuggestions.party.partyType==='vendor'?'مورد':'عميل')+' غير مسجل: '+ocrSuggestions.party.name),h('p',{className:'text-xs text-slate-600'},'الكود المقترح '+ocrSuggestions.party.code+' — افتح شاشة التكويد لمراجعة البيانات وحفظها')),button('تكويد الطرف واختياره',()=>{
   const suggested=ocrSuggestions.party;
   openQuickAdd('parties',(code,createdItem)=>{
    const saved=createdItem||suggested;
    setInvoice(old=>Object.assign({},old,{partyId:code,partyName:partyName(saved),partyTaxNumber:partyTaxNumber(saved)}));
    setInvoicePartySearch(partyName(saved));
    setOcrSuggestions(old=>Object.assign({},old,{party:null}));
    if(!(ocrSuggestions.items||[]).length)setInvoiceCodingModalOpen(false);
   },{code:suggested.code,name:suggested.name,partyType:suggested.partyType,taxNumber:suggested.taxNumber});
  },'primary')));
  ocrSuggestions.items.forEach(function(item){
   suggestionCards.push(h('div',{key:'suggest-'+item.index,className:'flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border bg-amber-50'},h('div',{className:'min-w-0'},h('b',null,'صنف مخزني غير مسجل: '+item.name),h('p',{className:'text-xs text-slate-600'},'الكود المقترح '+item.code+' — سيتم ربطه ببند الفاتورة بعد الحفظ')),button('تكويد الصنف واختياره',()=>openQuickAdd('items',(code,savedItem)=>{setInvoice(old=>Object.assign({},old,{lines:old.lines.map((line,index)=>index===item.index?Object.assign({},line,{itemCode:code}):line)}));setOcrSuggestions(old=>Object.assign({},old,{items:old.items.filter(x=>x.index!==item.index)}));const remainingItems=(ocrSuggestions.items||[]).filter(x=>x.index!==item.index);if(!ocrSuggestions.party&&!remainingItems.length)setInvoiceCodingModalOpen(false);},{code:item.code,name:item.name,unit:'قطعة',warehouseCode:'default',itemType:'stock'}),'primary')));
  });
  const suggestionsPanel=suggestionCards.length?h('div',{className:'rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2'},h('div',{className:'font-bold text-sm text-amber-900'},'اقتراحات التكويد بعد قراءة الفاتورة'),h('p',{className:'text-xs text-amber-800 leading-5'},'تم اكتشاف '+suggestionCards.length+' سجل غير موجود في دليل البيانات. راجع الأكواد واحفظها؛ لن يتم إنشاء أي سجل تلقائيًا.'),h('div',{className:'flex flex-wrap items-center gap-2'},button('فتح شاشة مراجعة التكويد ('+suggestionCards.length+')',()=>setInvoiceCodingModalOpen(true),'primary'),h('span',{className:'text-xs text-slate-600'},'بعد الحفظ سيتم اختيار الطرف والصنف تلقائيًا في الفاتورة.'))):null;
  const invoiceCodingModal=invoiceCodingModalOpen&&suggestionCards.length?h('div',{className:'fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/75 p-2 sm:p-4',onClick:()=>setInvoiceCodingModalOpen(false)},
   h('section',{className:'w-full max-w-4xl max-h-[92vh] overflow-auto rounded-2xl bg-white shadow-2xl',onClick:event=>event.stopPropagation()},
    h('header',{className:'sticky top-0 z-10 flex items-center justify-between gap-3 rounded-t-2xl bg-slate-900 p-3 sm:p-4 text-white'},
     h('div',{className:'min-w-0'},h('h3',{className:'font-extrabold text-base'},'مراجعة وتكويد البيانات غير المسجلة'),h('p',{className:'mt-1 text-xs text-slate-200'},'عدد السجلات التي تحتاج إلى تكويد: '+suggestionCards.length)),
     button('إغلاق',()=>setInvoiceCodingModalOpen(false),'muted')
    ),
    h('div',{className:'space-y-2 p-3 sm:p-4'},
     h('p',{className:'text-sm text-slate-700'},'راجع كل طرف أو صنف. عند الضغط على «تكويد» ستفتح شاشة البيانات الأساسية لإكمال الكود والاسم وبياناته ثم حفظه. لن يُنشأ أي سجل قبل الحفظ، وبعد الحفظ سيتم اختياره وربطه بالفاتورة الحالية.'),
     ...suggestionCards
    ),
    h('footer',{className:'sticky bottom-0 flex justify-between gap-2 border-t bg-white p-3'},
     h('span',{className:'self-center text-xs text-slate-500'},'يمكن إغلاق النافذة والعودة إليها من اقتراحات التكويد في الفاتورة.'),
     button('العودة إلى الفاتورة',()=>setInvoiceCodingModalOpen(false),'muted')
    )
   )
  ):null;
  const previewRows=[];
  const previewCenterOptions=[{value:'',label:'بدون مركز تكلفة (اختياري)'}].concat(activeCenters.map(x=>({value:x.code,label:x.code+' — '+x.name})));
  const invoiceAnalyticPartyType=invoice.type==='purchase'?'vendor':'customer';
  const invoiceAccountChoices=posting.map(account=>({value:account.code,label:account.code+' — '+account.name}));
  const invoiceManualJournalLines=Array.isArray(invoice.manualJournalLines)?invoice.manualJournalLines:[];
  const updateInvoiceJournalAccount=(key,value,forcedType)=>{
   const selectedAccount=posting.find(item=>String(item.code)===String(value));
   const nextType=forcedType||analyticTypeForAccount(selectedAccount,{})||(String(value)==="2120"?invoiceAnalyticPartyType:"");
   setInvoice(old=>{
    const overrides=Object.assign({},old.journalLineOverrides||{}),current=Object.assign({},overrides[key]||{});
    const currentAccount=posting.find(item=>String(item.code)===String(current.accountCode||""));
    const currentType=String(current.partyType||analyticTypeForAccount(currentAccount,{})||"");
    const keepParty=Boolean(nextType&&currentType===nextType&&current.partyId);
    const partyId=nextType?(keepParty?String(current.partyId):(nextType===invoiceAnalyticPartyType?String(old.partyId||""):"")):"";
    overrides[key]=Object.assign({},current,{accountCode:String(value),partyType:nextType,partyId});
    const match=/^invoiceLine:(\d+)$/.exec(key);
    const lines=(old.lines||[]).map((line,index)=>{
     if(!match||Number(match[1])!==index||old.type!=="purchase"||line.kind!=="stock"||!selectedAccount||selectedAccount.type!=="expense")return line;
     return Object.assign({},line,{kind:"service",accountCode:String(value)});
    });
    return Object.assign({},old,{lines,journalLineOverrides:overrides});
   });
  };
  const invoiceBaseAmounts=invoice.lines.map(line=>Math.max(0,n(line.quantity)*n(line.unitPrice)-n(line.discount)));
  const invoiceBaseSubtotal=invoiceBaseAmounts.reduce((sum,value)=>sum+value,0);
  let invoiceDiscountRemaining=n(invoice.discount||0);
  const invoiceNetLineAmounts=invoiceBaseAmounts.map((value,index)=>{
   const share=index===invoiceBaseAmounts.length-1?invoiceDiscountRemaining:(invoiceBaseSubtotal>0?Math.round(n(invoice.discount||0)*value/invoiceBaseSubtotal*100)/100:0);
   invoiceDiscountRemaining=Math.round((invoiceDiscountRemaining-share)*100)/100;
   return Math.max(0,Math.round((value-share)*100)/100);
  });
  const updateInvoiceManualLine=(index,fieldName,value)=>setInvoice(old=>Object.assign({},old,{manualJournalLines:(old.manualJournalLines||[]).map((line,i)=>i===index?Object.assign({},line,{[fieldName]:value}):line)}));
  const invoiceAnalyticPartyControl=(accountCode,key,forcedType,basePartyId)=>{
   const account=posting.find(item=>String(item.code)===String(accountCode||'')),type=forcedType||analyticTypeForAccount(account,{})||(String(accountCode)==="2120"?invoiceAnalyticPartyType:"");
   if(!type)return h('span',{className:'text-xs text-slate-400'},'—');
   const fallbackPartyId=basePartyId!==undefined?basePartyId:(type===invoiceAnalyticPartyType?invoice.partyId:'');
   const partyId=String(invoiceJournalOverride(key,'partyId',fallbackPartyId||'')||''),options=journalAnalyticPartyOptions(type,accountCode,partyId);
   if(key==='party'){
    const selected=options.find(option=>String(option.value)===partyId);
    return h('div',{className:'min-w-[140px] rounded-lg border border-blue-100 bg-blue-50 px-2 py-1.5 text-xs'},h('div',{className:'font-bold text-blue-700'},'الطرف التحليلي — '+analyticPartyLabel(type)),h('div',{className:'mt-0.5 break-words font-semibold text-slate-800'},selected?selected.label:(invoice.partyName||partyId||'غير محدد')));
   }
   return analyticPickerWithAdd('الطرف التحليلي',type,partyId,value=>{
    updateInvoiceJournalOverride(key,'partyType',type);
    updateInvoiceJournalOverride(key,'partyId',value);
   },options,'invoice-journal-analytic-'+key,invoice.number||'');
  };
  const previewAmounts=[];
  const pushInvoicePreviewRow=(key,base,options={})=>{
   const accountCode=invoiceJournalOverride(key,'accountCode',base.accountCode||''),description=invoiceJournalOverride(key,'description',base.description||''),centerCode=invoiceJournalOverride(key,'costCenterId',base.costCenterId||'');
   if(invoiceJournalOverride(key,'deleted',false)===true)return;
   const debit=invoiceJournalOverride(key,'debit',base.debit||0),credit=invoiceJournalOverride(key,'credit',base.credit||0);
   const accountOptions=options.partyType?posting.filter(account=>account.subledgerType===options.partyType).map(account=>({value:account.code,label:account.code+' — '+account.name})):invoiceAccountChoices;
   const accountControl=selectWithAdd(options.partyType?'حساب الطرف':'الحساب المحاسبي',accountCode,value=>{
    if(options.onAccountChange)options.onAccountChange(value);else updateInvoiceJournalAccount(key,value,options.partyType);
   },accountOptions,'chartOfAccounts',options.partyType?{subledgerType:options.partyType}:undefined);
   const descriptionControl=field('البيان',description,value=>(options.onDescriptionChange||((next)=>updateInvoiceJournalOverride(key,'description',next)))(value));
   const centerControl=selectWithAdd('مركز التكلفة',centerCode,value=>updateInvoiceJournalOverride(key,'costCenterId',value),previewCenterOptions,'costCenters');
   const analyticControl=invoiceAnalyticPartyControl(accountCode,key,options.partyType,options.partyId);
   const debitControl=field('مدين',debit==null?'':String(debit),value=>updateInvoiceJournalOverride(key,'debit',value),'number');
   const creditControl=field('دائن',credit==null?'':String(credit),value=>updateInvoiceJournalOverride(key,'credit',value),'number');
   previewAmounts.push({debit:n(debit),credit:n(credit)});
   previewRows.push(h('tr',{key,className:'border-t'},h('td',{className:'p-2 min-w-[190px]'},accountControl),h('td',{className:'p-2 min-w-[190px]'},descriptionControl),h('td',{className:'p-2 min-w-[160px]'},centerControl),h('td',{className:'p-2 min-w-[170px]'},analyticControl),h('td',{className:'p-2 min-w-[105px]'},debitControl),h('td',{className:'p-2 min-w-[105px]'},creditControl),h('td',{className:'p-2'},button('حذف',()=>updateInvoiceJournalOverride(key,'deleted',true),'danger'))));
  };
  invoice.lines.forEach(function(line,index){
   const lineKey='invoiceLine:'+index,amount=invoiceNetLineAmounts[index]||0;
   const baseAccountCode=invoice.type==='purchase'?(line.kind==='stock'?'1300':line.accountCode||'6100'):(line.kind==='stock'?'4100':line.incomeAccountCode||'4200');
   pushInvoicePreviewRow(lineKey,{accountCode:baseAccountCode,description:line.description||('بند فاتورة '+(index+1)),costCenterId:line.costCenterId||(invoice.projectCode||''),debit:invoice.type==='purchase'?amount:0,credit:invoice.type==='sales'?amount:0});
  });
  if(primaryVat){
   const key='primaryVat',baseAccount=invoice.type==='purchase'?'1410':'2110';
   pushInvoicePreviewRow(key,{accountCode:baseAccount,description:invoice.type==='purchase'?'ضريبة مدخلات 14%':'ضريبة مخرجات 14%',debit:invoice.type==='purchase'?primaryVat:0,credit:invoice.type==='sales'?primaryVat:0,costCenterId:''});
  }
  (invoice.otherTaxes||[]).forEach(function(extra,index){
   const fixed=extra.amount!==''&&extra.amount!==null&&extra.amount!==undefined,amount=fixed?n(extra.amount):net*n(extra.rate)/100;
   if(!amount&&!extra.description&&!extra.accountCode)return;
   const key='otherTax:'+index;
   pushInvoicePreviewRow(key,{accountCode:extra.accountCode||'',description:extra.description||('ضريبة / رسم إضافي '+(index+1)),debit:invoice.type==='purchase'?amount:0,credit:invoice.type==='sales'?amount:0,costCenterId:''},{onAccountChange:value=>{updateInvoiceOtherTax(index,'accountCode',value);const nextAccount=posting.find(item=>String(item.code)===String(value)),nextType=analyticTypeForAccount(nextAccount,{})||(String(value)==="2120"?invoiceAnalyticPartyType:"");updateInvoiceJournalOverride(key,'partyType',nextType);updateInvoiceJournalOverride(key,'partyId','');},onDescriptionChange:value=>updateInvoiceOtherTax(index,'description',value)});
  });
  const partyKey='party',partyType=invoiceAnalyticPartyType,partyBaseAccount=invoice.type==='purchase'?'281':'1210';
  pushInvoicePreviewRow(partyKey,{accountCode:partyBaseAccount,description:invoice.type==='purchase'?'فاتورة مشتريات':'فاتورة مبيعات',debit:invoice.type==='sales'?total:0,credit:invoice.type==='purchase'?total:0,costCenterId:''},{partyType,partyId:invoice.partyId});
  invoiceManualJournalLines.forEach((line,index)=>{
   const key='manual:'+index,accountCode=line.accountCode||'',account=posting.find(item=>String(item.code)===String(accountCode)),type=analyticTypeForAccount(account,line)||(String(accountCode)==="2120"?invoiceAnalyticPartyType:""),partyId=String(line.partyId||'');
   const update=(fieldName,value)=>updateInvoiceManualLine(index,fieldName,value);
   const accountControl=selectWithAdd('الحساب المحاسبي',accountCode,value=>{const nextAccount=posting.find(item=>String(item.code)===String(value)),nextType=analyticTypeForAccount(nextAccount,{})||(String(value)==="2120"?invoiceAnalyticPartyType:"");update('accountCode',value);update('partyType',nextType);update('partyId',nextType==='bankAccount'?'BDE-EGP':'');},invoiceAccountChoices,'chartOfAccounts');
   const descriptionControl=field('البيان',line.description||'',value=>update('description',value));
   const centerControl=selectWithAdd('مركز التكلفة',line.costCenterId||'',value=>update('costCenterId',value),previewCenterOptions,'costCenters');
   const analyticControl=type?analyticPickerWithAdd('الطرف التحليلي',type,partyId,value=>{update('partyType',type);update('partyId',value);},journalAnalyticPartyOptions(type,accountCode,partyId),'invoice-manual-analytic-'+index,line.description||invoice.number||''):h('span',{className:'text-xs text-slate-400'},'—');
   const debitControl=field('مدين',line.debit==null?'':String(line.debit),value=>update('debit',value),'number');
   const creditControl=field('دائن',line.credit==null?'':String(line.credit),value=>update('credit',value),'number');
   previewAmounts.push({debit:n(line.debit),credit:n(line.credit)});
   previewRows.push(h('tr',{key,className:'border-t bg-blue-50/30'},h('td',{className:'p-2 min-w-[190px]'},accountControl),h('td',{className:'p-2 min-w-[190px]'},descriptionControl),h('td',{className:'p-2 min-w-[160px]'},centerControl),h('td',{className:'p-2 min-w-[170px]'},analyticControl),h('td',{className:'p-2 min-w-[105px]'},debitControl),h('td',{className:'p-2 min-w-[105px]'},creditControl),h('td',{className:'p-2'},button('حذف',()=>setInvoice(old=>Object.assign({},old,{manualJournalLines:(old.manualJournalLines||[]).filter((item,i)=>i!==index)})),'danger'))));
  });
  const previewDebit=previewAmounts.reduce((sum,line)=>sum+n(line.debit),0),previewCredit=previewAmounts.reduce((sum,line)=>sum+n(line.credit),0),previewDifference=previewDebit-previewCredit;
  const journalPreview=h('section',{className:'space-y-3 min-w-0 border-t border-slate-200 pt-4'},h('div',{className:'space-y-1'},h('h3',{className:'text-sm font-extrabold text-slate-800'},'المقترح المحاسبي قبل الحفظ (قيد اليومية)'),h('p',{className:'text-xs text-slate-500 leading-5'},'يمكنك تعديل الحساب والبيان ومركز التكلفة والطرف التحليلي والمدين والدائن لكل سطر، وإضافة أو حذف سطور القيد. لن يتم اعتماد الفاتورة إلا بعد التأكد من صلاحية الحسابات واتزان القيد.')),table(['الحساب المحاسبي','البيان','مركز التكلفة','الطرف التحليلي','مدين','دائن','إجراء'],previewRows,null,{hideSearch:true}),h('div',{className:'flex flex-wrap gap-3 text-xs font-bold text-slate-700'},h('span',null,'إجمالي المدين: '+fmt(previewDebit)),h('span',null,'إجمالي الدائن: '+fmt(previewCredit)),h('span',{className:Math.abs(previewDifference)>0.01?'text-rose-700':'text-emerald-700'},'الفرق الحالي: '+fmt(previewDifference))),h('div',{className:'flex flex-wrap items-center gap-2'},button('＋ إضافة سطر للقيد',()=>setInvoice(old=>Object.assign({},old,{manualJournalLines:(old.manualJournalLines||[]).concat([{accountCode:'6100',description:'',debit:0,credit:0,costCenterId:'',partyType:'',partyId:''}])})),'muted')));
  const activeEmployees=(userDirectory||[]).filter(u=>u.uid&&u.uid!==currentUser.uid&&["active","نشط","مفعل","enabled"].includes(String(u.status||"").toLowerCase()));
  const delegationPanel=h('section',{className:'space-y-3 min-w-0 border-t border-slate-200 pt-4'},h('div',{className:'space-y-1'},h('h3',{className:'text-sm font-extrabold text-slate-800'},'التحويل إلى مستخدم آخر'),h('p',{className:'text-xs text-slate-500 leading-5'},'عند نقص تصنيف مخزني أو بيانات، احفظ الفاتورة كمسودة وحوّلها لموظف مختص. ستعود إليك بعد استكمال المطلوب لتراجعها وترسلها للمراجعة.')),h('div',{className:'grid md:grid-cols-3 gap-3'},
   select('المستخدم المسؤول عن الاستكمال',assignmentUserUid,v=>setAssignmentUserUid(v),[{value:'',label:'اختر المستخدم'},...activeEmployees.map(u=>({value:u.uid,label:(u.fullName||u.username||u.email)+' — '+(u.jobTitle||'')}))]),
   h('div',{className:'md:col-span-2'},field('المطلوب منه',assignmentInstruction,setAssignmentInstruction)),
   button('حفظ كمسودة فقط',saveInvoiceDraft,'muted',busy||!canFinance("invoices",invoice.id?"edit":"add")),
   button('حفظ المسودة وتحويلها',assignInvoiceToUser,'primary',busy||!assignmentUserUid||!canFinance("assignments","add")||!canFinance("invoices",invoice.id?"edit":"add"))
  ));
  const totalsBox = h('div',{className:'flex flex-wrap items-center gap-3 p-3 bg-white border rounded-xl'},h('b',null,'الصافي: '+fmt(net)),h('b',null,'ضريبة القيمة المضافة 14%: '+fmt(primaryVat)),h('b',null,'الضرائب الأخرى: '+fmt(otherTaxTotal)),h('b',null,'الإجمالي: '+fmt(total)),button('حفظ وإرسال للمراجعة',submitInvoice,'primary',busy||!canFinance("invoices",invoice.id?"edit":"add")),button('مسح / إلغاء الفاتورة',clearInvoiceEntry,'danger',busy||!!invoice.id&&!canFinance("invoices","delete")));
  const decisionPanel=invoiceDecisionDoc?panel('قرار الفاتورة المحوّلة أو غير المكتملة','الفاتورة '+(invoiceDecisionDoc.number||invoiceDecisionDoc.id)+' — '+(invoiceDecisionDoc.partyName||'')+' · '+status(invoiceDecisionDoc.status),h('div',{className:'flex flex-wrap items-center gap-2'},
    h('p',{className:'text-sm text-slate-600'},'يمكن إلغاء الفاتورة وإغلاق مهمة الاستكمال من هنا. أما الاعتماد والترحيل فيتم من قائمة المراجعة، والقيد المرحّل من شاشة القيود اليومية.'),
    canFinance('invoices','delete')?button('إلغاء الفاتورة وإغلاق التحويل',()=>void deleteInvoiceRecord(invoiceDecisionDoc),'danger',busy):null,
    button('إخفاء التفاصيل',()=>setInvoiceDecisionDoc(null),'muted')
   )):null;
   const correctionRows=documents.filter(function(x){return x.type==='invoice'&&['needs_correction','draft','returned_to_creator'].includes(x.status);}).map(function(x){
   const reason=[...(x.errors||[]),x.reviewReason||''].filter(Boolean).join(' · ');
   return h('tr',{key:x.id,className:'border-t'},h('td',{className:'p-2'},x.number||x.id),h('td',{className:'p-2'},x.partyName),h('td',{className:'p-2'},x.date),h('td',{className:'p-2'},status(x.status)),h('td',{className:'p-2 text-xs text-rose-700 min-w-[180px]'},reason||(x.status==='draft'?'مسودة لم تُرسل للمراجعة بعد':'لا يوجد سبب محفوظ؛ افتح الفاتورة وراجع بياناتها')),h('td',{className:'p-2'},h('div',{className:'flex flex-wrap gap-1'},button('تعديل واستكمال',function(){editDoc(x);},'muted',!canFinance("invoices","edit")),button('حذف',function(){void deleteInvoiceRecord(x);},'danger',!canFinance("invoices","delete")))));
  });
  const correctionPanel = panel('فواتير تحتاج تصحيح','هذه الفواتير لم تدخل قائمة الاعتماد بعد، أو أعادها المراجع للتصحيح. راجع السبب واستكملها ثم أرسلها للمراجعة.',table(['الفاتورة','الطرف','التاريخ','الحالة','سبب عدم ظهورها في المراجعة','إجراء'],correctionRows,null,{hideSearch:true}));
  const invoiceEditorPanel=panel('فاتورة العملاء والموردين','إدخال بيانات الفاتورة ومراجعة القيد وتصنيف البنود والتحويل للمستخدم التالي من مجموعة واحدة.',h('div',{className:'space-y-5'},invoiceHead,otherTaxesPanel,suggestionsPanel,journalPreview,invoiceLines,delegationPanel,totalsBox));
  return h('div',{className:'space-y-4'},invoiceDecisionDoc?decisionPanel:null,invoiceEditorPanel,invoiceCodingModal,correctionPanel);
 };
 const renderMaster=kind=>{
  const currentFormCodeSuggestion=getCodeSuggestion(masterForm.kind,masterForm);
  const opts=[['chartOfAccounts','حساب عام'],['costCenters','مركز تكلفة'],['itemGroups','مجموعة أصناف'],['items','صنف مخزني / إصدار'],['warehouses','مخزن'],['bankAccounts','حساب بنك'],['taxCodes','كود ضريبي']];
  let data=kind==='accounts'?accounts:kind==='centers'?centers:items;
  return h('div',{className:'space-y-4'},
   panel(kind==='accounts'?'دليل الحسابات':kind==='centers'?'مراكز التكلفة':'الأصناف والمجموعات','أنشئ كودًا من نفس الشاشة. الحسابات التجميعية لا تقبل الترحيل.',h('div',{className:'grid md:grid-cols-3 gap-3'},
    select('نوع التكويد',masterForm.kind,v=>setMasterForm(o=>Object.assign({},o,{kind:v})),opts.map(x=>({value:x[0],label:x[1]}))),
    h('div',{className:'space-y-1'},field('الكود',masterForm.code,v=>setMasterForm(o=>Object.assign({},o,{code:v}))),h('div',{className:'flex flex-wrap items-center gap-2'},button('اقتراح الكود التالي',()=>setMasterForm(old=>Object.assign({},old,{code:getCodeSuggestion(old.kind,old).code})),'muted',busy)),h('small',{className:'block text-[11px] text-slate-500'},codeHint(currentFormCodeSuggestion))),
    field('الاسم',masterForm.name,v=>setMasterForm(o=>Object.assign({},o,{name:v}))),
    masterForm.kind==='chartOfAccounts'?select('نوع الحساب',masterForm.type,v=>setMasterForm(o=>Object.assign({},o,{type:v})),[{value:'asset',label:'أصول'},{value:'liability',label:'التزامات'},{value:'equity',label:'حقوق ملكية'},{value:'revenue',label:'إيرادات'},{value:'expense',label:'مصروفات'}]):null,
    masterForm.kind==='chartOfAccounts'?select('الطبيعة',masterForm.nature,v=>setMasterForm(o=>Object.assign({},o,{nature:v})),[{value:'debit',label:'مدين'},{value:'credit',label:'دائن'}]):null,
    masterForm.kind==='chartOfAccounts'?selectWithAdd('الحساب الأب',masterForm.parentCode,v=>setMasterForm(o=>Object.assign({},o,{parentCode:v})),[{value:'',label:'بدون — حساب رئيسي'},...accountParentOptions(masterForm.originalCode||'')],'chartOfAccounts',{type:masterForm.type,nature:masterForm.nature,parentCode:masterForm.parentCode||'',isGroup:true},'master-chart-parent'):null,
    masterForm.kind==='chartOfAccounts'?select('تحليل الطرف',masterForm.subledgerType,v=>setMasterForm(o=>Object.assign({},o,{subledgerType:v})),[{value:'',label:'بدون'},{value:'customer',label:'عميل'},{value:'vendor',label:'مورد'},{value:'employeeCustody',label:'موظف صاحب عهدة'},{value:'employeeAdvance',label:'موظف صاحب سلفة'},{value:'partnerCurrentAccount',label:'شريك — جاري الشركاء'},{value:'financingParty',label:'جهة تمويل / دائن'}]):null,
    masterForm.kind==='items'?field('الوحدة',masterForm.unit,v=>setMasterForm(o=>Object.assign({},o,{unit:v}))):null,
    masterForm.kind==='items'?selectWithAdd('مجموعة الصنف',masterForm.groupCode,v=>setMasterForm(o=>Object.assign({},o,{groupCode:v})),[{value:'',label:'بدون مجموعة'},...rows(master.itemGroups).map(x=>({value:x.code,label:x.code+' — '+x.name}))],'itemGroups'):null,
    masterForm.kind==='items'?field('Version / الإصدار',masterForm.version,v=>setMasterForm(o=>Object.assign({},o,{version:v}))):null,
    masterForm.kind==='costCenters'?select('المشروع المرتبط',masterForm.projectCode,v=>setMasterForm(o=>Object.assign({},o,{projectCode:v})),[{value:'',label:'بدون'},...projects.map(p=>({value:p.code||p.id,label:p.name||p.code}))]):null,
    masterForm.kind==='taxCodes'?select('نوع الضريبة',masterForm.taxType,v=>setMasterForm(o=>Object.assign({},o,{taxType:v})),[{value:'vat_input',label:'قيمة مضافة مدخلات'},{value:'vat_output',label:'قيمة مضافة مخرجات'},{value:'withholding',label:'خصم/استقطاع'},{value:'addition',label:'إضافة'}]):null,
    masterForm.kind==='taxCodes'?field('النسبة %',masterForm.rate,v=>setMasterForm(o=>Object.assign({},o,{rate:v})),'number'):null,
    masterForm.kind==='taxCodes'?field('بداية السريان',masterForm.effectiveFrom,v=>setMasterForm(o=>Object.assign({},o,{effectiveFrom:v})),'date'):null,
    masterForm.kind==='chartOfAccounts'?h('label',{className:'inline-flex items-center gap-2'},h('input',{type:'checkbox',checked:masterForm.isGroup,onChange:e=>setMasterForm(o=>Object.assign({},o,{isGroup:e.target.checked}))}),'حساب تجميعي'):null,
    button('حفظ الكود',saveMaster,'primary',busy||!canFinance(masterForm.kind==="chartOfAccounts"?"accounts":financeAreaForMaster(masterForm.kind),"add"))
   )),
   panel(kind==='accounts'?'قائمة الحسابات':kind==='centers'?'قائمة مراكز التكلفة':'قائمة الأصناف', '',table(['الكود','الاسم','تفاصيل'],data.filter(x=>!search||[x.code,x.name,x.version,x.groupCode].join(' ').toLowerCase().includes(search.toLowerCase())).map(x=>h('tr',{key:x.code,className:'border-t'},h('td',{className:'p-2'},x.code),h('td',{className:'p-2'},x.name),h('td',{className:'p-2'},kind==='accounts'?(x.isGroup?'تجميعي':x.type+' / '+x.nature):kind==='centers'?(x.projectCode||'—'):[x.groupCode,x.version].filter(Boolean).join(' / '))))))
  );
 };
 const renderAssignments=()=>{
  const selectedReceived=assignmentItems.find(item=>item.id===selectedAssignmentId);
  const selectedSent=sentAssignmentItems.find(item=>item.id===selectedAssignmentId);
  const selectedAssignment=selectedAssignmentSource==="sent"?(selectedSent||selectedReceived):(selectedReceived||selectedSent);
  const receivedActive=assignmentItems.filter(item=>!item.archivedAt);
  const receivedArchived=assignmentItems.filter(item=>Boolean(item.archivedAt));
  const sentActive=sentAssignmentItems.filter(item=>!item.archivedAt);
  const sentArchived=sentAssignmentItems.filter(item=>Boolean(item.archivedAt));
  const assignmentTitle=item=>'فاتورة '+(item.invoiceNumber||item.invoice&&item.invoice.number||item.invoiceId||'بدون رقم');
  const assignmentSub=item=>(item.invoiceType==='purchase'?'مورد: ':'عميل: ')+(item.partyName||item.invoice&&item.invoice.partyName||'')+' · '+(item.date||item.invoice&&item.invoice.date||'');
  const inbox=panel('المهام المحولة إليّ','يمكنك تعديل الفاتورة وتعليماتها، أو إعادة تحويلها، أو إرجاعها لصاحب التحويل، أو أرشفتها دون حذف الفاتورة.',h('div',{className:'space-y-2'},receivedActive.length?receivedActive.map(item=>h('div',{key:item.id,className:'border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3'},
   h('div',{className:'min-w-0'},h('b',{className:'block'},assignmentTitle(item)),h('p',{className:'text-xs text-slate-600'},assignmentSub(item)),h('p',{className:'text-xs text-slate-500 mt-1'},item.instruction||'')),
   h('div',{className:'flex flex-wrap gap-1'},
    button(selectedAssignmentId===item.id&&selectedAssignmentSource==='received'?'مفتوحة':'تعديل / فتح',()=>openAssignment(item,'received'),selectedAssignmentId===item.id&&selectedAssignmentSource==='received'?'primary':'muted'),
    button('أرشفة',()=>manageAssignment('archive','received',item),'muted',assignmentBusy),
    button('حذف / إرجاع',()=>manageAssignment('delete','received',item),'danger',assignmentBusy)
   )
  )):h('p',{className:'text-sm text-slate-500'},'لا توجد مهام مالية محولة إليك.')));
  const sentOutbox=panel('تحويلاتي الصادرة','تابع كل إجراء قمت بتحويله، وعدّل بياناته أو تعليماته، وأعد تحويله لمستخدم آخر أو احذفه من قائمتك أو أرشفه.',h('div',{className:'space-y-2'},sentActive.length?sentActive.map(item=>{
   const state=item.status==='returned_to_creator'?'عاد إليك':item.status==='sent_for_review'?'أُرسل للمراجعة والاعتماد':item.status==='open'?'عند المستخدم المستكمل':item.status==='completed'?'مكتمل':item.status==='forwarded'?'أعيد تحويله':item.status==='cancelled'?'ملغى':item.status||'—';
   const canManage=item.status==='open'||item.status==='returned_to_creator'||item.invoice&&['assigned','returned_to_creator','draft'].includes(item.invoice.status);
   return h('div',{key:item.id,className:'border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3'},
    h('div',{className:'min-w-0'},h('b',{className:'block'},assignmentTitle(item)),
     h('p',{className:'text-xs text-slate-600'},assignmentSub(item)),
     h('p',{className:'text-xs text-slate-500 mt-1'},'المستخدم: '+(item.assigneeName||'—')+' · الحالة: '+state)),
    h('div',{className:'flex flex-wrap gap-1'},
     button(selectedAssignmentId===item.id&&selectedAssignmentSource==='sent'?'مفتوحة':'تعديل',()=>openAssignment(item,'sent'),selectedAssignmentId===item.id&&selectedAssignmentSource==='sent'?'primary':'muted',!canManage),
     button('إعادة تحويل',()=>openAssignment(item,'sent'),'muted',!canManage||assignmentBusy),
     button('حذف',()=>manageAssignment('delete','sent',item),'danger',assignmentBusy),
     button('أرشفة',()=>manageAssignment('archive','sent',item),'muted',assignmentBusy)
    )
   );
  }):h('p',{className:'text-sm text-slate-500'},'لا توجد تحويلات صادرة حتى الآن.')));
  const archivedInbox=panel('أرشيف المهام الواردة','الإجراءات التي أرشفتها من المهام المحولة إليك. يمكنك إعادتها للقائمة وفتحها مرة أخرى.',h('div',{className:'space-y-2'},receivedArchived.length?receivedArchived.map(item=>h('div',{key:item.id,className:'border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2'},h('div',{className:'min-w-0'},h('b',{className:'block'},assignmentTitle(item)),h('p',{className:'text-xs text-slate-600'},assignmentSub(item)),h('p',{className:'text-xs text-slate-500'},item.instruction||'')),h('div',{className:'flex gap-1'},button('فتح',()=>openAssignment(item,'received'),'muted'),button('إلغاء الأرشفة',()=>manageAssignment('restore','received',item),'primary',assignmentBusy)))):h('p',{className:'text-sm text-slate-500'},'الأرشيف الوارد فارغ.')));
  const archivedSent=panel('أرشيف التحويلات الصادرة','التحويلات التي أرشفتها من قائمتك الصادرة. يمكنك إعادتها إلى القائمة متى احتجت.',h('div',{className:'space-y-2'},sentArchived.length?sentArchived.map(item=>h('div',{key:item.id,className:'border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2'},h('div',{className:'min-w-0'},h('b',{className:'block'},assignmentTitle(item)),h('p',{className:'text-xs text-slate-600'},assignmentSub(item)),h('p',{className:'text-xs text-slate-500'},'المستخدم: '+(item.assigneeName||'—')+' · '+(item.status||'—'))),h('div',{className:'flex gap-1'},button('فتح',()=>openAssignment(item,'sent'),'muted'),button('إلغاء الأرشفة',()=>manageAssignment('restore','sent',item),'primary',assignmentBusy)))):h('p',{className:'text-sm text-slate-500'},'أرشيف التحويلات الصادرة فارغ.')));
  if(!selectedAssignment)return h('div',{className:'space-y-4'},inbox,sentOutbox,archivedInbox,archivedSent);
  const inv=assignmentHeader||selectedAssignment.invoice||{},purchase=inv.invoiceType==='purchase';
  const setHeader=(key,value)=>setAssignmentHeader(old=>Object.assign({},old,{[key]:value}));
  // Prevent a circular handoff: do not offer the active assignee or the direct sender as the next recipient.
  const activeForwardUsers=(userDirectory||[]).filter(user=>user.uid&&user.uid!==currentUser.uid&&user.uid!==selectedAssignment.createdBy&&["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase()));
  const partyOptions=(purchase?activeVendors:activeClients).filter(p=>p.active!==false).map(p=>({value:p.code||p.id,label:(p.code||p.id)+" — "+partyName(p)}));
  if(inv.partyId&&!partyOptions.some(p=>p.value===inv.partyId))partyOptions.unshift({value:inv.partyId,label:inv.partyId+" — "+(inv.partyName||"طرف غير نشط")});
  const taxType=purchase?"vat_input":"vat_output";
  const taxOptions=[{value:"",label:"بدون كود ضريبي"}].concat(rows(master.taxCodes).filter(t=>t.taxType===taxType&&t.active!==false).map(t=>({value:t.code,label:t.code+" — "+t.name+" ("+t.rate+"%)"})));
  if(inv.taxCode&&!taxOptions.some(t=>t.value===inv.taxCode))taxOptions.push({value:inv.taxCode,label:inv.taxCode+" — كود غير صالح"});
  const currencyOptions=[{value:"EGP",label:"EGP — الجنيه المصري"}];if(inv.currency&&inv.currency!=="EGP")currencyOptions.push({value:inv.currency,label:inv.currency+" — غير مفعلة محاسبيًا"});
  const projectOptions=[{value:"",label:"بدون مشروع"}].concat(projects.filter(p=>p.active!==false).map(p=>({value:p.code||p.id,label:(p.code||p.id)+" — "+(p.name||p.code)})));
  const invoiceHead=panel("بيانات الفاتورة","يمكن تعديل بيانات الرأس وكود الضريبة والطرف والتاريخ قبل إرجاع الفاتورة أو تحويلها أو إرسالها للمراجعة.",h("div",{className:"grid md:grid-cols-3 gap-3"},
   select("نوع الفاتورة",inv.invoiceType||"purchase",v=>{setHeader("invoiceType",v);setHeader("taxCode","");setHeader("taxType",v==="purchase"?"vat_input":"vat_output");},[{value:"purchase",label:"مشتريات / مورد"},{value:"sales",label:"مبيعات / عميل"}]),
   field("رقم الفاتورة",inv.number||"",v=>setHeader("number",v)),
   field("تاريخ الفاتورة",inv.date||"",v=>setHeader("date",v),"date"),
   select(purchase?"المورد":"العميل",inv.partyId||"",v=>{const party=(purchase?activeVendors:activeClients).find(p=>(p.code||p.id)===v);setAssignmentHeader(old=>Object.assign({},old,{partyId:v,partyName:party?partyName(party):old.partyName||"",partyTaxNumber:party?partyTaxNumber(party):old.partyTaxNumber||""}));},partyOptions),
   field("اسم الطرف",inv.partyName||"",v=>setHeader("partyName",v)),
   field("الرقم الضريبي للطرف",inv.partyTaxNumber||"",v=>setHeader("partyTaxNumber",v)),
   select("العملة",inv.currency||"EGP",v=>setHeader("currency",v),currencyOptions),
   h("div",{className:"rounded-lg border bg-slate-50 p-2 flex flex-col justify-center"},h("span",{className:"text-xs text-slate-500"},"كود ضريبة القيمة المضافة الثابت"),h("strong",null,(purchase?"مدخلات":"مخرجات")+" — السعر العام 14%")),
   field("قيمة ضريبة القيمة المضافة (اختياري)",inv.taxAmount==null?"":String(inv.taxAmount),v=>setHeader("taxAmount",v),"number"),
   field("خصم الفاتورة",inv.discount==null?"":String(inv.discount),v=>setHeader("discount",v),"number"),
   select("المشروع المرتبط",inv.projectCode||"",v=>setHeader("projectCode",v),projectOptions)
  ));
  const lineCards=assignmentLines.map((line,index)=>{
   const itemOptions=[{value:"",label:"اختر الصنف المخزني"}].concat(activeItems.map(item=>({value:item.code,label:item.code+" — "+item.name+" "+(item.version||"")})));
   if(line.itemCode&&!itemOptions.some(item=>item.value===line.itemCode))itemOptions.push({value:line.itemCode,label:line.itemCode+" — كود يحتاج مراجعة"});
   const groupOptions=[{value:"",label:"بدون مجموعة"}].concat(rows(master.itemGroups).filter(group=>group.active!==false).map(group=>({value:group.code,label:group.code+" — "+group.name})));
   const expenseType=purchase?"expense":"revenue",accountOptions=posting.filter(account=>account.type===expenseType).map(account=>({value:account.code,label:account.code+" — "+account.name})),currentAccount=purchase?line.accountCode:line.incomeAccountCode;
   if(currentAccount&&!accountOptions.some(account=>account.value===currentAccount))accountOptions.push({value:currentAccount,label:currentAccount+" — حساب يحتاج مراجعة"});
   const centerOptions=[{value:"",label:"بدون مركز تكلفة"}].concat(activeCenters.map(center=>({value:center.code,label:center.code+" — "+center.name})));
   const warehouseOptions=[{value:"default",label:"المخزن الافتراضي"}].concat(rows(master.warehouses).filter(warehouse=>warehouse.active!==false).map(warehouse=>({value:warehouse.code,label:warehouse.code+" — "+warehouse.name})));
   const change=(key,value)=>setAssignmentLines(old=>old.map((x,i)=>i===index?Object.assign({},x,{[key]:value}):x));
   return h("div",{key:index,className:"grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border bg-slate-50 p-3"},
    h("div",{className:"md:col-span-3"},field("وصف البند",line.description||"",value=>change("description",value))),
    h("div",{className:"md:col-span-2"},select("تصنيف البند",line.kind||"",value=>change("kind",value),[{value:"",label:"حدد تصنيف البند"},{value:"stock",label:"بضاعة / مخزون"},{value:"service",label:"مصروف / خدمة"}])),
    line.kind==="service"?h("div",{className:"md:col-span-3"},selectWithAdd("حساب "+(purchase?"المصروف":"الإيراد"),currentAccount||"",value=>change(purchase?"accountCode":"incomeAccountCode",value),accountOptions,"chartOfAccounts",{type:expenseType,nature:purchase?"debit":"credit",parentCode:purchase?"6":"4"})):h("div",{className:"md:col-span-3"},selectWithAdd("كود الصنف",line.itemCode||"",value=>change("itemCode",value),itemOptions,"items",{code:nextCode("ITM",items,{groupBy:"groupCode",groupValue:line.groupCode||""}),name:line.description||"",groupCode:line.groupCode||"",itemType:"stock",unit:line.unit||"قطعة",warehouseCode:"default"})),
    line.kind==="stock"?h("div",{className:"md:col-span-2"},selectWithAdd("مجموعة الصنف",line.groupCode||"",value=>change("groupCode",value),groupOptions,"itemGroups",{code:nextCode("GRP",rows(master.itemGroups)),name:line.description||"",groupType:"other"})):null,
    line.kind==="stock"?h("div",{className:"md:col-span-2"},select("نوع الصنف",line.itemType||"stock",value=>change("itemType",value),[{value:"stock",label:"مخزون عام"},{value:"raw_material",label:"خامة"},{value:"finished_good",label:"منتج تام"},{value:"spare_part",label:"قطعة غيار"},{value:"consumable",label:"مستهلك"},{value:"office_supply",label:"مكتبي"}])):null,
    h("div",{className:"md:col-span-1"},field("الكمية",line.quantity==null?"":String(line.quantity),value=>change("quantity",value),"number")),
    h("div",{className:"md:col-span-1"},field("السعر",line.unitPrice==null?"":String(line.unitPrice),value=>change("unitPrice",value),"number")),
    h("div",{className:"md:col-span-1"},field("خصم",line.discount==null?"":String(line.discount),value=>change("discount",value),"number")),
    h("div",{className:"md:col-span-2"},select("مركز التكلفة",line.costCenterId||"",value=>change("costCenterId",value),centerOptions)),
    line.kind==="stock"?h("div",{className:"md:col-span-2"},select("المخزن",line.warehouseCode||"default",value=>change("warehouseCode",value),warehouseOptions)):null,
    h("div",{className:"md:col-span-1"},button("حذف البند",()=>setAssignmentLines(old=>old.filter((x,i)=>i!==index)),"danger"))
   );
  });
  const addLine=button("إضافة بند",()=>setAssignmentLines(old=>old.concat([{description:"",kind:"",itemCode:"",quantity:"",unitPrice:"",discount:"",accountCode:"",incomeAccountCode:"",costCenterId:"",warehouseCode:"default"}])));
  const attachmentRows=Object.values(inv.attachments||{});
  const attachmentsPanel=panel("مرفقات الفاتورة",inv.attachmentUploadStatus==="pending"?"المرفق الأصلي لم يكتمل رفعه: "+(inv.attachmentUploadError||inv.attachmentFileName||"")+" — يمكنك إعادة رفعه من هنا.":"المرفقات الأصلية تنتقل مع الفاتورة بين المستخدمين.",h("div",{className:"space-y-2"},
   attachmentRows.length?table(["اسم الملف","النوع","الحجم","الإجراء"],attachmentRows.map(attachment=>h("tr",{key:attachment.id,className:"border-t"},h("td",{className:"p-2"},attachment.fileName||"—"),h("td",{className:"p-2"},attachment.mimeType||"—"),h("td",{className:"p-2"},fmt((Number(attachment.size)||0)/1024)+" KB"),h("td",{className:"p-2"},h("div",{className:"flex flex-wrap gap-1"},button("تحميل",()=>downloadFinancialAttachment(selectedAssignment.invoiceId,attachment),"muted"),canDeleteStatementAttachment({entityType:"financial",entityId:selectedAssignment.invoiceId},true)?button("حذف",()=>void deleteStatementAttachment(Object.assign({},attachment,{entityType:"financial",entityId:selectedAssignment.invoiceId}),selectedAssignment.invoiceId,true),"danger",assignmentBusy):null))))):h("p",{className:"text-sm text-slate-500"},"لا توجد مرفقات مسجلة على الفاتورة."),
   h("label",{className:"inline-flex flex-col gap-1 rounded-lg border border-dashed p-3 text-sm font-bold cursor-pointer"},"إضافة أو إعادة رفع مرفق",h("input",{type:"file",accept:"image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt",disabled:assignmentBusy,className:"text-xs font-normal",onChange:e=>{const file=e.target.files&&e.target.files[0];if(file)void retryInvoiceAttachment(file,selectedAssignment.invoiceId).then(()=>refreshAssignments());e.target.value="";}}))
  ));
  const errorsPanel=(inv.errors||[]).length?panel("نواقص الفاتورة المطلوب استكمالها","هذه النواقص لا تمنع إعادة التحويل أو إرسال الملف للمراجعة، لكنها تمنع الاعتماد النهائي حتى تصحيحها.",h("ul",{className:"list-disc pr-5 text-sm text-rose-700"},(inv.errors||[]).map((error,index)=>h("li",{key:index},error)))):null;
  const chainPanel=(inv.assignmentChain||[]).length?panel("سجل التحويلات","المسار السابق للفاتورة.",h("div",{className:"space-y-1 text-sm"},(inv.assignmentChain||[]).map((step,index)=>h("p",{key:index},(index+1)+". "+(step.fromName||step.fromUid)+" ← "+(step.toName||step.toUid)+" · "+new Date(step.at||0).toLocaleString("ar-EG"))))):null;
  const forwardPanel=panel("تحويل لمستخدم آخر","يمكن للمستلم الحالي تحويل الملف مباشرة إلى موظف آخر دون إرجاعه للمرسل الأصلي.",h("div",{className:"grid md:grid-cols-3 gap-2"},select("المستخدم التالي",forwardUserUid,setForwardUserUid,[{value:"",label:"اختر مستخدمًا نشطًا"},...activeForwardUsers.map(user=>({value:user.uid,label:(user.fullName||user.username||user.email)+" — "+(user.jobTitle||"")}))]),field("تعليمات للمستخدم التالي",forwardInstruction,setForwardInstruction),button("تحويل للمستخدم التالي",forwardAssignment,"primary",assignmentBusy||!forwardUserUid||!canFinance("assignments","edit"))));
  const senderView=selectedAssignmentSource==="sent";
  const detail=panel((senderView?"إدارة التحويل الصادر — ":"استكمال الإجراء المحول — ")+(inv.number||selectedAssignment.invoiceId||""),(purchase?"فاتورة مشتريات من مورد: ":"فاتورة مبيعات لعميل: ")+(inv.partyName||"")+" · "+(assignmentEditInstruction||selectedAssignment.instruction||""),h("div",{className:"space-y-3"},
   h("div",{className:"grid md:grid-cols-3 gap-3"},metric("التاريخ",inv.date||"—"),metric("الإجمالي",fmt(inv.total||0)+" ج.م"),metric("عدد البنود",String(assignmentLines.length))),
   field("تعليمات الإجراء / المطلوب تنفيذه",assignmentEditInstruction,setAssignmentEditInstruction),
   invoiceHead,errorsPanel,chainPanel,...lineCards,addLine,attachmentsPanel,forwardPanel,
   senderView?null:h("div",{className:"rounded-lg border bg-slate-50 p-3 text-sm text-slate-600"},"يمكنك حفظ التعديلات ثم إكمال الإجراء أو إرجاعه لصاحب التحويل. لن يتم حذف الفاتورة أو مرفقاتها عند إزالة الإجراء من قائمتك."),
   h("div",{className:"flex flex-wrap items-center gap-2"},
    button("حفظ التعديلات",saveAssignmentChanges,"primary",assignmentBusy||!canFinance("assignments","edit")),
    senderView?button("حذف التحويل",()=>manageAssignment("delete","sent",selectedAssignment),"danger",assignmentBusy||!canFinance("assignments","edit")):button("إعادة الملف للمرسل المباشر",()=>completeAssignment("return_to_creator"),"muted",assignmentBusy||!canFinance("assignments","edit")),
    senderView?button("أرشفة التحويل",()=>manageAssignment("archive","sent",selectedAssignment),"muted",assignmentBusy):button("إرسال للمراجعة والاعتماد",()=>completeAssignment("submit_for_review"),"success",assignmentBusy||!canFinance("assignments","edit")),
    senderView?null:button("حذف / إرجاع الإجراء",cancelAssignedInvoice,"danger",assignmentBusy||!canFinance("assignments","edit")),
    !senderView?button("أرشفة المهمة",()=>manageAssignment("archive","received",selectedAssignment),"muted",assignmentBusy):null,
    button("إغلاق التفاصيل",()=>setSelectedAssignmentId(""),"muted")
   )
  ));
  return h("div",{className:"space-y-4"},inbox,sentOutbox,archivedInbox,archivedSent,detail);
 };
  const renderSettlementBalances=()=>{
 const type=settlementPartyType,partyList=type==="customer"?allClients:allVendors,expectedCode=type==="customer"?"1210":"281",expectedMovement=type==="customer"?"customer_receipt":"supplier_payment";
 const activeAllocations=activeSettlementAllocations;
 const allocatedForInvoice=invoiceId=>activeAllocations.filter(item=>String(item.invoiceId||"")===String(invoiceId||"")).reduce((sum,item)=>sum+n(item.amount),0);
 const allocatedForPayment=paymentId=>activeAllocations.filter(item=>String(item.paymentId||"")===String(paymentId||"")).reduce((sum,item)=>sum+n(item.amount),0);
 const buildPartySummary=party=>{
  const partyId=String(party.code||party.id||"");if(!partyId)return null;
  const invoiceRows=partyInvoiceOptions(type,partyId,true),openTotal=invoiceRows.reduce((sum,item)=>sum+n(item._remaining),0),invoiceTotal=invoiceRows.reduce((sum,item)=>sum+n(item.total||item._remaining),0);
  const directPaid=invoiceRows.reduce((sum,item)=>sum+n(item.paidAmount||0)+n(item._allocatedAmount||0),0),credited=documents.filter(doc=>doc&&doc.type==="invoice"&&doc.status==="posted"&&doc.invoiceType===(type==="customer"?"sales":"purchase")&&String(doc.partyId||"")===partyId).reduce((sum,doc)=>sum+n(doc.creditedTotal||0),0);
  let ledgerBalance=0,advanceBalance=0;
  balanceFlat.forEach(line=>{
   if(String(line.partyId||"")!==partyId||line.partyType&&String(line.partyType)!==type)return;
   if(type==="customer"&&String(line.accountCode)==="1210")ledgerBalance+=n(line.debit)-n(line.credit);
   if(type==="vendor"&&String(line.accountCode)==="281")ledgerBalance+=n(line.credit)-n(line.debit);
   if(type==="customer"&&String(line.accountCode)==="2130")advanceBalance+=n(line.credit)-n(line.debit);
   if(type==="vendor"&&String(line.accountCode)==="1240")advanceBalance+=n(line.debit)-n(line.credit);
  });
  const lastDate=invoiceRows.map(item=>String(item.date||"")).sort().slice(-1)[0]||"";
  return {party,partyId,type,partyName:partyName(party)||party.name||partyId,invoiceRows,invoiceCount:invoiceRows.length,openTotal,invoiceTotal,directPaid,credited,ledgerBalance,advanceBalance,difference:openTotal-ledgerBalance,lastDate};
 };
 const allPartySummaries=partyList.map(buildPartySummary).filter(Boolean);
 const query=String(settlementSearch||"").trim().toLowerCase();
 const visiblePartySummaries=allPartySummaries.filter(row=>!query||[row.partyId,row.partyName,partyTaxNumber(row.party),row.party.phone,row.party.mobile,row.party.email,row.party.address].join(" ").toLowerCase().includes(query)).sort((a,b)=>Math.abs(b.ledgerBalance)-Math.abs(a.ledgerBalance)||b.openTotal-a.openTotal||String(a.partyName).localeCompare(String(b.partyName),"ar"));
 const selectedParty=allPartySummaries.find(row=>row.partyId===String(settlementPartyId||""))||null;
 const formatBalance=value=>{
  const number=n(value),label=type==="customer"?(number>=0?"مدين على العميل":"دائن لصالح العميل"):(number>=0?"دائن للمورد":"مدين على المورد");
  return fmt(Math.abs(number))+" "+label;
 };
 const allJournals=Array.from(new Map([...postedJournalMapForInvoices.values(),...journalRecords,...balanceJournals,...periodJournals].filter(journal=>journal&&journal.id&&journal.status==="posted").map(journal=>[String(journal.id),journal])).values());
 const documentById=new Map(documents.filter(doc=>doc&&doc.id).map(doc=>[String(doc.id),doc]));
 const getSourceDocument=journal=>documentById.get(String(journal.sourceId||""))||documents.find(doc=>String(doc.journalId||"")===String(journal.id))||null;
 const cashBankAccount=code=>{
  const account=accounts.find(item=>String(item.code)===String(code||""));
  return Boolean(account&&account.type==="asset"&&(account.isCash===true||account.isBank===true||["1110","1120"].includes(String(code))||/خزين|نقدية|بنك|cash|bank/i.test(String(account.name||""))));
 };
 const paymentRowsForParty=party=>{
  if(!party)return [];
  const partyId=String(party.partyId),output=[];
  allJournals.forEach(journal=>{
   if(!journal||journal.reversedByJournalId||journal.revisedByJournalId||["invoice","creditNote","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","journalReversal","journalRevision"].includes(String(journal.sourceType||"")))return;
   const sourceDoc=getSourceDocument(journal);
   let paymentId="",paymentType="",paymentLabel="";
   if(sourceDoc&&sourceDoc.type==="cash"&&String(sourceDoc.movementType||"")===expectedMovement&&sourceDoc.status==="posted"){
    if(String(sourceDoc.partyId||"")!==partyId)return;
    paymentId=String(sourceDoc.id);paymentType="cash";paymentLabel="سند خزينة";
   }else if(sourceDoc&&sourceDoc.type==="bankLine"&&sourceDoc.status==="posted"&&String(sourceDoc.partyType||"")===type&&String(sourceDoc.partyId||"")===partyId&&String(sourceDoc.direction||"")===(type==="customer"?"in":"out")){
    paymentId=String(sourceDoc.id);paymentType="bankLine";paymentLabel="حركة بنك";
   }else if((!sourceDoc||sourceDoc.type==="journal")&&["manual","legacyImport",""].includes(String(journal.sourceType||""))){
    if(!(journal.lines||[]).some(line=>cashBankAccount(line.accountCode)))return;
    paymentId="JOURNAL-"+String(journal.id);paymentType="journal";paymentLabel="قيد يومية يدوي";
   }else return;
   const controlLines=(journal.lines||[]).filter(line=>String(line.accountCode||"")===expectedCode&&String(line.partyId||"")===partyId&&(!line.partyType||String(line.partyType)===type));
   const positiveControlAmount=line=>type==="customer"?n(line.credit)-n(line.debit):n(line.debit)-n(line.credit);
   const controlAmount=Math.max(0,controlLines.reduce((sum,line)=>sum+positiveControlAmount(line),0));
   const unlinkedAmount=Math.max(0,controlLines.filter(line=>!line.linkedInvoiceId).reduce((sum,line)=>sum+positiveControlAmount(line),0));
   const directAllocated=Math.max(0,controlLines.filter(line=>line.linkedInvoiceId).reduce((sum,line)=>sum+positiveControlAmount(line),0));
   const allocated=allocatedForPayment(paymentId),available=Math.max(0,unlinkedAmount-allocated),totalAllocated=directAllocated+allocated;
   if(available<=0.009&&totalAllocated<=0.009)return;
   output.push({
    id:paymentId,paymentId,paymentType,paymentLabel,sourceDoc,journal,journalId:String(journal.id),
    date:String(sourceDoc&&sourceDoc.date||journal.date||""),number:String(sourceDoc&&(sourceDoc.documentNumber||sourceDoc.number||sourceDoc.reference)||journal.number||journal.journalNumber||journal.id),
    description:String(sourceDoc&&sourceDoc.description||journal.description||""),partyName:String(sourceDoc&&sourceDoc.partyName||party.partyName||""),
    total:n(sourceDoc&&sourceDoc.amount||controlAmount),controlAmount,allocated:totalAllocated,available,directAllocated,linkedInvoiceId:String(sourceDoc&&sourceDoc.linkedInvoiceId||controlLines.find(line=>line.linkedInvoiceId)?.linkedInvoiceId||""),linkedInvoiceNumber:String(sourceDoc&&sourceDoc.linkedInvoiceNumber||controlLines.find(line=>line.linkedInvoiceId)?.linkedInvoiceNumber||"")
   });
  });
  return output.sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.number).localeCompare(String(b.number)));
 };
 const selectedInvoices=selectedParty?selectedParty.invoiceRows:[];
 const selectedPayments=selectedParty?paymentRowsForParty(selectedParty):[];
 const openInvoices=selectedInvoices.filter(item=>n(item._remaining)>0.009);
 const selectedInvoice=openInvoices.find(item=>String(item.id)===String(settlementSelectedInvoice||""))||null;
 const selectedPayment=selectedPayments.find(item=>String(item.paymentId)===String(settlementSelectedPayment||""))||null;
 const suggestionsForParty=party=>{
  if(!party)return [];
  const invoices=party.invoiceRows.filter(item=>n(item._remaining)>0.009),matches=[],seen=new Set();
  const targetName=String(party.partyName||"").trim().toLowerCase();
  allJournals.forEach(journal=>{
   if(!journal||journal.reversedByJournalId||journal.revisedByJournalId||["invoice","creditNote","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","journalReversal","journalRevision"].includes(String(journal.sourceType||"")))return;
   if(invoices.some(invoice=>String(invoice.sourceJournalId||"")===String(journal.id)))return;
   const sourceDoc=getSourceDocument(journal);
   const isExpectedCash=sourceDoc&&sourceDoc.type==="cash"&&["customer_receipt","supplier_payment"].includes(String(sourceDoc.movementType||""));
   const isExpectedBank=sourceDoc&&sourceDoc.type==="bankLine"&&String(sourceDoc.direction||"")===(type==="customer"?"in":"out");
   const isManual=(!sourceDoc||sourceDoc.type==="journal")&&["manual","legacyImport",""].includes(String(journal.sourceType||""))&&(journal.lines||[]).some(line=>cashBankAccount(line.accountCode));
   if(!isExpectedCash&&!isExpectedBank&&!isManual)return;
   const textBlob=[journal.number,journal.journalNumber,journal.reference,journal.description,journal.invoiceNumber,journal.documentNumber,sourceDoc&&sourceDoc.number,sourceDoc&&sourceDoc.documentNumber,sourceDoc&&sourceDoc.reference,sourceDoc&&sourceDoc.description,sourceDoc&&sourceDoc.partyName,sourceDoc&&sourceDoc.partyId].filter(Boolean).join(" ").toLowerCase();
   const invoiceMatch=invoices.find(invoice=>String(invoice.number||"").length>2&&textBlob.includes(String(invoice.number).toLowerCase()));
   const nameMention=targetName.length>2&&textBlob.includes(targetName);
   const sourcePartyId=String(sourceDoc&&sourceDoc.partyId||"");
   const sourcePartyMatch=Boolean(sourceDoc&&sourcePartyId===party.partyId);
   const sourcePartyMismatch=Boolean(sourceDoc&&sourcePartyId&&sourcePartyId!==party.partyId);
   const expectedLines=(journal.lines||[]).filter(line=>String(line.accountCode||"")===expectedCode);
   const matchingPartyLine=expectedLines.find(line=>String(line.partyId||"")===party.partyId&&(!line.partyType||String(line.partyType)===type));
   const wrongPartyLine=expectedLines.find(line=>String(line.partyId||"")!==party.partyId||line.partyType&&String(line.partyType)!==type);
   const wrongAccount=expectedLines.length===0&&sourcePartyMatch;
   const amount= n(sourceDoc&&sourceDoc.amount||0)||expectedLines.reduce((sum,line)=>sum+Math.abs(n(line.debit)-n(line.credit)),0);
   const amountMatch=invoices.find(invoice=>Math.abs(amount-n(invoice._remaining))<=0.01||Math.abs(amount-n(invoice.total))<=0.01);
   const uniqueAmount=Boolean(amountMatch&&invoices.filter(invoice=>Math.abs(n(invoice._remaining)-n(amount))<=0.01||Math.abs(n(invoice.total)-n(amount))<=0.01).length===1);
   const textClue=Boolean(invoiceMatch||nameMention);
   if(!(textClue||sourcePartyMatch&&(!matchingPartyLine||wrongAccount)||sourcePartyMismatch&&(wrongPartyLine||invoiceMatch||nameMention)||uniqueAmount))return;
   if(matchingPartyLine&&!wrongPartyLine&&!textClue)return;
   const key=String(journal.id);if(seen.has(key))return;seen.add(key);
   const reasons=[];
   if(invoiceMatch)reasons.push("البيان أو المرجع يحتوي رقم الفاتورة "+invoiceMatch.number);
   if(nameMention)reasons.push("اسم الطرف ظاهر في البيان أو المرجع");
   if(sourcePartyMatch&&!matchingPartyLine)reasons.push("سند المصدر مسجل على الطرف الصحيح لكن سطر القيد لا يحمل حساب/طرف التسوية الصحيح");
   if(wrongPartyLine)reasons.push("سطر التسوية الحالي مسجل على طرف تحليلي مختلف: "+String(wrongPartyLine.partyName||wrongPartyLine.partyId||"غير محدد"));
   if(sourcePartyMismatch)reasons.push("سند المصدر مسجل على طرف مختلف: "+String(sourceDoc.partyName||sourcePartyId));
   if(wrongAccount)reasons.push("سند الطرف لا يتضمن سطرًا على حساب "+expectedCode);
   if(uniqueAmount&&!textClue)reasons.push("المبلغ يطابق بصورة فريدة رصيد فاتورة مفتوحة؛ يلزم تأكيد أصل المستند");
   matches.push({
    journalId:String(journal.id),journal,sourceDoc,number:String(sourceDoc&&(sourceDoc.documentNumber||sourceDoc.number)||journal.number||journal.id),
    date:String(sourceDoc&&sourceDoc.date||journal.date||""),amount,reasons,
    confidence:textClue||sourcePartyMatch?"قرينة من البيان أو مستند المصدر":"مطابقة مبلغ فريدة تحتاج تأكيد",
    invoice:invoiceMatch||amountMatch||null
   });
  });
  return matches.sort((a,b)=>(a.confidence===b.confidence?0:a.confidence==="قرينة من البيان أو مستند المصدر"?-1:1)||String(b.date).localeCompare(String(a.date))).slice(0,50);
 };
 const selectedSuggestions=suggestionsForParty(selectedParty);
 const openInvoiceSource=invoice=>{
  if(!invoice)return;
  if(invoice.sourceJournalId){void openStatementJournal(invoice.sourceJournalId);return;}
  const doc=documents.find(item=>String(item.id||"")===String(invoice.documentId||invoice.id||""));
  if(doc)openInvoiceDiagnostic({doc});
 };
 const prepareInvoiceCash=invoice=>{
  if(!selectedParty||!invoice)return;
  setSettlementCashBackup({cash:Object.assign({},cash),cashFiles:[...(cashFiles||[])]});
  const movement=type==="customer"?"customer_receipt":"supplier_payment",label=type==="customer"?"تحصيل من العميل ":"سداد للمورد ";
  setCash(previous=>Object.assign({},previous,{
   movementType:movement,date:today(),amount:String(n(invoice._remaining).toFixed(2)),
   description:label+selectedParty.partyName+" — فاتورة "+String(invoice.number||invoice.id),
   reference:String(invoice.number||""),documentNumber:"",linkedInvoiceId:String(invoice.id||""),
   linkedInvoiceSourceType:String(invoice._sourceType||"invoiceDocument"),linkedInvoiceNumber:String(invoice.number||""),
   partyType:type,partyId:selectedParty.partyId,partyName:selectedParty.partyName,journalLines:null
  }));
  setCashFiles([]);setTab("cash");setError("");setNotice("تم تجهيز سند "+(type==="customer"?"تحصيل":"سداد")+" للفاتورة. راجع الحساب والمبلغ والمرفقات ثم أرسل السند للمراجعة.");
 };
 const cancelPreparedInvoiceCash=()=>{
  if(!settlementCashBackup)return;
  const backup=settlementCashBackup;
  setCash(Object.assign({},backup.cash||{}));
  setCashFiles(Array.isArray(backup.cashFiles)?backup.cashFiles:[]);
  setSettlementCashBackup(null);
  setTab("settlement");setError("");
  setNotice("تم إلغاء تجهيز السداد والعودة إلى مطابقة الفواتير والسدادات. لم يتم إنشاء سند أو قيد.");
 };
 const selectInvoiceForSettlement=invoice=>{
  setSettlementSelectedInvoice(String(invoice.id));
  const payment=selectedPayments.find(item=>String(item.paymentId)===String(settlementSelectedPayment||""));
  if(payment)setSettlementAllocationAmount(String(Math.min(n(invoice._remaining),n(payment.available)).toFixed(2)));
 };
 const selectPaymentForSettlement=payment=>{
  setSettlementSelectedPayment(String(payment.paymentId));
  const invoice=openInvoices.find(item=>String(item.id)===String(settlementSelectedInvoice||""));
  if(invoice)setSettlementAllocationAmount(String(Math.min(n(invoice._remaining),n(payment.available)).toFixed(2)));
 };
 const executeSettlementAllocation=async()=>{
  if(!selectedParty||!selectedInvoice||!selectedPayment){setError("اختر الطرف والفاتورة والسداد قبل تنفيذ المطابقة.");return;}
  const amount=Number(settlementAllocationAmount);
  if(!Number.isFinite(amount)||amount<=0){setError("أدخل مبلغ تسوية صحيحًا أكبر من صفر.");return;}
  if(amount>n(selectedInvoice._remaining)+0.01||amount>n(selectedPayment.available)+0.01){setError("مبلغ المطابقة يتجاوز المتبقي على الفاتورة أو الجزء غير الموزع من السداد.");return;}
  setBusy(true);setError("");
  try{
   const result=await api("","POST",{action:"allocateSettlement",partyType:type,partyId:selectedParty.partyId,invoiceId:selectedInvoice.id,paymentId:selectedPayment.paymentId,amount});
   setSettlementAllocations(previous=>[...previous.filter(item=>String(item.id)!==String(result.item&&result.item.id)),result.item]);
   setNotice("تمت مطابقة "+fmt(amount)+" جنيه بين الفاتورة "+selectedInvoice.number+" والسداد "+selectedPayment.number+". لم يتم تعديل القيد المرحّل.");
   setSettlementAllocationAmount("");
   await refresh({silent:true,keepBusy:true});
  }catch(error){setError("تعذر تنفيذ المطابقة: "+(error.message||String(error)));}
  finally{setBusy(false);}
 };
 const reverseSettlement=async allocation=>{
  if(!allocation||!window.confirm("سيتم فك المطابقة بين الفاتورة والسداد دون حذف القيد أو حركة الخزينة. هل تريد المتابعة؟"))return;
  setBusy(true);setError("");
  try{
   const result=await api("","POST",{action:"reverseSettlementAllocation",id:allocation.id,reason:"فك المطابقة من شاشة سداد وأرصدة"});
   setSettlementAllocations(previous=>previous.map(item=>String(item.id)===String(allocation.id)?result.item:item));
   setNotice("تم فك المطابقة. عاد المبلغ إلى رصيد الفاتورة والسداد غير الموزع.");
   await refresh({silent:true,keepBusy:true});
  }catch(error){setError("تعذر فك المطابقة: "+(error.message||String(error)));}
  finally{setBusy(false);}
 };
 const partyMetrics=allPartySummaries.reduce((total,row)=>({
  open:total.open+row.openTotal,ledger:total.ledger+row.ledgerBalance,advance:total.advance+row.advanceBalance,count:total.count+row.invoiceCount
 }),{open:0,ledger:0,advance:0,count:0});
 const partyRowsHtml=visiblePartySummaries.map(row=>h("tr",{
  key:row.partyId,className:"border-t hover:bg-blue-50 cursor-pointer "+(row.partyId===settlementPartyId?"bg-blue-50":""),
  onClick:()=>{setSettlementPartyId(row.partyId);setSettlementSelectedInvoice("");setSettlementSelectedPayment("");setSettlementAllocationAmount("");}
 },
  h("td",{className:"p-2 font-bold whitespace-nowrap"},row.partyId),
  h("td",{className:"p-2 min-w-[170px]"},h("div",{className:"font-bold"},row.partyName),h("div",{className:"mt-1 text-[10px] text-slate-500"},row.party.address||"—")),
  h("td",{className:"p-2 whitespace-nowrap"},partyTaxNumber(row.party)||"—"),
  h("td",{className:"p-2 whitespace-nowrap"},row.party.phone||row.party.mobile||row.party.telephone||"—"),
  h("td",{className:"p-2 min-w-[160px]"},row.party.email||"—"),
  h("td",{className:"p-2 text-end"},String(row.invoiceCount)),
  h("td",{className:"p-2 text-end"},fmt(row.invoiceTotal)),
  h("td",{className:"p-2 text-end"},fmt(row.directPaid)),
  h("td",{className:"p-2 text-end"},fmt(row.credited)),
  h("td",{className:"p-2 text-end font-bold text-amber-700"},fmt(row.openTotal)),
  h("td",{className:"p-2 text-end font-bold"},formatBalance(row.ledgerBalance)),
  h("td",{className:"p-2 text-end"},fmt(row.advanceBalance)),
  h("td",{className:"p-2 text-end "+(Math.abs(row.difference)>0.01?"text-rose-700 font-bold":"text-emerald-700")},fmt(row.difference)),
  h("td",{className:"p-2 whitespace-nowrap"},row.lastDate||"—")
 ));
 const invoiceRowsHtml=selectedParty?selectedInvoices.map(invoice=>h("tr",{
  key:invoice.id,className:"border-t "+(invoice._remaining>0.009?"cursor-pointer ":"")+(String(invoice.id)===String(settlementSelectedInvoice)?"bg-blue-50":"hover:bg-slate-50"),
  onClick:invoice._remaining>0.009?()=>selectInvoiceForSettlement(invoice):undefined
 },
  h("td",{className:"p-2 whitespace-nowrap font-bold"},invoice.number||invoice.id),
  h("td",{className:"p-2 whitespace-nowrap"},invoice.date||"—"),
  h("td",{className:"p-2 text-end"},fmt(invoice.total)),
  h("td",{className:"p-2 text-end"},fmt(n(invoice.paidAmount||0)+n(invoice._allocatedAmount||0))),
  h("td",{className:"p-2 text-end"},fmt(invoice._creditedTotal||0)),
  h("td",{className:"p-2 text-end font-bold "+(invoice._remaining>0.009?"text-amber-700":"text-emerald-700")},fmt(invoice._remaining)),
  h("td",{className:"p-2 whitespace-nowrap"},h("div",{className:"flex flex-wrap gap-1"},
   button("فتح",()=>openInvoiceSource(invoice),"muted"),
   invoice._remaining>0.009?button(type==="customer"?"تجهيز تحصيل":"تجهيز سداد",()=>prepareInvoiceCash(invoice),"primary"):null
  ))
 )): [];
 const paymentRowsHtml=selectedParty?selectedPayments.map(payment=>h("tr",{
  key:payment.paymentId,className:"border-t cursor-pointer "+(String(payment.paymentId)===String(settlementSelectedPayment)?"bg-blue-50":"hover:bg-slate-50"),
  onClick:()=>selectPaymentForSettlement(payment)
 },
  h("td",{className:"p-2 whitespace-nowrap"},payment.date||"—"),
  h("td",{className:"p-2 font-bold whitespace-nowrap"},payment.number),
  h("td",{className:"p-2"},payment.paymentLabel),
  h("td",{className:"p-2"},payment.description||"—"),
  h("td",{className:"p-2"},payment.linkedInvoiceNumber||payment.linkedInvoiceId||"—"),
  h("td",{className:"p-2 text-end"},fmt(payment.controlAmount)),
  h("td",{className:"p-2 text-end"},fmt(payment.allocated)),
  h("td",{className:"p-2 text-end font-extrabold text-emerald-700"},fmt(payment.available)),
  h("td",{className:"p-2"},button("فتح القيد",()=>void openStatementJournal(payment.journalId),"muted"))
 )): [];
 const selectedAllocations=selectedParty?activeAllocations.filter(item=>String(item.partyType)===type&&String(item.partyId)===selectedParty.partyId).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))):[];
 const allocationRows=selectedAllocations.map(item=>h("tr",{key:item.id,className:"border-t"},
  h("td",{className:"p-2"},item.date||"—"),
  h("td",{className:"p-2 font-bold"},item.invoiceNumber||item.invoiceId),
  h("td",{className:"p-2"},item.paymentNumber||item.paymentId),
  h("td",{className:"p-2 text-end font-bold"},fmt(item.amount)),
  h("td",{className:"p-2"},item.paymentJournalNumber||item.paymentJournalId||"—"),
  h("td",{className:"p-2"},canFinance("partyStatements","edit")?button("فك المطابقة",()=>void reverseSettlement(item),"danger",busy):"—")
 ));
 const suggestionRows=selectedSuggestions.map(item=>h("tr",{key:item.journalId,className:"border-t"},
  h("td",{className:"p-2"},item.date||"—"),
  h("td",{className:"p-2 font-bold"},item.number||item.journalId),
  h("td",{className:"p-2"},item.sourceDoc&&item.sourceDoc.partyName||item.journal.description||"—"),
  h("td",{className:"p-2 text-end"},fmt(item.amount)),
  h("td",{className:"p-2"},h("div",{className:"font-semibold"},item.confidence),h("ul",{className:"list-disc pr-4 text-[11px] text-slate-600"},item.reasons.map((reason,index)=>h("li",{key:index},reason)))),
  h("td",{className:"p-2"},button("فتح القيد للتصحيح",()=>void openStatementJournal(item.journalId),"primary"))
 ));
 const selectedInvoiceAmount=selectedInvoice?n(selectedInvoice._remaining):0,selectedPaymentAmount=selectedPayment?n(selectedPayment.available):0;
 return h("div",{className:"space-y-4"},
  selectedParty?null:panel("سداد وأرصدة العملاء والموردين","متابعة الفواتير المفتوحة، والمدفوعات والتحصيلات التي لم توزع على فاتورة، ومطابقة رصيد الأطراف مع الأستاذ. اختر الطرف لعرض الفواتير والسدادات وربطهما تفصيليًا.",h("div",{className:"space-y-3"},
   h("div",{className:"grid grid-cols-1 md:grid-cols-4 gap-2 items-end"},
    select("نوع الطرف",type,value=>{setSettlementPartyType(value);setSettlementPartyId("");setSettlementSelectedInvoice("");setSettlementSelectedPayment("");setSettlementAllocationAmount("");},[{value:"customer",label:"العملاء — تحصيلات مستحقة"},{value:"vendor",label:"الموردون — مستحقات سداد"}]),
    h("div",{className:"md:col-span-2"},field("بحث باسم الطرف أو الكود أو الهاتف أو الرقم الضريبي",settlementSearch,setSettlementSearch,"search")),
    h("div",{className:"flex items-end"},button("تحديث البيانات",()=>{void refresh();void loadPeriod();},"muted",busy))
   ),
   h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
    metric("عدد الأطراف",String(allPartySummaries.length)),
    metric("إجمالي الفواتير المفتوحة",fmt(partyMetrics.open)),
    metric(type==="customer"?"رصيد العملاء بالأستاذ":"رصيد الموردين بالأستاذ",fmt(partyMetrics.ledger)),
    metric(type==="customer"?"دفعات العملاء المقدمة":"دفعات الموردين المقدمة",fmt(partyMetrics.advance))
   ),
   h("div",{className:"rounded-xl border overflow-auto"},h("table",{className:"min-w-[1360px] w-full text-xs text-right"},
    h("thead",{className:"sticky top-0 bg-slate-100"},h("tr",null,...["كود الطرف","اسم الطرف / العنوان","الرقم الضريبي","الهاتف","البريد الإلكتروني","عدد الفواتير","إجمالي الفواتير","المسدد","إشعارات دائنة / مرتجعات","المتبقي","رصيد الأستاذ","دفعات مقدمة / أرصدة دائنة","فرق المطابقة","آخر حركة"].map(label=>h("th",{className:"p-2 whitespace-nowrap"},label)))),
    h("tbody",null,partyRowsHtml.length?partyRowsHtml:h("tr",null,h("td",{colSpan:14,className:"p-5 text-center text-slate-500"},"لا توجد أطراف مطابقة للبحث.")))
   ))
  )),
  selectedParty?h("div",{className:"space-y-3"},button("العودة للسجل",()=>{setSettlementPartyId("");setSettlementSelectedInvoice("");setSettlementSelectedPayment("");setSettlementAllocationAmount("");},"muted"),panel("تسوية الطرف: "+selectedParty.partyName,"اختر فاتورة مفتوحة من الجانب الأول وسدادًا غير موزع من الجانب الثاني. يمكنك توزيع دفعة واحدة على عدة فواتير بتنفيذ أكثر من مطابقة، أو ترك الجزء الزائد كرصيد غير موزع.",h("div",{className:"space-y-3"},
   h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
    metric("إجمالي المفتوح بالفواتير",fmt(selectedParty.openTotal)),
    metric("رصيد حساب الرقابة "+expectedCode,formatBalance(selectedParty.ledgerBalance)),
    metric("دفعات مقدمة / رصيد دائن",fmt(selectedParty.advanceBalance)),
    metric("فرق مطابقة الفواتير مع الأستاذ",fmt(selectedParty.difference))
   ),
   Math.abs(selectedParty.difference)>0.01?h("div",{className:"rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"},"يوجد فرق بين إجمالي الفواتير المفتوحة ورصيد الأستاذ. لا يتم إخفاء الفرق أو تسويته آليًا؛ راجع القيود غير المرتبطة واقتراحات التصحيح أدناه."):h("div",{className:"rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-800"},"إجمالي الفواتير المفتوحة متوافق مع رصيد حساب الرقابة في الأستاذ ضمن هامش قرش واحد."),
   h("div",{className:"grid grid-cols-1 xl:grid-cols-2 gap-3"},
    panel("الفواتير","اختر الفاتورة المراد تسويتها. يعرض الجدول قيمة الفاتورة، ما تم سداده أو تخصيصه، والمتبقي.",h("div",{className:"overflow-auto rounded-lg border"},h("table",{className:"min-w-[680px] w-full text-xs"},
     h("thead",{className:"bg-slate-100"},h("tr",null,...["رقم الفاتورة","التاريخ","قيمة الفاتورة","المسدد / المخصص","إشعارات دائنة","المتبقي","إجراءات"].map(label=>h("th",{className:"p-2 text-start whitespace-nowrap"},label)))),
     h("tbody",null,invoiceRowsHtml.length?invoiceRowsHtml:h("tr",null,h("td",{colSpan:7,className:"p-5 text-center text-slate-500"},"لا توجد فواتير مسجلة على هذا الطرف.")))
    ))),
    panel("السدادات / التحصيلات غير الموزعة","تظهر فقط الحركات المرحلة التي تحمل سطر تسوية على نفس الطرف ولم يرتبط رصيدها كله بفواتير.",h("div",{className:"overflow-auto rounded-lg border"},h("table",{className:"min-w-[780px] w-full text-xs"},
     h("thead",{className:"bg-slate-100"},h("tr",null,...["التاريخ","رقم السند / القيد","المصدر","البيان","الفاتورة المرتبطة","قيمة التسوية","تم توزيع","المتاح","التتبع"].map(label=>h("th",{className:"p-2 text-start whitespace-nowrap"},label)))),
     h("tbody",null,paymentRowsHtml.length?paymentRowsHtml:h("tr",null,h("td",{colSpan:9,className:"p-5 text-center text-slate-500"},"لا توجد سدادات أو تحصيلات غير موزعة أو مرتبطة بهذا الطرف.")))
    )))
   ),
   h("div",{className:"rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2"},
    h("div",{className:"font-bold text-sm text-blue-950"},"مطابقة الفاتورة بالسداد"),
    h("div",{className:"grid grid-cols-1 md:grid-cols-3 gap-2 text-xs"},
     h("div",{className:"rounded-lg bg-white border p-2"},h("div",{className:"text-slate-500"},"الفاتورة المحددة"),h("b",null,selectedInvoice?String(selectedInvoice.number||selectedInvoice.id)+" · متبقي "+fmt(selectedInvoiceAmount):"لم يتم اختيار فاتورة")),
     h("div",{className:"rounded-lg bg-white border p-2"},h("div",{className:"text-slate-500"},"السداد المحدد"),h("b",null,selectedPayment?String(selectedPayment.number)+" · متاح "+fmt(selectedPaymentAmount):"لم يتم اختيار سداد")),
     h("div",null,field("مبلغ المطابقة",settlementAllocationAmount,setSettlementAllocationAmount,"number"))
    ),
    h("div",{className:"flex flex-wrap items-center gap-2"},
     button("مطابقة المبلغ المحدد",()=>void executeSettlementAllocation(),"primary",busy||!canFinance("partyStatements","edit")||!selectedInvoice||!selectedPayment||Number(settlementAllocationAmount)<=0),
     selectedInvoice&&selectedPayment?button("مطابقة كامل المتاح",()=>setSettlementAllocationAmount(String(Math.min(selectedInvoiceAmount,selectedPaymentAmount).toFixed(2))),"muted"):null,
     h("span",{className:"text-[11px] text-slate-600"},"الربط لا يعدّل القيد أو البنك أو الخزينة؛ يسجل تخصيصًا فرعيًا موثقًا ويمكن فك المطابقة.")
    )
   ),
   panel("سجل المطابقات المنفذة","كل تخصيص بين فاتورة وسداد مع إمكانية فك المطابقة دون حذف أي مستند محاسبي.",allocationRows.length?table(["التاريخ","الفاتورة","السداد","المبلغ","رقم القيد","الإجراء"],allocationRows,null,{hideSearch:true}):h("p",{className:"text-xs text-slate-500"},"لا توجد مطابقات يدوية مسجلة لهذا الطرف بعد.")),
   panel("اقتراحات مراجعة القيود المحتمل توجيهها بصورة خاطئة","يعتمد الاقتراح على رقم الفاتورة أو اسم الطرف أو وجود سند مصدر للطرف مع سطر قيد مختلف، وقد يعرض مطابقة مبلغ فريدة كاحتمال يحتاج فحصًا. لن يتم نقل الطرف أو تعديل القيد تلقائيًا.",suggestionRows.length?table(["التاريخ","رقم القيد / السند","البيان","المبلغ المحتمل","سبب الاقتراح","الإجراء"],suggestionRows,null,{hideSearch:true}):h("p",{className:"text-xs text-slate-500"},"لا توجد قيود مرشحة للتصحيح لهذا الطرف وفق القرائن الحالية."))
  ))):null
 );
};
const renderPartyStatements = function() {
  const accountByCode=new Map(accounts.filter(account=>account&&account.code).map(account=>[String(account.code),account]));
  const accountChildren=new Map(),accountRoots=[];
  accounts.filter(account=>account&&account.code).forEach(account=>{
   const parent=String(account.parentCode||"");
   if(parent&&accountByCode.has(parent)){
    if(!accountChildren.has(parent))accountChildren.set(parent,[]);
    accountChildren.get(parent).push(account);
   }else accountRoots.push(account);
  });
  const compareAccounts=(a,b)=>String(a.code).localeCompare(String(b.code),undefined,{numeric:true});
  accountRoots.sort(compareAccounts);
  accountChildren.forEach(children=>children.sort(compareAccounts));
  const accountTreeOptions=[],visitedAccounts=new Set();
  const appendAccountTree=(account,depth)=>{
   const code=String(account.code||"");
   if(!code||visitedAccounts.has(code))return;
   visitedAccounts.add(code);
   const prefix=depth?"　".repeat(Math.min(depth,8)):"";
   const groupMarker=account.isGroup?"▸ ":"";
   accountTreeOptions.push({value:code,label:prefix+groupMarker+code+" — "+String(account.name||"حساب بدون اسم")});
   (accountChildren.get(code)||[]).forEach(child=>appendAccountTree(child,depth+1));
  };
  accountRoots.forEach(account=>appendAccountTree(account,0));
  accounts.filter(account=>account&&account.code&&!visitedAccounts.has(String(account.code))).sort(compareAccounts).forEach(account=>appendAccountTree(account,0));

  const selectedCode=partyStatement.type==="account"?String(partyStatement.id||""):"";
  const selectedEntity=accountByCode.get(selectedCode)||null;
  const selectedAccountData=selectedCode?statementAccountByCode.get(selectedCode):null;
  const accountCodes=selectedAccountData?selectedAccountData.codes:[selectedCode];
  const allStatementRows=selectedAccountData
   ?balanceFlat.filter(line=>accountCodes.includes(String(line.accountCode)))
   :[];
  const statementPartyInfoForLine=line=>{
   const lineAccount=accountByCode.get(String(line.accountCode||""))||selectedEntity;
   const type=String(analyticTypeForAccount(lineAccount,line)||selectedEntity&&selectedEntity.subledgerType||"").trim();
   const partyId=String(line.partyId||"").trim();
   const sourceName=String(line.partyName||"").trim();
   const partyName=sourceName||(partyId?accountAnalysisLabelForParty(type,partyId):"بدون طرف تحليلي");
   const identity=partyId?partyId:(sourceName?"name:"+sourceName:"__unassigned__");
   return {type,partyId,partyName,key:type+"|"+identity};
  };
  const showAnalyticalPartyFilter=Boolean(selectedEntity&&(
   accountCodes.some(code=>{const account=accountByCode.get(String(code));return Boolean(account&&account.subledgerType);})||
   allStatementRows.some(line=>line.partyType||line.partyId||line.partyName)
  ));
  const partyStatementFilterValue=partyStatementAnalyticParty.accountCode===selectedCode?String(partyStatementAnalyticParty.value||""):"";
  const partyStatementFilterOptions=[{value:"",label:"كل الأطراف"}],knownPartyFilterValues=new Set([""]);
  const addPartyStatementFilterOption=(value,label)=>{
   const key=String(value||"");
   if(!key||knownPartyFilterValues.has(key))return;
   knownPartyFilterValues.add(key);
   partyStatementFilterOptions.push({value:key,label:String(label||key)});
  };
  const statementAnalyticTypes=new Set();
  accountCodes.forEach(code=>{
   const account=accountByCode.get(String(code));
   const type=String(account&&account.subledgerType||"").trim();
   if(type)statementAnalyticTypes.add(type);
  });
  allStatementRows.forEach(line=>{
   const info=statementPartyInfoForLine(line);
   if(info.type)statementAnalyticTypes.add(info.type);
  });
  statementAnalyticTypes.forEach(type=>{
   analyticPartyOptions(type,selectedCode,"").forEach(option=>{
    const partyId=String(option&&option.value||"").trim();
    if(partyId)addPartyStatementFilterOption(type+"|"+partyId,analyticPartyLabel(type)+" — "+String(option.label||partyId));
   });
  });
  allStatementRows.forEach(line=>{
   const info=statementPartyInfoForLine(line);
   if(info.partyId||info.partyName!=="بدون طرف تحليلي"){
    const label=(info.type?analyticPartyLabel(info.type)+" — ":"طرف تحليلي — ")+info.partyName+(info.partyId?" ("+info.partyId+")":"");
    addPartyStatementFilterOption(info.key,label);
   }
  });
  const selectedPartyFilterOption=partyStatementFilterOptions.find(option=>String(option.value)===partyStatementFilterValue)||null;
  const statementRows=partyStatementFilterValue
   ?allStatementRows.filter(line=>statementPartyInfoForLine(line).key===partyStatementFilterValue)
   :allStatementRows;
  const orderedRows=statementRows.slice().sort((a,b)=>
   String(a.date||"").localeCompare(String(b.date||""))||
   String(a.journalId||"").localeCompare(String(b.journalId||""))||
   n(a.lineNo)-n(b.lineNo)
  );
  const inPeriod=line=>{
   const month=String(line.date||"").slice(0,7);
   return month&&month>=(period.from||"0000-00")&&month<=(period.to||"9999-99");
  };
  const openingRows=orderedRows.filter(line=>String(line.date||"").slice(0,7)<(period.from||"0000-00"));
  const movementRows=orderedRows.filter(inPeriod);
  const normalSide=selectedEntity&&(selectedEntity.nature==="credit"||["liability","equity","revenue"].includes(selectedEntity.type))?"credit":"debit";
  const rawOpening=openingRows.reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
  const openingBalance=normalSide==="credit"?-rawOpening:rawOpening;
  const totalDebit=movementRows.reduce((sum,line)=>sum+n(line.debit),0);
  const totalCredit=movementRows.reduce((sum,line)=>sum+n(line.credit),0);
  const labelBalance=value=>{
   const side=value>=0?normalSide:(normalSide==="debit"?"credit":"debit");
   return fmt(Math.abs(value))+" "+(side==="debit"?"مدين":"دائن");
  };
  const entitySummary=selectedEntity?String(selectedEntity.code)+" — "+String(selectedEntity.name||""):"لم يتم اختيار حساب";
  let running=openingBalance;
  const movementTableRows=movementRows.map((line,index)=>{
   running+=normalSide==="credit"?n(line.credit)-n(line.debit):n(line.debit)-n(line.credit);
   const account=accounts.find(item=>String(item.code)===String(line.accountCode));
   const center=centers.find(item=>String(item.code)===String(line.costCenterId));
   const journal=statementJournalMap.get(String(line.journalId||""));
   const journalLabel=line.journalNumber||journal&&(journal.number||journal.journalNumber)||line.journalId||"—";
   const partyLabel=line.partyName||(line.partyType&&line.partyId?accountAnalysisLabelForParty(line.partyType,line.partyId):line.partyId||"");
   return h("tr",Object.assign({key:String(line.journalId||"row")+"-"+String(line.lineNo||index)+"-"+index,className:"border-t hover:bg-blue-50 cursor-pointer"},statementJournalRowProps(line)),
    h("td",{className:"p-2 whitespace-nowrap"},line.date||"—"),
    h("td",{className:"p-2"},line.reference||line.invoiceNumber||"—"),
    h("td",{className:"p-2"},line.journalId?h("button",{type:"button",className:"font-bold text-blue-700 underline whitespace-nowrap",onClick:()=>openStatementJournal(line.journalId)},journalLabel):"—"),
    h("td",{className:"p-2 min-w-[150px]"},line.accountCode?String(line.accountCode)+" — "+(account&&account.name||"حساب غير موجود"):"—"),
    h("td",{className:"p-2 min-w-[240px]"},h("div",{className:"flex flex-wrap items-center gap-2"},statementDescriptionLink(line,line.description||line.journalDescription),statementAttachmentAction(line))),
    h("td",{className:"p-2 min-w-[140px]"},[partyLabel,center&&center.name||line.costCenterId||line.projectCode].filter(Boolean).join(" / ")||"—"),
    h("td",{className:"p-2 text-end"},fmt(line.debit)),
    h("td",{className:"p-2 text-end"},fmt(line.credit)),
    h("td",{className:"p-2 text-end font-bold whitespace-nowrap"},labelBalance(running))
   );
  });
  const closingBalance=running;
  const analyticInfoForLine=line=>statementPartyInfoForLine(line);
  const hasAnalyticalSubledger=showAnalyticalPartyFilter;
  const analyticPartyMap=new Map();
  const addAnalyticPartyLine=(line,isOpening)=>{
   const info=analyticInfoForLine(line);
   let summary=analyticPartyMap.get(info.key);
   if(!summary){
    summary={key:info.key,type:info.type,partyId:info.partyId,partyName:info.partyName,openingRaw:0,debit:0,credit:0,lines:[]};
    analyticPartyMap.set(info.key,summary);
   }
   summary.lines.push(line);
   if(isOpening)summary.openingRaw+=n(line.debit)-n(line.credit);
   else{summary.debit+=n(line.debit);summary.credit+=n(line.credit);}
  };
  openingRows.forEach(line=>addAnalyticPartyLine(line,true));
  movementRows.forEach(line=>addAnalyticPartyLine(line,false));
  const analyticPartyRows=Array.from(analyticPartyMap.values()).map(summary=>{
   const openingBalance=normalSide==="credit"?-summary.openingRaw:summary.openingRaw;
   const closingBalance=openingBalance+(normalSide==="credit"?summary.credit-summary.debit:summary.debit-summary.credit);
   return Object.assign({},summary,{openingBalance,closingBalance});
  }).sort((a,b)=>String(a.partyName||"").localeCompare(String(b.partyName||""),"ar"));
  const analyticPartyTableRows=analyticPartyRows.map(summary=>h("tr",{key:summary.key,className:"border-t"},
   h("td",{className:"p-2 min-w-[190px] font-semibold"},summary.partyName),
   h("td",{className:"p-2 whitespace-nowrap"},summary.type?accountAnalysisTypeLabel(summary.type):"طرف تحليلي"),
   h("td",{className:"p-2 text-end whitespace-nowrap"},labelBalance(summary.openingBalance)),
   h("td",{className:"p-2 text-end"},fmt(summary.debit)),
   h("td",{className:"p-2 text-end"},fmt(summary.credit)),
   h("td",{className:"p-2 text-end font-bold whitespace-nowrap"},labelBalance(summary.closingBalance))
  ));
  if(hasAnalyticalSubledger&&!partyStatementFilterValue)analyticPartyTableRows.push(h("tr",{key:"__account_total__",className:"border-t-2 bg-slate-50 font-extrabold"},
   h("td",{className:"p-2"},"إجمالي الحساب"),
   h("td",{className:"p-2"},"—"),
   h("td",{className:"p-2 text-end"},labelBalance(openingBalance)),
   h("td",{className:"p-2 text-end"},fmt(totalDebit)),
   h("td",{className:"p-2 text-end"},fmt(totalCredit)),
   h("td",{className:"p-2 text-end"},labelBalance(closingBalance))
  ));
  const showAnalyticBalances=Boolean(hasAnalyticalSubledger&&partyStatementView==="balances");
  const executeStatement=()=>{
   if(!selectedEntity||!selectedAccountData){setError("اختر حسابًا من دليل الحسابات أولًا.");return;}
   setPartyStatement({type:"account",id:selectedCode});
   setError("");setNotice("");
   void loadStatementAttachments(movementRows);
   setNotice(partyStatementFilterValue?"تم تجهيز كشف حساب الطرف المحدد فقط من القيود المرحلة للحساب والفروع التابعة له.":"تم تجهيز كشف حساب الأستاذ من جميع القيود المرحلة للحساب والفروع التابعة له.");
  };
  const exportStatementWorkbook=()=>{
   const Excel=window.XLSX;
   if(!Excel||!Excel.utils||!Excel.utils.book_new||!Excel.utils.aoa_to_sheet||!Excel.utils.book_append_sheet||!Excel.writeFile){setError("مكتبة Excel غير متاحة. حدّث الصفحة ثم أعد المحاولة.");return;}
   if(!selectedEntity||!selectedAccountData){setError("اختر حسابًا من دليل الحسابات قبل التصدير.");return;}
   try{
    const workbook=Excel.utils.book_new(),amountFormat="#,##0.00;[Red]-#,##0.00;0.00";
    workbook.Props={Title:"كشف حساب "+entitySummary+(selectedPartyFilterOption?" — "+selectedPartyFilterOption.label:""),Subject:"Pest Platform financial statement",Author:currentUser&&(currentUser.fullName||currentUser.username||currentUser.email)||"Pest Platform",CreatedDate:new Date()};
    const buildFormattedSheet=(title,meta,headers,rows,widths)=>{
     const aoa=[[title],[meta],[],headers,...rows],sheet=Excel.utils.aoa_to_sheet(aoa);
     const columnCount=Math.max(1,...aoa.map(row=>row.length)),lastColumn=columnCount-1;
     const cellAt=(row,column)=>Excel.utils.encode_cell({r:row,c:column});
     const bottomBorder={style:"thin",color:{rgb:"D7E0EA"}};
     sheet["!views"]=[{RTL:true,state:"frozen",ySplit:4,topLeftCell:"A5"}];
     sheet["!cols"]=Array.from({length:columnCount},(_,column)=>({wch:widths&&widths[column]||Math.min(46,Math.max(12,...aoa.map(row=>String(row[column]===undefined?"":row[column]).length+2)))}));
     sheet["!rows"]=[{hpt:30},{hpt:20},{hpt:8},{hpt:28}];
     sheet["!merges"]=[{s:{r:0,c:0},e:{r:0,c:lastColumn}}];
     const styleRow=(row,style)=>{for(let column=0;column<columnCount;column++){const address=cellAt(row,column);if(sheet[address])sheet[address].s=style;}};
     styleRow(0,{fill:{patternType:"solid",fgColor:{rgb:"17365D"}},font:{name:"Arial",sz:16,bold:true,color:{rgb:"FFFFFF"}},alignment:{horizontal:"center",vertical:"center"}});
     styleRow(1,{fill:{patternType:"solid",fgColor:{rgb:"EAF0F6"}},font:{name:"Arial",sz:10,color:{rgb:"475569"}},alignment:{horizontal:"right",vertical:"center"}});
     styleRow(3,{fill:{patternType:"solid",fgColor:{rgb:"1F4E78"}},font:{name:"Arial",sz:10,bold:true,color:{rgb:"FFFFFF"}},alignment:{horizontal:"center",vertical:"center",wrapText:true},border:{bottom:{style:"medium",color:{rgb:"17365D"}}}});
     for(let rowIndex=4;rowIndex<aoa.length;rowIndex++){
      for(let column=0;column<columnCount;column++){
       const address=cellAt(rowIndex,column);
       if(sheet[address])sheet[address].s={font:{name:"Arial",sz:10,color:{rgb:"1F2937"}},fill:{patternType:"solid",fgColor:{rgb:rowIndex%2===0?"F3F6FA":"FFFFFF"}},alignment:{horizontal:"right",vertical:"center",wrapText:true},border:{bottom:bottomBorder}};
      }
     }
     Object.keys(sheet).forEach(address=>{
      if(address[0]==="!")return;
      const cell=sheet[address];
      if(cell&&typeof cell.v==="number"){
       cell.t="n";cell.z=amountFormat;
       cell.s=Object.assign({},cell.s||{},{numFmt:amountFormat,alignment:Object.assign({},cell.s&&cell.s.alignment||{},{horizontal:"right"})});
      }
     });
     if(aoa.length>4)sheet["!autofilter"]={ref:"A4:"+cellAt(aoa.length-1,lastColumn)};
     sheet["!pageSetup"]={orientation:"landscape",fitToWidth:1,fitToHeight:0};
     sheet["!margins"]={left:0.25,right:0.25,top:0.5,bottom:0.5,header:0.2,footer:0.2};
     return sheet;
    };
    const sideAmounts=value=>{
     const side=value>=0?normalSide:(normalSide==="debit"?"credit":"debit"),amount=Math.abs(value);
     return {debit:side==="debit"?amount:0,credit:side==="credit"?amount:0};
    };
    const balanceHeaders=["الطرف / الحساب","نوع الطرف","الرصيد الافتتاحي مدين","الرصيد الافتتاحي دائن","مدين الفترة","دائن الفترة","الرصيد الختامي مدين","الرصيد الختامي دائن"];
    const balanceRows=hasAnalyticalSubledger
     ?analyticPartyRows.map(summary=>{
       const opening=sideAmounts(summary.openingBalance),closing=sideAmounts(summary.closingBalance);
       return [summary.partyName,summary.type?accountAnalysisTypeLabel(summary.type):"طرف تحليلي",opening.debit,opening.credit,summary.debit,summary.credit,closing.debit,closing.credit];
      })
     :(()=>{
       const opening=sideAmounts(openingBalance),closing=sideAmounts(closingBalance);
       return [[entitySummary,"حساب أستاذ",opening.debit,opening.credit,totalDebit,totalCredit,closing.debit,closing.credit]];
      })();
    if(hasAnalyticalSubledger&&!partyStatementFilterValue){
     const accountOpening=sideAmounts(openingBalance),accountClosing=sideAmounts(closingBalance);
     balanceRows.push(["إجمالي الحساب","",accountOpening.debit,accountOpening.credit,totalDebit,totalCredit,accountClosing.debit,accountClosing.credit]);
    }
    const balanceSheet=buildFormattedSheet(hasAnalyticalSubledger?"أرصدة الأطراف":"ملخص أرصدة الحساب", "الحساب: "+entitySummary+" | الفترة: "+String(period.from||"")+" إلى "+String(period.to||"")+" | الرصيد الختامي محسوب وفق طبيعة الحساب",balanceHeaders,balanceRows,[34,23,19,19,17,17,19,19]);
    Excel.utils.book_append_sheet(workbook,balanceSheet,"أرصدة الأطراف");

    const detailHeaders=["التاريخ","رقم القيد","مصدر القيد","رقم المستند / المرجع","الحساب","البيان","الطرف التحليلي","مركز التكلفة","مدين","دائن","الرصيد الجاري"];
    const createDetailRows=(lines,startingBalance)=>{
     let runningBalance=startingBalance;
     const rows=[["","","","","","","","الرصيد الافتتاحي","","",labelBalance(startingBalance)]];
     let debit=0,credit=0;
     lines.forEach(line=>{
      runningBalance+=normalSide==="credit"?n(line.credit)-n(line.debit):n(line.debit)-n(line.credit);
      debit+=n(line.debit);credit+=n(line.credit);
      const lineAccount=accountByCode.get(String(line.accountCode||""));
      const center=centers.find(item=>String(item.code)===String(line.costCenterId||""));
      const journal=statementJournalMap.get(String(line.journalId||""))||{};
      const sourceId=String(line.sourceId||journal.sourceId||"");
      const sourceDocument=documents.find(item=>String(item.id||"")===sourceId)||{};
      const partyInfo=analyticInfoForLine(line);
      const partyText=line.partyName||(line.partyId?accountAnalysisLabelForParty(partyInfo.type,line.partyId):partyInfo.partyName);
      rows.push([
       line.date||journal.date||"",
       line.journalNumber||journal.number||journal.journalNumber||line.journalId||"",
       journalSourceLabel(journal),
       sourceDocument.number||sourceDocument.reference||line.reference||journal.reference||sourceId,
       String(line.accountCode||"")+" — "+String(lineAccount&&lineAccount.name||""),
       line.description||line.journalDescription||journal.description||"",
       partyText||"",
       center&&center.name||line.costCenterId||line.projectCode||"",
       n(line.debit),n(line.credit),runningBalance
      ]);
     });
     rows.push(["","","","","","","","إجمالي حركة الفترة",debit,credit,runningBalance]);
     rows.push(["","","","","","","","الرصيد الختامي","","",labelBalance(runningBalance)]);
     return rows;
    };
    const sheet=buildFormattedSheet("كشف حساب أستاذ عام","الحساب: "+entitySummary+" | الفترة: "+String(period.from||"")+" إلى "+String(period.to||""),detailHeaders,createDetailRows(movementRows,openingBalance),[14,24,23,30,30,44,28,22,16,16,18]);
    Excel.utils.book_append_sheet(workbook,sheet,"كشف الحساب");

    if(hasAnalyticalSubledger){
     const usedSheetNames=new Set(workbook.SheetNames);
     const makeSheetName=value=>{
      const base=String(value||"طرف").replace(/[\\/?*:[\]]/g," ").trim().slice(0,31)||"طرف";
      let candidate=base,index=2;
      while(usedSheetNames.has(candidate)){
       const suffix="_"+index++;
       candidate=base.slice(0,31-suffix.length)+suffix;
      }
      usedSheetNames.add(candidate);
      return candidate;
     };
     analyticPartyRows.forEach((summary,index)=>{
      const partyLines=movementRows.filter(line=>analyticInfoForLine(line).key===summary.key);
      const partyTitle="كشف حساب الطرف: "+summary.partyName;
      const partyMeta="الحساب: "+entitySummary+" | الطرف: "+summary.partyName+" | الفترة: "+String(period.from||"")+" إلى "+String(period.to||"")+" | النوع: "+(summary.type?accountAnalysisTypeLabel(summary.type):"طرف تحليلي");
      const partySheet=buildFormattedSheet(partyTitle,partyMeta,detailHeaders,createDetailRows(partyLines,summary.openingBalance),[14,24,23,30,30,44,28,22,16,16,18]);
      const identity=summary.partyId||String(index+1);
      Excel.utils.book_append_sheet(workbook,partySheet,makeSheetName("طرف_"+summary.partyName+"_"+identity));
     });
    }
    Excel.writeFile(workbook,"كشف_حساب_"+String(selectedCode).replace(/[^A-Za-z0-9_-]/g,"")+".xlsx");
    setNotice("تم تصدير كشف الحساب وملخص الأرصدة وكشوف الأطراف التحليلية إلى Excel بنجاح.");
   }catch(error){setError("تعذر تصدير كشف الحساب: "+(error.message||String(error)));}
  };
  return h("div",{className:"space-y-4"},
   panel("كشف حساب الأستاذ العام","اختر حسابًا واحدًا من شجرة دليل الحسابات. يشمل الكشف الحساب المختار وجميع حساباته الفرعية، ويمكن تحديد طرف تحليلي لعرض حركاته وأرصدته فقط.",h("div",{className:"space-y-3"},
    h("div",{className:"grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3 items-end"},
     select("نوع كشف الحساب",selectedCode,value=>{setPartyStatement({type:"account",id:value});setPartyStatementAnalyticParty({accountCode:value,value:""});setNotice("");setError("");},accountTreeOptions,"account-statement-chart"),
     showAnalyticalPartyFilter?select("الطرف المرتبط بالحساب",partyStatementFilterValue,value=>{setPartyStatementAnalyticParty({accountCode:selectedCode,value});setNotice("");setError("");},partyStatementFilterOptions,"account-statement-analytic-party-"+selectedCode):null,
     select("طبيعة العرض",partyStatementView,value=>{setPartyStatementView(value);setNotice("");setError("");},[{value:"details",label:"تفصيلي"},{value:"balances",label:"بالأرصدة"}],"account-statement-view"),
     field("من شهر",period.from,value=>setPeriod(old=>Object.assign({},old,{from:value})),"month"),
     field("إلى شهر",period.to,value=>setPeriod(old=>Object.assign({},old,{to:value})),"month"),
     button("عرض كشف الحساب",executeStatement,"primary",busy||!selectedCode),
     button("تصدير Excel",exportStatementWorkbook,"success",busy||!selectedCode)
    ),
    selectedEntity?metric("الحساب المحدد",entitySummary):null,
    selectedEntity?h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
     metric("الرصيد الافتتاحي",labelBalance(openingBalance)),
     metric("إجمالي المدين",fmt(totalDebit)),
     metric("إجمالي الدائن",fmt(totalCredit)),
     metric("الرصيد الختامي",labelBalance(closingBalance))
    ):null,
    showAnalyticBalances?table(["الطرف التحليلي","نوع الطرف","الرصيد الافتتاحي","مدين الفترة","دائن الفترة","الرصيد الختامي"],analyticPartyTableRows):selectedEntity?table(["التاريخ","المرجع","رقم القيد","الحساب","البيان والمرفقات","الطرف التحليلي / مركز التكلفة","مدين","دائن","الرصيد"],movementTableRows):h("div",{className:"rounded-lg border border-dashed p-6 text-center text-sm text-slate-500"},"اختر حسابًا من شجرة دليل الحسابات لعرض كشف الأستاذ."),
    selectedEntity&&partyStatementView==="balances"&&!hasAnalyticalSubledger?h("div",{className:"rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"},"هذا الحساب لا يحتوي على أطراف تحليلية؛ لذلك يتم عرض جميع الحركات بالتفصيل دون تجميع."):null,
    selectedEntity&&!movementRows.length&&(!showAnalyticBalances||!analyticPartyRows.length)?h("div",{className:"rounded-lg bg-slate-50 p-3 text-sm text-slate-500"},"لا توجد حركات خلال الفترة المحددة. يظهر الرصيد الافتتاحي بالأعلى إذا كانت هناك حركات سابقة."):null
   ))
  );
 };
const renderPartnerCurrent=()=>{
 const selected=partnerCurrentAccounts.find(item=>item.uid===partnerCurrentSelectedUid);
 const partnerBalance=selected?(selected.entries||[]).reduce((sum,line)=>sum+n(line.credit)-n(line.debit),0):0;
 const totalDebit=selected?(selected.entries||[]).reduce((sum,line)=>sum+n(line.debit),0):0,totalCredit=selected?(selected.entries||[]).reduce((sum,line)=>sum+n(line.credit),0):0;
 const movements=(selected&&selected.transactions||[]).filter(item=>{
  const marker=item.partnerCurrentAccountTransfer||{};
  if(marker.pending===true||marker.pendingJournalId||marker.pendingTransferId||marker.expenseCorrectionPendingJournalId||marker.expenseCorrectionStatus==='pending_review')return false;
  return !partnerCurrentSearch||[item.date,item.description,item.reference,item.projectCode,item.type,item.id].join(' ').toLowerCase().includes(partnerCurrentSearch.toLowerCase());
 });
 const legacyExpenseCorrectionCount=selected?(selected.transactions||[]).filter(transaction=>transaction.type==='expense'&&transaction.partnerCurrentAccountTransfer&&transaction.partnerCurrentAccountTransfer.active===true&&transaction.partnerCurrentAccountTransfer.transferTreatment!=='personalWithdrawal'&&transaction.partnerCurrentAccountTransfer.expenseCorrectionStatus!=='posted'&&!transaction.partnerCurrentAccountTransfer.expenseCorrectionPendingJournalId).length:0;
 let running=0;
 const statementRows=(selected&&selected.entries||[]).map((line,index)=>{running+=n(line.credit)-n(line.debit);return h('tr',Object.assign({key:(line.journalId||'entry')+'-'+index,className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),h('td',{className:'p-2 whitespace-nowrap'},line.date||'—'),h('td',{className:'p-2'},line.journalNumber||line.journalId||'—'),h('td',{className:'p-2 min-w-56'},h('div',{className:'flex flex-wrap items-center gap-2'},statementDescriptionLink(line,line.description),statementAttachmentAction(line))),h('td',{className:'p-2'},line.reference||'—'),h('td',{className:'p-2 text-end'},fmt(line.debit)),h('td',{className:'p-2 text-end'},fmt(line.credit)),h('td',{className:'p-2 text-end font-bold'},fmt(running)));});
 const movementRows=movements.map(transaction=>{const marker=transaction.partnerCurrentAccountTransfer||{},incoming=['receipt','topup','refund','opening_balance','adjustment_in','transfer_in'].includes(transaction.type),linkedJournalId=marker.lastJournalId||marker.transferJournalId||marker.expenseCorrectionJournalId||transaction.financialJournalId||transaction.journalId||'';return h('tr',Object.assign({key:transaction.id,className:'border-t align-top hover:bg-blue-50 cursor-pointer'},statementJournalRowProps({journalId:linkedJournalId})),h('td',{className:'p-2 whitespace-nowrap'},transaction.date||'—'),h('td',{className:'p-2'},incoming?'وارد':'منصرف'),h('td',{className:'p-2 min-w-56'},h('div',{className:'flex flex-wrap items-center gap-2'},statementDescriptionLink({journalId:linkedJournalId},transaction.description),statementAttachmentActionForReferences([{entityType:'cashCustody',entityId:selected.uid+'--'+transaction.id}]))),h('td',{className:'p-2'},transaction.reference||'—'),h('td',{className:'p-2 text-end font-bold'},fmt(transaction.amount)+' '+(transaction.currency||'EGP')),h('td',{className:'p-2'},transaction.projectCode||'—'),h('td',{className:'p-2'},marker.lastJournalId||marker.transferJournalId||'—'),h('td',{className:'p-2'},h('div',{className:'flex flex-wrap gap-2'},currentUser&&currentUser.role==='admin'?button(marker.pending?'بانتظار المراجعة':'إرسال إعادة إلى العهدة للمراجعة',()=>transferPartnerCustodyMovement(selected,transaction),'primary',busy||marker.pending):null)));});
 return h('div',{className:'space-y-4'},
  h('div',{className:'grid md:grid-cols-2 gap-3'},...partnerCurrentAccounts.map(account=>{const balance=(account.entries||[]).reduce((sum,line)=>sum+n(line.credit)-n(line.debit),0);return h('button',{type:'button',onClick:()=>{setPartnerCurrentSelectedUid(account.uid||'');setPartnerCurrentAttachmentView(null);},className:'text-start rounded-xl border p-4 '+(account.uid===partnerCurrentSelectedUid?'border-blue-500 bg-blue-50':'bg-white')},h('div',{className:'flex items-start justify-between gap-2'},h('div',null,h('div',{className:'font-bold'},account.partnerName),h('div',{className:'text-xs text-slate-500 mt-1'},account.accountCode+' — '+account.accountName)),h('span',{className:'text-xs rounded-full px-2 py-1 '+(account.linked&&account.active?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-800')},account.linked?(account.active?'مرتبط بالمستخدم':'المستخدم غير نشط'):'لم يتم العثور على المستخدم')),h('div',{className:'text-2xl font-extrabold mt-3'},fmt(balance)+' ج.م'),h('div',{className:'text-xs text-slate-500 mt-1'},'عدد الحركات: '+(account.transactions||[]).length));})),
  selected?panel('حساب '+selected.partnerName,'الحساب التحليلي '+selected.accountCode+' مرتبط بالمستخدم '+selected.username+'. حركات العهدة التي تم تحويلها تظهر هنا دون تكرار، ويظل ملف المرفقات مربوطًا بنفس سجل الحركة الأصلي.',h('div',{className:'space-y-3'},h('div',{className:'grid grid-cols-2 xl:grid-cols-4 gap-3'},metric('الحساب المحاسبي',selected.accountCode),metric('إجمالي المدين',fmt(totalDebit)+' ج.م'),metric('إجمالي الدائن',fmt(totalCredit)+' ج.م'),metric('الرصيد الدائن / (المدين)',fmt(Math.abs(partnerBalance))+(partnerBalance>=0?' دائن':' مدين')+' ج.م')),h('div',{className:'flex flex-wrap gap-2 items-center'},field('بحث في حركات الجاري',partnerCurrentSearch,setPartnerCurrentSearch),button('تحديث الحسابات',()=>loadPartnerCurrentAccounts(),'muted',busy),currentUser&&currentUser.role==='admin'?button('تصحيح المصروفات السابقة ('+legacyExpenseCorrectionCount+')',()=>repairPartnerCurrentExpenseTransfers(selected),'primary',busy||legacyExpenseCorrectionCount===0):null),legacyExpenseCorrectionCount?h('p',{className:'text-xs text-amber-700'},'يوجد '+legacyExpenseCorrectionCount+' حركة مصروف قديمة محولة إلى الجاري. سيتم إنشاء قيود تصحيح منفصلة للمطابقة فقط، وتبقى بانتظار اعتماد المراجع قبل تغير الأرصدة والقوائم.'):null,h('h4',{className:'font-bold'},'حركات العهدة المحولة إلى الجاري'),table(['التاريخ','الاتجاه','البيان','المرجع','المبلغ','المشروع','رقم قيد التحويل','الإجراءات'],movementRows),movements.length?null:h('p',{className:'text-sm text-slate-500 p-3 text-center'},'لا توجد حركات محولة إلى جاري هذا الشريك.'),h('h4',{className:'font-bold pt-3'},'كشف الحساب المحاسبي التفصيلي'),table(['التاريخ','رقم القيد','البيان','المرجع','مدين','دائن','الرصيد'],statementRows),h('div',{className:'text-sm font-bold text-slate-800'},'الرصيد الختامي: '+fmt(Math.abs(running))+(running>=0?' دائن':' مدين')+' ج.م'))):panel('جاري الشركاء','اختر حساب أحد الشريكين لعرض حركاته وكشف حسابه.',h('p',{className:'text-sm text-slate-500'},partnerCurrentAccounts.length?'لا يوجد مستخدم مرتبط بالحسابات حتى الآن. تحقق من اسم المستخدم في إدارة المستخدمين.':'تعذر العثور على حسابات الجاري. حدّث الشاشة بعد تهيئة دليل الحسابات.')),
  partnerCurrentAttachmentView?panel('مرفقات الحركة الأصلية','المرفقات باقية على سجل العهدة نفسه ولم يتم نقل الملفات أو إنشاء نسخ منها.',
   h('div',{className:'space-y-2'},
    h('div',{className:'text-sm font-bold'},partnerCurrentAttachmentView.transaction.description||partnerCurrentAttachmentView.transaction.id),
    partnerCurrentAttachmentView.attachments.length
     ?table(['اسم الملف','النوع','الحجم','الإجراء'],partnerCurrentAttachmentView.attachments.map(item=>{
       const entityId=partnerCurrentAttachmentView.ownerUid+'--'+partnerCurrentAttachmentView.transaction.id;
       const reference=Object.assign({},item,{entityType:'cashCustody',entityId});
       return h('tr',{key:item.id,className:'border-t'},
        h('td',{className:'p-2'},item.fileName||'—'),
        h('td',{className:'p-2'},item.mimeType||'—'),
        h('td',{className:'p-2'},fmt((Number(item.size)||0)/1024)+' KB'),
        h('td',{className:'p-2'},
         h('div',{className:'flex flex-wrap gap-1'},
          button('عرض',()=>void openStatementAttachmentFile(reference),'muted',busy),
          button('تحميل',()=>downloadPartnerCustodyAttachment({uid:partnerCurrentAttachmentView.ownerUid},partnerCurrentAttachmentView.transaction,item),'muted',busy),
          canDeleteStatementAttachment(reference)?button('حذف',()=>void deleteStatementAttachment(reference),'danger',busy):null
         )
        )
       );
      }))
     :h('p',{className:'text-sm text-slate-500'},'لا توجد مرفقات مرتبطة بهذه الحركة.')
   )
  ):null
 );
};
const renderCostCenterAnalysis = function() {
  const rowsByCenter=centers.map(function(center){
   const values=flat.filter(function(line){return line.costCenterId===center.code;}).reduce(function(sum,line){
    const account=accounts.find(function(item){return item.code===line.accountCode;});
    if(account&&account.type==='expense'){sum.expenseDebit+=n(line.debit);sum.expenseCredit+=n(line.credit);}
    if(account&&account.type==='revenue'){sum.revenueDebit+=n(line.debit);sum.revenueCredit+=n(line.credit);}
    return sum;
   },{expenseDebit:0,expenseCredit:0,revenueDebit:0,revenueCredit:0});
   const expenses=values.expenseDebit-values.expenseCredit,revenue=values.revenueCredit-values.revenueDebit,net=revenue-expenses;
   return h('tr',{key:center.code,className:'border-t'},
    h('td',{className:'p-2'},center.code+' — '+center.name),
    h('td',{className:'p-2'},center.projectCode||'—'),
    h('td',{className:'p-2 text-emerald-700'},fmt(revenue)),
    h('td',{className:'p-2 text-rose-700'},fmt(expenses)),
    h('td',{className:'p-2 font-bold'},fmt(net))
   );
  });
  return panel('تحليل إيرادات ومصروفات المشروعات حسب مركز التكلفة','الإيرادات والمصروفات الفعلية من القيود المرحلة بالفترة المحددة فقط؛ صافي النتيجة = الإيرادات − المصروفات.',table(['مركز التكلفة','المشروع','الإيرادات','المصروفات','صافي نتيجة المشروع'],rowsByCenter));
 };
 const reviewDetailItem=(label,value)=>h('div',{className:'min-w-0 rounded-lg border bg-white p-3'},h('div',{className:'text-xs font-semibold text-slate-500 mb-1'},label),h('div',{className:'text-sm font-bold text-slate-900 break-words'},value===undefined||value===null||value===''?'—':String(value)));
 const loadDuplicateSource=async invoiceDoc=>{
  const sourceId=String(invoiceDoc&&invoiceDoc.duplicateOf||"").trim();
  if(!sourceId){setDuplicateSourceError("لا يوجد معرّف محفوظ للمستند الأصلي.");return;}
  setDuplicateSourceLoading(true);setDuplicateSourceError("");
  try{
   const result=await api("?resource=document&id="+encodeURIComponent(sourceId));
   if(!result||!result.item)throw new Error("لم يتم العثور على المستند الأصلي المرتبط.");
   setDuplicateSourceDoc(result.item);
  }catch(error){setDuplicateSourceDoc(null);setDuplicateSourceError(error.message||String(error));}
  finally{setDuplicateSourceLoading(false);}
 };
 const renderDuplicateSourcePanel=invoiceDoc=>{
  const sourceId=String(invoiceDoc&&invoiceDoc.duplicateOf||"");
  if(!sourceId)return null;
  const linkedDocument=duplicateSourceDoc&&String(duplicateSourceDoc.id)===sourceId?duplicateSourceDoc:documents.find(item=>item&&String(item.id)===sourceId&&item.type==="invoice")||null;
  const terminal=linkedDocument&&["cancelled","canceled","deleted","rejected"].includes(String(linkedDocument.status||"").toLowerCase());
  const linkedTotal=linkedDocument?(linkedDocument.total!==undefined?linkedDocument.total:linkedDocument.totals&&linkedDocument.totals.total!==undefined?linkedDocument.totals.total:0):0;
  const linkedLines=linkedDocument&&Array.isArray(linkedDocument.lines)?linkedDocument.lines:[];
  const linkedAttachments=linkedDocument?Object.values(linkedDocument.attachments||{}):[];
  const lineRows=linkedLines.map((line,index)=>{
   const amount=n(line.quantity)*n(line.unitPrice)-n(line.discount);
   const account=line.kind==="stock"?(line.itemCode||"—"):(invoiceDoc.invoiceType==="purchase"?(line.accountCode||"—"):(line.incomeAccountCode||"—"));
   return h("tr",{key:String(index),className:"border-t"},
    h("td",{className:"p-2 min-w-[180px]"},line.description||"—"),
    h("td",{className:"p-2"},line.kind==="stock"?"مخزني":"مصروف / خدمة"),
    h("td",{className:"p-2"},account),
    h("td",{className:"p-2 text-end"},fmt(line.quantity)),
    h("td",{className:"p-2 text-end"},fmt(line.unitPrice)),
    h("td",{className:"p-2 text-end font-bold"},fmt(amount))
   );
  });
  return panel("المستند الأصلي المرتبط بالتكرار","معرّف المستند: "+sourceId,h("div",{className:"space-y-3"},
   h("div",{className:"flex flex-wrap items-center justify-between gap-2"},
    h("p",{className:"text-xs text-slate-600"},"بيانات الفاتورة التي اعتبرها النظام مطابقة، مع مرفقاتها وحالتها الحالية."),
    h("div",{className:"flex flex-wrap gap-1"},
     button(duplicateSourceLoading?"جارٍ تحميل الأصل...":linkedDocument?"تحديث بيانات الأصل":"عرض المستند الأصلي",()=>void loadDuplicateSource(invoiceDoc),"primary",duplicateSourceLoading),
     linkedDocument&&canFinance("invoices","delete")?button("حذف الأصل نهائيًا",()=>void deleteInvoiceRecord(linkedDocument),"danger",busy||linkedDocument.status==="posted"||Boolean(linkedDocument.journalId)):null
    )
   ),
   duplicateSourceError?h("p",{className:"rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800"},duplicateSourceError):null,
   linkedDocument?h("div",{className:"space-y-3"},
    h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
     reviewDetailItem("معرّف المستند",linkedDocument.id),
     reviewDetailItem("رقم الفاتورة",linkedDocument.number||"—"),
     reviewDetailItem("النوع",linkedDocument.invoiceType==="purchase"?"مشتريات":"مبيعات"),
     reviewDetailItem("التاريخ",linkedDocument.date||"—"),
     reviewDetailItem("المورد / العميل",linkedDocument.partyName||linkedDocument.partyId||"—"),
     reviewDetailItem("الرقم الضريبي",linkedDocument.partyTaxNumber||"—"),
     reviewDetailItem("الإجمالي",moneyLabel(linkedTotal)),
     reviewDetailItem("الحالة الحالية",status(linkedDocument.status))
    ),
    terminal?h("p",{className:"rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"},"المستند الأصلي حالته "+status(linkedDocument.status)+"؛ لذلك قد يكون تحذير التكرار قديمًا، ويجب إعادة فحصه قبل رفض الفاتورة الجديدة."):null,
    linkedDocument&&(linkedDocument.status==="posted"||linkedDocument.journalId)?h("p",{className:"rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700"},"المستند الأصلي مرحّل محاسبيًا؛ لا يمكن حذفه مباشرة حتى لا تتغير الأرصدة أو حركة المخزون. استخدم القيد العكسي أو حذف القيد ومصدره وفق الإجراء المحاسبي."):null,
    h("div",{className:"space-y-1"},h("strong",{className:"text-xs"},"بنود الفاتورة الأصلية"),table(["البيان","الطبيعة","كود الصنف / الحساب","الكمية","السعر","الإجمالي"],lineRows,null,{hideSearch:true})),
    h("div",{className:"space-y-1"},h("strong",{className:"text-xs"},"المرفقات الأصلية"),linkedAttachments.length?table(["اسم الملف","النوع","الحجم","الإجراء"],linkedAttachments.map(attachment=>h("tr",{key:attachment.id||attachment.fileName,className:"border-t"},
     h("td",{className:"p-2"},attachment.fileName||"—"),
     h("td",{className:"p-2"},attachment.mimeType||"—"),
     h("td",{className:"p-2 text-end"},fmt((Number(attachment.size)||0)/1024)+" KB"),
     h("td",{className:"p-2"},button("تحميل المرفق",()=>downloadFinancialAttachment(linkedDocument.id,attachment),"muted"))
    )),null,{hideSearch:true}):h("p",{className:"text-xs text-slate-500"},"لا توجد مرفقات محفوظة على المستند الأصلي."))
   ):h("p",{className:"rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600"},"اضغط «عرض المستند الأصلي» لجلب بياناته مباشرة من سجل المستندات.")
  ));
 };
 const removeInvoiceAttachmentsBeforeDelete=async doc=>{
  const attachments=Object.values(doc&&doc.attachments||{});
  let removed=0;
  for(const attachment of attachments){
   if(!attachment||!attachment.id)continue;
   const metadataResult=await api("","POST",{action:"deleteAttachment",documentId:doc.id,attachmentId:attachment.id});
   const metadataRemoved=!metadataResult.alreadyUnlinked;
   try{
    const auth=window.PEST_FIREBASE_AUTH&&window.PEST_FIREBASE_AUTH.currentUser;
    if(!auth)throw new Error("جلسة الدخول انتهت. أعد تسجيل الدخول.");
    const token=await auth.getIdToken();
    const response=await fetch(base+"/attachments",{method:"DELETE",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({entityType:"financial",entityId:doc.id,id:attachment.id})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"تعذر حذف المرفق من Google Drive.");
    removed++;
   }catch(error){
    if(metadataRemoved)await api("","POST",{action:"addAttachment",documentId:doc.id,attachment}).catch(()=>null);
    throw new Error("لم يتم حذف الفاتورة لأن حذف المرفق "+String(attachment.fileName||attachment.id)+" لم يكتمل: "+String(error.message||error));
   }
  }
  return removed;
 };
 const reviewAccountLabel=code=>{
  const account=accounts.find(item=>String(item.code)===String(code));
  return (code||'—')+(account?' — '+account.name:'');
 };
 const reviewCenterLabel=code=>{
  if(!code)return '—';
  const center=centers.find(item=>String(item.code)===String(code));
  return code+(center?' — '+(center.name||''):'');
 };
 const reviewPartyLabel=line=>{
  if(!line.partyId)return '—';
  if(line.partyType==='employeeCustody'||line.partyType==='employeeAdvance'){const registry=line.partyType==='employeeCustody'?rows(master.employeeCustodies):rows(master.employeeAdvances),record=registry.find(item=>String(item.employeeUid||item.code||'')===String(line.partyId||''));return record?String(record.code||'')+' — '+String(record.name||record.employeeName||record.employeeUid||''):(selected&&selected.sourceDetails&&selected.sourceDetails.employeeName||line.partyId);}
  const account=accounts.find(item=>String(item.code)===String(line.accountCode));
  const analyticType=analyticTypeForAccount(account,line);
  if(analyticType==='financingParty'){
   const financier=registeredFinancingParties.find(item=>String(item.code||item.id)===String(line.partyId));
   return financier?'جهة تمويل: '+partyName(financier)+' ('+line.partyId+')':'جهة تمويل غير مسجلة: '+line.partyId;
  }
  const party=financialParties.concat(allClients,allVendors).find(item=>String(item.code||item.id)===String(line.partyId));
  return (party?partyName(party):line.partyId)+' ('+line.partyId+')';
 };
 const renderReviewJournalDetails=()=>{
  const lines=Array.isArray(selected.lines)?selected.lines:[];
  const totals=lines.reduce((sum,line)=>({debit:sum.debit+n(line.debit),credit:sum.credit+n(line.credit)}),{debit:0,credit:0});
  const difference=totals.debit-totals.credit,balanced=Math.abs(difference)<0.01,source=selected.sourceDetails||{};
  const headerSection=h('section',{className:'pest-journal-subsection'},
   h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,t('بيانات رأس القيد','Journal Header')),h('p',null,t('راجع تاريخ القيد ووصفه ومرجعه ومصدره قبل اتخاذ قرار الاعتماد.','Review the journal date, description, reference and source before approval.')))),
   h('div',{className:'grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2'},
    reviewDetailItem(t('رقم القيد','Journal Entry No.'),selected.id),reviewDetailItem(t('تاريخ القيد','Journal Date'),selected.date),
    reviewDetailItem(t('المرجع','Reference'),selected.reference),reviewDetailItem(t('رقم الشيك','Check Number'),selected.checkNumber||'—'),
    reviewDetailItem(t('رقم الفاتورة','Invoice Number'),selected.invoiceNumber||'—'),reviewDetailItem(t('رقم المستند','Document Number'),selected.documentNumber||'—'),
    reviewDetailItem(t('العملة','Currency'),selected.currency||'EGP'),
    reviewDetailItem(t('مصدر القيد','Journal Source'),selected.sourceType==='legacyImport'?t('استيراد أرشيف القيود','Legacy Journal Import'):selected.sourceType==='cashCustody'?t('عهدة موظف','Employee Custody'):selected.sourceType==='projectEvent'?t('حدث مشروع','Project Event'):t('قيد يدوي','Manual Journal')),
    reviewDetailItem(t('أنشأه','Created By'),selected.createdByName||selected.createdBy),
    reviewDetailItem(t('تاريخ الإنشاء','Created At'),selected.createdAt?new Date(Number(selected.createdAt)).toLocaleString(rtl?'ar-EG':'en-GB'):'—'),
    reviewDetailItem(t('كود المشروع','Project Code'),selected.projectCode),
    h('div',{className:'col-span-full rounded-lg bg-slate-50 border p-3'},h('div',{className:'text-xs text-slate-500 mb-1'},t('شرح القيد','Journal Description')),h('div',{className:'text-sm font-semibold whitespace-pre-wrap'},selected.description||'—'))
   )
  );
  const sourceSection=source.kind==='cashCustody'?h('section',{className:'pest-journal-subsection'},
   h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,t('بيانات حركة العهدة الأصلية','Original Custody Transaction')),h('p',null,t('بيانات الحركة التي تم إنشاء القيد المحاسبي منها.','Source movement used to create this accounting journal.')))),
   h('div',{className:'grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2'},
    reviewDetailItem(t('الموظف صاحب العهدة','Custody Employee'),source.employeeName),reviewDetailItem(t('معرّف الموظف','Employee ID'),source.employeeUid),
    reviewDetailItem(t('نوع الدفتر','Book Scope'),source.bookScope==='company'?t('دفتر الشركة','Company Book'):t('دفتر شخصي','Personal Book')),
    reviewDetailItem(t('نوع الحركة','Movement Type'),({receipt:t('استلام','Receipt'),topup:t('تعزيز عهدة','Custody Top-up'),refund:t('استرداد','Refund'),opening_balance:t('رصيد افتتاحي','Opening Balance'),adjustment_in:t('تسوية واردة','Incoming Adjustment'),transfer_in:t('تحويل وارد','Transfer In'),return:t('رد عهدة','Custody Return'),transfer_out:t('تحويل صادر','Transfer Out'),expense:t('مصروف عهدة','Custody Expense')}[source.movementType]||source.movementType||'—')),
    reviewDetailItem(t('تاريخ الحركة','Movement Date'),source.date),reviewDetailItem(t('المبلغ الأصلي','Original Amount'),moneyLabel(source.amount)),
    reviewDetailItem(t('العملة','Currency'),source.currency),reviewDetailItem(t('المرجع','Reference'),source.reference),
    reviewDetailItem(t('المشروع','Project'),source.projectName||source.projectCode),reviewDetailItem(t('حالة حركة العهدة','Custody Movement Status'),status(source.status)),
    reviewDetailItem(t('الطرف المقابل','Counterparty'),source.counterpartyName),reviewDetailItem(t('كود الطرف المقابل','Counterparty Code'),source.counterpartyCode),
    h('div',{className:'col-span-full rounded-lg bg-slate-50 border p-3'},h('div',{className:'text-xs text-slate-500 mb-1'},t('وصف الحركة','Movement Description')),h('div',{className:'text-sm font-semibold whitespace-pre-wrap'},source.description||'—'))
   )
  ):null;

  const stockIssueSourceSection=source.kind==='stockIssue'?h('section',{className:'pest-journal-subsection'}, 
   h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,t('مصدر البضاعة المنصرفة من المخزن','Purchase Source of Issued Inventory')),h('p',null,t('تفاصيل فواتير الشراء والموردين والقيود التي كوّنت الكمية المصروفة.','Purchase invoices, suppliers and purchase journals that contributed to the issued stock.')))),
   h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
    reviewDetailItem(t('رقم أمر الصرف','Stock Issue No.'),source.issueNumber||selected.number||selected.id),
    reviewDetailItem(t('تاريخ الصرف','Issue Date'),source.issueDate||selected.date),
    reviewDetailItem(t('جهة الصرف','Issue Scope'),source.scope==='project'?t('مشروع','Project'):t('داخلي','Internal')),
    reviewDetailItem(t('المشروع','Project'),source.projectName||source.projectCode||'—')
   ),
   source.sourceSalesJournalId?h('div',{className:'flex flex-wrap items-center gap-2 text-sm'},h('b',null,t('قيد المبيعات المرتبط:','Linked Sales Journal:')),source.sourceSalesJournalNumber||source.sourceSalesJournalId,button(t('فتح قيد المبيعات','Open Sales Journal'),()=>void openStatementJournal(source.sourceSalesJournalId),'muted')):null,
   h('div',{className:'overflow-x-auto rounded-lg border bg-white'},h('table',{className:'w-full min-w-[1000px] text-xs'},h('thead',{className:'bg-slate-100'},h('tr',null,...[t('الصنف / المخزن','Item / Warehouse'),t('الكمية المنصرفة','Issued Qty'),t('المورد وبياناته','Supplier Details'),t('فاتورة الشراء','Purchase Invoice'),t('قيد الشراء','Purchase Journal'),t('الكمية من المصدر','Qty from Source'),t('تكلفة الشراء','Purchase Unit Cost'),t('نصيب المصدر من قيمة الصرف','Allocated Issue Cost')].map(label=>h('th',{className:'p-2 text-start'},label)))),h('tbody',null,...(source.lineAllocations||[]).flatMap((line,lineIndex)=>(line.stockLotAllocations||[]).map((allocation,sourceIndex)=>h('tr',{key:lineIndex+'-'+sourceIndex,className:'border-t align-top'},
    h('td',{className:'p-2'},h('b',null,line.itemCode||'—'),h('div',null,line.itemName||line.description||'—'),h('div',{className:'text-slate-500'},line.warehouseCode||'—')),
    h('td',{className:'p-2 text-end font-semibold'},fmt(line.quantity)),
    h('td',{className:'p-2'},h('b',null,allocation.supplierName||allocation.supplierId||t('مصدر غير محدد','Unidentified source')),h('div',{className:'text-slate-500'},[allocation.supplierId,allocation.supplierTaxRegistrationNumber?'ضريبي: '+allocation.supplierTaxRegistrationNumber:'',allocation.supplierPhone?'هاتف: '+allocation.supplierPhone:'',allocation.supplierEmail].filter(Boolean).join(' · ')),allocation.supplierAddress?h('div',{className:'text-slate-500'},allocation.supplierAddress):null),
    h('td',{className:'p-2'},h('div',{className:'font-semibold'},allocation.sourcePurchaseInvoiceNumber||allocation.sourcePurchaseInvoiceId||t('غير مرتبط بفاتورة','No linked invoice')),allocation.purchaseDate?h('div',{className:'text-slate-500'},allocation.purchaseDate):null,allocation.sourcePurchaseInvoiceId?button(t('فتح الفاتورة','Open Invoice'),()=>{setTab('review');void openReviewItem({id:allocation.sourcePurchaseInvoiceId});},'muted'):null),
    h('td',{className:'p-2'},allocation.sourcePurchaseJournalNumber||allocation.sourcePurchaseJournalId||'—',allocation.sourcePurchaseJournalId?button(t('فتح القيد','Open Journal'),()=>void openStatementJournal(allocation.sourcePurchaseJournalId),'muted'):null),
    h('td',{className:'p-2 text-end'},fmt(allocation.quantity)),
    h('td',{className:'p-2 text-end'},fmt(allocation.unitCost)),
    h('td',{className:'p-2 text-end font-semibold'},fmt(allocation.cost))
   )))))),
   h('p',{className:'text-xs text-slate-500'},source.traceNote||'')
  ):null;
  const linesSection=h('section',{className:'pest-journal-subsection'},
   h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,t('سطور القيد المحاسبي','Accounting Journal Lines')),h('p',null,t('هذا هو القيد الذي سيتم ترحيله إلى دفتر الأستاذ عند الاعتماد. كل سطر يوضح الحساب والبيان والطرف ومركز التكلفة والمدين والدائن.','This is the exact journal that will be posted to the General Ledger upon approval. Each row shows the account, description, party, cost center, debit and credit.')))),
   h('div',{className:'space-y-3'},
    table([t('م','No.'),t('الحساب','Account'),t('البيان','Description'),t('الطرف التحليلي','Analytical Party'),t('مركز التكلفة','Cost Center'),t('المشروع','Project'),t('الصنف','Item'),t('الكمية','Quantity'),t('مدين','Debit'),t('دائن','Credit')],lines.map((line,index)=>{
     const item=items.find(x=>String(x.code)===String(line.itemCode)),projectCode=line.projectCode||selected.projectCode;
     return h('tr',{key:index,className:'border-t align-top '+(canFinance('review','edit')&&['pending_review','needs_correction'].includes(selected.status)?'cursor-pointer hover:bg-indigo-50':''),
      onClick:()=>{if(canFinance('review','edit')&&['pending_review','needs_correction'].includes(selected.status))openJournalModal(selected);},
      title:canFinance('review','edit')?'اضغط على السطر لتعديل الحساب أو البيان أو القيمة':''
     },
     h('td',{className:'p-2'},String(index+1)),h('td',{className:'p-2 min-w-44'},reviewAccountLabel(line.accountCode)),
     h('td',{className:'p-2 min-w-48 whitespace-pre-wrap'},line.description||selected.description||'—'),
     h('td',{className:'p-2 min-w-36'},reviewPartyLabel(line)),h('td',{className:'p-2 min-w-40'},reviewCenterLabel(line.costCenterId)),
     h('td',{className:'p-2'},projectCode||'—'),h('td',{className:'p-2 min-w-32'},line.itemCode?(item?item.name+' ('+line.itemCode+')':line.itemCode):'—'),
     h('td',{className:'p-2'},line.quantity==null||line.quantity===''?'—':String(line.quantity)+(line.unit?' '+line.unit:'')),
     h('td',{className:'p-2 text-end font-semibold tabular-nums whitespace-nowrap'},moneyLabel(line.debit)),
     h('td',{className:'p-2 text-end font-semibold tabular-nums whitespace-nowrap'},moneyLabel(line.credit))
     );
    })),
    h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
     metric(t('إجمالي المدين','Total Debit'),moneyLabel(totals.debit)),metric(t('إجمالي الدائن','Total Credit'),moneyLabel(totals.credit)),
     metric(t('الفرق','Difference'),moneyLabel(difference)),
     h('div',{className:'rounded-xl border p-3 '+(balanced?'border-emerald-200 bg-emerald-50':'border-rose-300 bg-rose-50')},
      h('div',{className:'text-xs font-semibold text-slate-600'},t('نتيجة توازن القيد','Journal Balance')),
      h('div',{className:'text-base font-extrabold '+(balanced?'text-emerald-700':'text-rose-700')},balanced?t('متوازن','Balanced'):t('غير متوازن','Out of Balance'))
     )
    )
   )
  );
  const attachmentsSection=h('section',{className:'pest-journal-subsection'},
   h('div',{className:'pest-journal-subsection-heading'},h('div',null,h('h4',null,t('مرفقات القيد','Journal Attachments')),h('p',null,t('عرض وإدارة المرفقات المرتبطة بالقيد من نفس القسم.','View and manage the files linked to this journal from the same section.')))),
   h('div',{className:'flex flex-wrap items-center gap-2'},
    statementAttachmentAction(selected)||h('span',{className:'text-xs text-slate-500'},t('لا توجد مرفقات مرتبطة بهذا القيد.','No attachments are linked to this journal.')),
    journalAttachmentUploadControl(selected)
   )
  );
  return panel(t('بيانات القيد ومرفقاته','Journal Entry & Attachments'),t('بيانات الرأس والسطور والمرفقات مجمعة في قسم واحد قبل اتخاذ قرار المراجعة والاعتماد.','Journal header, lines and attachments are grouped together before review and approval.'),h('div',{className:'pest-journal-form space-y-4'},headerSection,sourceSection,stockIssueSourceSection,h('div',{className:'pest-journal-section-divider'}),linesSection,h('div',{className:'pest-journal-section-divider'}),attachmentsSection));
 };

const renderIntegrityFindingModal=()=>{
 const finding=integrityAudit&&integrityAudit.findings.find(item=>item.id===integrityFindingSelected);
 if(!finding)return null;
 const related=[...journalRecords,...documents].find(item=>String(item.id)===String(finding.journalId||''))||{};
 const selectedLine=(related.lines||[])[Math.max(0,Number(finding.lineNo||1)-1)]||{};
 const recommendation=finding.recommendation||{changes:[],summary:'لا توجد توصية آلية آمنة لهذه النتيجة.'};
 const currentMasterAccount=accounts.find(item=>String(item.code)===String(finding.accountCode||''))||{};
 const masterAccountRows=recommendation.accountMaster?[ 
  ['نوع الحساب',String(currentMasterAccount.type||'غير محدد'),recommendation.accountMaster.type],
  ['طبيعة الحساب',String(currentMasterAccount.nature||'غير محددة'),recommendation.accountMaster.nature],
  ['الأستاذ المساعد',String(currentMasterAccount.subledgerType||'غير محدد'),recommendation.accountMaster.subledgerType||'بدون'],
  ['حساب تجميعي',currentMasterAccount.isGroup?'نعم':'لا','لا'],
  ['حالة الحساب',currentMasterAccount.active===false?'موقوف':'نشط','نشط']
 ].map((row,index)=>h('tr',{key:'master-'+index,className:'border-t'},row.map((value,column)=>h('td',{key:column,className:'p-2'},value)))):[];
 const changeRows=(recommendation.changes||[]).map(change=>{
  const current=change.key==='accountCode'?String(selectedLine.accountCode||'—'):change.key==='party'?String(selectedLine.partyId||'—')+' ('+String(selectedLine.partyType||'بدون نوع')+')':'—';
  const proposed=change.key==='accountCode'?String(change.value):change.key==='party'?String(change.value)+' ('+analyticPartyLabel(change.partyType)+')':'—';
  return h('tr',{key:String(change.lineNo)+'-'+change.key,className:'border-t'},
   h('td',{className:'p-2'},'السطر '+change.lineNo),
   h('td',{className:'p-2'},change.key==='accountCode'?'الحساب':'الطرف التحليلي'),
   h('td',{className:'p-2 font-semibold'},current),
   h('td',{className:'p-2 font-bold text-blue-700'},proposed)
  );
 });
 return h('div',{className:'fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/70 p-3',onClick:()=>setIntegrityFindingSelected('')},
  h('section',{className:'w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3',onClick:event=>event.stopPropagation()},
   h('div',{className:'flex items-center justify-between gap-3'},h('h3',{className:'text-lg font-extrabold'},'تفاصيل نتيجة الفحص — '+finding.category),button('إغلاق',()=>setIntegrityFindingSelected(''),'muted')),
   h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
    metric('رقم القيد',String(finding.journalNumber||finding.journalId||'—')),
    metric('رقم السطر',String(finding.lineNo||'—')),
    metric('الحساب',String(finding.accountCode||'—')),
    metric('الخطورة',finding.severity==='error'?'خطأ':'تنبيه')
   ),
   h('div',{className:'rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1'},h('b',{className:'text-sm text-rose-900'},'الوضع القائم / سبب المشكلة'),h('p',{className:'text-sm text-rose-900 leading-6'},finding.reason)),
   h('div',{className:'rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-1'},h('b',{className:'text-sm text-blue-900'},'المعالجة المقترحة'),h('p',{className:'text-sm text-blue-900 leading-6'},recommendation.summary||'يلزم فحص يدوي قبل التعديل.')),
   changeRows.length?table(['السطر','الحقل','القيمة الحالية','القيمة المقترحة'],changeRows):null,
   masterAccountRows.length?table(['إعداد الحساب','القيمة الحالية','القيمة المقترحة'],masterAccountRows):null,
   recommendation.accountMaster?button('فتح بطاقة الحساب لتصحيح الإعدادات',()=>openQuickAdd('chartOfAccounts',()=>{void refresh();}, {code:recommendation.accountMaster.code,type:recommendation.accountMaster.type,nature:recommendation.accountMaster.nature,subledgerType:recommendation.accountMaster.subledgerType,isGroup:recommendation.accountMaster.isGroup,active:recommendation.accountMaster.active},recommendation.accountMaster.code),'primary',busy||!canFinance('accounts','edit')):null,
   recommendation.createFinancierName?h('div',{className:'rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm'},'جهة التمويل المقترح تكويدها: ',h('b',null,recommendation.createFinancierName),' — يتم إنشاؤها من قائمة الطرف التحليلي داخل محرر القيد كجهة تمويل مستقلة، وليس كمورد.'):null,
   h('p',{className:'text-xs text-slate-500'},'لا يتم تعديل السجلات أو الأرصدة من شاشة النتائج. قبول الاقتراح يفتح نسخة مراجعة مستقلة للقيد المرحّل أو محرر القيد المعلّق، ويظل الترحيل خاضعًا لاعتماد المراجع والتحقق المحاسبي.'),
   h('div',{className:'flex flex-wrap gap-2 justify-end'},
    button('إلغاء دون تغيير',()=>setIntegrityFindingSelected(''),'muted'),
    button('الإبقاء كما هو وتوثيق القرار',()=>void saveIntegrityFindingKeepDecision(finding),'muted',busy||!canFinance('reports','edit')),
    button('تعديل يدوي دون تطبيق الاقتراح',()=>void openIntegrityFindingEditor(finding,false),'muted',busy||!finding.journalId),
    button('قبول الاقتراح وفتح المعالجة',()=>void openIntegrityFindingEditor(finding,true),'primary',busy||!finding.journalId||!recommendation.changes||!recommendation.changes.length)
   )
  )
 );
};
const renderIntegrityAuditPanel=()=>{
 if(!integrityAudit)return null;
 const rows=integrityAudit.findings.map(finding=>{
  const action=button('التفاصيل / القرار',()=>setIntegrityFindingSelected(finding.id),'muted');
  return h('tr',{key:finding.id,className:'border-t align-top'},
   h('td',{className:'p-2'},finding.severity==='error'?h('span',{className:'font-bold text-rose-700'},'خطأ'):h('span',{className:'font-bold text-amber-700'},'تنبيه')),
   h('td',{className:'p-2'},finding.category),
   h('td',{className:'p-2'},[finding.journalNumber||finding.journalId,finding.lineNo?'سطر '+finding.lineNo:'',finding.accountCode?'حساب '+finding.accountCode:''].filter(Boolean).join(' / ')||'—'),
   h('td',{className:'p-2 min-w-[300px]'},finding.reason),
   h('td',{className:'p-2 min-w-[260px] text-xs'},finding.recommendation&&finding.recommendation.summary||'يلزم فحص يدوي قبل التعديل.'),
   h('td',{className:'p-2 text-xs'},finding.reviewDecision==='accepted_risk'?'تم الإبقاء كما هو':finding.reviewDecision||'لم يُتخذ قرار'),
   h('td',{className:'p-2'},action)
  );
 });
 return panel(
  'نتائج فحص سلامة القيود والترحيل — '+new Date(integrityAudit.createdAt).toLocaleString('ar-EG-u-nu-latn'),
  'تم فحص '+integrityAudit.journalCount+' قيدًا ('+integrityAudit.postedCount+' مرحّل) للفترة حتى '+(integrityAudit.period.to||'—')+'. يعرض هذا التقرير سلامة بنية القيود وربطها؛ أما تحليل الأرصدة والانحرافات فيظهر في قسم تحليل الحسابات أدناه. لا ينفذ أي تعديل قبل قرار المستخدم.',
  h('div',{className:'space-y-3'},
   h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
    metric('أخطاء واجبة المعالجة',String(integrityAudit.errors)),
    metric('تنبيهات',String(integrityAudit.warnings)),
    metric('إجمالي النتائج',String(integrityAudit.findings.length)),
    metric('حالة الفحص',integrityAudit.errors?'توجد أخطاء':'لا توجد أخطاء')
   ),
   table(['الخطورة','نوع الفحص','القيد / السطر / الحساب','سبب المشكلة','المعالجة المقترحة','قرار المراجع','الإجراء'],rows),
   renderIntegrityFindingModal()
  )
 );
};
 const bankAnalyticTypeOptions=[
  {value:"",label:"بدون طرف تحليلي"},{value:"customer",label:"عميل"},{value:"vendor",label:"مورد"},
  {value:"financingParty",label:"جهة تمويل"},{value:"securityDepositParty",label:"جهة تأمينات مستردة"},
  {value:"employeeCustody",label:"موظف — عهدة"},{value:"employeeAdvance",label:"موظف — سلفة"},
  {value:"partnerCurrentAccount",label:"شريك"},{value:"bankAccount",label:"حساب بنكي"}
 ];
 const bankAnalyticOptionsFor=type=>{
  const code=item=>String(item.code||item.id||item.uid||item.partnerUid||"");
  const name=item=>String(item.name||item.fullName||item.partyName||item.username||item.email||code(item));
  let list=[];
  if(type==="customer")list=activeClients;
  else if(type==="vendor")list=activeVendors;
  else if(type==="financingParty")list=rows(master.financingParties);
  else if(type==="securityDepositParty")list=rows(master.securityDepositParties);
  else if(type==="employeeCustody"||type==="employeeAdvance")list=(userDirectory||[]).filter(user=>user&&user.uid&&["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase())).map(user=>Object.assign({},user,{code:user.uid}));
  else if(type==="partnerCurrentAccount")list=(partnerCurrentAccounts||[]).map(item=>Object.assign({},item,{code:code(item)}));
  else if(type==="bankAccount")list=rows(master.bankAccounts).filter(item=>item&&item.active!==false);
  const mapped=list.filter(item=>code(item)).map(item=>({value:code(item),label:code(item)+" — "+name(item)+(item.currency?" ("+item.currency+")":""),name:name(item)}));
  if(type==="bankAccount"){
   const known=new Set(mapped.map(item=>String(item.value)));
   if(!known.has("BDE-EGP"))mapped.unshift({value:"BDE-EGP",label:"BDE-EGP — بنك تنمية الصادرات المصري — جنيه مصري (EGP)",name:"بنك تنمية الصادرات المصري — جنيه مصري"});
   if(!known.has("BDE-USD"))mapped.push({value:"BDE-USD",label:"BDE-USD — بنك تنمية الصادرات المصري — دولار أمريكي (USD)",name:"بنك تنمية الصادرات المصري — دولار أمريكي"});
  }
  return mapped;
 };
 const bankAnalyticTypeForAccount=account=>account&&(account.subledgerType||(account.code==="2150"?"financingParty":""))||"";
const renderReview=()=>panel('مركز المراجعة والاعتماد','مراجعة المستندات والقيود غير المرحلة، وفحص البيانات والمرفقات، ثم اتخاذ قرار الاعتماد أو الرفض أو الإرجاع للتصحيح. لا تظهر هنا أدوات الإقفال أو فحص أرصدة الأستاذ.',h('div',{className:'space-y-3'},
  h('div',{className:'flex flex-wrap items-center justify-between gap-2'},h('strong',null,'مستندات بانتظار القرار: '+review.length),h('div',{className:'flex flex-wrap gap-2'},button('تحديث قائمة المراجعة',()=>refreshReviewQueue(false),'muted'))),

  selected?h('div',{className:'space-y-3'},
   h('div',{className:'flex items-center justify-between'},h('strong',null,selected.type==='journal'&&selected.number?'رقم القيد: '+selected.number+(selected.title&&selected.title!=='قيد رقم '+selected.number?' — '+selected.title:''):selected.title||selected.number||selected.id),button('إغلاق',()=>setSelected(null))),
   h('p',{className:'text-sm'},t('النوع: ','Type: ')+(selected.type==='invoice'?(selected.invoiceType==='purchase'?t('فاتورة مشتريات','Purchase Invoice'):t('فاتورة مبيعات','Sales Invoice')):documentType(selected.type))+' · '+t('التاريخ: ','Date: ')+(selected.date||'—')+' · '+t('الحالة: ','Status: ')+status(selected.status)),
   selected.type==='cash'?h('p',{className:'text-sm rounded-md bg-slate-50 border border-slate-200 p-2'},'رقم السند: '+(selected.documentNumber||selected.id)+' · الطرف: '+(selected.partyName||selected.employeeName||'—')+' · الفاتورة المرتبطة: '+(selected.linkedInvoiceNumber||'بدون ربط')+' · المرجع: '+(selected.reference||'—')):null,
   h('p',{className:'text-sm font-bold'},t('قيمة القيد / المستند: ','Journal / Document Amount: ')+moneyLabel(selected.total||selected.amount||(selected.type==='journal'?(selected.lines||[]).reduce((sum,line)=>sum+n(line.debit),0):0))),
   selected.type==='journal'&&selected.stockIssueChange?panel('بيان الصرف المخزني المرتبط بالقيد','يمكن مراجعة البنود وتكلفة كل صنف ومصدر التوريد قبل الاعتماد. تعديل القيد متاح من زر تعديل القيد.',table(['الصنف','المخزن','الكمية','تكلفة الوحدة','القيمة','مورد التوريد / فاتورة الشراء'],(selected.stockIssueChange.lines||[]).map((line,index)=>h('tr',{key:index,className:'border-t'},h('td',{className:'p-2'},String(line.itemCode||'')+' — '+String(line.itemName||'')),h('td',{className:'p-2'},line.warehouseCode||'—'),h('td',{className:'p-2 text-end'},fmt(line.quantity)),h('td',{className:'p-2 text-end'},fmt(line.unitCost)),h('td',{className:'p-2 text-end font-bold'},fmt(line.value)),h('td',{className:'p-2'},(line.supplierAllocations||[]).map(source=>[source.supplierName||source.supplierId,source.sourcePurchaseInvoiceNumber||source.sourcePurchaseInvoiceId].filter(Boolean).join(' — ')).join('، ')||'لا توجد فاتورة شراء من مورد مرتبط بالمشروع'))))):null,
   selected.type==='journal'?renderReviewJournalDetails():null,
   selected.type==='journal'&&!["invoice","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","journalReversal","journalRevision"].includes(String(selected.sourceType||""))&&(selected.lines||[]).some(line=>String(line.accountCode)==="1210"&&String(line.partyType||"")==="customer"&&n(line.debit)>0)&&(selected.lines||[]).some(line=>String(line.accountCode)==="4100"&&n(line.credit)>0)?panel("قيد تكلفة البضاعة المباعة المرتبط بقيد البيع","حدد الأصناف التي خرجت من المخزن وتكلفة كل صنف. يجب إنشاء طلب التكلفة قبل اعتماد قيد المبيعات اليدوي.",h("div",{className:"flex flex-wrap items-center justify-between gap-2"},h("div",{className:"text-xs text-slate-600"},selected.relatedCogsJournalId?"تم إنشاء طلب تكلفة مرتبط رقم "+selected.relatedCogsJournalId:"لم يتم إنشاء طلب تكلفة بعد."),selected.relatedCogsJournalId?button("فتح طلب تكلفة المبيعات",()=>void openReviewItem({id:selected.relatedCogsJournalId}),"muted"):canFinance("review","edit")?button("تحديد الأصناف وإنشاء قيد التكلفة",()=>void openStockIssueFromSalesJournal(selected),"primary",busy):null)):null,

    selected.type==='journal'&&canFinance('review','edit')&&['pending_review','needs_correction'].includes(selected.status)?button('تعديل القيد',()=>openJournalModal(selected),'primary',busy):null,
    (selected.reviewReason||'')?h('p',{className:'rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900'},'ملاحظة المراجعة السابقة: '+selected.reviewReason):null,
   (selected.errors||[]).length?h('ul',{className:'list-disc pr-5 text-rose-700'},selected.errors.map((x,i)=>h('li',{key:i},x))):null,
   (selected.warnings||[]).length?h('ul',{className:'list-disc pr-5 text-amber-700'},selected.warnings.map((x,i)=>h('li',{key:i},x))):null,
   selected.type==='invoice'&&selected.duplicateOf?renderDuplicateSourcePanel(selected):null,
   selected.type==='invoice'&&selected.invoiceType==='sales'&&(selected.lines||[]).some(line=>line&&line.kind==='stock')?h("div",{className:"rounded-lg border border-indigo-200 bg-indigo-50 p-3 flex flex-wrap items-center justify-between gap-2"},h("div",{className:"text-sm font-bold text-indigo-900"},"قيد تكلفة البضاعة المباعة — "+(selected.cogsLines&&selected.cogsLines.length?"تم تحديد التكلفة من المخزون":"سيتم استخدام متوسط تكلفة المخزن تلقائيًا")),...[button(selected.cogsLines&&selected.cogsLines.length?"تعديل اختيار المخزون والتكلفة":"تحديد بنود المخزون وتكلفتها",()=>void openSalesCogsModal(selected),"primary",busy)]):null,
    selected.type==='invoice'&&canFinance("review","edit")?panel('استكمال وتصحيح بيانات الفاتورة','يمكن للمراجع تعديل بيانات الرأس وكود الضريبة والبنود ثم حفظ التصحيحات قبل الاعتماد.',h('div',{className:'space-y-3'},
     h('div',{className:'grid md:grid-cols-3 gap-2'},
      field('رقم الفاتورة',selected.number||'',v=>setSelected(old=>Object.assign({},old,{number:v}))),
      field('تاريخ الفاتورة',selected.date||'',v=>setSelected(old=>Object.assign({},old,{date:v})),'date'),
      select('نوع الفاتورة',selected.invoiceType||'purchase',v=>setSelected(old=>Object.assign({},old,{invoiceType:v,taxCode:'',taxType:v==='purchase'?'vat_input':'vat_output'})),[{value:'purchase',label:'مشتريات'},{value:'sales',label:'مبيعات'}]),
      field('كود العميل / المورد',selected.partyId||'',v=>setSelected(old=>Object.assign({},old,{partyId:v}))),
      field('اسم العميل / المورد',selected.partyName||'',v=>setSelected(old=>Object.assign({},old,{partyName:v}))),
      field('الرقم الضريبي للطرف',selected.partyTaxNumber||'',v=>setSelected(old=>Object.assign({},old,{partyTaxNumber:v}))),
      select('العملة',selected.currency||'EGP',v=>setSelected(old=>Object.assign({},old,{currency:v})),[{value:'EGP',label:'EGP — الجنيه المصري'}]),
      select('كود ضريبة القيمة المضافة',selected.taxCode||'',v=>{const tax=rows(master.taxCodes).find(x=>x.code===v);setSelected(old=>Object.assign({},old,{taxCode:v,taxType:tax?tax.taxType:(old.invoiceType==='purchase'?'vat_input':'vat_output'),taxRate:tax?String(tax.rate):old.taxRate||''}));},[{value:'',label:'بدون كود ضريبي'}].concat(rows(master.taxCodes).filter(x=>x.taxType===(selected.invoiceType==='purchase'?'vat_input':'vat_output')&&x.active!==false).map(x=>({value:x.code,label:x.code+' — '+x.name+' ('+x.rate+'%)'})))),
      field('نسبة الضريبة %',selected.taxRate==null?'':String(selected.taxRate),v=>setSelected(old=>Object.assign({},old,{taxRate:v})),'number'),
      field('قيمة الضريبة الثابتة',selected.taxAmount==null?'':String(selected.taxAmount),v=>setSelected(old=>Object.assign({},old,{taxAmount:v})),'number'),
      field('خصم الفاتورة',selected.discount==null?'':String(selected.discount),v=>setSelected(old=>Object.assign({},old,{discount:v})),'number'),
      field('كود المشروع',selected.projectCode||'',v=>setSelected(old=>Object.assign({},old,{projectCode:v})))
     ),
     h('div',{className:'space-y-2'},(selected.lines||[]).map((line,index)=>{
      const setLine=(key,value)=>setSelected(old=>Object.assign({},old,{lines:(old.lines||[]).map((x,i)=>i===index?Object.assign({},x,{[key]:value}):x)}));
      return h('div',{key:index,className:'grid md:grid-cols-12 gap-2 rounded-lg border p-2 bg-slate-50'},
       h('div',{className:'md:col-span-3'},field('وصف البند',line.description||'',v=>setLine('description',v))),
       h('div',{className:'md:col-span-2'},select('نوع البند',line.kind||'',v=>setLine('kind',v),[{value:'',label:'غير محدد'},{value:'stock',label:'مخزني'},{value:'service',label:'مصروف / خدمة'}])),
       h('div',{className:'md:col-span-2'},line.kind==='stock'?field('كود الصنف',line.itemCode||'',v=>setLine('itemCode',v)):field(selected.invoiceType==='purchase'?'حساب المصروف':'حساب الإيراد',selected.invoiceType==='purchase'?(line.accountCode||''):(line.incomeAccountCode||''),v=>setLine(selected.invoiceType==='purchase'?'accountCode':'incomeAccountCode',v))),
       h('div',{className:'md:col-span-1'},field('الكمية',line.quantity==null?'':String(line.quantity),v=>setLine('quantity',v),'number')),
       h('div',{className:'md:col-span-1'},field('السعر',line.unitPrice==null?'':String(line.unitPrice),v=>setLine('unitPrice',v),'number')),
       h('div',{className:'md:col-span-1'},field('الخصم',line.discount==null?'':String(line.discount),v=>setLine('discount',v),'number')),
       h('div',{className:'md:col-span-2'},field('مركز التكلفة',line.costCenterId||'',v=>setLine('costCenterId',v))),
       line.kind==='stock'?h('div',{className:'md:col-span-12'},select('المخزن',line.warehouseCode||'default',v=>setLine('warehouseCode',v),[{value:'default',label:'المخزن الافتراضي'}].concat(rows(master.warehouses).filter(warehouse=>warehouse.active!==false).map(warehouse=>({value:warehouse.code,label:warehouse.code+' — '+warehouse.name}))).concat(line.warehouseCode&&!rows(master.warehouses).some(warehouse=>warehouse.code===line.warehouseCode&&warehouse.active!==false)?[{value:line.warehouseCode,label:line.warehouseCode+' — كود يحتاج مراجعة'}]:[]))):null
      );
     })),
     button('إضافة بند للفاتورة',()=>setSelected(old=>Object.assign({},old,{lines:(old.lines||[]).concat([{description:'',kind:'',quantity:'',unitPrice:'',discount:'',itemCode:'',accountCode:'',incomeAccountCode:'',costCenterId:'',warehouseCode:'default'}])})),'muted'),
     button('حفظ تصحيحات المراجع',saveReviewInvoice,'primary',busy)
    )):null,
   selected.type==='invoice'&&canFinance("review","edit")?renderReviewInvoiceJournalEditor():null,
   selected.type==='cash'&&canFinance("review","edit")?renderReviewCashJournalEditor():null,
   (selected.type==='invoice'||selected.type==='cash')&&(Object.keys(selected.attachments||{}).length>0||(selected.type==='invoice'&&(canFinance("review","edit")||canFinance("invoices","edit")||(selected.createdBy===currentUser.uid&&canFinance("invoices","add")))||selected.type==='cash'&&canFinance("review","edit")))?panel('مرفقات المستند','عرض الملفات الحالية أو إضافة مرفق آخر في نفس القسم.',h('div',{className:'space-y-2'},
    h('div',{className:'flex flex-wrap items-center justify-between gap-2'},h('strong',{className:'text-xs'},'مرفقات الفاتورة / سند الخزينة'),(selected.type==='invoice'?(canFinance("review","edit")||canFinance("invoices","edit")||(selected.createdBy===currentUser.uid&&canFinance("invoices","add"))):canFinance("review","edit"))?h('label',{className:'inline-flex items-center gap-2 rounded-md border border-dashed border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800 cursor-pointer'},'＋ إضافة مرفق آخر',h('input',{type:'file',multiple:false,accept:'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt',disabled:busy,className:'hidden',onChange:event=>{const file=event.target.files&&event.target.files[0];if(file){if(selected.type==='invoice')void retryInvoiceAttachment(file,selected.id);else void retryCashReviewAttachment([file],selected.id);}event.target.value='';}})):null),
    Object.keys(selected.attachments||{}).length?table(['اسم الملف','النوع','الحجم','الإجراء'],Object.values(selected.attachments||{}).map(function(attachment){return h('tr',{key:attachment.id,className:'border-t'},h('td',{className:'p-2'},attachment.fileName||'—'),h('td',{className:'p-2'},attachment.mimeType||'—'),h('td',{className:'p-2'},fmt((Number(attachment.size)||0)/1024)+' KB'),h('td',{className:'p-2'},h('div',{className:'flex flex-wrap gap-1'},button('فتح المرفق',function(){void openStatementAttachmentFile(Object.assign({},attachment,{entityType:'financial',entityId:selected.id}));},'primary',busy),button('تحميل المرفق',function(){downloadFinancialAttachment(selected.id,attachment);},'muted'),canDeleteStatementAttachment({entityType:'financial',entityId:selected.id})?button('حذف',()=>void deleteStatementAttachment(Object.assign({},attachment,{entityType:'financial',entityId:selected.id}),selected.id),'danger',busy):null)));}),null,{hideSearch:true}) : h('p',{className:'text-xs text-slate-500'},'لم تتم إضافة مرفقات بعد.')
   )):null,
   selected.type==='bankLine'?panel("توجيه القيد المقترح","حدد الحساب المقابل والطرف التحليلي ومركز التكلفة. يظهر القيد المقترح أدناه ولا يؤثر على الأستاذ أو الأرصدة إلا بعد اعتماد المراجع.",(()=>{
     const bankOffsetAccount=posting.find(account=>String(account.code)===String(offset||selected.offsetAccountCode||""));
     const requiredPartyType=bankAnalyticTypeForAccount(bankOffsetAccount),partyType=String(selected.partyType||requiredPartyType||"");
     const partyOptions=bankAnalyticOptionsFor(partyType),selectedParty=partyOptions.find(item=>String(item.value)===String(selected.partyId||""));
     const accountOptions=posting.map(account=>({value:account.code,label:account.code+" — "+account.name}));
     const centerOptions=[{value:"",label:"بدون مركز تكلفة"},...activeCenters.map(center=>({value:center.code,label:center.code+" — "+center.name}))];
     const updateSelected=patch=>setSelected(old=>Object.assign({},old,patch));
     const setAccount=value=>{
      const target=posting.find(account=>String(account.code)===String(value)),required=bankAnalyticTypeForAccount(target);
      setOffset(value);
      setSelected(old=>Object.assign({},old,{offsetAccountCode:value,partyType:required||old.partyType||"",partyId:required&&required!==old.partyType?"":old.partyId||"",partyName:required&&required!==old.partyType?"":old.partyName||""}));
     };
     const bankAccountLabel=(accounts.find(account=>String(account.code)===String(selected.bankAccountCode))||{}).name||selected.bankAccountCode;
     const proposalRows=selected.direction==="in"?[
      ["البنك — "+bankAccountLabel,selected.amount,0],[(bankOffsetAccount&&bankOffsetAccount.name)||"الحساب المقابل",0,selected.amount]
     ]:[[(bankOffsetAccount&&bankOffsetAccount.name)||"الحساب المقابل",selected.amount,0],["البنك — "+bankAccountLabel,0,selected.amount]];
     const reviewSave=async()=>{
      try{
       const result=await api("","POST",{action:"setBankOffset",id:selected.id,offsetAccountCode:offset,partyType,
        partyId:selected.partyId||"",partyName:selected.partyName||selectedParty&&selectedParty.name||"",
        costCenterId:selected.costCenterId||"",rulePattern:selected.bankRulePattern||selected.description||"",
        rememberRule:selected.rememberCodingRule!==false});
       updateSelected({offsetAccountCode:offset,partyType,partyId:selected.partyId||"",partyName:selected.partyName||selectedParty&&selectedParty.name||"",
        costCenterId:selected.costCenterId||"",bankRulePattern:selected.bankRulePattern||selected.description||"",codingRuleSaved:result.ruleSaved});
       setNotice(result.ruleSaved?"تم حفظ توجيه القيد وقاعدة التصنيف التلقائي للأوصاف المشابهة.":"تم حفظ توجيه القيد.");
       await refreshReviewQueue(true);
      }catch(error){setError(error.message||String(error));}
     };
     return h("div",{className:"space-y-3"},
      h("div",{className:"grid md:grid-cols-2 gap-2"},
       selectWithAdd("الحساب المقابل",offset,setAccount,accountOptions,"chartOfAccounts",{type:"expense",nature:"debit",parentCode:"6"},"review-bank-offset-"+String(selected.id)),
       requiredPartyType?h("div",{className:"rounded-lg border bg-slate-50 p-2 text-xs font-bold"},"الأستاذ المساعد المطلوب: "+((bankAnalyticTypeOptions.find(item=>item.value===requiredPartyType)||{}).label||requiredPartyType)):select("نوع الطرف التحليلي",partyType,value=>updateSelected({partyType:value,partyId:"",partyName:""}),bankAnalyticTypeOptions,"review-bank-party-type-"+String(selected.id)),
       partyType?select("الطرف التحليلي",selected.partyId||"",value=>{
        const party=partyOptions.find(item=>String(item.value)===String(value));
        updateSelected({partyId:value,partyName:party&&party.name||""});
       },[{value:"",label:"اختر الطرف التحليلي"},...partyOptions],"review-bank-party-"+String(selected.id)):null,
       select("مركز التكلفة",selected.costCenterId||"",value=>updateSelected({costCenterId:value}),centerOptions,"review-bank-center-"+String(selected.id)),
       field("عبارة مطابقة قاعدة التوجيه التلقائي",selected.bankRulePattern||selected.description||"",value=>updateSelected({bankRulePattern:value})),
       h("label",{className:"flex items-center gap-2 rounded-lg border p-2 text-xs font-semibold"},h("input",{type:"checkbox",checked:selected.rememberCodingRule!==false,onChange:event=>updateSelected({rememberCodingRule:event.target.checked})}),"حفظ هذا التوجيه للأوصاف المشابهة مستقبلًا")
      ),
      h("div",{className:"rounded-lg border bg-white p-2 space-y-2"},
       h("div",{className:"text-xs font-extrabold"},"القيد المقترح — "+(selected.direction==="in"?"حركة واردة":"حركة صادرة")),
       table(["الحساب","مدين","دائن"],proposalRows.map((row,index)=>h("tr",{key:index,className:"border-t"},h("td",{className:"p-2"},row[0]),h("td",{className:"p-2 text-end"},fmt(row[1])),h("td",{className:"p-2 text-end"},fmt(row[2]))))),
       h("div",{className:"text-[11px] text-slate-500"},"تاريخ الحركة: "+selected.date+" · تاريخ القيمة: "+(selected.valueDate||selected.date)+" · الرصيد بعد الحركة: "+(selected.bankBalance==null?"—":fmt(selected.bankBalance)))
      ),
      button("حفظ الحساب والتحليل ومركز التكلفة",reviewSave,"primary",busy||!canFinance("bank","edit")||!offset||(Boolean(requiredPartyType)&&(!partyType||partyType!==requiredPartyType||!selected.partyId)))
     );
    })()):null,
   salesCogsModal?h("div",{className:"fixed inset-0 z-[210] flex items-center justify-center bg-slate-950/60 p-3",onClick:()=>setSalesCogsModal(null)},
    h("section",{className:"w-full max-w-5xl max-h-[92vh] overflow-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3",onClick:event=>event.stopPropagation()},
     h("div",{className:"flex flex-wrap justify-between items-center gap-2"},h("h3",{className:"text-lg font-extrabold"},"تحديد الأصناف وتكلفة قيد تكلفة المبيعات"),button("إغلاق",()=>setSalesCogsModal(null),"muted")),
     h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},metric("فاتورة المبيعات",salesCogsModal.invoiceNumber||salesCogsModal.invoiceId),metric("المشروع",salesCogsModal.projectName||"بدون مشروع"),metric("عدد البنود",String(salesCogsModal.lines.length)),metric("إجمالي التكلفة",fmt(salesCogsModal.lines.reduce((sum,line)=>sum+Number(line.quantity||0)*Number(line.unitCost||0),0)))),
     h("p",{className:"text-xs text-slate-600"},"حدد المخزن وتكلفة الوحدة ومصدر الشراء من الموردين المرتبطين بالمشروع. التكلفة المقترحة تبدأ بمتوسط تكلفة المخزن، ويمكن اختيار فاتورة شراء مرتبطة بالمشروع لتوثيق مصدر الصنف."),
     h("div",{className:"overflow-x-auto rounded-lg border"},h("table",{className:"w-full min-w-[900px] text-xs"},h("thead",{className:"bg-slate-50"},h("tr",null,...["الصنف","المخزن","الكمية بالفاتورة","الرصيد المتاح","مصدر الشراء / المورد","تكلفة الوحدة المختارة","متوسط المخزن","إجمالي التكلفة"].map(label=>h("th",{className:"p-2 text-start"},label)))),h("tbody",null,...salesCogsModal.lines.map((line,index)=>{
      const warehouseOptions=[{value:"default",label:"المخزن الافتراضي"}].concat(rows(master.warehouses).filter(row=>row.active!==false).map(row=>({value:String(row.code),label:String(row.name||row.code)})));
      const purchaseOptions=[{value:"",label:"اعتماد متوسط تكلفة المخزن"}].concat(line.purchaseOptions.map(option=>({value:option.sourcePurchaseInvoiceId,label:option.label,option})));
      return h("tr",{key:line.invoiceLineIndex,className:"border-t"},
       h("td",{className:"p-2"},line.itemCode+" — "+line.itemName),
       h("td",{className:"p-2"},select("",line.warehouseCode,value=>updateSalesCogsLine(index,{warehouseCode:value}),warehouseOptions)),
       h("td",{className:"p-2 text-end"},fmt(line.quantity)),
       h("td",{className:"p-2 text-end"},fmt(line.availableQuantity)),
       h("td",{className:"p-2 min-w-[260px]"},select("",line.sourcePurchaseInvoiceId,value=>{
        const option=line.purchaseOptions.find(item=>String(item.sourcePurchaseInvoiceId)===String(value));
        updateSalesCogsLine(index,value?{sourcePurchaseInvoiceId:value,supplierId:option&&option.supplierId||"",supplierName:option&&option.supplierName||"",sourcePurchaseInvoiceNumber:option&&option.sourcePurchaseInvoiceNumber||"",sourcePurchaseJournalId:option&&option.sourcePurchaseJournalId||"",unitCost:String(option&&option.unitCost||line.averageCost)}:{sourcePurchaseInvoiceId:"",supplierId:"",supplierName:"",sourcePurchaseInvoiceNumber:"",sourcePurchaseJournalId:"",unitCost:String(line.averageCost||0)});
       },purchaseOptions)),
       h("td",{className:"p-2"},field("",line.unitCost,value=>updateSalesCogsLine(index,{unitCost:value}),"number",{min:"0",step:"0.01"})),
       h("td",{className:"p-2 text-end"},fmt(line.averageCost)),
       h("td",{className:"p-2 text-end font-bold"},fmt(Number(line.quantity||0)*Number(line.unitCost||0)))
      );
     })))),
     h("div",{className:"flex flex-wrap justify-end gap-2"},button("إلغاء",()=>setSalesCogsModal(null),"muted"),button("حفظ اختيار الأصناف والتكلفة",saveSalesCogsSelection,"primary",busy))
    )
   ):null,
   h('div',{className:'flex flex-wrap gap-2'},
     canFinance("review","approve")?button('اعتماد وترحيل',()=>reviewAction(selected.status==='duplicate_review'?'approveDuplicate':'approve'),'success',busy):null,
     canFinance("review","edit")?button('إعادة للتصحيح',()=>reviewAction('return'),'muted',busy):null,
     canFinance("review","approve")?button('رفض',()=>reviewAction('reject'),'danger',busy):null,
     selected.type==='journal'&&canFinance("journal","delete")?button('مسح القيد',()=>void deleteJournalDocument(selected),'danger',busy):null,
     selected.type==='invoice'&&canFinance('invoices','delete')?button('حذف الفاتورة',()=>void deleteInvoiceRecord(selected),'danger',busy):null
    )
  ):table(['رقم المستند / القيد','البيان والمرجع','النوع','التاريخ','الطرف','المشروع','المبلغ','مقدم الطلب','الحالة','ملاحظات الفحص','المرفق','مراجعة'],review.map(x=>{
   const title=String(x.title||''),number=String(x.number||x.invoiceNumber||x.documentNumber||x.id||'—');
   const party=x.partyName||x.counterpartyName||x.supplierName||x.customerName||(Array.isArray(x.analyticParties)?x.analyticParties.join('، '):'')||'—';
   const project=x.projectName||x.projectCode||'—',amount=Number(x.total||x.amount||0),currency=x.currency||'EGP';
   const errors=Array.isArray(x.errors)?x.errors:[],warnings=Array.isArray(x.warnings)?x.warnings:[];
   const typeLabel=x.type==='journal'&&x.sourceType==='stockIssue'?'صرف مخزني / تكلفة مبيعات':x.type==='journal'?'قيد يومية':x.type==='invoice'?(x.invoiceType==='purchase'?'فاتورة مشتريات':'فاتورة مبيعات'):x.type==='cash'?'الخزينة':x.type==='bank'?'البنوك':x.type||'—';
   return h('tr',{key:x.id,className:'border-t align-top'},
    h('td',{className:'p-2 min-w-[170px]'},h('div',{className:'font-bold text-slate-800'},number),title&&title!==number?h('div',{className:'text-[10px] text-slate-500 mt-1'},title):null),
    h('td',{className:'p-2 min-w-[210px]'},h('div',{className:'whitespace-normal font-medium'},x.description||title||'—'),x.reference?h('div',{className:'text-[10px] text-slate-500 mt-1'},'المرجع: '+x.reference):null,Number(x.lineCount||0)>0?h('div',{className:'text-[10px] text-slate-500 mt-1'},'عدد السطور: '+x.lineCount):null),
    h('td',{className:'p-2 whitespace-nowrap'},typeLabel),
    h('td',{className:'p-2 whitespace-nowrap'},x.date||'—'),
    h('td',{className:'p-2 min-w-[130px]'},party),
    h('td',{className:'p-2 whitespace-nowrap'},project),
    h('td',{className:'p-2 whitespace-nowrap text-end font-extrabold tabular-nums'},fmt(amount)+' '+currency),
    h('td',{className:'p-2 min-w-[110px]'},x.createdByName||'—'),
    h('td',{className:'p-2 whitespace-nowrap'},status(x.status)),
    h('td',{className:'p-2 min-w-[110px]'},errors.length?h('div',{className:'text-rose-700 font-bold'},'أخطاء: '+errors.length):null,warnings.length?h('div',{className:'text-amber-700 font-bold'},'تنبيهات: '+warnings.length):null,!errors.length&&!warnings.length?'—':null),
    h('td',{className:'p-2 min-w-[120px]'},x.attachmentUploadStatus==='pending'?'المرفق يحتاج إعادة رفع':x.attachmentFileName||'—'),
    h('td',{className:'p-2'},h('div',{className:'flex flex-wrap gap-1'},button('فتح',()=>{void openReviewItem(x);},'muted'),x.type==='invoice'&&x.duplicateOf?button('عرض الأصل',()=>{setSelected(x);void loadDuplicateSource(x);},'muted',duplicateSourceLoading):null))
   );
  })),
   renderReviewJournalEditor()
  ));
 const renderCash=()=>{
  const movementLabels={customer_receipt:"تحصيل من عميل",supplier_payment:"سداد إلى مورد",employee_custody:"العهد — تسليم عهدة لموظف",employee_advance:"السلف — صرف سلفة لموظف",employee_custody_return:"استرداد عهدة من موظف",employee_advance_recovery:"تحصيل سلفة من موظف",supplier_refund:"استلام رد من مورد",customer_refund:"رد مبلغ إلى عميل",other_receipt:"استلام نقدية / إيراد آخر",other_payment:"مصروف / مدفوعات أخرى",tax_payment:"سداد ضريبة (قيمة مضافة / خصم وإضافة)",vat_refund:"استرداد قيمة مضافة",cash_to_bank:"إيداع نقدية بالبنك",bank_to_cash:"سحب نقدية من البنك",other:"أخرى",employee_advance_expense:"سلفة كمصروف لموظف"};
  const movement=cash.movementType||"customer_receipt";
  const incomingTypes=["customer_receipt","supplier_refund","other_receipt","vat_refund","bank_to_cash","employee_custody_return","employee_advance_recovery"];
  const outgoingTypes=["supplier_payment","customer_refund","other","other_payment","tax_payment","cash_to_bank","employee_custody","employee_advance","employee_advance_expense"];
  const cashMovementIncoming=doc=>incomingTypes.includes(doc&&doc.movementType)||(doc&&doc.movementType==="other"&&doc.cashDirection==="in");
  const activeEmployees=(userDirectory||[]).filter(u=>u.uid&&["active","نشط","مفعل","enabled"].includes(String(u.status||"").toLowerCase()));
  const accountOptions=posting.map(a=>({value:a.code,label:a.code+" — "+a.name}));
  const bankOptions=[{value:"1120",label:"1120 — بنك تنمية الصادرات المصري (EGP)"}];
  const cashAccountOptions=posting.filter(a=>a.type==="asset"&&(a.code==="1110"||a.isCash||/خزين|نقدية|cash/i.test(String(a.name||"")))).map(a=>({value:a.code,label:a.code+" — "+a.name}));
  const isCustomer=movement==="customer_receipt"||movement==="customer_refund";
  const isSupplier=movement==="supplier_payment"||movement==="supplier_refund";
  const isParty=isCustomer||isSupplier;
  const isEmployee=movement.startsWith("employee_");
  const isOther=movement==="other"||movement==="other_receipt"||movement==="other_payment";
  const isTransfer=movement==="cash_to_bank"||movement==="bank_to_cash";
  const isTaxPayment=movement==="tax_payment";
  const isVatRefund=movement==="vat_refund";
  const isCustody=movement==="employee_custody"||movement==="employee_custody_return";
  const isAdvance=movement==="employee_advance"||movement==="employee_advance_recovery"||movement==="employee_advance_expense";
  const isAdvanceExpense=movement==="employee_advance_expense";
  const changeCash=patch=>setCash(old=>Object.assign({},old,patch,{journalLines:null}));
  const selectedPartyList=isCustomer?activeClients:activeVendors;
  const selectedParty=selectedPartyList.find(item=>String(item.code||item.id)===String(cash.partyId||""))||null;
  const counterparty=isParty?partyPicker(isCustomer?"العميل":"المورد",selectedPartyList,cash.partyId,p=>{if(!p){changeCash({partyId:"",partyName:"",linkedInvoiceId:"",linkedInvoiceSourceType:""});return;}changeCash({partyId:p.code||p.id,partyName:partyName(p),linkedInvoiceId:"",linkedInvoiceSourceType:""});},cashPartySearch,setCashPartySearch,isCustomer?"customer":"vendor",true,true):null;
  const employeeAnalyticType=isCustody?"employeeCustody":"employeeAdvance";
  const employeeAnalyticOptions=activeEmployees.map(user=>({value:String(user.uid),label:(user.fullName||user.username||user.email||user.uid)+" ("+String(user.uid)+") — "+(isCustody?"صاحب العهدة":"صاحب السلفة")}));
  const employeeAnalyticName=uid=>{const user=activeEmployees.find(item=>String(item.uid)===String(uid));return user&&(user.fullName||user.username||user.email||user.uid)||"";};
  const employeeSelect=isEmployee?searchablePicker("الطرف التحليلي — اسم الموظف / المستلم",cash.employeeUid,next=>{
   if(next==="__quick_add__"){
    const kind=isCustody?"employeeCustodies":"employeeAdvances";
    openQuickAdd(kind,(code,record)=>{const linkedUid=String(record&&record.employeeUid||""),user=activeEmployees.find(item=>String(item.uid)===linkedUid);if(!user){setError("يجب ربط كود الموظف بمستخدم داخلي نشط قبل تسجيل حركة الخزينة.");return;}changeCash({employeeUid:linkedUid,employeeName:user.fullName||user.username||user.email||linkedUid});},{});
    return;
   }
   const user=activeEmployees.find(item=>String(item.uid)===String(next));
   if(!user){setError("اختر مستخدمًا داخليًا نشطًا أو أنشئ كودًا واربطه بالمستخدم.");return;}
   changeCash({employeeUid:String(user.uid),employeeName:user.fullName||user.username||user.email||user.uid});
  },employeeAnalyticOptions.concat([{value:"__quick_add__",label:"＋ إضافة كود "+(isCustody?"عهدة":"سلفة")+" وربطه بمستخدم"}]),"cash-employee-"+movement):null;
  const offsetType=movement==="other_receipt"||(movement==="other"&&cash.cashDirection==="in")?"revenue":"expense";
  const offsetSelect=isOther?selectWithAdd(offsetType==="revenue"?"حساب الإيراد المقابل":"حساب المصروف",cash.offsetAccountCode,v=>changeCash({offsetAccountCode:v}),accountOptions.filter(a=>{const x=accounts.find(z=>z.code===a.value);return x&&x.type===offsetType;}),"chartOfAccounts",{type:offsetType,nature:offsetType==="revenue"?"credit":"debit",parentCode:offsetType==="revenue"?"4":"6"}):null;
  const employeeExpenseSelect=isAdvanceExpense?selectWithAdd("حساب مصروف السلفة",cash.offsetAccountCode||"6100",v=>changeCash({offsetAccountCode:v}),accountOptions.filter(a=>{const x=accounts.find(z=>z.code===a.value);return x&&x.type==="expense";}),"chartOfAccounts",{type:"expense",nature:"debit",parentCode:"6"},"cash-employee-advance-expense-account"):null;
  const otherDirectionSelect=movement==="other"?select("اتجاه الحركة",cash.cashDirection||"out",v=>changeCash({cashDirection:v,offsetAccountCode:""}),[{value:"in",label:"وارد إلى الخزينة"},{value:"out",label:"منصرف من الخزينة"}]):null;
  const taxAccountSelect=isTaxPayment?select("حساب الضريبة المطلوب سداده",cash.taxAccountCode||"2110",v=>changeCash({taxAccountCode:v}),[{value:"2110",label:"2110 — ضريبة القيمة المضافة - مخرجات"},{value:"2120",label:"2120 — ضرائب الخصم والإضافة المستحقة"}]):null;
  const bankSelect=isTransfer?selectWithAdd("حساب البنك",cash.bankAccountCode,v=>changeCash({bankAccountCode:v}),bankOptions,"bankAccounts",{code:"BANK-NEW",name:"حساب بنك جديد",accountCode:"1120"}):null;
  const cashAccountSelect=selectWithAdd("حساب الخزينة",cash.cashAccountCode,v=>changeCash({cashAccountCode:v}),cashAccountOptions,"chartOfAccounts",{type:"asset",nature:"debit",parentCode:"11"});
  const linkedInvoices=isCustomer||isSupplier?partyInvoiceOptions(isCustomer?"customer":"vendor",cash.partyId):[];
  const linkedInvoice=linkedInvoices.find(x=>String(x.id)===String(cash.linkedInvoiceId||""))||null;
  const invoiceOutstanding=linkedInvoice?linkedInvoice._remaining:0;
  const partyLedgerBalance=isCustomer?balanceFlat.filter(line=>line.accountCode==="1210"&&line.partyType==="customer"&&String(line.partyId||"")===String(cash.partyId||"")).reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0):isSupplier?balanceFlat.filter(line=>line.accountCode==="281"&&line.partyType==="vendor"&&String(line.partyId||"")===String(cash.partyId||"")).reduce((sum,line)=>sum+n(line.credit)-n(line.debit),0):0;
  const amount=n(cash.amount);
  const settled=linkedInvoice?Math.min(amount,invoiceOutstanding):Math.min(amount,Math.max(0,partyLedgerBalance));
  const remainder=Math.max(0,amount-settled);
  const suggestedLines=(()=>{
   const rows=[];
   const add=(accountCode,debit,credit,description,partyType,partyId,costCenterId)=>rows.push({accountCode:String(accountCode||""),debit:n(debit),credit:n(credit),description:description||cash.description||"",partyType:partyType||"",partyId:partyId||"",costCenterId:costCenterId||cash.projectCode||""});
   if(movement==="customer_receipt"){
    add(cash.cashAccountCode,amount,0,"تحصيل نقدي — "+(cash.description||""));
    if(settled)add("1210",0,settled,"تحصيل مقابل "+(linkedInvoice?"الفاتورة "+(linkedInvoice.number||linkedInvoice.id):"مديونية العميل"),"customer",cash.partyId);
    if(remainder)add("2130",0,remainder,"دفعة مقدمة من العميل","customer",cash.partyId);
   }else if(movement==="supplier_payment"){
    if(settled)add("281",settled,0,"سداد "+(linkedInvoice?"الفاتورة "+(linkedInvoice.number||linkedInvoice.id):"مديونية المورد"),"vendor",cash.partyId);
    if(remainder)add("1240",remainder,0,"دفعة مقدمة للمورد","vendor",cash.partyId);
    add(cash.cashAccountCode,0,amount,"سداد نقدي — "+(cash.description||""));
   }else if(movement==="supplier_refund"){
    add(cash.cashAccountCode,amount,0,"استرداد من المورد — "+(cash.description||""));
    add("1240",0,amount,"تخفيض الدفعات المقدمة للمورد","vendor",cash.partyId);
   }else if(movement==="customer_refund"){
    add("2130",amount,0,"رد دفعة مقدمة إلى العميل","customer",cash.partyId);
    add(cash.cashAccountCode,0,amount,"رد نقدي — "+(cash.description||""));
   }else if(movement==="other_receipt"){
    add(cash.cashAccountCode,amount,0,cash.description);
    add(cash.offsetAccountCode,0,amount,cash.description,"","",cash.projectCode);
   }else if(movement==="other_payment"){
    add(cash.offsetAccountCode,amount,0,cash.description,"","",cash.projectCode);
    add(cash.cashAccountCode,0,amount,cash.description);
   }else if(movement==="other"){
    if(cash.cashDirection==="in"){add(cash.cashAccountCode,amount,0,cash.description);add(cash.offsetAccountCode,0,amount,cash.description,"","",cash.projectCode);}
    else{add(cash.offsetAccountCode,amount,0,cash.description,"","",cash.projectCode);add(cash.cashAccountCode,0,amount,cash.description);}
   }else if(movement==="tax_payment"){
    add(cash.taxAccountCode||"2110",amount,0,cash.description);
    add(cash.cashAccountCode,0,amount,cash.description);
   }else if(movement==="vat_refund"){
    add(cash.cashAccountCode,amount,0,cash.description);
    add("1410",0,amount,"استرداد ضريبة قيمة مضافة");
   }else if(movement==="cash_to_bank"){
    add(cash.bankAccountCode,amount,0,cash.description);
    add(cash.cashAccountCode,0,amount,cash.description);
   }else if(movement==="bank_to_cash"){
    add(cash.cashAccountCode,amount,0,cash.description);
    add(cash.bankAccountCode,0,amount,cash.description);
   }else if(movement==="employee_advance_expense"){
    add(cash.offsetAccountCode||"6100",amount,0,cash.description,"employeeAdvance",cash.employeeUid);
    add(cash.cashAccountCode,0,amount,cash.description);
   }else if(movement.startsWith("employee_")){
    const custody=movement.startsWith("employee_custody"),accountCode=custody?"1220":"1230",partyType=custody?"employeeCustody":"employeeAdvance",incoming=movement==="employee_custody_return"||movement==="employee_advance_recovery";
    if(incoming){add(cash.cashAccountCode,amount,0,cash.description);add(accountCode,0,amount,cash.description,partyType,cash.employeeUid);}
    else{add(accountCode,amount,0,cash.description,partyType,cash.employeeUid);add(cash.cashAccountCode,0,amount,cash.description);}
   }
   return rows;
  })();
  const previewLines=Array.isArray(cash.journalLines)&&cash.journalLines.length?cash.journalLines:suggestedLines;
  const updateCashLine=(index,key,value)=>setCash(old=>{const lines=(Array.isArray(old.journalLines)&&old.journalLines.length?old.journalLines:suggestedLines).map((line,i)=>i===index?Object.assign({},line,{[key]:value}):line);return Object.assign({},old,{journalLines:lines});});
  const balanceForAccount=accountCode=>balanceFlat.filter(line=>String(line.accountCode)===String(accountCode)).reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
  const pendingCashDocs=documents.filter(x=>x.type==="cash"&&["pending_review","duplicate_review","needs_correction","draft"].includes(x.status));
  const pendingEffect=pendingCashDocs.reduce((sum,doc)=>{
   const v=n(doc.amount),isIncoming=cashMovementIncoming(doc);
   if(String(doc.cashAccountCode||"1110")===String(cash.cashAccountCode))return sum+(isIncoming?v:-v);
   if(String(doc.bankAccountCode||"")===String(cash.cashAccountCode)&&["cash_to_bank","bank_to_cash"].includes(doc.movementType))return sum+(doc.movementType==="cash_to_bank"?v:-v);
   return sum;
  },0);
  const approvedBalance=balanceForAccount(cash.cashAccountCode),actualBalance=approvedBalance+pendingEffect;
  const movementAccountOption=accountOptions.find(x=>String(x.value)===String(cash.cashAccountCode));
  const history=documents.filter(x=>x.type==="cash"&&(!cashHistorySearch||[x.id,x.documentNumber,x.reference,x.description,x.partyName,x.employeeName,x.movementType,x.partyId,x.employeeUid,x.linkedInvoiceNumber].join(" ").toLowerCase().includes(cashHistorySearch.toLowerCase()))).sort((a,b)=>n(b.createdAt)-n(a.createdAt));
  const historyRows=history.map(x=>{
   const attachments=Object.values(x.attachments||{});
   const isPending=["pending_review","duplicate_review","needs_correction"].includes(x.status);
   return h("tr",{key:x.id,className:"border-t"},
    h("td",{className:"p-2 font-bold whitespace-nowrap"},x.documentNumber||x.reference||"—"),
    h("td",{className:"p-2 whitespace-nowrap"},x.date||"—"),
    h("td",{className:"p-2"},movementLabels[x.movementType]||x.movementType||"—"),
    h("td",{className:"p-2"},x.partyName||x.employeeName||x.description||"—"),
    h("td",{className:"p-2 whitespace-nowrap"},x.linkedInvoiceNumber||"—"),
    h("td",{className:"p-2 font-bold whitespace-nowrap"},fmt(x.amount)),
    h("td",{className:"p-2"},status(x.status)),
    h("td",{className:"p-2"},h("div",{className:"flex flex-wrap gap-1"},
     button("طباعة",()=>printCashVoucher(x),"muted"),
     isPending?button("فتح للمراجعة",()=>{setSelected(x);setTab("review");},"primary"):null,
     attachments.map(att=>button("مرفق: "+(att.fileName||"عرض"),()=>downloadFinancialAttachment(x.id,att),"muted"))
    ))
   );
  });
  const cashStatementRowMap=new Map();
  const cashStatementAccountCode=String(cash.cashAccountCode||"1110");
  [...journalRecords,...balanceJournals,...periodJournals].forEach(journal=>{
   if(!journal||!journal.id)return;
   const lines=Array.isArray(journal.lines)?journal.lines:[],cashLines=lines.filter(line=>String(line.accountCode||"")===cashStatementAccountCode);
   if(!cashLines.length)return;
   const sourceDoc=documents.find(item=>String(item.id||"")===String(journal.sourceId||""))||null;
   const doc=sourceDoc||{id:journal.id,type:"journal",date:journal.date,documentNumber:journal.number||journal.journalNumber||journal.id,reference:journal.reference||"",description:journal.description||"قيد يومية",movementType:"journal",status:journal.status||"posted",partyName:"",employeeName:"",linkedInvoiceNumber:""};
   const debit=cashLines.reduce((sum,line)=>sum+n(line.debit),0),credit=cashLines.reduce((sum,line)=>sum+n(line.credit),0);
   cashStatementRowMap.set(String(journal.id),{doc,journal,journalId:String(journal.id),debit,credit,pending:journal.status!=="posted",direction:debit>=credit?"in":"out"});
  });
  documents.filter(doc=>doc&&doc.type==="cash"&&String(doc.cashAccountCode||"1110")===cashStatementAccountCode).forEach(doc=>{
   const journalId=String(doc.journalId||"").trim(),journal=(journalId&&statementJournalMap.get(journalId))||journalRecords.find(item=>String(item.sourceType||"")==="cash"&&String(item.sourceId||"")===String(doc.id||""))||null;
   const lines=Array.isArray(journal&&journal.lines)?journal.lines:Array.isArray(doc.journalLines)?doc.journalLines:[],cashLines=lines.filter(line=>String(line.accountCode||"")===cashStatementAccountCode);
   let debit=cashLines.reduce((sum,line)=>sum+n(line.debit),0),credit=cashLines.reduce((sum,line)=>sum+n(line.credit),0);
   const pending=["pending_review","duplicate_review","needs_correction","draft"].includes(doc.status);
   if(!cashLines.length&&pending){if(cashMovementIncoming(doc))debit=n(doc.amount);else credit=n(doc.amount);}
   const linkedJournalId=journalId||(journal&&journal.id)||"";
   const key=linkedJournalId||String(doc.id);
   if(!cashStatementRowMap.has(key))cashStatementRowMap.set(key,{doc,journal,journalId:linkedJournalId,debit,credit,pending,direction:debit>=credit?"in":"out"});
  });
  const cashStatementLocalRows=Array.from(cashStatementRowMap.values()).sort((a,b)=>String(a.doc.date||"").localeCompare(String(b.doc.date||""))||n(a.doc.createdAt)-n(b.doc.createdAt)||String(a.doc.id).localeCompare(String(b.doc.id)));
  const cashStatementAllRows=cashStatementRemoteLoaded?cashStatementRemoteRows:cashStatementLocalRows;
  const cashStatementPostedNet=cashStatementAllRows.filter(row=>row.doc.status==="posted").reduce((sum,row)=>sum+row.debit-row.credit,0);
  let cashStatementRunning=balanceForAccount(cash.cashAccountCode)-cashStatementPostedNet;
  const cashStatementLedgerRows=cashStatementAllRows.map(row=>{if(row.doc.status==="posted")cashStatementRunning+=row.debit-row.credit;return Object.assign({},row,{balanceAfter:row.doc.status==="posted"?cashStatementRunning:null});});
  const cashStatementVisibleRows=cashStatementLedgerRows.filter(row=>{
   const doc=row.doc,filters=cashStatementFilters,haystack=[doc.id,doc.documentNumber,doc.reference,doc.date,doc.description,doc.partyName,doc.employeeName,doc.partyId,doc.employeeUid,doc.linkedInvoiceNumber,row.journalId,row.journal&&row.journal.number].join(" ").toLowerCase();
   if(filters.search&&!haystack.includes(String(filters.search).toLowerCase()))return false;
   if(filters.movementType!=="all"&&doc.movementType!==filters.movementType)return false;
   if(filters.status!=="all"&&doc.status!==filters.status)return false;
   if(filters.direction!=="all"&&row.direction!==filters.direction)return false;
   if(filters.from&&String(doc.date||"")<filters.from)return false;
   if(filters.to&&String(doc.date||"")>filters.to)return false;
   return true;
  }).slice().reverse();
  const cashStatementDebit=cashStatementVisibleRows.reduce((sum,row)=>sum+row.debit,0),cashStatementCredit=cashStatementVisibleRows.reduce((sum,row)=>sum+row.credit,0);
  const openCashStatement=async()=>{
   setCashStatementFilters({search:"",movementType:"all",status:"all",direction:"all",from:"",to:""});
   setCashStatementRemoteRows([]);setCashStatementRemoteLoaded(false);setCashStatementRemoteLoading(true);setCashStatementRemoteError("");setCashStatementOpen(true);
   try{
    const result=await api("?resource=cashStatement&accountCode="+encodeURIComponent(cash.cashAccountCode||"1110"));
    setCashStatementRemoteRows(rows(result.items));setCashStatementRemoteLoaded(true);
   }catch(error){setCashStatementRemoteError(error.message||String(error));setCashStatementRemoteLoaded(true);}
   finally{setCashStatementRemoteLoading(false);}
  };
  const cashStatementModal=cashStatementOpen?h("div",{className:"fixed inset-0 z-[138] flex items-center justify-center bg-slate-950/70 p-2 sm:p-4",onClick:()=>setCashStatementOpen(false)},
   h("section",{className:"flex max-h-[96vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl",onClick:event=>event.stopPropagation()},
    h("header",{className:"flex flex-wrap items-center justify-between gap-2 bg-blue-950 px-4 py-3 text-white"},
     h("div",null,h("h3",{className:"text-lg font-extrabold"},"كشف حساب الخزينة"),h("p",{className:"text-xs text-blue-100"},(movementAccountOption&&movementAccountOption.label||cash.cashAccountCode)+" · كل السندات والحركات المرتبطة بهذا الحساب")),
     button("إغلاق",()=>setCashStatementOpen(false),"muted")
    ),
    h("div",{className:"space-y-3 overflow-auto p-3 sm:p-4"},
     cashStatementRemoteLoading?h("p",{className:"rounded-lg bg-blue-50 p-3 text-sm text-blue-800"},"جارٍ تحميل حركات حساب الخزينة من دفتر الأستاذ..."):null,
     cashStatementRemoteError?h("p",{className:"rounded-lg bg-rose-50 p-3 text-sm text-rose-700"},cashStatementRemoteError):null,
     h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
      metric("الرصيد المرحّل",fmt(balanceForAccount(cash.cashAccountCode))),metric("مدين النتائج",fmt(cashStatementDebit)),metric("دائن النتائج",fmt(cashStatementCredit)),metric("عدد الحركات",cashStatementVisibleRows.length)
     ),
     h("div",{className:"grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 rounded-lg border bg-slate-50 p-2"},
      h("div",{className:"lg:col-span-2"},field("بحث برقم السند أو البيان أو الطرف أو الفاتورة أو رقم القيد",cashStatementFilters.search,v=>setCashStatementFilters(old=>Object.assign({},old,{search:v})),"search")),
      select("نوع الحركة",cashStatementFilters.movementType,v=>setCashStatementFilters(old=>Object.assign({},old,{movementType:v})),[{value:"all",label:"كل أنواع الحركات"},...Object.entries(movementLabels).map(([value,label])=>({value,label}))]),
      select("الحالة",cashStatementFilters.status,v=>setCashStatementFilters(old=>Object.assign({},old,{status:v})),[{value:"all",label:"كل الحالات"},{value:"posted",label:"مرحل"},{value:"pending_review",label:"بانتظار المراجعة"},{value:"needs_correction",label:"يحتاج تصحيح"},{value:"rejected",label:"مرفوض"},{value:"draft",label:"مسودة"},{value:"duplicate_review",label:"تكرار محتمل"}]),
      select("الاتجاه",cashStatementFilters.direction,v=>setCashStatementFilters(old=>Object.assign({},old,{direction:v})),[{value:"all",label:"وارد ومنصرف"},{value:"in",label:"وارد"},{value:"out",label:"منصرف"}]),
      field("من تاريخ",cashStatementFilters.from,v=>setCashStatementFilters(old=>Object.assign({},old,{from:v})),"date"),
      field("إلى تاريخ",cashStatementFilters.to,v=>setCashStatementFilters(old=>Object.assign({},old,{to:v})),"date"),
      button("مسح الفلاتر",()=>setCashStatementFilters({search:"",movementType:"all",status:"all",direction:"all",from:"",to:""}),"muted")
     ),
     h("div",{className:"overflow-auto rounded-lg border"},h("table",{className:"min-w-[1180px] w-full border-collapse text-xs"},
      h("thead",{className:"sticky top-0 bg-slate-100 text-slate-700"},h("tr",null,["التاريخ","رقم السند","نوع الحركة","الطرف / البيان","رقم الفاتورة","مدين","دائن","الرصيد بعد الحركة","الحالة","التتبع"].map(label=>h("th",{key:label,className:"border-b px-2 py-2 text-start whitespace-nowrap"},label)))),
      h("tbody",null,cashStatementVisibleRows.length?cashStatementVisibleRows.map((row,index)=>{
       const doc=row.doc,journal=row.journal;
       return h("tr",{key:doc.id||index,className:"border-t hover:bg-blue-50"},
        h("td",{className:"px-2 py-2 whitespace-nowrap"},doc.date||"—"),
        h("td",{className:"px-2 py-2 whitespace-nowrap font-bold"},doc.documentNumber||doc.reference||doc.id),
        h("td",{className:"px-2 py-2"},movementLabels[doc.movementType]||(doc.type==="invoice"?"فاتورة مرتبطة":"قيد يومية")||doc.movementType||"—"),
        h("td",{className:"px-2 py-2 min-w-[230px]"},h("div",null,doc.partyName||doc.employeeName||doc.description||"—"),doc.analyticPartyName?h("small",{className:"mt-1 block text-blue-700"},"الطرف التحليلي: "+doc.analyticPartyName+(doc.analyticPartyType?" ("+doc.analyticPartyType+")":"")):null),
        h("td",{className:"px-2 py-2 whitespace-nowrap"},doc.linkedInvoiceNumber||"—"),
        h("td",{className:"px-2 py-2 text-end tabular-nums"},row.debit?fmt(row.debit):"—"),
        h("td",{className:"px-2 py-2 text-end tabular-nums"},row.credit?fmt(row.credit):"—"),
        h("td",{className:"px-2 py-2 text-end font-bold tabular-nums"},row.balanceAfter===null?"—":fmt(row.balanceAfter)),
        h("td",{className:"px-2 py-2"},status(doc.status)),
        h("td",{className:"px-2 py-2"},h("div",{className:"flex flex-wrap gap-1"},row.journalId?button("عرض القيد",()=>{void openStatementJournal(row.journalId);},"primary"):null,row.pending?button("فتح للمراجعة",()=>{setSelected(doc);setTab("review");setCashStatementOpen(false);},"muted"):null,button("طباعة",()=>printCashVoucher(doc),"muted")))
       );
      }):h("tr",null,h("td",{colSpan:10,className:"p-6 text-center text-slate-400"},"لا توجد حركات مطابقة للفلاتر المحددة.")))
     )),
     h("div",{className:"flex flex-wrap justify-between gap-2 text-xs font-bold text-slate-700"},h("span",null,"إجمالي المدين: "+fmt(cashStatementDebit)),h("span",null,"إجمالي الدائن: "+fmt(cashStatementCredit)),h("span",null,"الفرق: "+fmt(cashStatementDebit-cashStatementCredit)))
    )
   )
  ):null;
  const escapeVoucher=value=>String(value==null?"":value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const printCashVoucher=doc=>{
   const win=window.open("","_blank","width=900,height=700");
   if(!win){setError("اسمح بفتح نافذة الطباعة لإصدار السند.");return;}
   const incoming=cashMovementIncoming(doc),title=incoming?"سند قبض":"سند صرف",party=doc.partyName||doc.employeeName||doc.description||"—",voucher=doc.documentNumber||doc.reference||doc.id;
   const journalRows=(doc.journalLines||[]).map(line=>"<tr><td>"+escapeVoucher(line.accountCode)+"</td><td>"+escapeVoucher(line.description)+"</td><td>"+escapeVoucher(fmt(line.debit))+"</td><td>"+escapeVoucher(fmt(line.credit))+"</td></tr>").join("");
   const html="<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'><title>"+title+" "+escapeVoucher(voucher)+"</title><style>body{font-family:Arial,sans-serif;color:#172033;margin:28px}h1{text-align:center;margin:0 0 6px}h2{font-size:15px;margin:22px 0 8px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;border:1px solid #9aa7b5;padding:12px}.meta div{padding:5px;border-bottom:1px solid #e5e7eb}table{border-collapse:collapse;width:100%;margin-top:10px}th,td{border:1px solid #9aa7b5;padding:8px;text-align:right;font-size:12px}.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:30px;margin-top:55px;text-align:center}.sign div{padding-top:12px;border-top:1px solid #374151}.sub{color:#475569;text-align:center;font-size:12px;margin-bottom:20px}@media print{body{margin:12mm}button{display:none}}</style></head><body><h1>"+title+"</h1><div class='sub'>مستند خزينة — Pest Platform</div><div class='meta'><div><b>رقم السند:</b> "+escapeVoucher(voucher)+"</div><div><b>التاريخ:</b> "+escapeVoucher(doc.date||"—")+"</div><div><b>نوع الحركة:</b> "+escapeVoucher(movementLabels[doc.movementType]||doc.movementType)+"</div><div><b>الطرف:</b> "+escapeVoucher(party)+"</div><div><b>رقم المرجع:</b> "+escapeVoucher(doc.reference||"—")+"</div><div><b>الفاتورة المرتبطة:</b> "+escapeVoucher(doc.linkedInvoiceNumber||"غير مرتبط")+"</div><div><b>المبلغ:</b> "+escapeVoucher(fmt(doc.amount))+" جنيه</div><div><b>حساب الخزينة:</b> "+escapeVoucher(doc.cashAccountCode||"1110")+"</div><div><b>البيان:</b> "+escapeVoucher(doc.description||"—")+"</div></div><h2>القيد المحاسبي المقترح</h2><table><thead><tr><th>الحساب</th><th>البيان</th><th>مدين</th><th>دائن</th></tr></thead><tbody>"+journalRows+"</tbody></table><div class='sign'><div>"+(incoming?"المحصل منه":"المستلم")+"</div><div>أمين الخزينة</div><div>المراجع / المعتمد</div></div></body></html>";
   win.document.open();win.document.write(html);win.document.close();win.focus();win.print();
  };
  const partyInvoiceControl=isParty?searchablePicker("الفواتير المفتوحة للطرف المحدد",cash.linkedInvoiceId||"",v=>changeCash({linkedInvoiceId:v}),[{value:"",label:cash.partyId?"حركة بدون ربط بفاتورة":"اختر العميل أو المورد أولًا"},...linkedInvoices.map(x=>({value:x.id,label:(x.number||x.id)+" — "+(x.date||"")+" — متبقي "+fmt(x._remaining)+" جنيه"}))],"cash-linked-invoice-"+movement):null;
  const lineRows=previewLines.map((line,index)=>h("div",{key:index,className:"grid grid-cols-1 md:grid-cols-12 gap-2 items-end rounded-lg border border-slate-200 bg-white p-2"},
   h("div",{className:"md:col-span-2"},selectWithAdd("الحساب",line.accountCode,v=>updateCashLine(index,"accountCode",v),accountOptions,"chartOfAccounts",undefined,"cash-line-account-"+index)),
   h("div",{className:"md:col-span-2"},field("البيان",line.description||"",v=>updateCashLine(index,"description",v))),
   h("div",{className:"md:col-span-2 pest-resizable-number"},field("مدين",line.debit==null?"":String(line.debit),v=>updateCashLine(index,"debit",v),"number")),
   h("div",{className:"md:col-span-2 pest-resizable-number"},field("دائن",line.credit==null?"":String(line.credit),v=>updateCashLine(index,"credit",v),"number")),
   h("div",{className:"md:col-span-1"},select("مركز التكلفة",line.costCenterId||"",v=>updateCashLine(index,"costCenterId",v),[{value:"",label:"بدون"},...activeCenters.map(x=>({value:x.code,label:x.code+" — "+x.name}))])),
   h("div",{className:"md:col-span-2"},h("div",{className:"text-[11px] text-slate-500"},"الطرف التحليلي"),h("div",{className:"min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold text-slate-700"},line.partyId?((line.partyType==="employeeCustody"||line.partyType==="employeeAdvance")?(employeeAnalyticName(line.partyId)||((analyticPartyOptions(line.partyType,line.accountCode,line.partyId).find(option=>String(option.value)===String(line.partyId))||{}).label)||line.partyId):(line.partyId===cash.partyId&&cash.partyName?cash.partyName:(analyticPartyOptions(line.partyType,line.accountCode,line.partyId).find(option=>String(option.value)===String(line.partyId))||{}).label||line.partyId)):"—")),
   h("div",{className:"md:col-span-1"},button("حذف",()=>setCash(old=>Object.assign({},old,{journalLines:(Array.isArray(old.journalLines)&&old.journalLines.length?old.journalLines:suggestedLines).filter((x,i)=>i!==index)})),"danger"))
  ));
  const debitTotal=previewLines.reduce((sum,line)=>sum+n(line.debit),0),creditTotal=previewLines.reduce((sum,line)=>sum+n(line.credit),0),difference=debitTotal-creditTotal;
  const historyFileName=cashFiles.length?cashFiles.map(x=>x.name).join("، "):"لم يتم اختيار مرفقات";
  return h("div",{className:"space-y-3"},
   h("div",{className:"grid grid-cols-1 sm:grid-cols-3 gap-2"},
    h("div",{className:"rounded-lg border border-slate-200 bg-white p-3"},h("div",{className:"text-xs text-slate-500"},"الرصيد الفعلي — يشمل الحركات المعلقة"),h("div",{className:"text-xl font-extrabold text-slate-900"},fmt(actualBalance)+" جنيه"),h("div",{className:"text-[11px] text-slate-500"},movementAccountOption&&movementAccountOption.label||cash.cashAccountCode)),
    h("div",{className:"rounded-lg border border-slate-200 bg-white p-3"},h("div",{className:"text-xs text-slate-500"},"الرصيد بعد الاعتماد"),h("div",{className:"text-xl font-extrabold text-slate-900"},fmt(approvedBalance)+" جنيه"),h("div",{className:"text-[11px] text-slate-500"},"من دفتر الأستاذ المرحّل فقط")),
    h("div",{className:"rounded-lg border border-slate-200 bg-white p-3"},h("div",{className:"text-xs text-slate-500"},"صافي الحركات المعلقة"),h("div",{className:"text-xl font-extrabold"},fmt(pendingEffect)+" جنيه"),h("div",{className:"text-[11px] text-slate-500"},pendingCashDocs.length+" حركة لم تعتمد بعد"))
   ),
   h("div",{className:"flex justify-end"},button("كشف حساب الخزينة",openCashStatement,"primary",cashStatementRemoteLoading)),
   panel("تسجيل سند قبض أو صرف","الموظف يسجل الحركة فقط. النظام يقترح القيد ويراجع توازنه، ثم يرسله للمراجعة والاعتماد قبل ترحيل الأستاذ.",h("div",{className:"space-y-3"},
    h("div",{className:"grid md:grid-cols-3 gap-2"},
     select("نوع الحركة",movement,v=>changeCash({movementType:v,partyId:"",partyName:"",employeeUid:"",employeeName:"",linkedInvoiceId:"",cashDirection:v==="other"?"out":cash.cashDirection}),Object.entries(movementLabels).map(([value,label])=>({value,label}))),
     field("تاريخ السند",cash.date,v=>changeCash({date:v}),"date"),
     field("المبلغ بالجنيه",cash.amount,v=>changeCash({amount:v}),"number"),
     cashAccountSelect,bankSelect,counterparty,employeeSelect,partyInvoiceControl,otherDirectionSelect,employeeExpenseSelect,
     linkedInvoice?h("div",{className:"md:col-span-3 rounded-md bg-blue-50 border border-blue-100 p-2 text-xs text-blue-900"},"الفاتورة "+(linkedInvoice.number||linkedInvoice.id)+" — القيمة: "+fmt(linkedInvoice.total||linkedInvoice.totals&&linkedInvoice.totals.total||0)+" جنيه — المسدد: "+fmt(n(linkedInvoice.paidAmount||0))+" جنيه — المتبقي: "+fmt(invoiceOutstanding)+" جنيه. يجب ألا يتجاوز السند المتبقي."):isParty&&cash.partyId?h("div",{className:"md:col-span-3 text-xs text-slate-600"},"يمكن ربط السند بفاتورة مفتوحة أو تركه بدون ربط؛ عند تركه بدون فاتورة يوزع النظام المبلغ على رصيد الطرف المفتوح ثم الدفعات المقدمة."):null,
     offsetSelect,taxAccountSelect,
     select("مركز التكلفة / المشروع",cash.projectCode,v=>changeCash({projectCode:v}),[{value:"",label:"بدون مركز تكلفة"},...activeCenters.map(x=>({value:x.code,label:x.code+" — "+x.name}))]),
     field("رقم مرجع خارجي (اختياري)",cash.reference,v=>changeCash({reference:v})),
     h("div",{className:"md:col-span-3"},area("البيان والتفاصيل",cash.description,v=>changeCash({description:v}))),
     h("div",{className:"md:col-span-3 flex flex-wrap items-center gap-2 rounded-md border border-dashed border-slate-300 p-2"},
      h("b",{className:"text-xs"},"مرفقات السند"),
      h("label",{className:"inline-flex items-center rounded-md border bg-slate-50 px-3 py-2 text-xs font-bold cursor-pointer"},"＋ إضافة ملفات",h("input",{type:"file",multiple:true,accept:"image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt",className:"hidden",disabled:busy,onChange:event=>{setCashFiles(old=>old.concat(Array.from(event.target.files||[])));event.target.value="";}})),
      h("span",{className:"text-xs text-slate-500"},historyFileName),
      cashFiles.length?button("إزالة المحدد",()=>setCashFiles([]),"muted"):null
     ),
     isCustody?h("p",{className:"md:col-span-3 text-xs text-blue-700 bg-blue-50 p-2 rounded"},"التسليم والاسترداد يرتبطان بكشف العهدة الشخصية للموظف بعد اعتماد السند."):null,
     isAdvance&&!isAdvanceExpense?h("p",{className:"md:col-span-3 text-xs text-blue-700 bg-blue-50 p-2 rounded"},"السلفة والتحصيل منها يرتبطان بحساب السلف التحليلي للموظف."):null,
     isAdvanceExpense?h("p",{className:"md:col-span-3 text-xs text-blue-700 bg-blue-50 p-2 rounded"},"تُسجل السلفة كمصروف مباشر على الحساب المختار مع ربطها تحليليًا بالموظف، وتظهر في سجل سلفه دون تكوين رصيد مستحق للاسترداد."):null,
     isTaxPayment?h("p",{className:"md:col-span-3 text-xs text-blue-700 bg-blue-50 p-2 rounded"},"سداد الضريبة يخفض الالتزام الضريبي ولا يسجل كمصروف جديد."):null,
     isVatRefund?h("p",{className:"md:col-span-3 text-xs text-blue-700 bg-blue-50 p-2 rounded"},"استرداد ضريبة المدخلات يظهر مدينًا في الخزينة ودائنًا في حساب 1410."):null
    ),
    h("div",{className:"rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2"},
     h("div",{className:"flex flex-wrap items-center justify-between gap-2"},h("b",{className:"text-sm"},"قيد اليومية المقترح — قابل للتعديل"),h("span",{className:"text-xs text-slate-500"},"مدين: "+fmt(debitTotal)+" | دائن: "+fmt(creditTotal)+" | الفرق: "+fmt(difference))),
     lineRows,
     h("div",{className:"flex flex-wrap gap-2"},button("＋ إضافة سطر للقيد",()=>setCash(old=>Object.assign({},old,{journalLines:(Array.isArray(old.journalLines)&&old.journalLines.length?old.journalLines:suggestedLines).concat([{accountCode:"6100",description:cash.description||"",debit:0,credit:0,costCenterId:"",partyType:"",partyId:""}])})),"muted"),button("إعادة توليد القيد المقترح",()=>setCash(old=>Object.assign({},old,{journalLines:null})),"muted"))
    ),
    h("div",{className:"flex flex-wrap items-center gap-2"},
     settlementCashBackup?button("إلغاء تجهيز السداد",cancelPreparedInvoiceCash,"danger",busy):null,
      h("span",{className:"text-xs text-slate-500"},"رقم السند يتولد آليًا بشكل فريد عند الحفظ."),
     button(busy?"جارٍ الحفظ...":"حفظ السند وإرساله للمراجعة",()=>submitCash(previewLines),"primary",busy||!canFinance("cash","add")||amount<=0||!cash.description.trim()||(isParty&&!cash.partyId)||(isEmployee&&!cash.employeeUid)||((isOther||isAdvanceExpense)&&!cash.offsetAccountCode)||(isTransfer&&!cash.bankAccountCode)||(isTaxPayment&&!("2110,2120".split(",").includes(String(cash.taxAccountCode||"2110"))))||Math.abs(difference)>0.01||!previewLines.length||linkedInvoice&&amount>invoiceOutstanding+0.01)
    )
   )),
   panel("الأوامر والمستندات السابقة","يمكن طباعة سند القبض أو الصرف ومراجعة مرفقاته. القيود القديمة يمكن رفعها من مستورد الأرشيف ثم تمر بالمراجعة والاعتماد.",h("div",{className:"space-y-2"},
    h("div",{className:"flex flex-wrap items-center justify-between gap-2"},field("بحث برقم السند أو الطرف أو الفاتورة أو البيان",cashHistorySearch,setCashHistorySearch,"search"),button("رفع القيود السابقة",()=>setTab("legacyImport"),"muted",!canFinance("legacyImport","view"))),
    table(["رقم السند","التاريخ","نوع الحركة","الطرف / البيان","الفاتورة","المبلغ","الحالة","الإجراء"],historyRows,null,{hideSearch:true})
   )),
   cashStatementModal
  );
 };
 const renderBank=()=>{
  const savedImports=rows(bankImports).sort((a,b)=>n(b.createdAt)-n(a.createdAt));
  const importPanels=savedImports.map(importRecord=>{
   const movements=bankImportLines.filter(line=>line&&line.importId===importRecord.id).sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))||String(a.sourceRowNumber||0).localeCompare(String(b.sourceRowNumber||0)));
   const proposals=movements.flatMap(line=>{
    const bankCode=String(line.bankAccountCode||importRecord.bankAccountCode||"1120"),offsetCode=String(line.offsetAccountCode||"");
    const bankName=(posting.find(account=>String(account.code)===bankCode)||{}).name||"البنك";
    const offsetName=offsetCode?((posting.find(account=>String(account.code)===offsetCode)||{}).name||offsetCode):"حساب مقابل غير محدد — يستكمل قبل الاعتماد";
    const bankLabel=bankCode+" — "+bankName,offsetLabel=offsetCode+" — "+offsetName,amount=n(line.amount),incoming=line.direction==="in";
    const pair=incoming?[[bankLabel,amount,0],[offsetLabel,0,amount]]:[[offsetLabel,amount,0],[bankLabel,0,amount]];
    const movementStatus=line.status==="draft"?(line.duplicateOf?"مسودة — تكرار محتمل":"مسودة"):line.status==="pending_review"?"بانتظار المراجعة":line.status==="duplicate_review"?"تكرار محتمل":line.status==="posted"?"مرحّل":status(line.status||"غير محدد");
    return pair.map((entry,index)=>h("tr",{key:String(line.id)+"-"+index,className:"border-t"},
     h("td",{className:"p-2 text-xs whitespace-nowrap"},line.date||"—"),h("td",{className:"p-2 text-xs"},line.reference||line.sourceRowNumber||line.id),
     h("td",{className:"p-2 text-xs min-w-[220px]"},entry[0]),h("td",{className:"p-2 text-end"},fmt(entry[1])),h("td",{className:"p-2 text-end"},fmt(entry[2])),
     h("td",{className:"p-2 text-xs"},line.description||"—"),h("td",{className:"p-2 text-xs"},movementStatus)
    ));
   });
   const incoming=movements.filter(line=>line.direction==="in").reduce((sum,line)=>sum+n(line.amount),0),outgoing=movements.filter(line=>line.direction!=="in").reduce((sum,line)=>sum+n(line.amount),0);
   const draft=importRecord.status==="draft";
   return panel("كشف البنك — "+(importRecord.fileName||importRecord.id),h("div",{className:"text-xs text-slate-500"},"رقم الكشف: "+importRecord.id+" · الحساب: "+(importRecord.bankAccountCode||"—")+" · الحالة: "+(draft?"مسودة محفوظة":importRecord.status==="submitted_for_review"?"مرسل للمراجعة":"مكتمل")),
    h("div",{className:"space-y-3"},
     h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},metric("عدد الحركات",String(movements.length)),metric("إجمالي الوارد",fmt(incoming)),metric("إجمالي الصادر",fmt(outgoing)),metric("صافي الحركة",fmt(incoming-outgoing))),
     table(["التاريخ","المرجع / السطر","الحساب في القيد المقترح","مدين","دائن","البيان","حالة الحركة"],proposals),
     h("p",{className:"rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"},"هذه معاينة قيود مسودة وليست قيودًا مرحلة. لن تؤثر على كشف الأستاذ أو رصيد البنك قبل المراجعة والاعتماد. الحساب المقابل غير المحدد يجب استكماله في المراجعة."),
     draft?button(busy?"جارٍ الإرسال...":"إرسال الحركات إلى المراجعة",()=>void sendBank(importRecord.id),"primary",busy||!canFinance("bank","add")||!movements.length):h("p",{className:"text-xs text-slate-500"},"تم إرسال هذا الكشف إلى المراجعة. افتح شاشة المراجعة لاستكمال التوجيه والاعتماد.")
    )
   );
  });
  return panel("استيراد كشف حساب البنك","اختر ملفًا واحدًا أو عدة ملفات Excel لنفس حساب البنك. بعد الرفع يُحفظ الكشف كمسودة وتظهر القيود المقترحة هنا قبل إرسالها للمراجعة.",h("div",{className:"space-y-3"},
  selectWithAdd("حساب البنك",bankAccount,value=>setBankAccount(value),[{value:"1120",label:"1120 — بنك تنمية الصادرات المصري (EGP)"}],"bankAccounts",{code:"BDE-EGP",name:"بنك تنمية الصادرات المصري — جنيه مصري",accountCode:"1120",currency:"EGP"}),
  bankAccountNumber?h("div",{className:"rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs text-blue-900"},"رقم الحساب المستخرج من الملف: ",h("b",null,bankAccountNumber)," · تأكد أن حساب الأستاذ المحدد أعلاه هو الحساب الصحيح."):null,
  h("label",{className:"block text-sm font-bold"},"ملف كشف الحساب",h("input",{type:"file",multiple:true,accept:".xlsx,.xls,.csv",className:"block mt-1 w-full rounded-lg border p-2 font-normal bg-white",onChange:event=>{const files=event.target.files;void parseBankFiles(files);event.target.value="";}})),
  bankFiles.length?h("div",{className:"rounded-lg border bg-slate-50 p-2 space-y-1"},h("div",{className:"text-xs font-bold"},bankFiles.length+" ملف — "+bankRows.length+" حركة"),...bankFiles.map((file,index)=>h("div",{key:file.name+"-"+index,className:"flex justify-between gap-2 text-xs"},h("span",{className:"truncate"},file.name),h("b",null,file.rows+" حركة"))),button("إزالة الملفات والبيانات",()=>{setBankFile(null);setBankFiles([]);setBankRows([]);setBankAccountNumber("");setNotice("");setError("");},"muted")):null,
  bankRows.length?h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
   metric("عدد الحركات",String(bankRows.length)),metric("إجمالي الوارد",fmt(bankRows.filter(row=>row.direction==="in").reduce((sum,row)=>sum+row.amount,0))),
   metric("إجمالي الصادر",fmt(bankRows.filter(row=>row.direction==="out").reduce((sum,row)=>sum+row.amount,0))),
   metric("صافي الحركة",fmt(bankRows.reduce((sum,row)=>sum+(row.direction==="in"?row.amount:-row.amount),0)))):null,
  bankRows.length?table(["الملف","تاريخ الحركة","تاريخ القيمة","الوصف","المرجع","المبلغ","النوع","الرصيد بعد الحركة"],bankRows.slice(0,80).map((row,index)=>h("tr",{key:index,className:"border-t"},
   h("td",{className:"p-2 text-xs"},row.sourceFileName),h("td",{className:"p-2 whitespace-nowrap"},row.date),h("td",{className:"p-2 whitespace-nowrap"},row.valueDate),
   h("td",{className:"p-2 min-w-[240px]"},row.description),h("td",{className:"p-2"},row.reference||"—"),h("td",{className:"p-2 text-end font-bold"},fmt(row.amount)),
   h("td",{className:"p-2"},row.direction==="in"?"وارد / Credit":"صادر / Debit"),h("td",{className:"p-2 text-end"},row.bankBalance===""?"—":fmt(row.bankBalance))
  ))):null,
  bankRows.length>80?h("p",{className:"text-xs text-slate-500"},"يتم عرض أول 80 حركة في المعاينة المحلية. احفظ الكشف كمسودة أولًا قبل إرساله إلى المراجعة."):null,
  h("p",{className:"rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"},"الرفع يحفظ الحركات كمسودات مستقلة ويعرض القيد المقترح. لن تدخل الحركات إلى قائمة المراجعة إلا بعد الضغط على إرسال الحركات للمراجعة، ولن تؤثر في الأستاذ أو الأرصدة قبل اعتماد القيد."),
  bankRows.length?h("p",{className:"rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs text-blue-900"},"تمت قراءة الملف محليًا. إذا لم تظهر المسودة المحفوظة أدناه، راجع رسالة الخطأ قبل إعادة رفع الملف حتى لا تتكرر الحركات."):null,
  savedImports.length?h("div",{className:"space-y-3"},h("h3",{className:"font-bold text-sm"},"كشوف الحساب البنكي المحفوظة — معاينة القيود قبل المراجعة"),...importPanels):panel("كشوف الحساب البنكي","لا توجد كشوف محفوظة حتى الآن.",h("p",{className:"text-xs text-slate-500"},"بعد رفع ملف البنك ستظهر الحركات هنا كمسودات قبل إرسالها إلى المراجعة."))
  ));
 };
 const openSalesCogsModal=async invoice=>{
  if(!invoice||invoice.type!=="invoice"||invoice.invoiceType!=="sales")return;
  setBusy(true);setError("");
  try{
   const [inventoryResult,documentResult]=await Promise.all([api("?resource=inventory"),api("?resource=documents")]);
   const inventory=inventoryResult&&inventoryResult.items||{},balances=inventory.balances||{},allMovements=Object.values(inventory.movements||{}),allDocuments=Object.values(documentResult&&documentResult.items||{});
   const project=projects.find(item=>String(item.code)===String(invoice.projectCode||"")),projectSuppliers=Array.isArray(project&&project.vendorCodes)?project.vendorCodes.map(String):[];
   const stockLines=(invoice.lines||[]).map((line,index)=>({line,index})).filter(row=>row.line&&row.line.kind==="stock");
   if(!stockLines.length){setError("لا توجد بنود مخزنية في فاتورة المبيعات لتحديد تكلفة صرفها.");return;}
   const lines=stockLines.map(({line,index})=>{
    const warehouseCode=String(line.warehouseCode||"default"),stock=balances[warehouseCode]&&balances[warehouseCode][line.itemCode]||{quantity:0,value:0,averageCost:0},quantity=Number(line.quantity||0);
    const purchaseOptions=[];
    allDocuments.filter(purchase=>purchase&&purchase.type==="invoice"&&purchase.invoiceType==="purchase"&&purchase.status==="posted"&&(!invoice.projectCode||projectSuppliers.includes(String(purchase.partyId||"")))).forEach(purchase=>{
     (purchase.lines||[]).forEach(purchaseLine=>{
      if(purchaseLine&&purchaseLine.kind==="stock"&&String(purchaseLine.itemCode||"")===String(line.itemCode||"")){
       const sourceId=String(purchase.id||""),previouslyAllocated=allMovements.reduce((sum,movement)=>sum+(Array.isArray(movement&&movement.supplierAllocations)?movement.supplierAllocations.filter(allocation=>String(allocation.sourcePurchaseInvoiceId||"")===sourceId&&String(allocation.itemCode||line.itemCode)===String(line.itemCode||"")).reduce((part,allocation)=>part+Number(allocation.quantity||0),0):0),0),remainingSourceQuantity=Math.max(0,Number(purchaseLine.quantity||0)-previouslyAllocated);
       if(remainingSourceQuantity<=0.0005)return;
       const unitCost=Number(purchaseLine.unitPrice||0);
       purchaseOptions.push({supplierId:String(purchase.partyId||""),supplierName:purchase.partyName||"",sourcePurchaseInvoiceId:sourceId,sourcePurchaseInvoiceNumber:String(purchase.number||""),sourcePurchaseJournalId:String(purchase.journalId||""),purchaseDate:String(purchase.date||""),availableQuantity:remainingSourceQuantity,unitCost,label:[purchase.number||purchase.id,purchase.partyName||purchase.partyId].filter(Boolean).join(" — ")+" · متاح "+fmt(remainingSourceQuantity)+" · تكلفة "+fmt(unitCost)});
      }
     });
    });
    purchaseOptions.sort((a,b)=>String(a.purchaseDate).localeCompare(String(b.purchaseDate))||String(a.sourcePurchaseInvoiceNumber).localeCompare(String(b.sourcePurchaseInvoiceNumber)));
    const defaultSource=purchaseOptions.find(option=>option.availableQuantity+0.0005>=quantity)||null;
    return {invoiceLineIndex:index,itemCode:String(line.itemCode||""),itemName:String(items.find(item=>String(item.code)===String(line.itemCode))?.name||line.description||line.itemCode||""),warehouseCode,quantity:String(line.quantity||0),availableQuantity:Number(stock.quantity||0),availableValue:Number(stock.value||0),averageCost:Number(stock.averageCost||0),unitCost:String(defaultSource?defaultSource.unitCost:Number(stock.averageCost||0)),supplierId:defaultSource&&defaultSource.supplierId||"",supplierName:defaultSource&&defaultSource.supplierName||"",sourcePurchaseInvoiceId:defaultSource&&defaultSource.sourcePurchaseInvoiceId||"",sourcePurchaseInvoiceNumber:defaultSource&&defaultSource.sourcePurchaseInvoiceNumber||"",sourcePurchaseJournalId:defaultSource&&defaultSource.sourcePurchaseJournalId||"",purchaseOptions};
   });
   setSalesCogsModal({invoiceId:invoice.id,invoiceNumber:invoice.number||"",projectCode:invoice.projectCode||"",projectName:project&&project.name||invoice.projectCode||"",lines});
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const updateSalesCogsLine=(index,patch)=>setSalesCogsModal(old=>old?Object.assign({},old,{lines:old.lines.map((line,i)=>i===index?Object.assign({},line,patch):line)}):old);
 const saveSalesCogsSelection=()=>{
  if(!salesCogsModal||!selected||String(selected.id)!==String(salesCogsModal.invoiceId))return;
  const invalid=salesCogsModal.lines.find(line=>!(Number(line.quantity)>0)||Number(line.unitCost)<0||Number(line.quantity)>Number(line.availableQuantity)+0.005||Number(line.quantity)*Number(line.unitCost)>Number(line.availableValue)+0.01);
  if(invalid){setError("راجع كمية وتكلفة الصرف للصنف "+invalid.itemCode+". لا يمكن صرف كمية أو قيمة أعلى من الرصيد المتاح.");return;}
  const cogsLines=salesCogsModal.lines.map(line=>({
   invoiceLineIndex:line.invoiceLineIndex,itemCode:line.itemCode,warehouseCode:line.warehouseCode,
   quantity:Number(line.quantity),unitCost:Number(line.unitCost),
   ...(line.sourcePurchaseInvoiceId?{supplierId:line.supplierId,supplierName:line.supplierName,sourcePurchaseInvoiceId:line.sourcePurchaseInvoiceId,sourcePurchaseInvoiceNumber:line.sourcePurchaseInvoiceNumber,sourcePurchaseJournalId:line.sourcePurchaseJournalId}:{})
  }));
  setSelected(old=>old&&String(old.id)===String(salesCogsModal.invoiceId)?Object.assign({},old,{cogsLines}):old);
  setSalesCogsModal(null);
  setNotice("تم ربط اختيار الأصناف وتكلفة صرفها بفاتورة المبيعات. احفظ واعتمد الفاتورة لترحيل قيد تكلفة المبيعات المستقل.");
 };
 const openInventoryMovementEditor=movement=>{
  setInventoryMovementModal({mode:"editMovement",movementId:movement.id,itemCode:movement.itemCode,warehouseCode:movement.warehouseCode||"default",openingBalance:Boolean(movement.openingBalance),
   date:movement.date||today(),kind:movement.kind==="sale"?"sale":"purchase",quantity:String(Math.abs(n(movement.quantity))),value:String(Math.abs(n(movement.value)))});
 };
 const openInventoryBalanceEditor=(itemCode,warehouseCode,stock)=>{
  setInventoryMovementModal({mode:"setBalance",itemCode,warehouseCode:warehouseCode||"default",date:today(),quantity:String(n(stock&&stock.quantity)),value:String(n(stock&&stock.value))});
 };
 const submitInventoryChange=async form=>{
  if(!form||busy)return;
  if(form.mode!=="deleteMovement"&&(!String(form.quantity??"").trim()||!String(form.value??"").trim())){setError("أدخل الكمية والقيمة قبل الحفظ.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"changeInventoryMovement",mode:form.mode,movementId:form.movementId,itemCode:form.itemCode,
    warehouseCode:form.warehouseCode,date:form.date,kind:form.kind,quantity:form.quantity,value:form.value,
    description:form.mode==="setBalance"?"تسوية رصيد المخزون من شاشة المخزون":"تعديل حركة مخزون"});
   setInventoryMovementModal(null);
   if(result.pendingReview)setNotice("تم إرسال تسوية المخزون إلى المراجعة بقيد رقم "+(result.number||result.id)+". لن يتغير الرصيد إلا بعد الاعتماد.");
   else setNotice("تم تحديث حركة المخزون والرصيد بنجاح.");
   await refresh();
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const openStockIssueForm=(movement,options)=>{
  const settings=options&&typeof options==="object"?options:{};
  const basket=settings.balanceAction?null:stockIssueBasket;
  const base=basket?Object.assign({},basket,{lines:(basket.lines||[]).map(line=>Object.assign({},line))}):{scope:settings.scope||"project",projectCode:"",costCenterCode:"",date:today(),description:settings.description||"",reference:"",expenseAccountCode:settings.expenseAccountCode||"6100",lines:[]};
  const first=movement||(!base.lines.length?activeItems.find(item=>{const warehouse=item.warehouseCode||"default",stock=master.inventory&&master.inventory.balances&&master.inventory.balances[warehouse]&&master.inventory.balances[warehouse][item.code];return Number(stock&&stock.quantity||0)>0;}):null);
  const itemCode=String(first&&(first.itemCode||first.code)||""),item=activeItems.find(row=>String(row.code)===itemCode),warehouse=String(first&&first.warehouseCode||item&&item.warehouseCode||"default");
  const stock=master.inventory&&master.inventory.balances&&master.inventory.balances[warehouse]&&master.inventory.balances[warehouse][itemCode]||{};
  const lines=base.lines.slice();
  if(itemCode)lines.push({itemCode,warehouseCode:warehouse,quantity:String(settings.quantity||"1"),unitCost:String(Number(stock.averageCost||0)),description:item&&item.name||itemCode});
  else if(!lines.length)lines.push({itemCode:"",warehouseCode:"default",quantity:"1",unitCost:"",description:""});
  setStockIssueModal(Object.assign({},base,settings,{lines}));
 };
 const updateStockIssueLine=(index,patch)=>{
  setStockIssueModal(old=>old?Object.assign({},old,{lines:old.lines.map((line,i)=>i===index?Object.assign({},line,patch):line)}):old);
 };
 const stockIssueAvailabilityError=form=>{
  const quantities=new Map();
  for(const line of form&&form.lines||[]){
   const itemCode=String(line.itemCode||""),warehouseCode=String(line.warehouseCode||"default"),key=warehouseCode+"|"+itemCode,quantity=Number(line.quantity||0);
   if(!itemCode||!Number.isFinite(quantity)||quantity<=0)return "حدد الصنف والكمية الصحيحة لكل بند.";
   quantities.set(key,(quantities.get(key)||0)+quantity);
  }
  for(const [key,quantity] of quantities){
   const [warehouseCode,itemCode]=key.split("|"),stock=master.inventory&&master.inventory.balances&&master.inventory.balances[warehouseCode]&&master.inventory.balances[warehouseCode][itemCode]||{},available=Number(stock.quantity||0);
   if(quantity>available+0.005)return "الكمية المطلوبة للصنف "+itemCode+" تتجاوز الكمية المتاحة بالمخزن "+warehouseCode+". المتاح: "+fmt(available);
  }
  return "";
 };
 const getInventoryIssueRows=()=>{
  const rows=inventoryMovements.filter(row=>row&&typeof row==="object"),activeMovementKeys=new Set(rows.filter(row=>!row.cancelledByJournalDeletion&&!row.cancelledByJournalUnpost&&!row.reversedByJournalId).map(row=>String(row.warehouseCode||"default")+"|"+String(row.itemCode||"")));
  const balanceTree=master.inventory&&master.inventory.balances||{},balanceOnlyRows=[];
  Object.entries(balanceTree).forEach(([warehouseCode,warehouseRows])=>Object.entries(warehouseRows||{}).forEach(([itemCode,stock])=>{
   const key=String(warehouseCode||"default")+"|"+String(itemCode||""),quantity=Number(stock&&stock.quantity||0);
   if(!itemCode||!Number.isFinite(quantity)||quantity<=0.005||activeMovementKeys.has(key))return;
   balanceOnlyRows.push({id:"BALANCE_ONLY:"+encodeURIComponent(warehouseCode)+":"+encodeURIComponent(itemCode),itemCode:String(itemCode),warehouseCode:String(warehouseCode||"default"),date:"",kind:"balance_only",quantity,unitCost:Number(stock.averageCost||0),value:Number(stock.value||0),balanceOnly:true});
  }));
  return balanceOnlyRows.concat(rows);
 };
 const openStockIssueBulkForm=()=>{
  const selected=new Set(selectedInventoryMovementIds.map(String)),picked=getInventoryIssueRows().filter(row=>selected.has(String(row.id))&&!row.cancelledByJournalDeletion&&!row.cancelledByJournalUnpost&&!row.reversedByJournalId),unique=new Map();
  picked.forEach(row=>{
   const itemCode=String(row.itemCode||""),warehouseCode=String(row.warehouseCode||"default"),key=warehouseCode+"|"+itemCode;
   if(!itemCode||unique.has(key))return;
   const stock=master.inventory&&master.inventory.balances&&master.inventory.balances[warehouseCode]&&master.inventory.balances[warehouseCode][itemCode]||{},available=Number(stock.quantity||0);
   if(available>0.005)unique.set(key,{itemCode,warehouseCode,quantity:String(available),unitCost:String(Number(stock.averageCost||0)),description:items.find(item=>String(item.code)===itemCode)?.name||itemCode});
  });
  const lines=Array.from(unique.values());
  if(!lines.length){setError("حدد حركات لأصناف لها رصيد متاح بالمخزن أولًا.");return;}
  if(lines.length>100){setError("عدد الأصناف المحددة أكبر من 100 صنف. قسّم عملية الصرف إلى أكثر من إذن.");return;}
  setStockIssueBasket(null);setStockIssueFiles([]);
  setStockIssueModal({scope:"project",projectCode:"",costCenterCode:"",date:today(),description:"صرف مخزني للأصناف المحددة من سجل حركة المخزون",reference:"",expenseAccountCode:"6100",lines,bulkMode:true,openJournalAfterCreate:true});
  setError("");setNotice("تم تحميل الرصيد المتاح بالكامل لكل صنف محدد. يمكنك تعديل الكميات وتحديد المشروع قبل إنشاء قيد الصرف.");
 };
 const toggleInventoryMovementSelection=(movementId,checked)=>{
  const key=String(movementId||"");
  setSelectedInventoryMovementIds(old=>checked?(old.includes(key)?old:old.concat(key)):old.filter(value=>value!==key));
 };
 const selectAllInventoryMovements=()=>{
  const eligible=getInventoryIssueRows().filter(row=>{
   if(!row||row.cancelledByJournalDeletion||row.cancelledByJournalUnpost||row.reversedByJournalId)return false;
   const warehouseCode=String(row.warehouseCode||"default"),itemCode=String(row.itemCode||""),stock=master.inventory&&master.inventory.balances&&master.inventory.balances[warehouseCode]&&master.inventory.balances[warehouseCode][itemCode]||{};
   return Boolean(itemCode&&Number(stock.quantity||0)>0.005);
  }).map(row=>String(row.id));
  setSelectedInventoryMovementIds(Array.from(new Set(eligible)));
 };
 const saveStockIssueBasketLines=()=>{
  const form=stockIssueModal;if(!form||busy)return;
  if(form.sourceSalesJournalId){setError("هذا الطلب مرتبط بقيد مبيعات ويجب إرساله للمراجعة من نفس النافذة.");return;}
  if(form.scope==="project"&&!form.projectCode){setError("اختر المشروع أو غيّر جهة الصرف إلى صرف داخلي.");return;}
  if(!form.lines.length){setError("أضف صنفًا واحدًا على الأقل قبل حفظ إذن الصرف.");return;}
  const stockError=stockIssueAvailabilityError(form);if(stockError){setError(stockError);return;}
  setStockIssueBasket(Object.assign({},form,{lines:form.lines.map(line=>Object.assign({},line))}));
  setStockIssueModal(null);
  setNotice("تمت إضافة "+form.lines.length+" بند إلى إذن الصرف الجاري. يمكنك اختيار أصناف أخرى من سجل حركة المخزون ثم حفظ الإذن والقيد.");
  setError("");
 };
 const clearStockIssueBasket=()=>{
  if(stockIssueBasket&&!window.confirm("إلغاء إذن الصرف الجاري وحذف الأصناف التي لم يتم حفظها؟"))return;
  setStockIssueBasket(null);setStockIssueFiles([]);setNotice("تم إلغاء إذن الصرف الجاري.");setError("");
 };
 const openStockIssueFromSalesJournal=async salesJournal=>{
  if(!salesJournal||salesJournal.type!=="journal")return;
  const customerSale=(salesJournal.lines||[]).some(line=>String(line.accountCode)==="1210"&&String(line.partyType||"")==="customer"&&n(line.debit)>0);
  const revenueSale=(salesJournal.lines||[]).some(line=>{const account=posting.find(item=>String(item.code)===String(line.accountCode));return account&&account.type==="revenue"&&n(line.credit)>0;});
  if(!customerSale||!revenueSale){setError("القيد لا يحتوي على عميل تحليلي وإيراد مبيعات؛ لا يمكن إنشاء قيد تكلفة له.");return;}
  if(salesJournal.relatedCogsJournalId){setError("تم إنشاء طلب تكلفة بضاعة مباعة مرتبط بهذا القيد بالفعل: "+salesJournal.relatedCogsJournalId);return;}
  const centerCode=(salesJournal.lines||[]).map(line=>String(line.projectCode||line.costCenterId||"")).find(Boolean)||"";
  const center=activeCenters.find(item=>String(item.code)===centerCode),project=projects.find(item=>String(item.code)===String(center&&(center.projectCode||center.code)||centerCode)),projectCode=String(project&&project.code||"");
  setStockIssueBasket(null);setStockIssueFiles([]);
  setStockIssueModal({
   scope:projectCode?"project":"internal",projectCode:projectCode||"",costCenterCode:projectCode||centerCode||"",sourceSalesJournalId:String(salesJournal.id),
   date:salesJournal.date||today(),description:"قيد تكلفة البضاعة المباعة المرتبط بقيد المبيعات "+String(salesJournal.number||salesJournal.id),
   reference:salesJournal.reference||salesJournal.number||salesJournal.id,expenseAccountCode:"5100",
   lines:[{itemCode:"",warehouseCode:"default",quantity:"1",unitCost:"",description:""}]
  });
  if(!projectCode&&centerCode)setNotice("مركز التكلفة "+centerCode+" غير مربوط حاليًا بمشروع في قائمة المشروعات؛ سيتم إنشاء قيد التكلفة كمصروف داخلي حتى يتم ربطه.");
 };
 const submitStockIssue=async(formOverride)=>{
  const form=formOverride&&Array.isArray(formOverride.lines)?formOverride:stockIssueModal;if(!form||!Array.isArray(form.lines)||busy)return;
  if(form.scope==="project"&&!form.projectCode){setError("اختر المشروع قبل حفظ أمر الصرف.");return;}
  if(!form.lines.length){setError("أضف صنفًا واحدًا على الأقل قبل حفظ أمر الصرف.");return;}
  const stockError=stockIssueAvailabilityError(form);if(stockError){setError(stockError);return;}
  const saveAsDraft=!form.sourceSalesJournalId,shouldOpenJournal=Boolean(saveAsDraft&&form.openJournalAfterCreate),filesToUpload=form.balanceAction?[]:stockIssueFiles.slice();
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"submitStockIssue",scope:form.scope,projectCode:form.projectCode,costCenterCode:form.costCenterCode||"",sourceSalesJournalId:form.sourceSalesJournalId||"",saveAsDraft,date:form.date,description:form.description,reference:form.reference,expenseAccountCode:form.expenseAccountCode,lines:form.lines});
   // Close the issue form as soon as the server confirms the save; do not wait for refreshes.
   setStockIssueModal(null);
   if(!form.balanceAction){setStockIssueBasket(null);setStockIssueFiles([]);}
   if(form.bulkMode)setSelectedInventoryMovementIds([]);
   if(form.sourceSalesJournalId)setSelected(old=>old&&String(old.id)===String(form.sourceSalesJournalId)?Object.assign({},old,{relatedCogsJournalId:result.id}):old);
   if(shouldOpenJournal){
    const savedJournal=result.item||(await api("?resource=document&id="+encodeURIComponent(result.id))).item;
    if(!savedJournal)throw new Error("تم حفظ إذن الصرف والقيد كمسودة برقم "+String(result.number||result.id)+"، لكن تعذر تحميل القيد. يمكنك فتحه من سجل الصرف المخزني.");
    openJournalModal(savedJournal);
    setNotice("تم حفظ إذن الصرف والقيد كمسودة رقم "+String(result.number||result.id)+" وفتح محرر قيد اليومية. عدّل القيد واحفظه ثم اضغط «ترحيل للمراجعة». لا يتغير رصيد المخزون قبل الاعتماد النهائي.");
   }else{
    setNotice((saveAsDraft?"تم حفظ إذن الصرف والقيد كمسودة برقم ":"تم إنشاء قيد تكلفة البضاعة المباعة المرتبط بقيد المبيعات برقم ")+result.id+" بقيمة "+fmt(result.totalValue)+(saveAsDraft?". راجع القيد من قسم الصرف المخزني ثم اضغط «ترحيل للمراجعة» عند الانتهاء.":". تم إرسال القيد للمراجعة."));
   }
   if(filesToUpload.length){
    const attachmentResult=await uploadJournalAttachments(filesToUpload,{id:result.id,type:"stockIssue",sourceType:"stockIssue",status:result.status||"draft"},{keepBusy:true,quiet:true});
    if(attachmentResult.failures.length)setError("تم حفظ إذن الصرف وفتح القيد، لكن تعذر رفع بعض المرفقات: "+attachmentResult.failures.join(" · "));
    else if(attachmentResult.uploaded)setNotice("تم حفظ إذن الصرف وفتح القيد وربط "+attachmentResult.uploaded+" مرفق بنجاح.");
   }
   // Keep the UI responsive: refresh inventory data in the background after opening the journal.
   void Promise.allSettled([refresh(),loadInventoryMovements()]);
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
const submitStockIssueDraft=async(issueId)=>{
  if(!issueId||busy)return;
  if(!window.confirm("ترحيل إذن الصرف "+issueId+" إلى المراجعة؟ لن يتغير رصيد المخزون إلا بعد اعتماد القيد."))return;
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"submitStockIssueDraft",id:issueId});
   setNotice("تم ترحيل إذن الصرف رقم "+(result.number||issueId)+" إلى المراجعة والاعتماد. لن يتغير رصيد المخزون قبل الاعتماد.");
   await refresh();await loadInventoryMovements();
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const editStockIssueJournal=async issueId=>{
  if(!issueId||busy)return;
  setBusy(true);setError("");
  try{
   const result=await api("?resource=document&id="+encodeURIComponent(issueId));
   if(!result||!result.item)throw new Error("تعذر تحميل قيد إذن الصرف.");
   if(result.item.status!=="draft")throw new Error("لا يمكن تعديل قيد الصرف بعد إرساله للمراجعة؛ استخدم شاشة المراجعة.");
   setStockIssueDetail(null);openJournalModal(result.item);
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const openStockIssueDetails=async issueId=>{
  if(!issueId)return;
  setBusy(true);setError("");
  try{const result=await api("?resource=document&id="+encodeURIComponent(issueId));if(!result||!result.item)throw new Error("تعذر تحميل بيان الصرف المخزني.");const detail=Object.assign({},result.item,result.sourceDetails?{sourceDetails:result.sourceDetails}:{});setStockIssueDetail(detail);void loadStatementAttachments([detail]);}
  catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const deleteInventoryMovement=async movement=>{
  if(!movement||busy)return;
  if(!window.confirm("تأكيد حذف حركة المخزون للصنف "+movement.itemCode+" في المخزن "+(movement.warehouseCode||"default")+"؟ سيتم إعادة احتساب الرصيد، وإذا تغيرت قيمة حساب المخزون فسيُنشأ قيد تسوية للمراجعة."))return;
  await submitInventoryChange({mode:"deleteMovement",movementId:movement.id,itemCode:movement.itemCode,warehouseCode:movement.warehouseCode||"default"});
 };
 const clearInventoryBalance=async(itemCode,warehouseCode)=>{
  if(!window.confirm("سيتم تصفير كمية وقيمة الصنف "+itemCode+" في المخزن "+warehouseCode+". إذا تغيرت قيمة حساب المخزون فسيُنشأ قيد تسوية للمراجعة. هل تريد المتابعة؟"))return;
  await submitInventoryChange({mode:"setBalance",itemCode,warehouseCode,date:today(),quantity:"0",value:"0"});
 };
 const renderInventory=()=>{
  const viewMovementJournalIds=inventoryMovementModal&&inventoryMovementModal.mode==="viewMovement"?inventoryMovementJournalIds(inventoryMovementModal.movement||inventoryMovementModal):[];
  const reconciliationIssueLabels={
   negative_stored_balance:"رصيد محفوظ سالب",
   chronological_movement_became_negative:"الحركات أدت إلى رصيد سالب",
   stored_balance_differs_from_active_movements:"رصيد الشاشة لا يطابق الحركات النشطة",
   stored_balance_has_no_active_movement:"رصيد دون حركة نشطة",
   linked_journal_missing:"القيد المرتبط غير موجود",
   movement_linked_to_unposted_journal:"الحركة مرتبطة بقيد غير مرحّل",
   movement_value_differs_from_account_1300:"قيمة الحركة لا تطابق حساب 1300"
  };
  const reconciliationItems=(inventoryReconciliation&&inventoryReconciliation.items||[]).filter(row=>row.issues&&row.issues.length).map((row,index)=>h("tr",{key:"inventory-recon-item-"+index,className:"border-t"},
   h("td",{className:"p-2 whitespace-nowrap"},row.itemCode),
   h("td",{className:"p-2 whitespace-nowrap"},row.warehouseCode),
   h("td",{className:"p-2 text-end"},fmt(row.storedQuantity)),
   h("td",{className:"p-2 text-end"},fmt(row.movementQuantity)),
   h("td",{className:"p-2 text-end"},fmt(row.quantityDifference)),
   h("td",{className:"p-2 text-end"},fmt(row.storedValue)),
   h("td",{className:"p-2 text-end"},fmt(row.movementValue)),
   h("td",{className:"p-2 text-end font-bold"},fmt(row.valueDifference)),
   h("td",{className:"p-2 text-xs"},(row.issues||[]).map(code=>reconciliationIssueLabels[code]||code).join("، ")),
   h("td",{className:"p-2 text-xs"},row.firstNegative?String(row.firstNegative.date||"")+" — "+String(row.firstNegative.movementId||""):"—")
  ));
  const reconciliationJournalRows=(inventoryReconciliation&&inventoryReconciliation.journalChecks||[]).filter(row=>row.issues&&row.issues.length).map((row,index)=>h("tr",{key:"inventory-recon-journal-"+index,className:"border-t"},
   h("td",{className:"p-2"},row.journalNumber||row.journalId),
   h("td",{className:"p-2"},row.sourceType||"—"),
   h("td",{className:"p-2"},row.status||"—"),
   h("td",{className:"p-2 text-end"},fmt(row.movementValue)),
   h("td",{className:"p-2 text-end"},fmt(row.journal1300Net)),
   h("td",{className:"p-2 text-end font-bold"},fmt(row.difference)),
   h("td",{className:"p-2 text-xs"},(row.issues||[]).map(code=>reconciliationIssueLabels[code]||code).join("، ")),
   h("td",{className:"p-2 text-xs"},(row.itemCodes||[]).join("، ")),
   h("td",{className:"p-2 whitespace-nowrap"},row.canRepairUnpostedStockIssue
    ?button("استعادة أثر فك الترحيل",()=>void repairUnpostedStockIssueMovements(row.journalId),"muted",busy)
    :"—")
  ));
  const reconciliationUnlinkedRows=(inventoryReconciliation&&inventoryReconciliation.unlinkedMovements||[]).map((row,index)=>h("tr",{key:"inventory-recon-unlinked-"+index,className:"border-t"},
   h("td",{className:"p-2"},row.id),h("td",{className:"p-2"},row.itemCode),h("td",{className:"p-2"},row.warehouseCode),
   h("td",{className:"p-2"},row.date||"—"),h("td",{className:"p-2 text-end"},fmt(row.quantity)),h("td",{className:"p-2 text-end"},fmt(row.value))
  ));
  const reconciliationSnapshotRepairRows=(inventoryReconciliation&&inventoryReconciliation.stockSnapshotRepairs||[]).map((row,index)=>h("tr",{key:"inventory-recon-snapshot-repair-"+index,className:"border-t"},
   h("td",{className:"p-2"},row.journalNumber||row.journalId),
   h("td",{className:"p-2"},(row.items||[]).map(item=>item.itemCode).join("، ")),
   h("td",{className:"p-2 text-end"},fmt(row.cancelledSourceMovementCount)),
   h("td",{className:"p-2 text-end"},fmt(row.cancelledSourceValue)),
   h("td",{className:"p-2"},row.alreadyCorrected?"تمت المزامنة بالفعل":row.canRepair?"جاهز للمزامنة":"يحتاج مراجعة؛ لم يتم تعديل الرصيد"),
   h("td",{className:"p-2 whitespace-nowrap"},row.canRepair&&!row.alreadyCorrected
    ?button("مزامنة الأرصدة",()=>void repairUnpostedStockIssueSnapshotAfterSourceUnposts(row.journalId),"muted",busy)
    :"—")
  ));
  const reconciliationAdjustmentReversalRows=(inventoryReconciliation&&inventoryReconciliation.inventoryAdjustmentReversalRepairs||[]).map((row,index)=>h("tr",{key:"inventory-recon-adjustment-reversal-"+index,className:"border-t"},
   h("td",{className:"p-2 whitespace-nowrap"},row.itemCode),
   h("td",{className:"p-2"},row.warehouseCode),
   h("td",{className:"p-2 text-end"},fmt(row.value)),
   h("td",{className:"p-2"},row.originalJournalNumber||row.originalJournalId),
   h("td",{className:"p-2"},row.reversalJournalNumber||row.reversalJournalId),
   h("td",{className:"p-2 text-xs"},row.canRepair?"جاهز للمزامنة":(row.reason||"يحتاج مراجعة؛ لم يتم تعديل الرصيد")),
   h("td",{className:"p-2 whitespace-nowrap"},row.canRepair?button("مزامنة عكس القيد",()=>void repairReversedInventoryAdjustmentMovement(row.movementId),"muted",busy):"—")
  ));
  const reconciliationInactiveRows=(inventoryReconciliation&&inventoryReconciliation.items||[]).flatMap((item,itemIndex)=>(item.inactiveMovementDetails||[]).map((movement,index)=>h("tr",{key:"inventory-recon-inactive-"+itemIndex+"-"+index,className:"border-t"},
   h("td",{className:"p-2 whitespace-nowrap"},item.itemCode),h("td",{className:"p-2"},movement.movementId),
   h("td",{className:"p-2"},movement.date||"—"),h("td",{className:"p-2"},movement.direction+" · "+movement.cancellationReason),
   h("td",{className:"p-2 text-end"},fmt(movement.quantity)),h("td",{className:"p-2 text-end"},fmt(movement.value)),
   h("td",{className:"p-2"},h("div",{className:"font-medium"},movement.linkedJournalNumber||movement.linkedJournalId||"—"),
    h("div",{className:"text-xs text-slate-500"},movement.linkedJournalStatus||"—"),
    movement.unpostJournalId&&movement.unpostJournalId!==movement.movementJournalId?h("div",{className:"text-xs text-slate-500"},"مرجع فك الترحيل: "+movement.unpostJournalId):null),
   h("td",{className:"p-2"},h("div",{className:"font-medium"},movement.linkedInvoiceNumber||movement.linkedInvoiceId||"—"),
    h("div",{className:"text-xs text-slate-500"},"حالة الفاتورة: "+(movement.linkedInvoiceStatus||"—")),
    h("div",{className:"text-xs text-slate-500"},"القيد الحالي: "+(movement.currentInvoiceJournalNumber||"—")),
    movement.movementJournalId&&movement.currentInvoiceJournalId?h("div",{className:"text-xs"},movement.sameAsCurrentInvoiceJournal?"نفس القيد الحالي":"قيد تاريخي مختلف"):null)
  )));
  const reconciliationReport=inventoryReconciliation?h("div",{className:"space-y-3"},
   h("div",{className:"grid grid-cols-2 md:grid-cols-5 gap-2"},
    metric("قيمة الأرصدة المحفوظة",fmt(inventoryReconciliation.totals&&inventoryReconciliation.totals.storedValue)),
    metric("صافي الحركات النشطة",fmt(inventoryReconciliation.totals&&inventoryReconciliation.totals.activeMovementValue)),
    metric("صافي حساب 1300",fmt(inventoryReconciliation.totals&&inventoryReconciliation.totals.account1300Net)),
    metric("فرق الشاشة والحركات",fmt(inventoryReconciliation.totals&&inventoryReconciliation.totals.storedMinusMovements)),
    metric("فرق الشاشة والأستاذ",fmt(inventoryReconciliation.totals&&inventoryReconciliation.totals.storedMinusAccount1300))
   ),
   h("div",{className:"rounded-lg border p-3 text-xs text-slate-700"},
    "عدد الأصناف المفحوصة: "+String(inventoryReconciliation.counts&&inventoryReconciliation.counts.itemRows||0)+
    " · أرصدة سالبة: "+String(inventoryReconciliation.counts&&inventoryReconciliation.counts.negativeItemCount||0)+
    " · فروق الرصيد والحركات: "+String(inventoryReconciliation.counts&&inventoryReconciliation.counts.storedMovementMismatchCount||0)+
    " · فروق قيمة الحركات والقيود: "+String(inventoryReconciliation.counts&&inventoryReconciliation.counts.journalMismatchCount||0)+
    " · حركات مرتبطة بقيود غير مرحّلة: "+String(inventoryReconciliation.counts&&inventoryReconciliation.counts.unpostedJournalCount||0)+
    " · حركات دون ربط واضح: "+String(inventoryReconciliation.counts&&inventoryReconciliation.counts.unlinkedMovementCount||0)
   ),
   inventoryReconciliation.issues&&inventoryReconciliation.issues.length
    ?h("div",{className:"rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900"},...inventoryReconciliation.issues.map((row,index)=>h("div",{key:"inventory-recon-issue-"+index},row.label+" ("+row.count+")")))
    :h("div",{className:"rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900"},"لا توجد فروق جوهرية في إجمالي قيمة المخزون أو الحركات التي تم فحصها."),
   panel("فروق الأرصدة حسب الصنف والمخزن","القيمة المحفوظة في شاشة المخزن مقارنة بصافي الحركات النشطة، مع إظهار أول نقطة ظهر عندها رصيد سالب.",table(["الصنف","المخزن","كمية الشاشة","كمية الحركات","فرق الكمية","قيمة الشاشة","قيمة الحركات","فرق القيمة","الملاحظة","بداية المشكلة"],reconciliationItems.length?reconciliationItems:[h("tr",{key:"inventory-recon-items-empty"},h("td",{colSpan:10,className:"p-3 text-center text-slate-400"},"لا توجد فروق بين الأرصدة والحركات النشطة."))])),
   panel("مطابقة الحركات مع قيود الأستاذ","يقارن قيمة الحركات المرتبطة بصافي السطور على حساب 1300 في القيد المرتبط.",table(["رقم القيد","المصدر","الحالة","قيمة الحركة","صافي 1300","الفرق","الملاحظة","الأصناف","إجراء"],reconciliationJournalRows.length?reconciliationJournalRows:[h("tr",{key:"inventory-recon-journal-empty"},h("td",{colSpan:9,className:"p-3 text-center text-slate-400"},"لا توجد فروق في القيود المرتبطة بالحركات."))])),
   reconciliationUnlinkedRows.length?panel("حركات تحتاج إلى مراجعة الربط","حركات نشطة لم يظهر لها رقم قيد أو فاتورة مصدر واضحة.",table(["معرّف الحركة","الصنف","المخزن","التاريخ","الكمية","القيمة"],reconciliationUnlinkedRows)):null,
   reconciliationSnapshotRepairRows.length?panel("مزامنة لقطات الصرف بعد فك ترحيل قيود الإضافة","يعرض حركات الإضافة أو التسوية التي كانت موجودة عند حفظ لقطة أمر الصرف، ثم أُلغي مصدرها لاحقًا. تتم مقارنة الأرصدة الحالية بلقطة الصرف وأثر الصرف المعروف قبل أي تعديل؛ لا تتغير القيود أو حساب 1300.",table(["قيد الصرف","الأصناف","عدد الحركات الملغاة","قيمة الحركات الملغاة","الحالة","الإجراء"],reconciliationSnapshotRepairRows)):null,
   panel("فحص قيود عكس تسوية المخزون","يعرض أي حركة تسوية نشطة لها طلب عكس أو قيد عكسي مرتبط. لا يتاح زر المزامنة إلا بعد اجتياز التحقق من القيدين والحركة ورصيد الصنف؛ الحالات غير المؤهلة تعرض سبب منع الإصلاح بدل إخفاء القسم.",reconciliationAdjustmentReversalRows.length?table(["الصنف","المخزن","قيمة الحركة","قيد التسوية الأصلي","القيد العكسي","الحالة","الإجراء"],reconciliationAdjustmentReversalRows):h("div",{className:"rounded-lg border border-dashed p-3 text-xs text-slate-600"},"لم يرصد الفحص حاليًا حركة تسوية نشطة مرتبطة بطلب عكس يمكن تشخيصه. إذا استمر فرق المخزون، راجع صف الصنف في فروق الأرصدة ومطابقة الحركات مع قيود الأستاذ؛ قد يكون القيد مرتبطًا بسجل مختلف أو أن الحركة سُجلت كملغاة بالفعل.")),
   reconciliationInactiveRows.length?panel("الحركات الملغاة أو المفكوكة الترحيل","يعرض القيد التاريخي الذي أنشأ الحركة منفصلًا عن الفاتورة المصدر والقيد الحالي للفاتورة. حالة الفاتورة لا تعني أن القيد التاريخي ما زال موجودًا أو مرحّلًا. هذه البيانات للعرض فقط.",table(["الصنف","معرّف الحركة","التاريخ","نوع الحركة / سبب الإلغاء","الكمية","القيمة","القيد التاريخي وحالته","الفاتورة وقيدها الحالي"],reconciliationInactiveRows)):null
  ):h("div",{className:"rounded-lg border border-dashed p-3 text-xs text-slate-600"},"لم يتم تشغيل فحص المطابقة بعد. اضغط «تشغيل فحص المطابقة» لقراءة الأرصدة والحركات والقيود دون تعديلها.");
  const reconciliationPanel=panel("مطابقة المخزون مع الأستاذ","فحص قراءة فقط: يقارن رصيد كل صنف ومخزن بحركاته النشطة، ثم يقارن قيمة الحركات بالقيود المرحّلة على حساب المخزون 1300. لا يقوم الفحص بتعديل أي رصيد أو قيد.",h("div",{className:"space-y-3"},
   h("div",{className:"flex flex-wrap items-center gap-2"},button(inventoryReconciliationLoading?"جارٍ الفحص...":"تشغيل فحص المطابقة",()=>void loadInventoryReconciliation(),"primary",busy||inventoryReconciliationLoading),inventoryReconciliation?h("span",{className:"text-xs text-slate-500"},"آخر فحص: "+new Date(inventoryReconciliation.generatedAt||Date.now()).toLocaleString("ar-EG")):null),
   reconciliationReport
  ));
  const activeMovements=inventoryMovements.filter(item=>!item.cancelledByJournalDeletion&&!item.cancelledByJournalUnpost&&!item.reversedByJournalId);
  const inbound=activeMovements.filter(item=>item.kind==="purchase"||n(item.quantity)>0);
  const outbound=activeMovements.filter(item=>item.kind==="sale"||n(item.quantity)<0);
  const inboundQty=inbound.reduce((sum,item)=>sum+Math.abs(n(item.quantity)),0);
  const outboundQty=outbound.reduce((sum,item)=>sum+Math.abs(n(item.quantity)),0);
  const netValue=activeMovements.reduce((sum,item)=>sum+n(item.value),0);
  const itemNames=new Map(items.map(item=>[String(item.code),item.name]));
  const issueInventoryRows=getInventoryIssueRows();
  const movementRows=issueInventoryRows.map(item=>{
   const inactive=Boolean(item.cancelledByJournalDeletion||item.cancelledByJournalUnpost||item.reversedByJournalId);
   const stateLabel=item.balanceOnly?"رصيد قائم بدون سجل حركة":item.cancelledByJournalDeletion?"ملغي بحذف القيد":item.cancelledByJournalUnpost?"مفكوك الترحيل":item.reversedByJournalId?"معكوس":item.journalId?"مرتبط بقيد":"حركة غير مرتبطة بقيد";
   const movementStock=master.inventory&&master.inventory.balances&&master.inventory.balances[item.warehouseCode||"default"]&&master.inventory.balances[item.warehouseCode||"default"][item.itemCode]||{},movementAvailable=Number(movementStock.quantity||0),movementSelectable=!inactive&&movementAvailable>0.005;
   const movementItemName=itemNames.get(String(item.itemCode))||"صنف غير موجود بالدليل",movementJournalLinks=inventoryMovementJournalIds(item);
   return h("tr",{key:item.id,className:"border-t hover:bg-slate-50 align-middle "+(item.balanceOnly?"bg-amber-50":"")},
    h("td",{className:"px-2 py-1 text-center whitespace-nowrap"},h("input",{type:"checkbox",checked:selectedInventoryMovementIds.includes(String(item.id)),disabled:!canFinance("inventory","add")||!movementSelectable,onChange:event=>toggleInventoryMovementSelection(item.id,event.target.checked),"aria-label":"تحديد الصنف "+String(item.itemCode||"")})),
    h("td",{className:"px-2 py-1 text-xs whitespace-nowrap"},item.balanceOnly?"—":item.date||"—"),
    h("td",{className:"px-2 py-1 text-xs whitespace-nowrap"},item.balanceOnly?"رصيد بدون حركة مسجلة":item.openingBalance?"رصيد افتتاحي":item.kind==="purchase"?"إضافة / وارد":item.kind==="sale"?"صرف / صادر":item.kind==="saleReturn"?"مرتجع مبيعات":item.kind==="adjustment"?"تسوية يدوية":item.kind||"حركة"),
    h("td",{className:"px-2 py-1 text-xs whitespace-nowrap"},item.itemCode||"—"),
    h("td",{className:"px-2 py-1 text-xs"},h("span",{className:"block max-w-[150px] truncate",title:movementItemName},movementItemName)),
    h("td",{className:"px-2 py-1 text-xs whitespace-nowrap"},h("span",{className:"block max-w-[90px] truncate",title:String(item.warehouseCode||"—")},item.warehouseCode||"—")),
    h("td",{className:"px-2 py-1 text-xs text-end whitespace-nowrap"},fmt(item.quantity)),
    h("td",{className:"px-2 py-1 text-xs text-end whitespace-nowrap"},fmt(item.unitCost)),
    h("td",{className:"px-2 py-1 text-xs text-end font-bold whitespace-nowrap"},fmt(item.value)),
    h("td",{className:"px-2 py-1 text-xs"},h("span",{className:"block max-w-[110px] truncate",title:String(item.invoiceId||"—")},item.invoiceId||"—")),
    h("td",{className:"px-2 py-1 whitespace-nowrap"},item.stockIssueId?button("بيان الصرف",()=>void openStockIssueDetails(item.stockIssueId),"muted",busy,true):"—"),
    h("td",{className:"px-2 py-1 text-xs"},movementJournalLinks.length&&canOpenInventoryLinkedJournal()?h("div",{className:"flex flex-wrap gap-1"},...movementJournalLinks.map((journalId,index)=>button(index===0?"فتح القيد":"قيد مرتبط",()=>void openInventoryLinkedJournal(journalId),"muted",busy,true))):h("span",{className:"block max-w-[110px] truncate",title:String(item.journalId||"—")},item.journalId||"—")),
    h("td",{className:"px-2 py-1 text-xs"},h("span",{className:"block max-w-[100px] truncate "+(inactive?"text-slate-400":"text-slate-600"),title:stateLabel},stateLabel)),
    h("td",{className:"px-2 py-1 whitespace-nowrap"},h("div",{className:"flex flex-nowrap items-center gap-1 whitespace-nowrap"},
     canFinance("inventory","add")?button("صرف",()=>openStockIssueForm(item),"primary",busy||inactive||Number(master.inventory&&master.inventory.balances&&master.inventory.balances[item.warehouseCode||"default"]&&master.inventory.balances[item.warehouseCode||"default"][item.itemCode]&&master.inventory.balances[item.warehouseCode||"default"][item.itemCode].quantity||0)<=0,true):null,
     canFinance("inventory","edit")&&!item.balanceOnly?button("تعديل",()=>openInventoryMovementEditor(item),"muted",busy||inactive,true):null,
     canFinance("inventory","delete")&&!item.balanceOnly?button("حذف",()=>void deleteInventoryMovement(item),"danger",busy||(inactive&&!item.cancelledByJournalDeletion),true):null
    ))
   );
  });
  const balanceRows=[],balanceTree=master.inventory&&master.inventory.balances||{},itemByCode=new Map(items.map(item=>[String(item.code),item])),groupTotals=new Map();
  Object.entries(balanceTree).forEach(([warehouseCode,warehouseRows])=>Object.entries(warehouseRows||{}).forEach(([itemCode,stock])=>{
   if(!stock||Math.abs(n(stock.quantity))<0.005&&Math.abs(n(stock.value))<0.005)return;
   const item=itemByCode.get(String(itemCode))||{},groupName=item.groupCode||"بدون مجموعة",groupKey=groupName+"|"+warehouseCode;
   const summary=groupTotals.get(groupKey)||{group:groupName,warehouse:warehouseCode,quantity:0,value:0};
   summary.quantity+=n(stock.quantity);summary.value+=n(stock.value);groupTotals.set(groupKey,summary);
   balanceRows.push(h("tr",{key:warehouseCode+"|"+itemCode,className:"border-t"},
    h("td",{className:"p-2"},itemCode),
    h("td",{className:"p-2"},item.name||"صنف غير موجود بالدليل"),
    h("td",{className:"p-2"},groupName),
    h("td",{className:"p-2"},item.version||"—"),
    h("td",{className:"p-2"},item.unit||"—"),
    h("td",{className:"p-2"},warehouseCode),
    h("td",{className:"p-2 text-end"},fmt(stock.quantity)),
    h("td",{className:"p-2 text-end"},fmt(stock.averageCost)),
    h("td",{className:"p-2 text-end font-bold"},fmt(stock.value)),
    h("td",{className:"p-2"},h("div",{className:"flex flex-wrap gap-1"},
     canFinance("inventory","edit")?button("تعديل الرصيد",()=>openInventoryBalanceEditor(itemCode,warehouseCode,stock),"muted",busy):null,
     canFinance("inventory","add")?button("صرف / قيد يومية",()=>openStockIssueForm({itemCode,warehouseCode},{balanceAction:true,directJournal:true,scope:"internal",expenseAccountCode:"5100",openJournalAfterCreate:true,description:"صرف مخزني من الأرصدة الحالية"}),"primary",busy||Number(stock.quantity||0)<=0.005):null,
     canFinance("inventory","edit")?button("تصفير الرصيد",()=>void clearInventoryBalance(itemCode,warehouseCode),"danger",busy):null
    ))
   ));
  }));
  const groupRows=Array.from(groupTotals.values()).sort((a,b)=>String(a.group).localeCompare(String(b.group),"ar")||String(a.warehouse).localeCompare(String(b.warehouse))).map(group=>{
   const average=group.quantity>0?group.value/group.quantity:0;
   return h("tr",{key:group.group+"|"+group.warehouse,className:"border-t"},
    h("td",{className:"p-2"},group.group),h("td",{className:"p-2"},group.warehouse),
    h("td",{className:"p-2 text-end"},fmt(group.quantity)),h("td",{className:"p-2 text-end"},fmt(average)),
    h("td",{className:"p-2 text-end font-bold"},fmt(group.value))
   );
  });
  const projectOptions=projects.filter(project=>project&&project.code).map(project=>({value:String(project.code),label:String(project.name||project.projectName||project.code)}));
  const stockIssueModalStockError=stockIssueModal?stockIssueAvailabilityError(stockIssueModal):"";
  const stockIssueErrorItemCode=(()=>{const message=String(error||"");const match=message.match(/الصنف\s+([^\s،؛.]+)/);const code=String(match&&match[1]||"");return stockIssueModal&&code&&stockIssueModal.lines.some(line=>String(line.itemCode||"")===code)?code:"";})();
  const stockIssueCanSubmit=Boolean(stockIssueModal&&(stockIssueModal.sourceSalesJournalId?(canFinance("inventory","add")||canFinance("review","edit")):canFinance("inventory","add")));
  const issueModal=stockIssueModal?h("div",{className:"fixed inset-0 z-[190] flex items-center justify-center bg-slate-950/60 p-3",onClick:()=>setStockIssueModal(null)},
   h("section",{className:"w-full max-w-5xl max-h-[92vh] overflow-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3",onClick:event=>event.stopPropagation()},
    h("div",{className:"flex flex-wrap items-center justify-between gap-2"},h("h3",{className:"text-lg font-extrabold"},stockIssueModal.sourceSalesJournalId?"قيد تكلفة البضاعة المباعة — قيد "+stockIssueModal.sourceSalesJournalId:stockIssueModal.bulkMode?"صرف الأصناف المحددة — أمر صرف جماعي":"أمر صرف مخزني"),button("إغلاق",()=>setStockIssueModal(null),"muted")),
    error?h("div",{role:"alert",className:"rounded-lg border border-rose-400 bg-rose-100 p-3 text-xs font-bold text-rose-950 whitespace-pre-wrap"},stockIssueErrorItemCode?h("div",{className:"mb-2 flex flex-wrap items-center gap-2"},h("span",{className:"rounded-md bg-rose-700 px-2 py-1 text-white"},"كود الصنف: "+stockIssueErrorItemCode),h("span",{className:"font-semibold text-rose-800"},"تم تمييز السطر المتسبب في المشكلة باللون الأحمر."),button("الانتقال إلى الصنف",()=>{const index=stockIssueModal&&stockIssueModal.lines.findIndex(line=>String(line.itemCode||"")===stockIssueErrorItemCode);const target=index>=0?document.getElementById("stock-issue-line-"+index):null;if(target)target.scrollIntoView({behavior:"smooth",block:"center"});},"danger")):null,h("p",null,"تعذر حفظ إذن الصرف: "+error)):null,
    notice?h("p",{role:"status",className:"rounded-lg border border-sky-200 bg-sky-50 p-2 text-xs font-semibold text-sky-900"},notice):null,
    !stockIssueCanSubmit?h("p",{role:"alert",className:"rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs font-bold text-amber-900"},"لا تملك صلاحية الحفظ. يلزم تفعيل financial_inventory.add، أو financial_review.edit عند إنشاء قيد تكلفة مبيعات مرتبط.") :null,
    stockIssueModal.bulkMode?h("p",{className:"rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs font-semibold text-emerald-800"},"تم إدراج كامل الكمية المتاحة لكل صنف محدد في نموذج الصرف فقط. لم يُحفظ إذن الصرف أو قيد اليومية بعد. راجع الكميات وحدد جهة الصرف، ثم اضغط «حفظ الإذن وفتح قيد اليومية» أسفل النافذة."):null,
    stockIssueModal.bulkMode&&stockIssueModal.scope==="project"&&!stockIssueModal.projectCode?h("p",{className:"rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-800"},"اختر المشروع / مركز التكلفة أولًا، أو غيّر جهة الصرف إلى «صرف داخلي للشركة» حتى يمكن حفظ الإذن."):null,
    stockIssueModalStockError?h("p",{className:"rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs font-bold text-rose-800"},stockIssueModalStockError):null,
    stockIssueModal.sourceSalesJournalId?h("div",{className:"rounded-lg border border-indigo-200 bg-indigo-50 p-2 text-xs text-indigo-900"},"هذا الطلب مرتبط بقيد المبيعات "+stockIssueModal.sourceSalesJournalId+". يجب اعتماد قيد المبيعات أولًا، ثم اعتماد قيد تكلفة البضاعة المباعة لتحديث المخزون."):null,
    stockIssueModal.directJournal?h("p",{className:"rounded-lg border border-indigo-200 bg-indigo-50 p-2 text-xs font-bold text-indigo-900"},"سيُنشأ قيد قابل للتعديل: مدين 5100 تكلفة البضاعة المباعة، ودائن 1300 المخزون. لا يتغير رصيد المخزن قبل اعتماد القيد."):null,
    h("div",{className:"grid grid-cols-1 md:grid-cols-4 gap-2"},
     select("جهة الصرف",stockIssueModal.scope,value=>setStockIssueModal(old=>Object.assign({},old,{scope:value,projectCode:value==="project"?old.projectCode:"",costCenterCode:value==="project"?old.projectCode:old.costCenterCode||""})),[{value:"project",label:"صرف على مشروع"},{value:"internal",label:"صرف داخلي للشركة"}]),
     stockIssueModal.scope==="project"?select("المشروع / مركز التكلفة",stockIssueModal.projectCode,value=>setStockIssueModal(old=>Object.assign({},old,{projectCode:value,costCenterCode:value})),projectOptions):select("مركز التكلفة",stockIssueModal.costCenterCode||"",value=>setStockIssueModal(old=>Object.assign({},old,{costCenterCode:value})),[{value:"",label:"بدون مركز تكلفة"},...activeCenters.map(center=>({value:String(center.code||center.id),label:String(center.code||center.id)+" — "+String(center.name||"")}))]),
     field("التاريخ",stockIssueModal.date,value=>setStockIssueModal(old=>Object.assign({},old,{date:value})),"date"),
     stockIssueModal.scope==="internal"?select("حساب المصروف",stockIssueModal.expenseAccountCode,value=>setStockIssueModal(old=>Object.assign({},old,{expenseAccountCode:value})),posting.filter(account=>account.type==="expense"&&!account.isGroup&&account.active!==false).map(account=>({value:String(account.code),label:String(account.code)+" — "+account.name}))):h("div",{className:"rounded-lg bg-slate-50 p-2 text-xs text-slate-600"},"سيُحمّل الصرف على حساب تكلفة المبيعات 5100 ومركز تكلفة المشروع.")
    ),
    field("البيان",stockIssueModal.description,value=>setStockIssueModal(old=>Object.assign({},old,{description:value})),"text",{placeholder:"سبب الصرف / الغرض من الاستخدام"}),
    h("div",{className:"flex flex-wrap justify-between items-center gap-2"},h("b",{className:"text-sm"},"بنود الأصناف المنصرفة"),button("＋ إضافة صنف",()=>setStockIssueModal(old=>Object.assign({},old,{lines:old.lines.concat([{itemCode:"",warehouseCode:"default",quantity:"1",unitCost:"",description:""}])})),"muted")),
    h("div",{className:"overflow-x-auto rounded-lg border"},h("table",{className:"w-full min-w-[760px] text-xs"},h("thead",{className:"bg-slate-50"},h("tr",null,...["الصنف","المخزن","الكمية","تكلفة الوحدة","القيمة التقديرية","البيان",""].map(label=>h("th",{className:"p-2 text-start"},label)))),h("tbody",null,...stockIssueModal.lines.map((line,index)=>{
     const stock=master.inventory&&master.inventory.balances&&master.inventory.balances[line.warehouseCode||"default"]&&master.inventory.balances[line.warehouseCode||"default"][line.itemCode]||{},available=Number(stock.quantity||0),unitCost=line.unitCost===""?Number(stock.averageCost||0):Number(line.unitCost||0),value=Number(line.quantity||0)*unitCost;
     const warehouseOptions=[{value:"default",label:"المخزن الافتراضي"}].concat(rows(master.warehouses).filter(row=>row.active!==false).map(row=>({value:String(row.code),label:String(row.name||row.code)})));
     const rowHasStockError=Boolean(stockIssueErrorItemCode&&String(line.itemCode||"")===stockIssueErrorItemCode);
     return h("tr",{key:"stock-issue-line-"+index,id:"stock-issue-line-"+index,className:"border-t"+(rowHasStockError?" bg-rose-50 outline outline-2 outline-rose-400":"")},
      h("td",{className:"p-2 min-w-[190px]"},rowHasStockError?h("div",{className:"mb-1 inline-flex rounded-md border border-rose-500 bg-rose-100 px-2 py-1 text-[10px] font-extrabold text-rose-900"},"الصنف محل المشكلة: "+line.itemCode):null,select("",line.itemCode,value=>{const item=activeItems.find(x=>String(x.code)===String(value)),wh=item&&item.warehouseCode||line.warehouseCode||"default",bal=master.inventory&&master.inventory.balances&&master.inventory.balances[wh]&&master.inventory.balances[wh][value]||{};updateStockIssueLine(index,{itemCode:value,warehouseCode:wh,unitCost:String(Number(bal.averageCost||0)),description:item&&item.name||line.description});},[{value:"",label:"اختر الصنف"},...activeItems.map(item=>({value:String(item.code),label:String(item.code)+" — "+String(item.name||"")}))])),
      h("td",{className:"p-2"},select("",line.warehouseCode,value=>updateStockIssueLine(index,{warehouseCode:value}),warehouseOptions)),
      h("td",{className:"p-2"},
       h("div",{className:"text-[10px] font-bold text-emerald-700 mb-1"},"الكمية المتاحة بالمخزن: "+fmt(available)),
       field("",line.quantity,value=>updateStockIssueLine(index,{quantity:value}),"number",{min:"0",step:"0.001"}),
       (()=>{const otherQty=stockIssueModal.lines.reduce((sum,other,otherIndex)=>otherIndex!==index&&String(other.itemCode)===String(line.itemCode)&&String(other.warehouseCode||"default")===String(line.warehouseCode||"default")?sum+Number(other.quantity||0):sum,0),remaining=available-otherQty,exceeds=Number(line.quantity||0)>remaining+0.005;return exceeds?h("div",{className:"text-[10px] text-rose-700 font-bold"},"المتبقي لهذا البند بعد البنود الأخرى: "+fmt(Math.max(0,remaining))):null;})()
      ),
      h("td",{className:"p-2"},field("",line.unitCost,value=>updateStockIssueLine(index,{unitCost:value}),"number",{min:"0",step:"0.01"}),h("div",{className:"text-[10px] text-slate-500"},"متوسط المخزن: "+fmt(stock.averageCost||0))),
      h("td",{className:"p-2 text-end font-bold"},fmt(value)),
      h("td",{className:"p-2"},field("",line.description,value=>updateStockIssueLine(index,{description:value}),"text")),
      h("td",{className:"p-2"},button("حذف",()=>setStockIssueModal(old=>Object.assign({},old,{lines:old.lines.filter((_,i)=>i!==index)})),"danger"))
     );
    })))),
    field("مرجع / رقم المستند",stockIssueModal.reference,value=>setStockIssueModal(old=>Object.assign({},old,{reference:value})),"text"),
    stockIssueModal.directJournal?null:h("label",{className:"flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50 p-3 text-xs font-bold text-blue-800 cursor-pointer"},"＋ إرفاق مستندات الصرف",h("input",{type:"file",multiple:true,accept:"image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt",className:"hidden",onChange:event=>{setStockIssueFiles(Array.from(event.target.files||[]));event.target.value="";}}),stockIssueFiles.length?h("span",{className:"font-normal"},stockIssueFiles.map(file=>file.name).join("، ")):h("span",{className:"font-normal"},"لا توجد مرفقات محددة")),
    h("div",{className:"sticky bottom-0 z-20 -mx-4 -mb-4 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white/95 p-3 backdrop-blur"},button("إلغاء",()=>setStockIssueModal(null),"muted"),button(stockIssueModal.sourceSalesJournalId?"تأكيد وإرسال للمراجعة":stockIssueModal.bulkMode||stockIssueModal.directJournal?"حفظ الإذن وفتح قيد اليومية":"إضافة البنود إلى إذن الصرف",stockIssueModal.sourceSalesJournalId||stockIssueModal.bulkMode||stockIssueModal.directJournal?()=>void submitStockIssue(stockIssueModal.directJournal?Object.assign({},stockIssueModal,{openJournalAfterCreate:true}):undefined):saveStockIssueBasketLines,"primary",busy||!stockIssueModal.lines.length||Boolean(stockIssueModalStockError)||stockIssueModal.lines.some(line=>!line.itemCode||!(Number(line.quantity)>0))||(stockIssueModal.scope==="project"&&!stockIssueModal.projectCode)||!stockIssueCanSubmit))
   )
  ):null;

  const stockIssueRecords=documents.filter(item=>item&&(item.stockIssueChange||item.sourceType==="stockIssue"||item.type==="stock_issue")).slice().sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
  const stockIssueRows=stockIssueRecords.map(item=>{const change=item.stockIssueChange||{},isProject=change.scope==="project";return h("tr",{key:item.id,className:"border-t"},h("td",{className:"p-2 whitespace-nowrap"},item.date||"—"),h("td",{className:"p-2"},item.number||item.id||"—"),h("td",{className:"p-2"},isProject?"على مشروع":"داخلي للشركة"),h("td",{className:"p-2"},change.projectName||change.projectCode||change.costCenterCode||"—"),h("td",{className:"p-2"},item.description||change.description||"—"),h("td",{className:"p-2 text-end"},fmt(item.stockIssueTotal||item.total||item.balance&&item.balance.debit||0)),h("td",{className:"p-2"},item.number||item.id||"—"),h("td",{className:"p-2"},status(item.status)),h("td",{className:"p-2"},h("div",{className:"flex flex-wrap gap-1"},button("عرض التفاصيل",()=>void openStockIssueDetails(item.id),"muted",busy),item.status==="draft"?button("تعديل القيد",()=>void editStockIssueJournal(item.id),"muted",busy):button("فتح القيد",()=>void openStatementJournal(item.id),"muted",busy),item.status==="draft"?button("ترحيل للمراجعة",()=>void submitStockIssueDraft(item.id),"primary",busy):null)));});
  const stockIssueEmptyRows=[h("tr",{key:"empty-stock-issue-list"},h("td",{colSpan:9,className:"p-4 text-center text-slate-400"},"لا توجد أوامر صرف مخزني مسجلة."))];
  const stockIssueBasketRows=(stockIssueBasket&&stockIssueBasket.lines||[]).map((line,index)=>{const item=activeItems.find(row=>String(row.code)===String(line.itemCode)),stock=master.inventory&&master.inventory.balances&&master.inventory.balances[line.warehouseCode||"default"]&&master.inventory.balances[line.warehouseCode||"default"][line.itemCode]||{};return h("tr",{key:index,className:"border-t"},h("td",{className:"p-2"},line.itemCode||"—"),h("td",{className:"p-2"},item&&item.name||line.description||"—"),h("td",{className:"p-2"},line.warehouseCode||"—"),h("td",{className:"p-2 text-end"},fmt(line.quantity)),h("td",{className:"p-2 text-end"},fmt(line.unitCost===""?stock.averageCost:line.unitCost)),h("td",{className:"p-2 text-end font-bold"},fmt(Number(line.quantity||0)*Number(line.unitCost===""?stock.averageCost:line.unitCost||0))));});
  const stockIssueBasketPanel=stockIssueBasket?panel("إذن صرف قيد التجهيز","تم تجميع الأصناف المختارة من سجل حركة المخزون. لم يُحفظ الإذن على الخادم ولم يتغير رصيد المخزون بعد.",h("div",{className:"space-y-2"},h("div",{className:"flex flex-wrap justify-between items-center gap-2"},h("div",{className:"text-xs text-slate-600"},(stockIssueBasket.scope==="project"?"مشروع: "+(projects.find(project=>String(project.code)===String(stockIssueBasket.projectCode))?.name||stockIssueBasket.projectCode):"صرف داخلي")+(stockIssueBasket.costCenterCode?" — مركز التكلفة: "+stockIssueBasket.costCenterCode:"")+" — عدد البنود: "+stockIssueBasket.lines.length),h("div",{className:"flex flex-wrap gap-2"},button("متابعة / تعديل الأصناف",()=>openStockIssueForm(),"muted",busy),button("حفظ إذن الصرف والقيد",()=>void submitStockIssue(stockIssueBasket),"primary",busy||!stockIssueBasket.lines.length),button("إلغاء الإذن",clearStockIssueBasket,"danger",busy))),table(["كود الصنف","اسم الصنف","المخزن","الكمية","تكلفة الوحدة","القيمة التقديرية"],stockIssueBasketRows))):null;
  const stockIssuePanel=panel("الصرف المخزني","اختر «صرف» بجوار أي حركة لإضافة الصنف إلى إذن صرف واحد. بعد تجميع كل الأصناف احفظ الإذن والقيد، ثم راجع القيد وعدّله أو رحّله للمراجعة.",h("div",{className:"space-y-3"},stockIssueBasketPanel,h("div",{className:"flex flex-wrap items-center justify-between gap-2"},h("p",{className:"text-xs text-slate-500"},"لا يتغير رصيد المخزن إلا بعد اعتماد قيد الصرف."),button("＋ أمر صرف مخزني جديد",openStockIssueForm,"primary",!canFinance("inventory","add")||busy)),table(["التاريخ","رقم الأمر","جهة الصرف","المشروع / المركز","البيان","القيمة","رقم القيد","الحالة","الإجراء"],stockIssueRows.length?stockIssueRows:stockIssueEmptyRows)));
  const stockIssueDetailLines=stockIssueDetail&&stockIssueDetail.sourceDetails&&stockIssueDetail.sourceDetails.kind==="stockIssue"&&Array.isArray(stockIssueDetail.sourceDetails.lineAllocations)?stockIssueDetail.sourceDetails.lineAllocations:stockIssueDetail&&stockIssueDetail.stockIssueChange&&Array.isArray(stockIssueDetail.stockIssueChange.lines)?stockIssueDetail.stockIssueChange.lines:[];
  const stockIssueDetailRows=stockIssueDetailLines.map((line,index)=>{
   const sources=Array.isArray(line.supplierAllocations)?line.supplierAllocations:[];
   const sourceContent=sources.length?h("div",{className:"space-y-2"},...sources.map((source,sourceIndex)=>h("div",{key:String(source.sourcePurchaseInvoiceId||sourceIndex),className:"rounded-lg border p-2 space-y-1"},
    h("b",null,source.supplierName||source.supplierId||"مصدر غير محدد"),
    h("div",{className:"text-xs text-slate-500"},[source.supplierId,source.supplierTaxRegistrationNumber?"ضريبي: "+source.supplierTaxRegistrationNumber:"",source.supplierPhone].filter(Boolean).join(" · ")||"—"),
    h("div",{className:"text-xs"}, "فاتورة: "+(source.sourcePurchaseInvoiceNumber||source.sourcePurchaseInvoiceId||"غير مرتبطة")),
    h("div",{className:"text-xs"}, "قيد شراء: "+(source.sourcePurchaseJournalNumber||source.sourcePurchaseJournalId||"—")),
    h("div",{className:"text-xs text-slate-500"}, "الكمية: "+fmt(source.quantity)+" · تكلفة الشراء: "+fmt(source.unitCost)+" · نصيبها من قيمة الصرف: "+fmt(source.cost)),
    h("div",{className:"flex flex-wrap gap-1"},source.sourcePurchaseJournalId?button("فتح قيد الشراء",()=>void openStatementJournal(source.sourcePurchaseJournalId),"muted"):null,source.sourcePurchaseInvoiceId?button("فتح فاتورة المورد",()=>{setStockIssueDetail(null);setTab("review");void openReviewItem({id:source.sourcePurchaseInvoiceId});},"muted"):null)
   ))):"مصدر غير محدد في الحركات السابقة";
   return h("tr",{key:index,className:"border-t"},
    h("td",{className:"p-2"},line.itemCode||"—"),
    h("td",{className:"p-2"},line.itemName||line.description||"—"),
    h("td",{className:"p-2"},line.warehouseCode||"—"),
    h("td",{className:"p-2 text-end"},fmt(line.quantity)),
    h("td",{className:"p-2 text-end"},fmt(line.unitCost)),
    h("td",{className:"p-2 text-end font-bold"},fmt(line.value)),
    h("td",{className:"p-2 min-w-[230px]"},sourceContent)
   );
  });
  const stockIssueJournalRows=(stockIssueDetail&&Array.isArray(stockIssueDetail.lines)?stockIssueDetail.lines:[]).map((line,index)=>{
   const account=posting.find(row=>String(row.code)===String(line.accountCode));
   return h("tr",{key:"stock-issue-journal-"+index,className:"border-t"},
    h("td",{className:"p-2 whitespace-nowrap"},String(line.accountCode||"")+" — "+String(account&&account.name||"")),
    h("td",{className:"p-2 min-w-[180px]"},line.description||"—"),
    h("td",{className:"p-2"},line.costCenterId||line.projectCode||"—"),
    h("td",{className:"p-2 text-end"},fmt(line.debit)),
    h("td",{className:"p-2 text-end"},fmt(line.credit))
   );
  });
  const stockIssueDetailModal=stockIssueDetail?h("div",{className:"fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/60 p-3",onClick:()=>setStockIssueDetail(null)},
   h("section",{className:"w-full max-w-5xl max-h-[92vh] overflow-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3",onClick:event=>event.stopPropagation()},
    h("div",{className:"flex flex-wrap justify-between items-center gap-2"},
     h("h3",{className:"text-lg font-extrabold"},"بيان الصرف المخزني — "+(stockIssueDetail.number||stockIssueDetail.id)),
     button("إغلاق",()=>setStockIssueDetail(null),"muted")
    ),
    h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
     metric("التاريخ",stockIssueDetail.date||"—"),
     metric("الجهة",stockIssueDetail.stockIssueChange&&stockIssueDetail.stockIssueChange.scope==="project"?"مشروع":"داخلي"),
     metric("المشروع",stockIssueDetail.stockIssueChange&&(stockIssueDetail.stockIssueChange.projectName||stockIssueDetail.stockIssueChange.projectCode)||"—"),
     metric("قيمة الصرف",fmt(stockIssueDetail.stockIssueTotal||stockIssueDetail.balance&&stockIssueDetail.balance.debit||0))
    ),
    h("div",{className:"flex flex-wrap gap-2"},
     button(stockIssueDetail.status==="draft"?"تعديل قيد اليومية":"فتح قيد اليومية",()=>stockIssueDetail.status==="draft"?void editStockIssueJournal(stockIssueDetail.id):void openStatementJournal(stockIssueDetail.id),"primary"),
     stockIssueDetail.status==="draft"?button("ترحيل للمراجعة",()=>void submitStockIssueDraft(stockIssueDetail.id),"primary",busy):null,
     stockIssueDetail.stockIssueChange&&stockIssueDetail.stockIssueChange.sourceSalesJournalId?button("فتح قيد المبيعات",()=>void openStatementJournal(stockIssueDetail.stockIssueChange.sourceSalesJournalId),"muted"):null,
     journalAttachmentUploadControl(stockIssueDetail),
     statementAttachmentAction(stockIssueDetail)
    ),
    panel("قيد اليومية المرتبط بإذن الصرف","راجع سطور القيد والحسابات ومراكز التكلفة من نفس شاشة الإذن. يمكن تعديل القيد أو ترحيله للمراجعة من الأزرار أعلاه.",table(["الحساب","البيان","مركز التكلفة","مدين","دائن"],stockIssueJournalRows)),
    panel("الأصناف المنصرفة","تفاصيل الكميات والتكاليف ومصدر كل صنف من حركات الشراء الفعلية، مع بيانات المورد وفاتورة الشراء وقيدها.",table(["كود الصنف","الصنف","المخزن","الكمية","تكلفة الوحدة","القيمة","مصدر التوريد"],stockIssueDetailRows))
   )
  ):null;
  const modal=inventoryMovementModal?h("div",{className:"fixed inset-0 z-[180] flex items-center justify-center bg-slate-950/60 p-3",onClick:()=>setInventoryMovementModal(null)},
   h("section",{className:"w-full max-w-2xl rounded-2xl bg-white p-4 md:p-5 shadow-2xl space-y-3",onClick:event=>event.stopPropagation()},
    h("div",{className:"flex flex-wrap items-center justify-between gap-3"},
     h("h3",{className:"text-lg font-extrabold"},inventoryMovementModal.mode==="viewMovement"?"تفاصيل حركة المخزن":inventoryMovementModal.mode==="setBalance"?"تعديل رصيد المخزون":"تعديل حركة المخزون"),
     button("إغلاق",()=>setInventoryMovementModal(null),"muted")
    ),
    h("div",{className:"grid grid-cols-1 md:grid-cols-2 gap-3"},
     field("كود الصنف",inventoryMovementModal.itemCode,()=>{},"text",{disabled:true}),
     field("المخزن",inventoryMovementModal.warehouseCode,()=>{},"text",{disabled:true}),
     inventoryMovementModal.mode==="setBalance"?null:field("تاريخ الحركة",inventoryMovementModal.date,value=>setInventoryMovementModal(old=>Object.assign({},old,{date:value})),"date",inventoryMovementModal.mode==="viewMovement"?{disabled:true}:{}),
     inventoryMovementModal.mode==="viewMovement"?field("نوع الحركة",inventoryMovementModal.openingBalance?"رصيد افتتاحي":inventoryMovementModal.kind==="purchase"?"إضافة / وارد":inventoryMovementModal.kind==="sale"?"صرف / صادر":inventoryMovementModal.kind==="saleReturn"?"مرتجع مبيعات":inventoryMovementModal.kind==="adjustment"?"تسوية يدوية":String(inventoryMovementModal.kind||"—"),()=>{},"text",{disabled:true}):select("نوع الحركة",inventoryMovementModal.kind,value=>setInventoryMovementModal(old=>Object.assign({},old,{kind:value})),[{value:"purchase",label:"إضافة / وارد"},{value:"sale",label:"صرف / صادر"}]),
     field(inventoryMovementModal.mode==="setBalance"?"الكمية النهائية":"الكمية",inventoryMovementModal.quantity,value=>setInventoryMovementModal(old=>Object.assign({},old,{quantity:value})),"number",inventoryMovementModal.mode==="viewMovement"?{disabled:true}:{min:"0"}),
     field(inventoryMovementModal.mode==="setBalance"?"القيمة النهائية":"إجمالي قيمة الحركة",inventoryMovementModal.value,value=>setInventoryMovementModal(old=>Object.assign({},old,{value:value})),"number",inventoryMovementModal.mode==="viewMovement"?{disabled:true}:{min:"0"})
    ),
    h("p",{className:"text-xs text-slate-500"},inventoryMovementModal.mode==="viewMovement"?"تفاصيل للعرض فقط؛ لن يتم تعديل الحركة من هذه النافذة.":"أدخل الرصيد النهائي المطلوب أو كمية وقيمة الحركة؛ لا يمكن تعديل حركة مرتبطة بقيد مرحّل مباشرة."),
    h("div",{className:"flex flex-wrap justify-end gap-2"},
     button("إغلاق",()=>setInventoryMovementModal(null),"muted"),
     inventoryMovementModal.mode==="viewMovement"?(viewMovementJournalIds.length&&canOpenInventoryLinkedJournal()?viewMovementJournalIds.map((journalId,index)=>button(index===0?"فتح القيد المرتبط":"فتح قيد مرتبط",()=>void openInventoryLinkedJournal(journalId),"primary",busy,true)):h("span",{className:"text-xs text-slate-500 self-center"},"لا يوجد قيد مرتبط متاح للعرض.")):button(inventoryMovementModal.mode==="setBalance"?"حفظ تسوية الرصيد":"حفظ التعديل",()=>void submitInventoryChange(inventoryMovementModal),"primary",busy||!String(inventoryMovementModal.quantity||"").trim()||!String(inventoryMovementModal.value||"").trim())
    )
   )
  ):null;
  return h("div",{className:"space-y-4"},
   h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
    metric("عدد حركات المخزن",String(activeMovements.length)),metric("كمية الوارد",fmt(inboundQty)),metric("كمية الصادر",fmt(outboundQty)),metric("صافي قيمة الحركات",fmt(netValue))
   ),
   h("div",{className:"flex flex-wrap gap-2"},button("تحديث بيانات المخزن",loadInventoryMovements,"muted",busy)),
   reconciliationPanel,
   stockIssuePanel,
   panel("إجمالي المخزون حسب المجموعة والمخزن","ملخص كميات وقيم الأرصدة الفعلية لكل مجموعة ومخزن.",table(["المجموعة","المخزن","إجمالي الكمية","متوسط التكلفة","القيمة"],groupRows)),
   panel("سجل حركة المخزن","يعرض الحركات المسجلة، ويُظهر كذلك أي صنف له رصيد موجب دون حركة نشطة كسطر رصيد مستقل حتى يمكن صرفه. اختر صرف بجوار الصنف أو حدّد عدة أصناف؛ الكمية الافتراضية هي الرصيد المتاح ولا يسمح النظام بتجاوزها.",h("div",{className:"space-y-2"},
    h("div",{className:"flex flex-wrap items-center justify-between gap-2"},
     h("div",{className:"flex items-center gap-2 text-xs text-slate-600"},h("span",{className:"font-bold"},"التحديد"),h("span",null,"المحدد: "+selectedInventoryMovementIds.length+" بند")),
     h("div",{className:"flex flex-wrap gap-2"},
      button("تحديد الكل",selectAllInventoryMovements,"muted",busy||!canFinance("inventory","add")),
      button("إلغاء التحديد",()=>setSelectedInventoryMovementIds([]),"muted",busy||!selectedInventoryMovementIds.length),
      button("صرف المحدد",openStockIssueBulkForm,"primary",busy||!canFinance("inventory","add")||!selectedInventoryMovementIds.length)
     )
    ),
    table(["تحديد","التاريخ","نوع الحركة","كود الصنف","اسم الصنف","المخزن","الكمية","تكلفة الوحدة","القيمة","رقم الفاتورة","بيان الصرف","رقم القيد","الحالة","إجراء"],movementRows,undefined,{compact:true})
   )),
   panel("الأرصدة الحالية بالمخازن","تظهر كل الأرصدة حسب الصنف والمخزن، مع إمكانية تعديل أو تصفير الرصيد من نفس الشاشة.",table(["كود الصنف","الصنف","المجموعة","الإصدار","الوحدة","المخزن","الكمية","متوسط التكلفة","القيمة","تسوية"],balanceRows)),
   modal,stockIssueDetailModal,issueModal
  );
 };

 const masterPermissionModule=kind=>"financial_"+financeAreaForMaster(kind);
 const canMasterAction=(kind,action)=>canFinance(financeAreaForMaster(kind),action);
 const editMasterRecord=(kind,item)=>{
  if(!canMasterAction(kind,"edit"))return setError("ليس لديك صلاحية تعديل هذا النوع من البيانات.");
  openQuickAdd(kind,null,Object.assign({},item,{partyType:item.partyType||(kind==="parties"?(masterViewKind==="suppliers"?"vendor":"customer"):undefined)}),item.code||item.id||"");
 };
 const deleteMasterRecord=async(kind,item)=>{
  if(!canMasterAction(kind,"delete"))return setError("ليس لديك صلاحية حذف هذا النوع من البيانات.");
  if(!item||busy)return;
  const labels={chartOfAccounts:"الحساب",costCenters:"مركز التكلفة",items:"الصنف",itemGroups:"مجموعة الأصناف",warehouses:"المخزن",bankAccounts:"حساب البنك",taxCodes:"الكود الضريبي",parties:item.partyType==="vendor"?"المورد":"العميل"};
  if(!window.confirm("هل تريد حذف "+(labels[kind]||"السجل")+" "+(item.code||item.name||"")+"؟ إذا كان مرتبطًا بحركات أو أرصدة، سيوقف النظام استخدامه بدلًا من حذف تاريخه المحاسبي."))return;
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("", "POST",{action:"deleteMaster",kind,code:item.code||item.id});
   if(result.deactivated)setNotice("السجل مرتبط ببيانات سابقة؛ تم إيقاف استخدامه مع الاحتفاظ بالحركات والتقارير: "+(result.references||[]).join("، "));
   else setNotice("تم حذف السجل غير المستخدم بنجاح.");
   await refresh();
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const toggleMasterSelection=(code,checked)=>{
  const key=String(code||"");
  setSelectedMasterCodes(old=>checked?(old.includes(key)?old:old.concat([key])):old.filter(value=>value!==key));
 };
 const bulkDeleteMasterRecords=async(kind,records,partyType)=>{
  const codes=(records||[]).map(item=>String(item.code||item.id||"")).filter(Boolean);
  if(!codes.length)return;
  if(codes.length>50){setError("يمكن حذف 50 سجلًا كحد أقصى في العملية الواحدة. قسّم الاختيار إلى مجموعات أصغر.");return;}
  if(!window.confirm("تأكيد حذف "+codes.length+" سجل؟ السجلات المرتبطة بحركات أو مستندات لن تُحذف نهائيًا، وسيتم إيقافها مع الاحتفاظ بالتاريخ."))return;
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("","POST",{action:"deleteMasters",kind,codes,partyType});
   setSelectedMasterCodes([]);
   const messages=["اكتمل الحذف المتعدد: "+result.deleted+" حُذف نهائيًا، "+result.deactivated+" تم إيقافه لوجود ارتباطات."];
   if(result.notFound)messages.push(result.notFound+" سجل لم يعد موجودًا.");
   if(result.failed)messages.push(result.failed+" سجل تعذر حذفه.");
   const failedRows=(result.results||[]).filter(item=>item.status==="failed");
   if(failedRows.length)messages.push(failedRows.slice(0,3).map(item=>item.code+": "+item.error).join(" | "));
   setNotice(messages.join(" "));
   await refresh();
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const masterActions=(kind,item)=>{
  const protectedComputed=kind==="chartOfAccounts"&&item&&item.isComputed===true;
  return h("div",{className:"flex items-center gap-2 whitespace-nowrap"},
   canMasterAction(kind,"edit")&&!protectedComputed?button("تعديل",()=>editMasterRecord(kind,item),"muted",busy):null,
   canMasterAction(kind,"delete")&&!protectedComputed?button("حذف",()=>deleteMasterRecord(kind,item),"danger",busy):null
  );
 };

 const normalizeLegacyExcelHeader=value=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/[ة]/g,"ه").replace(/[ى]/g,"ي").replace(/[^a-z0-9\u0600-\u06FF]/g,"");
 const legacyExcelDateText=(value,XLSX)=>{
  if(value instanceof Date&&!Number.isNaN(value.getTime()))return value.getUTCFullYear()+"-"+String(value.getUTCMonth()+1).padStart(2,"0")+"-"+String(value.getUTCDate()).padStart(2,"0");
  if(typeof value==="number"&&Number.isFinite(value)){
   const parsed=XLSX&&XLSX.SSF&&XLSX.SSF.parse_date_code?XLSX.SSF.parse_date_code(value):null;
   if(parsed&&parsed.y&&parsed.m&&parsed.d)return String(parsed.y).padStart(4,"0")+"-"+String(parsed.m).padStart(2,"0")+"-"+String(parsed.d).padStart(2,"0");
  }
  const raw=String(value||"").trim();
  let match=raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if(match)return match[1]+"-"+match[2].padStart(2,"0")+"-"+match[3].padStart(2,"0");
  match=raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if(match)return match[3]+"-"+match[2].padStart(2,"0")+"-"+match[1].padStart(2,"0");
  return "";
 };
 const legacyExcelNumber=value=>{
  if(value===null||value===undefined||value==="")return 0;
  if(typeof value==="number")return Number.isFinite(value)?value:NaN;
  let raw=String(value).trim().replace(/[\s\u00a0]/g,"");
  if(!raw)return 0;
  if(raw.includes(",")&&!raw.includes("."))raw=raw.replace(",",".");
  else raw=raw.replace(/,/g,"");
  const number=Number(raw);
  return Number.isFinite(number)?number:NaN;
 };
 const legacyExcelPartyType=value=>{
  const raw=String(value||"").trim(),key=normalizeLegacyExcelHeader(raw);
  const aliases={
   customer:["customer","client","عميل","العميل","عملاء","العملاء"],
   vendor:["vendor","supplier","مورد","المورد","موردين","الموردين"],
   employeeCustody:["employeecustody","custody","عهدة","عهد","عهدةموظف","موظفعهدة"],
   employeeAdvance:["employeeadvance","advance","سلفة","سلف","سلفةموظف","موظفسلفة"],
   partnerCurrentAccount:["partnercurrentaccount","partner","شريك","الشريك","جاريشريك"],
   financingParty:["financingparty","financier","جهةتمويل","جهةالتمويل","ممون","ممول"],
   securityDepositParty:["securitydepositparty","جهةتأمينات","تأميناتمستردة","جهةالتأميناتالمستردة"]
  };
  for(const [type,values] of Object.entries(aliases))if(values.some(item=>key===normalizeLegacyExcelHeader(item)))return type;
  return ["customer","vendor","employeeCustody","employeeAdvance","partnerCurrentAccount","financingParty","securityDepositParty"].includes(raw)?raw:"";
 };
 const legacyExcelAccountType=value=>{
  const key=normalizeLegacyExcelHeader(value);
  const aliases={asset:["asset","assets","اصل","اصول"],liability:["liability","liabilities","التزام","التزامات","خصم","خصوم"],equity:["equity","حقوقملكية","حقوقالملكية"],revenue:["revenue","income","ايراد","ايرادات"],expense:["expense","expenses","مصروف","مصروفات"]};
  for(const [type,values] of Object.entries(aliases))if(values.some(item=>normalizeLegacyExcelHeader(item)===key))return type;
  return "";
 };
 const legacyExcelNature=value=>{
  const key=normalizeLegacyExcelHeader(value);
  if(["debit","مدين","مدينطبيعة"].includes(key))return "debit";
  if(["credit","دائن","دائنطبيعة"].includes(key))return "credit";
  return "";
 };
 const legacyExcelBoolean=value=>{
  const key=normalizeLegacyExcelHeader(value);
  return ["true","1","yes","y","نعم","تجميعي","مجموعة","group"].includes(key);
 };
 const legacyExcelDigest=value=>{
  const textValue=String(value||"");
  let first=2166136261,second=5381;
  for(let i=0;i<textValue.length;i++){
   const code=textValue.charCodeAt(i);
   first=Math.imul(first^code,16777619);
   second=Math.imul(second^code,2246822519);
  }
  return (first>>>0).toString(16).padStart(8,"0")+(second>>>0).toString(16).padStart(8,"0");
 };
 const legacyExcelHeaderMap=(matrix,required)=>{
  const aliases={
   journalNumber:["رقمالقيد","رقمالقيدالقديم","رقمالسند","journalnumber","entrynumber","vouchernumber","documentnumber"],
   date:["تاريخالقيد","تاريخ","التاريخ","journaldate","documentdate","date"],
   journalDescription:["وصفالقيد","شرحالقيد","journaldescription","journalmemo"],
   description:["البيان","الوصف","description","narration","memo"],
   reference:["المرجع","رقمالمرجع","reference","ref"],
   sourceLineNo:["رقمالسطر","مسلسل","line","lineno","linenumber","sourcelineno"],
   accountCode:["كودالحساب","رقمالحساب","accountcode","accountnumber","accountno"],
   accountName:["اسمالحساب","accountname","sourceaccountname"],
   debit:["مدين","المدين","debit","debitamount"],
   credit:["دائن","الدائن","credit","creditamount"],
   costCenterId:["كودمركزالتكلفة","مركزالتكلفة","costcenterid","costcentercode","costcenter"],
   projectCode:["كودالمشروع","المشروع","projectcode","project"],
   partyType:["نوعالطرفالتحليلي","نوعالتحليل","partytype","analytictype","subledgertype"],
   partyId:["كودالطرفالتحليلي","كودالطرف","الطرفالتحليلي","partyid","analyticcode","partycode"],
   partyName:["اسمالطرفالتحليلي","اسمالطرف","partyname","analyticname"],
   additionalDescription:["وصفاضافي","بياناضافي","additionaldescription","extradescription"],
   invoiceNumber:["رقمالفاتورة","invoice number","invoicenumber","invoiceno"],
   projectOrChequeRef:["مرجعالشيك","رقمالشيك","مرجعالشيكالمشروع","projectorchequeref","chequeno","checknumber"],
   endorsement:["التظهير","endorsement"],
   sourceDateOriginal:["تاريخالمصدرالاصلي","التاريخالاصلي","sourcedateoriginal","originaldate"],
   currency:["العملة","العمله","currency"],
   type:["نوعالحساب","نوع","accounttype","type"],
   nature:["طبيعةالحساب","الطبيعة","nature"],
   parentCode:["كودالحسابالاب","الحسابالاب","parentcode","parentaccountcode"],
   isGroup:["حسابتجميعي","تجميعي","isgroup","groupaccount"],
   subledgerType:["نوعالتحليل","التحليلالفرعي","subledgertype","analyticstype"]
  };
  const headerRowIndex=(matrix||[]).slice(0,30).findIndex(row=>{
   const names=(row||[]).map(normalizeLegacyExcelHeader);
   return required.every(field=>(aliases[field]||[]).some(alias=>names.includes(normalizeLegacyExcelHeader(alias))));
  });
  if(headerRowIndex<0)return null;
  const headers=(matrix[headerRowIndex]||[]).map(normalizeLegacyExcelHeader);
  const columns={};
  Object.entries(aliases).forEach(([field,values])=>{
   let index=headers.findIndex(name=>values.some(alias=>name===normalizeLegacyExcelHeader(alias)));
   if(index<0)index=headers.findIndex(name=>values.some(alias=>name&&name.includes(normalizeLegacyExcelHeader(alias))&&normalizeLegacyExcelHeader(alias).length>=5));
   columns[field]=index;
  });
  return {headerRowIndex,columns};
 };
 const legacyExcelBuildPackage=(workbook,fileName)=>{
  if(!workbook||!workbook.SheetNames||!workbook.SheetNames.length)throw new Error("ملف Excel لا يحتوي على أوراق عمل.");
  const XLSX=window.XLSX;
  const matrices=new Map(workbook.SheetNames.map(name=>[name,XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:"",raw:true,blankrows:false})]));
  let journalSheetName="",journalMatrix=[],journalHeader=null;
  for(const name of workbook.SheetNames){
   const matrix=matrices.get(name)||[];
   const header=legacyExcelHeaderMap(matrix,["journalNumber","date","accountCode","debit","credit"]);
   if(header){journalSheetName=name;journalMatrix=matrix;journalHeader=header;break;}
  }
  if(!journalHeader)throw new Error("لم أجد ورقة القيود. يجب أن تحتوي على رقم القيد والتاريخ وكود الحساب ومدين ودائن.");
  const accountCandidates=[];
  for(const name of workbook.SheetNames){
   if(name===journalSheetName)continue;
   const matrix=matrices.get(name)||[];
   const header=legacyExcelHeaderMap(matrix,["accountCode","accountName","type","nature"]);
   if(header)accountCandidates.push({name,matrix,header});
  }
  const accountSheet=accountCandidates.find(item=>normalizeLegacyExcelHeader(item.name).includes("دليلالحسابات")||normalizeLegacyExcelHeader(item.name).includes("chartofaccounts"))||accountCandidates[0]||null;
  const accountMasterRows=[];
  if(accountSheet){
   const c=accountSheet.header.columns;
   for(let i=accountSheet.header.headerRowIndex+1;i<accountSheet.matrix.length;i++){
    const row=accountSheet.matrix[i]||[];
    const get=key=>c[key]>=0?row[c[key]]:"";
    if(!String(get("accountCode")||"").trim()&&!String(get("accountName")||"").trim())continue;
    const code=String(get("accountCode")||"").trim(),name=String(get("accountName")||"").trim();
    const type=legacyExcelAccountType(get("type")),nature=legacyExcelNature(get("nature"));
    if(!code||!name)throw new Error("ورقة دليل الحسابات: الكود والاسم مطلوبان في صف Excel رقم "+(i+1)+".");
    if(!type||!nature)throw new Error("ورقة دليل الحسابات: نوع الحساب وطبيعته غير صحيحين للكود "+code+".");
    accountMasterRows.push({code,name,type,nature,parentCode:String(get("parentCode")||"").trim(),isGroup:legacyExcelBoolean(get("isGroup")),subledgerType:String(get("subledgerType")||"").trim()});
   }
  }
  if(accountMasterRows.length>500)throw new Error("ورقة دليل الحسابات تتجاوز 500 حساب في الملف الواحد.");
  const accountByName=new Map();
  accountMasterRows.filter(item=>!item.isGroup).forEach(item=>{
   const key=normalizeLegacyExcelHeader(item.name);
   if(!accountByName.has(key))accountByName.set(key,[]);
   accountByName.get(key).push(item.code);
  });
  const c=journalHeader.columns,groups=new Map(),sourceRows=[],lastHeader={journalNumber:"",date:"",description:"",reference:""};
  let totalDebit=0,totalCredit=0;
  for(let i=journalHeader.headerRowIndex+1;i<journalMatrix.length;i++){
   const row=journalMatrix[i]||[];
   const get=key=>c[key]>=0?row[c[key]]:"";
   if(!row.some(value=>String(value==null?"":value).trim()!==""))continue;
   const rawNumber=String(get("journalNumber")||"").trim();
   const rawDate=get("date");
   if(rawNumber&&rawNumber!==lastHeader.journalNumber){
    lastHeader.journalNumber=rawNumber;lastHeader.date="";lastHeader.description="";lastHeader.reference="";
   }
   if(rawDate!==""&&rawDate!==null&&rawDate!==undefined)lastHeader.date=legacyExcelDateText(rawDate,XLSX);
   if(get("journalDescription"))lastHeader.description=String(get("journalDescription")).trim();
   if(get("reference"))lastHeader.reference=String(get("reference")).trim();
   const journalNumber=rawNumber||lastHeader.journalNumber;
   const date=legacyExcelDateText(rawDate,XLSX)||lastHeader.date;
   if(!journalNumber)throw new Error("رقم القيد مفقود في صف Excel رقم "+(i+1)+".");
   if(!date)throw new Error("تاريخ القيد غير صحيح أو مفقود في صف Excel رقم "+(i+1)+".");
   const debit=legacyExcelNumber(get("debit")),credit=legacyExcelNumber(get("credit"));
   if(!Number.isFinite(debit)||!Number.isFinite(credit)||debit<0||credit<0)throw new Error("قيمة المدين أو الدائن غير صحيحة في صف Excel رقم "+(i+1)+".");
   const rawAccountCode=String(get("accountCode")||"").trim();
   const rawAccountName=String(get("accountName")||"").trim();
   let accountCode=rawAccountCode;
   if(!accountCode&&rawAccountName){
    const matches=accountByName.get(normalizeLegacyExcelHeader(rawAccountName))||[];
    if(matches.length===1)accountCode=matches[0];
   }
   if(!accountCode)throw new Error("كود الحساب مفقود أو لا يمكن تحديده من الاسم في صف Excel رقم "+(i+1)+".");
   const currency=String(get("currency")||"EGP").trim().toUpperCase();
   if(currency&&currency!=="EGP"&&!currency.includes("جنيه"))throw new Error("القيد "+journalNumber+" بعملة "+currency+"؛ استيراد الأرشيف الحالي يدعم الجنيه المصري فقط.");
   const partyType=legacyExcelPartyType(get("partyType")),partyId=String(get("partyId")||"").trim(),partyName=String(get("partyName")||"").trim();
   const line={
    accountCode,description:String(get("description")||get("journalDescription")||"").trim(),debit,credit,
    costCenterId:String(get("costCenterId")||"").trim(),projectCode:String(get("projectCode")||"").trim(),
    partyType,partyId,
    sourceLineNo:legacyExcelNumber(get("sourceLineNo"))>0?Math.floor(legacyExcelNumber(get("sourceLineNo"))):i+1,
    sourceAccountCode:rawAccountCode,sourceAccountName:rawAccountName,
    sourceAnalyticCode:partyId,sourceAnalyticName:partyName,
    sourceAdditionalDescription:String(get("additionalDescription")||"").trim(),
    sourceProjectOrChequeRef:String(get("projectOrChequeRef")||"").trim(),
    sourceInvoiceNumber:String(get("invoiceNumber")||"").trim(),
    sourceEndorsement:String(get("endorsement")||"").trim(),
    sourceDateOriginal:String(get("sourceDateOriginal")||rawDate||"").trim()
   };
   const groupKey=journalNumber+"|"+date+"|"+String(get("reference")||lastHeader.reference||"").trim();
   let group=groups.get(groupKey);
   if(!group){
    group={sourceJournalNumber:journalNumber,date,description:String(get("journalDescription")||lastHeader.description||get("description")||"").trim(),reference:String(get("reference")||lastHeader.reference||"").trim(),lines:[],firstRow:i+1,lastRow:i+1,needsCorrectionReasons:[],currency:"EGP"};
    groups.set(groupKey,group);
   }
   group.lines.push(line);group.lastRow=i+1;
   if((partyId&&!partyType)||(!partyId&&partyType))group.needsCorrectionReasons.push("بيانات الطرف التحليلي غير مكتملة في صف المصدر "+(i+1)+".");
   totalDebit+=debit;totalCredit+=credit;sourceRows.push({rowNumber:i+1,groupKey});
  }
  if(!groups.size)throw new Error("ورقة القيود لا تحتوي على سطور قابلة للاستيراد.");
  const digest=legacyExcelDigest(JSON.stringify(Array.from(matrices.entries())));
  const batchId="PEST_LEGACY_XLSX_"+digest.slice(0,16);
  const journals=[];
  let groupIndex=0;
  for(const [sourceKey,group] of groups.entries()){
   if(group.lines.length>450)throw new Error("القيد "+group.sourceJournalNumber+" يحتوي على "+group.lines.length+" سطرًا؛ الحد المدعوم في استيراد Excel هو 450 سطرًا للقيد الواحد.");
   if(group.lines.length<2)group.needsCorrectionReasons.push("القيد يحتوي على أقل من سطرين؛ راجع تفاصيل القيد قبل الاستيراد.");
   const debit=group.lines.reduce((sum,line)=>sum+line.debit,0),credit=group.lines.reduce((sum,line)=>sum+line.credit,0),difference=Math.round((debit-credit)*100)/100;
   if(Math.abs(difference)>0.01)group.needsCorrectionReasons.push("القيد غير متوازن في ملف Excel؛ الفرق بين المدين والدائن "+difference.toFixed(2)+".");
   groupIndex++;
   const groupDigest=legacyExcelDigest(sourceKey+"|"+groupIndex).slice(0,10);
   journals.push({
    id:"LEGACY_XLSX_"+digest.slice(0,10)+"_"+groupDigest,
    number:group.sourceJournalNumber,
    date:group.date,
    description:group.description,
    reference:group.reference||group.sourceJournalNumber,
    currency:group.currency,
    type:"journal",sourceType:"legacyImport",
    sourceJournalNumber:group.sourceJournalNumber,
    sourceLineCount:group.lines.length,
    sourceFirstExcelRow:group.firstRow,
    sourceLastExcelRow:group.lastRow,
    sourceGroupKey:sourceKey.slice(0,150),
    importBatchId:batchId,
    importSourceDigest:digest,
    sourceTotals:{debit,credit,difference},
    lines:group.lines,
    needsCorrectionReasons:Array.from(new Set(group.needsCorrectionReasons)),
    forceNeedsCorrection:group.needsCorrectionReasons.length>0
   });
  }
  const lineCount=journals.reduce((sum,item)=>sum+item.lines.length,0);
  return {
   packageVersion:"pest-legacy-journals-v1",currency:"EGP",batchId,
   masters:{chartGroups:accountMasterRows.filter(item=>item.isGroup),chartOfAccounts:accountMasterRows.filter(item=>!item.isGroup)},
   journals,
   sourceSummary:{
    lineCount,importGroups:journals.length,totalDebit,totalCredit,
    longGroups:journals.filter(item=>item.lines.length>100).map(item=>({sourceJournalNumber:item.sourceJournalNumber,lineCount:item.lines.length})),
    existingInvoiceOverlaps:0,
    missingCustomerAnalyticRows:journals.reduce((sum,item)=>sum+item.lines.filter(line=>line.partyType==="customer"&&!line.partyId).length,0)
   },
   sourceFileName:String(fileName||"archive.xlsx"),sourceRows
  };
 };
 const downloadLegacyImportTemplate=()=>{
  const XLSX=window.XLSX;
  if(!XLSX||!XLSX.utils||!XLSX.writeFile){setError("مكتبة Excel غير متاحة. حدّث الصفحة ثم أعد المحاولة.");return;}
  const workbook=XLSX.utils.book_new();
  const journalHeaders=["رقم القيد","تاريخ القيد","وصف القيد","المرجع","رقم السطر","كود الحساب","اسم الحساب المصدر","البيان","مدين","دائن","كود مركز التكلفة","كود المشروع","نوع الطرف التحليلي","كود الطرف التحليلي","اسم الطرف التحليلي","وصف إضافي","رقم الفاتورة","مرجع الشيك/المشروع","التظهير","تاريخ المصدر الأصلي","العملة"];
  const accountHeaders=["كود الحساب","اسم الحساب","نوع الحساب","طبيعة الحساب","كود الحساب الأب","حساب تجميعي","نوع التحليل الفرعي"];
  const instructions=[
   ["تعليمات رفع أرشيف القيود"],
   ["1","في ورقة القيود: كل سطر يمثل سطرًا محاسبيًا واحدًا، وتكرر رقم القيد وتاريخه في كل سطر أو اتركهما فارغين في السطور التالية لنفس القيد."],
   ["2","الأعمدة المطلوبة: رقم القيد، تاريخ القيد، كود الحساب، مدين، دائن. يجب أن يحتوي كل قيد على سطرين على الأقل."],
   ["3","استخدم كود الحساب المسجل في Pest Platform. يمكن رفع ورقة دليل الحسابات لإضافة الحسابات الناقصة قبل حفظ القيود."],
   ["4","ورقة دليل الحسابات اختيارية، لكن عند استخدامها يجب إدخال كود الحساب واسمه ونوعه وطبيعته؛ والحساب الأب يجب أن يكون مجموعة موجودة."],
   ["5","أنواع الحسابات: asset / liability / equity / revenue / expense. طبيعة الحساب: debit / credit."],
   ["6","نوع الطرف التحليلي: customer / vendor / employeeCustody / employeeAdvance / partnerCurrentAccount / financingParty / securityDepositParty."],
   ["7","المدين والدائن أرقام موجبة، والعملة المدعومة حاليًا EGP فقط."],
   ["8","بعد رفع الملف راجع الملخص ثم نفّذ الاستيراد؛ ستُحفظ القيود للمراجعة أو التصحيح ولن تُرحّل تلقائيًا."]
  ];
  const journalSheet=XLSX.utils.aoa_to_sheet([journalHeaders]);
  const accountSheet=XLSX.utils.aoa_to_sheet([accountHeaders]);
  const instructionsSheet=XLSX.utils.aoa_to_sheet(instructions);
  [journalSheet,accountSheet,instructionsSheet].forEach(sheet=>sheet["!views"]=[{RTL:true}]);
  journalSheet["!cols"]=journalHeaders.map((_,index)=>({wch:[18,15,30,20,12,16,25,34,16,16,20,18,22,22,26,30,20,24,18,20,12][index]}));
  accountSheet["!cols"]=[{wch:16},{wch:32},{wch:18},{wch:18},{wch:20},{wch:18},{wch:24}];
  instructionsSheet["!cols"]=[{wch:8},{wch:115}];
  XLSX.utils.book_append_sheet(workbook,journalSheet,"القيود");
  XLSX.utils.book_append_sheet(workbook,accountSheet,"دليل الحسابات");
  XLSX.utils.book_append_sheet(workbook,instructionsSheet,"تعليمات");
  XLSX.writeFile(workbook,"نموذج_استيراد_أرشيف_القيود.xlsx");
 };
 const readLegacyImportFile=async event=>{
  const file=event.target&&event.target.files&&event.target.files[0];
  if(!file)return;
  setBusy(true);setError("");setNotice("");setLegacyImportPackage(null);setLegacyImportFileName("");setLegacyImportProgress(null);
  try{
   const extension=String(file.name||"").split(".").pop().toLowerCase();
   let parsed;
   if(extension==="json"){
    parsed=JSON.parse(await file.text());
   }else if(["xlsx","xls"].includes(extension)){
    if(!window.XLSX)throw new Error("مكتبة Excel غير متاحة. حدّث الصفحة ثم أعد المحاولة.");
    const workbook=window.XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true});
    parsed=legacyExcelBuildPackage(workbook,file.name);
   }else throw new Error("ارفع ملف Excel بصيغة XLSX أو XLS أو حزمة JSON.");
   if(parsed.packageVersion!=="pest-legacy-journals-v1"||!Array.isArray(parsed.journals)||!parsed.masters||!parsed.sourceSummary)throw new Error("ملف الحزمة غير معروف أو غير مكتمل.");
   const lines=parsed.journals.reduce((sum,item)=>sum+(Array.isArray(item.lines)?item.lines.length:0),0);
   if(lines!==Number(parsed.sourceSummary.lineCount)||parsed.journals.length!==Number(parsed.sourceSummary.importGroups))throw new Error("إجمالي القيود أو السطور لا يطابق ملخص الحزمة.");
   if(parsed.currency!=="EGP")throw new Error("الحزمة يجب أن تكون بالجنيه المصري.");
   setLegacyImportPackage(parsed);setLegacyImportFileName(file.name||"Pest_Legacy_Import_Package");setLegacyImportProgress(null);setNotice("تمت قراءة الملف بنجاح. راجع ملخص القيود قبل تنفيذ الاستيراد.");
  }catch(error){
   setLegacyImportPackage(null);setLegacyImportFileName("");setError(error.message||String(error));
  }finally{setBusy(false);if(event.target)event.target.value="";}
 };
 const importLegacyArchive=async()=>{
  if(!currentUser||currentUser.role!=="admin"){setError("استيراد الأرشيف متاح لمدير النظام فقط.");return;}
  if(!legacyImportPackage||!Array.isArray(legacyImportPackage.journals)||!legacyImportPackage.journals.length){setError("اختر ملف حزمة الأرشيف الصحيح أولاً.");return;}
  if(!window.confirm("سيتم إنشاء الحسابات الناقصة ثم حفظ جميع قيود الأرشيف كمسودات أو قيود بانتظار المراجعة. لن يتم ترحيل أي قيد تلقائيًا. القيود المتداخلة مع الفواتير والملاحظات غير المحسومة ستظل بحاجة إلى تصحيح. هل تبدأ النقل؟"))return;
  const importBatchId=String(legacyImportPackage.batchId||"PEST-LEGACY-20261122-V1");
  setBusy(true);setError("");setNotice("");setLegacyImportProgress({phase:"masters",done:0,total:legacyImportPackage.journals.length,created:0,skipped:0,lines:0,pendingReview:0,needsCorrection:0});
  try{
   const live=await api("?resource=bootstrap"),liveChart=live.chartOfAccounts||{};
   const sameMaster=(current,expected)=>Boolean(current&&String(current.name||"")===String(expected.name||"")&&String(current.type||"")===String(expected.type||"")&&String(current.nature||"")===String(expected.nature||"")&&String(current.parentCode||"")===String(expected.parentCode||"")&&Boolean(current.isGroup)===Boolean(expected.isGroup)&&String(current.subledgerType||"")===String(expected.subledgerType||""));
   const importChartRows=async rows=>{
    if(!rows.length)return;
    await api("","POST",{action:"importMasters",kind:"chartOfAccounts",rows});
   };
   const missingGroups=(legacyImportPackage.masters.chartGroups||[]).filter(row=>{
    const current=liveChart[String(row.code)];
    if(current&&!sameMaster(current,row))throw new Error("الكود "+row.code+" موجود في البرنامج باسم أو طبيعة مختلفة؛ تم إيقاف الاستيراد لحماية الدليل.");
    return !current;
   });
   await importChartRows(missingGroups);
   const afterGroups=await api("?resource=bootstrap"),chartAfterGroups=afterGroups.chartOfAccounts||{};
   const missingAccounts=(legacyImportPackage.masters.chartOfAccounts||[]).filter(row=>{
    const current=chartAfterGroups[String(row.code)];
    if(current&&!sameMaster(current,row))throw new Error("الكود "+row.code+" مستخدم حاليًا بحساب مختلف؛ لم يتم استبداله.");
    const parent=row.parentCode&&chartAfterGroups[String(row.parentCode)];
    if(row.parentCode&&(!parent||!parent.isGroup))throw new Error("الحساب الأب "+row.parentCode+" غير موجود أو ليس تجميعيًا للكود "+row.code+".");
    return !current;
   });
   await importChartRows(missingAccounts);
   const verified=await api("?resource=bootstrap"),verifiedChart=verified.chartOfAccounts||{};
   const requiredCodes=new Set(legacyImportPackage.journals.flatMap(item=>(item.lines||[]).map(line=>String(line.accountCode||""))));
   const missingCodes=[...requiredCodes].filter(code=>!verifiedChart[code]||verifiedChart[code].isGroup||verifiedChart[code].active===false);
   if(missingCodes.length)throw new Error("توقف النقل قبل القيود: الحسابات التالية غير مهيأة أو غير قابلة للترحيل: "+missingCodes.join("، "));
   setLegacyImportProgress({phase:"journals",done:0,total:legacyImportPackage.journals.length,created:0,skipped:0,lines:0,pendingReview:0,needsCorrection:0});
   let done=0,created=0,skipped=0,lines=0,pendingReview=0,needsCorrection=0,batch=[];
   const flush=async()=>{
    if(!batch.length)return;
    const result=await api("","POST",{action:"bulkImportJournals",batchId:importBatchId,journals:batch});
    if(!result.success)throw new Error("لم تنجح دفعة من استيراد القيود.");
    created+=Number(result.created||0);skipped+=Number(result.skipped||0);lines+=Number(result.totalLines||0);
    pendingReview+=Number(result.pendingReview||0);needsCorrection+=Number(result.needsCorrection||0);
    done+=batch.length;
    setLegacyImportProgress({phase:"journals",done,total:legacyImportPackage.journals.length,created,skipped,lines,pendingReview,needsCorrection});
    batch=[];
   };
   for(const item of legacyImportPackage.journals){
    const itemLines=(item.lines||[]).length;
    if(batch.length>=4||batch.reduce((sum,record)=>sum+(record.lines||[]).length,0)+itemLines>450)await flush();
    if(itemLines>450)throw new Error("القيد "+(item.sourceJournalNumber||item.id)+" يتجاوز حد الدفعة؛ لم يتم تقسيم سطوره.");
    batch.push(item);
   }
   await flush();
   await refresh();
   setLegacyImportProgress({phase:"complete",done:legacyImportPackage.journals.length,total:legacyImportPackage.journals.length,created,skipped,lines,pendingReview,needsCorrection});
   setNotice("اكتمل استيراد الأرشيف: "+created+" قيد جديد، "+skipped+" قيد تم تجاوزه لأنه مستورد سابقًا، "+lines+" سطرًا. بانتظار المراجعة: "+pendingReview+"، ومسودات تحتاج تصحيحًا: "+needsCorrection+". لم يتم ترحيل أي قيد تلقائيًا.");
  }catch(error){
   setError(error.message||String(error));
   setLegacyImportProgress(previous=>previous?Object.assign({},previous,{phase:"error",message:error.message||String(error)}):{phase:"error",message:error.message||String(error)});
  }finally{setBusy(false);}
 };
 const renderLegacyImport=()=>{
  const summary=legacyImportPackage&&legacyImportPackage.sourceSummary||{};
  const imported=documents.filter(item=>item&&item.sourceType==="legacyImport");
  const corrections=imported.filter(item=>item.status==="needs_correction");
  const waiting=imported.filter(item=>item.status==="pending_review");
  const correctionRows=corrections.slice().sort((a,b)=>String(a.date||"").localeCompare(String(b.date||""))).map(item=>h("tr",{key:item.id,className:"border-t"},
   h("td",{className:"p-2 font-bold"},item.sourceJournalNumber||item.number||item.id),
   h("td",{className:"p-2"},item.date||"—"),
   h("td",{className:"p-2 text-end"},String((item.lines||[]).length)),
   h("td",{className:"p-2 text-rose-700 text-xs"},(item.errors||[]).concat(item.warnings||[]).concat(item.reviewReason?[item.reviewReason]:[]).slice(0,5).join(" · ")||"مراجعة مطلوبة"),
   h("td",{className:"p-2"},h("div",{className:"flex flex-wrap gap-1"},
    button("فتح واستكمال",()=>{setSelected(item);setTab("review");openJournalModal(item);},"muted",!canFinance("review","edit")),
    canFinance("journal","delete")?button("مسح القيد",()=>void deleteJournalDocument(item),"danger",busy):null
   ))
  ));
  return h("div",{className:"space-y-4"},
   panel("استيراد أرشيف القيود اليومية","ارفع ملف Excel يحتوي على ورقة القيود، ويمكن إرفاق ورقة دليل الحسابات لإضافة الحسابات الناقصة، أو ارفع حزمة JSON القديمة. تحفظ القيود للمراجعة فقط ولا تُرحّل تلقائيًا.",h("div",{className:"space-y-3"},
    h("div",{className:"rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"},"تنبيه سلامة: لا يتم استبدال حساب موجود إذا اختلف اسمه أو طبيعته، ولا يتم ربط التحليل بعميل أو موظف غير معروف. تكرار تشغيل الحزمة آمن؛ القيود المستوردة سابقًا سيتم تجاوزها بالمعرّف المرجعي نفسه."),
    h("div",{className:"flex flex-wrap items-end gap-3"},
     h("label",{className:"block text-sm font-bold"},"رفع ملف Excel أو حزمة JSON",h("input",{type:"file",accept:".xlsx,.xls,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/json",onChange:readLegacyImportFile,className:"block mt-1 w-full rounded-lg border p-2 font-normal bg-white"})),
     button("تنزيل نموذج Excel",downloadLegacyImportTemplate,"muted",busy),
     button("تنفيذ التكويد ورفع القيود",importLegacyArchive,"primary",busy||!legacyImportPackage||!currentUser||currentUser.role!=="admin"),
     button("تحديث السجلات المستوردة",()=>loadLegacyImportDocuments(),"muted",busy||legacyImportDocumentsLoading)
    ),
    legacyImportFileName?h("div",{className:"text-xs text-slate-500"},"الملف المحدد: "+legacyImportFileName):null,
    legacyImportPackage?h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-3"},
     metric("عدد السطور",String(summary.lineCount||0)),
     metric("مجموعات القيود",String(summary.importGroups||0)),
     metric("إجمالي المدين",moneyLabel(summary.totalDebit)),
     metric("إجمالي الدائن",moneyLabel(summary.totalCredit)),
     metric("حسابات جديدة",String((legacyImportPackage.masters.chartGroups||[]).length+(legacyImportPackage.masters.chartOfAccounts||[]).length)),
     metric("قيود طويلة محفوظة كاملة",(summary.longGroups||[]).map(item=>item.sourceJournalNumber+": "+item.lineCount).join(" · ")||"—"),
     metric("تداخلات الفواتير",String(summary.existingInvoiceOverlaps||0)),
     metric("أسطر تحليل عميل ناقصة",String(summary.missingCustomerAnalyticRows||0))
    ):h("div",{className:"rounded-lg border border-dashed p-5 text-sm text-slate-500"},"لم يتم اختيار حزمة استيراد بعد."),
    legacyImportProgress?panel("حالة عملية النقل","",h("div",{className:"space-y-2 text-sm"},
     h("div",{className:"font-bold"},({masters:"إنشاء الحسابات",journals:"نقل القيود",complete:"اكتملت عملية النقل",error:"توقفت العملية"}[legacyImportProgress.phase]||"جارٍ الفحص")),
     h("div",null,"المجموعات المعالجة: "+(legacyImportProgress.done||0)+" / "+(legacyImportProgress.total||0)),
     h("div",null,"القيود الجديدة: "+(legacyImportProgress.created||0)+" · المتجاوزة: "+(legacyImportProgress.skipped||0)+" · السطور: "+(legacyImportProgress.lines||0)),
     h("div",null,"بانتظار المراجعة: "+(legacyImportProgress.pendingReview||0)+" · تحتاج تصحيحًا: "+(legacyImportProgress.needsCorrection||0)),
     legacyImportProgress.message?h("p",{className:"text-rose-700"},legacyImportProgress.message):null
    )):null
   )),
   panel("القيود المستوردة التي تحتاج استكمالًا","افتح القيد لتصحيح الحساب أو الطرف التحليلي أو تأكيد الملاحظات. لا يظهر أثرها في الأستاذ والقوائم قبل الاعتماد.",h("div",{className:"space-y-2"},
    h("div",{className:"flex flex-wrap gap-3 text-sm font-bold"},
     h("span",null,"كل القيود المستوردة: "+(legacyImportDocumentsLoaded?imported.length:"جارٍ التحميل...")),
     h("span",{className:"text-amber-700"},"تحتاج تصحيحًا: "+(legacyImportDocumentsLoaded?corrections.length:"—")),
     h("span",{className:"text-indigo-700"},"بانتظار المراجعة: "+(legacyImportDocumentsLoaded?waiting.length:"—"))
    ),
    corrections.length?table(["رقم المصدر","التاريخ","عدد السطور","ملاحظات الفحص","إجراء"],correctionRows):h("div",{className:"rounded-lg border border-dashed p-4 text-center text-sm text-slate-500"},legacyImportDocumentsLoaded?"لا توجد قيود تحتاج تصحيحًا.":legacyImportDocumentsLoading?"جارٍ تحميل القيود المستوردة...":"تعذر تحميل السجلات المستوردة؛ اضغط تحديث لإعادة المحاولة.")
   ))
  );
 };
 const renderMasters=()=>{
  const config=masterImportConfig[masterImportKind];
  const preview=masterImportRows.slice(0,12);
  const importRows=preview.map((row,index)=>h("tr",{key:index,className:"border-t"},config.columns.map(key=>h("td",{key,className:"p-2"},String(row[key]==null?"":row[key])))));
  const importPanel=panel("استيراد البيانات والأكواد","اختر نوع السجل، نزّل النموذج، املأ البيانات ثم ارفع الملف. راجع المعاينة قبل تنفيذ الاستيراد.",h("div",{className:"space-y-3"},
   h("div",{className:"grid md:grid-cols-3 gap-3 items-end"},
    select("نوع البيانات",masterImportKind,v=>{setMasterImportKind(v);setMasterImportRows([]);setMasterImportName("");},Object.keys(masterImportConfig).map(key=>({value:key,label:masterImportConfig[key].label}))),
    button("تنزيل نموذج "+config.label,downloadMasterTemplate,"muted"),
    h("label",{className:"block text-sm font-bold text-slate-700"},"رفع ملف Excel أو CSV",h("input",{type:"file",accept:".xlsx,.xls,.csv",onChange:e=>parseMasterImport(e.target.files&&e.target.files[0]),className:"block mt-1 w-full rounded-lg border p-2 font-normal bg-white"}))
   ),
   masterImportName?h("p",{className:"text-xs text-slate-600"},"الملف: "+masterImportName):null,
   masterImportRows.length?panel("معاينة أول 12 صفًا","لن يتم الحفظ قبل الضغط على تنفيذ الاستيراد.",h("div",{className:"max-h-64 overflow-y-auto"},table(config.columns,importRows))):null,
   masterImportRows.length?h("div",{className:"flex flex-wrap items-center gap-3"},h("b",{className:"text-sm"},"عدد السجلات: "+masterImportRows.length),button("تنفيذ الاستيراد",submitMasterImport,"primary",busy),button("إلغاء الملف",()=>{setMasterImportRows([]);setMasterImportName("");},"muted")):null
  ));
  const allTabs=[["chartOfAccounts","دليل الحسابات"],["costCenters","مراكز التكلفة"],["employeeAdvances","أكواد السلف"],["employeeCustodies","أكواد العهد"],["customers","العملاء"],["suppliers","الموردون"],["financingParties","جهات التمويل"],["securityDepositParties","جهات التأمينات المستردة"],["items","الأصناف المخزنية"],["itemGroups","مجموعات الأصناف"],["warehouses","المخازن"],["bankAccounts","حسابات البنوك"],["taxCodes","الأكواد الضريبية"]];
  const tabs=allTabs.filter(([key])=>canFinance(financeMasterAreas[key]||"masters","view"));
  const activeMasterViewKind=tabs.some(([key])=>key===masterViewKind)?masterViewKind:(tabs[0]&&tabs[0][0]||"chartOfAccounts");
  const partyType=activeMasterViewKind==="suppliers"?"vendor":"customer";
  const partyList=activeMasterViewKind==="suppliers"?allVendors:allClients;
  const taxNo=p=>p.taxNumber||p.taxRegistrationNumber||p.registrationNumber||p.registrationNo||p.vatNumber||p.taxId||"—";
  const searchTerm=normalizeMatch(masterPartySearch);
  const matches=row=>!searchTerm||normalizeMatch([row.code,row.name,row.companyName,row.legalName,row.phone,row.mobile,row.currency,row.accountCode,row.accountNumber,row.bankAccount,row.bankName,row.iban,taxNo(row),row.type,row.parentCode,row._treePath,row.projectCode,row.taxType,row.itemType,row.groupCode,row.version].join(" ")).includes(searchTerm);
  const scroll=child=>h("div",{className:"max-h-[58vh] overflow-y-auto rounded-xl border bg-white"},child);
  let currentMasterItems=[];
  let visibleItems=[];
  const selectionCell=item=>h("td",{className:"p-2 text-center"},h("input",{type:"checkbox",checked:selectedMasterCodes.includes(String(item.code||item.id||"")),disabled:!canMasterAction(quickKind,"delete")||busy,onChange:event=>toggleMasterSelection(item.code||item.id,event.target.checked),"aria-label":"تحديد "+(item.code||item.id||"")}));
  let title="البيانات الأساسية";
  let headers=["الكود","الاسم","التفاصيل"];
  let visibleRows=[];
  let quickKind=activeMasterViewKind;
  let quickDefaults={};
  if(activeMasterViewKind==="customers"||activeMasterViewKind==="suppliers"){
   title=activeMasterViewKind==="suppliers"?"دليل الموردين":"دليل العملاء";
   headers=["تحديد","الكود","الاسم","الهاتف","رقم التسجيل الضريبي","البريد الإلكتروني","العنوان","الإجراءات"];
   currentMasterItems=partyList;
   visibleItems=currentMasterItems.filter(matches);
   visibleRows=visibleItems.map(p=>h("tr",{key:p.code||p.id,className:"border-t"},
    selectionCell(p),
    h("td",{className:"p-2 font-bold"},p.code||p.id),
    h("td",{className:"p-2"},partyName(p)),
    h("td",{className:"p-2"},p.phone||p.mobile||"—"),
    h("td",{className:"p-2"},taxNo(p)),
    h("td",{className:"p-2"},p.email||"—"),
    h("td",{className:"p-2"},p.address||"—"),
    h("td",{className:"p-2"},masterActions("parties",Object.assign({},p,{partyType:partyType})))
   ));
   quickKind="parties";
   quickDefaults={code:nextCode(partyType==="vendor"?"VND":"CUS",partyList),partyType};
  }else if(activeMasterViewKind==="financingParties"){
   title="دليل جهات التمويل";headers=["تحديد","الكود","اسم جهة التمويل","رقم التسجيل / المرجع","الحالة","الإجراءات"];
   currentMasterItems=registeredFinancingParties;visibleItems=currentMasterItems.filter(matches);
   visibleRows=visibleItems.map(x=>h("tr",{key:x.code||x.id,className:"border-t"},selectionCell(x),h("td",{className:"p-2 font-bold"},x.code||x.id),h("td",{className:"p-2"},partyName(x)),h("td",{className:"p-2"},x.reference||x.taxNumber||x.registrationNumber||"—"),h("td",{className:"p-2"},x.active===false?"موقوف":"نشط"),h("td",{className:"p-2"},masterActions("financingParties",x))));
   quickKind="financingParties";quickDefaults={code:nextCode("FIN",registeredFinancingParties)};
  }else if(activeMasterViewKind==="securityDepositParties"){
   title="دليل جهات التأمينات المستردة";headers=["تحديد","الكود","اسم الجهة","رقم مرجعي / تسجيل","الحالة","الإجراءات"];
   currentMasterItems=registeredSecurityDepositParties;visibleItems=currentMasterItems.filter(matches);
   visibleRows=visibleItems.map(x=>h("tr",{key:x.code||x.id,className:"border-t"},selectionCell(x),h("td",{className:"p-2 font-bold"},x.code||x.id),h("td",{className:"p-2"},partyName(x)),h("td",{className:"p-2"},x.reference||x.taxNumber||x.registrationNumber||"—"),h("td",{className:"p-2"},x.active===false?"موقوف":"نشط"),h("td",{className:"p-2"},masterActions("securityDepositParties",x))));
   quickKind="securityDepositParties";quickDefaults={code:nextCode("DEP",registeredSecurityDepositParties)};
  }else if(activeMasterViewKind==="items"){
   title="الأصناف المخزنية";
   headers=["تحديد","الكود","الاسم","التصنيف","المجموعة","الإصدار","الوحدة","المخزن","الإجراءات"];
   currentMasterItems=items;
   visibleItems=currentMasterItems.filter(matches);
   visibleRows=visibleItems.map(x=>h("tr",{key:x.code,className:"border-t"},
    selectionCell(x),
    h("td",{className:"p-2 font-bold"},x.code),h("td",{className:"p-2"},x.name),
    h("td",{className:"p-2"},({stock:"بضاعة",raw_material:"خامة",finished_good:"منتج تام",spare_part:"قطع غيار",consumable:"مستهلكات",office_supply:"مستلزمات مكتبية"}[x.itemType]||x.itemType||"—")),
    h("td",{className:"p-2"},x.groupCode||"—"),h("td",{className:"p-2"},x.version||"—"),h("td",{className:"p-2"},x.unit||"—"),h("td",{className:"p-2"},x.warehouseCode||"default"),h("td",{className:"p-2"},masterActions("items",x))
   ));
   quickKind="items";quickDefaults={code:nextCode("ITM",items),itemType:"stock"};
  }else if(activeMasterViewKind==="itemGroups"){
   title="مجموعات الأصناف";headers=["تحديد","الكود","اسم المجموعة","نوع المجموعة","الإجراءات"];
   currentMasterItems=rows(master.itemGroups);
   visibleItems=currentMasterItems.filter(matches);
   visibleRows=visibleItems.map(x=>h("tr",{key:x.code,className:"border-t"},
    selectionCell(x),
    h("td",{className:"p-2 font-bold"},x.code),h("td",{className:"p-2"},x.name),
    h("td",{className:"p-2"},({raw_material:"خامات",finished_good:"منتجات تامة",spare_part:"قطع غيار",consumable:"مستهلكات",office_supply:"مستلزمات مكتبية",packaging:"تعبئة وتغليف",other:"أخرى"}[x.groupType]||x.groupType||"—")),h("td",{className:"p-2"},masterActions("itemGroups",x))
   ));
   quickKind="itemGroups";quickDefaults={code:nextCode("GRP",rows(master.itemGroups)),groupType:"other"};
  }else{
   const data=activeMasterViewKind==="chartOfAccounts"?accounts:activeMasterViewKind==="costCenters"?centers:rows(master[activeMasterViewKind]);
   const directoryData=activeMasterViewKind==="chartOfAccounts"?buildAccountDirectoryRows():data;
   currentMasterItems=data;
   visibleItems=directoryData.filter(matches);
   title=({chartOfAccounts:"دليل الحسابات",costCenters:"مراكز التكلفة",employeeAdvances:"دليل أكواد السلف",employeeCustodies:"دليل أكواد العهد",warehouses:"المخازن",bankAccounts:"حسابات البنوك",taxCodes:"الأكواد الضريبية"})[activeMasterViewKind]||"البيانات الأساسية";
   headers=activeMasterViewKind==="chartOfAccounts"
    ?["تحديد","كود الحساب","اسم الحساب","الحساب الأب","التسلسل الهرمي الكامل","نوع / طبيعة الحساب","الحالة","الإجراءات"]
    :["تحديد","الكود","الاسم","التفاصيل","الحالة","الإجراءات"];
   if(activeMasterViewKind==="employeeAdvances"||activeMasterViewKind==="employeeCustodies")headers=["تحديد","الكود","اسم الكود","الموظف المرتبط","الحالة","الإجراءات"];
   visibleRows=visibleItems.map(x=>{
    if(activeMasterViewKind==="chartOfAccounts"){
     const parent=accountLookup.get(String(x.parentCode||""));
     const depth=Math.min(8,Math.max(0,Number(x._treeDepth)||0));
     const accountType=({asset:"أصول",liability:"التزامات",equity:"حقوق ملكية",revenue:"إيرادات",expense:"مصروفات"}[x.type]||x.type||"");
     const nature=x.nature==="debit"?"مدين":x.nature==="credit"?"دائن":String(x.nature||"");
     return h("tr",{key:x.code,className:"border-t"},
      selectionCell(x),
      h("td",{className:"p-2 font-bold whitespace-nowrap"},x.code),
      h("td",{className:"p-2 min-w-[180px]"},h("div",{className:"flex items-center gap-2",style:{paddingInlineStart:(depth*16)+"px"}},h("span",{className:"text-slate-400 text-xs"},x.isGroup?"▸":"↳"),h("span",null,x.name||"—"))),
      h("td",{className:"p-2 whitespace-nowrap"},parent?String(parent.code)+" — "+String(parent.name||""):(x.parentCode||"—")),
      h("td",{className:"p-2 min-w-[260px] text-xs"},x._treePath||String(x.code)+" — "+String(x.name||"")),
      h("td",{className:"p-2 whitespace-nowrap"},(x.isGroup?"حساب تجميعي — لا يقبل الترحيل":accountType+" / "+nature)+(x.active===false?" — موقوف":"")),
      h("td",{className:"p-2"},x.active===false?"موقوف":"نشط"),
      h("td",{className:"p-2"},masterActions(activeMasterViewKind,x))
     );
    }
    const employeeRecord=(activeMasterViewKind==="employeeAdvances"||activeMasterViewKind==="employeeCustodies")?(userDirectory||[]).find(user=>String(user.uid)===String(x.employeeUid||"")):null;
    const details=activeMasterViewKind==="costCenters"?(x.projectCode||"—"):activeMasterViewKind==="taxCodes"?(x.taxType||"")+" / "+(x.rate||0)+"%":activeMasterViewKind==="bankAccounts"?String(x.accountCode||"1120")+" · "+String(x.currency||"EGP")+(x.accountNumber||x.bankAccount?" · "+String(x.accountNumber||x.bankAccount):"")+(x.isDefault?" · افتراضي للقيود":""):activeMasterViewKind==="employeeAdvances"||activeMasterViewKind==="employeeCustodies"?(employeeRecord&&(employeeRecord.fullName||employeeRecord.username||employeeRecord.email)||x.employeeName||(x.employeeUid?"—":"غير مربوط بمستخدم")):"—";
    return h("tr",{key:x.code,className:"border-t"},selectionCell(x),h("td",{className:"p-2 font-bold"},x.code),h("td",{className:"p-2"},x.name),h("td",{className:"p-2"},details),h("td",{className:"p-2"},x.active===false?"موقوف":"نشط"),h("td",{className:"p-2"},masterActions(activeMasterViewKind,x)));
   });
   const prefixes={chartOfAccounts:"ACC",costCenters:"CC",employeeAdvances:"ADV",employeeCustodies:"CST",warehouses:"WH",bankAccounts:"BANK",taxCodes:"TAX"};
   quickDefaults={code:nextCode(prefixes[activeMasterViewKind]||"NEW",data),...(activeMasterViewKind==="bankAccounts"?{accountCode:"1120",currency:"EGP"}:{})};
  }
  const addButton=button("＋ إضافة "+title.replace("دليل ",""),()=>openQuickAdd(quickKind,null,quickDefaults),"primary",!canMasterAction(quickKind,"add"));
  const selectedVisible=visibleItems.map(item=>String(item.code||item.id||"")).filter(code=>selectedMasterCodes.includes(code));
  const allVisibleSelected=visibleItems.length>0&&selectedVisible.length===visibleItems.length;
  const selectedRecords=currentMasterItems.filter(item=>selectedMasterCodes.includes(String(item.code||item.id||"")));
  const accountDirectorySummary=activeMasterViewKind==="chartOfAccounts"
   ?h("div",{className:"text-xs font-bold text-slate-600 rounded-lg border bg-slate-50 px-3 py-2"},"إجمالي الحسابات المسجلة: "+currentMasterItems.length+" — نتائج البحث: "+visibleItems.length+" — التجميعية: "+currentMasterItems.filter(item=>item&&item.isGroup).length+" — التفصيلية النشطة: "+currentMasterItems.filter(item=>item&&!item.isGroup&&item.active!==false).length)
   :null;
  const listToolbar=h("div",{className:"flex flex-wrap items-center gap-2"},
   addButton,
   field("بحث بالكود أو الاسم أو البيانات",masterPartySearch,setMasterPartySearch),
   accountDirectorySummary,
   activeMasterViewKind==="chartOfAccounts"?button("عرض كل الحسابات",()=>{setMasterPartySearch("");setScreenTableSearch("");setScreenAccountFilter("");setScreenCostCenterFilter("");},"muted",busy):null,
   h("label",{className:"inline-flex items-center gap-2 text-xs font-semibold rounded-lg border px-3 py-2 bg-white"},h("input",{type:"checkbox",checked:allVisibleSelected,disabled:!visibleItems.length||!canMasterAction(quickKind,"delete")||busy,onChange:event=>{
    const visibleCodes=visibleItems.map(item=>String(item.code||item.id||"")).filter(Boolean);
    setSelectedMasterCodes(old=>event.target.checked?Array.from(new Set(old.concat(visibleCodes))):old.filter(code=>!visibleCodes.includes(code)));
   }}),"تحديد كل الظاهر"),
   canMasterAction(quickKind,"delete")?button("حذف المحدد ("+selectedRecords.length+")",()=>bulkDeleteMasterRecords(quickKind,selectedRecords,partyType),"danger",busy||!selectedRecords.length):null
  );
  const listPanel=panel(title,activeMasterViewKind==="chartOfAccounts"?"يعرض الدليل جميع الحسابات المسجلة في جميع المستويات، مع الحساب الأب والتسلسل الهرمي. الحساب التجميعي للتجميع فقط ولا يقبل الترحيل؛ الحساب التفصيلي النشط يظهر في اختيارات القيود.":"استخدم البحث لتحديد السجلات المطلوبة. الحذف المتعدد يحافظ على السجلات المرتبطة بالمستندات والحركات.",h("div",{className:"space-y-3"},
   listToolbar,
   scroll(table(headers,visibleRows))
  ));
  return h("div",{className:"space-y-3"},
   panel("دليل الأكواد والبيانات الأساسية","اختر نوع البيانات من القائمة لعرض الأكواد المرتبطة به مباشرة.",h("div",{className:"grid grid-cols-1 md:grid-cols-3 gap-2 items-end"},
    h("div",{className:"md:col-span-2"},select("نوع البيانات",activeMasterViewKind,value=>{setMasterViewKind(value);setMasterPartySearch("");setSelectedMasterCodes([]);},tabs.map(([key,label])=>({value:key,label})))),
    h("div",{className:"text-xs text-slate-500 pb-2"},"تظهر السجلات أسفل الاختيار مباشرة، ويمكنك الإضافة أو التعديل أو الحذف من القائمة نفسها.")
   )),
   listPanel,
   importPanel,
   activeMasterViewKind==="costCenters"?renderCostCenterAnalysis():null
  );
 };
 const loadTaxReport=async()=>{
  const from=String(taxPeriod.from||''),to=String(taxPeriod.to||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to){
   setTaxReportError('اختر تاريخ بداية ونهاية صحيحين، على ألا يسبق تاريخ البداية تاريخ النهاية.');
   return false;
  }
  setTaxReportLoading(true);setTaxReportError('');
  try{
   const startMonth=from.slice(0,7);
   const endMonth=to.slice(0,7);
   const [documentResult,journalResult,periodResult]=await Promise.all([
    api('?resource=documents'),
    api('?resource=journals').catch(()=>null),
    api('?resource=periods&from='+encodeURIComponent(startMonth)+'&to='+encodeURIComponent(endMonth)).catch(()=>null)
   ]);
   if(!journalResult&&!periodResult)throw new Error('تعذر تحميل القيود المرحلة لمطابقة الفواتير والضرائب. لم يتم عرض أرقام غير متحققة.');
   const monthBuckets=value=>Object.values(value||{}).flatMap(monthRows=>Object.values(monthRows||{}));
   const allJournals=[...rows(journalResult&&journalResult.items),...monthBuckets(periodResult&&periodResult.entries),...monthBuckets(periodResult&&periodResult.balanceEntries)];
   const uniqueJournals=new Map();
   allJournals.forEach((journal,index)=>{
    if(!journal||journal.status!=='posted')return;
    const id=String(journal.id||journal.number||('posted-'+index));
    uniqueJournals.set(id,Object.assign({},journal,{id:journal.id||id}));
   });
   setTaxReportDocuments(rows(documentResult&&documentResult.items));
   setTaxReportJournals(Array.from(uniqueJournals.values()));
   setTaxReportLoaded(true);
   return true;
  }catch(error){
   setTaxReportError(error&&error.message||String(error));
   setTaxReportLoaded(false);
   return false;
  }finally{setTaxReportLoading(false);}
 };
 React.useEffect(()=>{
  if(tab==='tax'&&canFinance('tax','view')&&!taxReportLoaded&&!taxReportLoading)void loadTaxReport();
 },[tab,currentUser&&currentUser.uid]);
 const renderTax=()=>{
  const inRange=value=>String(value||'')>=taxPeriod.from&&String(value||'')<=taxPeriod.to;
  const taxCodeRows=rows(master.taxCodes);
  const codeMap=new Map(taxCodeRows.map(item=>[String(item.code),item]));
  const taxTypeByAccount=new Map(taxCodeRows.filter(item=>item.accountCode&&String(item.taxType||'').trim()).map(item=>[String(item.accountCode),String(item.taxType).toLowerCase()]));
  const accountMap=new Map(accounts.map(item=>[String(item.code),item]));
  const documentById=new Map(taxReportDocuments.map(item=>[String(item.id||''),item]));
  const documentByJournal=new Map();
  taxReportDocuments.forEach(document=>{if(document&&document.journalId)documentByJournal.set(String(document.journalId),document);});
  const cleanTaxText=value=>String(value||'').toLowerCase().normalize('NFKD')
   .replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/[ةه]/g,'ه').replace(/ى/g,'ي')
   .replace(/[\s\-_.,،\/\\]+/g,'');
  const typeForLine=(journal,line)=>{
   const stored=String(line&&line.taxType||'').toLowerCase();
   const taxCode=codeMap.get(String(line&&line.taxCode||''));
   const configured=String(taxCode&&taxCode.taxType||'').toLowerCase();
   const accountCode=String(line&&line.accountCode||''),account=accountMap.get(accountCode),accountTaxType=taxTypeByAccount.get(accountCode);
   const configuredAccountType=String(account&&account.taxType||accountTaxType||'').toLowerCase();
   const accountName=cleanTaxText(account&&account.name||'');
   const description=cleanTaxText([line&&line.description,journal&&journal.description].filter(Boolean).join(' '));
   // VAT classification must follow the account currently used on the posted journal line.
   // Old taxType/taxCode metadata on an invoice line is not sufficient after its account is changed.
   if(accountCode==='1410')return 'vat_input';
   if(accountCode==='2110')return 'vat_output';
   if(['vat_input','vat_output'].includes(configuredAccountType))return configuredAccountType;
   if(accountName.includes('قيمهمضافه')||accountName.includes('valueaddedtax')||accountName.includes('vat')){
    if(account&&account.type==='asset')return 'vat_input';
    if(account&&account.type==='liability')return 'vat_output';
   }
   // Preserve the other tax types; the strict current-account check above is specific to VAT.
   if(['withholding','addition'].includes(stored))return stored;
   if(['withholding','addition'].includes(configured))return configured;
   const taxLabel=accountName+' '+description;
   if(/خصم.*اضاف|اضاف.*خصم|withholding.*addition|addition.*withholding/.test(taxLabel))return 'withholding_addition';
   if(accountCode==='2120'||/خصم|استقطاع|withholding|deductedatsource/.test(accountName)||/خصم|استقطاع|withholding|deductedatsource/.test(description)){
    if(/اضاف|addition/.test(taxLabel))return 'addition';
    return 'withholding';
   }
   if(/اضاف|addition/.test(taxLabel))return 'addition';
   // Include configured non-standard tax types in the report and export selector, but only when the tax code is linked to this posting account.
   if(configured&&taxCode&&(!taxCode.accountCode||String(taxCode.accountCode)===accountCode)&&!['vat_input','vat_output'].includes(configured))return configured;
   return '';
  };
  const journalDateValid=journal=>journal&&journal.status==='posted'&&/^\d{4}-\d{2}-\d{2}$/.test(String(journal.date||''));
  const journals=taxReportJournals.filter(journalDateValid);
  const journalsInPeriod=journals.filter(journal=>inRange(journal.date));
  const sourceDocument=journal=>documentById.get(String(journal.sourceId||''))||documentByJournal.get(String(journal.id||''))||null;
  const journalCategory=journal=>{
   const document=sourceDocument(journal);
   if(document&&(document.type==='invoice'||document.type==='creditNote'))return document.invoiceType==='purchase'?'purchase':'sales';
   const lines=Array.isArray(journal.lines)?journal.lines:[];
   if(lines.some(line=>String(line.partyType||'')==='vendor'||String(line.accountCode||'')==='281'))return 'purchase';
   if(lines.some(line=>String(line.partyType||'')==='customer'||String(line.accountCode||'')==='1210'))return 'sales';
   return 'independent';
  };
  const partyForJournal=journal=>{
   const document=sourceDocument(journal);
   if(document&&(document.partyName||document.partyId)){
    const party=(document.invoiceType==='purchase'?allVendors:allClients).find(item=>String(item.code||item.id)===String(document.partyId||''));
    return {name:document.partyName||party&&partyName(party)||'—',tax:document.partyTaxNumber||party&&partyTaxNumber(party)||'—'};
   }
   const lines=Array.isArray(journal.lines)?journal.lines:[];
   const line=lines.find(item=>['vendor','customer'].includes(String(item.partyType||''))&&item.partyId);
   if(!line)return {name:'—',tax:'—'};
   const records=line.partyType==='vendor'?allVendors:allClients;
   const party=records.find(item=>String(item.code||item.id)===String(line.partyId));
   return {name:party?partyName(party):String(line.partyId),tax:party?partyTaxNumber(party)||'—':'—'};
  };
  const taxRows=journalsInPeriod.flatMap(journal=>{
   const document=sourceDocument(journal),category=journalCategory(journal),party=partyForJournal(journal);
   return (Array.isArray(journal.lines)?journal.lines:[]).map((line,index)=>{
    const type=typeForLine(journal,line);
    const debit=n(line.debit),credit=n(line.credit);
    if(!type||Math.abs(debit)+Math.abs(credit)<0.005)return null;
    const account=accountMap.get(String(line.accountCode||''));
    const taxCode=String(line.taxCode||document&&document.taxCode||'');
    const taxCodeRecord=codeMap.get(taxCode);
    const isVat=type==='vat_input'||type==='vat_output';
    const isPayment=isVat&&type==='vat_output'&&debit>credit;
    const isRefund=isVat&&type==='vat_input'&&credit>debit;
    const detailText=String(line.description||journal.description||'');
    const baseSide=type==='vat_input'?'debit':'credit';
    const oppositeSide=baseSide==='debit'?'credit':'debit';
    const journalBaseAmount=Math.max(0,(Array.isArray(journal.lines)?journal.lines:[]).reduce((sum,candidate)=>{
     const candidateType=typeForLine(journal,candidate);
     if(candidateType==='vat_input'||candidateType==='vat_output')return sum;
     const candidateCode=String(candidate.accountCode||'');
     if(['vendor','customer'].includes(String(candidate.partyType||''))||['281','1210'].includes(candidateCode))return sum;
     return sum+n(candidate[baseSide])-n(candidate[oppositeSide]);
    },0));
    const isCreditNote=Boolean(document&&document.type==='creditNote');
    const documentTotals=document&&(document.type==='invoice'||isCreditNote)&&document.totals&&typeof document.totals==='object'?document.totals:null;
    const documentNet=documentTotals&&documentTotals.net!=null?n(documentTotals.net):document&&document.netTotal!=null?n(document.netTotal):null;
    const documentTotal=documentTotals&&documentTotals.total!=null?n(documentTotals.total):document&&document.total!=null?n(document.total):null;
    const netAmount=documentNet==null?journalBaseAmount:documentNet;
    const vatTotalAmount=isVat?Math.abs(debit-credit):0;
    const invoiceTotalAmount=documentTotal==null?netAmount+vatTotalAmount:documentTotal;
    return {
     journal,line,index,type,isVat,category,isCreditNote,creditNoteInvoiceType:isCreditNote?String(document.invoiceType||''):'' ,
     categoryLabel:isCreditNote?(category==='purchase'?'إشعار دائن مشتريات':'إشعار دائن مبيعات'):category==='purchase'?'مشتريات':category==='sales'?'مبيعات':'قيد يومية مستقل',
     side:account&&account.type==='asset'?'forUs':account&&account.type==='liability'?'againstUs':'unclassified',
     document,partyName:party.name,partyTax:party.tax,
     documentNumber:document&&(document.number||document.invoiceNumber)||journal.invoiceNumber||journal.documentNumber||journal.reference||'—',
     accountCode:String(line.accountCode||''),accountName:account&&account.name||'حساب غير معرف',
     taxCode,taxCodeName:taxCodeRecord&&taxCodeRecord.name||'—',
     debit,credit,amount:Math.abs(debit-credit),
     vatAmount:type==='vat_input'?debit-credit:credit-debit,
     netAmount,vatTotalAmount,invoiceTotalAmount,
     isPayment,isRefund,detailText
    };
   }).filter(Boolean);
  });
  const vatPurchaseRows=taxRows.filter(row=>row.type==='vat_input'&&!row.isRefund&&!row.isCreditNote);
  const vatPurchaseCreditNoteRows=taxRows.filter(row=>row.type==='vat_input'&&row.isCreditNote);
  const vatSalesRows=taxRows.filter(row=>row.type==='vat_output'&&!row.isPayment&&!row.isCreditNote);
  const vatSalesCreditNoteRows=taxRows.filter(row=>row.type==='vat_output'&&row.isCreditNote);
  const vatPaymentRows=taxRows.filter(row=>row.type==='vat_output'&&row.isPayment&&!row.isCreditNote);
  const vatRefundRows=taxRows.filter(row=>row.type==='vat_input'&&row.isRefund&&!row.isCreditNote);
  const withholdingRows=taxRows.filter(row=>row.type==='withholding');
  const additionRows=taxRows.filter(row=>row.type==='addition');
  const combinedRows=taxRows.filter(row=>row.type==='withholding_addition');
  const openingVat=journals.filter(journal=>String(journal.date||'')<taxPeriod.from).reduce((sum,journal)=>(journal.lines||[]).reduce((part,line)=>{
   const type=typeForLine(journal,line);
   return ['vat_input','vat_output'].includes(type)?part+n(line.credit)-n(line.debit):part;
  },sum),0);
  const salesVatInvoices=vatSalesRows.reduce((sum,row)=>sum+Math.max(0,row.vatAmount),0);
  const purchaseVatInvoices=vatPurchaseRows.reduce((sum,row)=>sum+Math.max(0,row.vatAmount),0);
  const salesCreditNoteVat=vatSalesCreditNoteRows.reduce((sum,row)=>sum+Math.abs(row.vatAmount),0);
  const purchaseCreditNoteVat=vatPurchaseCreditNoteRows.reduce((sum,row)=>sum+Math.abs(row.vatAmount),0);
  const salesVat=salesVatInvoices-salesCreditNoteVat;
  const purchaseVat=purchaseVatInvoices-purchaseCreditNoteVat;
  const vatPayments=vatPaymentRows.reduce((sum,row)=>sum+Math.max(0,row.debit-row.credit),0);
  const vatRefunds=vatRefundRows.reduce((sum,row)=>sum+Math.max(0,row.credit-row.debit),0);
  const vatNetDifference=salesVat-purchaseVat;
  const periodVatMovement=taxRows.filter(row=>row.isVat).reduce((sum,row)=>sum+row.credit-row.debit,0);
  const periodVatBase=salesVat-purchaseVat-vatPayments+vatRefunds;
  const periodVatAdjustments=periodVatMovement-periodVatBase;
  const closingVat=openingVat+periodVatMovement;
  const positionText=value=>Math.abs(value)<0.005?'لا يوجد رصيد':value>0?'مستحق علينا لمصلحة الضرائب':'رصيد لنا لدى مصلحة الضرائب';
  const positionValue=value=>fmt(Math.abs(value))+' جنيه — '+positionText(value);
  const taxHeaders=['التاريخ','رقم القيد','رقم الفاتورة / المستند','نوع الحركة','المورد / العميل','الرقم الضريبي','حساب الضريبة','كود الضريبة','مدين','دائن','صافي الحركة'];
  const vatHeaders=['التاريخ','رقم القيد','رقم الفاتورة / المستند','نوع الحركة','المورد / العميل','الرقم الضريبي','حساب الضريبة','كود الضريبة','الإجمالي قبل الضريبة','ضريبة القيمة المضافة','إجمالي الفاتورة'];
  const taxTableRows=list=>list.map((row,index)=>h('tr',{key:String(row.journal.id)+'-'+row.index+'-'+index,className:'border-t hover:bg-blue-50'},
   h('td',{className:'p-2 whitespace-nowrap'},row.journal.date||'—'),
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-bold',onClick:()=>void openStatementJournal(row.journal.id)},row.journal.number||row.journal.id)),
   h('td',{className:'p-2'},row.documentNumber),
   h('td',{className:'p-2'},row.categoryLabel),
   h('td',{className:'p-2'},row.partyName),
   h('td',{className:'p-2'},row.partyTax),
   h('td',{className:'p-2'},row.accountCode+' — '+row.accountName),
   h('td',{className:'p-2'},row.taxCode+(row.taxCodeName&&row.taxCodeName!=='—'?' — '+row.taxCodeName:'')),
   h('td',{className:'p-2 text-end'},fmt(row.debit)),
   h('td',{className:'p-2 text-end'},fmt(row.credit)),
   h('td',{className:'p-2 text-end font-bold'},fmt(row.isVat?row.vatAmount:row.amount))
  ));
  const groupVatRows=list=>{
   const grouped=new Map();
   list.forEach(row=>{
    const key=String(row.document&&row.document.id||row.journal.id);
    const existing=grouped.get(key);
    if(!existing){grouped.set(key,Object.assign({},row));return;}
    existing.vatAmount+=row.vatAmount;
    existing.debit+=row.debit;
    existing.credit+=row.credit;
   });
   return Array.from(grouped.values()).map(row=>Object.assign({},row,{vatTotalAmount:Math.abs(row.vatAmount)}));
  };
  const vatTableRows=list=>{
   const grouped=groupVatRows(list);
   const detail=grouped.map((row,index)=>h('tr',{key:String(row.document&&row.document.id||row.journal.id)+'-vat-'+index,className:'border-t hover:bg-blue-50'},
    h('td',{className:'p-2 whitespace-nowrap'},row.journal.date||'—'),
    h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-bold',onClick:()=>void openStatementJournal(row.journal.id)},row.journal.number||row.journal.id)),
    h('td',{className:'p-2'},row.documentNumber),
    h('td',{className:'p-2'},row.categoryLabel),
    h('td',{className:'p-2'},row.partyName),
    h('td',{className:'p-2'},row.partyTax),
    h('td',{className:'p-2'},row.accountCode+' — '+row.accountName),
    h('td',{className:'p-2'},row.taxCode+(row.taxCodeName&&row.taxCodeName!=='—'?' — '+row.taxCodeName:'')),
    h('td',{className:'p-2 text-end'},fmt(row.netAmount)),
    h('td',{className:'p-2 text-end font-bold'},fmt(row.vatTotalAmount)),
    h('td',{className:'p-2 text-end'},fmt(row.invoiceTotalAmount))
   ));
   const netTotal=grouped.reduce((sum,row)=>sum+row.netAmount,0);
   const vatTotal=grouped.reduce((sum,row)=>sum+row.vatTotalAmount,0);
   const invoiceTotal=grouped.reduce((sum,row)=>sum+row.invoiceTotalAmount,0);
   detail.push(h('tr',{key:'vat-total-row',className:'border-t-2 bg-slate-100 font-extrabold'},
    h('td',{className:'p-2',colSpan:8},'الإجمالي'),
    h('td',{className:'p-2 text-end'},fmt(netTotal)),
    h('td',{className:'p-2 text-end'},fmt(vatTotal)),
    h('td',{className:'p-2 text-end'},fmt(invoiceTotal))
   ));
   return detail;
  };
  const emptyVatRows=[h('tr',{key:'empty-vat'},h('td',{colSpan:vatHeaders.length,className:'p-4 text-center text-slate-400'},'لا توجد سطور ضريبة قيمة مضافة في الفترة المحددة.'))];
  const emptyRows=label=>[h('tr',{key:'empty-'+label},h('td',{colSpan:taxHeaders.length,className:'p-4 text-center text-slate-400'},label))];
  const summaryRows=[
   ['رصيد ضريبة القيمة المضافة أول الفترة',fmt(Math.abs(openingVat)),positionText(openingVat)],
   ['ضريبة المبيعات — المخرجات قبل الإشعارات الدائنة',fmt(salesVatInvoices),'إجمالي سطور فواتير المبيعات'],
   ['خصم إشعارات دائنة المبيعات',fmt(salesCreditNoteVat),'تخفض ضريبة المخرجات'],
   ['صافي ضريبة المبيعات — المخرجات',fmt(salesVat),'تزيد المستحق'],
   ['ضريبة المشتريات — المدخلات قبل الإشعارات الدائنة',fmt(purchaseVatInvoices),'إجمالي سطور فواتير المشتريات'],
   ['خصم إشعارات دائنة المشتريات',fmt(purchaseCreditNoteVat),'تخفض ضريبة المدخلات'],
   ['صافي ضريبة المشتريات — المدخلات',fmt(purchaseVat),'تخصم من المخرجات'],
   ['الفرق بين المخرجات والمدخلات',fmt(vatNetDifference),positionText(vatNetDifference)],
   ['سداد / تسوية حساب ضريبة المخرجات',fmt(vatPayments),'تخفض المستحق'],
   ['رد / تسوية حساب ضريبة المدخلات',fmt(vatRefunds),'تزيد الرصيد لنا'],
   ['تسويات ضريبية أخرى',fmt(Math.abs(periodVatAdjustments)),positionText(periodVatAdjustments)],
   ['صافي حركة VAT خلال الفترة',fmt(Math.abs(periodVatMovement)),positionText(periodVatMovement)],
   ['رصيد آخر الفترة بعد جميع القيود',fmt(Math.abs(closingVat)),positionText(closingVat)]
  ];
  const summaryTableRows=summaryRows.map((row,index)=>h('tr',{key:'vat-summary-'+index,className:index===summaryRows.length-1?'border-t bg-slate-100 font-extrabold':'border-t'},
   h('td',{className:'p-2'},row[0]),h('td',{className:'p-2 text-end'},row[1]),h('td',{className:'p-2'},row[2])));
  const paymentRows=taxTableRows(vatPaymentRows);
  const refundRows=taxTableRows(vatRefundRows);
  const sideName=side=>side==='forUs'?'لصالح الشركة — مدين':'مستحق على الشركة — دائن';
  const transactionName=category=>category==='purchase'?'مشتريات':category==='sales'?'مبيعات':'قيود يومية أخرى';
  const withTaxGroups=[];
  ['withholding','addition'].forEach(type=>{
   const name=type==='withholding'?'ضريبة الخصم':'ضريبة الإضافة';
   ['purchase','sales','independent'].forEach(category=>{
    ['forUs','againstUs'].forEach(side=>{
     const list=(type==='withholding'?withholdingRows:additionRows).filter(row=>row.category===category&&row.side===side);
     withTaxGroups.push(panel(name+' — '+transactionName(category)+' — '+sideName(side),'كل سطور '+name+' في القيود المرحلة، سواء كانت من فواتير أو قيود يومية مستقلة.',table(taxHeaders,list.length?taxTableRows(list):emptyRows('لا توجد حركات ضمن هذا التصنيف في الفترة المحددة.'),undefined,{hideDateFilter:true})));
    });
   });
  });
  const unclassifiedRows=withholdingRows.concat(additionRows).filter(row=>row.side==='unclassified');
  const taxCodeTable=rows(master.taxCodes).filter(item=>['vat_input','vat_output','withholding','addition'].includes(String(item.taxType||''))).map(item=>h('tr',{key:item.code,className:'border-t'},
   h('td',{className:'p-2'},item.code),h('td',{className:'p-2'},item.name),h('td',{className:'p-2'},item.taxType),h('td',{className:'p-2 text-end'},fmt(item.rate)+'%'),h('td',{className:'p-2'},item.accountCode||'—'),h('td',{className:'p-2'},item.effectiveFrom||'—')));
  const taxExportKnownTypes=new Set(['vat_input','vat_output','withholding','addition']);
  const extraTaxTypes=Array.from(new Set([...taxRows.map(row=>String(row.type||'')),...taxCodeRows.map(item=>String(item.taxType||'').toLowerCase())].filter(type=>type&&type!=='vat'&&!taxExportKnownTypes.has(type))));
  const extraTaxExportOptions=extraTaxTypes.map(type=>{
   const sample=taxRows.find(row=>row.type===type),codeRecord=taxCodeRows.find(item=>String(item.taxType||'').toLowerCase()===type&&(!sample||!item.accountCode||String(item.accountCode)===String(sample.accountCode)));
   const label=type==='withholding_addition'?'خصم وإضافة مجتمعان':(codeRecord&&codeRecord.name)||(sample&&sample.taxCodeName&&sample.taxCodeName!=='—'?sample.taxCodeName:sample&&sample.accountName)||type;
   return {value:'other:'+type,label:'ضرائب أخرى — '+label};
  });
  const taxExportOptions=[
   {value:'all',label:'تقرير شامل للضرائب'},
   {value:'vat_input',label:'ضرائب قيمة مضافة مدخلات'},
   {value:'vat_output',label:'ضرائب قيمة مضافة مخرجات'},
   {value:'vat_all',label:'ضرائب القيمة المضافة — مدخلات ومخرجات وسدادات وملخص'},
   {value:'withholding_sales',label:'ضرائب خصم وإضافة مبيعات'},
   {value:'withholding_purchase',label:'ضرائب خصم وإضافة مشتريات'},
   ...extraTaxExportOptions
  ];
  const exportTaxWorkbook=()=>{
   const Excel=window.XLSX;
   if(!Excel||!Excel.utils||!Excel.utils.book_new||!Excel.utils.aoa_to_sheet||!Excel.utils.book_append_sheet||!Excel.writeFile){setTaxReportError('مكتبة Excel غير متاحة. حدّث الصفحة ثم أعد المحاولة.');return;}
   try{
    const workbook=Excel.utils.book_new(),exportedAt=new Date();
    const rowsForExcel=list=>list.map(row=>[row.journal.date,row.journal.number||row.journal.id,row.documentNumber,row.categoryLabel,row.partyName,row.partyTax,row.accountCode+' — '+row.accountName,row.taxCode+(row.taxCodeName&&row.taxCodeName!=='—'?' — '+row.taxCodeName:''),row.debit,row.credit,row.isVat?row.vatAmount:row.amount]);
    const vatRowsForExcel=list=>groupVatRows(list).map(row=>[row.journal.date,row.journal.number||row.journal.id,row.documentNumber,row.categoryLabel,row.partyName,row.partyTax,row.accountCode+' — '+row.accountName,row.taxCode+(row.taxCodeName&&row.taxCodeName!=='—'?' — '+row.taxCodeName:''),Number(row.netAmount)||0,Number(row.vatTotalAmount)||0,Number(row.invoiceTotalAmount)||0]);
    const vatExcelTotalsRow=list=>{
     const grouped=groupVatRows(list);
     return ['الإجمالي','','','','','','','',grouped.reduce((sum,row)=>sum+row.netAmount,0),grouped.reduce((sum,row)=>sum+row.vatTotalAmount,0),grouped.reduce((sum,row)=>sum+row.invoiceTotalAmount,0)];
    };
    const summaryExcelRows=[
     ['ضريبة المبيعات — المخرجات قبل الإشعارات الدائنة',salesVatInvoices],
     ['خصم إشعارات دائنة المبيعات',salesCreditNoteVat],
     ['صافي ضريبة المبيعات — المخرجات',salesVat],
     ['ضريبة المشتريات — المدخلات قبل الإشعارات الدائنة',purchaseVatInvoices],
     ['خصم إشعارات دائنة المشتريات',purchaseCreditNoteVat],
     ['صافي ضريبة المشتريات — المدخلات',purchaseVat],
     ['الفرق بين المخرجات والمدخلات',vatNetDifference],
     ['إجمالي سداد / تسوية ضريبة المخرجات',vatPayments],
     ['إجمالي رد / تسوية ضريبة المدخلات',vatRefunds],
     ['رصيد ضريبة القيمة المضافة أول الفترة',openingVat],
     ['صافي حركة ضريبة القيمة المضافة خلال الفترة',periodVatMovement],
     ['رصيد ضريبة القيمة المضافة آخر الفترة',closingVat]
    ];
    const reportMeta=['الفترة',taxPeriod.from+' إلى '+taxPeriod.to,'تاريخ التصدير',exportedAt.toLocaleString('ar-EG-u-nu-latn')];
    const appendStyledTaxSheet=(requestedName,title,sections)=>{
     const sheetRows=[[title],reportMeta,[]],sectionTitleRows=new Set(),headerRows=new Set(),sectionMerges=[];
     let firstDetailHeader=-1;
     sections.forEach(section=>{
      if(!section)return;
      sheetRows.push([section.title]);
      sectionTitleRows.add(sheetRows.length-1);
      sheetRows.push(section.headers);
      const headerIndex=sheetRows.length-1;
      headerRows.add(headerIndex);
      if(firstDetailHeader<0&&section.headers.length!==2)firstDetailHeader=headerIndex;
      (section.rows||[]).forEach(row=>sheetRows.push(row));
      if(section.totalRow)sheetRows.push(section.totalRow);
      sheetRows.push([]);
     });
     const columnCount=Math.max(2,...sheetRows.map(row=>row.length)),lastColumn=columnCount-1;
     const sheet=Excel.utils.aoa_to_sheet(sheetRows);
     const cellAt=(row,column)=>Excel.utils.encode_cell({r:row,c:column});
     const styleRow=(row,style)=>{for(let column=0;column<columnCount;column++){const address=cellAt(row,column);if(sheet[address])sheet[address].s=style;}};
     const bottomBorder={style:'thin',color:{rgb:'D7E0EA'}};
     sectionTitleRows.forEach(rowIndex=>sectionMerges.push({s:{r:rowIndex,c:0},e:{r:rowIndex,c:lastColumn}}));
     styleRow(0,{fill:{patternType:'solid',fgColor:{rgb:'17365D'}},font:{name:'Arial',sz:16,bold:true,color:{rgb:'FFFFFF'}},alignment:{horizontal:'center',vertical:'center'}});
     styleRow(1,{fill:{patternType:'solid',fgColor:{rgb:'EAF0F6'}},font:{name:'Arial',sz:10,bold:true,color:{rgb:'475569'}},alignment:{horizontal:'right',vertical:'center',wrapText:true},border:{bottom:bottomBorder}});
     sectionTitleRows.forEach(rowIndex=>styleRow(rowIndex,{fill:{patternType:'solid',fgColor:{rgb:'EAF0F6'}},font:{name:'Arial',sz:11,bold:true,color:{rgb:'17365D'}},alignment:{horizontal:'right',vertical:'center'},border:{bottom:{style:'thin',color:{rgb:'A9BFD4'}}}}));
     let inTable=false,bodyStripe=0;
     for(let rowIndex=0;rowIndex<sheetRows.length;rowIndex++){
      const row=sheetRows[rowIndex]||[];
      if(rowIndex===0||rowIndex===1)continue;
      if(!row.length){inTable=false;bodyStripe=0;continue;}
      if(sectionTitleRows.has(rowIndex)){inTable=false;bodyStripe=0;continue;}
      if(headerRows.has(rowIndex)){
       styleRow(rowIndex,{fill:{patternType:'solid',fgColor:{rgb:'1F4E78'}},font:{name:'Arial',sz:10,bold:true,color:{rgb:'FFFFFF'}},alignment:{horizontal:'center',vertical:'center',wrapText:true},border:{bottom:{style:'medium',color:{rgb:'17365D'}}}});
       inTable=true;bodyStripe=0;continue;
      }
      if(String(row[0]||'').trim()==='الإجمالي'){
       styleRow(rowIndex,{fill:{patternType:'solid',fgColor:{rgb:'DCE6F1'}},font:{name:'Arial',sz:10,bold:true,color:{rgb:'17365D'}},alignment:{horizontal:'right',vertical:'center'},border:{top:{style:'medium',color:{rgb:'1F4E78'}},bottom:bottomBorder}});
       inTable=false;continue;
      }
      if(inTable){styleRow(rowIndex,{font:{name:'Arial',sz:10,color:{rgb:'1F2937'}},fill:{patternType:'solid',fgColor:{rgb:bodyStripe%2===0?'F3F6FA':'FFFFFF'}},alignment:{horizontal:'right',vertical:'center',wrapText:true},border:{bottom:bottomBorder}});bodyStripe++;}
     }
     const amountFormat='#,##0.00;[Red]-#,##0.00;0.00';
     Object.keys(sheet).forEach(address=>{
      if(address.charAt(0)==='!')return;
      const cell=sheet[address];
      if(cell&&typeof cell.v==='number'&&Number.isFinite(cell.v)){
       cell.t='n';cell.v=Number(cell.v);cell.z=amountFormat;
       const existingStyle=cell.s||{};
       cell.s=Object.assign({},existingStyle,{numFmt:amountFormat,alignment:Object.assign({},existingStyle.alignment||{},{horizontal:'right',vertical:'center'})});
      }
     });
     const widths=[14,22,22,18,28,18,30,20,20,20,20];
     sheet['!cols']=Array.from({length:columnCount},(_,column)=>({wch:widths[column]||18}));
     sheet['!rows']=[{hpt:34},{hpt:24},{hpt:8}];
     sectionTitleRows.forEach(rowIndex=>{sheet['!rows'][rowIndex]={hpt:23};});
     headerRows.forEach(rowIndex=>{sheet['!rows'][rowIndex]={hpt:30};});
     sheet['!merges']=[{s:{r:0,c:0},e:{r:0,c:lastColumn}},...sectionMerges];
     sheet['!views']=[{RTL:true,state:'frozen',ySplit:5,topLeftCell:'A6'}];
     sheet['!pageSetup']={orientation:'landscape',fitToWidth:1,fitToHeight:0};
     sheet['!margins']={left:0.25,right:0.25,top:0.5,bottom:0.5,header:0.2,footer:0.2};
     if(firstDetailHeader>=0){
      let lastDetailRow=firstDetailHeader;
      for(let rowIndex=firstDetailHeader+1;rowIndex<sheetRows.length;rowIndex++){
       if(!sheetRows[rowIndex].length||sectionTitleRows.has(rowIndex)||headerRows.has(rowIndex)||String(sheetRows[rowIndex][0]||'').trim()==='الإجمالي')break;
       lastDetailRow=rowIndex;
      }
      if(lastDetailRow>firstDetailHeader)sheet['!autofilter']={ref:'A'+(firstDetailHeader+1)+':'+cellAt(lastDetailRow,lastColumn)};
     }
     let sheetName=String(requestedName||'تقرير الضرائب').slice(0,31),baseName=sheetName,sequence=2;
     while(workbook.SheetNames.includes(sheetName)){const suffix=' '+sequence++;sheetName=baseName.slice(0,31-suffix.length)+suffix;}
     Excel.utils.book_append_sheet(workbook,sheet,sheetName);
    };
    const vatSection=(title,headers,rows,totalRow)=>({title,headers,rows,totalRow});
    const vatAllSections=()=>[
     vatSection('فواتير المشتريات — ضريبة القيمة المضافة مدخلات',vatHeaders,vatRowsForExcel(vatPurchaseRows),vatExcelTotalsRow(vatPurchaseRows)),
     vatSection('الإشعارات الدائنة — مشتريات',vatHeaders,vatRowsForExcel(vatPurchaseCreditNoteRows),vatExcelTotalsRow(vatPurchaseCreditNoteRows)),
     vatSection('فواتير المبيعات — ضريبة القيمة المضافة مخرجات',vatHeaders,vatRowsForExcel(vatSalesRows),vatExcelTotalsRow(vatSalesRows)),
     vatSection('الإشعارات الدائنة — مبيعات',vatHeaders,vatRowsForExcel(vatSalesCreditNoteRows),vatExcelTotalsRow(vatSalesCreditNoteRows)),
     vatSection('سداد / تسوية ضريبة المخرجات',taxHeaders,rowsForExcel(vatPaymentRows)),
     vatSection('رد / تسوية ضريبة المدخلات',taxHeaders,rowsForExcel(vatRefundRows)),
     vatSection('ملخص تقرير ضريبة القيمة المضافة',['البيان','القيمة بالجنيه'],summaryExcelRows)
    ];
    const typeSections=(list,typeName)=>{
     const sections=[];
     ['purchase','sales','independent'].forEach(category=>{
      ['forUs','againstUs','unclassified'].forEach(side=>{
       const group=list.filter(row=>row.category===category&&row.side===side);
       if(group.length)sections.push(vatSection(typeName+' — '+transactionName(category)+' — '+sideName(side),taxHeaders,rowsForExcel(group)));
      });
     });
     if(!sections.length)sections.push(vatSection('تفاصيل '+typeName,taxHeaders,rowsForExcel(list)));
     return sections;
    };
    const taxKindName=type=>{
     if(type==='withholding')return 'ضريبة الخصم';
     if(type==='addition')return 'ضريبة الإضافة';
     if(type==='withholding_addition')return 'خصم وإضافة مجتمعان';
     const sample=taxRows.find(row=>row.type===type),codeRecord=taxCodeRows.find(item=>String(item.taxType||'').toLowerCase()===type&&(!sample||!item.accountCode||String(item.accountCode)===String(sample.accountCode)));
     return (codeRecord&&codeRecord.name)||(sample&&sample.taxCodeName&&sample.taxCodeName!=='—'?sample.taxCodeName:sample&&sample.accountName)||type;
    };
    const appendTaxTypeSheet=(type,list)=>appendStyledTaxSheet(taxKindName(type),taxKindName(type),typeSections(list,taxKindName(type)));
    const appendSalesPurchaseWithholdingSheet=category=>{
     const categoryName=category==='sales'?'مبيعات':'مشتريات',groups=[
      {type:'withholding',name:'ضريبة الخصم',rows:withholdingRows.filter(row=>row.category===category)},
      {type:'addition',name:'ضريبة الإضافة',rows:additionRows.filter(row=>row.category===category)},
      {type:'withholding_addition',name:'خصم وإضافة مجتمعان',rows:combinedRows.filter(row=>row.category===category)}
     ].filter(group=>group.rows.length);
     const sections=groups.map(group=>vatSection(group.name+' — '+categoryName,taxHeaders,rowsForExcel(group.rows)));
     appendStyledTaxSheet('خصم وإضافة '+categoryName,'تقرير ضرائب الخصم والإضافة — '+categoryName,sections.length?sections:[vatSection('ضرائب الخصم والإضافة — '+categoryName,taxHeaders,[])]);
    };
    switch(taxExportType){
     case 'vat_input':
      appendStyledTaxSheet('ضريبة مدخلات','تقرير ضريبة القيمة المضافة — مدخلات',[vatSection('فواتير المشتريات — ضريبة القيمة المضافة مدخلات',vatHeaders,vatRowsForExcel(vatPurchaseRows),vatExcelTotalsRow(vatPurchaseRows)),vatSection('الإشعارات الدائنة — مشتريات',vatHeaders,vatRowsForExcel(vatPurchaseCreditNoteRows),vatExcelTotalsRow(vatPurchaseCreditNoteRows))]);
      break;
     case 'vat_output':
      appendStyledTaxSheet('ضريبة مخرجات','تقرير ضريبة القيمة المضافة — مخرجات',[vatSection('فواتير المبيعات — ضريبة القيمة المضافة مخرجات',vatHeaders,vatRowsForExcel(vatSalesRows),vatExcelTotalsRow(vatSalesRows)),vatSection('الإشعارات الدائنة — مبيعات',vatHeaders,vatRowsForExcel(vatSalesCreditNoteRows),vatExcelTotalsRow(vatSalesCreditNoteRows))]);
      break;
     case 'vat_all':
      appendStyledTaxSheet('القيمة المضافة','تقرير ضريبة القيمة المضافة — المدخلات والمخرجات والسدادات والملخص',vatAllSections());
      break;
     case 'withholding_sales':
      appendSalesPurchaseWithholdingSheet('sales');
      break;
     case 'withholding_purchase':
      appendSalesPurchaseWithholdingSheet('purchase');
      break;
     case 'all':
      appendStyledTaxSheet('القيمة المضافة','تقرير شامل — ضريبة القيمة المضافة',vatAllSections());
      appendTaxTypeSheet('withholding',withholdingRows);
      appendTaxTypeSheet('addition',additionRows);
      if(combinedRows.length)appendTaxTypeSheet('withholding_addition',combinedRows);
      extraTaxTypes.filter(type=>type!=='withholding_addition').forEach(type=>appendTaxTypeSheet(type,taxRows.filter(row=>row.type===type)));
      break;
     default:{
      const type=String(taxExportType||'').startsWith('other:')?String(taxExportType).slice(6):'';
      const list=type?taxRows.filter(row=>row.type===type):[];
      if(!type){setTaxReportError('اختر نوع تقرير ضريبي صحيحًا.');return;}
      appendTaxTypeSheet(type,list);
     }
    }
    const selectedOption=taxExportOptions.find(option=>option.value===taxExportType);
    const reportLabel=selectedOption&&selectedOption.label||'تقرير الضرائب';
    workbook.Props={Title:reportLabel,Subject:'VAT, withholding, addition and configured tax reports',Author:currentUser&&(currentUser.fullName||currentUser.username||currentUser.email)||'Pest Platform',CreatedDate:exportedAt};
    const fileToken=String(taxExportType||'all').replace(/[^A-Za-z0-9_-]/g,'_');
    Excel.writeFile(workbook,'Tax_Report_'+fileToken+'_'+taxPeriod.from+'_'+taxPeriod.to+'.xlsx');
   }catch(error){setTaxReportError('تعذر تصدير ملف الضرائب: '+(error&&error.message||String(error)));}
  };
  const vatJournalIds=new Set(taxRows.filter(row=>row.isVat).map(row=>String(row.journal.id)));
  const taxJournalIds=new Set(taxRows.map(row=>String(row.journal.id)));
  const statusRows=[
   h('span',{className:'font-bold'},'كل القيود المرحلة في الفترة: '+journalsInPeriod.length),
   h('span',{className:'font-bold'},'قيود بها VAT: '+vatJournalIds.size),
   h('span',{className:'font-bold'},'قيود بها خصم / إضافة: '+new Set(withholdingRows.concat(additionRows).map(row=>String(row.journal.id))).size),
   h('span',{className:'font-bold'},'إجمالي سطور الضرائب: '+taxRows.length),
   h('span',{className:'font-bold'},'قيود بلا أي سطر ضريبي مستبعدة: '+(journalsInPeriod.length-taxJournalIds.size))
  ];
  return panel('تقارير الضرائب','المصدر هو كل سطور القيود المرحلة في الفترة، وليس فواتير شاشة العملاء والموردين فقط. لا يظهر أي قيد لا يحتوي على حركة VAT أو خصم أو إضافة في التقرير الضريبي.',h('div',{className:'space-y-4'},
   h('div',{className:'grid md:grid-cols-3 gap-3 items-end'},
    field('التاريخ من',taxPeriod.from,value=>{setTaxPeriod(old=>Object.assign({},old,{from:value}));setTaxReportLoaded(false);setTaxReportError('');},'date'),
    field('التاريخ إلى',taxPeriod.to,value=>{setTaxPeriod(old=>Object.assign({},old,{to:value}));setTaxReportLoaded(false);setTaxReportError('');},'date'),
    h('div',{className:'flex flex-wrap items-end gap-2'},button(taxReportLoading?'جارٍ تحميل التقرير...':'عرض التقرير للفترة المحددة',loadTaxReport,'primary',taxReportLoading),h('div',{className:'min-w-[230px] flex-1'},select('نوع التقرير للتصدير',taxExportType,value=>setTaxExportType(value),taxExportOptions)),button('تصدير تقرير الضرائب Excel',exportTaxWorkbook,'success',!taxReportLoaded||!canExportFinancialReport()))
   ),
   taxReportError?h('div',{className:'rounded-lg border border-rose-300 bg-rose-50 text-rose-800 p-3 text-sm'},taxReportError):null,
   !taxReportLoaded?h('div',{className:'rounded-xl border p-4 text-center text-slate-500'},taxReportLoading?'جارٍ تحميل جميع القيود المرحلة...':'اضغط عرض التقرير لتحميل القيود المرحلة واستخراج سطور الضرائب فقط.'):null,
   taxReportLoaded?h('div',{className:'flex flex-wrap gap-3 text-xs rounded-xl border bg-slate-50 p-3'},...statusRows):null,
   taxReportLoaded?panel('ضريبة القيمة المضافة — المشتريات / المدخلات','يعرض فواتير المشتريات المرحلة، مع فصل الإشعارات الدائنة تحتها مباشرة.',h('div',{className:'space-y-3'},panel('فواتير المشتريات','إجمالي الفاتورة قبل الضريبة، وضريبة المدخلات، وإجمالي الفاتورة شاملًا الضريبة.',table(vatHeaders,vatPurchaseRows.length?vatTableRows(vatPurchaseRows):emptyVatRows,undefined,{hideDateFilter:true})),panel('الإشعارات الدائنة — مشتريات','إشعارات الموردين المرحلة، وتظهر منفصلة عن الفواتير العادية حتى يتضح أثرها في صافي الضريبة.',table(vatHeaders,vatPurchaseCreditNoteRows.length?vatTableRows(vatPurchaseCreditNoteRows):emptyVatRows,undefined,{hideDateFilter:true})))):null,
   taxReportLoaded?panel('ضريبة القيمة المضافة — المبيعات / المخرجات','يعرض فواتير المبيعات المرحلة، مع فصل الإشعارات الدائنة تحتها مباشرة.',h('div',{className:'space-y-3'},panel('فواتير المبيعات','إجمالي الفاتورة قبل الضريبة، وضريبة المخرجات، وإجمالي الفاتورة شاملًا الضريبة.',table(vatHeaders,vatSalesRows.length?vatTableRows(vatSalesRows):emptyVatRows,undefined,{hideDateFilter:true})),panel('الإشعارات الدائنة — مبيعات','إشعارات العملاء المرحلة، وتظهر منفصلة عن الفواتير العادية حتى يتضح أثرها في صافي الضريبة.',table(vatHeaders,vatSalesCreditNoteRows.length?vatTableRows(vatSalesCreditNoteRows):emptyVatRows,undefined,{hideDateFilter:true})))):null,
   taxReportLoaded?panel('سداد ورديات ضريبة القيمة المضافة','حركات السداد تظهر من سطور المدين بحساب ضريبة المخرجات، والرديات من سطور الدائن بحساب ضريبة المدخلات.',h('div',{className:'space-y-3'},panel('سداد / تسوية ضريبة القيمة المضافة', 'كل سطور المدين على حساب ضريبة المخرجات خلال الفترة.',table(taxHeaders,paymentRows.length?paymentRows:emptyRows('لا توجد حركات سداد / تسوية.'),undefined,{hideDateFilter:true})),panel('رد / تسوية ضريبة المدخلات','كل سطور الدائن على حساب ضريبة المدخلات خلال الفترة.',table(taxHeaders,refundRows.length?refundRows:emptyRows('لا توجد حركات رد / تسوية.'),undefined,{hideDateFilter:true})))):null,
   taxReportLoaded?panel('ضرائب الخصم والإضافة — مشتريات ومبيعات وقيود يومية', 'يعرض سطور الخصم والإضافة من جميع القيود المرحلة، ويفصل كل نوع بحسب المشتريات أو المبيعات أو القيود المستقلة، ثم بحسب الأرصدة المدينة أو الدائنة.',h('div',{className:'space-y-3'},...withTaxGroups,combinedRows.length?panel('خصم وإضافة مجتمعان — يحتاجان توزيعًا','وُجد بيان ضريبي يجمع الخصم والإضافة في سطر واحد ولا يحمل نوع ضريبة مستقلًا. لا يتم توزيع القيمة افتراضيًا؛ يلزم فصل السطرين أو تحديد كود كل ضريبة.',table(taxHeaders,taxTableRows(combinedRows),undefined,{hideDateFilter:true})):null,unclassifiedRows.length?panel('ضرائب خصم وإضافة غير مصنفة','الحساب المستخدم ليس أصلًا أو التزامًا؛ راجع طبيعة الحساب قبل اعتماد الإقرار.',table(taxHeaders,taxTableRows(unclassifiedRows),undefined,{hideDateFilter:true})):null)):null,
   panel('دليل الأكواد الضريبية','الأكواد وأنواع الضرائب المعرفة في النظام. تُستخدم مع نوع الضريبة وحساب الأستاذ لتحديد السطر الضريبي.',table(['الكود','اسم الضريبة','النوع','النسبة','حساب الضريبة','بداية السريان'],taxCodeTable.length?taxCodeTable:emptyRows('لا توجد أكواد ضريبية معرفة.'))),
   h('p',{className:'text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3'},'تنبيه: التقرير يقرأ القيود المرحلة فقط. سطور الحسابات 1410 و2110 تُصنف كمدخلات ومخرجات، وأي ضريبة خصم أو إضافة يجب أن تحمل نوع ضريبة أو كودًا ضريبيًا أو بيانًا واضحًا على حساب الضريبة. راجع الحسابات غير المصنفة قبل تقديم الإقرار.'),
   taxReportLoaded?panel('ملخص موقف ضريبة القيمة المضافة','يشمل جميع قيود VAT خلال الفترة، بما فيها قيود اليومية اليدوية وسدادات الضريبة والرديات.',h('div',{className:'space-y-2'},h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},metric('ضريبة مدخلات المشتريات',fmt(purchaseVat)),metric('ضريبة مخرجات المبيعات',fmt(salesVat)),metric('الفرق بين المخرجات والمدخلات',fmt(vatNetDifference)),metric(closingVat>=0?'المستحق علينا':'الرصيد لنا',positionValue(closingVat))),table(['البيان','القيمة بالجنيه','التفسير'],summaryTableRows))):null,
  ));
 };
 const accountChildren=new Map();
 accounts.forEach(account=>{const parent=String(account.parentCode||'');if(!parent)return;if(!accountChildren.has(parent))accountChildren.set(parent,[]);accountChildren.get(parent).push(String(account.code));});
 const descendantCodes=code=>{const result=[String(code)],seen=new Set(result),queue=[String(code)];while(queue.length){const parent=queue.shift();(accountChildren.get(parent)||[]).forEach(child=>{if(!seen.has(child)){seen.add(child);result.push(child);queue.push(child);}});}return result;};
 const sumAccountBalances=(source,codes)=>codes.reduce((sum,code)=>{const amount=source[code]||{};sum.debit+=n(amount.debit);sum.credit+=n(amount.credit);return sum;},{debit:0,credit:0});
 const statementAccountData=accounts.map(account=>{
  const codes=descendantCodes(account.code),amount=sumAccountBalances(balanceBalances,codes),activity=sumAccountBalances(balances,codes);
  const openingNet=(amount.debit-amount.credit)-(activity.debit-activity.credit),endingNet=amount.debit-amount.credit;
  return {account,codes,amount,activity,opening:{debit:Math.max(openingNet,0),credit:Math.max(-openingNet,0)},ending:{debit:Math.max(endingNet,0),credit:Math.max(-endingNet,0)}};
 }).concat(unmappedBalanceRows.map(row=>{
  const account={code:String(row.code),name:'حساب غير موجود بدليل الحسابات',type:'unclassified',nature:'debit',isGroup:false,unmapped:true};
  const amount={debit:n(row.debit),credit:n(row.credit)},activity=balances[String(row.code)]||{debit:0,credit:0};
  const openingNet=(amount.debit-amount.credit)-(n(activity.debit)-n(activity.credit)),endingNet=amount.debit-amount.credit;
  return {account,codes:[String(row.code)],amount,activity,opening:{debit:Math.max(openingNet,0),credit:Math.max(-openingNet,0)},ending:{debit:Math.max(endingNet,0),credit:Math.max(-endingNet,0)}};
 }));
 const statementAccountByCode=new Map(statementAccountData.map(row=>[String(row.account.code),row]));
 const accountDepth=account=>{let depth=0,parent=String(account.parentCode||''),guard=0;while(parent&&guard++<20){depth++;const parentAccount=accounts.find(x=>String(x.code)===parent);parent=parentAccount?String(parentAccount.parentCode||''):'';}return depth;};
 const accountInBranch=(account,branchCode)=>{let parent=String(account.parentCode||''),guard=0;if(String(account.code)===String(branchCode))return true;while(parent&&guard++<20){if(parent===String(branchCode))return true;const parentAccount=accounts.find(x=>String(x.code)===parent);parent=parentAccount?String(parentAccount.parentCode||''):'';}return false;};
 const statementJournalMap=new Map([...journalRecords,...balanceJournals,...periodJournals].filter(j=>j&&j.id).map(j=>[String(j.id),j]));
 const openStatementAccount=code=>{if(statementAccountByCode.has(String(code)))setAccountDetailCode(String(code));};
 const closeStatementJournal=()=>{setStatementJournalId('');setStatementJournalRemote(null);setStatementJournalLoadingId('');};
 const openStatementJournal=async journalId=>{
  const key=String(journalId||'').trim();
  if(!key)return;
  setStatementJournalId(key);
  const cached=statementJournalMap.get(key);
  if(cached&&Array.isArray(cached.lines)){
   setStatementJournalRemote(cached);
   setStatementJournalLoadingId('');
   return;
  }
  setStatementJournalRemote(null);
  setStatementJournalLoadingId(key);
  setError('');
  try{
   const result=await api('?resource=document&id='+encodeURIComponent(key));
   if(!result||!result.item)throw new Error('تعذر العثور على القيد المرتبط بهذه الحركة.');
   const item=Object.assign({},result.item,result.sourceDetails?{sourceDetails:result.sourceDetails}:{});
   setStatementJournalRemote(item);
   void loadStatementAttachments([item]);
  }catch(error){
   closeStatementJournal();
   setError(error.message||String(error));
  }finally{
   setStatementJournalLoadingId(current=>current===key?'':current);
  }
 };
 const statementJournalIdForLine=line=>String(line&&(line.journalId||line.journal_id||line.accountingJournalId)||'').trim();
 const statementJournalRowProps=line=>{
  const journalId=statementJournalIdForLine(line);
  if(!journalId)return {};
  const isInteractiveTarget=event=>{
   const target=event&&event.target;
   return Boolean(target&&typeof target.closest==='function'&&target.closest('button,a,input,select,textarea,[data-stop-journal-open="true"]'));
  };
  const openFromRow=()=>{void openStatementJournal(journalId);};
  return {
   role:'button',tabIndex:0,title:'اضغط على الصف لعرض القيد المرتبط',
   onClick:event=>{if(!isInteractiveTarget(event))openFromRow();},
   onKeyDown:event=>{if((event.key==='Enter'||event.key===' ')&&!isInteractiveTarget(event)){event.preventDefault();openFromRow();}}
  };
 };
 const statementDescriptionLink=(line,description)=>{
  const label=description||line&&line.journalDescription||'—';
  const journalId=statementJournalIdForLine(line);
  return journalId
   ?h('button',{type:'button',className:'text-right whitespace-pre-wrap text-blue-700 hover:text-blue-950 hover:underline',onClick:()=>openStatementJournal(journalId),title:'اضغط لعرض تفاصيل القيد'},label)
   :h('span',{className:'whitespace-pre-wrap'},label);
 };
 const accountDetailData=accountDetailCode?statementAccountByCode.get(String(accountDetailCode)):null;
 const accountDetailMovements=accountDetailData?balanceFlat.filter(line=>accountDetailData.codes.includes(String(line.accountCode))&&String(line.date||'')<=String(period.to||'9999-12')+'-31').slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.journalId||'').localeCompare(String(b.journalId||''))||n(a.lineNo)-n(b.lineNo)):[];
 const accountDetailHistoryNet=accountDetailMovements.reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 let accountRunningNet=accountDetailData?(accountDetailData.amount.debit-accountDetailData.amount.credit)-accountDetailHistoryNet:0;
 const accountDetailMovementRows=accountDetailMovements.map(line=>{
  accountRunningNet+=n(line.debit)-n(line.credit);
  const account=accounts.find(item=>String(item.code)===String(line.accountCode));
  const costCenter=centers.find(item=>String(item.code)===String(line.costCenterId));
  const runningLabel=Math.abs(accountRunningNet)<0.005?'0.00':fmt(Math.abs(accountRunningNet))+(accountRunningNet>=0?' مدين':' دائن');
  return h('tr',Object.assign({key:String(line.journalId)+'-'+String(line.lineNo),className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
   h('td',{className:'p-2 whitespace-nowrap'},line.date||'—'),
   h('td',{className:'p-2'},h('button',{type:'button',className:'font-bold text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||line.journalId)),
   h('td',{className:'p-2'},line.accountCode+' — '+(account&&account.name||'')),
   h('td',{className:'p-2 min-w-[240px]'},h('div',{className:'flex flex-wrap items-center gap-2'},h('span',null,line.description||'—'),statementAttachmentAction(line))),
   h('td',{className:'p-2'},[line.partyId,costCenter&&costCenter.name||line.costCenterId||line.projectCode].filter(Boolean).join(' / ')||'—'),
   h('td',{className:'p-2 text-end'},fmt(line.debit)),
   h('td',{className:'p-2 text-end'},fmt(line.credit)),
   h('td',{className:'p-2 text-end font-bold'},runningLabel)
  );
 });
 React.useEffect(()=>{if(accountDetailCode&&accountDetailMovements.length)void loadStatementAttachments(accountDetailMovements);},[accountDetailCode,period.from,period.to]);
 const statementJournal=statementJournalId
  ?(statementJournalRemote&&String(statementJournalRemote.id||'')===String(statementJournalId)?statementJournalRemote:statementJournalMap.get(String(statementJournalId))||null)
  :null;
  React.useEffect(()=>{if(journalModalDraft)void loadStatementAttachments([journalModalDraft]);},[journalModalDraft&&journalModalDraft.id]);
  React.useEffect(()=>{if(statementJournal)void loadStatementAttachments([statementJournal]);},[statementJournalId]);
 React.useEffect(()=>{if(tab==='review'&&selected&&selected.type==='journal')void loadStatementAttachments([selected]);},[tab,selected&&selected.type,selected&&selected.id,selected&&selected.sourceId,selected&&selected.journalId]);
 React.useEffect(()=>{if(tab==='journal'&&(journalRecords.length||documents.length))void loadStatementAttachments(journalRecords.concat(documents.filter(document=>document&&document.type==='journal')));},[tab,journalRecords,documents]);
 const statementJournalLines=statementJournal?(statementJournal.lines||[]).map((line,index)=>{
  const account=accounts.find(item=>String(item.code)===String(line.accountCode));
  const center=centers.find(item=>String(item.code)===String(line.costCenterId));
  const party=[line.partyType,line.partyId].filter(Boolean).join(':');
  return h('tr',{key:index,className:'border-t hover:bg-slate-50'},
   h('td',{className:'p-2'},index+1),
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-bold text-right',onClick:()=>{setStatementJournalId('');openStatementAccount(line.accountCode);}},line.accountCode+' — '+(account&&account.name||'حساب غير موجود'))),
   h('td',{className:'p-2 min-w-[180px]'},statementDescriptionLink(line,line.description||statementJournal.description)),
   h('td',{className:'p-2'},center&&center.name||line.costCenterId||'—'),
   h('td',{className:'p-2'},line.projectCode||'—'),
   h('td',{className:'p-2'},party||'—'),
   h('td',{className:'p-2 text-end'},fmt(line.debit)),
   h('td',{className:'p-2 text-end'},fmt(line.credit))
  );
 }):[];
 const statementJournalDebit=statementJournal?(statementJournal.lines||[]).reduce((sum,line)=>sum+n(line.debit),0):0;
 const statementJournalCredit=statementJournal?(statementJournal.lines||[]).reduce((sum,line)=>sum+n(line.credit),0):0;
 const statementJournalPosted=Boolean(statementJournal&&(statementJournal.status==='posted'||journalRecords.some(item=>String(item.id)===String(statementJournal.id)&&item.status==='posted')));
 const statementJournalManual=Boolean(statementJournal&&(!statementJournal.sourceType||statementJournal.sourceType==='manual'));
 const statementJournalReversible=Boolean(statementJournalManual||statementJournal&&statementJournal.sourceType==='invoice');
 const statementJournalHasLinkedAction=Boolean(statementJournal&&(statementJournal.pendingRevisionId||statementJournal.revisedByJournalId||statementJournal.reversalJournalId||statementJournal.reversedByJournalId));
 const accountDetailModal=accountDetailData?h('div',{className:'fixed inset-0 z-[125] bg-slate-950/60 flex items-center justify-center p-2 sm:p-4',onClick:()=>setAccountDetailCode('')},
  h('section',{className:'w-full max-w-7xl max-h-[94vh] overflow-auto rounded-2xl bg-white shadow-2xl',onClick:e=>e.stopPropagation()},
   h('header',{className:'sticky top-0 z-10 bg-slate-900 text-white p-4 rounded-t-2xl flex flex-wrap items-center justify-between gap-2'},
    h('div',null,h('div',{className:'text-xs text-slate-300'},'كشف حساب تفصيلي'),h('h3',{className:'text-lg font-extrabold'},accountDetailData.account.code+' — '+accountDetailData.account.name),h('p',{className:'text-xs text-slate-300 mt-1'},'الفترة: '+period.from+' إلى '+period.to+' · '+(accountDetailData.account.isGroup?'حساب تجميعي يشمل الحسابات التابعة':'حساب تفصيلي'))),
    h('button',{type:'button',className:'rounded-lg border border-white/30 px-3 py-2 text-sm hover:bg-white/10',onClick:()=>setAccountDetailCode('')},'إغلاق')
   ),
   h('div',{className:'p-3 sm:p-4 space-y-3'},
    h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
     metric('الرصيد الافتتاحي مدين',fmt(accountDetailData.opening.debit)),
     metric('الرصيد الافتتاحي دائن',fmt(accountDetailData.opening.credit)),
     metric('حركة الفترة مدين',fmt(accountDetailData.activity.debit)),
     metric('حركة الفترة دائن',fmt(accountDetailData.activity.credit))
    ),
    h('div',{className:'grid grid-cols-2 md:grid-cols-3 gap-2'},
     metric('الرصيد الختامي مدين',fmt(accountDetailData.ending.debit)),
     metric('الرصيد الختامي دائن',fmt(accountDetailData.ending.credit)),
     metric('عدد الحركات',String(accountDetailMovements.length))
    ),
    h('p',{className:'text-xs text-slate-500'},'يعرض الكشف الحركات التاريخية الكاملة حتى نهاية الفترة، بما فيها الحركات التي كوّنت الرصيد الافتتاحي. يبدأ الرصيد الجاري من أي رصيد غير مفسر بحركة تفصيلية ثم يتغير مع كل قيد. اضغط رقم القيد لعرض القيد والمستند والمرفقات.'),
    h('div',{className:'overflow-auto border rounded-xl'},
     h('table',{className:'w-full min-w-[1050px] text-sm text-right'},
      h('thead',{className:'bg-slate-100'},h('tr',null,['التاريخ','رقم القيد','الحساب','البيان','الطرف / مركز التكلفة','مدين','دائن','الرصيد الجاري'].map(name=>h('th',{key:name,className:'p-2 whitespace-nowrap'},name)))),
      h('tbody',null,accountDetailMovementRows.length?accountDetailMovementRows:h('tr',null,h('td',{colSpan:8,className:'p-6 text-center text-slate-400'},'لا توجد حركات خلال الفترة المحددة.')))
     )
    )
   )
  )
 ):null;
 const statementJournalModal=statementJournalId&&!statementJournal&&statementJournalLoadingId===statementJournalId
  ?h('div',{className:'fixed inset-0 z-[145] bg-slate-950/70 flex items-center justify-center p-2 sm:p-4'},h('section',{className:'rounded-xl bg-white p-6 shadow-2xl text-center'},h('div',{className:'font-bold text-slate-800'},'جار تحميل تفاصيل القيد...'),h('div',{className:'mt-2 text-xs text-slate-500'},statementJournalId)))
  :statementJournal?h('div',{className:'fixed inset-0 z-[145] bg-slate-950/70 flex items-center justify-center p-2 sm:p-4',onClick:closeStatementJournal},
  h('section',{className:'w-full max-w-6xl max-h-[94vh] overflow-auto rounded-2xl bg-white shadow-2xl',onClick:e=>e.stopPropagation()},
   h('header',{className:'sticky top-0 z-10 bg-blue-950 text-white p-4 rounded-t-2xl flex flex-wrap items-center justify-between gap-2'},
    h('div',null,h('div',{className:'text-xs text-blue-200'},'تفاصيل الحركة / القيد بالكامل'),h('h3',{className:'text-lg font-extrabold'},'قيد رقم '+(statementJournal.number||statementJournal.journalNumber||statementJournal.id)),h('p',{className:'text-xs text-blue-100 mt-1'},(statementJournal.date||'—')+' · '+(statementJournal.reference||'بدون مرجع')+' · '+journalSourceLabel(statementJournal))),
    h('button',{type:'button',className:'rounded-lg border border-white/30 px-3 py-2 text-sm hover:bg-white/10',onClick:closeStatementJournal},'إغلاق')
   ),
   h('div',{className:'p-3 sm:p-4 space-y-3'},
    h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
     metric('إجمالي المدين',fmt(statementJournalDebit)),
     metric('إجمالي الدائن',fmt(statementJournalCredit)),
     metric('الفرق',fmt(statementJournalDebit-statementJournalCredit)),
     metric('الحالة',status(statementJournal.status||'posted'))
    ),
    h('div',{className:'grid md:grid-cols-3 gap-2 text-sm'},
     h('div',{className:'rounded-lg border p-3'},h('span',{className:'text-xs text-slate-500 block'},'البيان'),h('b',null,statementJournal.description||'—')),
     h('div',{className:'rounded-lg border p-3'},h('span',{className:'text-xs text-slate-500 block'},'المصدر / المستند'),h('b',null,(statementJournal.sourceType||'manual')+' · '+(statementJournal.sourceId||'—'))),
     h('div',{className:'rounded-lg border p-3'},h('span',{className:'text-xs text-slate-500 block'},'الإنشاء / الاعتماد'),h('b',null,(statementJournal.createdByName||statementJournal.createdBy||'—')+' · '+(statementJournal.approvedBy||'—')))
    ),

    statementJournal.sourceDetails&&statementJournal.sourceDetails.kind==="stockIssue"?h("section",{className:"rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2"},
     h("div",{className:"font-bold text-sm text-indigo-950"},"مصدر البضاعة المنصرفة من المخزن"),
     h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2 text-xs"},
      metric("أمر الصرف",statementJournal.sourceDetails.issueNumber||statementJournal.number||statementJournal.id),
      metric("تاريخ الصرف",statementJournal.sourceDetails.issueDate||statementJournal.date||"—"),
      metric("المشروع",statementJournal.sourceDetails.projectName||statementJournal.sourceDetails.projectCode||"—"),
      metric("جهة الصرف",statementJournal.sourceDetails.scope==="project"?"مشروع":"داخلي")
     ),
     statementJournal.sourceDetails.sourceSalesJournalId?button("فتح قيد المبيعات المرتبط",()=>void openStatementJournal(statementJournal.sourceDetails.sourceSalesJournalId),"muted"):null,
     h("div",{className:"overflow-x-auto rounded-lg border bg-white"},h("table",{className:"w-full min-w-[1050px] text-xs"},h("thead",{className:"bg-slate-100"},h("tr",null,...["الصنف","كمية الصرف","المورد وبياناته","فاتورة الشراء","قيد الشراء","كمية المصدر","تكلفة الشراء","نصيب المصدر من قيمة الصرف"].map(label=>h("th",{className:"p-2 text-start"},label)))),h("tbody",null,...(statementJournal.sourceDetails.lineAllocations||[]).flatMap((line,index)=>(line.stockLotAllocations||[]).map((source,sourceIndex)=>h("tr",{key:index+"-"+sourceIndex,className:"border-t align-top"},
      h("td",{className:"p-2"},line.itemCode+" — "+(line.itemName||line.description||"")),
      h("td",{className:"p-2 text-end"},fmt(line.quantity)),
      h("td",{className:"p-2"},h("b",null,source.supplierName||source.supplierId||"مصدر غير محدد"),h("div",{className:"text-slate-500"},[source.supplierId,source.supplierTaxRegistrationNumber?"ضريبي: "+source.supplierTaxRegistrationNumber:"",source.supplierPhone,source.supplierEmail].filter(Boolean).join(" · ")),source.supplierAddress?h("div",{className:"text-slate-500"},source.supplierAddress):null),
      h("td",{className:"p-2"},source.sourcePurchaseInvoiceNumber||source.sourcePurchaseInvoiceId||"غير مرتبط",source.sourcePurchaseInvoiceId?button("فتح الفاتورة",()=>{closeStatementJournal();setTab("review");void openReviewItem({id:source.sourcePurchaseInvoiceId});},"muted"):null),
      h("td",{className:"p-2"},source.sourcePurchaseJournalNumber||source.sourcePurchaseJournalId||"—",source.sourcePurchaseJournalId?button("فتح قيد الشراء",()=>void openStatementJournal(source.sourcePurchaseJournalId),"muted"):null),
      h("td",{className:"p-2 text-end"},fmt(source.quantity)),
      h("td",{className:"p-2 text-end"},fmt(source.unitCost)),
      h("td",{className:"p-2 text-end font-semibold"},fmt(source.cost))
     )))))),
     h("p",{className:"text-xs text-slate-500"},statementJournal.sourceDetails.traceNote||"")
    ):null,
    statementJournal.sourceDetails&&statementJournal.sourceDetails.kind==="salesInvoiceCogs"?h("section",{className:"rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2"},
     h("div",{className:"font-bold text-sm text-indigo-950"},"مصدر قيد تكلفة المبيعات"),
     h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2 text-xs"},
      metric("فاتورة المبيعات",statementJournal.sourceDetails.invoiceNumber||statementJournal.sourceDetails.invoiceId),
      metric("العميل",statementJournal.sourceDetails.customerName||statementJournal.sourceDetails.customerId||"—"),
      metric("المشروع",statementJournal.sourceDetails.projectName||statementJournal.sourceDetails.projectCode||"—"),
      metric("التاريخ",statementJournal.sourceDetails.invoiceDate||"—")
     ),
     h("div",{className:"flex flex-wrap gap-2"},statementJournal.sourceDetails.salesJournalId?button("فتح قيد المبيعات",()=>void openStatementJournal(statementJournal.sourceDetails.salesJournalId),"primary"):null),
     h("div",{className:"overflow-x-auto rounded-lg border bg-white"},h("table",{className:"w-full min-w-[800px] text-xs"},h("thead",{className:"bg-slate-100"},h("tr",null,...["الصنف","الكمية","تكلفة الوحدة","قيمة التكلفة","المورد","فاتورة الشراء / القيد"].map(label=>h("th",{className:"p-2 text-start"},label)))),h("tbody",null,...(statementJournal.sourceDetails.lineAllocations||[]).map((line,index)=>h("tr",{key:index,className:"border-t"},
      h("td",{className:"p-2"},line.itemCode+" — "+line.description),
      h("td",{className:"p-2 text-end"},fmt(line.quantity)),
      h("td",{className:"p-2 text-end"},fmt(line.unitCost)),
      h("td",{className:"p-2 text-end font-bold"},fmt(line.cost)),
      h("td",{className:"p-2"},line.supplierName||line.supplierId||"—"),
      h("td",{className:"p-2"},h("div",{className:"flex flex-wrap gap-1 items-center"},h("span",null,line.sourcePurchaseInvoiceNumber||line.sourcePurchaseInvoiceId||"—"),line.sourcePurchaseJournalId?button("قيد المورد",()=>void openStatementJournal(line.sourcePurchaseJournalId),"muted"):null,line.sourcePurchaseInvoiceId?button("فاتورة المورد",()=>{closeStatementJournal();setTab("review");void openReviewItem({id:line.sourcePurchaseInvoiceId});},"muted"):null))
     )))))
    ):null,
     h('div',{className:'flex flex-wrap items-center gap-3 rounded-xl border bg-slate-50 p-3 text-sm'},h('b',null,'مرفقات الحركة / المستند'),statementAttachmentAction(statementJournal)||h('span',{className:'text-slate-500'},'لا توجد مرفقات مرتبطة بهذا القيد'),journalAttachmentUploadControl(statementJournal)),
    h('div',{className:'overflow-auto border rounded-xl'},
     h('table',{className:'w-full min-w-[950px] text-sm text-right'},
      h('thead',{className:'bg-slate-100'},h('tr',null,['م','الحساب (اضغط لفتح كشف الحساب)','البيان','مركز التكلفة','المشروع','الطرف التحليلي','مدين','دائن'].map(name=>h('th',{key:name,className:'p-2 whitespace-nowrap'},name)))),
      h('tbody',null,statementJournalLines.length?statementJournalLines:h('tr',null,h('td',{colSpan:8,className:'p-6 text-center text-slate-400'},'القيد لا يحتوي على بنود.')))
     )
    ),
    h('div',{className:'space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3'},
     h('div',{className:'font-bold text-sm'},'إجراءات القيد'),
     h('div',{className:'flex flex-wrap gap-2'},
      canFinance('journal','delete')&&canFinance('review','edit')?button('تعديل / فك الترحيل وإرجاع للمراجعة',()=>void unpostJournalDocument(statementJournal),'primary',busy||!statementJournalPosted||Boolean(statementJournal.inventoryMovementChange)):null,
      canFinance('journal','edit')?button(statementJournalPosted?'إنشاء قيد عكسي للمراجعة':'إلغاء القيد',()=>statementJournalPosted?void reverseJournal(statementJournal):void cancelJournal(statementJournal),'muted',busy||statementJournalHasLinkedAction||(statementJournalPosted&&!statementJournalReversible)):null,
      canFinance('journal','delete')?button(statementJournalPosted&&!statementJournalManual?'حذف القيد ومصدره':'حذف القيد',()=>void deleteJournalDocument(statementJournal),'danger',busy):null
     ),
      statementJournalPosted?h('p',{className:'w-full text-xs text-slate-600'},'عند اختيار تعديل / فك الترحيل سيُزال أثر القيد من الأستاذ وكشوف الحسابات ويعود إلى المراجعة. لن يظهر في الكشوف المرحلة حتى إعادة اعتماده.'):null,
      statementJournal.inventoryMovementChange?h('p',{className:'w-full text-xs text-amber-800'},'هذا القيد مرتبط بتسوية حركة مخزون؛ استخدم شاشة حركة المخزون لتعديلها بدل فك الترحيل من هنا.'):null,
      statementJournalPosted&&statementJournalManual&&statementJournalHasLinkedAction?h('p',{className:'w-full text-xs text-amber-800'},'هذا القيد مرتبط بطلب تعديل أو إلغاء أو قيد عكسي سابق؛ راجع القيد المرتبط قبل إنشاء إجراء جديد.'):null,
     !canFinance('journal','edit')?h('p',{className:'w-full text-xs text-slate-600'},'لا تتوفر لديك صلاحية تعديل أو إلغاء القيود.'):null
    ),
    h('div',{className:'flex flex-wrap justify-end gap-4 rounded-xl border bg-slate-50 p-3 text-sm font-bold'},
     h('span',null,'المدين: '+fmt(statementJournalDebit)),
     h('span',null,'الدائن: '+fmt(statementJournalCredit)),
     h('span',{className:Math.abs(statementJournalDebit-statementJournalCredit)>0.01?'text-rose-700':'text-emerald-700'},Math.abs(statementJournalDebit-statementJournalCredit)>0.01?'القيد غير متوازن':'القيد متوازن')
    )
   )
  )
 ):null;
 const statementRows=(predicate,valueMode)=>{
  return statementAccountData.filter(row=>{
   if(!predicate(row.account))return false;
   const amount=valueMode==='revenue'?row.activity.credit-row.activity.debit:valueMode==='expense'?row.activity.debit-row.activity.credit:valueMode==='creditBalance'?row.ending.credit-row.ending.debit:row.ending.debit-row.ending.credit;
   return Math.abs(amount)>0.004;
  }).map(row=>{
   const account=row.account,amount=valueMode==='revenue'?row.activity.credit-row.activity.debit:valueMode==='expense'?row.activity.debit-row.activity.credit:valueMode==='creditBalance'?row.ending.credit-row.ending.debit:row.ending.debit-row.ending.credit;
   const depth=accountDepth(account),group=Boolean(account.isGroup);
   return h('tr',{key:account.code,className:(group?'bg-slate-50 font-bold ':'')+'border-t hover:bg-blue-50'},
    h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 hover:text-blue-950 underline text-right',style:{paddingRight:(depth*14)+'px'},onClick:()=>openStatementAccount(account.code)},account.code+' — '+account.name+(group?' · تجميعي':''))),
    h('td',{className:'p-2 text-end '+(group?'font-extrabold':'font-semibold')},fmt(amount))
   );
  });
 };
 const statementRowsWithBalance=(predicate,side,includeZero=false)=>{
  return statementAccountData.filter(row=>predicate(row.account)&&(includeZero||row.amount.debit||row.amount.credit)).map(row=>{
   const account=row.account,depth=accountDepth(account),group=Boolean(account.isGroup),debit=row.ending.debit,credit=row.ending.credit,net=side==='credit'?credit-debit:debit-credit;
   return h('tr',{key:account.code,className:(group?'bg-slate-50 font-bold ':'')+'border-t hover:bg-blue-50'},
    h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 hover:text-blue-950 underline text-right',style:{paddingRight:(depth*14)+'px'},onClick:()=>openStatementAccount(account.code)},account.code+' — '+account.name+(group?' · تجميعي':''))),
    h('td',{className:'p-2 text-end'},fmt(debit)),
    h('td',{className:'p-2 text-end'},fmt(credit)),
    h('td',{className:'p-2 text-end font-bold'},fmt(Math.abs(net))+(Math.abs(net)>0.004?(net>=0?(side==='credit'?' دائن':' مدين'):(side==='credit'?' مدين':' دائن')):''))
   );
  });
 };
 const selectedDebit=periodJournals.reduce((sum,j)=>sum+(j.lines||[]).reduce((part,line)=>part+n(line.debit),0),0);
 const selectedCredit=periodJournals.reduce((sum,j)=>sum+(j.lines||[]).reduce((part,line)=>part+n(line.credit),0),0);
 const unbalancedJournalCount=periodJournals.filter(j=>Math.abs((j.lines||[]).reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0))>0.01).length;
 const trialBalanceRows=statementAccountData.filter(row=>row.amount.debit||row.amount.credit||row.activity.debit||row.activity.credit).map(row=>{
  const account=row.account,depth=accountDepth(account),group=Boolean(account.isGroup);
  return h('tr',{key:account.code,className:(group?'bg-slate-50 font-bold ':'')+'border-t hover:bg-blue-50'},
   h('td',{className:'p-2'},account.code),
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline text-right',style:{paddingRight:(depth*12)+'px'},onClick:()=>openStatementAccount(account.code)},account.name+(group?' · إجمالي المجموعة':''))),
   h('td',{className:'p-2 text-end'},fmt(row.opening.debit)),
   h('td',{className:'p-2 text-end'},fmt(row.opening.credit)),
   h('td',{className:'p-2 text-end'},fmt(row.activity.debit)),
   h('td',{className:'p-2 text-end'},fmt(row.activity.credit)),
   h('td',{className:'p-2 text-end font-bold'},fmt(row.ending.debit)),
   h('td',{className:'p-2 text-end font-bold'},fmt(row.ending.credit))
  );
 });
 const trialBalanceSummaryTotals=Object.entries(balanceBalances).reduce((tot,[code,amount])=>{
  const activity=balances[code]||{debit:0,credit:0};
  const openingNet=n(amount.debit)-n(amount.credit)-n(activity.debit)+n(activity.credit);
  const endingNet=n(amount.debit)-n(amount.credit);
  tot.openingDebit+=Math.max(openingNet,0);
  tot.openingCredit+=Math.max(-openingNet,0);
  tot.periodDebit+=n(activity.debit);
  tot.periodCredit+=n(activity.credit);
  tot.endingDebit+=Math.max(endingNet,0);
  tot.endingCredit+=Math.max(-endingNet,0);
  return tot;
 },{openingDebit:0,openingCredit:0,periodDebit:0,periodCredit:0,endingDebit:0,endingCredit:0});
 const trialBalanceGrandTotalRow=h('tr',{key:'trial-balance-grand-total',className:'pest-statement-final-total','data-pest-statement-summary':'true'},
  h('td',{colSpan:2,className:'p-2 font-extrabold'},'الإجمالي العام'),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(trialBalanceSummaryTotals.openingDebit)),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(trialBalanceSummaryTotals.openingCredit)),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(trialBalanceSummaryTotals.periodDebit)),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(trialBalanceSummaryTotals.periodCredit)),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(trialBalanceSummaryTotals.endingDebit)),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(trialBalanceSummaryTotals.endingCredit))
 );
 const trialBalanceTotals=h('div',{className:'grid grid-cols-1 sm:grid-cols-3 gap-2'},
  metric('إجمالي الحركة المدينة',fmt(selectedDebit)),
  metric('إجمالي الحركة الدائنة',fmt(selectedCredit)),
  metric('فرق الحركة',fmt(selectedDebit-selectedCredit)),
  metric('الرصيد الختامي المدين',fmt(trialBalanceSummaryTotals.endingDebit)),
  metric('الرصيد الختامي الدائن',fmt(trialBalanceSummaryTotals.endingCredit)),
  metric('فرق ميزان المراجعة',fmt(trialBalanceSummaryTotals.endingDebit-trialBalanceSummaryTotals.endingCredit))
 );
 const trialIntegrityNote=h('div',{className:'rounded-xl border p-3 text-sm '+(Math.abs(selectedDebit-selectedCredit)>0.01||unbalancedJournalCount?'border-rose-200 bg-rose-50 text-rose-800':'border-emerald-200 bg-emerald-50 text-emerald-800')},
  h('b',null,unbalancedJournalCount?'توجد قيود غير متوازنة داخل الفترة':'فحص توازن القيود المرحّلة'),
  h('p',{className:'mt-1'},'عدد القيود المرحلة: '+periodJournals.length+' · القيود غير المتوازنة: '+unbalancedJournalCount+' · فرق إجمالي الحركة: '+fmt(selectedDebit-selectedCredit)+'.'),
  h('p',{className:'text-xs mt-1'},'يعرض التقرير القيود بحالة مرحّل فقط. هذا الفحص يختبر توازن القيود والفترة، ولا يستبدل المراجعة التفصيلية للمستندات ومطابقة الحسابات الفرعية.')
 );
 const incomeRevenueRows=statementRows(account=>account.type==='revenue'&&!account.isGroup,'revenue');
 const incomeCogsRows=statementRows(account=>isCostOfSalesAccount(account)&&!account.isGroup,'expense');
 const incomeOperatingExpenseRows=statementRows(account=>account.type==='expense'&&!account.isGroup&&!isCostOfSalesAccount(account)&&expenseStatementGroup(account)==='operating','expense');
 const incomeAdministrativeExpenseRows=statementRows(account=>account.type==='expense'&&!account.isGroup&&!isCostOfSalesAccount(account)&&expenseStatementGroup(account)==='administrative','expense');
 const incomeFinanceExpenseRows=statementRows(account=>account.type==='expense'&&!account.isGroup&&!isCostOfSalesAccount(account)&&expenseStatementGroup(account)==='finance','expense');
 const incomeUnclassifiedExpenseRows=statementRows(account=>account.type==='expense'&&!account.isGroup&&!isCostOfSalesAccount(account)&&expenseStatementGroup(account)==='unclassified','expense');
 const expenseSourceAudit=flat.filter(line=>{
  const account=accounts.find(item=>String(item.code)===String(line.accountCode));
  return account&&account.type==='expense'&&!isCostOfSalesAccount(account);
 });
 const expenseSourceTotal=expenseSourceAudit.reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const custodyExpenseTotal=expenseSourceAudit.filter(line=>line.sourceType==='cashCustody').reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const invoiceExpenseTotal=expenseSourceAudit.filter(line=>line.sourceType==='invoice').reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const voucherExpenseTotal=expenseSourceAudit.filter(line=>line.sourceType==='cash'||line.sourceType==='bankLine').reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const partnerCurrentCorrectionTotal=expenseSourceAudit.filter(line=>line.sourceType==='partnerCurrentAccountExpenseCorrection'||(line.sourceType==='partnerCurrentAccountTransfer'&&line.transferTreatment==='personalWithdrawal')).reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const manualExpenseTotal=expenseSourceAudit.filter(line=>!['cashCustody','invoice','cash','bankLine','partnerCurrentAccountExpenseCorrection'].includes(line.sourceType)&&!(line.sourceType==='partnerCurrentAccountTransfer'&&line.transferTreatment==='personalWithdrawal')).reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const expenseSourceRows=expenseSourceAudit.slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.journalId||'').localeCompare(String(b.journalId||''))).map((line,index)=>{
  const account=accounts.find(item=>String(item.code)===String(line.accountCode)),sourceDocument=documents.find(item=>String(item.id)===String(line.sourceId));
  let sourceLabel='مصدر غير محدد';
  if(line.sourceType==='cashCustody')sourceLabel='ترحيل تلقائي من العهدة الشخصية إلى الحساب 6100';
  else if(line.sourceType==='invoice')sourceLabel=(sourceDocument&&sourceDocument.invoiceType==='sales'?'فاتورة مبيعات':'فاتورة مشتريات')+' — '+(sourceDocument&&sourceDocument.number||line.reference||line.sourceId||'');
  else if(line.sourceType==='cash')sourceLabel='سند خزينة — '+(sourceDocument&&(sourceDocument.number||sourceDocument.reference)||line.reference||'');
  else if(line.sourceType==='bankLine')sourceLabel='حركة كشف بنك — '+(sourceDocument&&(sourceDocument.number||sourceDocument.reference)||line.reference||'');
  else if(line.sourceType==='partnerCurrentAccountExpenseCorrection')sourceLabel='قيد تصحيح سحب شخصي على جاري الشريك — عكس مصروف غير متعلق بنشاط الشركة';
  else if(line.sourceType==='partnerCurrentAccountTransfer'&&line.transferTreatment==='personalWithdrawal')sourceLabel='إعادة تصنيف سحب شخصي على جاري الشريك — لا يمثل مصروفًا للشركة';
  else if(line.sourceType==='manual')sourceLabel='قيد يومية يدوي';
  else if(line.sourceType==='projectEvent')sourceLabel='حدث مشروع';
  else if(line.sourceType)sourceLabel=String(line.sourceType);
  const amount=n(line.debit)-n(line.credit);
  return h('tr',Object.assign({key:String(line.journalId)+'-'+String(line.lineNo||index),className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
   h('td',{className:'p-2 whitespace-nowrap'},line.date||'—'),
   h('td',{className:'p-2'},h('button',{type:'button',className:'font-bold text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||line.journalId||'—')),
   h('td',{className:'p-2'},line.accountCode+' — '+(account&&account.name||'')),
   h('td',{className:'p-2 min-w-[180px]'},statementDescriptionLink(line,line.description||line.journalDescription)),
   h('td',{className:'p-2 min-w-[190px]'},sourceLabel),
   h('td',{className:'p-2'},line.reference||'—'),
   h('td',{className:'p-2 text-end font-bold'},fmt(amount))
  );
 });
 const partnerCurrentCorrectionCounts=partnerCurrentAccounts.reduce((tot,account)=>{
  (account.transactions||[]).forEach(transaction=>{
   const marker=transaction.partnerCurrentAccountTransfer||{};
   if(transaction.type!=='expense'||marker.active!==true||marker.transferTreatment==='personalWithdrawal'||marker.expenseCorrectionStatus==='posted')return;
   if(marker.expenseCorrectionPendingJournalId||marker.expenseCorrectionStatus==='pending_review')tot.pending++;
   else tot.needed++;
  });
  return tot;
 },{needed:0,pending:0});
 const inventoryPurchaseAudit=flat.filter(line=>line.sourceType==='invoice'&&String(line.accountCode)==='1300'&&n(line.debit)>0&&n(line.credit)===0);
 const inventoryPurchaseTotal=inventoryPurchaseAudit.reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const inventoryPurchaseInvoiceCount=new Set(inventoryPurchaseAudit.map(line=>String(line.sourceId||'')).filter(Boolean)).size;
 const inventoryPurchaseRows=inventoryPurchaseAudit.map((line,index)=>{
  const sourceDocument=documents.find(item=>String(item.id)===String(line.sourceId));
  return h('tr',Object.assign({key:String(line.journalId)+'-'+String(line.lineNo||index),className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
   h('td',{className:'p-2 whitespace-nowrap'},line.date||'—'),
   h('td',{className:'p-2'},h('button',{type:'button',className:'font-bold text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||line.journalId||'—')),
   h('td',{className:'p-2'},sourceDocument&&sourceDocument.number||line.reference||line.sourceId||'—'),
   h('td',{className:'p-2'},(line.itemCode?line.itemCode+' — ':'')+(line.description||'بند مخزني')),
   h('td',{className:'p-2 text-end font-bold'},fmt(n(line.debit)-n(line.credit)))
  );
 });
 const expenseSourceDifference=otherExpenses-expenseSourceTotal;
 const vatNetBalanceSheetRow=vatNetReceivable>0.005
  ?h('tr',{key:'vat-net-asset',className:'border-t bg-slate-50 font-bold'},h('td',{className:'p-2'},'صافي ضريبة القيمة المضافة (مدخلات ومخرجات وسدادات)'),h('td',{className:'p-2 text-end'},fmt(vatNetReceivable)),h('td',{className:'p-2 text-end'},fmt(0)),h('td',{className:'p-2 text-end font-bold'},fmt(vatNetReceivable)+' مدين'))
  :null;
 const balanceAssetRows=statementRowsWithBalance(account=>account.type==='asset'&&!account.isGroup&&!vatAccountCodes.has(String(account.code)),'debit',true).concat(vatNetBalanceSheetRow?[vatNetBalanceSheetRow]:[]);

 const inventoryStatementRows=(()=>{
  const balanceTree=master.inventory&&master.inventory.balances||{},names=new Map(items.map(item=>[String(item.code),item.name]));
  return Object.entries(balanceTree).flatMap(([warehouseCode,warehouseRows])=>Object.entries(warehouseRows||{})
   .filter(([,stock])=>stock&&(Math.abs(n(stock.quantity))>0.005||Math.abs(n(stock.value))>0.01))
   .map(([itemCode,stock])=>({warehouseCode,itemCode,name:names.get(String(itemCode))||"صنف غير موجود بالدليل",quantity:n(stock.quantity),averageCost:n(stock.averageCost),value:n(stock.value)})));
 })();
 const inventorySubledgerValue=inventoryStatementRows.reduce((sum,row)=>sum+row.value,0);
 const inventoryControlAccount=balanceTrial.find(row=>String(row.account.code)==="1300");
 const inventoryLedgerBalance=inventoryControlAccount?n(inventoryControlAccount.amount.debit)-n(inventoryControlAccount.amount.credit):0;
 const inventoryStatementDifference=inventorySubledgerValue-inventoryLedgerBalance;
 const inventoryStatementReconciliationPanel=()=>panel("مطابقة قيمة المخزون مع حساب الأستاذ 1300","تعرض أرصدة الكميات والقيم الفعلية من المخازن، وتقارنها برصيد حساب المخزون في الأستاذ العام. فرق المطابقة لا يُضم تلقائيًا إلى إجمالي الأصول حتى لا تُعرض قيمة مزدوجة أو غير معتمدة.",h("div",{className:"space-y-3"},
  h("div",{className:"grid grid-cols-1 md:grid-cols-3 gap-2"},
   metric("قيمة المخزون في المخازن",fmt(inventorySubledgerValue)),metric("رصيد حساب 1300 في الأستاذ",fmt(inventoryLedgerBalance)),metric("فرق المطابقة",fmt(inventoryStatementDifference))
  ),
  Math.abs(inventoryStatementDifference)>0.01?h("div",{className:"rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"},"يوجد فرق بين رصيد حركة المخازن وحساب 1300. راجع حركة المخزن ونفّذ تعديلًا أو تصفيرًا، ثم اعتمد قيد التسوية من قائمة المراجعة حتى يظهر الرصيد بالقيمة الصحيحة في إجمالي الأصول."):h("div",{className:"rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"},"قيمة المخزون متطابقة مع حساب 1300."),
  table(["المخزن","كود الصنف","اسم الصنف","الكمية","متوسط التكلفة","القيمة"],inventoryStatementRows.map(row=>h("tr",{key:row.warehouseCode+"|"+row.itemCode,className:"border-t"},h("td",{className:"p-2"},row.warehouseCode),h("td",{className:"p-2"},row.itemCode),h("td",{className:"p-2"},row.name),h("td",{className:"p-2 text-end"},fmt(row.quantity)),h("td",{className:"p-2 text-end"},fmt(row.averageCost)),h("td",{className:"p-2 text-end font-bold"},fmt(row.value))))),
  button("فتح حركة المخزن لتصحيح الرصيد",()=>setTab("inventory"),"muted",!canFinance("inventory","view"))
 ));

 const vatNetLiabilitySheetRow=vatNetPayable>0.005
  ?h('tr',{key:'vat-net-liability',className:'border-t bg-slate-50 font-bold'},h('td',{className:'p-2'},'صافي ضريبة القيمة المضافة (مدخلات ومخرجات وسدادات)'),h('td',{className:'p-2 text-end'},fmt(0)),h('td',{className:'p-2 text-end'},fmt(vatNetPayable)),h('td',{className:'p-2 text-end font-bold'},fmt(vatNetPayable)+' دائن'))
  :null;
 const balanceLiabilityRows=statementRowsWithBalance(account=>account.type==='liability'&&!account.isGroup&&!vatAccountCodes.has(String(account.code)),'credit',true).concat(vatNetLiabilitySheetRow?[vatNetLiabilitySheetRow]:[]);
 const balanceEquityRows=statementRowsWithBalance(account=>account.type==='equity'&&!account.isGroup,'credit',true);
 const incomeTaxSourceMap=new Map(documents.map(document=>[String(document.id),document]));
 const incomeTaxLines=periodJournals.flatMap(journal=>(journal.lines||[]).map((line,index)=>({journal,line,index,source:incomeTaxSourceMap.get(String(journal.sourceId||"")),taxType:financialTaxTypeForLine(line)})).filter(item=>["vat_input","vat_output","withholding","addition","withholding_addition"].includes(item.taxType)));
 const incomeVatLineSummary=taxType=>incomeTaxLines.filter(item=>item.taxType===String(taxType)).reduce((sum,item)=>({debit:sum.debit+n(item.line.debit),credit:sum.credit+n(item.line.credit)}),{debit:0,credit:0});
 const incomeVatInputCurrent=incomeVatLineSummary("vat_input"),incomeVatOutputCurrent=incomeVatLineSummary("vat_output"),incomeWithholdingCurrent=incomeVatLineSummary("withholding"),incomeAdditionCurrent=incomeVatLineSummary("addition"),incomeCombinedTaxCurrent=incomeVatLineSummary("withholding_addition");
 const incomeVatTaxRows=incomeTaxLines.sort((a,b)=>String(a.journal.date||"").localeCompare(String(b.journal.date||""))||String(a.journal.number||a.journal.id).localeCompare(String(b.journal.number||b.journal.id))).map(item=>{
  const code=String(item.line.accountCode),movement=item.source&&item.source.movementType||"",description=item.line.description||item.journal.description||"",account=accounts.find(candidate=>String(candidate.code)===code),typeLabel=({vat_input:"ضريبة مدخلات",vat_output:"ضريبة مخرجات",withholding:"ضريبة خصم",addition:"ضريبة إضافة",withholding_addition:"سداد / تسوية خصم وإضافة"})[item.taxType]||"حركة ضريبية",label=item.taxType==="vat_input"&&n(item.line.credit)>0?"رد / تسوية ضريبة مدخلات":item.taxType==="vat_output"&&movement==="tax_payment"?"سداد قيمة مضافة":item.taxType==="vat_output"&&n(item.line.debit)>0?"تسوية / سداد مخرجات":typeLabel;
  return h("tr",{key:String(item.journal.id)+"-"+item.index,className:"border-t hover:bg-blue-50"},h("td",{className:"p-2 whitespace-nowrap"},item.journal.date||"—"),h("td",{className:"p-2"},h("button",{type:"button",className:"font-bold text-blue-700 underline",onClick:()=>openStatementJournal(item.journal.id)},item.journal.number||item.journal.id)),h("td",{className:"p-2"},code+" — "+(account&&account.name||"حساب ضريبي غير معرف")+" / "+label),h("td",{className:"p-2"},item.source&&(item.source.number||item.source.reference)||item.journal.reference||"—"),h("td",{className:"p-2 min-w-[220px]"},description),h("td",{className:"p-2 text-end"},fmt(item.line.debit)),h("td",{className:"p-2 text-end"},fmt(item.line.credit)));
 });
 const incomeVatJournalMovement=journal=>(journal.lines||[]).reduce((sum,line)=>["vat_input","vat_output"].includes(financialTaxTypeForLine(line))?sum+n(line.debit)-n(line.credit):sum,0);
 const incomeVatOpening=balanceJournals.filter(journal=>String(journal.date||"")<(period.from||"0000-00")+"-01").reduce((sum,journal)=>sum+incomeVatJournalMovement(journal),0);
 const incomeVatClosing=balanceJournals.reduce((sum,journal)=>sum+incomeVatJournalMovement(journal),0);
 const incomeTaxMetric=(label,value,target)=>h("button",{type:"button",className:"rounded-xl border bg-white p-3 text-start hover:border-blue-400 hover:bg-blue-50",onClick:()=>target==="tax"?setTab("tax"):openStatementAccount(target)},h("div",{className:"text-xs text-slate-500"},label),h("div",{className:"mt-1 text-base font-extrabold"},fmt(value)),h("div",{className:"mt-1 text-[10px] text-blue-700"},target==="tax"?"فتح تقرير الضرائب":"فتح كشف الحساب "+target));
 const incomeStatementContent=()=> {
  const sectionRow=label=>h('tr',{className:'pest-statement-section-main'},h('td',{colSpan:2,className:'p-3'},h('span',{className:'pest-statement-section-label'},label)));
  const summaryRow=(label,value,emphasis)=>{
   const final=label.includes('صافي الدخل')||label.includes('صافي الربح'),major=label==='إجمالي الإيرادات'||label==='إجمالي المصروفات بخلاف تكلفة المبيعات';
   return h('tr',{className:final?'pest-statement-final-total':major?'pest-statement-total':emphasis?'pest-statement-total':'pest-statement-subtotal','data-pest-statement-summary':'true'},h('td',{className:'p-2'},label),h('td',{className:'p-2 text-end tabular-nums'},fmt(value)));
  };
  const incomeRows=[
   sectionRow('الإيرادات'),...incomeRevenueRows,summaryRow('إجمالي الإيرادات',revenue,true),
   sectionRow('تكلفة المبيعات'),...incomeCogsRows,summaryRow('إجمالي تكلفة المبيعات',costOfSales,false),summaryRow('مجمل الربح',grossProfit,true),
   sectionRow('المصروفات التشغيلية'),...incomeOperatingExpenseRows,summaryRow('إجمالي المصروفات التشغيلية',operatingExpenses,false),
   sectionRow('المصروفات الإدارية والعمومية'),...incomeAdministrativeExpenseRows,summaryRow('إجمالي المصروفات الإدارية والعمومية',administrativeExpenses,false),
   sectionRow('المصروفات التمويلية والبنكية'),...incomeFinanceExpenseRows,summaryRow('إجمالي المصروفات التمويلية',financeExpenses,false),
   sectionRow('المصروفات غير المصنفة — للمراجعة'),...incomeUnclassifiedExpenseRows,summaryRow('إجمالي المصروفات غير المصنفة',unclassifiedExpenses,false),
   summaryRow('إجمالي المصروفات بخلاف تكلفة المبيعات',otherExpenses,true)
  ];
  const incomeNetIncomeRow=summaryRow('صافي الدخل (الربح / الخسارة)',profit,true);
  const partnerNotice=partnerCurrentCorrectionCounts.needed||partnerCurrentCorrectionCounts.pending
   ?h('div',{className:'rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 space-y-1'},
     h('div',{className:'font-bold'},'مراجعة سحوبات الشركاء قبل اعتماد نتيجة الفترة'),
     partnerCurrentCorrectionCounts.needed?h('p',null,'يوجد '+partnerCurrentCorrectionCounts.needed+' حركة مصروف قديمة محولة إلى جاري الشريك لم يُرحّل لها قيد تصحيح بعد.'):null,
     partnerCurrentCorrectionCounts.pending?h('p',null,'يوجد '+partnerCurrentCorrectionCounts.pending+' قيد تصحيح بانتظار المراجعة والاعتماد.'):null,
     button('فتح جاري الشركاء لمعالجة الحركات',()=>setTab('partnerCurrent'),'muted')
    ):null;
  const taxExplanationRows=[
   ['ضريبة مدخلات المشتريات — مدين',incomeVatInputCurrent.debit],['مردودات / تسويات المدخلات — دائن',incomeVatInputCurrent.credit],
   ['ضريبة مخرجات المبيعات — دائن',incomeVatOutputCurrent.credit],['تسويات / سداد المخرجات — مدين',incomeVatOutputCurrent.debit],
   ['ضريبة الخصم — مدين / لصالح الشركة',incomeWithholdingCurrent.debit],['ضريبة الخصم — دائن / مستحقة',incomeWithholdingCurrent.credit],
   ['ضريبة الإضافة — مدين / لصالح الشركة',incomeAdditionCurrent.debit],['ضريبة الإضافة — دائن / مستحقة',incomeAdditionCurrent.credit],
   ['سداد / تسوية خصم وإضافة — 2120 مدين',incomeCombinedTaxCurrent.debit],['خصم وإضافة — 2120 دائن',incomeCombinedTaxCurrent.credit],
   ['صافي موقف القيمة المضافة — كل الأكواد المرتبطة',incomeVatClosing]
  ].map((row,index)=>h('tr',{key:'tax-summary-'+index},h('td',{className:'p-2'},row[0]),h('td',{className:'p-2 text-end'},fmt(row[1]))));
  return h('div',{className:'space-y-3'},
   h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2 pest-statement-kpis'},metric('إجمالي الإيرادات',fmt(revenue)),metric('تكلفة المبيعات',fmt(costOfSales)),metric('مجمل الربح',fmt(grossProfit)),metric('صافي الدخل',fmt(profit))),
   partnerNotice,
   panel('قائمة الدخل — جدول موحد','جدول متصل يعرض الإيرادات وتكلفة المبيعات والمصروفات والنتيجة النهائية دون تفكيك القائمة إلى لوحات منفصلة.',table(['البيان / الحساب','القيمة'],incomeRows,null,Object.assign({},statementTableOptions,{finalSummaryRow:incomeNetIncomeRow})),{expandedByDefault:true}),
   panel('إيضاحات ومراجعة قائمة الدخل','هذه التفاصيل للتفسير والمطابقة ولا تكرر مبالغ القائمة ولا تغيّر نتيجة الأعمال.',h('div',{className:'space-y-3'},
    panel("موقف الضرائب — إيضاح مستقل داخل قائمة الدخل","إيضاح رقابي مفصل لحركة الضريبة من القيود المرحلة. هذه الأرصدة ضريبية/ميزانية ولا تُضاف إلى الإيرادات أو المصروفات ولا تغيّر صافي الربح.",h("div",{className:"space-y-3"},
     h("div",{className:"grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2"},
      incomeTaxMetric("ضريبة مدخلات المشتريات — جميع الأكواد",incomeVatInputCurrent.debit,"tax"),
      incomeTaxMetric("مردودات / تسويات المدخلات",incomeVatInputCurrent.credit,"tax"),
      incomeTaxMetric("ضريبة مخرجات المبيعات — جميع الأكواد",incomeVatOutputCurrent.credit,"tax"),
      incomeTaxMetric("تسويات / سداد المخرجات",incomeVatOutputCurrent.debit,"tax"),
      incomeTaxMetric("ضريبة الخصم — مدين لصالح الشركة",incomeWithholdingCurrent.debit,"tax"),
      incomeTaxMetric("ضريبة الخصم — دائن مستحقة",incomeWithholdingCurrent.credit,"tax"),
      incomeTaxMetric("ضريبة الإضافة — مدين لصالح الشركة",incomeAdditionCurrent.debit,"tax"),
      incomeTaxMetric("ضريبة الإضافة — دائن مستحقة",incomeAdditionCurrent.credit,"tax"),
      incomeTaxMetric("سداد / تسوية خصم وإضافة — 2120",incomeCombinedTaxCurrent.debit,"tax"),
      incomeTaxMetric("صافي موقف القيمة المضافة — كل الأكواد",incomeVatClosing,"tax")
     ),
     h("div",{className:"rounded-lg border bg-slate-50 p-3 text-sm space-y-1"},
      h("div",{className:"font-bold"},"رصيد بداية الفترة: "+fmt(incomeVatOpening)+(incomeVatOpening>=0?" مدين":" دائن")),
      h("div",null,"صافي حركة الفترة: "+fmt(incomeVatClosing-incomeVatOpening)),
      h("div",{className:"font-extrabold"},"رصيد الإقفال: "+fmt(Math.abs(incomeVatClosing))+(incomeVatClosing>=0?" مدين":" دائن"))
     ),
     h("p",{className:"text-xs text-slate-600"},"اضغط أي مؤشر لفتح كشف الحساب المرتبط. واضغط رقم القيد في الجدول لعرض مستند السداد أو الفاتورة والقيد بالكامل."),
     table(["التاريخ","رقم القيد","نوع الحركة / الحساب","المستند المرجعي","البيان","مدين","دائن"],incomeVatTaxRows.length?incomeVatTaxRows:[h("tr",{key:"no-tax"},h("td",{colSpan:7,className:"p-4 text-center text-slate-400"},"لا توجد حركات ضريبية مرحّلة في الفترة المحددة."))]),
     table(["مؤشر ضريبي","القيمة"],taxExplanationRows)
    )),
    h('div',{className:'rounded-lg border bg-slate-50 p-3 text-sm'},h('b',null,'فواتير المشتريات المخزنية'),h('p',{className:'mt-1'},'الفواتير التي رُحّلت إلى حساب المخزون 1300 تظهر ضمن الأصول ولا تدخل تكلفة المبيعات أو المصروفات عند الشراء.'),h('p',null,'عدد الفواتير: '+inventoryPurchaseInvoiceCount+' · إجمالي الإضافة للمخزون: '+fmt(inventoryPurchaseTotal))),
    table(['التاريخ','رقم القيد','رقم الفاتورة','الصنف / البيان','قيمة الإضافة للمخزون'],inventoryPurchaseRows),
    h('div',{className:'rounded-lg border p-3 text-sm '+(Math.abs(expenseSourceDifference)>0.01||Math.abs(expenseCategoryDifference)>0.01?'border-rose-300 bg-rose-50':'border-emerald-200 bg-emerald-50')},h('b',null,'مطابقة مصروفات قائمة الدخل مع مصادر القيود'),h('p',{className:'mt-1'},'مصروفات قائمة الدخل: '+fmt(otherExpenses)+' · مجموع سطور المصروفات بالقيود: '+fmt(expenseSourceTotal)+' · الفرق: '+fmt(expenseSourceDifference)),h('p',null,'فرق تصنيف مجموعات المصروفات: '+fmt(expenseCategoryDifference))),
    table(['التاريخ','رقم القيد','الحساب','البيان','مصدر الحركة','المرجع','صافي المصروف'],expenseSourceRows)
   )),
   h('p',{className:'text-xs text-slate-500'},'الحسابات غير المصنفة ظاهرة كقسم مستقل للمراجعة، ولا يتم افتراض تبعيتها للمصروفات التشغيلية أو الإدارية. اضغط أي حساب لفتح كشفه التاريخي.')
  );
 };
 const invoicePostingReconciliationPanel=()=>{
  const invoiceDocuments=documents.filter(doc=>doc&&doc.type==="invoice"&&!["deleted","cancelled"].includes(String(doc.status||"")));
  const journalById=new Map(),journalBySource=new Map();
  [...journalRecords,...balanceJournals].forEach(journal=>{
   if(!journal||journal.status!=="posted")return;
   const journalId=String(journal.id||"");
   if(journalId)journalById.set(journalId,journal);
   if(journal.sourceType==="invoice"&&journal.sourceId)journalBySource.set(String(journal.sourceId),journal);
  });
  const balanceJournalIds=new Set(balanceJournals.map(journal=>String(journal&&journal.id||"")));
  const invoiceDiagnostics=invoiceDocuments.map(doc=>{
   const posted=String(doc.status||"")==="posted";
   const journal=(doc.journalId&&journalById.get(String(doc.journalId)))||journalBySource.get(String(doc.id||""))||null;
   const issues=[];
   if(posted){
    if(!journal||journal.status!=="posted"){
     issues.push("حالة الفاتورة مرحّلة لكن القيد المرحّل المرتبط بها غير موجود في سجلات القيود.");
    }else{
     const lines=Array.isArray(journal.lines)?journal.lines:[];
     const purchase=doc.invoiceType==="purchase";
     const hasLine=(code,side)=>lines.some(line=>String(line.accountCode)===code&&n(line[side])>0.005);
     const vatAmount=n(doc.totals&&doc.totals.vat!==undefined?doc.totals.vat:doc.taxAmount);
     if(purchase){
      const supplierLines=lines.filter(line=>String(line.accountCode)==="281"&&n(line.credit)>0.005);
      if(!supplierLines.length)issues.push("لا يوجد طرف دائن على حساب الموردين 281.");
      else if(doc.partyId&&!supplierLines.some(line=>String(line.partyId||"")===String(doc.partyId)))issues.push("قيد الموردين 281 لا يحمل كود المورد الصحيح في الأستاذ المساعد.");
      const stockLines=Array.isArray(doc.lines)?doc.lines.filter(line=>line&&line.kind==="stock"):[];
      const expectedStockValue=stockLines.reduce((sum,line)=>sum+Math.max(0,n(line.quantity)*n(line.unitPrice)-n(line.discount)),0);
      if(expectedStockValue>0.01&&!hasLine("1300","debit"))issues.push("الفاتورة بها أصناف مخزنية لكن القيد لا يثبت مدينًا على المخزون 1300.");
      if(vatAmount>0.01&&!hasLine("1410","debit"))issues.push("ضريبة المدخلات موجودة بالفاتورة لكن لا يوجد قيد على 1410.");
     }else if(doc.invoiceType==="sales"){
      const receivableLines=lines.filter(line=>String(line.accountCode)==="1210"&&n(line.debit)>0.005);
      if(!receivableLines.length)issues.push("لا يوجد طرف مدين على حساب العملاء 1210.");
      else if(doc.partyId&&!receivableLines.some(line=>String(line.partyId||"")===String(doc.partyId)))issues.push("قيد العملاء 1210 لا يحمل كود العميل الصحيح في الأستاذ المساعد.");
      if(vatAmount>0.01&&!hasLine("2110","credit"))issues.push("ضريبة المخرجات موجودة بالفاتورة لكن لا يوجد قيد على 2110.");
     }
    }
   }
   const total=n(doc.totals&&doc.totals.total!==undefined?doc.totals.total:doc.total);
   const statusLabel=({
    posted:"مرحّلة",pending_review:"بانتظار المراجعة",duplicate_review:"تكرار محتمل",
    needs_correction:"تحتاج تصحيح",returned_to_creator:"معادة للمنشئ",
    assigned:"محولة للاستكمال",draft:"مسودة",rejected:"مرفوضة",
    cancelled:"ملغاة",deleted:"محذوفة",reversed:"معكوسة محاسبيًا"
   })[String(doc.status||"")]||String(doc.status||"غير محددة");
   const outsideBalanceRange=Boolean(posted&&journal&&!balanceJournalIds.has(String(journal.id||"")));
   const observation=!posted
    ?"لا يوجد أثر محاسبي قبل الاعتماد والترحيل."
    :issues.length?issues.join("؛ ")
    :outsideBalanceRange?"القيد مرحّل، لكنه خارج النطاق التراكمي المعروض حاليًا."
    :"القيد وحساباته الأساسية سليمة.";
   return {doc,posted,journal,issues,total,statusLabel,outsideBalanceRange,observation};
  });
  const excludedStatuses=new Set(["rejected","cancelled","deleted","reversed"]);
  const unpostedInvoices=invoiceDiagnostics.filter(row=>!row.posted&&!excludedStatuses.has(String(row.doc.status||"")));
  const postedInvoices=invoiceDiagnostics.filter(row=>row.posted);
  const postingIssueRows=invoiceDiagnostics.filter(row=>row.posted&&row.issues.length>0);
  const outsideRangeCount=invoiceDiagnostics.filter(row=>row.outsideBalanceRange&&!row.issues.length).length;
  const unpostedInvoiceTotal=unpostedInvoices.reduce((sum,row)=>sum+row.total,0);
  const exceptionRows=invoiceDiagnostics.filter(row=>!row.posted||row.issues.length>0||row.outsideBalanceRange).slice(0,30).map((row,index)=>{
   const doc=row.doc;
   return h("tr",{key:doc.id||index,className:"border-t"},
    h("td",{className:"p-2 whitespace-nowrap"},doc.date||"—"),
    h("td",{className:"p-2 font-bold"},h("button",{type:"button",className:"text-blue-700 underline font-extrabold whitespace-nowrap",title:"فتح شاشة اتخاذ القرار لهذه الفاتورة",onClick:()=>void openInvoiceDiagnostic(row)},doc.number||doc.id||"فتح الفاتورة")),
    h("td",{className:"p-2"},doc.invoiceType==="purchase"?"مشتريات":"مبيعات"),
    h("td",{className:"p-2"},doc.partyName||doc.partyId||"—"),
    h("td",{className:"p-2 text-end"},fmt(row.total)),
    h("td",{className:"p-2"},row.statusLabel),
    h("td",{className:"p-2"},row.journal&&(row.journal.number||row.journal.id)||doc.journalId||"—"),
    h("td",{className:"p-2 min-w-[240px] text-xs"},row.observation)
   );
  });
  const note=invoiceDocuments.length===0
   ?"لم تصل فواتير إلى شاشة الفحص. تأكد من صلاحية عرض الفواتير ثم حدّث البيانات."
   :unpostedInvoices.length
    ?"توجد فواتير محفوظة لم تُرحّل بعد. هذه الفواتير لا تزيد المخزون ولا تثبت رصيد الموردين أو العملاء أو ضريبة القيمة المضافة قبل اعتمادها من شاشة المراجعة."
    :postingIssueRows.length
     ?"توجد فواتير حالتها مرحّلة لكن قيدها أو أحد حساباتها الأساسية لا يطابق الفاتورة؛ راجع التفاصيل قبل اعتماد القوائم."
     :"تم فحص حالات الفواتير والقيود المرتبطة بها. أي قيد خارج النطاق التراكمي الحالي لن يدخل في أرصدة هذه القائمة.";
  return panel("مطابقة الفواتير مع القيود والأرصدة","فحص حالة كل فاتورة وربطها بالقيد المرحّل، مع مراجعة حساب المخزون والموردين والعملاء وضريبة القيمة المضافة.",h("div",{className:"space-y-3"},
   h("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-2"},
    metric("إجمالي الفواتير",String(invoiceDocuments.length)),
    metric("فواتير غير مرحلة",String(unpostedInvoices.length)),
    metric("قيمة الفواتير غير المرحلة",fmt(unpostedInvoiceTotal)),
    metric("فواتير مرحّلة",String(postedInvoices.length))
   ),
   h("div",{className:"rounded-lg border p-3 text-sm "+(unpostedInvoices.length||postingIssueRows.length?"border-amber-300 bg-amber-50 text-amber-900":"border-slate-200 bg-slate-50 text-slate-700")},note),
   postingIssueRows.length?h("div",{className:"text-sm font-bold text-rose-700"},"فواتير مرحّلة بها خلل في الربط: "+postingIssueRows.length):null,
   outsideRangeCount?h("div",{className:"text-xs text-slate-600"},"فواتير مرحّلة خارج نطاق الأرصدة التراكمية الحالي: "+outsideRangeCount):null,
   exceptionRows.length
    ?table(["التاريخ","رقم الفاتورة","النوع","الطرف","الإجمالي","الحالة","رقم القيد","نتيجة الفحص"],exceptionRows)
    :h("div",{className:"rounded-lg border border-dashed p-3 text-sm text-slate-500"},"لا توجد فواتير غير مرحلة أو بها اختلافات في الربط."),
   h("div",{className:"text-xs text-slate-500"},"لا ينشئ هذا الفحص قيود تسوية تلقائية ولا يغير أي رصيد؛ وظيفته تحديد مصدر الفرق فقط.")
  ));
 };
 const controlSubledgerAuditRows=accounts.filter(account=>account.subledgerType&&!account.isGroup).map(account=>{
  const gl=balanceBalances[String(account.code)]||{debit:0,credit:0};
  const analytic=balanceFlat.filter(line=>String(line.accountCode)===String(account.code)&&String(line.partyType||"")===String(account.subledgerType)&&String(line.partyId||""));
  const subDebit=analytic.reduce((sum,line)=>sum+n(line.debit),0),subCredit=analytic.reduce((sum,line)=>sum+n(line.credit),0);
  return {account,glDebit:n(gl.debit),glCredit:n(gl.credit),subDebit,subCredit,debitDifference:n(gl.debit)-subDebit,creditDifference:n(gl.credit)-subCredit,count:analytic.length};
 });
 const controlSubledgerMismatchCount=controlSubledgerAuditRows.filter(row=>Math.abs(row.debitDifference)>0.01||Math.abs(row.creditDifference)>0.01).length;
 const controlSubledgerIntegrityPanel=()=>panel('مطابقة الحسابات الرقابية مع الأستاذ المساعد','يجب أن يساوي إجمالي حركة كل حساب رقابي مجموع حركات الأطراف التحليلية المسجلة عليه. الفرق يشير إلى قيد بلا طرف تحليلي أو إلى نقص في ترحيل الأستاذ المساعد.',h('div',{className:'space-y-2'},
  controlSubledgerMismatchCount?h('div',{className:'rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900'},'توجد '+controlSubledgerMismatchCount+' حسابات رقابية تحتاج إلى مراجعة. لا تعتمد أرصدة الموردين أو العملاء أو العاملين قبل فحص الفروق.'):h('div',{className:'rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800'},'حركة الحسابات الرقابية متطابقة مع مجموع الأطراف التحليلية المسجلة على القيود المرحلة.'),
  table(['كود الحساب','الحساب الرقابي','نوع الأستاذ المساعد','مدين الأستاذ العام','مدين الأطراف','فرق المدين','دائن الأستاذ العام','دائن الأطراف','فرق الدائن','عدد السطور'],controlSubledgerAuditRows.map(row=>h('tr',{key:row.account.code,className:'border-t'},
   h('td',{className:'p-2'},row.account.code),
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-semibold',onClick:()=>openStatementAccount(row.account.code)},row.account.name)),
   h('td',{className:'p-2'},row.account.subledgerType),
   h('td',{className:'p-2 text-end'},fmt(row.glDebit)),
   h('td',{className:'p-2 text-end'},fmt(row.subDebit)),
   h('td',{className:'p-2 text-end font-bold '+(Math.abs(row.debitDifference)>0.01?'text-rose-700':'')},fmt(row.debitDifference)),
   h('td',{className:'p-2 text-end'},fmt(row.glCredit)),
   h('td',{className:'p-2 text-end'},fmt(row.subCredit)),
   h('td',{className:'p-2 text-end font-bold '+(Math.abs(row.creditDifference)>0.01?'text-rose-700':'')},fmt(row.creditDifference)),
   h('td',{className:'p-2 text-center'},String(row.count))
  )))
 ));
const criticalAccountConfiguration=[
  {code:"1210",type:"asset",nature:"debit",subledgerType:"customer",label:"العملاء"},
  {code:"1240",type:"asset",nature:"debit",subledgerType:"vendor",label:"دفعات مقدمة للموردين"},
  {code:"1300",type:"asset",nature:"debit",label:"المخزون"},
  {code:"1410",type:"asset",nature:"debit",label:"ضريبة القيمة المضافة - مدخلات"},
  {code:"2110",type:"liability",nature:"credit",label:"ضريبة القيمة المضافة - مخرجات"},
  {code:"2120",type:"liability",nature:"credit",label:"ضرائب الخصم والإضافة المستحقة"},
  {code:"2150",type:"liability",nature:"credit",subledgerType:"financingParty",label:"تمويل وقروض من الشركاء والغير"},
  {code:"2130",type:"liability",nature:"credit",subledgerType:"customer",label:"دفعات مقدمة من العملاء"},
  {code:"281",type:"liability",nature:"credit",subledgerType:"vendor",label:"الموردون"}
 ];
 const criticalAccountAuditRows=criticalAccountConfiguration.map(expected=>{
  const actual=accounts.find(account=>String(account.code)===expected.code);
  const issues=[];
  if(!actual)issues.push("الحساب غير موجود");
  else{
   if(String(actual.type||"")!==expected.type)issues.push("نوع الحساب يجب أن يكون "+expected.type);
   if(String(actual.nature||"")!==expected.nature)issues.push("طبيعة الحساب يجب أن تكون "+expected.nature);
   if(expected.subledgerType&&String(actual.subledgerType||"")!==expected.subledgerType)issues.push("نوع الأستاذ المساعد يجب أن يكون "+expected.subledgerType);
   if(actual.isGroup)issues.push("الحساب لا يجوز أن يكون تجميعيًا");
  }
  return {expected,actual,issues,status:issues.length?"mismatch":"ok"};
 });
 const criticalAccountMismatchCount=criticalAccountAuditRows.filter(row=>row.status!=="ok").length;
 const criticalAccountIntegrityPanel=()=>panel("فحص تصنيف الحسابات الرئيسية","هذه الحسابات تؤثر مباشرة في ظهور أرصدة المخزون والضرائب والموردين والعملاء ضمن بنود القوائم. الفحص لا يغيّر دليل الحسابات تلقائيًا؛ بل يحدد الحسابات المفقودة أو ذات التصنيف غير الصحيح.",h("div",{className:"space-y-2"},
  criticalAccountMismatchCount
   ?h("div",{className:"rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"},"يوجد "+criticalAccountMismatchCount+" حسابات رئيسية تحتاج مراجعة قبل اعتماد القوائم المالية.")
   :h("div",{className:"rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800"},"تصنيف الحسابات الرئيسية مطابق لطبيعة كل حساب."),
  table(["الكود","الحساب المتوقع","نوع القائمة","الطبيعة","الأستاذ المساعد المطلوب","الحساب الحالي","نتيجة الفحص"],criticalAccountAuditRows.map(row=>h("tr",{key:row.expected.code,className:"border-t"},
   h("td",{className:"p-2 font-bold"},row.expected.code),
   h("td",{className:"p-2"},row.expected.label),
   h("td",{className:"p-2"},row.expected.type),
   h("td",{className:"p-2"},row.expected.nature),
   h("td",{className:"p-2"},row.expected.subledgerType||"—"),
   h("td",{className:"p-2"},row.actual?String(row.actual.type||"—")+" / "+String(row.actual.nature||"—")+" / "+String(row.actual.subledgerType||"—"):"غير موجود"),
   h("td",{className:"p-2"},row.issues.length?h("span",{className:"font-bold text-rose-700"},row.issues.join("؛ ")):h("span",{className:"font-bold text-emerald-700"},"مطابق"))
  )))
 ));

  const balanceSheetClassifyAccount=account=>{
  const compact=value=>normalizeMatch(String(value||'')).replace(/\s+/g,'').replace(/[_-]/g,'');
  const explicit=compact(account.balanceSheetClass||account.balanceSheetClassification||account.currentNonCurrent||'');
  if(['current','currentasset','currentliability','متداول','متداوله','اصولمتداوله','التزاماتمتداوله'].includes(explicit))return 'current';
  if(['noncurrent','noncurrentasset','noncurrentliability','غيرمتداول','غيرمتداوله','اصولغيرمتداوله','التزاماتغيرمتداوله','fixedasset','longterm'].includes(explicit))return 'nonCurrent';
  let cursor=account,guard=0;
  while(cursor&&guard++<20){
   const name=compact(cursor.name||cursor.label||'');
   if(name.includes('غيرمتداول')||name.includes('طويلالاجل')||name.includes('اصولثابته')||name.includes('fixedasset')||name.includes('noncurrent'))return 'nonCurrent';
   if(name.includes('متداول')||name.includes('currentasset')||name.includes('currentliabilit'))return 'current';
   const parentCode=String(cursor.parentCode||'');
   if(parentCode==='11'||parentCode==='21')return 'current';
   if(parentCode==='12'||parentCode==='22')return 'nonCurrent';
   cursor=accounts.find(item=>String(item.code)===parentCode)||null;
  }
  return 'unclassified';
 };
 const balanceSheetContent=()=>{
  const balanceAccountRows=balanceTrial.filter(row=>{
   const account=row.account;
   return ['asset','liability','equity'].includes(account.type)&&(!account.isGroup||n(row.amount.debit)||n(row.amount.credit));
  }).slice().sort((a,b)=>accountDepth(a.account)-accountDepth(b.account)||String(a.account.code).localeCompare(String(b.account.code),undefined,{numeric:true}));
  const assetRows=balanceAccountRows.filter(row=>row.account.type==='asset'&&String(row.account.code)!=='1410');
  const liabilityRows=balanceAccountRows.filter(row=>row.account.type==='liability'&&String(row.account.code)!=='2110');
  const equityRows=balanceAccountRows.filter(row=>row.account.type==='equity'&&!row.account.isComputed);
  const classifyRows=(rows,classification)=>rows.filter(row=>balanceSheetClassifyAccount(row.account)===classification);
  const netOf=row=>n(row.amount.debit)-n(row.amount.credit);
  const sumNet=rows=>rows.reduce((sum,row)=>sum+netOf(row),0);
  const sectionRow=label=>{
   const primary=['الأصول','الالتزامات','حقوق الملكية'].includes(label);
   return h('tr',{className:primary?'pest-statement-section-main':'pest-statement-section'},h('td',{colSpan:4,className:'p-3'},h('span',{className:'pest-statement-section-label'},label)));
  };
  const accountRow=row=>{
   const account=row.account,depth=accountDepth(account),directGroup=Boolean(account.isGroup);
   return h('tr',{key:'bs-'+account.code,className:'pest-statement-account-row'+(directGroup?' is-group':'')},
    h('td',{className:'p-2'},h('div',{className:'pest-statement-account-name',style:{paddingInlineStart:(depth*16)+'px'}},
     h('span',{className:'pest-statement-account-code'},String(account.code)),
     h('button',{type:'button',className:'pest-statement-account-link',onClick:()=>openStatementAccount(account.code)},String(account.name||'حساب غير مسجل')),
     directGroup?h('span',{className:'pest-statement-direct-badge'},'حركة مباشرة'):null
    )),
    h('td',{className:'p-2 text-end tabular-nums'},fmt(row.amount.debit)),
    h('td',{className:'p-2 text-end tabular-nums'},fmt(row.amount.credit)),
    h('td',{className:'p-2 text-end font-bold tabular-nums'},fmt(Math.abs(netOf(row)))+(Math.abs(netOf(row))>0.004?(netOf(row)>=0?' مدين':' دائن'):''))
   );
  };
  const totalRow=(label,net,emphasis,side)=>{
  const value=Number(net)||0,creditSide=side==='credit',debit=creditSide?Math.max(-value,0):Math.max(value,0),credit=creditSide?Math.max(value,0):Math.max(-value,0),amount=Math.abs(value);
   const isDifference=label.includes('فرق المركز المالي'),isMajor=['إجمالي الأصول','إجمالي الالتزامات وحقوق الملكية'].includes(label);
   const rowClass=isDifference?(amount<0.01?'pest-statement-difference-ok':'pest-statement-difference-warning'):isMajor?'pest-statement-final-total':emphasis?'pest-statement-total':'pest-statement-subtotal';
   return h('tr',{className:rowClass,'data-pest-statement-summary':'true'},h('td',{className:'p-2'},label),h('td',{className:'p-2 text-end tabular-nums'},fmt(debit)),h('td',{className:'p-2 text-end tabular-nums'},fmt(credit)),h('td',{className:'p-2 text-end font-extrabold tabular-nums'},fmt(amount)+(amount>0.004?(creditSide?(value>=0?' دائن':' مدين'):(value>=0?' مدين':' دائن')):'')));
  };
  const currentAssets=classifyRows(assetRows,'current'),nonCurrentAssets=classifyRows(assetRows,'nonCurrent'),unclassifiedAssets=classifyRows(assetRows,'unclassified');
  const currentLiabilities=classifyRows(liabilityRows,'current'),nonCurrentLiabilities=classifyRows(liabilityRows,'nonCurrent'),unclassifiedLiabilities=classifyRows(liabilityRows,'unclassified');
  const otherCreditorRows=currentLiabilities.filter(row=>accountIsInBranch(row.account,'219'));
  const regularCurrentLiabilityRows=currentLiabilities.filter(row=>!accountIsInBranch(row.account,'219'));
  const currentAssetsNet=sumNet(currentAssets)+vatNetReceivable,nonCurrentAssetsNet=sumNet(nonCurrentAssets),unclassifiedAssetsNet=sumNet(unclassifiedAssets);
  const currentLiabilitiesNet=-sumNet(currentLiabilities)+vatNetPayable,nonCurrentLiabilitiesNet=-sumNet(nonCurrentLiabilities),unclassifiedLiabilitiesNet=-sumNet(unclassifiedLiabilities);
  const equityAccountsNet=equityRows.reduce((sum,row)=>sum-n(row.amount.debit)+n(row.amount.credit),0),equityResultNet=equityAccountsNet+accumulatedProfit;
  const tableRows=[
   sectionRow('الأصول'),sectionRow('الأصول المتداولة'),...currentAssets.map(accountRow),
   ...(vatNetReceivable>0.005?[h('tr',{key:'vat-current-net',className:'border-t'},h('td',{className:'p-2'},h('span',null,'صافي ضريبة القيمة المضافة — '),h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementAccount('1410')},'1410'),h('span',null,' / '),h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementAccount('2110')},'2110')),h('td',{className:'p-2 text-end'},fmt(vatNetReceivable)),h('td',{className:'p-2 text-end'},fmt(0)),h('td',{className:'p-2 text-end font-bold'},fmt(vatNetReceivable)+' مدين'))]:[]),
   totalRow('إجمالي الأصول المتداولة',currentAssetsNet,true),
   sectionRow('الأصول غير المتداولة'),...nonCurrentAssets.map(accountRow),totalRow('إجمالي الأصول غير المتداولة',nonCurrentAssetsNet,true),
   ...(unclassifiedAssets.length?[sectionRow('أصول — تصنيف الحركة غير محدد'),...unclassifiedAssets.map(accountRow),totalRow('إجمالي الأصول غير المصنفة',unclassifiedAssetsNet,false)]:[]),
   sectionRow('الالتزامات'),sectionRow('الالتزامات المتداولة'),...regularCurrentLiabilityRows.map(accountRow),
   ...(otherCreditorRows.length?[sectionRow('الدائنون وأرصدة دائنة أخرى'),...otherCreditorRows.map(accountRow)]:[]),
   ...(vatNetPayable>0.005?[h('tr',{key:'vat-current-liability-net',className:'border-t'},h('td',{className:'p-2'},h('span',null,'صافي ضريبة القيمة المضافة — '),h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementAccount('1410')},'1410'),h('span',null,' / '),h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementAccount('2110')},'2110')),h('td',{className:'p-2 text-end'},fmt(0)),h('td',{className:'p-2 text-end'},fmt(vatNetPayable)),h('td',{className:'p-2 text-end font-bold'},fmt(vatNetPayable)+' دائن'))]:[]),
   totalRow('إجمالي الالتزامات المتداولة',currentLiabilitiesNet,true,'credit'),
   sectionRow('الالتزامات غير المتداولة'),...nonCurrentLiabilities.map(accountRow),totalRow('إجمالي الالتزامات غير المتداولة',nonCurrentLiabilitiesNet,true,'credit'),
   ...(unclassifiedLiabilities.length?[sectionRow('التزامات — تصنيف الحركة غير محدد'),...unclassifiedLiabilities.map(accountRow),totalRow('إجمالي الالتزامات غير المصنفة',unclassifiedLiabilitiesNet,false,'credit')]:[]),
   sectionRow('حقوق الملكية'),...equityRows.map(accountRow),
   h('tr',{key:'current-year-profit-3400',className:'border-t pest-statement-account-row'},h('td',{className:'p-2'},h('div',{className:'pest-statement-account-name'},h('span',{className:'pest-statement-account-code'},'3400'),h('span',{className:'pest-statement-account-link'},'صافي أرباح العام ('+balanceSheetYear+')'))),h('td',{className:'p-2 text-end tabular-nums'},fmt(Math.max(-currentYearNetIncome,0))),h('td',{className:'p-2 text-end tabular-nums'},fmt(Math.max(currentYearNetIncome,0))),h('td',{className:'p-2 text-end font-bold tabular-nums'},fmt(Math.abs(currentYearNetIncome))+(Math.abs(currentYearNetIncome)>0.004?(currentYearNetIncome>=0?' دائن':' مدين'):''))),
   h('tr',{key:'prior-unclosed-earnings',className:'border-t'},h('td',{className:'p-2'},'أرباح / خسائر سنوات سابقة غير مقفلة'),h('td',{className:'p-2 text-end'},fmt(Math.max(-priorYearsUnclosedEarnings,0))),h('td',{className:'p-2 text-end'},fmt(Math.max(priorYearsUnclosedEarnings,0))),h('td',{className:'p-2 text-end font-bold'},fmt(Math.abs(priorYearsUnclosedEarnings))+(Math.abs(priorYearsUnclosedEarnings)>0.004?(priorYearsUnclosedEarnings>=0?' دائن':' مدين'):''))),
   sectionRow('ملخص إجماليات قائمة المركز المالي'),
   totalRow('إجمالي الأصول',assets,true),
   totalRow('إجمالي الالتزامات',liabilities,true,'credit'),
   totalRow('إجمالي حقوق الملكية',equity,true,'credit'),
   totalRow('إجمالي الالتزامات وحقوق الملكية',liabilities+equity,true,'credit'),
   totalRow('فرق المركز المالي (الأصول − الالتزامات − حقوق الملكية)',assets-liabilities-equity,true)
  ];
  const unmappedRows=unmappedBalanceRows.map(row=>h('tr',{key:'unmapped-'+row.code,className:'border-t'},
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-bold',onClick:()=>openStatementAccount(row.code)},row.code+' — غير موجود بدليل الحسابات')),
   h('td',{className:'p-2 text-end'},fmt(row.debit)),h('td',{className:'p-2 text-end'},fmt(row.credit)),
   h('td',{className:'p-2 text-end font-bold'},fmt(Math.abs(row.net))+(row.net>=0?' مدين':' دائن'))
  ));
  return h('div',{className:'space-y-3'},
   h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2 pest-statement-kpis'},metric('إجمالي الأصول',fmt(assets)),metric('إجمالي الالتزامات',fmt(liabilities)),metric('إجمالي حقوق الملكية',fmt(equity)),metric('فرق المركز المالي',fmt(assets-liabilities-equity))),
   Math.abs(ledgerBalanceDifference)>0.01?h('div',{className:'rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900'},'تحذير: ميزان المراجعة غير متوازن. المدين '+fmt(ledgerBalanceDebit)+'، الدائن '+fmt(ledgerBalanceCredit)+'، الفرق '+fmt(ledgerBalanceDifference)+'.'):h('div',{className:'rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900'},'إجمالي ميزان المراجعة متوازن.'),
   panel('قائمة المركز المالي — جدول موحد','يتم عرض كل الأصول والالتزامات وحقوق الملكية في جدول واحد. التصنيف حسب الحقل المحدد بالحساب أو مجموعة الحسابات، وتبقى الحسابات غير المصنفة ظاهرة للمراجعة.',table(['الحساب / البند','مدين','دائن','الرصيد الطبيعي'],tableRows,null,statementTableOptions)),
   panel('إيضاحات ومراجعة القوائم','هذه المطابقات الرقابية لا يتم دمج فروقها أو تغيير الأرصدة تلقائيًا. اضغط الحساب غير المرتبط لعرض حركات الأستاذ المتاحة.',h('div',{className:'space-y-3'},
    unmappedBalanceRows.length?table(['حسابات غير مرتبطة بالدليل','مدين','دائن','الرصيد'],unmappedRows):h('p',{className:'text-sm text-slate-500'},'جميع أرصدة الأستاذ مرتبطة بحسابات موجودة في الدليل.'),
    invoicePostingReconciliationPanel(),inventoryStatementReconciliationPanel()
   )),
   h('p',{className:'text-xs text-slate-500'},'أرصدة الحسابات التفصيلية تظل بالدقة الأصلية، والتقريب للعرض لا يغيّر الأستاذ. لا يُعتمد أي قيد تسوية إلا بعد مراجعته وترحيله.')
  );
 };
 const cashFlowCategoryRows=[
  ['الأنشطة التشغيلية',cashFlowSummary.operatingIn,cashFlowSummary.operatingOut,cashFlowSummary.operatingIn-cashFlowSummary.operatingOut],
  ['الأنشطة الاستثمارية',cashFlowSummary.investingIn,cashFlowSummary.investingOut,cashFlowSummary.investingIn-cashFlowSummary.investingOut],
  ['الأنشطة التمويلية',cashFlowSummary.financingIn,cashFlowSummary.financingOut,cashFlowSummary.financingIn-cashFlowSummary.financingOut],
  ['حركات غير مصنفة — تتطلب مراجعة',cashFlowSummary.unclassifiedIn,cashFlowSummary.unclassifiedOut,cashFlowSummary.unclassified],
  ['الإجمالي',cashFlowSummary.operatingIn+cashFlowSummary.investingIn+cashFlowSummary.financingIn+cashFlowSummary.unclassifiedIn,cashFlowSummary.operatingOut+cashFlowSummary.investingOut+cashFlowSummary.financingOut+cashFlowSummary.unclassifiedOut,cashFlowSummary.netChange]
 ].map((row,index)=>h('tr',{key:index,className:index===4?'font-extrabold bg-slate-50 pest-statement-final-total':'border-t','data-pest-statement-summary':index===4?'true':undefined},
  h('td',{className:'p-2'},row[0]),
  h('td',{className:'p-2 text-end'},fmt(row[1])),
  h('td',{className:'p-2 text-end'},fmt(row[2])),
  h('td',{className:'p-2 text-end font-bold'},fmt(row[3]))
 ));
 const cashFlowReconciliationRows=[
  ['الرصيد الافتتاحي في بداية الفترة',cashFlowSummary.openingCash],
  ['صافي التغير خلال الفترة',cashFlowSummary.netChange],
  ['الرصيد الختامي المتوقع',cashFlowSummary.closingCash],
  ['الرصيد الختامي بدفتر الأستاذ',cashAccounts.reduce((sum,row)=>sum+row.amount.debit-row.amount.credit,0)],
  ['حركات غير مصنفة تحتاج مراجعة',cashFlowSummary.unclassified]
 ].map((row,index)=>h('tr',{key:index,className:index>=1&&index<=3?'pest-statement-total':'border-t','data-pest-statement-summary':index>=1&&index<=3?'true':undefined},
  h('td',{className:'p-2'},row[0]),
  h('td',{className:'p-2 text-end font-bold'},fmt(row[1]))
 ));
 const cashMovementRows=flat.filter(line=>cashCodeSet.has(String(line.accountCode))).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))).map((line,index)=>{
  const account=accounts.find(item=>String(item.code)===String(line.accountCode));
  return h('tr',Object.assign({key:String(line.journalId)+'-'+index,className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
   h('td',{className:'p-2'},line.date),
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-bold',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||line.journalId)),
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementAccount(line.accountCode)},line.accountCode+' — '+(account&&account.name||''))),
   h('td',{className:'p-2'},statementDescriptionLink(line,line.description)),
   h('td',{className:'p-2 text-end'},fmt(line.debit)),
   h('td',{className:'p-2 text-end'},fmt(line.credit))
  );
 });
 const cashflowContent=()=>h('div',{className:'space-y-3'},
  panel('ملخص التدفقات النقدية','مبني على الحركات النقدية والبنكية للقيود المرحلة بالفترة. التحويلات بين الخزينة والبنوك مستبعدة لمنع ازدواج احتساب النقدية.',table(['النشاط','تدفقات داخلة','تدفقات خارجة','صافي التدفق'],cashFlowCategoryRows,null,statementTableOptions)),
  panel('مطابقة النقدية والبنوك','الرصيد الافتتاحي + صافي الحركة = الرصيد الختامي وفق القيود المرحلة.',table(['البيان','القيمة'],cashFlowReconciliationRows,null,statementTableOptions)),
  panel('تفاصيل الحركات النقدية والبنكية','اضغط رقم القيد لعرض القيد بالكامل، ثم اضغط أي حساب داخله لفتح كشفه.',table(['التاريخ','رقم القيد','الحساب','البيان','مدين','دائن'],cashMovementRows))
 );
 const ledgerRows=flat.filter(line=>!search||[line.accountCode,line.description,line.journalId,line.journalNumber,line.reference].join(' ').toLowerCase().includes(search.toLowerCase())).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))).map((line,index)=>{
  const account=accounts.find(item=>String(item.code)===String(line.accountCode));
  return h('tr',Object.assign({key:String(line.journalId)+'-'+index,className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
   h('td',{className:'p-2'},line.date),
   h('td',{className:'p-2'},h('button',{type:'button',className:'font-bold text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||line.journalId)),
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementAccount(line.accountCode)},line.accountCode+' — '+(account&&account.name||''))),
   h('td',{className:'p-2'},statementDescriptionLink(line,line.description)),
   h('td',{className:'p-2 text-end'},fmt(line.debit)),
   h('td',{className:'p-2 text-end'},fmt(line.credit)),
   h('td',{className:'p-2'},line.costCenterId||line.projectCode||'—')
  );
 });
 const ledgerDebitTotal=flat.reduce((sum,line)=>sum+n(line.debit),0);
 const ledgerCreditTotal=flat.reduce((sum,line)=>sum+n(line.credit),0);
 const ledgerSummaryRow=h('tr',{key:'ledger-grand-total',className:'pest-statement-final-total','data-pest-statement-summary':'true'},
  h('td',{colSpan:4,className:'p-2 font-extrabold'},'إجمالي حركة الأستاذ خلال الفترة — صافي الحركة: '+fmt(ledgerDebitTotal-ledgerCreditTotal)),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(ledgerDebitTotal)),
  h('td',{className:'p-2 text-end font-extrabold'},fmt(ledgerCreditTotal)),
  h('td',{className:'p-2 text-end'},'—')
 );
 const ledgerContent=()=>h('div',{className:'space-y-2'},
  field('بحث في رقم القيد أو الحساب أو البيان',search,setSearch),
  table(['التاريخ','رقم القيد','الحساب','البيان','مدين','دائن','مركز التكلفة / المشروع'],ledgerRows.concat([ledgerSummaryRow]),null,{statementStyle:true})
 );
const fullStatementsExportNode=()=>{
  forceExpandAllFinancialPanels=true;
  const node=h('div',{'data-pest-export-scope':'all-statements','data-pest-export-title':'القوائم المالية كاملة','aria-hidden':'true',style:{position:'fixed',left:'-10000px',top:'0',width:'1600px',opacity:0,pointerEvents:'none',zIndex:-1}},
   h('div',{className:'p-3'},h('h2',{className:'text-xl font-extrabold'},'القوائم المالية كاملة'),h('p',{className:'text-xs'},'الفترة: '+period.from+' إلى '+period.to+' — عملة العرض: جنيه مصري')),
   h('section',{'data-pest-export-scope':'panel','data-pest-export-title':'ميزان المراجعة'},h('h3',{className:'font-bold'},'ميزان المراجعة'),trialIntegrityNote,table(['كود','الحساب','افتتاحي مدين','افتتاحي دائن','حركة مدين','حركة دائنة','ختامي مدين','ختامي دائن'],trialBalanceRows.concat([trialBalanceGrandTotalRow]),null,statementTableOptions),trialBalanceTotals),
   incomeStatementContent(),
   balanceSheetContent(),
   cashflowContent()
  );
  forceExpandAllFinancialPanels=false;
  return node;
};
React.useEffect(()=>{
 if(report!=='yearClose')return undefined;
 let cancelled=false;
 api('?resource=closedYears').then(result=>{if(!cancelled)setClosedYears(result&&result.years||[]);}).catch(()=>{if(!cancelled)setClosedYears([]);});
 return ()=>{cancelled=true;};
},[report]);
const creditSourceDocument=()=>(documents||[]).find(doc=>doc&&String(doc.id)===String(creditSourceId))||null;
const pickCreditSource=value=>{
 setCreditSourceId(value);setError('');setNotice('');
 const source=(documents||[]).find(doc=>doc&&String(doc.id)===String(value));
 if(!source){setCreditRows([]);return;}
 const credited=source.creditedLines&&typeof source.creditedLines==='object'?source.creditedLines:{};
 setCreditRows((source.lines||[]).map((line,index)=>{
  const before=credited[String(index)]||{};
  const invoicedQty=n(line.quantity||0);
  return {lineIndex:index,description:String(line.description||''),kind:line.kind==='stock'?'stock':'service',invoicedQty:invoicedQty,remainingQty:Math.max(0,invoicedQty-n(before.quantity||0)),unitPrice:n(line.unitPrice||0),quantity:'',amount:''};
 }));
};
const creditNoteContent=()=>{
 const source=creditSourceDocument();
 const invoiceOptions=(documents||[]).filter(doc=>doc&&doc.type==='invoice'&&doc.status==='posted').map(doc=>({value:String(doc.id),label:String(doc.number||doc.id)+' — '+String(doc.partyName||doc.partyId||'')+' — '+String(doc.date||'')}));
 const notes=(documents||[]).filter(doc=>doc&&doc.type==='creditNote').sort((a,b)=>String(b.createdAt||0)-String(a.createdAt||0));
 const updateCreditRow=(index,key,value)=>setCreditRows(old=>old.map((row,rowIndex)=>rowIndex===index?Object.assign({},row,{[key]:value}):row));
 const submitCredit=async()=>{
  if(!source){setError('اختر الفاتورة المصدر أولًا.');return;}
  if(!creditReason.trim()){setError('اكتب سبب الإشعار الدائن.');return;}
  const lines=creditRows.filter(row=>n(row.quantity)>0||n(row.amount)>0).map(row=>({lineIndex:row.lineIndex,quantity:row.quantity,amount:row.amount}));
  if(!lines.length){setError('أدخل كمية أو قيمة لسطر واحد على الأقل.');return;}
  setCreditBusy(true);setError('');setNotice('');
  try{
   const result=await api('','POST',{action:'submitCreditNote',sourceInvoiceId:creditSourceId,date:today(),reason:creditReason,goodsReturned:creditGoods,lines:lines});
   setNotice('تم إنشاء الإشعار '+String(result.number)+' وإرساله للمراجعة. لن يظهر أثره في القوائم إلا بعد الاعتماد.');
   setCreditRows([]);setCreditReason('');
   await loadPeriod();
  }catch(error){setError(String(error&&error.message||error));}
  finally{setCreditBusy(false);}
 };
 const rowInputs=creditRows.map((row,index)=>h('tr',{key:row.lineIndex,className:'border-t'},
  h('td',{className:'p-2'},String(row.lineIndex+1)),
  h('td',{className:'p-2'},row.description||'—'),
  h('td',{className:'p-2'},row.kind==='stock'?'بضاعة':'خدمة'),
  h('td',{className:'p-2 text-end'},fmt(row.invoicedQty)),
  h('td',{className:'p-2 text-end'},fmt(row.remainingQty)),
  h('td',{className:'p-2 text-end'},fmt(row.unitPrice)),
  h('td',{className:'p-2'},row.kind==='stock'?h('input',{type:'text',inputMode:'decimal',value:String(row.quantity==null?'':row.quantity),onChange:event=>updateCreditRow(index,'quantity',event.target.value),className:'w-24 rounded-lg border border-slate-300 px-2 py-1 text-sm'}):h('span',{className:'text-xs text-slate-500'},'خدمة')),
  h('td',{className:'p-2'},h('input',{type:'text',inputMode:'decimal',value:String(row.amount==null?'':row.amount),onChange:event=>updateCreditRow(index,'amount',event.target.value),className:'w-24 rounded-lg border border-slate-300 px-2 py-1 text-sm'}))
 ));
 const noteRows=notes.map(note=>h('tr',{key:note.id,className:'border-t'},
  h('td',{className:'p-2 whitespace-nowrap'},String(note.date||'')),
  h('td',{className:'p-2 font-bold'},String(note.number||'')),
  h('td',{className:'p-2'},String(note.partyName||'')),
  h('td',{className:'p-2'},String(note.sourceInvoiceNumber||'')),
  h('td',{className:'p-2'},String(note.reason||'')),
  h('td',{className:'p-2'},note.goodsReturned?'نعم':'لا'),
  h('td',{className:'p-2 text-end'},fmt(note.totals&&note.totals.total||0)),
  h('td',{className:'p-2'},note.status==='posted'?'مرحّل':note.status==='rejected'?'مرفوض':'بانتظار المراجعة'),
  h('td',{className:'p-2'},note.journalId?h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(note.journalId)},String(note.journalNumber||note.journalId)):'—')
 ));
 return panel('الإشعارات الدائنة والمرتجعات','إشعار دائن واحد يجمع إرجاع البضاعة إلى المخزن وخصم قيمة الفاتورة: يُنشأ على فاتورة مرحّلة، ويُراجع قبل الترحيل. الإرجاع الفعلي يعيد التكلفة من 5100 إلى 1300، وتصحيح السعر يخصم الإيراد والضريبة فقط دون حركة مخزون.',h('div',{className:'space-y-3'},
  h('div',{className:'grid md:grid-cols-3 gap-3 items-end'},
   select('الفاتورة المصدر',creditSourceId,pickCreditSource,[{value:'',label:'اختر فاتورة مرحّلة'}].concat(invoiceOptions)),
   field('سبب الإشعار',creditReason,value=>setCreditReason(value)),
   h('label',{className:'flex items-center gap-2 text-sm font-bold text-slate-700'},h('input',{type:'checkbox',checked:creditGoods,onChange:event=>setCreditGoods(Boolean(event.target.checked))}),'بضاعة عائدة فعليًا إلى المخزن')
  ),
  source?h('p',{className:'text-xs text-slate-600'},'الفاتورة '+String(source.number||'')+' — '+String(source.partyName||'')+' — الإجمالي '+fmt(source.totals&&source.totals.total||0)+' ج.م — الإجمالي المخصوم بإشعارات سابقة '+fmt(source.creditedTotal||0)+' ج.م'):null,
  creditRows.length?table(['#','البيان','النوع','الكمية المفوترة','المتبقي','سعر الوحدة','الكمية المرتجعة','قيمة الإشعار'],rowInputs,{hideSearch:true}):null,
  creditRows.length?h('div',{className:'flex flex-wrap items-center gap-2'},button('إنشاء الإشعار وإرساله للمراجعة',submitCredit,'primary',creditBusy||!canFinance('invoices','add'))):null,
  noteRows.length?table(['التاريخ','الرقم','العميل / المورد','الفاتورة المصدر','السبب','بضاعة عائدة','الإجمالي','الحالة','القيد'],noteRows,{maxHeight:'min(50dvh, 480px)',overflowY:'auto'}):h('p',{className:'text-xs text-slate-500'},'لا توجد إشعارات دائنة بعد.')
 ));
};
const yearCloseContent=()=>{
 const year=String(closeYear||today()).slice(0,4);
 const equityAccounts=accounts.filter(account=>account&&account.type==='equity'&&String(account.code)!=='3100'&&!account.isComputed&&!account.isGroup&&account.active!==false&&!account.subledgerType&&!account.isControl&&(/أرباح|ارباح|retained\s+earnings/i.test(String(account.name||''))||account.isRetainedEarnings===true)).map(account=>({value:String(account.code),label:String(account.code)+' — '+account.name}));
 const revenueRows=new Map(),expenseRows=new Map();
 balanceFlat.filter(line=>String(line.date||'').slice(0,4)===year).forEach(line=>{
  const account=accounts.find(item=>String(item.code)===String(line.accountCode));
  if(!account||account.isGroup)return;
  const bucket=account.type==='revenue'?revenueRows:account.type==='expense'?expenseRows:null;
  if(!bucket)return;
  const code=String(account.code),current=bucket.get(code)||{code:code,name:String(account.name||''),debit:0,credit:0};
  current.debit+=n(line.debit);current.credit+=n(line.credit);bucket.set(code,current);
 });
 const revenueTotal=Array.from(revenueRows.values()).reduce((sum,row)=>sum+row.credit-row.debit,0);
 const expenseTotal=Array.from(expenseRows.values()).reduce((sum,row)=>sum+row.debit-row.credit,0);
 const netIncome=Math.round((revenueTotal-expenseTotal)*100)/100;
 const closedRecord=closedYears.find(record=>String(record.year)===year)||null;
 const previewRows=Array.from(revenueRows.values()).concat(Array.from(expenseRows.values())).filter(row=>Math.abs(row.credit-row.debit)>0.009).map(row=>{
  const isRevenue=revenueRows.has(row.code);
  return h('tr',{key:row.code,className:'border-t'},
   h('td',{className:'p-2'},row.code),
   h('td',{className:'p-2'},row.name),
   h('td',{className:'p-2'},isRevenue?'إيراد':'مصروف'),
   h('td',{className:'p-2 text-end'},fmt(Math.abs(isRevenue?row.credit-row.debit:row.debit-row.credit)))
  );
 });
 const runClose=async()=>{
  if(!closeRetainedCode){setError('اختر حساب الأرباح المحتجزة أولًا.');return;}
  if(typeof window!=='undefined'&&window.confirm&&!window.confirm('سيتم إنشاء قيد إقفال واحد للسنة '+year+' وقفلها. راجع الأرقام قبل المتابعة. هل تريد المتابعة؟'))return;
  setCloseBusy(true);setError('');setNotice('');
  try{
   const result=await api('','POST',{action:'closeFiscalYear',year:year,retainedEarningsCode:closeRetainedCode});
   setNotice('تم إقفال السنة '+year+' بقيد رقم '+String(result.journalNumber||result.journalId)+' — صافي '+(result.netIncome>=0?'ربح':'خسارة')+' '+fmt(Math.abs(result.netIncome))+' ج.م.');
   const refreshed=await api('?resource=closedYears').catch(()=>null);
   if(refreshed)setClosedYears(refreshed.years||[]);
   await loadPeriod();
  }catch(error){setError(String(error&&error.message||error));}
  finally{setCloseBusy(false);}
 };
 const closedRows=closedYears.map(record=>h('tr',{key:record.year,className:'border-t'},
  h('td',{className:'p-2 font-bold'},String(record.year)),
  h('td',{className:'p-2'},record.journalNumber||record.journalId||'—'),
  h('td',{className:'p-2'},record.retainedEarningsCode||'—'),
  h('td',{className:'p-2 text-end'},fmt(record.netIncome||0)),
  h('td',{className:'p-2'},record.closedAt?new Date(Number(record.closedAt)).toLocaleString('ar-EG'):'—')
 ));
 return panel('إقفال السنة المالية','إقفال صريح ينشئ قيدًا واحدًا لكل سنة: يصفّر أرصدة الإيرادات والمصروفات المرحّلة ويحوّل صافي الربح أو الخسارة إلى حساب الأرباح المحتجزة، ثم يقفل السنة فلا تُقبل فيها حركة جديدة. لا يعمل تلقائيًا، ولا يعدّل أي قيد مرحّل سابق.',h('div',{className:'space-y-3'},
  h('div',{className:'grid md:grid-cols-3 gap-3 items-end'},
   field('السنة المالية',closeYear,value=>setCloseYear(value)),
   select('حساب الأرباح المحتجزة',closeRetainedCode,value=>setCloseRetainedCode(value),[{value:'',label:'اختر حسابًا من حقوق الملكية'}].concat(equityAccounts)),
   button('إقفال السنة وإنشاء القيد',runClose,'primary',closeBusy||!equityAccounts.length||Boolean(closedRecord))
  ),
  !equityAccounts.length?h('p',{className:'rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900'},'لا يوجد حساب أرباح مرحلة مستقل. أضف حساب حقوق ملكية باسم «أرباح مرحلة» أو «أرباح محتجزة» من دليل الحسابات. لا تستخدم حساب 3100 الخاص برأس المال والأرصدة الافتتاحية.'):null,
  closedRecord?h('p',{className:'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900'},'السنة '+year+' مقفلة بقيد رقم '+String(closedRecord.journalNumber||closedRecord.journalId)+'. لا تُقبل حركة جديدة بتاريخ داخلها.'):null,
  h('div',{className:'rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1 text-xs text-slate-700'},
   h('p',null,'إيرادات '+year+' المرحّلة: '+fmt(revenueTotal)+' ج.م — المصروفات: '+fmt(expenseTotal)+' ج.م'),
   h('p',{className:'font-bold '+(netIncome>=0?'text-emerald-700':'text-rose-700')},'صافي '+(netIncome>=0?'الربح':'الخسارة')+' المتوقع: '+fmt(Math.abs(netIncome))+' ج.م'),
   h('p',null,'هذه معاينة من القيود المرحلة المعروضة في الشاشة؛ الخادم يعيد حسابها عند الإقفال ويرفض الإقفال إن وجد مستند غير مرحّل في السنة.')
  ),
  previewRows.length?table(['الكود','الحساب','النوع','الرصيد'],previewRows,{maxHeight:'min(40dvh, 360px)',overflowY:'auto'}):null,
  h('div',{className:'space-y-2'},
   h('p',{className:'text-sm font-bold text-slate-800'},'السنوات المقفلة'),
   closedRows.length?table(['السنة','رقم القيد','حساب الأرباح المحتجزة','الصافي','تاريخ الإقفال'],closedRows,{hideSearch:true}):h('p',{className:'text-xs text-slate-500'},'لا توجد سنوات مقفلة بعد.')
  )
 ));
};
const salesRegisterContent=()=>{
 const data=buildSalesRegister(documents,period.from,period.to);
 const bodyRows=data.rows.map(row=>h('tr',{key:row.id||row.number+row.date,className:'border-t hover:bg-blue-50'},
  h('td',{className:'p-2 whitespace-nowrap'},row.date||'—'),
  h('td',{className:'p-2 font-bold'},row.number||'—'),
  h('td',{className:'p-2'},row.partyName||row.partyId||'—'),
  h('td',{className:'p-2 text-end'},fmt(row.net)),
  h('td',{className:'p-2 text-end'},fmt(row.vat)),
  h('td',{className:'p-2 text-end'},fmt(row.otherTax)),
  h('td',{className:'p-2 text-end font-bold'},fmt(row.total)),
  h('td',{className:'p-2 text-end'},fmt(row.paid)),
  h('td',{className:'p-2 text-end'},fmt(row.remaining)),
  h('td',{className:'p-2'},row.journalId?h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(row.journalId)},row.journalNumber||row.journalId):'—')
 ));
 const totalRow=h('tr',{className:'border-t bg-slate-100 font-bold'},
  h('td',{className:'p-2'},'الإجمالي'),
  h('td',{className:'p-2'},String(data.rows.length)+' فاتورة'),
  h('td',{className:'p-2'},''),
  h('td',{className:'p-2 text-end'},fmt(data.totals.net)),
  h('td',{className:'p-2 text-end'},fmt(data.totals.vat)),
  h('td',{className:'p-2 text-end'},fmt(data.totals.otherTax)),
  h('td',{className:'p-2 text-end'},fmt(data.totals.total)),
  h('td',{className:'p-2 text-end'},fmt(data.totals.paid)),
  h('td',{className:'p-2 text-end'},fmt(data.totals.remaining)),
  h('td',{className:'p-2'},'')
 );
 const exportRegister=()=>{
  const lines=[['Date','Invoice','Customer','Net','VAT','Other Taxes','Total','Paid','Remaining','Journal']]
   .concat(data.rows.map(row=>[row.date,row.number,row.partyName,row.net,row.vat,row.otherTax,row.total,row.paid,row.remaining,row.journalNumber||row.journalId]))
   .concat([['TOTAL',String(data.rows.length),'',data.totals.net,data.totals.vat,data.totals.otherTax,data.totals.total,data.totals.paid,data.totals.remaining,'']]);
  dl('sales-register-'+period.from+'-'+period.to+'.csv',lines.map(row=>row.map(value=>'"'+String(value==null?'':value).replace(/"/g,'""')+'"').join(',')).join('\n'));
 };
 return panel('سجل فواتير المبيعات','فواتير المبيعات المرحلة خلال الفترة المحددة مع تفصيل الصافي والضريبة والإجمالي والمسدد والمتبقي ورقم القيد. الفواتير غير المرحلة لا تدخل السجل وتُعرض أعدادها أسفله.',h('div',{className:'space-y-3'},
  h('div',{className:'flex flex-wrap items-center justify-between gap-3'},
   h('p',{className:'text-xs text-slate-500'},'الفترة: '+period.from+' إلى '+period.to+' — تُضبط من شريط الفلاتر أعلى الصفحة.'),
   button('تصدير CSV',exportRegister,'success',!canExportFinancialReport())
  ),
  data.rows.length?table(['التاريخ','رقم الفاتورة','العميل','الصافي','الضريبة','ضرائب أخرى','الإجمالي','المسدد','المتبقي','القيد'],bodyRows.concat([totalRow]),{maxHeight:'min(58dvh, 560px)',overflowY:'auto',scrollbarGutter:'stable'},{hideDateFilter:true}):h('p',{className:'rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600'},'لا توجد فواتير مبيعات مرحلة من '+period.from+' إلى '+period.to+'.'),
  data.creditNotes.length?h('div',{className:'space-y-2'},
   h('p',{className:'text-sm font-bold text-slate-800'},'الإشعارات الدائنة على فواتير المبيعات'),
   table(['التاريخ','رقم الإشعار','العميل','الفاتورة المصدر','السبب','بضاعة مرتجعة','الصافي','الضريبة','الإجمالي','القيد'],data.creditNotes.map(row=>h('tr',{key:row.id,className:'border-t'},
    h('td',{className:'p-2 whitespace-nowrap'},row.date||'—'),
    h('td',{className:'p-2 font-bold'},row.number||'—'),
    h('td',{className:'p-2'},row.partyName||'—'),
    h('td',{className:'p-2'},row.sourceInvoiceNumber||'—'),
    h('td',{className:'p-2'},row.reason||'—'),
    h('td',{className:'p-2'},row.goodsReturned?'نعم':'لا'),
    h('td',{className:'p-2 text-end'},fmt(row.net)),
    h('td',{className:'p-2 text-end'},fmt(row.vat)),
    h('td',{className:'p-2 text-end font-bold'},fmt(row.total)),
    h('td',{className:'p-2'},row.journalId?h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(row.journalId)},row.journalNumber||row.journalId):'—')
   )).concat([h('tr',{className:'border-t bg-slate-100 font-bold'},h('td',{className:'p-2'},'الإجمالي'),h('td',{className:'p-2'},String(data.creditNotes.length)+' إشعار'),h('td',{className:'p-2'},''),h('td',{className:'p-2'},''),h('td',{className:'p-2'},''),h('td',{className:'p-2'},''),h('td',{className:'p-2 text-end'},fmt(data.creditTotals.net)),h('td',{className:'p-2 text-end'},fmt(data.creditTotals.vat)),h('td',{className:'p-2 text-end'},fmt(data.creditTotals.total)),h('td',{className:'p-2'},''))]),undefined,{hideSearch:true,hideDateFilter:true})
  ):null,
  h('div',{className:'rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1 text-xs text-slate-700'},
   h('p',null,'عدد الفواتير المرحلة: '+data.rows.length+' — الإجمالي: '+fmt(data.totals.total)+' ج.م — الصافي: '+fmt(data.totals.net)+' ج.م — الضريبة: '+fmt(data.totals.vat)+' ج.م'),
   data.creditNotes.length?h('p',null,'الإشعارات الدائنة في نفس الفترة: '+data.creditNotes.length+' — الصافي '+fmt(data.creditTotals.net)+' ج.م — الضريبة '+fmt(data.creditTotals.vat)+' ج.م — الإجمالي '+fmt(data.creditTotals.total)+' ج.م (تُخصم من المبيعات والضريبة المخرجة)'):null,
   h('p',null,'المسدد: '+fmt(data.totals.paid)+' ج.م — المتبقي: '+fmt(data.totals.remaining)+' ج.م'),
   data.pending?h('p',{className:'font-bold text-amber-700'},'فواتير مبيعات في نفس الفترة لم تُرحّل بعد ولم تدخل السجل: '+String(data.pending)):null
  )
 ));
};
const customerAgingContent=()=>{
 const asOf=String(agingAsOf||today()).slice(0,10);
 const items=[];
 allClients.forEach(client=>{
  const partyId=String(client.code||client.id||'');
  if(!partyId)return;
  partyInvoiceOptions('customer',partyId).forEach(doc=>{items.push({partyId:partyId,partyName:partyName(client),date:doc.date,remaining:n(doc._remaining)});});
 });
 const data=buildAgingRows(items,asOf);
 const ledgerTotal=balanceFlat.filter(line=>String(line.accountCode||'').slice(0,4)==='1210'&&String(line.date||'').slice(0,10)<=asOf).reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
 const difference=data.openTotal-ledgerTotal;
 const bodyRows=data.rows.map(row=>h('tr',{key:row.partyId,className:'border-t hover:bg-blue-50'},
  h('td',{className:'p-2'},row.partyId),
  h('td',{className:'p-2'},row.partyName),
  ...AGING_BUCKETS.map(bucket=>h('td',{className:'p-2 text-end'},fmt(row.cells[bucket.key]||0))),
  h('td',{className:'p-2 text-end font-bold'},fmt(row.total)),
  h('td',{className:'p-2 text-center'},String(row.count)),
  h('td',{className:'p-2'},row.oldest||'—')
 ));
 const totalRow=h('tr',{className:'border-t bg-slate-100 font-bold'},
  h('td',{className:'p-2'},'الإجمالي'),
  h('td',{className:'p-2'},String(data.rows.length)+' عميل'),
  ...AGING_BUCKETS.map(bucket=>h('td',{className:'p-2 text-end'},fmt(data.totals[bucket.key]||0))),
  h('td',{className:'p-2 text-end'},fmt(data.openTotal)),
  h('td',{className:'p-2 text-center'},String(data.invoiceCount)),
  h('td',{className:'p-2'},'—')
 );
 const exportAging=()=>{
  const header=['Code','Customer'].concat(AGING_BUCKETS.map(bucket=>bucket.key)).concat(['Open Total','Invoices','Oldest Invoice']);
  const lines=[header].concat(data.rows.map(row=>[row.partyId,row.partyName].concat(AGING_BUCKETS.map(bucket=>row.cells[bucket.key]||0)).concat([row.total,row.count,row.oldest])))
   .concat([['','TOTAL'].concat(AGING_BUCKETS.map(bucket=>data.totals[bucket.key]||0)).concat([data.openTotal,data.invoiceCount,''])]);
  dl('customer-aging-'+asOf+'.csv',lines.map(row=>row.map(value=>'"'+String(value==null?'':value).replace(/"/g,'""')+'"').join(',')).join('\n'));
 };
 return panel('أعمار أرصدة العملاء','توزيع المبالغ المفتوحة على فواتير المبيعات المرحلة حسب عمر الفاتورة حتى التاريخ المحدد. العمر يُحسب من تاريخ الفاتورة لأن المستند لا يحمل تاريخ استحقاق، ويشمل الفواتير المسجلة في القيود القديمة بلا مستند. أسفل الجدول مطابقة إجمالي المستندات المفتوحة مع رصيد حساب العملاء 1210 في الأستاذ.',h('div',{className:'space-y-3'},
  h('div',{className:'grid md:grid-cols-3 gap-3 items-end'},
   field('حتى تاريخ',agingAsOf,value=>setAgingAsOf(value),'date'),
   h('div',{className:'flex items-end gap-2'},button('تصدير CSV',exportAging,'success',!canExportFinancialReport())),
   h('p',{className:'text-xs text-slate-500'},'التاريخ الافتراضي هو اليوم. غيّره لعرض الأعمار كما كانت في تاريخ سابق.')
  ),
  data.rows.length?table(['كود العميل','العميل'].concat(AGING_BUCKETS.map(bucket=>bucket.label)).concat(['إجمالي المفتوح','عدد الفواتير','أقدم فاتورة']),bodyRows.concat([totalRow]),{maxHeight:'min(58dvh, 560px)',overflowY:'auto',scrollbarGutter:'stable'},{hideDateFilter:true}):h('p',{className:'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800'},'لا توجد مبالغ مفتوحة على العملاء حتى '+asOf+'.'),
  h('div',{className:'rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1 text-xs text-slate-700'},
   h('p',null,'إجمالي المستندات المفتوحة: '+fmt(data.openTotal)+' ج.م'),
   h('p',null,'رصيد حساب العملاء 1210 في الأستاذ حتى '+asOf+': '+fmt(ledgerTotal)+' ج.م'),
   h('p',{className:Math.abs(difference)<0.01?'font-bold text-emerald-700':'font-bold text-rose-700'},'الفرق: '+fmt(difference)+' ج.م'+(Math.abs(difference)<0.01?'':' — راجع الفواتير التي لم تُسجل لها قيود أو السدادات غير المرتبطة'))
  )
 ));
};
const invoiceRegisterPanel=()=>{
  const all=(documents||[]).filter(doc=>doc&&(doc.type==='invoice'||doc.type==='creditNote')&&String(doc.invoiceType||'sales')==='sales');
  const posted=all.filter(doc=>doc.status==='posted');
  const totalOf=doc=>n(doc.totals&&doc.totals.total!=null?doc.totals.total:doc.total||0);
  const vatOf=doc=>n(doc.totals&&doc.totals.vat!=null?doc.totals.vat:doc.taxAmount||0);
  const netOf=doc=>n(doc.totals&&doc.totals.net!=null?doc.totals.net:0);
  const salesTotal=posted.filter(doc=>doc.type==='invoice').reduce((sum,doc)=>sum+totalOf(doc),0);
  const outputVat=posted.reduce((sum,doc)=>sum+(doc.type==='invoice'?vatOf(doc):-vatOf(doc)),0);
  const returnsTotal=posted.filter(doc=>doc.type==='creditNote').reduce((sum,doc)=>sum+totalOf(doc),0);
  const invoiceManualAllocations=activeSettlementAllocations.filter(item=>item.partyType==='customer');
  const manualAllocatedForInvoice=invoiceId=>invoiceManualAllocations.filter(item=>String(item.invoiceId||'')===String(invoiceId||'')).reduce((sum,item)=>sum+n(item.amount),0);
  const outstanding=posted.filter(doc=>doc.type==='invoice').reduce((sum,doc)=>sum+Math.max(0,totalOf(doc)-n(doc.paidAmount||0)-n(doc.creditedTotal||0)-manualAllocatedForInvoice(doc.id)),0);
  const pill=doc=>{
    const status=String(doc.status||'');
    const label=doc.type==='creditNote'?'مرتجع — إشعار دائن':status==='posted'?'مرحّل':status==='rejected'?'مرفوض':status==='needs_correction'?'يحتاج تصحيح':'بانتظار المراجعة';
    const tone=status!=='posted'||doc.type==='creditNote'?'bg-amber-50 text-amber-700 border-amber-200':'bg-emerald-50 text-emerald-700 border-emerald-200';
    return h('span',{className:'inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold '+tone},label);
  };
  const kpi=(label,value,accent)=>h('div',{className:'rounded-xl border p-3 '+(accent?'border-blue-200 bg-blue-50':'border-slate-200 bg-white')},h('span',{className:'block text-[11px] font-bold text-slate-500 mb-1'},label),h('strong',{className:'text-base'},value));
  const list=all.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  const bodyRows=list.map((doc,index)=>{
    const isReturn=doc.type==='creditNote',sign=isReturn?-1:1,total=totalOf(doc),paid=n(doc.paidAmount||0);
    const manualAllocated=isReturn?0:manualAllocatedForInvoice(doc.id),remaining=isReturn?0:Math.max(0,total-paid-n(doc.creditedTotal||0)-manualAllocated);
    return h('tr',{key:String(doc.id||doc.number||index),className:'border-t hover:bg-blue-50'},
      h('td',{className:'p-2 whitespace-nowrap'},String(doc.date||'').slice(0,10)||'—'),
      h('td',{className:'p-2 font-bold'},String(doc.number||'—')),
      h('td',{className:'p-2'},String(doc.partyName||doc.partyId||'—')),
      h('td',{className:'p-2 text-end'},fmt(sign*netOf(doc))),
      h('td',{className:'p-2 text-end'},fmt(sign*vatOf(doc))),
      h('td',{className:'p-2 text-end font-bold'},fmt(sign*total)),
      h('td',{className:'p-2 text-end'},fmt(paid+manualAllocated)),
      h('td',{className:'p-2 text-end'},fmt(remaining)),
      h('td',{className:'p-2'},pill(doc)),
      h('td',{className:'p-2'},doc.journalId?h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(doc.journalId)},String(doc.journalNumber||doc.journalId)):'—')
    );
  });
  return panel('سجل فواتير العملاء','كل فواتير العملاء والإشعارات الدائنة في سجل واحد: الإجماليات أعلى الجدول، والإشعار الدائن يظهر كسطر سالب حتى لا يندمج داخل رقم الفاتورة. الشاشة للعرض فقط ولا تغيّر أي رقم.',h('div',{className:'space-y-3'},
    h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-3'},
      kpi('إجمالي المبيعات',fmt(salesTotal)),
      kpi('ضريبة المخرجات',fmt(outputVat)),
      kpi('المتبقي على العملاء',fmt(outstanding),true),
      kpi('المرتجعات (إشعارات دائنة)',fmt(returnsTotal))
    ),
    bodyRows.length?table(['التاريخ','الرقم','العميل','الصافي','الضريبة','الإجمالي','المسدد','المتبقي','الحالة','القيد'],bodyRows,{maxHeight:'min(46dvh, 440px)',overflowY:'auto',scrollbarGutter:'stable'}):h('p',{className:'text-xs text-slate-500'},'لا توجد فواتير أو إشعارات بعد.')
  ));
};
const reportsReconciliationStrip=()=>{
  const asOf=String(today()).slice(0,10);
  let openTotal=0;
  allClients.forEach(client=>{const partyId=String(client.code||client.id||'');if(!partyId)return;partyInvoiceOptions('customer',partyId).forEach(doc=>{openTotal+=n(doc._remaining);});});
  const ledgerTotal=balanceFlat.filter(line=>String(line.accountCode||'').slice(0,4)==='1210'&&String(line.date||'').slice(0,10)<=asOf).reduce((sum,line)=>sum+n(line.debit)-n(line.credit),0);
  const difference=openTotal-ledgerTotal;
  const returnsTotal=(documents||[]).filter(doc=>doc&&doc.type==='creditNote'&&doc.status==='posted'&&String(doc.invoiceType||'sales')==='sales').reduce((sum,doc)=>sum+n(doc.totals&&doc.totals.total||0),0);
  const item=(label,value,tone)=>h('span',{className:'inline-flex items-center gap-2'},h('span',{className:'text-slate-500 font-bold'},label),h('strong',{className:tone||'text-slate-800'},value));
  return h('div',{className:'rounded-2xl border p-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs '+(Math.abs(difference)<0.01?'border-emerald-200 bg-emerald-50':'border-rose-200 bg-rose-50'),'data-pest-reconciliation':'true'},
    item('إجمالي المستندات المفتوحة',fmt(openTotal)+' ج.م'),
    item('رصيد حساب العملاء 1210',fmt(ledgerTotal)+' ج.م'),
    item('الفرق',fmt(difference)+' ج.م',Math.abs(difference)<0.01?'text-emerald-700':'text-rose-700'),
    item('مرتجعات مرحّلة (إشعارات دائنة)',fmt(returnsTotal)+' ج.م'),
    h('span',{className:'text-slate-500'},'حتى '+pestDateText(asOf))
  );
};
const renderReports=()=>panel('القوائم والتقارير المالية','تقارير تفصيلية من القيود المرحلة فقط. ميزان المراجعة والمركز المالي تراكميان حتى نهاية الفترة، وقائمة الدخل والتدفقات لحركة الفترة المحددة. اضغط أسماء الحسابات أو أرقام القيود للانتقال إلى التفاصيل.',h('div',{className:'space-y-3'},
  reportsReconciliationStrip(),h('div',{className:'rounded-2xl border bg-slate-50 p-3 space-y-2'},
   h('div',{className:'flex flex-wrap justify-between items-center gap-2'},h('p',{className:'text-xs text-slate-500'},'عملة العرض: جنيه مصري · الفترة: '+period.from+' إلى '+period.to+' · بداية الدفاتر: '+(accountingStartMonth||'غير محددة')),button('تصدير جميع القوائم إلى ملف Excel واحد',()=>{const node=document.querySelector('[data-pest-export-scope="all-statements"]');exportSectionContent(node,'excel');},'success',!canExportFinancialReport())),
   h('div',{className:'grid md:grid-cols-4 gap-3'},field('من شهر',period.from,v=>setPeriod(o=>Object.assign({},o,{from:v})),'month'),field('إلى شهر',period.to,v=>setPeriod(o=>Object.assign({},o,{to:v})),'month'),select('القائمة المالية',report,v=>setReport(v),[{value:'trial',label:'ميزان المراجعة التفصيلي'},{value:'income',label:'قائمة الدخل التفصيلية'},{value:'balance',label:'قائمة المركز المالي التفصيلية'},{value:'cashflow',label:'قائمة التدفقات النقدية'},{value:'ledger',label:'دفتر الأستاذ العام'},{value:'aging',label:'أعمار أرصدة العملاء'},{value:'salesRegister',label:'سجل فواتير المبيعات'},{value:'yearClose',label:'إقفال السنة المالية'},{value:'creditNotes',label:'الإشعارات الدائنة والمرتجعات'}]),button('تحديث البيانات',loadPeriod,'primary'))),
  trialBalanceTotals,
  fullStatementsExportNode(),
  report==='trial'?h('div',{className:'space-y-3'},panel('ميزان المراجعة — حسابات تفصيلية وتجميعية','الافتتاحي + حركة الفترة = الختامي. الأرصدة التجميعية تتضمن الأرصدة التابعة ولا تدخل مرتين في الإجماليات.',table(['كود','الحساب (اضغط لفتح الكشف)','افتتاحي مدين','افتتاحي دائن','حركة مدين','حركة دائن','ختامي مدين','ختامي دائن'],trialBalanceRows.concat([trialBalanceGrandTotalRow]),null,statementTableOptions))):null,
  report==='income'?incomeStatementContent():null,
  report==='balance'?balanceSheetContent():null,
  report==='cashflow'?cashflowContent():null,
  report==='ledger'?ledgerContent():null,
  report==='aging'?customerAgingContent():null,
  report==='salesRegister'?salesRegisterContent():null,
  report==='yearClose'?yearCloseContent():null,
  report==='creditNotes'?creditNoteContent():null,
  button('تصدير ميزان المراجعة CSV',()=>dl('financial-trial-balance.csv',[['Code','Account','Opening Debit','Opening Credit','Period Debit','Period Credit','Closing Debit','Closing Credit'],...balanceTrial.map(x=>[x.account.code,x.account.name,x.opening.debit,x.opening.credit,x.activity.debit,x.activity.credit,x.ending.debit,x.ending.credit])].map(row=>row.map(value=>'"'+String(value==null?'':value).replace(/"/g,'""')+'"').join(',')).join('\n'))),
  null
  ),{expandedByDefault:true});

 const accountAnalysisLabelForParty=(type,partyId)=>{
  const key=String(partyId||'');
  if(type==='customer'){const party=allClients.find(item=>String(item.code||item.id)===key);return party?partyName(party):key;}
  if(type==='vendor'){const party=allVendors.find(item=>String(item.code||item.id)===key);return party?partyName(party):key;}
  if(type==='employeeCustody'||type==='employeeAdvance'){
   const user=(userDirectory||[]).find(item=>String(item.uid||'')===key);
   return user?(user.fullName||user.name||user.username||user.email||key):key;
  }
  if(type==='partnerCurrentAccount'){
   const partner=partnerCurrentAccounts.find(item=>String(item.uid||'')===key);
   if(partner)return partner.partnerName||partner.username||key;
   const user=(userDirectory||[]).find(item=>String(item.uid||'')===key);
   return user?(user.fullName||user.username||user.email||key):key;
  }
  if(type==='bankAccount'){
   const bank=rows(master.bankAccounts).find(item=>String(item.code||item.id)===key);
   return bank?String(bank.name||key):key;
  }
  if(type==='financingParty'){
   const vendor=allVendors.find(item=>String(item.code||item.id)===key);
   if(vendor)return partyName(vendor);
   const partner=partnerCurrentAccounts.find(item=>String(item.uid||'')===key);
   if(partner)return partner.partnerName||partner.username||key;
   const user=(userDirectory||[]).find(item=>String(item.uid||'')===key);
   return user?(user.fullName||user.username||user.email||key):key;
  }
  return key;
 };
 const accountAnalysisTypeLabel=type=>({customer:'عميل',vendor:'مورد',employeeCustody:'موظف صاحب عهدة',employeeAdvance:'موظف صاحب سلفة',partnerCurrentAccount:'شريك',financingParty:'جهة تمويل / دائن',bankAccount:'بنك'}[type]||type||'طرف تحليلي');
 const accountAnalysisSourceLabel=type=>({manual:'قيد يدوي',purchaseInvoice:'فاتورة مشتريات',salesInvoice:'فاتورة مبيعات',cash:'حركة خزينة',bank:'حركة بنكية',bankImport:'استيراد كشف بنك',custody:'حركة عهدة',projectEvent:'حدث مشروع',inventory:'حركة مخزون'}[type]||type||'مصدر غير محدد');
 const accountAnalysisData=accountAnalysisCode?statementAccountByCode.get(String(accountAnalysisCode)):null;
 const accountAnalysisLines=accountAnalysisData?balanceFlat.filter(line=>accountAnalysisData.codes.includes(String(line.accountCode))).slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.journalId||'').localeCompare(String(b.journalId||''))||n(a.lineNo)-n(b.lineNo)):[];
 const accountAnalysisClassifyLine=line=>{
  const journal=statementJournalMap.get(String(line.journalId||'')),journalLines=journal&&Array.isArray(journal.lines)?journal.lines:[];
  const counterparts=journalLines.filter((row,index)=>index!==Number(line.lineNo||0)-1&&!accountAnalysisData.codes.includes(String(row.accountCode)));
  const unique=(values,keyOf)=>Array.from(new Map(values.filter(Boolean).map(value=>[keyOf(value),value])).values());
  if(line.partyType&&line.partyId){
   const type=String(line.partyType),id=String(line.partyId);
   return {key:'party|'+type+'|'+id,label:accountAnalysisLabelForParty(type,id),kind:accountAnalysisTypeLabel(type),code:id};
  }
  const counterpartParties=unique(counterparts.filter(row=>row.partyType&&row.partyId),row=>String(row.partyType)+'|'+String(row.partyId));
  if(counterpartParties.length===1){
   const party=counterpartParties[0],type=String(party.partyType),id=String(party.partyId);
   return {key:'party|'+type+'|'+id,label:accountAnalysisLabelForParty(type,id),kind:accountAnalysisTypeLabel(type),code:id};
  }
  if(counterpartParties.length>1)return {key:'multi-party|'+String(line.journalId||line.sourceId||line.reference||'unknown'),label:'القيد يضم أكثر من طرف تحليلي',kind:'أكثر من طرف',code:line.journalNumber||line.journalId||''};
  const directCenter=String(line.costCenterId||'');
  const counterpartCenters=unique(counterparts.filter(row=>row.costCenterId).map(row=>({code:String(row.costCenterId)})),row=>row.code);
  const centerCode=directCenter||(counterpartCenters.length===1?counterpartCenters[0].code:'');
  if(centerCode){const center=centers.find(item=>String(item.code)===centerCode);return {key:'center|'+centerCode,label:center?center.name+' ('+centerCode+')':centerCode,kind:'مركز تكلفة',code:centerCode};}
  if(counterpartCenters.length>1)return {key:'multi-center|'+String(line.journalId||'unknown'),label:'القيد يضم أكثر من مركز تكلفة',kind:'مراكز متعددة',code:line.journalNumber||line.journalId||''};
  const directProject=String(line.projectCode||'');
  const counterpartProjects=unique(counterparts.filter(row=>row.projectCode).map(row=>({code:String(row.projectCode)})),row=>row.code);
  const projectCode=directProject||(counterpartProjects.length===1?counterpartProjects[0].code:'');
  if(projectCode){const project=projects.find(item=>String(item.code||item.id)===projectCode);return {key:'project|'+projectCode,label:project?(project.name||project.code)+' ('+projectCode+')':projectCode,kind:'مشروع',code:projectCode};}
  if(counterpartProjects.length>1)return {key:'multi-project|'+String(line.journalId||'unknown'),label:'القيد يضم أكثر من مشروع',kind:'مشروعات متعددة',code:line.journalNumber||line.journalId||''};
  const counterpartCodes=Array.from(new Set(counterparts.map(row=>String(row.accountCode||'')).filter(Boolean))).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  if(counterpartCodes.length){
   const names=counterpartCodes.map(code=>{const account=accounts.find(item=>String(item.code)===code);return code+' — '+(account&&account.name||'حساب غير موجود');});
   return {key:'counter|'+counterpartCodes.join('|'),label:names.join(' + '),kind:'الحساب المقابل',code:counterpartCodes.join(', ')};
  }
  const reference=String(line.reference||'').trim();
  if(reference)return {key:'reference|'+reference,label:'مرجع '+reference,kind:'مرجع مستندي',code:reference};
  if(line.sourceId)return {key:'source|'+String(line.sourceType||'')+'|'+String(line.sourceId),label:accountAnalysisSourceLabel(line.sourceType)+' · '+String(line.sourceId),kind:'المصدر',code:String(line.sourceId)};
  if(line.description||line.journalDescription)return {key:'description|'+String(line.description||line.journalDescription),label:String(line.description||line.journalDescription),kind:'البيان',code:''};
  return {key:'unallocated',label:'غير محدد تحليليًا',kind:'بدون تحليل',code:''};
 };
 const accountAnalysisGroups=(()=>{
  const grouped=new Map();
  accountAnalysisLines.forEach(line=>{
   const dimension=accountAnalysisClassifyLine(line);
   if(!grouped.has(dimension.key))grouped.set(dimension.key,{...dimension,debit:0,credit:0,count:0,lastDate:''});
   const group=grouped.get(dimension.key);
   group.debit+=n(line.debit);group.credit+=n(line.credit);group.count++;
   if(String(line.date||'')>group.lastDate)group.lastDate=String(line.date||'');
  });
  return Array.from(grouped.values()).map(group=>({...group,net:group.debit-group.credit})).sort((a,b)=>Math.abs(b.net)-Math.abs(a.net)||a.label.localeCompare(b.label,'ar'));
 })();
 const accountAnalysisSelectedGroup=accountAnalysisGroups.find(group=>group.key===accountAnalysisGroupKey)||null;
 const accountAnalysisDetailLines=accountAnalysisSelectedGroup?accountAnalysisLines.filter(line=>accountAnalysisClassifyLine(line).key===accountAnalysisGroupKey):[];
 const accountAnalysisTotalNet=accountAnalysisData?accountAnalysisData.ending.debit-accountAnalysisData.ending.credit:0;
 const accountAnalysisDistributedNet=accountAnalysisGroups.reduce((sum,group)=>sum+group.net,0);
 const accountAnalysisBalanceText=value=>Math.abs(value)<0.005?'0.00 ج.م':fmt(Math.abs(value))+(value>=0?' مدين':' دائن')+' ج.م';
 React.useEffect(()=>{
  if(tab==='accountAnalysis'&&accountAnalysisGroupKey&&accountAnalysisDetailLines.length)void loadStatementAttachments(accountAnalysisDetailLines);
 },[tab,accountAnalysisCode,accountAnalysisGroupKey,period.from,period.to]);
 const renderAccountAnalysis=()=>{
  const accountOptions=accounts.map(account=>({value:String(account.code),label:String(account.code)+' — '+account.name+(account.isGroup?' · تجميعي':'' )}));
  const filteredGroups=accountAnalysisGroups.filter(group=>!accountAnalysisSearch||[group.label,group.kind,group.code,group.key].join(' ').toLowerCase().includes(accountAnalysisSearch.toLowerCase()));
  let running=0;
  const detailRows=accountAnalysisDetailLines.map((line,index)=>{
   running+=n(line.debit)-n(line.credit);
   const account=accounts.find(item=>String(item.code)===String(line.accountCode));
   const center=centers.find(item=>String(item.code)===String(line.costCenterId));
   const runningText=accountAnalysisBalanceText(running);
   return h('tr',Object.assign({key:String(line.journalId)+'-'+String(line.lineNo)+'-'+index,className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
    h('td',{className:'p-2 whitespace-nowrap'},line.date||'—'),
    h('td',{className:'p-2'},h('button',{type:'button',className:'font-bold text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||line.journalId||'—')),
    h('td',{className:'p-2'},String(line.accountCode||'')+' — '+(account&&account.name||'حساب غير موجود')),
    h('td',{className:'p-2 min-w-[220px]'},h('div',{className:'flex flex-wrap items-center gap-2'},statementDescriptionLink(line,line.description||line.journalDescription),statementAttachmentAction(line))),
    h('td',{className:'p-2'},center?center.name:(line.costCenterId||line.projectCode||'—')),
    h('td',{className:'p-2 text-end'},fmt(line.debit)),
    h('td',{className:'p-2 text-end'},fmt(line.credit)),
    h('td',{className:'p-2 text-end font-bold'},runningText)
   );
  });
  const distributionRows=filteredGroups.map(group=>h('tr',{key:group.key,className:'border-t hover:bg-blue-50'},
   h('td',{className:'p-2 min-w-[220px]'},h('button',{type:'button',className:'text-blue-700 underline text-right font-semibold',onClick:()=>setAccountAnalysisGroupKey(group.key)},group.label),h('div',{className:'text-[11px] text-slate-500 mt-1'},group.kind+(group.code?' · '+group.code:''))),
   h('td',{className:'p-2 text-end'},fmt(group.debit)),
   h('td',{className:'p-2 text-end'},fmt(group.credit)),
   h('td',{className:'p-2 text-end font-bold'},accountAnalysisBalanceText(group.net)),
   h('td',{className:'p-2 text-center'},String(group.count))
  ));
  const totalDifference=accountAnalysisDistributedNet-accountAnalysisTotalNet;
  return panel('تحليل الحسابات','اختر أي حساب من دليل الحسابات لعرض رصيده حتى نهاية الشهر المحدد، ثم تحليل مصادر هذا الرصيد. التوزيع يُبنى على القيود المرحلة فقط، وتظهر الحركات غير المرتبطة بطرف أو مركز تكلفة تحت تصنيف واضح.',h('div',{className:'space-y-3'},
   h('div',{className:'grid md:grid-cols-4 gap-3 items-end'},
    selectWithAdd('الحساب المحاسبي',accountAnalysisCode,value=>{setAccountAnalysisCode(value);setAccountAnalysisGroupKey('');setAccountAnalysisSearch('');},[{value:'',label:'اختر الحساب'}].concat(accountOptions),'chartOfAccounts',{type:'asset',nature:'debit',parentCode:'1'},'account-analysis-account'),
    field('من شهر',period.from,value=>setPeriod(old=>Object.assign({},old,{from:value})),'month'),
    field('حتى شهر',period.to,value=>setPeriod(old=>Object.assign({},old,{to:value})),'month'),
    button('تحديث التحليل',loadPeriod,'primary',busy)
   ),
   accountAnalysisData?h('div',{className:'space-y-3'},
    h('div',{className:'rounded-xl border border-slate-200 bg-slate-50 p-3'},
     h('div',{className:'flex flex-wrap justify-between gap-2 items-center'},h('div',null,h('div',{className:'text-xs text-slate-500'},accountAnalysisData.account.code+' — '+accountAnalysisData.account.name),h('div',{className:'text-2xl font-extrabold mt-1'},accountAnalysisBalanceText(accountAnalysisTotalNet))),h('div',{className:'text-xs text-slate-500'},'الرصيد حتى '+period.to+(accountAnalysisData.account.isGroup?' · يشمل الحسابات التابعة':''))),
     h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2 mt-3'},
      metric('إجمالي المدين منذ بداية الدفاتر',fmt(accountAnalysisData.amount.debit)+' ج.م'),
      metric('إجمالي الدائن منذ بداية الدفاتر',fmt(accountAnalysisData.amount.credit)+' ج.م'),
      metric('حركة الفترة — مدين',fmt(accountAnalysisData.activity.debit)+' ج.م'),
      metric('حركة الفترة — دائن',fmt(accountAnalysisData.activity.credit)+' ج.م')
     )
    ),
    accountAnalysisSelectedGroup?h('div',{className:'flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 bg-white'},h('div',null,h('div',{className:'text-xs text-slate-500'},'مسار التحليل'),h('div',{className:'font-bold'},accountAnalysisData.account.code+' — '+accountAnalysisData.account.name+'  ←  '+accountAnalysisSelectedGroup.label)),button('العودة إلى توزيع الحساب',()=>setAccountAnalysisGroupKey(''),'muted')):null,
    !accountAnalysisSelectedGroup?h('div',{className:'space-y-2'},
     h('div',{className:'flex flex-wrap justify-between items-center gap-2'},h('h3',{className:'font-bold'},'توزيع الرصيد حسب الطرف أو مركز التكلفة أو الحساب المقابل'),field('بحث في التوزيع',accountAnalysisSearch,setAccountAnalysisSearch)),
     table(['الطرف / مصدر الرصيد','إجمالي مدين','إجمالي دائن','صافي الرصيد','عدد الحركات'],distributionRows),
     distributionRows.length?null:h('div',{className:'rounded-lg border p-4 text-sm text-slate-500 text-center'},'لا توجد حركات مرحلة لهذا الحساب حتى تاريخ التقرير.'),
     h('div',{className:'grid sm:grid-cols-3 gap-2'},
      metric('رصيد الحساب من الأستاذ',accountAnalysisBalanceText(accountAnalysisTotalNet)),
      metric('إجمالي صافي التوزيع',accountAnalysisBalanceText(accountAnalysisDistributedNet)),
      metric('فرق المطابقة',fmt(Math.abs(totalDifference))+' ج.م'+(Math.abs(totalDifference)<0.01?' · مطابق':' · يحتاج مراجعة'))
     )
    ):h('div',{className:'space-y-2'},
     h('div',{className:'flex flex-wrap justify-between gap-2 items-center'},h('div',null,h('h3',{className:'font-bold'},'حركات '+accountAnalysisSelectedGroup.label),h('p',{className:'text-xs text-slate-500'},'عدد الحركات: '+accountAnalysisDetailLines.length+' · من بداية الدفاتر حتى '+period.to)),button('العودة إلى توزيع الحساب',()=>setAccountAnalysisGroupKey(''),'muted')),
     h('div',{className:'grid grid-cols-2 md:grid-cols-3 gap-2'},metric('إجمالي مدين',fmt(accountAnalysisSelectedGroup.debit)+' ج.م'),metric('إجمالي دائن',fmt(accountAnalysisSelectedGroup.credit)+' ج.م'),metric('الرصيد',accountAnalysisBalanceText(accountAnalysisSelectedGroup.net))),
     table(['التاريخ','رقم القيد (اضغط للتفاصيل)','الحساب','البيان والمرفقات','مركز التكلفة / المشروع','مدين','دائن','الرصيد الجاري'],detailRows),
     detailRows.length?null:h('p',{className:'text-sm text-slate-500 text-center p-4'},'لا توجد حركات لهذا التصنيف.')
    )
   ):h('div',{className:'rounded-xl border p-4 text-sm text-slate-500 text-center'},accountAnalysisCode?'لا توجد حركات أو رصيد لهذا الحساب ضمن القيود المرحلة.':'اختر حسابًا لعرض رصيده وتحليله.'),
   null
  ));
 };

 const accountReviewDecisionFor=(accountCode,partyType,partyId)=>{
  const periodKey=String(period.to||'');
  return Object.values(accountReviewDecisions||{}).find(item=>item&&String(item.period||'')===periodKey&&String(item.accountCode||'')===String(accountCode||'')&&String(item.partyType||'')===String(partyType||'')&&String(item.partyId||'')===String(partyId||''))||null;
 };
 const saveAccountReviewSettings=async()=>{
  if(!canFinance('reports','edit')){setError('ليس لديك صلاحية تعديل إعدادات التسويات.');return;}
  setBusy(true);setError('');
  try{
   const result=await api('','POST',Object.assign({action:'saveAccountReviewSettings'},accountReviewSettings));
   if(result&&result.item)setAccountReviewSettings(previous=>Object.assign({},previous,result.item));
   setNotice('تم حفظ حدود التسويات والحسابات المقابلة بنجاح.');
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const prepareSmallBalanceAdjustment=candidate=>{
  if(!candidate||!canFinance('journal','add')){setError('ليس لديك صلاحية إنشاء قيد تسوية.');return;}
  const net=Number(candidate.net)||0,amount=Math.round((Math.abs(net)+Number.EPSILON)*100)/100;
  if(!amount){setError('الرصيد أصبح صفرًا بعد التقريب إلى قرشين.');return;}
  const settings=accountReviewSettings||{};
  let offsetCode='';
  if(candidate.kind==='rounding')offsetCode=(net>0?settings.roundingDebitAccountCode:settings.roundingCreditAccountCode)||'';
  else if(candidate.partyType==='vendor')offsetCode=(net>0?settings.supplierDebitOffsetAccount:settings.supplierCreditOffsetAccount)||'';
  else if(candidate.partyType==='customer')offsetCode=(net>0?settings.customerDebitOffsetAccount:settings.customerCreditOffsetAccount)||'';
  const targetAccount=accounts.find(item=>String(item.code)===String(candidate.accountCode));
  const offsetAccount=accounts.find(item=>String(item.code)===String(offsetCode));
  if(!targetAccount||!offsetAccount){setError('حدد الحساب المقابل المناسب في إعدادات التسويات أولاً، وتأكد من وجوده كحساب تفصيلي نشط.');return;}
  const closesDebit=net<0,offsetDebit=net>0;
  const description=candidate.kind==='rounding'?'تسوية فرق تقريب للحساب '+candidate.accountCode+' — '+candidate.accountName:'تسوية رصيد صغير '+(candidate.partyType==='vendor'?'للمورد ':'للعميل ')+candidate.partyName+' — '+candidate.accountCode;
  setJournal({
   id:'',date:today(),description,reference:'SMALL-BALANCE-'+String(candidate.accountCode)+'-'+String(candidate.partyId||'GL'),
   checkNumber:'',invoiceNumber:'',documentNumber:'',currency:'EGP',
   lines:[
    {accountCode:String(offsetCode),description:'الحساب المقابل لتسوية '+(candidate.kind==='rounding'?'فرق التقريب':'الرصيد الصغير'),debit:offsetDebit?String(amount):'',credit:offsetDebit?'':String(amount),costCenterId:'',partyType:'',partyId:''},
    {accountCode:String(candidate.accountCode),description,debit:closesDebit?String(amount):'',credit:closesDebit?'':String(amount),costCenterId:'',partyType:candidate.partyType||'',partyId:candidate.partyId||''}
   ]
  });
  setJournalFiles([]);
  setAccountDetailCode('');
  setStatementJournalId('');
  setTab('journal');
  setNotice('تم تجهيز مسودة قيد التسوية. راجع الحساب والطرف والمستندات ثم أرسل القيد للمراجعة والاعتماد؛ لم يتم ترحيل أي مبلغ تلقائيًا.');
 };
 const saveAccountReviewMark=async(accountCode,partyType,partyId,decision)=>{
  if(!canFinance('reports','edit')){setError('ليس لديك صلاحية تسجيل قرارات المراجعة الشاملة.');return;}
  setBusy(true);setError('');
  try{
   const result=await api('','POST',{action:'saveAccountReviewDecision',accountCode:String(accountCode||''),period:String(period.to||''),partyType:partyType||'',partyId:partyId||'',status:decision,notes:accountReviewNote||''});
   if(result.item)setAccountReviewDecisions(old=>Object.assign({},old,{[result.item.id]:result.item}));
   setNotice('تم حفظ قرار المراجعة وملاحظاته للفترة '+period.to+'.');
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const accountReviewFindingId=(rule,journalId,lineNo)=>{
  const journalToken=String(journalId||'ACCOUNT').replace(/[^A-Za-z0-9_-]/g,'_').slice(-42);
  return ('F_'+String(rule||'RULE')+'_'+journalToken+'_'+String(lineNo||0)).slice(0,80);
 };
 const buildAccountReviewFindings=()=>{
  const findings=[],seen=new Set();
  const push=(rule,severity,title,reason,action,context)=>{
   const item=context||{},id=accountReviewFindingId(rule,item.journalId||item.accountCode||'GLOBAL',item.lineNo||0);
   if(seen.has(id))return;
   seen.add(id);
   findings.push({
    id,rule,severity,title,reason,action,
    journalId:String(item.journalId||''),journalNumber:String(item.journalNumber||item.journalId||''),
    date:String(item.date||period.to+'-01'),accountCode:String(item.accountCode||''),
    accountName:String(item.accountName||''),lineNo:Number(item.lineNo||0),amount:n(item.amount||0),
    partyType:String(item.partyType||''),partyId:String(item.partyId||''),category:String(item.category||'عام'),similarJournals:Array.isArray(item.similarJournals)?item.similarJournals.slice(0,8):[]
   });
  };
  const journalMap=new Map();
  [...(journalRecords||[]),...(periodJournals||[]),...(balanceJournals||[])].forEach(journal=>{
   if(journal&&journal.status==='posted'&&journal.id)journalMap.set(String(journal.id),journal);
  });
  const fromMonth=String(period.from||''),toMonth=String(period.to||'');
  const allPostedJournals=Array.from(journalMap.values()).filter(journal=>String(journal.date||'').slice(0,7)<=toMonth);
  const journals=allPostedJournals.filter(journal=>{
   const monthKey=String(journal.date||'').slice(0,7);
   return monthKey.length===7&&monthKey>=fromMonth&&monthKey<=toMonth;
  }).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.id).localeCompare(String(b.id)));
  const accountMap=new Map(accounts.map(account=>[String(account.code),account]));
  const documentMap=new Map((documents||[]).filter(item=>item&&item.id).map(item=>[String(item.id),item]));
  const vendorIds=new Set((allVendors||[]).map(item=>String(item.code||item.id)));
  const customerIds=new Set((allClients||[]).map(item=>String(item.code||item.id)));
  const taxCodeRows=rows(master.taxCodes);
  const withholdingCodes=new Set(['2120']);
  taxCodeRows.filter(item=>String(item.taxType||'')==='withholding'&&item.accountCode).forEach(item=>withholdingCodes.add(String(item.accountCode)));
  accountMap.forEach((account,code)=>{
   if(/خصم|استقطاع|withholding|deducted at source/i.test(String(account.name||'')))withholdingCodes.add(code);
  });
  const invoiceById=new Map((documents||[]).filter(item=>item&&item.type==='invoice').map(item=>[String(item.id),item]));
   const findSimilarJournals=(sourceJournal,invoice)=>{
    const sourceLines=Array.isArray(sourceJournal&&sourceJournal.lines)?sourceJournal.lines:[],sourceAmount=sourceLines.reduce((sum,line)=>sum+n(line.debit),0),firstParty=sourceLines.find(line=>line.partyId),sourceParty=String(invoice&&invoice.partyId||firstParty&&firstParty.partyId||'');
    const sourceRefs=[sourceJournal&&sourceJournal.reference,sourceJournal&&sourceJournal.invoiceNumber,sourceJournal&&sourceJournal.documentNumber,invoice&&invoice.number,invoice&&invoice.invoiceNumber].map(normalizeMatch).filter(Boolean);
    return allPostedJournals.filter(candidate=>String(candidate.id)!==String(sourceJournal&&sourceJournal.id)).map(candidate=>{
     const candidateLines=Array.isArray(candidate.lines)?candidate.lines:[],candidateAmount=candidateLines.reduce((sum,line)=>sum+n(line.debit),0),candidateRefs=[candidate.reference,candidate.invoiceNumber,candidate.documentNumber,candidate.number].map(normalizeMatch).filter(Boolean),sameReference=sourceRefs.some(ref=>candidateRefs.includes(ref)),sameParty=Boolean(sourceParty&&candidateLines.some(line=>String(line.partyId||'')===sourceParty)),closeAmount=sourceAmount>0&&candidateAmount>0&&Math.abs(sourceAmount-candidateAmount)<=Math.max(1,sourceAmount*0.02);
     if(!sameReference&&!(sameParty&&closeAmount))return null;
     return {id:String(candidate.id),number:String(candidate.number||candidate.journalNumber||candidate.id),date:String(candidate.date||''),description:String(candidate.description||''),reference:String(candidate.reference||candidate.invoiceNumber||candidate.documentNumber||''),amount:candidateAmount,matchReason:sameReference?'مرجع مطابق':'نفس الطرف ومبلغ متقارب'};
    }).filter(Boolean).sort((a,b)=>Number(b.matchReason==='مرجع مطابق')-Number(a.matchReason==='مرجع مطابق')||Math.abs(a.amount-sourceAmount)-Math.abs(b.amount-sourceAmount)).slice(0,8);
   };
   const historicalAmounts=new Map();
  allPostedJournals.filter(journal=>String(journal.date||'').slice(0,7)<fromMonth).forEach(journal=>{
   (journal.lines||[]).forEach(line=>{
    const code=String(line.accountCode||''),amount=Math.max(n(line.debit),n(line.credit));
    if(!code||amount<=0.005)return;
    if(!historicalAmounts.has(code))historicalAmounts.set(code,[]);
    historicalAmounts.get(code).push(amount);
   });
  });
  const median=values=>{
   const sorted=values.slice().sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
   return sorted.length?(sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2):0;
  };
  const journalSignatures=new Map();
  journals.forEach(journal=>{
   const lines=Array.isArray(journal.lines)?journal.lines:[];
   const debit=lines.reduce((sum,line)=>sum+n(line.debit),0),credit=lines.reduce((sum,line)=>sum+n(line.credit),0);
   const journalBase={journalId:journal.id,journalNumber:journal.number||journal.id,date:journal.date};
   if(lines.length<2)push('JOURNAL_LINES','high','قيد مرحّل بعدد سطور غير كافٍ','القيد المرحّل يحتوي على أقل من سطرين؛ راجع اكتمال الطرف المدين والدائن وطبيعة العملية.','افتح القيد وتحقق من اكتمال الحسابات والأطراف والمستند المصدر.',journalBase);
   if(Math.abs(debit-credit)>0.01)push('JOURNAL_BALANCE','high','القيد المرحّل غير متوازن','إجمالي المدين '+fmt(debit)+' مقابل إجمالي الدائن '+fmt(credit)+'؛ الفرق '+fmt(debit-credit)+'.','أعد فحص القيم والحسابات والسطور المقابلة. لا تنشئ قيد تسوية قبل معرفة سبب الفرق.',Object.assign({amount:Math.abs(debit-credit)},journalBase));
   const sourceInvoice=journal.sourceType==='invoice'?invoiceById.get(String(journal.sourceId||'')):null;
   if(journal.sourceType==='invoice'&&!sourceInvoice)push('SOURCE_INVOICE_MISSING','high','قيد فاتورة دون فاتورة مصدر متاحة','القيد مسجل على أنه ناتج من فاتورة، لكن لم يتم العثور على مستند الفاتورة المرتبط به.','راجع رابط المستند المصدر وسجل الفاتورة قبل إقفال الفترة.',journalBase);
   if(sourceInvoice&&sourceInvoice.status!=='posted')push('SOURCE_INVOICE_STATUS','high','قيد مرحّل وفاتورته المصدر ليست مرحّلة','حالة الفاتورة المرتبطة '+String(sourceInvoice.status||'غير محددة')+' رغم وجود قيد مرحّل.','راجع تسلسل اعتماد الفاتورة والقيد وتأكد من عدم وجود ترحيل يتيم، وقارن القيود المشابهة قبل اتخاذ قرار الإلغاء أو التصحيح.',Object.assign({similarJournals:findSimilarJournals(journal,sourceInvoice),category:'تعارض مستند مصدر'},journalBase));
   const partyControlLines=lines.filter(line=>{
    const code=String(line.accountCode||''),account=accountMap.get(code);
    return ['vendor','customer'].includes(String(account&&account.subledgerType||''))||code==='281'||code==='1210';
   });
   const controlParties=Array.from(new Map(partyControlLines.filter(line=>line.partyId).map(line=>{
    const account=accountMap.get(String(line.accountCode||'')),code=String(line.accountCode||'');
    const inferredType=String(line.partyType||account&&account.subledgerType||(code==='281'?'vendor':code==='1210'?'customer':''));
    return [inferredType+'|'+String(line.partyId),{type:inferredType,id:String(line.partyId)}];
   })).values());
   const expectedParty=sourceInvoice&&sourceInvoice.partyId?{
    type:sourceInvoice.invoiceType==='purchase'?'vendor':sourceInvoice.invoiceType==='sales'?'customer':'',
    id:String(sourceInvoice.partyId)
   }:controlParties.length===1?controlParties[0]:null;
   if(sourceInvoice&&expectedParty&&expectedParty.type){
    const expectedControl=partyControlLines.filter(line=>{
     const account=accountMap.get(String(line.accountCode||''));
     return analyticTypeForAccount(account,line)===expectedParty.type;
    });
    if(!expectedControl.some(line=>String(line.partyId||'')===expectedParty.id)){
     push('INVOICE_PARTY_MISMATCH','high','الطرف التحليلي لا يطابق طرف الفاتورة','الفاتورة '+String(sourceInvoice.number||sourceInvoice.id)+' تخص '+(expectedParty.type==='vendor'?'المورد':'العميل')+' '+expectedParty.id+'، لكن سطر حساب الطرف في القيد لا يحمل نفس الكود التحليلي.','افتح القيد وتأكد من أن المورد/العميل في الأستاذ المساعد هو نفس الطرف في الفاتورة.',Object.assign({accountCode:expectedParty.type==='vendor'?'281':'1210',amount:n(sourceInvoice.totals&&sourceInvoice.totals.total||sourceInvoice.total||0)},journalBase));
    }
    const vatAmount=n(sourceInvoice.totals&&sourceInvoice.totals.vat!==undefined?sourceInvoice.totals.vat:sourceInvoice.taxAmount||0);
    const vatCode=expectedParty.type==='vendor'?'1410':'2110',vatSide=expectedParty.type==='vendor'?'debit':'credit';
    if(vatAmount>0.01&&!lines.some(line=>String(line.accountCode)===vatCode&&n(line[vatSide])>0.005)){
     push('INVOICE_VAT_ACCOUNT','medium','ضريبة الفاتورة غير ظاهرة في حساب الضريبة المتوقع','الفاتورة تحتوي على ضريبة قيمة مضافة بقيمة '+fmt(vatAmount)+'، لكن القيد لا يحتوي على حركة بالاتجاه المتوقع على حساب '+vatCode+'.','راجع كود الضريبة وحساب الضريبة وطبيعة الفاتورة ثم طابق القيد مع المستند.',Object.assign({accountCode:vatCode,amount:vatAmount},journalBase));
    }
    const wrongVatCode=expectedParty.type==='vendor'?'2110':'1410';
    if(lines.some(line=>String(line.accountCode)===wrongVatCode&&Math.max(n(line.debit),n(line.credit))>0.005)){
     push('VAT_ACCOUNT_DIRECTION','high','حساب ضريبة القيمة المضافة لا يتفق مع نوع الفاتورة','الفاتورة '+(expectedParty.type==='vendor'?'مشتريات':'مبيعات')+' لكن القيد يستخدم حساب ضريبة '+wrongVatCode+' المرتبط بالنوع الآخر.','راجع تصنيف الفاتورة وكود الضريبة وحساب المدخلات/المخرجات قبل اعتماد القيد.',Object.assign({accountCode:wrongVatCode},journalBase));
    }
    if(expectedParty.type==='vendor'){
     const stockLines=(sourceInvoice.lines||[]).filter(line=>line&&line.kind==='stock');
     const expectedStock=stockLines.reduce((sum,line)=>sum+Math.max(0,n(line.quantity)*n(line.unitPrice)-n(line.discount)),0);
     if(expectedStock>0.01&&!lines.some(line=>String(line.accountCode)==='1300'&&n(line.debit)>0.005)){
      push('INVOICE_STOCK_ACCOUNT','medium','أصناف مخزنية دون حركة مقابلة على المخزون','الفاتورة تحتوي على أصناف مخزنية بقيمة تقريبية '+fmt(expectedStock)+' لكن القيد لا يظهر مدينًا على حساب المخزون 1300.','راجع طبيعة بنود الفاتورة وحساب الصنف وحركة المخزون المرتبطة.',Object.assign({accountCode:'1300',amount:expectedStock},journalBase));
     }
    }
   }
   lines.forEach((line,index)=>{
    const lineNo=index+1,code=String(line.accountCode||''),account=accountMap.get(code),amount=Math.max(n(line.debit),n(line.credit));
    const ctx=Object.assign({accountCode:code,accountName:account&&account.name||'',lineNo,amount,partyType:line.partyType,partyId:line.partyId},journalBase);
    if(!account)push('ACCOUNT_NOT_FOUND','high','قيد يستخدم حسابًا غير موجود بدليل الحسابات','السطر '+lineNo+' يستخدم الكود '+(code||'بدون كود')+' غير الموجود بدليل الحسابات.','حدد الحساب الصحيح ثم راجع أثره على الأستاذ والقوائم.',ctx);
    else if(account.isGroup)push('POSTING_TO_GROUP','high','ترحيل مباشر على حساب تجميعي','السطر '+lineNo+' مرحّل على الحساب التجميعي '+code+' — '+account.name+'.','انقل الحركة إلى حساب تفصيلي قابل للترحيل، بعد مراجعة طبيعة العملية.',ctx);
    else if(account.active===false)push('INACTIVE_ACCOUNT','medium','استخدام حساب غير نشط','السطر '+lineNo+' يستخدم الحساب غير النشط '+code+' — '+account.name+'.','تحقق من سبب إيقاف الحساب ومن صحة استخدامه في هذه المعاملة.',ctx);
    const debit=n(line.debit),credit=n(line.credit);
    if(debit<0||credit<0||(debit>0.005&&credit>0.005)||(debit<=0.005&&credit<=0.005)){
     push('LINE_AMOUNT_LOGIC','high','قيمة السطر أو اتجاهه غير منطقي','السطر '+lineNo+' يجب أن يحمل قيمة موجبة في جانب واحد فقط؛ المدين '+fmt(debit)+' والدائن '+fmt(credit)+'.','راجع الإشارة والجانب المدين/الدائن، وتأكد من عدم تكرار القيمة في الجانبين.',ctx);
    }
    if(account&&account.subledgerType){
     const expectedType=String(account.subledgerType);
     if(!line.partyId)push('ANALYTIC_PARTY_MISSING','high','حساب رقابي بلا طرف تحليلي','الحساب '+code+' — '+account.name+' يتطلب طرفًا من نوع '+expectedType+' لكن السطر '+lineNo+' لا يحمل كود طرف.','حدد المورد/العميل/الموظف/الشريك الصحيح ثم طابق كشف الأستاذ المساعد مع الأستاذ العام.',ctx);
     else if(String(line.partyType||'')!==expectedType)push('ANALYTIC_TYPE_MISMATCH','high','نوع التحليل لا يطابق طبيعة الحساب','الحساب '+code+' يتطلب تحليل '+expectedType+' بينما القيد يحمل '+String(line.partyType||'بدون نوع تحليل')+'.','صحح نوع الطرف التحليلي إلى النوع المحدد في دليل الحسابات، وتحقق من كود الطرف.',ctx);
     else if(expectedType==='vendor'&&!vendorIds.has(String(line.partyId)))push('ANALYTIC_VENDOR_UNKNOWN','medium','كود المورد غير موجود في سجل الموردين','السطر '+lineNo+' يحمل كود المورد '+String(line.partyId)+' غير الموجود في بيانات الموردين الحالية.','راجع الكود التحليلي أو استكمل بيانات المورد قبل الإقفال.',ctx);
     else if(expectedType==='customer'&&!customerIds.has(String(line.partyId)))push('ANALYTIC_CUSTOMER_UNKNOWN','medium','كود العميل غير موجود في سجل العملاء','السطر '+lineNo+' يحمل كود العميل '+String(line.partyId)+' غير الموجود في بيانات العملاء الحالية.','راجع الكود التحليلي أو استكمل بيانات العميل قبل الإقفال.',ctx);
    }
    if(['vendor','customer'].includes(String(line.partyType||''))&&line.partyId){
     const known=line.partyType==='vendor'?vendorIds.has(String(line.partyId)):customerIds.has(String(line.partyId));
     if(!known)push('ORPHAN_ANALYTIC_PARTY','medium','حركة تحليلية مرتبطة بطرف غير موجود','السطر '+lineNo+' يحمل '+(line.partyType==='vendor'?'موردًا':'عميلًا')+' بالكود '+String(line.partyId)+' غير موجود في سجل الأطراف.','تحقق من كود الطرف وسجل الموردين/العملاء قبل اعتماد المطابقة.',ctx);
    }
    const previousAmounts=historicalAmounts.get(code)||[];
    if(account&&previousAmounts.length>=6&&amount>=100000&&amount>=median(previousAmounts)*10){
     push('UNUSUAL_ACCOUNT_AMOUNT','low','قيمة استثنائية مقارنة بالحركة السابقة','قيمة السطر '+fmt(amount)+' تزيد على عشرة أمثال الوسيط التاريخي للحساب '+code+' خلال الحركات السابقة المتاحة. قد تكون معاملة كبيرة صحيحة لكنها تحتاج مستندًا مؤيدًا.','قارن القيمة بالعقد/الفاتورة/أمر الشراء وبالحدود المعتمدة قبل إغلاق الفترة.',Object.assign({},ctx,{category:'تحليل القيم'}));
    }
   });
   const withholdingLines=lines.filter(line=>withholdingCodes.has(String(line.accountCode||'')));
   withholdingLines.forEach(line=>{
    const lineNo=lines.indexOf(line)+1,code=String(line.accountCode||''),account=accountMap.get(code);
    const ctx=Object.assign({accountCode:code,accountName:account&&account.name||'',lineNo,amount:Math.max(n(line.debit),n(line.credit)),partyType:line.partyType,partyId:line.partyId,category:'ضرائب وخصم'},journalBase);
    if(!line.partyId||!['vendor','customer'].includes(String(line.partyType||''))){
     push('WITHHOLDING_ANALYTIC_MISSING','high','ضريبة الخصم/الاستقطاع بلا تحليل للطرف','قيد الخصم/الاستقطاع على الحساب '+code+' لا يحمل كود المورد أو العميل الذي نشأت عنه الضريبة.','اربط سطر الخصم/الاستقطاع بنفس المورد أو العميل صاحب الفاتورة أو الحركة، ثم راجع كشف الطرفين.',ctx);
    }else if(expectedParty&&(String(line.partyType)!==expectedParty.type||String(line.partyId)!==expectedParty.id)){
     push('WITHHOLDING_PARTY_MISMATCH','high','تحليل ضريبة الخصم مختلف عن تحليل المورد/العميل','سطر الخصم/الاستقطاع يحمل '+line.partyType+' / '+line.partyId+' بينما الطرف المقابل في القيد أو الفاتورة هو '+expectedParty.type+' / '+expectedParty.id+'.','وحّد كود الطرف التحليلي لسطر الضريبة مع المورد/العميل الصحيح. افحص احتمال تسجيل الضريبة على طرف آخر بالخطأ.',ctx);
    }else if(!expectedParty){
     push('WITHHOLDING_COUNTERPART_UNCLEAR','medium','تعذر تحديد الطرف المقابل لضريبة الخصم','يوجد سطر خصم/استقطاع لكن لم يمكن تحديد مورد أو عميل واحد بوضوح داخل القيد لمقارنة التحليل.','راجع المستند المرجعي وحدد الطرف صاحب الخصم قبل إقفال الحساب.',ctx);
    }
   });
   if(sourceInvoice&&sourceInvoice.invoiceType==='purchase'&&withholdingLines.length){
    const total=n(sourceInvoice.totals&&sourceInvoice.totals.total!==undefined?sourceInvoice.totals.total:sourceInvoice.total||0);
    const payableAmount=partyControlLines.filter(line=>String(line.partyId||'')===String(sourceInvoice.partyId||'')).reduce((sum,line)=>sum+n(line.credit),0);
    const withholdingAmount=withholdingLines.reduce((sum,line)=>sum+n(line.credit)+n(line.debit),0);
    if(total>0.01&&payableAmount>0.01&&Math.abs(total-payableAmount-withholdingAmount)>1){
     push('WITHHOLDING_AMOUNT_RECON','medium','قيمة الفاتورة لا تتطابق مع صافي المورد والخصم','إجمالي الفاتورة '+fmt(total)+' مقابل صافي حساب المورد '+fmt(payableAmount)+' والخصم/الاستقطاع '+fmt(withholdingAmount)+'؛ الفرق '+fmt(total-payableAmount-withholdingAmount)+'.','طابق إجمالي الفاتورة مع صافي المورد والخصم والضريبة، وتحقق من عدم تكرار أو إسقاط مبلغ.',Object.assign({accountCode:'2120',amount:Math.abs(total-payableAmount-withholdingAmount),category:'ضرائب وخصم'},journalBase));
    }
   }
   const reference=normalizeMatch(journal.reference||journal.invoiceNumber||journal.documentNumber||'');
   if(reference){
    const signature=[String(journal.date||''),reference,lines.map(line=>[String(line.accountCode||''),n(line.debit).toFixed(2),n(line.credit).toFixed(2),String(line.partyType||''),String(line.partyId||'')].join(':')).sort().join('|')].join('~');
    if(!journalSignatures.has(signature))journalSignatures.set(signature,[]);
    journalSignatures.get(signature).push(journal);
   }
  });
  journalSignatures.forEach(group=>{
   if(group.length<2)return;
   group.slice(1).forEach(journal=>push('POSSIBLE_DUPLICATE','medium','قيد مكرر محتمل بنفس التاريخ والمرجع والقيم','تم العثور على '+group.length+' قيود لها نفس التاريخ والمرجع وتركيبة الحسابات والقيم. قد يكون تكرارًا غير مقصود أو قيدًا صحيحًا مكررًا بمستند تجميعي.','قارن المستندات والمرفقات وأرقام الفواتير قبل الإبقاء على القيد أو طلب عكسه.',{journalId:journal.id,journalNumber:journal.number||journal.id,date:journal.date,category:'تكرار'}));
  });
  const controlAccounts=accounts.filter(account=>account.subledgerType&&!account.isGroup);
  controlAccounts.forEach(account=>{
   const code=String(account.code),gl=balanceBalances[code]||{debit:0,credit:0};
   const analytic=balanceFlat.filter(line=>String(line.accountCode)===code&&String(line.partyType||'')===String(account.subledgerType)&&String(line.partyId||''));
   const subDebit=analytic.reduce((sum,line)=>sum+n(line.debit),0),subCredit=analytic.reduce((sum,line)=>sum+n(line.credit),0);
   const diffDebit=n(gl.debit)-subDebit,diffCredit=n(gl.credit)-subCredit;
   if(Math.abs(diffDebit)>0.01||Math.abs(diffCredit)>0.01){
    push('CONTROL_SUBLEDGER_MISMATCH','high','الأستاذ العام لا يطابق مجموع الأستاذ المساعد','الحساب '+code+' — '+account.name+'؛ فرق المدين '+fmt(diffDebit)+' وفرق الدائن '+fmt(diffCredit)+'. قد يكون هناك قيد بلا طرف تحليلي أو بنوع تحليل خاطئ.','افتح كشف الحساب وقارن القيود ذات الأكواد التحليلية الخاطئة أو الناقصة قبل إقفال رصيد الموردين/العملاء.',{accountCode:code,accountName:account.name,amount:Math.abs(diffDebit)+Math.abs(diffCredit),date:period.to+'-01',category:'مطابقة الأستاذ المساعد'});
   }
  });
  const debitTotal=balanceFlat.reduce((sum,line)=>sum+n(line.debit),0),creditTotal=balanceFlat.reduce((sum,line)=>sum+n(line.credit),0);
  if(Math.abs(debitTotal-creditTotal)>0.01){
   push('TRIAL_BALANCE_UNBALANCED','high','ميزان المراجعة التراكمي غير متوازن','إجمالي المدين '+fmt(debitTotal)+' مقابل إجمالي الدائن '+fmt(creditTotal)+'؛ الفرق '+fmt(debitTotal-creditTotal)+'.','ابدأ بفحص القيود ذات فروق المدين والدائن والحسابات غير الموجودة بدليل الحسابات.',{amount:Math.abs(debitTotal-creditTotal),date:period.to+'-01',category:'سلامة الأستاذ'});
  }
  accounts.filter(account=>!account.isGroup).forEach(account=>{
   const totals=balanceBalances[String(account.code)]||{debit:0,credit:0};
   const normalNet=['asset','expense'].includes(String(account.type||''))?n(totals.debit)-n(totals.credit):n(totals.credit)-n(totals.debit);
   if(normalNet<-0.01){
    push('OPPOSITE_NATURE_BALANCE','low','رصيد الحساب بعكس طبيعته المعتادة','الحساب '+account.code+' — '+account.name+' يظهر رصيدًا عكسيًا بقيمة '+fmt(Math.abs(normalNet))+'. قد يكون رصيدًا مقدمًا أو تسوية صحيحة، لكنه يستحق الفحص.','راجع كشف الحساب والمستندات؛ لا تعتبر الرصيد العكسي خطأً تلقائيًا قبل استبعاد الدفعات المقدمة والتسويات والعكوس.',{accountCode:account.code,accountName:account.name,amount:Math.abs(normalNet),date:period.to+'-01',category:'طبيعة الرصيد'});
   }
  });
  const severityRank={high:0,medium:1,low:2};
  return findings.sort((a,b)=>(severityRank[a.severity]??3)-(severityRank[b.severity]??3)||String(a.date).localeCompare(String(b.date))||String(a.journalNumber).localeCompare(String(b.journalNumber)));
 };
 const saveAccountReviewFindingDecision=async(finding,nextStatus)=>{
  if(!finding||!canFinance('reports','edit')){setError('ليس لديك صلاحية تسجيل قرارات المراجع الذكي.');return;}
  setBusy(true);setError('');
  try{
   const result=await api('','POST',{action:'saveAccountReviewFindingDecision',findingId:finding.id,period:String(period.to||''),journalId:finding.journalId||'',accountCode:finding.accountCode||'',status:nextStatus,notes:accountReviewFindingNote||''});
   if(result.item)setAccountReviewFindingDecisions(old=>Object.assign({},old,{[result.item.findingId]:result.item}));
   setNotice('تم حفظ قرار المراجع للملاحظة: '+finding.title+'.');
  }catch(error){setError(error.message||String(error));}
  finally{setBusy(false);}
 };
 const renderAccountReview=()=>{
  const rowsForAccounts=accounts.map(account=>{
   const codes=accounts.filter(item=>accountIsInBranch(item,account.code)).map(item=>String(item.code));
   const codeSet=new Set(codes),lines=balanceFlat.filter(line=>codeSet.has(String(line.accountCode)));
   const debit=lines.reduce((sum,line)=>sum+n(line.debit),0),credit=lines.reduce((sum,line)=>sum+n(line.credit),0);
   const balance=account.nature==='credit'?credit-debit:debit-credit;
   return {account,codes,lines,debit,credit,balance,decision:accountReviewDecisionFor(account.code,'','')};
  });
  const visibleRows=rowsForAccounts.filter(row=>{
   const query=normalizeMatch(accountReviewSearch);
   const textMatch=!query||normalizeMatch(String(row.account.code)+' '+String(row.account.name)).includes(query);
   const balanceMatch=accountReviewFilter==='all'||(accountReviewFilter==='nonzero'&&Math.abs(row.balance)>0.005)||(accountReviewFilter==='matched'&&row.decision&&row.decision.status==='matched')||(accountReviewFilter==='follow_up'&&row.decision&&row.decision.status!=='matched');
   return textMatch&&balanceMatch;
  });
  const selected=rowsForAccounts.find(row=>String(row.account.code)===String(accountReviewSelectedCode||''))||null;
  const smartFindings=buildAccountReviewFindings().map(finding=>Object.assign({},finding,{decision:accountReviewFindingDecisions[finding.id]||null,status:accountReviewFindingDecisions[finding.id]&&accountReviewFindingDecisions[finding.id].status||'open'}));
  const openFindings=smartFindings.filter(finding=>!['resolved','accepted_risk'].includes(finding.status));
  const highFindings=openFindings.filter(finding=>finding.severity==='high'),mediumFindings=openFindings.filter(finding=>finding.severity==='medium'),lowFindings=openFindings.filter(finding=>finding.severity==='low');
  const visibleFindings=smartFindings.filter(finding=>accountReviewFindingFilter==='all'||(accountReviewFindingFilter==='open'&&!['resolved','accepted_risk'].includes(finding.status))||(accountReviewFindingFilter==='high'&&finding.severity==='high'&&!['resolved','accepted_risk'].includes(finding.status))||(accountReviewFindingFilter==='medium'&&finding.severity==='medium'&&!['resolved','accepted_risk'].includes(finding.status))||(accountReviewFindingFilter==='follow_up'&&finding.status==='follow_up')||(accountReviewFindingFilter==='resolved'&&['resolved','accepted_risk'].includes(finding.status)));
  const selectedFinding=smartFindings.find(finding=>finding.id===accountReviewSelectedFinding)||null;
  const findingStatusLabel=value=>({open:'مفتوحة',follow_up:'قيد المتابعة',resolved:'تمت المعالجة',accepted_risk:'مقبولة مع توثيق'}[value]||'مفتوحة');
  const findingSeverityLabel=value=>({high:'عالية',medium:'متوسطة',low:'تنبيه'}[value]||'تنبيه');
  const findingRows=visibleFindings.map(finding=>h('tr',{key:finding.id,className:'border-t align-top cursor-pointer hover:bg-blue-50',onClick:()=>{setAccountReviewSelectedFinding(finding.id);setAccountReviewFindingNote(finding.decision&&finding.decision.notes||'');}},
   h('td',{className:'p-2 whitespace-nowrap'},h('span',{className:'font-bold '+(finding.severity==='high'?'text-rose-700':finding.severity==='medium'?'text-amber-700':'text-slate-600')},findingSeverityLabel(finding.severity))),
   h('td',{className:'p-2 whitespace-nowrap'},finding.date),
   h('td',{className:'p-2'},finding.title),
   h('td',{className:'p-2 whitespace-nowrap'},finding.journalId?h('button',{type:'button',className:'text-blue-700 underline font-bold',onClick:()=>openStatementJournal(finding.journalId)},finding.journalNumber):'—'),
   h('td',{className:'p-2'},finding.accountCode?(finding.accountCode+' — '+finding.accountName):'—'),
   h('td',{className:'p-2 min-w-[260px] text-xs'},finding.reason),
   h('td',{className:'p-2 min-w-[260px] text-xs'},finding.action),
   h('td',{className:'p-2 whitespace-nowrap'},findingStatusLabel(finding.status)),
   h('td',{className:'p-2'},button('تفاصيل / قرار',()=>{setAccountReviewSelectedFinding(finding.id);setAccountReviewFindingNote(finding.decision&&finding.decision.notes||'');},'muted'))
  ));
  const decisionLabel=value=>({matched:'تمت المطابقة',follow_up:'يحتاج متابعة',requires_adjustment:'تسوية / قيد تصحيح مطلوب'}[value]||'لم تتم المراجعة');
  const decisionTone=value=>value==='matched'?'text-emerald-700':value==='follow_up'||value==='requires_adjustment'?'text-amber-700':'text-slate-500';
  const displayParty=party=>String(party&&(party.name||party.companyName||party.partyName||party.code||party.id)||'طرف بدون اسم');
  const money=value=>Math.round((Number(value||0)+Number.EPSILON)*100)/100;
  const roundingLimit=Math.max(0,Number(accountReviewSettings.roundingThreshold)||0),partyLimit=Math.max(0,Number(accountReviewSettings.partyThreshold)||0);
  const protectedAdjustmentCodes=new Set(['1110','1120','1150','1160','1190','1201','1202','1210','1220','1230','1240','1300','1410','2110','2120','2130','2140','2150','281']);
  const roundingCandidates=rowsForAccounts.filter(row=>{
   const account=row.account,name=normalizeMatch(account.name||'').replace(/\s+/g,'');
   if(account.isGroup||account.isControl||account.subledgerType||account.unmapped||!['asset','liability','revenue','expense'].includes(account.type)||protectedAdjustmentCodes.has(String(account.code)))return false;
   if(/ضريبه|رسومضريبيه|تامين|عهد|سلف|خزينه|بنك|مخزون|اصولثابته|معدات|اثاث|deposit|tax|bank|cash|inventory|fixedasset/.test(name))return false;
   const net=money(row.debit-row.credit);
   return Math.abs(net)>0&&Math.abs(net)<=roundingLimit;
  }).map(row=>({kind:'rounding',accountCode:String(row.account.code),accountName:row.account.name,net:money(row.debit-row.credit),partyId:'',partyName:'',partyType:''}));
  const smallPartyCandidates=[];
  accounts.filter(account=>!account.isGroup&&['vendor','customer'].includes(String(account.subledgerType||''))).forEach(account=>{
   const partyType=String(account.subledgerType),grouped=new Map();
   balanceFlat.filter(line=>String(line.accountCode)===String(account.code)&&String(line.partyType||'')===partyType&&String(line.partyId||'')).forEach(line=>{
    const partyId=String(line.partyId),entry=grouped.get(partyId)||{debit:0,credit:0};
    entry.debit+=n(line.debit);entry.credit+=n(line.credit);grouped.set(partyId,entry);
   });
   grouped.forEach((entry,partyId)=>{
    const net=money(entry.debit-entry.credit);
    if(!net||Math.abs(net)>partyLimit)return;
    const directory=partyType==='vendor'?allVendors:allClients,party=directory.find(item=>String(item.code||item.id)===partyId);
    smallPartyCandidates.push({kind:'party',accountCode:String(account.code),accountName:account.name,partyType,partyId,partyName:party?displayParty(party):partyId,partyExists:Boolean(party),net});
   });
  });
  const offsetForCandidate=candidate=>{
   const settings=accountReviewSettings||{},net=Number(candidate.net)||0;
   if(candidate.kind==='rounding')return String((net>0?settings.roundingDebitAccountCode:settings.roundingCreditAccountCode)||'');
   if(candidate.partyType==='vendor')return String((net>0?settings.supplierDebitOffsetAccount:settings.supplierCreditOffsetAccount)||'');
   return String((net>0?settings.customerDebitOffsetAccount:settings.customerCreditOffsetAccount)||'');
  };
  const offsetReady=candidate=>{
   const code=offsetForCandidate(candidate),account=accounts.find(item=>String(item.code)===code);
   return Boolean(account&&!account.isGroup&&account.active!==false&&!account.isControl&&!account.subledgerType&&account.type===(candidate.net>0?'expense':'revenue')&&(candidate.kind!=='party'||candidate.partyExists));
  };
  const adjustmentRow=candidate=>h('tr',{key:[candidate.kind,candidate.accountCode,candidate.partyType,candidate.partyId].join('|'),className:'border-t'},
   h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-bold text-start',onClick:()=>openStatementAccount(candidate.accountCode)},candidate.accountCode+' — '+candidate.accountName)),
   h('td',{className:'p-2'},candidate.kind==='rounding'?'فرق تقريب':candidate.partyType==='vendor'?'مورد':'عميل'),
   h('td',{className:'p-2'},candidate.partyName||'—'),
   h('td',{className:'p-2 text-end font-bold'},fmt(Math.abs(candidate.net))+(candidate.net>0?' مدين':' دائن')),
   h('td',{className:'p-2'},offsetForCandidate(candidate)||'لم يحدد'),
   h('td',{className:'p-2'},button('إعداد مسودة قيد',()=>prepareSmallBalanceAdjustment(candidate),'primary',busy||!canFinance('journal','add')||!offsetReady(candidate)))
  );
  const adjustmentAccountOptions=type=>[{value:'',label:'حدد الحساب المقابل'}].concat(accounts.filter(account=>!account.isGroup&&account.active!==false&&account.type===type&&!account.isControl&&!account.subledgerType).map(account=>({value:String(account.code),label:String(account.code)+' — '+String(account.name)})));
  const accountRows=visibleRows.map(row=>h('tr',{key:row.account.code,className:'border-t hover:bg-blue-50'},
   h('td',{className:'p-2 font-bold'},h('button',{type:'button',className:'text-blue-700 underline text-start',onClick:()=>{
    setAccountReviewSelectedCode(String(row.account.code));setAccountReviewSelectedParty('');setAccountReviewSelectedPartyType('');
    setAccountReviewNote(row.decision&&row.decision.notes||'');
   }},String(row.account.code)+' — '+row.account.name)),
   h('td',{className:'p-2'},row.account.type||'—'),
   h('td',{className:'p-2 text-end'},fmt(row.debit)),
   h('td',{className:'p-2 text-end'},fmt(row.credit)),
   h('td',{className:'p-2 text-end font-bold'},accountAnalysisBalanceText(row.balance)),
   h('td',{className:'p-2'},h('span',{className:'font-bold '+decisionTone(row.decision&&row.decision.status)},decisionLabel(row.decision&&row.decision.status)))
  ));
  const accountType=selected&&selected.account.subledgerType;
  const matchingPartyTypes=selected?Array.from(new Set(accounts.filter(item=>selected.codes.includes(String(item.code))&&['vendor','customer'].includes(String(item.subledgerType||''))).map(item=>String(item.subledgerType)))):[];
  const partyType=matchingPartyTypes.includes(accountType)?accountType:accountReviewSelectedPartyType&&matchingPartyTypes.includes(accountReviewSelectedPartyType)?accountReviewSelectedPartyType:matchingPartyTypes[0]||'';
  const partyAccounts=selected&&partyType?accounts.filter(item=>selected.codes.includes(String(item.code))&&item.subledgerType===partyType):[];
  const partyCodes=new Set(partyAccounts.map(item=>String(item.code)));
  const parties=partyType==='vendor'?allVendors:partyType==='customer'?allClients:[];
  const journalById=new Map();
  documents.filter(item=>item&&item.type==='journal').forEach(item=>journalById.set(String(item.id),item));
  journalRecords.forEach(item=>journalById.set(String(item.id),item));
  const partySummary=parties.map(party=>{
   const partyId=String(party.code||party.id||'');
   const lines=balanceFlat.filter(line=>partyCodes.has(String(line.accountCode))&&String(line.partyType||'')===partyType&&String(line.partyId||'')===partyId);
   const net=lines.reduce((sum,line)=>{
    const account=accounts.find(item=>String(item.code)===String(line.accountCode))||{};
    const normal=account.nature==='credit'?n(line.credit)-n(line.debit):n(line.debit)-n(line.credit);
    const expectedType=partyType==='vendor'?'liability':'asset';
    return sum+normal*(account.type===expectedType?1:-1);
   },0);
   const invoices=documents.filter(item=>item&&item.type==='invoice'&&item.status==='posted'&&String(item.invoiceType||'')===(partyType==='vendor'?'purchase':'sales')&&String(item.partyId||'')===partyId);
   return {party,partyId,lines,net,invoices,decision:accountReviewDecisionFor(selected.account.code,partyType,partyId)};
  }).filter(row=>Math.abs(row.net)>0.005||row.invoices.length||row.lines.length);
  const chosenParty=partySummary.find(row=>row.partyId===String(accountReviewSelectedParty||''))||null;
  const partyLines=chosenParty?chosenParty.lines.slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.journalId||'').localeCompare(String(b.journalId||''))||n(a.lineNo)-n(b.lineNo)):[];
  const invoiceNumberKey=invoice=>normalizeMatch(invoice.number||invoice.invoiceNumber||invoice.documentNumber||'');
  const lineMatchesInvoice=(line,invoice)=>{
   const header=journalById.get(String(line.journalId||''))||{};
   const refs=[line.reference,header.reference,header.invoiceNumber,header.documentNumber,header.number].map(normalizeMatch).filter(Boolean);
   const targets=[invoiceNumberKey(invoice),normalizeMatch(invoice.id||'')].filter(Boolean);
   return targets.some(target=>refs.includes(target));
  };
  const invoiceDetailRows=chosenParty?chosenParty.invoices.map(invoice=>{
   const total=n(invoice.totals&&invoice.totals.total!==undefined?invoice.totals.total:invoice.total||invoice.amount||0);
   const linkedPayments=partyLines.filter(line=>line.sourceType!=='invoice'&&lineMatchesInvoice(line,invoice));
   const paid=linkedPayments.reduce((sum,line)=>sum+Math.max(0,partyType==='vendor'?n(line.debit)-n(line.credit):n(line.credit)-n(line.debit)),0);
   const journalId=invoice.journalId||invoice.accountingJournalId||'';
   return h('tr',{key:invoice.id,className:'border-t'},
    h('td',{className:'p-2'},invoice.date||'—'),
    h('td',{className:'p-2 font-bold'},journalId?h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(journalId)},invoice.number||invoice.id):String(invoice.number||invoice.id)),
    h('td',{className:'p-2 text-end'},fmt(total)),
    h('td',{className:'p-2 text-end'},fmt(paid)),
    h('td',{className:'p-2 text-end font-bold'},linkedPayments.length?fmt(Math.max(0,total-paid)):'غير محدد — يحتاج تخصيص'),
    h('td',{className:'p-2'},linkedPayments.length?'يوجد سداد/تسوية بمرجع مطابق':'لم يتم ربط سداد مباشر برقم الفاتورة')
   );
  }):[];
  const unmatchedPayments=chosenParty?partyLines.filter(line=>{
   if(line.sourceType==='invoice')return false;
   const amount=partyType==='vendor'?n(line.debit)-n(line.credit):n(line.credit)-n(line.debit);
   return amount>0.005&&!chosenParty.invoices.some(invoice=>lineMatchesInvoice(line,invoice));
  }):[];
  const movementRows=partyLines.map((line,index)=>{
   const header=journalById.get(String(line.journalId||''))||{};
   const account=accounts.find(item=>String(item.code)===String(line.accountCode))||{};
   return h('tr',Object.assign({key:String(line.journalId)+'-'+String(line.lineNo)+'-'+index,className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
    h('td',{className:'p-2'},line.date||'—'),
    h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||header.number||line.journalId||'—')),
    h('td',{className:'p-2'},String(line.accountCode||'')+' — '+(account.name||'')),
    h('td',{className:'p-2'},statementDescriptionLink(line,line.description||line.journalDescription)),
    h('td',{className:'p-2'},line.reference||header.reference||header.invoiceNumber||'—'),
    h('td',{className:'p-2 text-end'},fmt(line.debit)),
    h('td',{className:'p-2 text-end'},fmt(line.credit))
   );
  });
  const unmatchedRows=unmatchedPayments.map((line,index)=>{
   const header=journalById.get(String(line.journalId||''))||{};
   return h('tr',Object.assign({key:String(line.journalId)+'-u-'+index,className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
    h('td',{className:'p-2'},line.date||'—'),
    h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||header.number||line.journalId||'—')),
    h('td',{className:'p-2'},line.reference||header.reference||'بدون مرجع فاتورة'),
    h('td',{className:'p-2 text-end font-bold'},fmt(Math.max(0,partyType==='vendor'?n(line.debit)-n(line.credit):n(line.credit)-n(line.debit)))),
    h('td',{className:'p-2 text-amber-700'},'دفعة غير مخصصة — تحقق من الطرف ورقم الفاتورة')
   );
  });
  const detailLines=selected?selected.lines.slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.journalId||'').localeCompare(String(b.journalId||''))||n(a.lineNo)-n(b.lineNo)):[];
  const generalRows=detailLines.map((line,index)=>{
   const account=accounts.find(item=>String(item.code)===String(line.accountCode))||{};
   return h('tr',Object.assign({key:String(line.journalId)+'-'+String(line.lineNo)+'-'+index,className:'border-t hover:bg-blue-50 cursor-pointer'},statementJournalRowProps(line)),
    h('td',{className:'p-2'},line.date||'—'),
    h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline',onClick:()=>openStatementJournal(line.journalId)},line.journalNumber||line.journalId||'—')),
    h('td',{className:'p-2'},String(line.accountCode||'')+' — '+(account.name||'')),
    h('td',{className:'p-2'},statementDescriptionLink(line,line.description||line.journalDescription)),
    h('td',{className:'p-2 text-end'},fmt(line.debit)),
    h('td',{className:'p-2 text-end'},fmt(line.credit))
   );
  });
  return panel('تحليل الحسابات والأطراف ومطابقة الأرصدة','مراجعة إقفال حتى نهاية '+period.to+'، مبنية على الأستاذ العام والقيود المرحلة والفواتير المرحلة. الفواتير تُربط آليًا بالسداد عند تطابق رقم الفاتورة في مرجع القيد فقط؛ الحركات غير المرتبطة تظهر كدفعات غير مخصصة ولا تُعتبر سدادًا مؤكدًا.',h('div',{className:'space-y-3'},
   h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
    metric('عدد الحسابات',String(accounts.length)),
    metric('حسابات بأرصدة غير صفرية',String(rowsForAccounts.filter(row=>Math.abs(row.balance)>0.005).length)),
    metric('حسابات تمت مراجعتها',String(rowsForAccounts.filter(row=>row.decision&&row.decision.status==='matched').length)),
    metric('حسابات تحتاج متابعة',String(rowsForAccounts.filter(row=>row.decision&&row.decision.status!=='matched').length))
   ),
   panel('مراجعة فروق التقريب والأرصدة الصغيرة','اقتراحات قابلة للتعديل فقط. لا يتم قفل طرف أو ترحيل قيد آليًا؛ يجب مراجعة الفواتير والدفعات والمستندات قبل إرسال المسودة للاعتماد.',h('div',{className:'space-y-3'},
    h('div',{className:'grid grid-cols-1 md:grid-cols-2 gap-2'},
     field('حد فرق التقريب بالجنيه',String(accountReviewSettings.roundingThreshold??1),value=>setAccountReviewSettings(previous=>Object.assign({},previous,{roundingThreshold:value})),'number'),
     field('حد الرصيد الصغير للمورد / العميل بالجنيه',String(accountReviewSettings.partyThreshold??10),value=>setAccountReviewSettings(previous=>Object.assign({},previous,{partyThreshold:value})),'number')
    ),
    h('div',{className:'grid grid-cols-1 md:grid-cols-2 gap-2'},
     select('حساب مدين مقابل فرق تقريب مدين',String(accountReviewSettings.roundingDebitAccountCode||''),value=>setAccountReviewSettings(previous=>Object.assign({},previous,{roundingDebitAccountCode:value})),adjustmentAccountOptions('expense')),
     select('حساب دائن مقابل فرق تقريب دائن',String(accountReviewSettings.roundingCreditAccountCode||''),value=>setAccountReviewSettings(previous=>Object.assign({},previous,{roundingCreditAccountCode:value})),adjustmentAccountOptions('revenue')),
     select('حساب مدين مقابل رصيد مورد / عميل مدين',String(accountReviewSettings.supplierDebitOffsetAccount||''),value=>setAccountReviewSettings(previous=>Object.assign({},previous,{supplierDebitOffsetAccount:value,customerDebitOffsetAccount:value})),adjustmentAccountOptions('expense')),
     select('حساب دائن مقابل رصيد مورد / عميل دائن',String(accountReviewSettings.supplierCreditOffsetAccount||''),value=>setAccountReviewSettings(previous=>Object.assign({},previous,{supplierCreditOffsetAccount:value,customerCreditOffsetAccount:value})),adjustmentAccountOptions('revenue'))
    ),
    h('div',{className:'flex flex-wrap gap-2 items-center'},button('حفظ إعدادات وحدود التسوية',()=>void saveAccountReviewSettings(),'primary',busy||!canFinance('reports','edit')),h('span',{className:'text-xs text-slate-500'},'الحسابات الافتراضية: 7901/7902 للمصروفات، و4301/4302 للمكاسب وفروق التقريب الدائنة. يمكنك تغييرها.')),
    h('div',{className:'rounded-lg border bg-slate-50 p-3 text-xs text-slate-600'},'تظهر فروق التقريب فقط للحسابات البسيطة غير الرقابية. يتم استبعاد الضرائب والتأمينات والعهد والسلف والبنوك والخزينة والمخزون والأصول الثابتة والعملاء والموردين. تسويات الأطراف منفصلة لكل مورد أو عميل ولكل حساب تحليلي، ولا تتم المقاصة بين مورد وعميل.'),
    panel('فروق التقريب في الحسابات المؤهلة','لا تشمل الحسابات المحمية أو الرقابية. لا يقترح النظام فرقًا يساوي صفرًا بعد التقريب لقرشين.',roundingCandidates.length?table(['الحساب','نوع التسوية','الطرف','الرصيد','الحساب المقابل','الإجراء'],roundingCandidates.map(adjustmentRow)):h('p',{className:'p-3 text-sm text-slate-500'},'لا توجد فروق تقريب ضمن الحد المحدد للحسابات المؤهلة.')),
    panel('الأرصدة الصغيرة للموردين والعملاء','كل سطر يخص طرفًا واحدًا وحسابًا تحليليًا واحدًا. راجع فواتير مفتوحة أو دفعات غير مخصصة قبل إنشاء القيد.',smallPartyCandidates.length?table(['الحساب','نوع التسوية','المورد / العميل','الرصيد','الحساب المقابل','الإجراء'],smallPartyCandidates.map(adjustmentRow)):h('p',{className:'p-3 text-sm text-slate-500'},'لا توجد أرصدة موردين أو عملاء داخل الحد المحدد أو لا توجد أطراف تحليلية مكتملة.'))
   )),
   panel('فاحص المراجع الذكي','يفحص القيود المرحلة بمنطق محاسبي قابل للتفسير: سلامة القيد، الحسابات، الأستاذ المساعد، تطابق المورد/العميل، ضريبة الخصم والاستقطاع، الفواتير والضريبة، التكرار، القيم الاستثنائية، وطبيعة الأرصدة. هذه تنبيهات للمراجع وليست أحكامًا آلية؛ لا يتم تعديل أو ترحيل أي قيد تلقائيًا.',h('div',{className:'space-y-3'},
    h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
     metric('ملاحظات مفتوحة',String(openFindings.length)),
     metric('مخاطر عالية',String(highFindings.length)),
     metric('ملاحظات متوسطة',String(mediumFindings.length)),
     metric('تنبيهات تستحق الفحص',String(lowFindings.length))
    ),
    h('div',{className:'flex flex-wrap items-center justify-between gap-2'},
     h('p',{className:'text-xs text-slate-500'},'نطاق الفحص: القيود المرحلة من '+period.from+' إلى '+period.to+'، والأرصدة التراكمية حتى '+period.to+'.'),
     select('تصفية الملاحظات',accountReviewFindingFilter,setAccountReviewFindingFilter,[{value:'open',label:'المفتوحة فقط'},{value:'high',label:'المخاطر العالية'},{value:'medium',label:'الملاحظات المتوسطة'},{value:'follow_up',label:'قيد المتابعة'},{value:'resolved',label:'المعالجة / المقبولة'},{value:'all',label:'كل الملاحظات'}])
    ),
    visibleFindings.length?table(['الخطورة','التاريخ','الملاحظة','رقم القيد','الحساب / السطر','سبب التنبيه','الإجراء المقترح','الحالة','إجراء'],findingRows):h('div',{className:'rounded-lg border border-dashed p-4 text-center text-sm text-slate-500'},'لا توجد ملاحظات مطابقة لهذا الفلتر في الفترة المحددة.'),
    selectedFinding?h('div',{className:'fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-3',onClick:()=>setAccountReviewSelectedFinding('')},h('section',{className:'w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-blue-200 bg-white p-4 shadow-2xl space-y-3',onClick:event=>event.stopPropagation()},
     h('div',{className:'flex flex-wrap justify-between gap-2 items-center'},h('strong',{className:'text-sm'},selectedFinding.title),button('إغلاق التفاصيل',()=>setAccountReviewSelectedFinding(''),'muted')),
     h('p',{className:'text-sm'},selectedFinding.reason),
     h('p',{className:'text-sm text-slate-700'},'الإجراء المقترح: '+selectedFinding.action),
     h('div',{className:'flex flex-wrap gap-2 text-xs'},h('span',null,'الخطورة: '+findingSeverityLabel(selectedFinding.severity)),h('span',null,'القيد: '+(selectedFinding.journalNumber||'—')),h('span',null,'الحساب: '+(selectedFinding.accountCode||'—'))),
     selectedFinding.journalId?button('فتح القيد واتخاذ إجراء',()=>openStatementJournal(selectedFinding.journalId),'primary'):selectedFinding.accountCode?button('فتح كشف الحساب',()=>openStatementAccount(selectedFinding.accountCode),'primary'):null,
      selectedFinding.similarJournals&&selectedFinding.similarJournals.length?h('div',{className:'rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2'},h('div',{className:'font-bold text-sm text-amber-900'},'قيود مشابهة للمقارنة ('+selectedFinding.similarJournals.length+')'),h('p',{className:'text-xs text-amber-800'},'اقتراحات للمقارنة حسب تطابق المرجع أو تقارب المبلغ والطرف؛ لا تعتبر إثباتًا على التكرار أو الخطأ.'),h('div',{className:'overflow-x-auto'},h('table',{className:'w-full text-xs'},h('thead',null,h('tr',null,['رقم القيد','التاريخ','المرجع','المبلغ','سبب التشابه','فتح'].map(label=>h('th',{key:label,className:'p-2 text-right'},label)))),h('tbody',null,selectedFinding.similarJournals.map(item=>h('tr',{key:item.id,className:'border-t'},h('td',{className:'p-2 font-bold'},item.number),h('td',{className:'p-2'},item.date||'—'),h('td',{className:'p-2'},item.reference||'—'),h('td',{className:'p-2 text-end'},fmt(item.amount)),h('td',{className:'p-2'},item.matchReason),h('td',{className:'p-2'},button('فتح',()=>openStatementJournal(item.id),'muted')))))))):h('p',{className:'text-xs text-slate-500'},'لم يتم العثور على قيد مشابه بدرجة كافية للمقارنة الآلية.'),
      field('ملاحظة المراجع والإجراء المتخذ',accountReviewFindingNote,setAccountReviewFindingNote),
     h('div',{className:'flex flex-wrap gap-2'},
      button('إعادة فتح',()=>void saveAccountReviewFindingDecision(selectedFinding,'open'),'muted',busy||!canFinance('reports','edit')),
      button('قيد المتابعة',()=>void saveAccountReviewFindingDecision(selectedFinding,'follow_up'),'primary',busy||!canFinance('reports','edit')),
      button('تمت المعالجة',()=>void saveAccountReviewFindingDecision(selectedFinding,'resolved'),'success',busy||!canFinance('reports','edit')),
      button('مقبولة مع توثيق',()=>void saveAccountReviewFindingDecision(selectedFinding,'accepted_risk'),'muted',busy||!canFinance('reports','edit'))
     ),
      h('div',{className:'flex justify-end'},button('إغلاق التفاصيل',()=>setAccountReviewSelectedFinding(''),'muted'))
     )
    ):null,
    h('p',{className:'text-xs text-slate-500'},'عند اختيار «تمت المعالجة»/ تُغلق متابعة الملاحظة فقط؛ يظل القيد الأصلي كما هو. التصحيح المحاسبي يتم من شاشة القيد المعتادة ثم يعاد فحص الفترة. «مقبولة مع توثيق» لا تعني أن البرنامج اعتبر المخالفة خطأً أو عدّل البيانات.')
   )),
   h('div',{className:'grid grid-cols-1 md:grid-cols-4 gap-2 items-end'},
    field('من شهر',period.from,value=>setPeriod(old=>Object.assign({},old,{from:value})),'month'),
    field('حتى شهر',period.to,value=>setPeriod(old=>Object.assign({},old,{to:value})),'month'),
    field('بحث الحساب',accountReviewSearch,setAccountReviewSearch),
    select('تصفية المراجعة',accountReviewFilter,setAccountReviewFilter,[{value:'all',label:'كل الحسابات'},{value:'nonzero',label:'أرصدة غير صفرية'},{value:'matched',label:'تمت مطابقتها'},{value:'follow_up',label:'تحتاج متابعة'}])
   ),
   h('div',{className:'flex flex-wrap gap-2 items-center'},button('تحديث الأرصدة',loadPeriod,'primary',busy),h('span',{className:'text-xs text-slate-500'},'جميع القيم بالجنيه المصري · الأرصدة تراكمية حتى '+period.to)),
   panel('قائمة الحسابات وحالة الإقفال','اضغط اسم الحساب لعرض تفاصيله وحركاته. الحسابات التجميعية تشمل الحسابات التابعة.',table(['الحساب','النوع','مدين','دائن','الرصيد الطبيعي','حالة الإقفال'],accountRows)),
   selected?h('div',{className:'space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3'},
    h('div',{className:'flex flex-wrap justify-between gap-2 items-center'},
     h('div',null,h('h3',{className:'font-extrabold'},'تفاصيل '+selected.account.code+' — '+selected.account.name),h('p',{className:'text-xs text-slate-500'},'الرصيد حتى '+period.to+' · '+(selected.account.isGroup?'يشمل الحسابات التابعة':'حساب تفصيلي'))),
     button('إغلاق التفاصيل',()=>{setAccountReviewSelectedCode('');setAccountReviewSelectedParty('');},'muted')
    ),
    h('div',{className:'grid grid-cols-2 md:grid-cols-4 gap-2'},
     metric('إجمالي المدين',fmt(selected.debit)),
     metric('إجمالي الدائن',fmt(selected.credit)),
     metric('الرصيد',accountAnalysisBalanceText(selected.balance)),
     metric('قرار المراجع',decisionLabel(selected.decision&&selected.decision.status))
    ),
    field('ملاحظات المراجع لهذا الحساب',accountReviewNote,setAccountReviewNote),
    h('div',{className:'flex flex-wrap gap-2'},
     button('تأكيد المطابقة',()=>void saveAccountReviewMark(selected.account.code,'','', 'matched'),'success',busy||!canFinance('reports','edit')),
     button('يحتاج متابعة',()=>void saveAccountReviewMark(selected.account.code,'','', 'follow_up'),'muted',busy||!canFinance('reports','edit')),
     button('يتطلب تسوية / قيد تصحيح',()=>void saveAccountReviewMark(selected.account.code,'','', 'requires_adjustment'),'danger',busy||!canFinance('reports','edit'))
    ),
    matchingPartyTypes.length?h('div',{className:'space-y-2'},
     matchingPartyTypes.length>1?select('نوع الطرف التحليلي',partyType,value=>{setAccountReviewSelectedPartyType(value);setAccountReviewSelectedParty('');},matchingPartyTypes.map(value=>({value,label:value==='vendor'?'الموردون':'العملاء'}))):null,
     panel(partyType==='vendor'?'الموردون — أرصدة واجبة السداد':'العملاء — أرصدة واجبة التحصيل','اختر الطرف لعرض فواتيره وحركاته والدفعات التي تحتاج إلى مطابقة.',table(['الطرف','إجمالي مدين','إجمالي دائن','الرصيد المطلوب','حالة المتابعة'],partySummary.map(row=>h('tr',{key:row.partyId,className:'border-t'},
      h('td',{className:'p-2'},h('button',{type:'button',className:'text-blue-700 underline font-bold',onClick:()=>{setAccountReviewSelectedParty(row.partyId);setAccountReviewSelectedPartyType(partyType);setAccountReviewNote(row.decision&&row.decision.notes||'');}},displayParty(row.party)+' ('+row.partyId+')')),
      h('td',{className:'p-2 text-end'},fmt(row.lines.reduce((sum,line)=>sum+n(line.debit),0))),
      h('td',{className:'p-2 text-end'},fmt(row.lines.reduce((sum,line)=>sum+n(line.credit),0))),
      h('td',{className:'p-2 text-end font-bold'},accountAnalysisBalanceText(row.net)),
      h('td',{className:'p-2'},h('span',{className:'font-bold '+decisionTone(row.decision&&row.decision.status)},decisionLabel(row.decision&&row.decision.status)))
     ))))
    ):null,
    chosenParty?h('div',{className:'space-y-3 rounded-xl border bg-white p-3'},
     h('div',{className:'flex flex-wrap justify-between gap-2'},h('h4',{className:'font-bold'},'متابعة '+(partyType==='vendor'?'المورد: ':'العميل: ')+displayParty(chosenParty.party)+' · '+chosenParty.partyId),h('strong',null,accountAnalysisBalanceText(chosenParty.net))),
     metric('إجمالي الفواتير المرحلة',fmt(chosenParty.invoices.reduce((sum,item)=>sum+n(item.totals&&item.totals.total!==undefined?item.totals.total:item.total||item.amount||0),0))),
     panel('الفواتير وما تم تخصيصه من سداد','يظهر المتبقي فقط عندما يتطابق مرجع السداد مع رقم الفاتورة. عند غياب المرجع يلزم تخصيص الدفعة يدويًا قبل تأكيد المتبقي.',table(['التاريخ','رقم الفاتورة / القيد','قيمة الفاتورة','سداد مرتبط بالمرجع','المتبقي حسب المرجع','نتيجة المطابقة'],invoiceDetailRows)),
     unmatchedRows.length?panel('دفعات وتسويات غير مخصصة','قد تكون دفعات صحيحة لم يكتب فيها رقم الفاتورة، أو سُجلت على طرف آخر بالخطأ. راجع الطرف والمرجع وافتح القيد قبل تسجيل قرار الإقفال.',table(['التاريخ','القيد','المرجع','القيمة','الإجراء المطلوب'],unmatchedRows)):null,
     panel('حركة حساب الطرف','كل الحركات المرحّلة على الحساب التحليلي للطرف المختار.',table(['التاريخ','رقم القيد','الحساب','البيان','المرجع','مدين','دائن'],movementRows)),
     field('ملاحظات المراجع للطرف',accountReviewNote,setAccountReviewNote),
     h('div',{className:'flex flex-wrap gap-2'},
      button('تأكيد مطابقة الطرف',()=>void saveAccountReviewMark(selected.account.code,partyType,chosenParty.partyId,'matched'),'success',busy||!canFinance('reports','edit')),
      button('الطرف يحتاج متابعة',()=>void saveAccountReviewMark(selected.account.code,partyType,chosenParty.partyId,'follow_up'),'muted',busy||!canFinance('reports','edit')),
      button('يتطلب تسوية',()=>void saveAccountReviewMark(selected.account.code,partyType,chosenParty.partyId,'requires_adjustment'),'danger',busy||!canFinance('reports','edit'))
     )
    ):null,
    !matchingPartyTypes.length?panel('حركة الحساب','راجع الحركات والأطراف المقابلة قبل إغلاق الحساب.',table(['التاريخ','رقم القيد','الحساب','البيان','مدين','دائن'],generalRows)):null
   ):h('div',{className:'rounded-lg border border-dashed p-4 text-center text-sm text-slate-500'},'اختر حسابًا من الجدول لبدء المراجعة التفصيلية.'),
   h('p',{className:'text-xs text-slate-500'},'تنبيه رقابي: اختلاف إجمالي الفواتير عن رصيد الأستاذ قد ينتج عن أرصدة افتتاحية أو دفعات مقدمة أو تسويات أو مدفوعات غير مخصصة؛ لا ينفذ النظام أي قيد أو تجميع تلقائيًا. سجل قرار المطابقة بعد فحص المستندات وكشف الطرف.')
  ));
 };

 const renderSmartClosingReview=()=>panel('الإقفال والمراجعة الذكية','مركز مستقل لإقفال الفترة ومراجعة أرصدة الأستاذ العام والأطراف، واكتشاف الانحرافات والمخاطر قبل تجهيز قيود التسوية. لا يتم تعديل الأرصدة أو ترحيل التسويات تلقائيًا؛ كل معالجة تمر عبر مسودة قيد ثم المراجعة والاعتماد.',h('div',{className:'space-y-3'},
  h('div',{className:'flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3'},
   h('div',{className:'flex flex-wrap items-end gap-2'},
    field('من شهر',period.from,value=>setPeriod(previous=>Object.assign({},previous,{from:value})),'month'),
    field('إلى شهر',period.to,value=>setPeriod(previous=>Object.assign({},previous,{to:value})),'month')
   ),
   h('div',{className:'flex flex-wrap gap-2'},
    button('تحديث أرصدة الفترة',()=>void loadPeriod(),'muted',busy),
    button(integrityAuditBusy?'جارٍ الفحص...':'تشغيل فحص سلامة القيود',runUnifiedReview,'primary',integrityAuditBusy||!canFinance('journal','view'))
   )
  ),
  panel('فحص سلامة القيود والدفاتر','اختبارات بنيوية ورقابية مستقلة عن تحليل أرصدة الحسابات والأطراف. راجع النتائج والتوصيات قبل فتح القيد أو تطبيق أي معالجة.',h('div',{className:'space-y-3'},
   panel('نطاق الفحص','يشمل الفحص اتزان القيود وصحة الحسابات والتوجيه، الأطراف التحليلية، جهات التمويل، مراكز التكلفة، الضرائب، الفواتير وربط الأطراف، السداد والتحصيل، ومطابقة الأستاذ المساعد وميزان المراجعة.',h('div',{className:'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2'},
    ...[
     {title:'سلامة القيد والتوازن',description:'وجود سطرين على الأقل، وصحة المبالغ، وعدم وجود قيم سالبة أو تحميل المدين والدائن في السطر نفسه، ومطابقة إجمالي الطرفين حتى مستوى القرش.'},
     {title:'صحة الحساب والتوجيه',description:'التأكد من وجود الحساب في الدليل، وأنه نشط ويقبل الترحيل وليس حسابًا تجميعيًا، وأن كل سطر موجّه إلى كود صحيح.'},
     {title:'الأطراف التحليلية',description:'التأكد من إلزامية الطرف التحليلي وصحة نوعه وكوده، ومطابقة العملاء والموردين وجهات التمويل مع سجلاتها المستقلة.'},
     {title:'جهات التمويل',description:'حساب 2150 يرتبط بدليل جهات التمويل المستقل فقط، ولا يقبل كود مورد. تتم مطابقة اسم الممول الوارد في بيان القيد مع سجل الممول.'},
     {title:'مراكز التكلفة',description:'التحقق من أن مركز التكلفة المرتبط بكل سطر موجود في دليل مراكز التكلفة.'},
     {title:'توجيه الضرائب',description:'قيمة مضافة مدخلات إلى 1410، ومخرجات إلى 2110، وخصم/إضافة إلى 2120، مع مراجعة توافق نوع الكود الضريبي مع حسابه المحاسبي.'},
     {title:'الفواتير وربط الأطراف',description:'مطابقة حساب المورد 281 أو العميل 1210 مع طرف الفاتورة المصدر، والتأكد من عدم سقوط حساب الرقابة أو تغيير كود الطرف.'},
     {title:'ضريبة الخصم والإضافة',description:'مقارنة الطرف التحليلي على 2120 بالطرف المقابل في حساب المورد 281 أو العملاء 1210، وإظهار اختلاف الكود والسبب.'},
     {title:'السداد والتحصيل',description:'فحص توجيه مدفوعات الموردين وتحصيلات العملاء، ومطابقة سداد الضرائب واسترداد القيمة المضافة مع مبالغ المستند والحسابات المقابلة.'},
     {title:'مطابقة الأستاذ المساعد',description:'مقارنة حركة كل حساب رقابي بإجمالي الأطراف التحليلية التابعة له، وإظهار فروق المدين والدائن حتى 0.01 جنيه.'},
     {title:'دفتر الأستاذ وميزان المراجعة',description:'مطابقة القيود المرحّلة مع فهرس الأستاذ حسب الحساب والفترة، واكتشاف الفهرس المفقود أو غير المؤرخ، وفحص اتزان إجمالي ميزان المراجعة.'},
     {title:'إعدادات الحسابات الرئيسية',description:'مراجعة نوع الحساب وطبيعته وربطه بالأستاذ المساعد للحسابات 1410 و2110 و2120 و2150 و281 و1210، مع التنبيه للقيود المعادة للتصحيح.'}
    ].map((rule,index)=>h('div',{key:index,className:'rounded-lg border border-slate-200 bg-white p-3 min-w-0'},
     h('div',{className:'text-xs font-extrabold text-slate-800 mb-1'},String(index+1)+'. '+rule.title),
     h('p',{className:'text-xs leading-6 text-slate-600'},rule.description)
    ))
   )),
   integrityAudit?renderIntegrityAuditPanel():h('div',{className:'rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500'},'لم يتم تشغيل فحص سلامة القيود بعد. شغّل الفحص لعرض الأخطاء والتنبيهات والتوصيات.')
  )),
  canFinance('reports','view')?renderAccountReview():null
 ));
 const renderQuickAdd = function() {
  if(!quickAddType)return null;
  const change=function(key,value){setQuickAddForm(function(old){return Object.assign({},old,{[key]:value});});};
  const typeLabels={chartOfAccounts:'حساب جديد',costCenters:'مركز تكلفة جديد',items:'صنف مخزني جديد',itemGroups:'مجموعة أصناف جديدة',warehouses:'مخزن جديد',bankAccounts:'حساب بنك جديد',taxCodes:'كود ضريبي جديد',parties:'عميل / مورد جديد',financingParties:'جهة تمويل جديدة',securityDepositParties:'جهة تأمينات مستردة جديدة',employeeAdvances:'كود سلفة موظف جديد',employeeCustodies:'كود عهدة موظف جديد'};
  const fields=[
   field('الكود',quickAddForm.code,function(v){change('code',v);}),
   field('الاسم',quickAddForm.name,function(v){change('name',v);}),
   h('label',{className:'inline-flex items-center gap-2 text-sm rounded-lg border border-slate-200 px-3 py-2'},h('input',{type:'checkbox',checked:quickAddForm.active!==false,onChange:function(e){change('active',e.target.checked);}}),'السجل نشط / متاح للاستخدام')
  ];
  if(quickAddType==='chartOfAccounts'){
   fields.push(select('نوع الحساب',quickAddForm.type,function(v){change('type',v);},[{value:'asset',label:'أصول'},{value:'liability',label:'التزامات'},{value:'equity',label:'حقوق ملكية'},{value:'revenue',label:'إيرادات'},{value:'expense',label:'مصروفات'}]));
   fields.push(select('الطبيعة',quickAddForm.nature,function(v){change('nature',v);},[{value:'debit',label:'مدين'},{value:'credit',label:'دائن'}]));
   fields.push(selectWithAdd('الحساب الأب',quickAddForm.parentCode,function(v){change('parentCode',v);},[{value:'',label:'بدون — حساب رئيسي'}].concat(accountParentOptions(quickAddOriginalCode)),'chartOfAccounts',{type:quickAddForm.type,nature:quickAddForm.nature,parentCode:quickAddForm.parentCode||'',isGroup:true},'quick-chart-parent-'+String(quickAddForm.code||'')));
   fields.push(h('p',{className:'text-xs text-slate-500'},'اختر الحساب التجميعي الأب لتحديد مستوى الحساب وتسلسله. الحسابات التجميعية فقط تصلح كحسابات أب؛ الحسابات التفصيلية لا تقبل حسابات فرعية.'));
   fields.push(select('تحليل الطرف',quickAddForm.subledgerType||'',function(v){change('subledgerType',v);},[{value:'',label:'بدون'},{value:'customer',label:'عميل'},{value:'vendor',label:'مورد'},{value:'employeeCustody',label:'موظف صاحب عهدة'},{value:'employeeAdvance',label:'موظف صاحب سلفة'},{value:'partnerCurrentAccount',label:'شريك — جاري الشركاء'},{value:'financingParty',label:'جهة تمويل / دائن — شريك أو جهة خارجية'}]));
   fields.push(h('label',{className:'inline-flex items-center gap-2 text-sm'},h('input',{type:'checkbox',checked:quickAddForm.isGroup,onChange:function(e){change('isGroup',e.target.checked);}}),'حساب تجميعي'));
  }
  if(quickAddType==='costCenters'){
   fields.push(select('المشروع المرتبط',quickAddForm.projectCode,function(v){change('projectCode',v);},[{value:'',label:'بدون مشروع'}].concat(projects.map(function(x){return {value:x.code||x.id,label:x.name||x.code};}))));
  }
  if(quickAddType==='items'){
   fields.push(select('تصنيف الصنف',quickAddForm.itemType,function(v){change('itemType',v);},[{value:'stock',label:'بضاعة / مخزون عام'},{value:'raw_material',label:'خامة'},{value:'finished_good',label:'منتج تام'},{value:'spare_part',label:'قطع غيار'},{value:'consumable',label:'مستهلكات تشغيل'},{value:'office_supply',label:'مستلزمات مكتبية'}]));
   fields.push(field('وحدة القياس',quickAddForm.unit,function(v){change('unit',v);}));
   fields.push(selectWithAdd('مجموعة الصنف',quickAddForm.groupCode,function(v){change('groupCode',v);},[{value:'',label:'بدون مجموعة'}].concat(rows(master.itemGroups).map(function(x){return {value:x.code,label:x.code+' — '+x.name};})),'itemGroups'));
   fields.push(field('الإصدار / Version',quickAddForm.version,function(v){change('version',v);}));
   fields.push(field('كود المخزن',quickAddForm.warehouseCode,function(v){change('warehouseCode',v);}));
  }
  if(quickAddType==='itemGroups'){
   fields.push(select('نوع المجموعة',quickAddForm.groupType,function(v){change('groupType',v);},[{value:'raw_material',label:'خامات'},{value:'finished_good',label:'منتجات تامة'},{value:'spare_part',label:'قطع غيار'},{value:'consumable',label:'مستهلكات'},{value:'office_supply',label:'مستلزمات مكتبية'},{value:'packaging',label:'مواد تعبئة وتغليف'},{value:'other',label:'أخرى'}]));
  }
  if(quickAddType==='taxCodes'){
   fields.push(select('نوع الضريبة',quickAddForm.taxType,function(v){change('taxType',v);},[{value:'vat_input',label:'قيمة مضافة مدخلات'},{value:'vat_output',label:'قيمة مضافة مخرجات'},{value:'withholding',label:'خصم/استقطاع'},{value:'addition',label:'إضافة'}]));
   fields.push(field('النسبة %',quickAddForm.rate,function(v){change('rate',v);},'number'));
   fields.push(field('بداية السريان',quickAddForm.effectiveFrom,function(v){change('effectiveFrom',v);},'date'));
  }
  if(quickAddType==='bankAccounts'){
   fields.push(selectWithAdd('الحساب المحاسبي المرتبط',quickAddForm.accountCode||'1120',function(v){change('accountCode',v);},posting.filter(function(a){return a.type==='asset'&&String(a.code)==='1120';}).map(function(a){return {value:a.code,label:a.code+' — '+a.name};}),'chartOfAccounts',{type:'asset',nature:'debit',parentCode:'1'},'quick-bank-account-'+String(quickAddForm.code||'')));
   fields.push(select('العملة',quickAddForm.currency||'EGP',function(v){change('currency',v);},[{value:'EGP',label:'جنيه مصري EGP'},{value:'USD',label:'دولار أمريكي USD'}]));
   fields.push(field('رقم الحساب البنكي',quickAddForm.accountNumber||quickAddForm.bankAccount||'',function(v){change('accountNumber',v);}));
   fields.push(field('IBAN',quickAddForm.iban||'',function(v){change('iban',v);}));
   fields.push(field('اسم البنك',quickAddForm.bankName||'',function(v){change('bankName',v);}));
  }
  if(quickAddType==='employeeAdvances'||quickAddType==='employeeCustodies'){
   const linkedUsers=(userDirectory||[]).filter(user=>user&&user.uid&&["active","نشط","مفعل","enabled"].includes(String(user.status||"").toLowerCase()));
   fields.push(select('اسم المستخدم المرتبط (اختياري)',quickAddForm.employeeUid||'',function(v){const user=linkedUsers.find(item=>String(item.uid)===String(v));setQuickAddForm(old=>Object.assign({},old,{employeeUid:v,name:old.name&&old.name.trim()?old.name:String(user&&(user.fullName||user.username||user.email)||'')}));},[{value:'',label:'بدون ربط بمستخدم'}].concat(linkedUsers.map(user=>({value:String(user.uid),label:(user.fullName||user.username||user.email||'مستخدم')+(user.username&&String(user.username)!==String(user.fullName||'')?' — @'+user.username:'')}))),'quick-employee-'+quickAddType));
   fields.push(h('p',{className:'text-xs text-slate-500 sm:col-span-2 lg:col-span-3'},'ربط الكود باسم مستخدم اختياري؛ يمكن إنشاء كود مستقل بدون مستخدم أو ربطه بحساب النظام الآن أو لاحقًا ما دامت لا توجد حركات تمنع تغيير الربط.'));
  }
  if(quickAddType==='financingParties'){
   fields.push(field('رقم مرجعي / رقم مستند التمويل',quickAddForm.reference||'',function(v){change('reference',v);}));
   fields.push(field('رقم تعريف / تسجيل (اختياري)',quickAddForm.taxNumber||'',function(v){change('taxNumber',v);}));
   fields.push(h('label',{className:'block text-xs font-bold text-slate-700 sm:col-span-2 lg:col-span-3'},'ملاحظات',h('textarea',{rows:2,value:quickAddForm.notes||'',onChange:function(e){change('notes',e.target.value);},className:'mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-normal bg-white'})));
  }
  if(quickAddType==='securityDepositParties'){
   fields.push(field('رقم مرجعي / رقم عقد أو إيصال',quickAddForm.reference||'',function(v){change('reference',v);}));
   fields.push(field('رقم تعريف / تسجيل (اختياري)',quickAddForm.taxNumber||'',function(v){change('taxNumber',v);}));
   fields.push(h('label',{className:'block text-xs font-bold text-slate-700 sm:col-span-2 lg:col-span-3'},'ملاحظات',h('textarea',{rows:2,value:quickAddForm.notes||'',onChange:function(e){change('notes',e.target.value);},className:'mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-normal bg-white'})));
  }
  if(quickAddType==='parties'){
   fields[0]=field('كود '+(quickAddForm.partyType==='vendor'?'المورد':'العميل'),quickAddForm.code,function(v){change('code',v);});
   fields[1]=field('اسم '+(quickAddForm.partyType==='vendor'?'المورد':'العميل'),quickAddForm.name,function(v){change('name',v);});
   fields.push(select('نوع الطرف',quickAddForm.partyType,function(v){change('partyType',v);},[{value:'vendor',label:'مورد'},{value:'customer',label:'عميل'}]));
   const addPartyField=(label,key,type)=>fields.push(field(label,quickAddForm[key],function(v){change(key,v);},type||'text'));
   addPartyField('الرقم الضريبي','taxNumber');
   addPartyField('السجل التجاري','commercialRegister');
   addPartyField('اسم مسؤول التواصل','contactPerson');
   addPartyField('الوظيفة / الصفة','contactTitle');
   addPartyField('رقم الهاتف','phone');
   addPartyField('رقم الموبايل','mobile');
   addPartyField('هاتف بديل','alternatePhone');
   addPartyField('البريد الإلكتروني','email','email');
   addPartyField('بريد إلكتروني بديل','alternateEmail','email');
   addPartyField('واتساب','whatsapp');
   addPartyField('الموقع الإلكتروني','website');
   addPartyField('المدينة','city');
   addPartyField('الدولة','country');
   addPartyField('الرمز البريدي','postalCode');
   addPartyField('شروط السداد','paymentTerms');
   addPartyField('حد الائتمان','creditLimit','number');
   fields.push(select('العملة',quickAddForm.currency,function(v){change('currency',v);},[{value:'EGP',label:'جنيه مصري EGP'},{value:'USD',label:'دولار أمريكي USD'},{value:'EUR',label:'يورو EUR'},{value:'SAR',label:'ريال سعودي SAR'},{value:'AED',label:'درهم إماراتي AED'}]));
   addPartyField('اسم البنك','bankName');
   addPartyField('رقم الحساب البنكي','bankAccount');
   addPartyField('IBAN','iban');
   fields.push(h('label',{className:'block text-xs font-bold text-slate-700 sm:col-span-2 lg:col-span-3'},'العنوان',h('textarea',{rows:2,value:quickAddForm.address||'',onChange:function(e){change('address',e.target.value);},className:'mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-normal bg-white'})));
   fields.push(h('label',{className:'block text-xs font-bold text-slate-700 sm:col-span-2 lg:col-span-3'},'ملاحظات',h('textarea',{rows:2,value:quickAddForm.notes||'',onChange:function(e){change('notes',e.target.value);},className:'mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-normal bg-white'})));
  }
  const currentQuickCodeSuggestion=getCodeSuggestion(quickAddType,quickAddForm);
  fields[0]=h('div',{className:'space-y-1 min-w-0'},
   fields[0],
   h('div',{className:'flex flex-wrap items-center gap-2'},button('اقتراح الكود التالي حسب النمط',()=>change('code',getCodeSuggestion(quickAddType,quickAddForm).code),'muted',busy)),
   h('small',{className:'block text-[11px] text-slate-500 font-normal'},codeHint(currentQuickCodeSuggestion))
  );
  const isParty=quickAddType==='parties';
  const isFinancingParty=quickAddType==='financingParties';
  const closeQuickAdd=()=>{if(busy)return;setQuickAddType('');setQuickAddTarget(null);setQuickAddParent(null);setQuickAddOriginalCode('');if(masterDirectoryOnly&&props.externalPartyRequest&&typeof props.onPartyMasterRequestComplete==="function")props.onPartyMasterRequestComplete();};
  return h('div',{className:'fixed inset-0 z-[240] bg-slate-950/70 flex items-center justify-center p-2 sm:p-3',onClick:closeQuickAdd},
   h('section',{className:'bg-white rounded-xl shadow-2xl w-full '+(isParty?'max-w-5xl':'max-w-2xl')+' p-3 sm:p-4 max-h-[94vh] overflow-auto',onClick:function(e){e.stopPropagation();}},
    h('div',{className:'flex items-center justify-between gap-2 mb-2 sticky top-0 bg-white z-10 py-1'},h('h3',{className:'font-bold text-base'},isParty?(quickAddForm.partyType==='vendor'?'بيانات مورد جديد':'بيانات عميل جديد'):isFinancingParty?'بيانات جهة تمويل جديدة':(typeLabels[quickAddType]||'إضافة كود')),button('إغلاق',closeQuickAdd,'muted',busy)),
    h('div',{className:'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2'},...fields),
    h('div',{className:'flex justify-end gap-2 mt-3 pt-2 border-t'},button('إلغاء',closeQuickAdd,'muted',busy),button(quickAddOriginalCode?'حفظ التعديلات':isParty?'حفظ واختيار الطرف':'حفظ الكود',saveQuickAdd,'primary',busy))
   )
  );
 };
 const statementAttachmentListModal=statementAttachmentList?h('div',{className:'fixed inset-0 z-[180] bg-slate-950/70 flex items-center justify-center p-2 sm:p-4',onClick:()=>setStatementAttachmentList(null)},
  h('section',{className:'w-full max-w-3xl max-h-[90vh] overflow-auto rounded-2xl bg-white shadow-2xl',onClick:e=>e.stopPropagation()},
   h('header',{className:'sticky top-0 z-10 flex items-center justify-between gap-2 bg-slate-900 p-4 text-white'},h('h3',{className:'font-extrabold'},statementAttachmentList.title||'مرفقات الحركة'),h('button',{type:'button',className:'rounded-lg border border-white/30 px-3 py-2 text-sm',onClick:()=>setStatementAttachmentList(null)},'إغلاق')),
   table(['اسم الملف','النوع','الحجم','الإجراء'],statementAttachmentList.attachments.map(item=>h('tr',{key:item.entityType+'/'+item.entityId+'/'+item.id,className:'border-t'},h('td',{className:'p-2'},item.fileName||'—'),h('td',{className:'p-2'},item.mimeType||'—'),h('td',{className:'p-2'},fmt((Number(item.fileSize)||0)/1024)+' KB'),h('td',{className:'p-2'},h('div',{className:'flex flex-wrap gap-1'},h('button',{type:'button',className:'rounded-lg border px-3 py-1 text-xs font-bold text-blue-700',onClick:()=>void openStatementAttachmentFile(item)},'فتح المرفق'),canDeleteStatementAttachment(item)?h('button',{type:'button',disabled:busy,className:'rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700',onClick:()=>void deleteStatementAttachment(item,invoiceDocumentIdForAttachment(item))},'حذف'):null)))))
  )):null;
 const statementAttachmentPreviewModal=statementAttachmentPreview?h('div',{className:'fixed inset-0 z-[190] bg-slate-950/80 flex items-center justify-center p-2 sm:p-4',onClick:closeStatementAttachmentPreview},
  h('section',{className:'flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl',onClick:e=>e.stopPropagation()},
   h('header',{className:'flex shrink-0 items-center justify-between gap-2 bg-slate-900 p-3 text-white'},h('div',{className:'font-bold truncate'},statementAttachmentPreview.fileName||'معاينة المرفق'),h('div',{className:'flex gap-2'},statementAttachmentPreview.attachment&&canDeleteStatementAttachment(statementAttachmentPreview.attachment)?h('button',{type:'button',disabled:busy,className:'rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700',onClick:async()=>{const item=statementAttachmentPreview.attachment,documentId=invoiceDocumentIdForAttachment(item),deleted=await deleteStatementAttachment(item,documentId);if(deleted)closeStatementAttachmentPreview();}},'حذف المرفق'):null,h('button',{type:'button',className:'rounded-lg border border-white/30 px-3 py-2 text-sm',onClick:closeStatementAttachmentPreview},'إغلاق'))),
   h('div',{className:'min-h-0 flex-1 overflow-auto bg-slate-100 p-2'},statementAttachmentPreview.kind==='media'?(statementAttachmentPreview.mimeType==='application/pdf'?h('iframe',{title:statementAttachmentPreview.fileName,src:statementAttachmentPreview.url,className:'h-full min-h-[70vh] w-full rounded-lg bg-white'}):h('img',{src:statementAttachmentPreview.url,alt:statementAttachmentPreview.fileName,className:'mx-auto max-h-full max-w-full object-contain'})):statementAttachmentPreview.kind==='text'?h('pre',{className:'whitespace-pre-wrap break-words rounded-lg bg-white p-4 text-sm'},statementAttachmentPreview.text):statementAttachmentPreview.kind==='table'?table((statementAttachmentPreview.rows[0]||[]).map((_,index)=>String(index+1)),statementAttachmentPreview.rows.slice(1).map((row,index)=>h('tr',{key:index,className:'border-t'},row.map((cell,column)=>h('td',{key:column,className:'p-2'},String(cell)))))):null)
  )):null;
 const renderOpeningBalances=()=>{
  const openingAccount=posting.find(account=>String(account.code)==="3900"&&!account.isGroup);
  const openingRecord=[...journalRecords,...documents].find(record=>record&&(record.openingBalance===true||record.sourceType==="openingBalance")&&!["cancelled","deleted","rejected"].includes(String(record.status||"")));
  const openingAccounts=posting.filter(account=>!["3900","1300"].includes(String(account.code)));
  const normalizedSearch=normalizeMatch(openingAccountSearch);
  const visibleAccounts=openingAccounts.filter(account=>!normalizedSearch||normalizeMatch([account.code,account.name,account.subledgerType||"",account.type||""].join(" ")).includes(normalizedSearch));
  const openingLines=[],openingErrors=[],openingInventoryRows=[];
  let openingDebit=0,openingCredit=0,openingInventoryQuantity=0,openingInventoryValue=0;
  const amountOf=value=>{if(value===undefined||value===null||String(value).trim()==="")return 0;return Number(value);};
  openingAccounts.forEach(account=>{
   const analyticType=analyticTypeForAccount(account,{}),analytic=Boolean(analyticType),cheque=["1130","2140"].includes(String(account.code)),tracked=analytic||cheque;
   if(tracked){
    (openingBalanceDetails[account.code]||[]).forEach((detail,index)=>{
     const hasData=Boolean(String(detail.amount||"").trim()||String(detail.dueDate||"").trim()||String(detail.checkNumber||"").trim()||String(detail.dueReference||"").trim());
     if(!hasData)return;
     const amount=amountOf(detail.amount);
     if(!Number.isFinite(amount)||amount<=0){openingErrors.push("أدخل مبلغًا أكبر من صفر في حساب "+account.code+" — "+account.name+"، السطر "+(index+1)+".");return;}
     if(analytic&&!String(detail.partyId||"").trim()){openingErrors.push("اختر الطرف التحليلي في حساب "+account.code+" — "+account.name+"، السطر "+(index+1)+".");return;}
     const dueDate=String(detail.dueDate||"").trim();
     if(dueDate&&!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)){openingErrors.push("تاريخ الاستحقاق غير صحيح في حساب "+account.code+"، السطر "+(index+1)+".");return;}
     const side=detail.side==="credit"?"credit":"debit";
     const line={accountCode:account.code,description:"رصيد افتتاحي",debit:side==="debit"?amount:0,credit:side==="credit"?amount:0};
     if(analytic){line.partyType=analyticType;line.partyId=String(detail.partyId);}
     if(analyticType==="securityDepositParty"&&side==="debit"&&!dueDate){openingErrors.push("يجب تحديد تاريخ الاستحقاق لكل رصيد مدين في حساب التأمينات المستردة لدى الغير، السطر "+(index+1)+".");return;}
     if(dueDate)line.dueDate=dueDate;
     if(String(detail.checkNumber||"").trim())line.checkNumber=String(detail.checkNumber).trim();
     if(String(detail.dueReference||"").trim())line.dueReference=String(detail.dueReference).trim();
     openingLines.push(line);openingDebit+=line.debit;openingCredit+=line.credit;
    });
   }else{
    const value=openingBalanceValues[account.code]||{},debitText=String(value.debit??"").trim(),creditText=String(value.credit??"").trim();
    if(debitText!==""||creditText!==""){
     const debit=amountOf(value.debit),credit=amountOf(value.credit);
     if(!Number.isFinite(debit)||!Number.isFinite(credit)||debit<0||credit<0){openingErrors.push("راجع قيم المدين والدائن للحساب "+account.code+" — "+account.name+".");return;}
     if(debit>0&&credit>0){openingErrors.push("لا يجوز إدخال مدين ودائن معًا لنفس الحساب "+account.code+" — "+account.name+".");return;}
     if(debit>0||credit>0){const line={accountCode:account.code,description:"رصيد افتتاحي",debit,credit};openingLines.push(line);openingDebit+=debit;openingCredit+=credit;}
    }
   }
  });
  const openingInventoryItems=rows(master.items).filter(item=>item&&item.active!==false);
  const openingInventoryWarehouses=rows(master.warehouses).filter(warehouse=>warehouse&&warehouse.active!==false);
  const openingInventoryKeys=new Set();
  openingInventoryLines.forEach((line,index)=>{
   const itemCode=String(line&&line.itemCode||"").trim(),warehouseCode=String(line&&line.warehouseCode||"default").trim()||"default";
   const quantityText=String((line&&line.quantity)??"").trim(),valueText=String((line&&line.value)??"").trim();
   if(!itemCode&&!quantityText&&!valueText)return;
   const item=openingInventoryItems.find(row=>String(row.code)===itemCode);
   const warehouse=warehouseCode==="default"?{code:"default",name:"المخزن الافتراضي"}:openingInventoryWarehouses.find(row=>String(row.code)===warehouseCode);
   const quantity=amountOf(line.quantity),value=amountOf(line.value),lineNumber=index+1;
   if(!itemCode||!item){openingErrors.push("اختر صنفًا موجودًا ونشطًا في سطر المخزون "+lineNumber+".");return;}
   if(!warehouse){openingErrors.push("اختر مخزنًا موجودًا ونشطًا للصنف "+itemCode+" في السطر "+lineNumber+".");return;}
   if(!Number.isFinite(quantity)||quantity<=0){openingErrors.push("أدخل كمية افتتاحية أكبر من صفر للصنف "+itemCode+" في السطر "+lineNumber+".");return;}
   if(!Number.isFinite(value)||value<=0){openingErrors.push("أدخل قيمة افتتاحية أكبر من صفر للصنف "+itemCode+" في السطر "+lineNumber+".");return;}
   const key=warehouseCode+"|"+itemCode;
   if(openingInventoryKeys.has(key)){openingErrors.push("لا تكرر الصنف "+itemCode+" في المخزن "+warehouseCode+"؛ اجمع الكمية والقيمة في سطر واحد.");return;}
   openingInventoryKeys.add(key);
   openingInventoryRows.push({itemCode,warehouseCode,quantity:String(quantity),value:String(value)});
   openingInventoryQuantity+=quantity;openingInventoryValue+=value;openingDebit+=value;
  });
  const openingInventoryItemOptions=[{value:"",label:"اختر الصنف"}].concat(openingInventoryItems.map(item=>({value:String(item.code),label:String(item.code)+" — "+String(item.name||item.code)})));
  const openingInventoryWarehouseOptions=[{value:"default",label:"المخزن الافتراضي"}].concat(openingInventoryWarehouses.map(warehouse=>({value:String(warehouse.code),label:String(warehouse.code)+" — "+String(warehouse.name||warehouse.code)})));
  const inventoryOpeningPanel=h("section",{className:"rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-3"},
   h("div",{className:"flex flex-wrap items-center justify-between gap-2"},
    h("div",null,h("h4",{className:"font-extrabold text-slate-800"},"الأرصدة الافتتاحية للمخزون"),h("p",{className:"text-xs text-slate-600"},"أدخل كل صنف في المخزن الخاص به مع الكمية والقيمة الإجمالية. ستُضاف الحركة إلى نفس قيد الأرصدة الافتتاحية، ولن يُنشأ قيد مستقل لكل صنف.")),
    button("＋ إضافة صنف للمخزون",()=>setOpeningInventoryLines(previous=>previous.concat([{itemCode:"",warehouseCode:"default",quantity:"",value:""}])),"primary",busy||!canFinance("inventory","add")||!openingInventoryItems.length)
   ),
   !canFinance("inventory","add")?h("p",{className:"text-xs text-amber-700"},"إدخال المخزون الافتتاحي يتطلب صلاحية إضافة في المخازن."):null,
   openingInventoryLines.length?h("div",{className:"space-y-2"},...openingInventoryLines.map((line,index)=>{
    const itemOptions=openingInventoryItemOptions.slice(),warehouseOptions=openingInventoryWarehouseOptions.slice();
    if(line.itemCode&&!itemOptions.some(option=>option.value===String(line.itemCode)))itemOptions.push({value:String(line.itemCode),label:String(line.itemCode)+" — صنف يحتاج مراجعة"});
    if(line.warehouseCode&&!warehouseOptions.some(option=>option.value===String(line.warehouseCode)))warehouseOptions.push({value:String(line.warehouseCode),label:String(line.warehouseCode)+" — مخزن يحتاج مراجعة"});
    const update=patch=>setOpeningInventoryLines(previous=>previous.map((row,rowIndex)=>rowIndex===index?Object.assign({},row,patch):row));
    return h("div",{key:"opening-inventory-"+index,className:"grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-2 items-end rounded-lg border border-indigo-100 bg-white p-3"},
     h("div",{className:"sm:col-span-2 xl:col-span-4"},select("الصنف",String(line.itemCode||""),value=>update({itemCode:value}),itemOptions)),
     h("div",{className:"sm:col-span-2 xl:col-span-3"},select("المخزن",String(line.warehouseCode||"default"),value=>update({warehouseCode:value}),warehouseOptions)),
     h("div",{className:"xl:col-span-2"},field("الكمية",line.quantity||"",value=>update({quantity:value}),"number",{min:"0"})),
     h("div",{className:"xl:col-span-2"},field("القيمة الإجمالية",line.value||"",value=>update({value}),"number",{min:"0"})),
     h("div",{className:"xl:col-span-1 flex items-end"},button("حذف",()=>setOpeningInventoryLines(previous=>previous.filter((row,rowIndex)=>rowIndex!==index)),"danger",busy))
    );
   })):h("div",{className:"rounded-lg border border-dashed border-indigo-200 bg-white p-4 text-center text-sm text-slate-500"},"لم تتم إضافة أصناف مخزون افتتاحية بعد. اضغط «إضافة صنف للمخزون» لإدخال أول صنف."),
   h("div",{className:"flex flex-wrap gap-4 text-sm font-bold text-indigo-900"},
    h("span",null,"عدد الأصناف/المخازن: "+openingInventoryRows.length),
    h("span",null,"إجمالي الكمية: "+fmt(openingInventoryQuantity)),
    h("span",null,"إجمالي قيمة المخزون: "+fmt(openingInventoryValue))
   )
  );
  const difference=openingDebit-openingCredit,offsetDebit=difference< -0.005?Math.abs(difference):0,offsetCredit=difference>0.005?difference:0;
  const openingDateInvalid=Boolean(accountingStartMonth&&/^(\d{4})-(\d{2})$/.test(accountingStartMonth)&&openingBalanceDate>=accountingStartMonth+"-01");
  const updateOpeningDetail=(code,index,patch)=>setOpeningBalanceDetails(previous=>Object.assign({},previous,{[code]:(previous[code]||[]).map((row,rowIndex)=>rowIndex===index?Object.assign({},row,patch):row)}));
  const detailAccount=openingAccounts.find(account=>String(account.code)===String(openingDetailAccount));
  const openOpeningAccountDetails=account=>{const type=analyticTypeForAccount(account,{});if(type==="bankAccount"&&!(openingBalanceDetails[account.code]||[]).length)setOpeningBalanceDetails(previous=>Object.assign({},previous,{[account.code]:[{partyId:"BDE-EGP",side:"debit",amount:"",dueDate:"",checkNumber:"",dueReference:""}]}));setOpeningDetailAccount(String(account.code));};
  const detailAccountAnalyticType=detailAccount?analyticTypeForAccount(detailAccount,{}):"",detailAccountAnalytic=Boolean(detailAccountAnalyticType),detailAccountCheque=Boolean(detailAccount&&["1130","2140"].includes(String(detailAccount.code)));
  const detailModal=detailAccount?h("div",{className:"fixed inset-0 z-[180] flex items-center justify-center bg-slate-950/60 p-3",onClick:()=>{setOpeningDetailAccount("");setJournalPickerOpen({});}},
   h("section",{className:"w-full max-w-5xl max-h-[92vh] overflow-auto rounded-2xl bg-white p-4 md:p-5 shadow-2xl space-y-3",onClick:event=>event.stopPropagation()},
    h("div",{className:"flex flex-wrap items-center justify-between gap-3"},
     h("div",null,h("h3",{className:"text-lg font-extrabold"},"تفاصيل الرصيد والاستحقاقات: "+detailAccount.code+" — "+detailAccount.name),h("p",{className:"text-sm text-slate-500"},detailAccountAnalytic?"أدخل رصيد كل طرف تحليلي وتاريخ استحقاقه بصورة مستقلة.":"أدخل كل شيك وارد أو صادر وتاريخ استحقاقه ورقمه بصورة مستقلة.")),
     button("إغلاق",()=>{setOpeningDetailAccount("");setJournalPickerOpen({});},"muted")
    ),
    h("div",{className:"space-y-2"},
     ...(openingBalanceDetails[detailAccount.code]||[]).map((detail,index)=>h("div",{key:detailAccount.code+"-"+index,className:"grid grid-cols-1 md:grid-cols-12 gap-2 items-end rounded-xl border bg-slate-50 p-3"},
      h("div",{className:"md:col-span-4"},detailAccountAnalytic?analyticPickerWithAdd("الطرف التحليلي",detailAccountAnalyticType,detail.partyId||"",value=>updateOpeningDetail(detailAccount.code,index,{partyId:value}),openingAnalyticOptions(detailAccountAnalyticType,detailAccount.code,detail.partyId),"opening-balance-"+detailAccount.code+"-"+index):field("رقم الشيك",detail.checkNumber||"",value=>updateOpeningDetail(detailAccount.code,index,{checkNumber:value}))),
      h("div",{className:"md:col-span-2"},select("طبيعة الرصيد",detail.side||detailAccount.nature||"debit",value=>updateOpeningDetail(detailAccount.code,index,{side:value}),[{value:"debit",label:"مدين"},{value:"credit",label:"دائن"}])),
      h("div",{className:"md:col-span-2"},field("المبلغ",detail.amount||"",value=>updateOpeningDetail(detailAccount.code,index,{amount:value}),"number",{min:"0"})),
      h("div",{className:"md:col-span-2"},field("تاريخ الاستحقاق",detail.dueDate||"",value=>updateOpeningDetail(detailAccount.code,index,{dueDate:value}),"date")),
      h("div",{className:"md:col-span-1"},field("المرجع",detail.dueReference||"",value=>updateOpeningDetail(detailAccount.code,index,{dueReference:value}))),
      h("div",{className:"md:col-span-1 flex items-end"},button("حذف",()=>setOpeningBalanceDetails(previous=>Object.assign({},previous,{[detailAccount.code]:(previous[detailAccount.code]||[]).filter((row,rowIndex)=>rowIndex!==index)})),"danger"))
     ))
    ),
    h("div",{className:"flex flex-wrap items-center justify-between gap-2"},
     button(detailAccountAnalytic?"＋ إضافة طرف":"＋ إضافة شيك",()=>setOpeningBalanceDetails(previous=>Object.assign({},previous,{[detailAccount.code]:(previous[detailAccount.code]||[]).concat([{partyId:"",side:detailAccount.nature==="credit"?"credit":"debit",amount:"",dueDate:"",checkNumber:"",dueReference:""}])})),"primary"),
     h("div",{className:"text-sm font-bold text-slate-700"},"عدد التفاصيل: "+(openingBalanceDetails[detailAccount.code]||[]).filter(row=>row.partyId||row.amount||row.dueDate||row.checkNumber).length)
    )
   )
  ):null;
  const accountRows=visibleAccounts.map(account=>{
   const analyticType=analyticTypeForAccount(account,{}),analytic=Boolean(analyticType),cheque=["1130","2140"].includes(String(account.code)),tracked=analytic||cheque,values=openingBalanceValues[account.code]||{},details=openingBalanceDetails[account.code]||[];
   const accountDebit=tracked?details.reduce((sum,row)=>sum+(row.side==="credit"?0:Math.max(0,amountOf(row.amount)||0)),0):Math.max(0,amountOf(values.debit)||0);
   const accountCredit=tracked?details.reduce((sum,row)=>sum+(row.side==="credit"?Math.max(0,amountOf(row.amount)||0):0),0):Math.max(0,amountOf(values.credit)||0);
   return h("div",{key:account.code,className:"grid grid-cols-1 md:grid-cols-12 gap-3 items-end rounded-xl border border-slate-200 bg-white p-3"},
    h("div",{className:"md:col-span-4 min-w-0"},
     h("div",{className:"font-extrabold text-slate-800"},account.code+" — "+account.name),
     h("div",{className:"mt-1 flex flex-wrap gap-2 text-xs text-slate-500"},
      h("span",null,({asset:"أصول",liability:"التزامات",equity:"حقوق ملكية",revenue:"إيرادات",expense:"مصروفات"}[account.type]||account.type)),
      h("span",null,account.nature==="credit"?"طبيعته دائن":"طبيعته مدين"),
      analytic?h("span",{className:"font-bold text-indigo-700"},"تحليلي: "+analyticPartyLabel(analyticType)):cheque?h("span",{className:"font-bold text-indigo-700"},"حساب شيكات — متابعة الاستحقاق"):null
     )
    ),
    h("div",{className:"md:col-span-2"},
     tracked?button((analytic?"تفاصيل الأطراف":"تفاصيل الشيكات")+" ("+details.filter(row=>row.amount||row.dueDate||row.checkNumber).length+")",()=>openOpeningAccountDetails(account),"muted"):
      h("div",{className:"rounded-lg border border-dashed border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-500 text-center"},"رصيد مباشر")
    ),
    h("div",{className:"md:col-span-3"},
     tracked?h("div",{className:"rounded-lg border bg-slate-50 px-3 py-2"},h("div",{className:"text-xs text-slate-500"},"إجمالي المدين"),h("b",{className:"tabular-nums"},fmt(accountDebit))):
      field("مدين",values.debit||"",value=>setOpeningBalanceValues(previous=>Object.assign({},previous,{[account.code]:Object.assign({},previous[account.code]||{},{debit:value})})),"number",{min:"0"})
    ),
    h("div",{className:"md:col-span-3"},
     tracked?h("div",{className:"rounded-lg border bg-slate-50 px-3 py-2"},h("div",{className:"text-xs text-slate-500"},"إجمالي الدائن"),h("b",{className:"tabular-nums"},fmt(accountCredit))):
      field("دائن",values.credit||"",value=>setOpeningBalanceValues(previous=>Object.assign({},previous,{[account.code]:Object.assign({},previous[account.code]||{},{credit:value})})),"number",{min:"0"})
    )
   );
  });
  const saveOpeningBalanceDraft=async()=>{
   if(!canFinance("journal","add")){setError("ليس لديك صلاحية حفظ مسودة الأرصدة الافتتاحية.");return;}
   setOpeningBalanceDraftSaving(true);setError("");
   try{
    const result=await api("","POST",{action:"saveOpeningBalancesDraft",date:openingBalanceDate,values:openingBalanceValues,details:openingBalanceDetails,inventoryLines:openingInventoryLines});
    setOpeningBalanceDraftSavedAt(Number(result.updatedAt)||Date.now());
    setNotice("تم حفظ مسودة الأرصدة الافتتاحية بنجاح. يمكنك الخروج والعودة لاستكمالها دون إعادة إدخال البيانات.");
   }catch(error){setError(error.message||String(error));}
   finally{setOpeningBalanceDraftSaving(false);}
  };
  const submitOpeningBalance=async()=>{
   if(!canFinance("journal","add")){setError("ليس لديك صلاحية إنشاء قيد الأرصدة الافتتاحية.");return;}
   if(openingRecord){setError("يوجد قيد أرصدة افتتاحية مسجل بالفعل. افتحه من شاشة المراجعة أو القيود اليومية بدل إنشاء قيد مكرر.");return;}
   if(!openingBalanceDate||openingDateInvalid){setError("يجب أن يكون تاريخ الأرصدة الافتتاحية قبل أول يوم في الفترة المحاسبية ("+accountingStartMonth+"-01).");return;}
   if(openingErrors.length){setError(openingErrors[0]);return;}
   if(!openingLines.length&&!openingInventoryRows.length){setError("أدخل رصيد حساب أو رصيد مخزون واحدًا على الأقل قبل إنشاء القيد.");return;}
   if(openingLines.length+openingInventoryRows.length>1999){setError("عدد تفاصيل الأرصدة تجاوز الحد المسموح. قسّم الإدخال إلى دفعات أصغر.");return;}
   if(openingInventoryRows.length&&!canFinance("inventory","add")){setError("إدخال المخزون الافتتاحي يتطلب صلاحية إضافة في المخازن.");return;}
   if(!openingAccount){setError("حساب 3900 — موازنة الأرصدة الافتتاحية غير موجود أو غير قابل للترحيل في دليل الحسابات.");return;}
   setBusy(true);setError("");
   try{
    const result=await api("","POST",{action:"submitOpeningBalances",date:openingBalanceDate,reference:"OPENING-"+openingBalanceDate,description:"قيد الأرصدة الافتتاحية حتى "+openingBalanceDate,lines:openingLines,inventoryLines:openingInventoryRows});
    setNotice("تم إنشاء قيد الأرصدة الافتتاحية رقم "+(result.number||result.id)+" وإرساله إلى المراجعة. لن تتغير الأرصدة إلا بعد الاعتماد والترحيل.");
    setOpeningDetailAccount("");setJournalPickerOpen({});
    setOpeningBalanceValues({});setOpeningBalanceDetails({});setOpeningInventoryLines([]);setOpeningBalanceDraftSavedAt(0);
    await refresh();
   }catch(error){setError(error.message||String(error));}
   finally{setBusy(false);}
  };
  return h("div",{className:"space-y-4"},
   h("div",{className:"flex flex-wrap items-end justify-between gap-3"},
    h("div",null,h("h3",{className:"text-xl font-extrabold"},"الأرصدة الافتتاحية"),h("p",{className:"text-sm text-slate-500"},"أدخل أرصدة الحسابات مرة واحدة، مع توزيع الحسابات الرقابية على الأطراف المرتبطة بها.")),
    h("div",{className:"min-w-[230px]"},field("تاريخ الأرصدة الافتتاحية",openingBalanceDate,value=>setOpeningBalanceDate(value),"date"))
   ),
   h("div",{className:"rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"},
    "يجب أن يسبق تاريخ القيد أول يوم في الفترة المحاسبية. الحساب 3900 — موازنة الأرصدة الافتتاحية — يُستخدم تلقائيًا لموازنة الفرق. الحسابات التحليلية لا تُقبل كإجمالي فقط؛ أدخل رصيد كل مورد أو عميل أو موظف على حدة. إذا كنت ستستورد قيود يناير كاملة، فلا تكرر حركة الفترة نفسها داخل الرصيد الافتتاحي."
   ),
   inventoryOpeningPanel,
   openingRecord?h("div",{className:"flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3"},
    h("div",null,h("b",{className:"text-indigo-900"},"يوجد قيد أرصدة افتتاحية بالفعل"),h("div",{className:"text-sm text-indigo-800"},"رقم القيد: "+(openingRecord.number||openingRecord.id)+" — التاريخ: "+(openingRecord.date||"—")+" — الحالة: "+status(openingRecord.status))),
    button("فتح القيد",()=>openJournalModal(openingRecord),"muted")
   ):null,
   h("div",{className:"grid grid-cols-1 sm:grid-cols-3 gap-3"},
    metric("إجمالي المدين",moneyLabel(openingDebit)),metric("إجمالي الدائن",moneyLabel(openingCredit)),metric("الفرق قبل الحساب الموازن",moneyLabel(difference))
   ),
   panel("أرصدة الحسابات","",h("div",{className:"space-y-3"},
    field("ابحث عن حساب بالاسم أو الكود",openingAccountSearch,setOpeningAccountSearch,"search"),
    h("div",{className:"max-h-[58vh] overflow-auto space-y-2 pr-1"},accountRows.length?accountRows:h("div",{className:"rounded-lg border border-dashed p-4 text-center text-sm text-slate-500"},"لا توجد حسابات مطابقة للبحث.")),
    h("div",{className:"rounded-xl border border-indigo-200 bg-indigo-50 p-3"},
     h("div",{className:"font-extrabold text-indigo-900"},"3900 — "+(openingAccount&&openingAccount.name||"حساب موازنة الأرصدة الافتتاحية")+" (حساب موازن تلقائي)"),
     h("div",{className:"mt-2 flex flex-wrap gap-4 text-sm font-bold text-indigo-900"},h("span",null,"مدين: "+fmt(offsetDebit)),h("span",null,"دائن: "+fmt(offsetCredit)))
    )
   )),
   openingErrors.length?h("div",{className:"rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"},openingErrors[0]):null,
   openingDateInvalid?h("div",{className:"rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"},"تاريخ القيد يجب أن يكون قبل "+accountingStartMonth+"-01."):null,
   h("div",{className:"flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3"},
    h("div",{className:"text-sm text-slate-600"},
     "عدد سطور الحسابات: "+openingLines.length+" — سطور المخزون: "+openingInventoryRows.length+" — حساب الموازنة سيُضاف آليًا عند الحاجة.",
     openingBalanceDraftSavedAt?h("div",{className:"mt-1 text-xs text-emerald-700"},"آخر مسودة محفوظة: "+new Date(openingBalanceDraftSavedAt).toLocaleString("ar-EG")):null,
     openingBalanceDraftLoading?h("div",{className:"mt-1 text-xs text-slate-500"},"جارٍ استرجاع آخر مسودة..."):null
    ),
    h("div",{className:"flex flex-wrap gap-2"},
     button(openingBalanceDraftSaving?"جارٍ حفظ المسودة...":"حفظ كمسودة",saveOpeningBalanceDraft,"muted",busy||openingBalanceDraftSaving||openingBalanceDraftLoading||!canFinance("journal","add")),
     button("إنشاء القيد وإرساله للمراجعة",submitOpeningBalance,"primary",busy||openingBalanceDraftSaving||openingBalanceDraftLoading||Boolean(openingRecord)||openingErrors.length>0||openingDateInvalid||(!openingLines.length&&!openingInventoryRows.length)||!openingAccount||!canFinance("journal","add"))
    )
   ),
   detailModal
  );
};

 const renderDueCollections=()=>{
  const todayDate=today(),allItems=(dueCollectionItems||[]).slice().sort((a,b)=>String(a.dueDate||"").localeCompare(String(b.dueDate||""))||String(a.journalDate||"").localeCompare(String(b.journalDate||""))),query=normalizeMatch(dueCollectionSearch||"");
  const matched=allItems.filter(item=>{
   const text=normalizeMatch([item.dueDate,item.kind,item.accountCode,item.accountName,item.partyId,item.partyName,item.checkNumber,item.reference,item.journalNumber,item.description].join(" "));
   if(query&&!text.includes(query))return false;
   if(dueCollectionFilter==="receivable"&&item.direction!=="receivable")return false;
   if(dueCollectionFilter==="payable"&&item.direction!=="payable")return false;
   if(dueCollectionFilter==="overdue"&&!(String(item.dueDate||"")<todayDate&&n(item.remainingAmount)>0.005))return false;
   if(dueCollectionFilter==="dueToday"&&String(item.dueDate||"")!==todayDate)return false;
   return true;
  });
  const receivableTotal=matched.filter(item=>item.direction==="receivable").reduce((sum,item)=>sum+n(item.remainingAmount),0);
  const payableTotal=matched.filter(item=>item.direction==="payable").reduce((sum,item)=>sum+n(item.remainingAmount),0);
  const overdueTotal=matched.filter(item=>String(item.dueDate||"")<todayDate).reduce((sum,item)=>sum+n(item.remainingAmount),0);
  const dueCount=matched.filter(item=>String(item.dueDate||"")<=todayDate&&n(item.remainingAmount)>0.005).length;
  const listRows=matched.map(item=>{
   const delta=Math.round((Date.parse(todayDate+"T00:00:00Z")-Date.parse(String(item.dueDate)+"T00:00:00Z"))/86400000),isDue=delta>=0,collectDue=item.direction==="receivable"&&isDue,kind=item.kind==="incomingCheque"?"شيك وارد":item.kind==="outgoingCheque"?"شيك صادر":item.direction==="receivable"?"مبلغ مستحق لنا":"مبلغ مستحق علينا",statusLabel=delta>0?"متأخر "+delta+" يوم":delta===0?"مستحق اليوم":"قادم";
   return h("tr",{key:String(item.journalId)+"-"+String(item.lineNo),className:collectDue?"bg-emerald-50 text-emerald-900":isDue?"bg-amber-50 text-amber-900":"border-t"},
    h("td",{className:"p-2 font-bold whitespace-nowrap"},item.dueDate||"—"),
    h("td",{className:"p-2 whitespace-nowrap"},kind),
    h("td",{className:"p-2 min-w-[180px]"},String(item.accountCode||"")+" — "+String(item.accountName||"")),
    h("td",{className:"p-2 min-w-[150px]"},item.partyName||item.partyId||"—"),
    h("td",{className:"p-2 whitespace-nowrap"},item.checkNumber||item.reference||"—"),
    h("td",{className:"p-2 text-end whitespace-nowrap"},fmt(item.amount)),
    h("td",{className:"p-2 text-end whitespace-nowrap font-extrabold"},fmt(item.remainingAmount)),
    h("td",{className:"p-2 whitespace-nowrap font-bold"},collectDue?h("span",{className:"text-emerald-700"},"مطلوب التحصيل · "+statusLabel):statusLabel),
    h("td",{className:"p-2 whitespace-nowrap"},item.journalNumber||"—")
   );
  });
  return h("div",{className:"space-y-4"},
   h("div",{className:"flex flex-wrap items-center justify-between gap-2"},
    h("div",null,h("h3",{className:"text-lg font-extrabold text-slate-800"},"التحصيلات والاستحقاقات"),h("p",{className:"text-xs text-slate-500"},"شاشة متابعة ورقابة فقط، مستقلة عن الخزينة والتحصيل والسداد. تُحدّث الأرصدة بعد اعتماد وترحيل قيود التحصيل أو السداد من شاشاتها المختصة.")),
    button(dueCollectionsLoading?"جارٍ التحديث...":"تحديث القائمة",()=>void loadDueCollections(false),"muted",dueCollectionsLoading)
   ),
   h("div",{className:"grid grid-cols-1 sm:grid-cols-3 gap-3"},metric("المتبقي المستحق لنا",moneyLabel(receivableTotal)),metric("المتبقي المستحق علينا",moneyLabel(payableTotal)),metric("إجمالي المتأخرات",moneyLabel(overdueTotal))),
   dueCount?h("div",{className:"rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900"},"يوجد "+dueCount+" بندًا وصل أو تجاوز تاريخ استحقاقه، ويحتاج إلى المتابعة."):null,
   panel("سجل متابعة الاستحقاقات","يعرض البنود المستحقة المفتوحة فقط من القيود المرحلة، بما في ذلك التأمينات المستردة لدى الغير والشيكات ومديونيات العملاء والموردين. لا تُنشأ سندات أو قيود من هذه الشاشة.",h("div",{className:"space-y-3"},
    h("div",{className:"grid grid-cols-1 md:grid-cols-2 gap-2"},
     field("بحث بالحساب أو الجهة أو المرجع أو رقم القيد",dueCollectionSearch,setDueCollectionSearch,"search"),
     select("نوع المتابعة",dueCollectionFilter,setDueCollectionFilter,[{value:"all",label:"كل الاستحقاقات"},{value:"receivable",label:"مستحق لنا / مطلوب تحصيله"},{value:"payable",label:"مستحق علينا / مطلوب سداده"},{value:"overdue",label:"المتأخرات فقط"},{value:"dueToday",label:"مستحق اليوم"}],"due-collection-monitor-filter")
    ),
    h("div",{className:"overflow-x-auto"},table(["تاريخ الاستحقاق","النوع","الحساب","الطرف / الجهة","رقم الشيك / المرجع","القيمة الأصلية","المتبقي","الحالة","رقم القيد"],listRows,{maxHeight:"min(65dvh,700px)",minHeight:"180px"})),
    !matched.length&&!dueCollectionsLoading?h("div",{className:"rounded-xl border border-dashed p-5 text-center text-sm text-slate-500"},allItems.length?"لا توجد نتائج مطابقة للفلاتر المحددة.":"لا توجد حركات معتمدة لها تاريخ استحقاق ومتَبقٍ قائم حاليًا."):null
   ),{expandedByDefault:true})
  );
 };

 let content=null;
 if(tab==='overview')content=renderOverview();
 if(tab==='journal')content=renderJournal();
 if(tab==='openingBalances')content=renderOpeningBalances();
 if(tab==='dueCollections')content=renderDueCollections();
 if(tab==='review')content=renderReview();
 if(tab==='invoices')content=h('div',{className:'space-y-4'},invoiceRegisterPanel(),renderInvoices());
 if(tab==='assignments')content=renderAssignments();
 if(tab==='assignments')content=renderAssignments();
 if(tab==='partyStatements')content=renderPartyStatements();
 if(tab==='settlement')content=renderSettlementBalances();
 if(tab==='partnerCurrent')content=renderPartnerCurrent();
 if(tab==='legacyImport')content=renderLegacyImport();
 if(tab==='masters')content=renderMasters();
 if(tab==='accounts')content=renderMaster('accounts');
 if(tab==='centers')content=h('div',{className:'space-y-4'},renderMaster('centers'),renderCostCenterAnalysis());
 if(tab==='inventory'||tab==='inventoryMovements')content=renderInventory();
 if(tab==='cash')content=renderCash();
 if(tab==='bank')content=renderBank();
 if(tab==='tax')content=renderTax();
 if(tab==='reports')content=renderReports();
 if(tab==='accountAnalysis')content=renderAccountAnalysis();
 if(tab==='accountReview')content=renderSmartClosingReview();
 if(tab==='smartClosingReview')content=renderSmartClosingReview();
 return h('div',{className:'pest-finance-workspace p-2 md:p-3 space-y-2',dir:rtl?'rtl':'ltr'},
  h('style',null,`
   .pest-finance-workspace[dir="rtl"] table{direction:rtl!important;text-align:right!important;}
   .pest-finance-workspace[dir="rtl"] table th:not(.text-center):not(.text-left),.pest-finance-workspace[dir="rtl"] table td:not(.text-center):not(.text-left){text-align:right!important;}
   .pest-finance-workspace[dir="rtl"] table th{vertical-align:middle;white-space:nowrap;}
   .pest-finance-workspace[dir="rtl"] table td[class~="text-end"]{direction:ltr!important;text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums;}
   .pest-finance-workspace[dir="rtl"] table td[class~="text-center"]{text-align:center!important;}
   .pest-finance-workspace[dir="ltr"] table td[class~="text-end"]{direction:ltr!important;text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums;}
   .pest-finance-workspace table th,.pest-finance-workspace table td{vertical-align:middle;}
   .pest-finance-workspace .pest-resizable-number{resize:horizontal;overflow:auto;min-width:118px;max-width:min(360px,85vw);width:100%;}
   .pest-finance-workspace .pest-resizable-number:focus-within{position:relative;z-index:12;}
  `),
  h('header',{className:'flex flex-wrap items-center justify-between gap-3'},h('div',null,h('h2',{className:'text-2xl font-extrabold'},masterDirectoryOnly?t('دليل الأكواد والبيانات الأساسية','Master Codes & Master Data'):t('النظام المالي والمحاسبي','Financial & Accounting System')),h('p',{className:'text-xs text-slate-500'},masterDirectoryOnly?t('مكان موحد لكل الأكواد والبيانات الأساسية وربطها بكل الحقول المستخدمة في النظام.','One directory for master codes used throughout the application.'):t('دفتر أستاذ مستقل — لا ترحيل قبل المراجعة والاعتماد','Separate General Ledger — No Posting Before Review & Approval'))),button(busy?t('جارٍ التحديث','Updating'):t('تحديث البيانات','Refresh Data'),refresh,'muted',busy)),
  h('nav',{className:'flex flex-wrap gap-2 pest-fin-tabs'},visibleNav.map(x=>button(rtl?x[1]:x[2],()=>{setTab(x[0]);setNotice('');setError('');setScreenTableSearch('');},tab===x[0]?'primary':'muted'))),
  noticeElement,content,accountDetailModal,statementJournalModal,renderQuickAdd(),statementAttachmentListModal,statementAttachmentPreviewModal,busy?h('p',{className:'text-xs text-slate-500'},'جارٍ تحميل البيانات...'):null,
  h('p',{className:'text-xs text-slate-400'},'الأرصدة القديمة في متابعة المشروعات والعهد لا تُنقل تلقائيًا إلى الحسابات. يلزم إعداد واعتماد الأرصدة الافتتاحية.'))
}

 const pestDateText=value=>{const s=String(value==null?'':value).trim();const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);return match?(match[3]+'/'+match[2]+'/'+match[1]):s;};
 const pestFormatDatesIn=root=>{ if(!root||typeof document==='undefined'||!root.querySelectorAll)return; const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null); let node; const hits=[]; while((node=walker.nextNode())){ if(node.nodeValue&&/\d{4}-\d{2}-\d{2}/.test(node.nodeValue)) hits.push(node); } hits.forEach(item=>{ item.nodeValue=item.nodeValue.replace(/(^|[^\d])(\d{4})-(\d{2})-(\d{2})(?![\d])/g,(all,pre,y,mo,d)=>pre+d+'/'+mo+'/'+y); }); };
 (function(){ if(typeof window==='undefined'||typeof document==='undefined'||window.__pestDatePass)return; window.__pestDatePass=true;
   let queued=false;
   const run=()=>{ queued=false; try{ const roots=document.querySelectorAll('.app-workspace, .pest-finance-workspace'); if(roots.length){ roots.forEach(node=>pestFormatDatesIn(node)); } else { pestFormatDatesIn(document.body); } }catch(_){} };
   const schedule=()=>{ if(queued)return; queued=true; (typeof requestAnimationFrame==='function'?requestAnimationFrame:setTimeout)(run,0); };
   try{ const observer=new MutationObserver(schedule); observer.observe(document.body,{childList:true,subtree:true,characterData:true}); }catch(_){}
   if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule); else schedule();
 })();
 window.PEST_FINANCE_MODULE=FinanceModule;
 window.PEST_FINANCE_MODULE_VERSION="20261217-legacy-journal-excel-upload-v1";
})();